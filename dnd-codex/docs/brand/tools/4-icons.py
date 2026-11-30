import re,subprocess
from PIL import Image
BG='#14121a'; FG='#ece9f1'
def path(f): return re.search(r' d="([^"]+)"',open(f).read()).group(1)
M,Sm=path('logo-master.svg'),path('logo-small.svg')
T='translate(0 1024) scale(.025 -.025)'
def tile(d,N,frac=0.8,bg=BG,fg=FG):
    # fit drawing (bbox 259..763 x 6..1006) into frac*N tall, centred
    s=frac*N/1000.0; cx,cy=511,506
    tx=N/2-cx*s; ty=N/2-cy*s
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}"><rect width="{N}" height="{N}" fill="{bg}"/><g transform="translate({tx:.3f} {ty:.3f}) scale({s:.5f})"><path fill="{fg}" transform="{T}" d="{d}"/></g></svg>'''
def png(svg,out,N):
    open('t.svg','w').write(svg); subprocess.run(['rsvg-convert','-w',str(N),'-h',str(N),'t.svg','-o',out],check=True)
png(tile(M,512),'icon-512.png',512)
png(tile(Sm,192),'icon-192.png',192)
png(tile(Sm,180),'apple-touch-icon.png',180)
# ico: fuller bleed, simplified, 0.9 height
for n in (16,32,48): png(tile(Sm,n,0.94),f'ico-{n}.png',n)
ims=[Image.open(f'ico-{n}.png').convert('RGBA') for n in (16,32,48)]
ims[2].save('favicon.ico',sizes=[(16,16),(32,32),(48,48)],append_images=ims[:2])
# favicon.svg: transparent, simplified, adapts to dark tab bars
vb='-9 -14 1040 1040'
open('favicon.svg','w').write(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="Squonk's Table">
  <title>Squonk's Table</title>
  <style>path{{fill:#1d1a27}}@media (prefers-color-scheme:dark){{path{{fill:#ece9f1}}}}</style>
  <path transform="{T}" d="{Sm}"/>
</svg>
''')
