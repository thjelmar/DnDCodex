import re,subprocess,sys
from PIL import Image
def paths(svg):
    t=open(svg).read()
    return re.findall(r'<path d="([^"]+)"',t)[0]
def mk(src,dst,title):
    d=paths(src)
    open(dst,'w').write(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="{title}">
  <title>{title}</title>
  <path fill="currentColor" transform="translate(0 1024) scale(.025 -.025)" d="{d}"/>
</svg>
''')
mk('master-raw.svg','logo-master.svg',"Squonk's Table logo")
mk('simple-raw.svg','logo-small.svg',"Squonk's Table logo, simplified")
