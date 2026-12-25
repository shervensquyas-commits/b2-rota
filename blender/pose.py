import sys,base64
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']);pg=b.new_page();pg.on('pageerror',lambda e:print('ERR',e));pg.goto('http://localhost:4310/exp.html')
    for a in sys.argv[1:]:
        r,ac,s=a.split(':');open(f'pose_{r}_{ac}.glb','wb').write(base64.b64decode(pg.evaluate('a=>pose(...a)',[r,ac,float(s)])));print(a)
