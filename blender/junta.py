# junta ceu + cidade + robo vestido + coisas caindo: python3 junta.py festa [quadro]
import cv2,numpy as np,sys,os,math,random
F=sys.argv[1];W,H,N=432,936,82;D='/home/claude/filme/';rng=random.Random(5)
hx=lambda h:np.array([int(h[i:i+2],16) for i in(5,3,1)],np.float32)
#        ceu alto, meio, horizonte, tinta da cidade, forca, cores do que cai, tipo
E={'carnaval':(['#1c0a5c','#8a1fc0','#ff5fb0'],'#ffd9f2',.10,['#ff2d95','#23c9ff','#ffd400','#7be04a','#9a4dff','#ff7a1a'],'confete'),
'chines':(['#1a0418','#7a0f24','#ff7a2e'],'#ffb08a',.22,['#ffb02e','#ff5a2a','#ffd76a'],'fogos'),
'flores':(['#4a1f9e','#d06bd0','#ffd3e6'],'#ffe0f2',.10,['#ff8fc7','#ffc2dc','#ffffff'],'petala'),
'pascoa':(['#4b3fc0','#a98cf0','#ffe3c4'],'#fff0d8',.10,['#ff9ec4','#ffe27a','#9be7c4','#a9c8ff'],'petala'),
'patrick':(['#063a3a','#1f8f6a','#d9f58a'],'#d8ffd0',.14,['#4ade80','#b6ef2b','#ffd23f'],'folha'),
'namorados':(['#2b0a4a','#b01f6e','#ff9a8a'],'#ffc4d2',.18,['#ff2f5f','#ff7a9e','#ffc2d4'],'coracao'),
'festa':(['#1b2a9e','#5a5af0','#ffb3e0'],'#ffffff',.0,['#ff4fa0','#ffd23f','#4fd2ff','#8ee04a'],'confete'),
'junina':(['#0c0a30','#3a2070','#ff8a3a'],'#ffb884',.26,['#ffb347','#ff8a2a','#ffe08a'],'brasa'),
'pais':(['#0c1f5c','#2f6bd8','#ffd9a0'],'#fff0d0',.10,['#ffd23f','#9ad1ff','#ffffff'],'confete'),
'brasil':(['#05306a','#1f8fd0','#ffe27a'],'#fff6c8',.08,['#ffd21f','#19c264','#2f6bff','#ffffff'],'confete'),
'halloween':(['#0a0518','#3a1160','#ff7a18'],'#a07ad0',.42,['#1a0b2a'],'morcego'),
'diwali':(['#150530','#5a1a5c','#ff9a2e'],'#ffbf80',.26,['#ffb800','#ff8a00','#ffe08a'],'fogos')}[F]
C,TI,FO,CR,TP=E;hor=.46*H
def ceu():
    y=np.clip(np.arange(H)/hor,0,1)[:,None];a,b,c=map(hx,C);k=y**1.15;g=np.where(k<.62,a+(b-a)*(k/.62),b+(c-b)*((k-.62)/.38)**1.5);return np.repeat(g[:,None,:],W,1).astype(np.float32)
BASE=ceu();noite=TP in('fogos','brasa','morcego','coracao','confete')
if noite:
    for _ in range(80):x,y=rng.randrange(W),int(rng.random()**1.3*hor*.8);BASE[y,x]=np.minimum(255,BASE[y,x]+rng.uniform(50,170))
if F=='halloween':
    m=np.zeros((H*2,W*2,3),np.float32);cv2.circle(m,(int(W*2*.74),int(H*2*.15)),92,(170,226,255),-1,cv2.LINE_AA)
    for a,b,r in((.70,.14,17),(.79,.17,12),(.75,.12,9)):cv2.circle(m,(int(W*2*a),int(H*2*b)),r,(140,196,235),-1,cv2.LINE_AA)
    m=cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA);k=np.minimum(1,m.max(2,keepdims=True)/200);BASE=BASE*(1-k)+m*k+cv2.GaussianBlur(m,(0,0),26)*.5
