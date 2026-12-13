"""Deterministic CyanoScan optical-response benchmark. NumPy and Pillow."""
from pathlib import Path
import csv, random, math, time
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np

FIELD=Path('CyanoFields5000')
DATA=Path('CyanoCNN5000/data/synthetic_dataset')
LABEL=['cyano_gas_vesicle','non_responsive']
S=640
def dot(d,x,y,r,c):
    d.ellipse((x-r,y-r,x+r,y+r),fill=c)
def draw(r,shape,size):
    p=Image.new('RGBA',(96,96))
    d=ImageDraw.Draw(p)
    if shape in ('cluster','chain'):
        body=(r.randint(85,155),r.randint(175,244),r.randint(93,152))
        shine=(r.randint(188,245),r.randint(221,255),r.randint(190,249))
        phi=r.uniform(-1,1)
        n=r.randint(6,9) if shape=='chain' else r.randint(8,16)
        phase=r.random()*6
        for k in range(n):
            if shape=='chain':
                u=(k-(n-1)/2)*size*.41
                v=math.sin(k*.9+phase)*2.5
                x,y=u*math.cos(phi)-v*math.sin(phi),u*math.sin(phi)+v*math.cos(phi)
            else:
                a=r.random()*6.28
                t=size*r.random()**.75*.69
                x,y=t*math.cos(a),t*math.sin(a)*.9
            x,y=round(x)+48,round(y)+48
            cr=max(3,round(size*r.uniform(.23,.38)))
            dot(d,x,y,cr,body)
            dot(d,x,y,max(1,round(cr*r.uniform(.31,.62))),shine)
    else:
        silt=shape=='grain'
        col=(r.randint(97,154),r.randint(94,154),r.randint(88,142)) if silt else (r.randint(68,115),r.randint(116,185),r.randint(71,136))
        n=r.randint(5,9) if silt else 36
        phi=r.random()*math.pi
        pts=[]
        ar=1 if silt else r.uniform(.44,1)
        for k in range(n):
            t=size*(r.uniform(.52,.96) if silt else .82)
            u=t*math.cos(k*math.tau/n)
            v=ar*t*math.sin(k*math.tau/n)
            pts.append((round(48+u*math.cos(phi)-v*math.sin(phi)),round(48+u*math.sin(phi)+v*math.cos(phi))))
        d.polygon(pts,fill=col)
    return p

