import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage import morphology, measure
src=sys.argv[1]
r=Image.open(src).convert('RGBA'); im=Image.alpha_composite(Image.new('RGBA',r.size,'white'),r).convert('L'); im.save('orig-white.png')
a=np.asarray(im.resize((4096,4096),Image.LANCZOS),dtype=np.float32)/255
a=ndi.gaussian_filter(a,4)              # smooth wobble (sigma 1.5 px at 1024)
ink=a<0.72
ink=ndi.binary_closing(ink,structure=morphology.disk(4))   # close tiny gaps
lab,n=ndi.label(ink)
sizes=ndi.sum(ink,lab,range(1,n+1))
keep=np.isin(lab,[i+1 for i,s in enumerate(sizes) if s>1500]) # specks
ink=keep
np.save('ink_full.npy',ink)
Image.fromarray((~ink*255).astype('uint8')).save('full.pbm.png')
print(n,'components; kept',(sizes>1500).sum())
