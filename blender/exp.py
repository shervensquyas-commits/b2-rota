import sys,json,base64,os
from playwright.sync_api import sync_playwright
C={'b2':[],'natal':["#ff4d4d","#ffd23f","#3ddc84","#6cc8ff"],'anonovo':["#ffd23f","#ff5fa8","#5fd0ff","#ffffff"]}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']);pg=b.new_page();pg.on('pageerror',lambda e:print('ERR',e));pg.goto('http://localhost:4310/exp.html')
    for r in sys.argv[1:]:
        d=pg.evaluate('a=>exporta(...a)',[r,C[r],78,24]);os.makedirs('vis_'+r,exist_ok=True);open(r+'.glb','wb').write(base64.b64decode(d['glb']));json.dump(d['vels'],open(r+'.json','w'))
        u={};seq=[]
        for v in d['vis']:
            if v not in u:u[v]=len(u);open(f'vis_{r}/{u[v]}.png','wb').write(base64.b64decode(v.split(',')[1]))
            seq.append(u[v])
        json.dump(seq,open(f'vis_{r}/seq.json','w'));print(r,os.path.getsize(r+'.glb'),len(u))