ang=lambda n:[i*math.tau/n for i in range(n)]
FORMA={'confete':[(-1,-.6),(1,-.6),(1,.6),(-1,.6)],'petala':[(math.cos(a)*.7*(1.15-.3*math.sin(a)),math.sin(a)*1.1) for a in ang(16)],'coracao':[(16*math.sin(a)**3/15,-(13*math.cos(a)-5*math.cos(2*a)-2*math.cos(3*a)-math.cos(4*a))/15) for a in ang(28)],
'folha':[((.62+.38*abs(math.cos(1.5*a)))*math.cos(a),(.62+.38*abs(math.cos(1.5*a)))*math.sin(a)) for a in ang(30)],
'morcego':[(-2.2,-.2),(-1.3,-.75),(-.55,-.35),(-.3,-.7),(-.12,-.4),(.12,-.4),(.3,-.7),(.55,-.35),(1.3,-.75),(2.2,-.2),(1.5,-.05),(1.2,.35),(.7,.1),(.3,.4),(0,.75),(-.3,.4),(-.7,.1),(-1.2,.35),(-1.5,-.05)]}
PS=[dict(x=rng.uniform(-30,W+30),y=rng.uniform(-60,H),v=rng.uniform(26,64),b=rng.uniform(8,30),f=rng.uniform(0,6.3),g=rng.uniform(1.5,4.5),z=rng.random(),c=hx(CR[i%len(CR)]),r=rng.uniform(0,6.3)) for i in range({'morcego':11,'coracao':30,'brasa':70,'fogos':34}.get(TP,58))]
FG=[(rng.uniform(.12,.88)*W,rng.uniform(.06,.27)*H,2+i*11,hx(CR[i%len(CR)]),[(rng.uniform(0,6.3),rng.uniform(.35,1)) for _ in range(64)]) for i in range(7)] if TP=='fogos' or F=='brasil' else []
S=3
def particulas(t,frente):
    L=np.zeros((H*2,W*2,4),np.uint8);SH=4;pt=lambda P:[(np.array(P)*2*(1<<SH)).astype(np.int32)]
    for p in PS:
        if (p['z']>.55)!=frente:continue
        k=.55+p['z']*.9;c=tuple(float(q) for q in p['c'])
        if TP in('brasa','fogos'):
            y=(p['y']-p['v']*k*t)%(H+40)-20;x=p['x']+math.sin(t*p['g']+p['f'])*p['b']*.5;cv2.circle(L,(int(x*2*16),int(y*2*16)),int((1.1+1.3*p['z'])*2*16),c+(150+105*math.sin(t*9+p['f']),),-1,cv2.LINE_AA,4);continue
        if TP=='morcego':x=(p['x']+(70+60*p['z'])*t)%(W+80)-40;y=60+p['z']*230+math.sin(t*3+p['f'])*14;e=5+7*p['z'];ab=.45+.55*abs(math.sin(t*13+p['f']));P=[(x+a*e*(ab if abs(a)>.4 else 1),y+b*e-(1-ab)*abs(a)*e*.5) for a,b in FORMA[TP]]
        else:
            y=(p['y']+p['v']*k*1.5*t)%(H+60)-30;x=p['x']+math.sin(t*p['g']*.6+p['f'])*p['b'];r=p['r']+t*p['g']*.7;q=math.cos(t*p['g']+p['f']) if TP!='coracao' else .75+.25*math.cos(t*2+p['f']);e=(4.6 if TP=='confete' else 4.6)*k*(1.35 if TP=='coracao' else 1);P=[(x+(a*q*math.cos(r)-b*math.sin(r))*e,y+(a*q*math.sin(r)+b*math.cos(r))*e) for a,b in FORMA[TP]];l=.72+.28*abs(q);c=tuple(z*l for z in c)
        cv2.fillPoly(L,pt(P),c+(255,),cv2.LINE_AA,SH)
    a=cv2.resize(L,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32);return a
