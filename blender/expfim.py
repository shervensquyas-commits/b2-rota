import sys,json,base64,os
from playwright.sync_api import sync_playwright
C={'b2':[],'natal':["#ff4d4d","#ffd23f","#3ddc84","#6cc8ff"],'anonovo':["#ffd23f","#ff5fa8","#5fd0ff","#ffffff"]}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']);pg=b.new_page();pg.on('pageerror',lambda e:print('ERR',e));pg.goto('http://localhost:4310/exp.html')
    for a in sys.argv[1:]:
        r,v=a.split(':');d=pg.evaluate('a=>chega(...a)',[v,r,C[r],78,24]);open(f'{r}_{v}fim.glb','wb').write(base64.b64decode(d['glb']));json.dump(d['vels'],open(f'{r}_{v}fim.json','w'));print(a,os.path.getsize(f'{r}_{v}fim.glb'))
