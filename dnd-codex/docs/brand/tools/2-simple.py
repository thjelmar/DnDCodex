import numpy as np
from scipy import ndimage as ndi
from skimage import morphology
from PIL import Image
ink=np.load('ink_full.npy')
lab,n=ndi.label(ink)
keep=np.zeros_like(ink)
for i,sl in enumerate(ndi.find_objects(lab),1):
    y,x=sl
    if (y.stop-y.start)>=2000 or i in (1,2): keep|=(lab==i)   # outline + bubbles
Image.fromarray(keep).save('k.png')
# numerals touching the outline: erase inside face boxes (1024-px coords x4)
for x0,x1,y0,y1 in [(706,740,655,775),(336,364,872,938),(676,706,872,935),(283,312,704,788)]:
    keep[y0*4:y1*4,x0*4:x1*4]=False
# heavier lines so facets survive small sizes
keep=ndi.binary_dilation(keep,structure=morphology.disk(18))
keep=morphology.remove_small_objects(keep,1500)
Image.fromarray((~keep*255).astype('uint8')).convert('1').save('simple.pbm')
Image.fromarray((~keep*255).astype('uint8')).save('simple.png')