def fogos(im,f):
    if not FG:return im
    L=np.zeros((H*2,W*2,3),np.float32)
    for x,y,t0,c,ps in FG:
        u=(f-t0)/24
        if not 0<=u<1.25:continue
        for a,m in ps:
            r=lambda q:62*m*(1-math.exp(-q*3.4));q0=max(0,u-.09);A=(x+math.cos(a)*r(q0),y+math.sin(a)*r(q0)+22*q0*q0);B=(x+math.cos(a)*r(u),y+math.sin(a)*r(u)+22*u*u);k=max(0,1-u/1.2)
            cv2.line(L,tuple(int(v*32) for v in A),tuple(int(v*32) for v in B),tuple(float(v)*k for v in c),2,cv2.LINE_AA,4)
    L=cv2.resize(L,(W,H),interpolation=cv2.INTER_AREA);return im+L*1.5+cv2.GaussianBlur(L,(0,0),7)*2.2
_c={}
def capa(f):
    if f not in _c:
        p=f'{D}k_capa_{F}_car/{f:03d}.png';a=cv2.imread(p,-1) if os.path.exists(p) else None
        if a is not None:a=a.astype(np.float32);a[...,:3]*=a[...,3:]/255
        _c[f]=a
    return _c[f]
def meio(a,b):   # quadro do meio por fluxo optico
    g=lambda q:cv2.cvtColor(np.clip(q[...,:3]*.7+q[...,3:]*.3,0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY);ds=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM);yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
    f1=ds.calc(g(a),g(b),None);f2=ds.calc(g(b),g(a),None);w=lambda q,fl:cv2.remap(q,xx-fl[...,0]*.5,yy-fl[...,1]*.5,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    return (w(a,f1)+w(b,f2))/2
def capa_de(f):
    if f<2:return np.zeros((H,W,4),np.float32) if capa(2) is None else capa(2)*0
    a=capa(f)
    if a is not None:return a
    x,y=capa(f-1),capa(f+1);return meio(x,y) if x is not None and y is not None else (x if x is not None else y)
def cidade(f):
    a=cv2.imread(f'{D}q_b2_car/{f:03d}.png')
    if a is None or a.shape[:2]!=(H,W):x,y=[cv2.imread(f'{D}q_b2_car/{g:03d}.png').astype(np.float32) for g in(f-1,f+1)];z=lambda q:np.dstack([q,np.full((H,W),255,np.float32)]);return meio(z(x),z(y))[...,:3]
    return a.astype(np.float32)
def quadro(f):
    t=f/24;m=cv2.imread(f'{D}k_ceu_b2_car/{f:03d}.png',-1)[...,3:].astype(np.float32)/255;s=fogos(BASE.copy(),f);p=particulas(t,False);k=p[...,3:]/255;s=s*(1-k)+p[...,:3]*k if TP not in('brasa','fogos') else s+p[...,:3]*k
    c=cidade(f);ti=hx(TI)/255;c=c*(1-FO+FO*ti*1.0)*(1-FO*.35);c=c+(hx(C[2])*.10*FO*2)
    im=c*(1-m)+s*m;a=capa_de(f);im=im*(1-a[...,3:]/255)+a[...,:3];p=particulas(t,True);k=p[...,3:]/255;im=im*(1-k)+p[...,:3]*k if TP not in('brasa','fogos') else im+p[...,:3]*k
    return np.clip(im,0,255).astype(np.uint8)
if len(sys.argv)>2:cv2.imwrite(f'/tmp/jt_{F}.png',np.hstack([quadro(int(q)) for q in sys.argv[2].split(',')]));sys.exit()
os.makedirs(f'{D}j_{F}',exist_ok=True)
for f in ([60] if os.environ.get("SO60") else range(N)):cv2.imwrite(f'{D}j_{F}/{f:03d}.png',quadro(f))
