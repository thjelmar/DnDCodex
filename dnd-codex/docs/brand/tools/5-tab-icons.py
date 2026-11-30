# Tab-only icons: the die (no bubbles) in accent ink on a TRANSPARENT background.
import re,subprocess
from PIL import Image
INK='#8b6cf0'; RGB=(0x8b,0x6c,0xf0)
Sm=re.search(r' d="([^"]+)"',open('logo-small.svg').read()).group(1)
T='translate(0 1024) scale(.025 -.025)'
X0,X1,Y0,Y1=259,763,176,1006
def svg(N,margin=0.04,stroke=22):
    h=Y1-Y0; s=(1-2*margin)*N/h; tx=N/2-(X0+X1)/2*s; ty=N/2-(Y0+Y1)/2*s
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}"><defs><clipPath id="c"><rect x="0" y="{Y0}" width="1024" height="{h}"/></clipPath></defs><g transform="translate({tx:.3f} {ty:.3f}) scale({s:.5f})"><g clip-path="url(#c)"><path fill="{INK}" stroke="{INK}" stroke-width="{stroke/0.025:.0f}" stroke-linejoin="round" transform="{T}" d="{Sm}"/></g></g></svg>'
def png(N,out):
    open('tt.svg','w').write(svg(N)); subprocess.run(['rsvg-convert','-w',str(N),'-h',str(N),'tt.svg','-o','tt.png'],check=True)
    a=Image.open('tt.png').convert('RGBA').getchannel('A')
    im=Image.new('RGBA',(N,N),RGB+(0,)); im.putalpha(a); im.save(out)   # every pixel carries the ink colour: no halo
for n in (16,32,48): png(n,f'tab-{n}.png')
ims=[Image.open(f'tab-{n}.png') for n in (16,32,48)]
ims[2].save('tab.ico',sizes=[(16,16),(32,32),(48,48)],append_images=ims[:2])
# transparent favicon.svg (accent ink), tight viewBox with the same margin
h=Y1-Y0; side=h/(1-2*0.04); cx,cy=(X0+X1)/2,(Y0+Y1)/2
open('tab.svg','w').write(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{cx-side/2:.1f} {cy-side/2:.1f} {side:.1f} {side:.1f}" role="img" aria-label="Squonk's Table">
  <title>Squonk's Table</title>
  <defs><clipPath id="c"><rect x="0" y="{Y0}" width="1024" height="{h}"/></clipPath></defs>
  <g clip-path="url(#c)"><path fill="{INK}" stroke="{INK}" stroke-width="{22/0.025:.0f}" stroke-linejoin="round" transform="{T}" d="{Sm}"/></g>
</svg>
''')
