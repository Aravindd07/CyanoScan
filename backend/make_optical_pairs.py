"""Generate reproducible synthetic image measurements with session-level splits."""
import csv
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, shift

root = Path(__file__).resolve().parent
data = root/'data'/'optical_pairs'
rng = np.random.default_rng(749)
y,x = np.mgrid[:48,:48]

def particle():
    # Draw the same range of granular silhouettes for either label.
    r = rng.uniform(4,9)
    angle = rng.uniform(-np.pi,np.pi)
    a = (x-24)*np.cos(angle)+(y-24)*np.sin(angle)
    b = (y-24)*np.cos(angle)-(x-24)*np.sin(angle)
    radius = np.hypot(a, b*rng.uniform(.85,1.7))
    surface = gaussian_filter(rng.normal(size=x.shape),1.1)
    mask = (radius+3*surface<r).astype(float)
    grains = gaussian_filter(rng.normal(size=x.shape),.65)
    return mask * np.clip(.87+.32*grains+.15*surface,.45,1.25)

def render(signal,background,blur,noise,exposure):
    frame = gaussian_filter(signal,blur)+background
    return np.clip(frame*exposure+rng.normal(0,noise,frame.shape),0,255).astype('uint8')

def generate():
    data.mkdir(parents=True,exist_ok=True)
    with (data/'crops_manifest.csv').open('w',newline='') as file:
        writer=csv.writer(file)
        writer.writerow(['split','pair_id','class_name','pre_crop','post_crop','simulated_contrast_change','dy_px'])
        for session in range(100):
            split='train' if session<70 else 'val' if session<85 else 'test'
            folder=data/split
            folder.mkdir(exist_ok=True)
            background=rng.uniform(65,175)+rng.uniform(-.25,.25)*(x-24)
            noise=rng.uniform(.6,3.2)
            drift=rng.normal(0,.6)
            exposure=rng.uniform(.96,1.04)
            blur=rng.uniform(.65,1.3)
            for i,respond in enumerate(rng.permutation([True,False]*6)):
                signal=particle()*rng.uniform(45,86)
                if background.mean()>120:
                    signal=-signal
                # Labels depend on the simulated intervention, not the original appearance.
                delta=rng.normal(0,.035)
                dy=drift+rng.normal(0,.6)
                if respond:
                    delta+=rng.choice([-1,1])*rng.uniform(.08,.34)
                    dy+=rng.uniform(.35,4.8)
                changed=shift(signal,(dy,rng.normal(0,.65)),order=1)*(1+delta)
                before=render(signal,background,blur,noise,1)
                after=render(changed,background,blur+rng.normal(0,.1),noise,exposure)
                paths=[]
                for phase,array in [('before',before),('after',after)]:
                    path=folder/f's{session:03d}_{i:02d}_{phase}.png'
                    Image.fromarray(array).save(path)
                    paths.append(path.relative_to(data).as_posix())
                writer.writerow([split,f's{session:03d}','response' if respond else 'control',*paths,round(delta,4),round(dy,4)])

def examples():
    folder=root.parent/'Demo-images'
    folder.mkdir(exist_ok=True)
    yy,xx=np.mgrid[:384,:512]
    for name,change in [('A',-.26),('B',.19),('C',0)]:
        base=64+xx*.016+yy*.009+gaussian_filter(rng.normal(0,3,xx.shape),1)
        signals=np.zeros_like(base)
        changed=np.zeros_like(base)
        for i,(cx,cy) in enumerate([(132,105),(370,118),(154,265),(347,286)]):
            patch=particle()*105
            region=np.s_[cy-24:cy+24,cx-24:cx+24]
            signals[region]=patch
            changed[region]=patch*(1+change if i==0 else 1)
        for phase,array in [('before',signals),('after',changed)]:
            frame=render(array,base,1,.7,1)
            Image.fromarray(frame).save(folder/f'{name}_{phase}.png')

if __name__=='__main__':
    generate()
    examples()