def scene(spec):
    i,split,target=spec
    seed=20854783+i
    r=random.Random(seed)
    rng=np.random.default_rng(seed)
    stem=f'sim_{i:05d}'
    b=np.array([r.uniform(20,38),r.uniform(41,66),r.uniform(26,47)])
    k=r.randint(16,29)
    y,x=np.mgrid[0:k,0:k]/k
    light=1.12-.42*np.hypot(x-r.uniform(.4,.6),y-r.uniform(.4,.6))
    cloud=rng.normal(0,r.uniform(4,10),(k,k))
    arr=light[:,:,None]*b+cloud[:,:,None]*np.array([.65,1.05,.75])
    bg=Image.fromarray(arr.clip(0,255).astype('uint8')).resize((S,S),Image.Resampling.BICUBIC)
    d=ImageDraw.Draw(bg)
    for j in range(r.randint(45,115)):
        dot(d,r.randrange(S),r.randrange(S),r.randint(1,2),tuple(int(v+r.uniform(6,26)) for v in b))
    images=[bg,bg.copy()]
    n=r.randint(7,15)
    classes=[0]*r.randint(2,n//2)
    classes += [1]*(n-len(classes))
    r.shuffle(classes)
    select=r.choice([j for j,c in enumerate(classes) if c==target])
    coords=[]
    rows=[]
    global_x,global_y=r.randint(-2,2),r.randint(-2,2)
    hard=r.random()<.28
    for j,c in enumerate(classes):
        for _ in range(1000):
            x,y=r.randint(53,586),r.randint(52,576)
            if all(math.hypot(x-u,y-v)>98 for u,v in coords):break
        else: raise RuntimeError('placement')
        coords.append((x,y))
        shape=r.choice(['cluster','cluster','chain']) if (j==select or c==0 or r.random()<.26) else r.choice(['oval','grain'])
        p=draw(r,shape,r.uniform(10,20 if shape=='chain' else 23))
        dx=global_x+r.randint(-3,3)
        if c==0:
            gain=r.uniform(.53,.81) if hard else r.uniform(.33,.59)
            dy=global_y+(r.randint(0,16) if hard else r.randint(9,23))
        else:
            gain=r.uniform(.90,1.08)
            dy=global_y+(r.randint(-3,18) if hard else r.randint(-2,2))
        q=p.point([min(255,round(v*gain)) for v in range(256)]*3+list(range(256)))
        boxes=[]
        for frame,particle,cx,cy in [(images[0],p,x,y),(images[1],q,x+dx,y+dy)]:
            l,t,h,bottom=particle.getbbox()
            frame.paste(particle,(cx-48,cy-48),particle)
            boxes += [cx-48+l,cy-48+t,h-l,bottom-t]
        rows.append([split,stem,f'{stem}_p{j:02d}',c,LABEL[c],shape,*boxes,dx,dy,round(gain,5)])
        if j==select:
            xx,yy=x-48+r.randint(-3,3),y-40+r.randint(-3,3)
            crop=(xx,yy,xx+96,yy+96)
    paths=[]
    for tag,im in zip(('pre','post'),images):
        blur=r.uniform(.47,1.28)
        im=im.filter(ImageFilter.BoxBlur(blur))
        gain=r.uniform(.91,1.09) if hard else r.uniform(.95,1.05)
        bias=r.uniform(-4,4)
        im=im.point([min(255,max(0,round(v*gain+bias))) for v in range(256)]*3)
        # Independent sensor grain, using a small lookup table for fast sampling.
        lut=np.clip(128+rng.normal(0,r.uniform(2.2,4.9),256),0,255).astype('uint8')
        noise=Image.fromarray(lut[rng.integers(0,256,(S,S),dtype=np.uint8)])
        im=ImageChops.add(im,noise.convert('RGB'),offset=-128)
        fn=FIELD/'images'/split/f'{stem}_{tag}.jpg'
        im.save(fn,quality=86)
        rel=f'crops/{split}/{stem}_{tag}.jpg'
        with Image.open(fn) as jpg:
            jpg.crop(crop).save(DATA/rel,quality=95)
        paths.append(rel)
    a=rows[select]
    return rows,[*a[:5],*paths,*crop[:2]]
def main():
    t=time.time()
    configs=[]
    rng=random.Random(88554)
    for split,count in [('train',3500),('val',750),('test',750)]:
        (FIELD/'images'/split).mkdir(parents=True,exist_ok=True)
        (DATA/'crops'/split).mkdir(parents=True,exist_ok=True)
        labels=[0,1]*(count//2)
        rng.shuffle(labels)
        for label in labels:configs.append((len(configs)+1,split,label))
    with open(FIELD/'particles.csv','w',newline='') as f, open(DATA/'crops_manifest.csv','w',newline='') as g:
        fw,cw=csv.writer(f),csv.writer(g)
        prefix=['split','pair_id','particle_id','label','class_name']
        fw.writerow(prefix+['shape','pre_x','pre_y','pre_w','pre_h','post_x','post_y','post_w','post_h','dx_px','dy_px','simulated_gain'])
        cw.writerow(prefix+['pre_crop','post_crop','crop_left','crop_top'])
        with ProcessPoolExecutor(max_workers=7) as pool:
            for count,(fields,sample) in enumerate(pool.map(scene,configs,chunksize=4),1):
                fw.writerows(fields)
                cw.writerow(sample)
                if count%500==0:print(count,round(time.time()-t,2),flush=True)
if __name__=='__main__':main()
