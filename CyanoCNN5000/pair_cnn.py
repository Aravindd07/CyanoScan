"""Small paired-image CNN for the CyanoScan synthetic benchmark. NumPy inference."""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
WEIGHTS = ROOT / 'models' / 'pair_cnn.npz'


def prepare(before, after):
    def gray(im):
        return np.asarray(im.convert('L').resize((24, 24), Image.Resampling.BOX), dtype=np.float32)
    a, b = gray(before), gray(after)
    # A shared background reference preserves the brightness difference.
    return np.stack((a - np.median(a), b - np.median(a), b - a)) / 64.


def patches(x):
    windows = np.lib.stride_tricks.sliding_window_view(x, (3, 3), axis=(2, 3))
    return windows[:, :, ::2, ::2].transpose(0, 2, 3, 1, 4, 5).reshape(len(x), 121, 27)


def forward(x, params):
    kernel, bias, head, intercept = params
    conv = x @ kernel + bias
    hidden = np.maximum(conv, 0)
    # Maximum and average activation pooling over spatial positions.
    features = np.concatenate((hidden.max(axis=1), hidden.mean(axis=1)), axis=1)
    logits = features @ head + intercept
    return 1 / (1 + np.exp(-np.clip(logits, -50, 50))), conv, features


def predict(pairs):
    with np.load(WEIGHTS, allow_pickle=False) as saved:
        params = [saved[k] for k in ('kernel','bias','head','intercept')]
    batch = [prepare(Image.fromarray(a), Image.fromarray(b)) for a,b in pairs]
    return forward(patches(np.stack(batch)), params)[0]


def score(y, prob):
    predicted = prob >= .5
    tp = int(np.sum(predicted & (y == 1)))
    tn = int(np.sum(~predicted & (y == 0)))
    fp = int(np.sum(predicted & (y == 0)))
    fn = int(np.sum(~predicted & (y == 1)))
    return dict(accuracy=(tp+tn)/len(y), precision=tp/max(1,tp+fp), recall=tp/max(1,tp+fn),
                f1=2*tp/max(1,2*tp+fp+fn), tp=tp,tn=tn,fp=fp,fn=fn)


def train():
    import csv
    import json
    data = ROOT / 'data' / 'synthetic_dataset'
    if not (data / 'crops_manifest.csv').is_file():
        data = ROOT / 'generated' / 'CyanoCNN5000' / 'data' / 'synthetic_dataset'
    if not (data / 'crops_manifest.csv').is_file():
        raise SystemExit('Run BUILD_FIELDS.cmd before training. Inference already works with the included weights.')
    splits = {'train': [], 'val': [], 'test': []}
    seen = {}
    with (data / 'crops_manifest.csv').open(newline='') as f:
        for row in csv.DictReader(f):
            group = row['pair_id']
            if seen.setdefault(group,row['split']) != row['split']:
                raise ValueError('Recording shared across splits')
            label = {'cyano_gas_vesicle':1, 'non_responsive':0}[row['class_name']]
            with Image.open(data / row['pre_crop']) as a, Image.open(data / row['post_crop']) as b:
                splits[row['split']].append((prepare(a,b), label))
    def load(name):
        x,y = zip(*splits[name])
        return patches(np.stack(x)), np.array(y, dtype=np.float32)
    x,y = load('train')
    val,truth = load('val')
    rng = np.random.default_rng(2026)
    params = [rng.normal(0,.24,(27,16)).astype('f'), np.zeros(16,'f'),
              rng.normal(0,.15,32).astype('f'), np.zeros(1,'f')]
    first = [np.zeros_like(p) for p in params]
    second = [np.zeros_like(p) for p in params]
    step, best_loss = 0, np.inf
    for epoch in range(40):
        if epoch % 5 == 0: print(f"Training epoch {epoch+1}/40",flush=True)
        order = rng.permutation(len(y))
        for start in range(0,len(order),32):
            idx = order[start:start+32]
            batch = x[idx]
            prob,conv,features = forward(batch,params)
            err = (prob-y[idx])/len(idx)
            df = err[:,None]*params[2]
            # Route max-pool gradients to their winning spatial positions.
            dh = np.broadcast_to(df[:,None,16:]/121,conv.shape).copy()
            dh[np.arange(len(idx))[:,None],conv.argmax(axis=1),np.arange(16)] += df[:,:16]
            dh *= conv > 0
            grads = [batch.reshape(-1,27).T @ dh.reshape(-1,16), dh.sum(axis=(0,1)),
                     features.T @ err, np.array([err.sum()])]
            step += 1
            for p,m,v,g in zip(params,first,second,grads):
                m[:] = .9*m + .1*g
                v[:] = .999*v + .001*g*g
                p -= .004*(m/(1-.9**step))/(np.sqrt(v/(1-.999**step))+1e-8)
        prob = np.clip(forward(val,params)[0],1e-6,1-1e-6)
        loss = -np.mean(truth*np.log(prob)+(1-truth)*np.log(1-prob))
        if loss < best_loss:
            best_loss, best_epoch = loss,epoch+1
            best = [p.copy() for p in params]
    test, targets = load('test')
    WEIGHTS.parent.mkdir(exist_ok=True)
    np.savez(WEIGHTS, **dict(zip(('kernel','bias','head','intercept'),best)))
    report = dict(dataset='synthetic paired crops', best_epoch=best_epoch,
                  counts={k:len(v) for k,v in splits.items()},
                  validation=score(truth,forward(val,best)[0]),test=score(targets,forward(test,best)[0]))
    WEIGHTS.with_suffix('.json').write_text(json.dumps(report,indent=2))
    print(report)


if __name__ == '__main__':
    train()
