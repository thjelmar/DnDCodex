import re,subprocess,sys
from PIL import Image
BG='#14121a'; FG='#ece9f1'
def path(f): return re.search(r' d="([^"]+)"',open(f).read()).group(1)
M,Sm=path('logo-master.svg'),path('logo-small.svg')
T='translate(0 1024) scale(.025 -.025)'
# artwork bounding box in 1024-px units: x 259-763, y 6-1006 (bubbles end at y=170, die starts y=180)
FULL=(259,763,6,1006); DIE=(259,763,176,1006)
def tile(d,N,margin=0.07,box=FULL,stroke=0,fg=FG,bg=BG,rx=0):
    x0,x1,y0,y1=box; w,h=x1-x0,y1-y0
    s=min((1-2*margin)*N/h,(1-2*margin)*N/w)
    tx=N/2-(x0+x1)/2*s; ty=N/2-(y0+y1)/2*s
    sw=f' stroke="{fg}" stroke-width="{stroke/0.025:.0f}" stroke-linejoin="round"' if stroke else ''
    clip=f'<clipPath id="c"><rect x="0" y="{box[2]}" width="1024" height="{h}"/></clipPath>' if box is DIE else ''
    ca=' clip-path="url(#c)"' if box is DIE else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}"><defs>{clip}</defs><rect width="{N}" height="{N}" fill="{bg}"/><g transform="translate({tx:.3f} {ty:.3f}) scale({s:.5f})"><g{ca}><path fill="{fg}"{sw} transform="{T}" d="{d}"/></g></g></svg>'
def png(svg,out,N):
    open('t.svg','w').write(svg); subprocess.run(['rsvg-convert','-w',str(N),'-h',str(N),'t.svg','-o','t.png'],check=True)
    im=Image.open('t.png').convert('RGBA'); bgc=Image.new('RGBA',im.size,BG); Image.alpha_composite(bgc,im).convert('RGB').save(out)  # opaque RGB, no alpha
def build(opt,pre=''):
    box,m,st=(FULL,0.07,12) if opt=='A' else (DIE,0.07,12)
    for n in (16,32,48): png(tile(Sm,n,m,box,st),f'{pre}ico-{n}.png',n)
    png(tile(Sm,180,m,box,st),f'{pre}apple-touch-icon.png',180)
    png(tile(Sm,192,m,box,st),f'{pre}icon-192.png',192)
    png(tile(M,512,0.07,FULL,0),f'{pre}icon-512.png',512)
    ims=[Image.open(f'{pre}ico-{n}.png').convert('RGBA') for n in (16,32,48)]
    ims[2].save(f'{pre}favicon.ico',sizes=[(16,16),(32,32),(48,48)],append_images=ims[:2])
    # favicon.svg: solid background over the whole viewBox
    x0,x1,y0,y1=box; h=y1-y0; side=h/(1-2*m); cx,cy=(x0+x1)/2,(y0+y1)/2
    vb=f'{cx-side/2:.1f} {cy-side/2:.1f} {side:.1f} {side:.1f}'
    clip=f'<clipPath id="c"><rect x="0" y="{y0}" width="1024" height="{h}"/></clipPath>' if opt=='B' else ''
    ca=' clip-path="url(#c)"' if opt=='B' else ''
    open(f'{pre}favicon.svg','w').write(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="Squonk's Table">
  <title>Squonk's Table</title>
  <defs>{clip}</defs>
  <rect x="{cx-side/2:.1f}" y="{cy-side/2:.1f}" width="{side:.1f}" height="{side:.1f}" fill="{BG}"/>
  <g{ca}><path fill="{FG}" stroke="{FG}" stroke-width="480" stroke-linejoin="round" transform="{T}" d="{Sm}"/></g>
</svg>
'''.replace('stroke-width="480"','stroke-width="%d"'%(12/0.025)))
if __name__=='__main__':
    build('A'); build('B','b-')
