import numpy as np
from scipy import ndimage as ndi
from skimage import morphology, draw
from PIL import Image
ink=np.load('ink_full.npy')
lab,n=ndi.label(ink)
keep=np.zeros_like(ink)
for i,sl in enumerate(ndi.find_objects(lab),1):
    y,x=sl
    if (y.stop-y.start)>=2000 or i in (1,2): keep|=(lab==i)
for x0,x1,y0,y1 in [(336,364,872,938),(676,706,872,935),(283,312,704,788)]:
    keep[y0*4:y1*4,x0*4:x1*4]=False
# '16' sits right of the inner face line: erase only that sliver (1024-px coords)
for y in range(650,780):
    x0=int(729-(y-500)*0.165+11); x1=int(742+(y-655)*0.035)
    keep[y*4:(y+1)*4,x0*4:x1*4]=False
K=np.ones((3,3))
def endpoints(s):
    nb=ndi.convolve(s.astype(int),K,mode='constant')-s
    return s&(nb==1)
sk=morphology.skeletonize(keep)
# 1. bridge gaps across erased numerals (endpoints of different pieces, closer than G, inside erase boxes' surroundings)
G=300
lab2,_=ndi.label(sk,structure=K)
ep=np.argwhere(endpoints(sk))
pairs=[]
for i in range(len(ep)):
    for j in range(i+1,len(ep)):
        a,b=ep[i],ep[j]
        if lab2[tuple(a)]!=lab2[tuple(b)] and np.hypot(*(a-b))<G: pairs.append((np.hypot(*(a-b)),i,j))
used=set()
for d,i,j in sorted(pairs):
    if i in used or j in used: continue
    used|={i,j}; rr,cc=draw.line(*ep[i],*ep[j]); sk[rr,cc]=True
# 2. prune spurs shorter than P
P=150
cur=sk.copy()
for _ in range(P): cur=cur&~endpoints(cur)
cur=morphology.remove_small_objects(cur,max_size=300,connectivity=2)
out=ndi.binary_dilation(cur,structure=morphology.disk(28))
out=ndi.binary_closing(out,structure=morphology.disk(12))
out=morphology.remove_small_holes(out,max_size=5000)
out=ndi.gaussian_filter(out.astype(float),14)>0.5
Image.fromarray((~out*255).astype('uint8')).convert('1').save('simple.pbm')
