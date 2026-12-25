import bpy,sys,json,math,random,os
import numpy as np
from mathutils import Vector,Matrix,Quaternion,Euler
A=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
FESTA,VEIC=(A[0].split(':')+[''])[:2];ARQ=FESTA+('_'+VEIC if VEIC else '');MODO=os.environ.get('MODO','');QUADROS,W,H,SPP=A[1],int(A[2]),int(A[3]),int(A[4]);NAT=FESTA=='natal';ANO=FESTA=='anonovo';D=os.path.dirname(os.path.abspath(__file__));R=5.2;random.seed(7);np.random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;col=S.collection
bpy.ops.import_scene.gltf(filepath=f'{D}/{ARQ}.glb');BOT=list(bpy.data.objects);vels=json.load(open(f'{D}/{ARQ}.json'));N=len(vels)
def lin(h):
    h=h.lstrip('#');c=[int(h[i:i+2],16)/255 for i in(0,2,4)];return tuple((x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4) for x in c)+(1,)
# ---------- materiais ----------
class No:
    def __init__(s,m):s.m=m;m.use_nodes=True;s.t=m.node_tree;s.t.nodes.clear();s.o=s.t.nodes.new('ShaderNodeOutputMaterial');s.p=s.t.nodes.new('ShaderNodeBsdfPrincipled');s.t.links.new(s.p.outputs[0],s.o.inputs[0])
    def n(s,k,**i):
        x=s.t.nodes.new('ShaderNode'+k)
        for a,v in i.items():
            if a.startswith('_'):setattr(x,a[1:],v)
            else:x.inputs[a.replace('_',' ')].default_value=v
        return x
    def l(s,a,b):s.t.links.new(a,b)
    def set(s,**k):
        for a,v in k.items():s.p.inputs[a.replace('_',' ')].default_value=v
        return s
    def coord(s,tipo='Object'):return s.n('TexCoord').outputs[tipo]
    def ruido(s,esc,det=4,rug=.55,c=None,tipo='Object'):
        x=s.n('TexNoise',Scale=esc,Detail=det,Roughness=rug);s.l(c or s.coord(tipo),x.inputs['Vector']);return x.outputs[0]
    def rampa(s,f,*pts):
        r=s.n('ValToRGB');e=r.color_ramp.elements
        while len(e)<len(pts):e.new(.5)
        for q,(p,c) in zip(e,pts):q.position=p;q.color=c if len(c)==4 else lin(c)
        s.l(f,r.inputs[0]);return r.outputs[0]
    def rel(s,f,forca=.3,dist=.02):
        b=s.n('Bump',Strength=forca,Distance=dist);s.l(f,b.inputs['Height'])
        ant=s.p.inputs['Normal'].links
        if ant:s.l(ant[0].from_socket,b.inputs['Normal'])
        s.l(b.outputs[0],s.p.inputs['Normal']);return s
def mat(nome,cor='#ffffff',rug=.5,**k):
    x=No(bpy.data.materials.new(nome));x.set(Base_Color=lin(cor),Roughness=rug,**k);return x
def variado(nome,cor,cor2,rug,esc,forca,dist=.02,**k):
    x=mat(nome,cor,rug,**k);r=x.ruido(esc);x.l(x.rampa(r,(.35,cor),(.65,cor2)),x.p.inputs['Base Color']);x.rel(x.ruido(esc*4,6,.65),forca,dist);return x.m
def aplica():
    ims={m.name:next((n.image for n in m.node_tree.nodes if n.type=='TEX_IMAGE'),None) for m in bpy.data.materials if m.node_tree};cores={}
    for m in bpy.data.materials:
        p=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None);cores[m.name]=tuple(p.inputs['Base Color'].default_value) if p else (1,1,1,1)
    for m in list(bpy.data.materials):
        if m.name.startswith('veic_'):
            p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Coat Weight'].default_value=.8;p.inputs['Coat Roughness'].default_value=.06;continue
        b=m.name.split('.')[0];c=cores[m.name];im=ims.get(m.name);x=No(m);x.set(Base_Color=c)
        if b=='visor':
            t=x.n('TexImage');t.image=im;t.name='CARA';u=x.n('UVMap');x.l(u.outputs[0],t.inputs[0]);x.l(t.outputs[0],x.p.inputs['Emission Color']);x.set(Base_Color=(.004,.003,.01,1),Roughness=.12,Emission_Strength=2.6,Coat_Weight=1,Coat_Roughness=.03)
        elif b=='logo':
            t=x.n('TexImage');t.image=im;x.l(t.outputs[0],x.p.inputs['Base Color']);x.l(t.outputs[1],x.p.inputs['Alpha']);x.set(Roughness=.35,Coat_Weight=.4)
        elif im and b.startswith('cor_ffffff') and im.size[0]==256:   # tela da mochila
            t=x.n('TexImage');t.image=im;x.l(t.outputs[0],x.p.inputs['Emission Color']);x.set(Base_Color=(.01,.01,.03,1),Roughness=.1,Emission_Strength=1.6,Coat_Weight=1)
        elif b in('casaco','casaco2'):   # tecido acetinado
            w=x.n('TexWave',Scale=34,Distortion=.4);x.l(x.coord('Object'),w.inputs[0]);w2=x.n('TexWave',Scale=34,Distortion=.4,_bands_direction='Y');x.l(x.coord('Object'),w2.inputs[0]);a=x.n('Math',_operation='ADD');x.l(w.outputs[1],a.inputs[0]);x.l(w2.outputs[1],a.inputs[1]);x.rel(a.outputs[0],.22,.006);x.rel(x.ruido(5,3,.5),.3,.05);x.set(Roughness=.52,Sheen_Weight=.55,Sheen_Roughness=.35,Sheen_Tint=(min(1,c[0]*2+.2),min(1,c[1]*2+.15),min(1,c[2]*2+.2),1))
        elif b in('luva','tenis','roxo'):
            v=x.n('TexVoronoi',Scale=30);x.l(x.coord('Object'),v.inputs[0]);x.rel(v.outputs[0],.16 if b!='roxo' else .05,.008);x.set(Roughness=.42 if b!='roxo' else .28,Coat_Weight=.25 if b!='roxo' else .7,Coat_Roughness=.18)
        elif b in('branco','perna'):
            x.set(Roughness=.3,Coat_Weight=.55,Coat_Roughness=.12,Subsurface_Weight=.12,Subsurface_Radius=(.06,.05,.08));x.rel(x.ruido(70,3,.6),.035,.004)
        elif b in('led',) or b.endswith('_luz'):x.set(Emission_Color=c if b!='led' else lin('#b4ff1a'),Emission_Strength=5.5 if b=='led' else 3.5,Roughness=.3)
        elif b=='lima':x.set(Roughness=.4,Coat_Weight=.3);x.rel(x.ruido(60),.08,.005)
        elif b=='ouro':x.set(Metallic=1,Roughness=.22);x.rel(x.ruido(14),.05,.01)
        elif b=='pelo':x.set(Base_Color=(.93,.93,.96,1),Roughness=.9,Sheen_Weight=.8,Subsurface_Weight=.3,Subsurface_Radius=(.1,.1,.1));x.rel(x.ruido(46,8,.75),.9,.05)
        elif b=='sola':x.set(Roughness=.55,Subsurface_Weight=.1);x.rel(x.ruido(50),.12,.006)
        elif b=='cor_a56bff':x.set(Roughness=.06,Transmission_Weight=.85,IOR=1.3,Alpha=.75,Coat_Weight=1)
        elif b=='cor_d01527':x.set(Roughness=.95,Sheen_Weight=1,Sheen_Roughness=.4,Sheen_Tint=(1,.35,.35,1));x.rel(x.ruido(60,8,.7),.5,.02)
        else:x.set(Roughness=.4,Coat_Weight=.3);x.rel(x.ruido(40),.07,.006)
aplica()
for o in BOT:
    if o.type=='MESH':
        for q in o.data.polygons:q.use_smooth=True
# troca o corpo simples pelo modelo detalhado; chapeu e enfeites de cada epoca ficam
sys.path.insert(0,D);import heroi
J={o.name:o for o in BOT};cor=lambda n,pd:next((tuple(m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value) for m in bpy.data.materials if m.name.split('.')[0]==n),pd)
def hexa(c):return '#'+''.join('%02x'%round(255*(x*12.92 if x<=.0031308 else 1.055*x**(1/2.4)-.055)) for x in c[:3])
c1,c2=(hexa(cor('casaco',(0,0,0,1))),hexa(cor('casaco2',(0,0,0,1))));print('casaco',c1,c2,flush=True)
def pai(o,ns):
    while o:
        if o.name in ns:return True
        o=o.parent
    return False
for o in list(BOT):
    if o.type=='MESH' and pai(o,('RAIZ',)) and (FESTA=='b2' or not pai(o,('CHAP','PAN'))):
        BOT.remove(o)
        if o.children:o.data=o.data.copy();o.data.clear_geometry()
        else:bpy.data.objects.remove(o)
bpy.context.view_layer.update();ci=J['CORPO'].matrix_world.inverted()
for o in list(BOT):
    if o.type=='MESH' and FESTA=='natal' and o.data.materials[0].name.startswith('pelo') and pai(o,('PAN',)):
        p=ci@(o.matrix_world@(sum((Vector(q) for q in o.bound_box),Vector())/8))
        if abs(p.x)<.2 and p.y<-.15 and p.z>.09:BOT.remove(o);bpy.data.objects.remove(o)
HM=heroi.materiais(**(dict(jaqueta='#470d80',jaq2='#2d0858') if FESTA=='b2' else dict(jaqueta=c1,jaq2=c2)));NO=heroi.monta(J,HM,bone=FESTA=='b2')
if VEIC in('car','van'):
    for o in NO:
        if any(o.name.startswith('H_'+k) for k in('COXA','JOE','PE_','QUADRIL')):bpy.data.objects.remove(o)
# pelo de verdade no gorro e na barra
if NAT:
    mp=mat('fio','#ffffff',.7,Sheen_Weight=.4).m
    for o in BOT:
        if o.type=='MESH' and o.data.materials and o.data.materials[0].name.startswith('pelo'):
            o.data.materials.append(mp);o.modifiers.new('p','PARTICLE_SYSTEM');s=o.particle_systems[0].settings;s.type='HAIR';s.count=1400 if max(o.dimensions)<.5 else 5200;s.hair_length=.013;s.material=2;s.hair_step=3;s.render_step=3;s.root_radius=.9;s.tip_radius=.15;s.radius_scale=.012;s.brownian_factor=.03;s.roughness_2=.05;s.roughness_endpoint=.04;s.use_advanced_hair=True
# ---------- mundo ----------
MUNDO=bpy.data.objects.new('mundo',None);col.objects.link(MUNDO)
def malha(nome,v,f,m,pai=MUNDO,suave=False,uv=None):
    me=bpy.data.meshes.new(nome);me.from_pydata([tuple(x) for x in v],[],f);me.update();o=bpy.data.objects.new(nome,me);col.objects.link(o)
    for q in (m if isinstance(m,list) else [m]):me.materials.append(q)
    if suave:
        for q in me.polygons:q.use_smooth=True
    o.parent=pai;return o
import bmesh
def prim(tipo,m,mt=Matrix(),bisel=0,suave=True,sub=2,pai=MUNDO,**k):
    b=bmesh.new()
    if tipo=='caixa':bmesh.ops.create_cube(b,size=1)
    elif tipo=='esfera':bmesh.ops.create_icosphere(b,subdivisions=k.get('d',3),radius=1)
    elif tipo=='cil':bmesh.ops.create_cone(b,cap_ends=True,segments=k.get('s',24),radius1=1,radius2=k.get('r2',1),depth=1)
    me=bpy.data.meshes.new(tipo);b.to_mesh(me);b.free();o=bpy.data.objects.new(tipo,me);col.objects.link(o);me.materials.append(m);o.parent=pai;o.matrix_local=mt
    if bisel:
        me.transform(Matrix.Diagonal((*mt.to_scale(),1)));o.matrix_local=Matrix.Translation(mt.to_translation())@mt.to_quaternion().to_matrix().to_4x4();x=o.modifiers.new('b','BEVEL');x.width=bisel;x.segments=sub
    for q in me.polygons:q.use_smooth=suave
    if tipo!='esfera' and suave:
        x=o.modifiers.new('w','WEIGHTED_NORMAL') if bisel else None
        if not bisel:me.set_sharp_from_angle(angle=.9)
    return o
def base(lat,lon,giro=0):   # quadro local: z para fora do planeta, y = sentido da rua
    n=Vector((math.sin(lat),-math.cos(lat)*math.sin(lon),math.cos(lat)*math.cos(lon)));y=Vector((0,-math.cos(lon),-math.sin(lon)));x=y.cross(n).normalized();y=n.cross(x)
    return Matrix.Translation(n*R)@Matrix((x,y,n)).transposed().to_4x4()@Matrix.Rotation(giro,4,'Z')
def T(x,y,z,sx=1,sy=None,sz=None,r=(0,0,0)):return Matrix.Translation((x,y,z))@Euler(r).to_matrix().to_4x4()@Matrix.Diagonal((sx,sx if sy is None else sy,sx if sz is None else sz,1))
# chão
if NAT:
    g=mat('neve','#f2f6ff',.55,Subsurface_Weight=.5,Subsurface_Radius=(.12,.16,.25),Subsurface_Scale=.6);g.rel(g.ruido(1.6,4,.5),.5,.25);g.rel(g.ruido(60,4,.7),.25,.01);v=g.n('TexVoronoi',Scale=420);g.l(g.coord(),v.inputs[0]);g.l(g.rampa(v.outputs[0],(.0,(1,1,1,1)),(.06,(0,0,0,1))),g.p.inputs['Coat Weight']);g.set(Coat_Roughness=.05);G=g.m
else:
    g=mat('grama','#5fae3c',.8);g.l(g.rampa(g.ruido(2.2,5,.6),(.3,'#2f7a2e'),(.5,'#58a83a'),(.72,'#93cf4a')),g.p.inputs['Base Color']);g.rel(g.ruido(38,8,.7),.6,.04);G=g.m
bola=prim('esfera',G,Matrix.Diagonal((R,R,R,1)),d=6)
LA=.175 # meia largura da rua em rad
if not NAT:   # folhas de grama
    n=64000;th=np.random.uniform(0,2*math.pi,n);la=np.random.uniform(LA+.035,1.25,n)*np.random.choice([-1,1],n);la=np.where(np.random.rand(n)<np.cos(la),la,np.sign(la)*np.random.uniform(LA+.035,.7,n));no=np.stack([np.sin(la),-np.cos(la)*np.sin(th),np.cos(la)*np.cos(th)],1);r=np.random.normal(size=(n,3));tg=np.cross(no,r);tg/=np.linalg.norm(tg,axis=1)[:,None];bt=np.cross(no,tg);p=no*R;h=np.random.uniform(.05,.15,n)[:,None];w=np.random.uniform(.008,.016,n)[:,None];cur=np.random.uniform(.02,.09,n)[:,None]
    V=np.stack([p-tg*w,p+tg*w,p+no*h*.6+tg*w*.7+bt*cur*.35,p+no*h*.6-tg*w*.7+bt*cur*.35,p+no*h+bt*cur],1).reshape(-1,3);F=[]
    for i in range(n):a=i*5;F+=[(a,a+1,a+2,a+3),(a+3,a+2,a+4)]
    m=mat('folha','#6fbf3f',.55,Subsurface_Weight=.15);oi=m.n('NewGeometry');m.l(m.rampa(oi.outputs['Random Per Island'],(0,'#2f8031'),(.5,'#66b83c'),(1,'#b5e05a')),m.p.inputs['Base Color']);malha('capim',V,F,m.m)
def anel(la0,la1,r,m,n=220,k=6):
    V=[];F=[]
    for i in range(n):
        lo=i/n*2*math.pi
        for j in range(k+1):la=la0+(la1-la0)*j/k;V.append((math.sin(la)*r,-math.cos(la)*math.sin(lo)*r,math.cos(la)*math.cos(lo)*r))
    for i in range(n):
        for j in range(k):a=i*(k+1)+j;b=((i+1)%n)*(k+1)+j;F.append((a,a+1,b+1,b))
    return malha('anel',V,F,m,suave=True)
a=mat('asfalto','#4a4363',.75);nn=a.ruido(110,6,.7);a.l(a.rampa(nn,(.3,'#2b2540'),(.5,'#453d61'),(.75,'#6d648c')),a.p.inputs['Base Color']);a.rel(nn,.55,.02);a.rel(a.ruido(2.5),.25,.05)
if NAT:   # neve pisada nas bordas
    pass
anel(-LA,LA,R+.045,a.m)
cal=variado('meiofio','#d9d2e6','#b9b0cc',.7,9,.25);lm=mat('friso','#a8e01c',.42,Coat_Weight=.3);lm.rel(lm.ruido(60),.15,.006)
for s in(-1,1):
    for i in range(96):prim('caixa',lm.m if i%2 else cal,base(s*(LA+.022),i/96*2*math.pi)@T(0,0,.045,.17,2*math.pi*R/96*.955,.17),bisel=.028)
fx=mat('faixa','#f6f2ff',.6);w=fx.ruido(26,6,.7);fx.l(fx.rampa(w,(.36,'#8f86ab'),(.45,'#f6f2ff')),fx.p.inputs['Base Color'])
for i in range(24):prim('caixa',fx.m,base(0,i/24*2*math.pi)@T(0,0,.05,.13,.62,.012),bisel=.004)
# casas
PAR=['#fff0dc','#d9c4ff','#ffc9ab','#b7e6cf','#ffe08a','#aecbff'];TEL=['#d9552b','#6a2bd0','#ee8a3f','#c9402a'];mad=variado('madeira','#7a4526','#5a2f18',.6,7,.4);vid=mat('vidro','#ffcf7a',.12,Emission_Color=lin('#ffb84a'),Emission_Strength=2.2 if (NAT or ANO) else .7,Coat_Weight=1).m;cx=mat('caixilho','#ffffff',.45).m;PM=[variado('reboco%d'%i,c,c,.85,4,.5,.025) for i,c in enumerate(PAR)];TM=[variado('telha%d'%i,c,c,.6,12,.3) for i,c in enumerate(TEL)];nv=bpy.data.materials.get('neve') or mat('neve2','#ffffff',.6).m
LUZ=[mat('lz%d'%i,c,.3,Emission_Color=lin(c),Emission_Strength=7).m for i,c in enumerate(['#ff3b3b','#ffc52e','#38e07b','#4fb8ff'])]
def casa(B,w,d,h,pi,ti,lado):
    prim('caixa',PM[pi],B@T(0,0,h/2,w,d,h),bisel=.045);prim('caixa',cal,B@T(0,0,.05,w+.12,d+.12,.14),bisel=.03);al=.5*w*.78;inc=math.atan2(al,w/2+.0);L=math.hypot(w/2+.12,al+.1)
    V=[(-w/2,-d/2+.02,h),(w/2,-d/2+.02,h),(0,-d/2+.02,h+al),(-w/2,d/2-.02,h),(w/2,d/2-.02,h),(0,d/2-.02,h+al)];o=malha('oitao',V,[(0,1,2),(3,5,4)],PM[pi]);o.matrix_local=B
    nl,nc=5,9
    for s in(-1,1):
        for i in range(nl):
            for j in range(nc):
                u=(i+.5)/nl;x=s*(w/2+.13)*(1-u);z=h-.06+(al+.12)*u;prim('cil',TM[ti],B@T(x,(j+.5)/nc*(d+.26)-(d+.26)/2,z+.035,.07,.075,L/nl*1.22,r=(0,-s*(math.pi/2-inc),0)),s=10)
    prim('cil',TM[ti],B@T(0,0,h+al+.09,.085,.085,d+.3,r=(math.pi/2,0,0)),s=12)
    if NAT:
        for s in(-1,1):
            o=prim('caixa',nv,B@T(s*(w/4+.04),0,h+al/2+.13,L*1.02,d+.24,.13,r=(0,s*inc,0)),bisel=.06,sub=4)
    f=-lado
    def jan(y,z,q=.27):
        prim('caixa',cx,B@T(f*w/2,y,z,.07,q+.1,q*1.25+.1),bisel=.015);prim('caixa',vid,B@T(f*(w/2+.022),y,z,.05,q,q*1.25),bisel=.008);prim('caixa',cx,B@T(f*(w/2+.045),y,z,.02,.025,q*1.25));prim('caixa',cx,B@T(f*(w/2+.045),y,z,.02,q,.025));prim('caixa',mad,B@T(f*(w/2+.07),y,z-q*.8,.13,q+.14,.05),bisel=.012)
        if NAT:prim('caixa',nv,B@T(f*(w/2+.08),y,z-q*.8+.045,.12,q+.1,.05),bisel=.022)
    prim('caixa',cx,B@T(f*w/2,0,.36,.07,.42,.76),bisel=.015);prim('caixa',mad,B@T(f*(w/2+.025),0,.34,.06,.32,.68),bisel=.02);prim('esfera',bpy.data.materials.get('ouro') or lm.m,B@T(f*(w/2+.07),.1,.34,.022),d=2)
    for y in(-d*.31,d*.31):
        jan(y,.55)
        if h>1.5:jan(y,1.35)
    if h>1.5:jan(0,1.35)
    ch=B@T(w*.22,d*.25,h+al*.85);prim('caixa',variado('tijolo%d'%random.randint(0,9999),'#a8543a','#8c3f2a',.8,8,.4),ch@T(0,0,0,.2,.2,.55),bisel=.02)
    if NAT:
        prim('caixa',nv,ch@T(0,0,.3,.24,.24,.09),bisel=.04)
        for i in range(11):t=i/10;prim('esfera',LUZ[i%4],B@T(f*(w/2+.17),(t-.5)*(d+.1),h-.1-math.sin(t*math.pi*3)**2*.07,.038),d=2)
def folhas(n,raio,cent,m,esc=.07,achata=1):
    c=np.array(cent);q=np.random.normal(size=(n,3));q/=np.linalg.norm(q,axis=1)[:,None];p=c[np.random.randint(0,len(c),n)][:,:3]+q*np.array([1,1,achata])*raio*np.random.uniform(.75,1.05,n)[:,None];r=np.random.normal(size=(n,3));a=np.cross(q,r);a/=np.linalg.norm(a,axis=1)[:,None];b=np.cross(q,a)*.55+q*.5;e=(esc*np.random.uniform(.6,1.3,n))[:,None];V=np.stack([p-a*e*.45,p+b*e*.3+a*0-a*e*0,p+a*e*.45,p+b*e*1.3],1).reshape(-1,3);return V,[(i*4,i*4+1,i*4+2,i*4+3) for i in range(n)]
def folm(nome,a,b,c):
    m=mat(nome,b,.5,Subsurface_Weight=.2,Subsurface_Radius=(.05,.08,.02));g=m.n('NewGeometry');m.l(m.rampa(g.outputs['Random Per Island'],(0,a),(.5,b),(1,c)),m.p.inputs['Base Color']);return m.m
FV=folm('fv','#1f6b38','#3f9d47','#86cf55');FA=folm('fa','#c97a12','#f0b429','#ffd866');PN=folm('pn','#0f4a30','#1f7046','#4c9e68');NU=mat('miolo','#1f5a30',.9).m
def arvore(B,e,m):
    prim('cil',mad,B@T(0,0,.35*e,.075*e,.075*e,.8*e),r2=.6,s=12);C=[(0,0,1.05*e),(.26*e,.1*e,.9*e),(-.24*e,-.12*e,.92*e),(.02*e,.26*e,.95*e),(0,-.1*e,1.32*e)]
    for c in C:prim('esfera',NU,B@T(*c,.3*e),d=2)
    V,F=folhas(2300,.37*e,C,m,.1*e);o=malha('copa',V,F,m);o.matrix_local=B
def pinheiro(B,e):
    prim('cil',mad,B@T(0,0,.2*e,.09*e,.09*e,.5*e),s=12);V=[];F=[];Vn=[];Fn=[]
    for k in range(6):
        z=(.42+k*.3)*e;r=(.72-k*.115)*e;n=int(420-k*50)
        for i in range(n):
            a=random.random()*6.283;t=random.random()**.6;q=r*t;zz=z+(1-t)*.34*e+random.uniform(-.03,.03);d=Vector((math.cos(a),math.sin(a),-.38));p=Vector((math.cos(a)*q,math.sin(a)*q,zz));c=Vector((-math.sin(a),math.cos(a),random.uniform(-.4,.4)))*.022*e;L=.17*e;L0,L1=(Vn,Fn) if random.random()<.33 and t>.45 else (V,F);b=len(L0);up=Vector((0,0,.03 if L0 is Vn else 0));L0+=[p-c+up,p+c+up,p+d*L+up];L1.append((b,b+1,b+2))
    for a,b,m in((V,F,PN),(Vn,Fn,nv)):
        if a:o=malha('pin',a,b,m);o.matrix_local=B
    for i in range(20):
        k=i/20;a=i*2.4;r=(.7-.6*k)*e;prim('esfera',LUZ[i%4],B@T(math.cos(a)*r,math.sin(a)*r,(.45+1.55*k)*e,.045*e),d=3)
    s=[];n=10
    for i in range(n):a=i/n*6.283+math.pi/2;q=(.17 if i%2==0 else .07)*e;s.append((0,math.cos(a)*q,math.sin(a)*q))
    st=mat('estrela%d'%random.randint(0,9999),'#ffd23f',.25,Emission_Color=lin('#ffb400'),Emission_Strength=4).m;V=[(.05*e,0,0),(-.05*e,0,0)]+s;o=malha('est',V,[(0,2+i,2+(i+1)%n) for i in range(n)]+[(1,2+(i+1)%n,2+i) for i in range(n)],st);o.matrix_local=B@T(0,0,2.28*e)
def presente(B,e,c,f):
    a=mat('pp%d'%random.randint(0,9999),c,.35,Coat_Weight=.4);a.rel(a.ruido(8),.12,.02);b=mat('ft%d'%random.randint(0,9999),f,.3,Sheen_Weight=.5).m;prim('caixa',a.m,B@T(0,0,.2*e,.42*e,.42*e,.36*e),bisel=.018);prim('caixa',a.m,B@T(0,0,.37*e,.47*e,.47*e,.09*e),bisel=.018)
    prim('caixa',b,B@T(0,0,.215*e,.435*e,.09*e,.4*e),bisel=.008);prim('caixa',b,B@T(0,0,.215*e,.09*e,.435*e,.4*e),bisel=.008)
    for s in(-1,1):prim('esfera',b,B@T(s*.085*e,0,.47*e,.1*e,.05*e,.06*e,r=(0,s*-.5,0)),d=2)
def poste(B,lado):
    m=mat('ferro%d'%random.randint(0,9999),'#2a1c4a',.35,Metallic=.7).m;prim('cil',m,B@T(0,0,.65,.03,.03,1.3),s=12);prim('cil',m,B@T(0,0,.05,.075,.075,.12),s=14);prim('esfera',mat('lamp%d'%random.randint(0,9999),'#ffe2a0',.3,Emission_Color=lin('#ffc766'),Emission_Strength=9).m,B@T(0,0,1.36,.1),d=3);prim('cil',m,B@T(0,0,1.47,.13,.13,.07),r2=.3,s=16)
    if NAT:prim('esfera',nv,B@T(0,0,1.52,.1,.1,.05),d=3)
for s in(-1,1):
    for i in range(11):
        lo=(i+(.5 if s>0 else 0))/11*2*math.pi;la=.41 if s>0 else -.375
        if i%3==2:
            pinheiro(base(la,lo),.98) if NAT else arvore(base(la,lo),1.15,FA if i%2 else FV)
        else:casa(base(la,lo),1.25,1.35,1.95 if s<0 and (i*7+s)%4==1 else 1.12 if s<0 else .95,(i*2+(s>0))%6,(i+(s>0)*2)%4,s)
        B=base(s*.245,lo+.285)
        if i%2:poste(B,s)
        elif NAT:presente(B,.95,['#e02b36','#1f9d57','#7a35e0','#f0a818'][i%4],['#fff4d6','#ffd23f','#b6ef2b','#e02b36'][i%4]);presente(B@T(.05,.42,0),.6,['#7a35e0','#e02b36','#f0a818','#1f9d57'][i%4],'#ffffff')
        else:
            C=[(0,0,.13),(.12,.1,.1),(-.1,.12,.11)];V,F=folhas(420,.16,C,FV,.075);o=malha('moita',V,F,FV);o.matrix_local=B
            for k in range(9):a=random.random()*6.28;prim('esfera',LUZ[k%4] if ANO else mat('flor%d'%random.randint(0,9999),['#ff7ab8','#ffd23f','#ffffff'][k%3],.6,Subsurface_Weight=.2).m,B@T(math.cos(a)*.17,math.sin(a)*.17,.17+random.random()*.12,.032),d=2)
        for sl in(.60,.80,1.0):
            for k in range(1):
                BB=base(s*sl,lo+random.random()*.4);pinheiro(BB,.75) if NAT else arvore(BB,.95,FV)
# giro do planeta
ang=-1.08+.30
for f,v in enumerate(vels):ang-=v/24/R*.72;MUNDO.rotation_euler=(ang,0,0);MUNDO.keyframe_insert('rotation_euler',frame=f)
# nuvens
nm=mat('nuvem','#ffffff',.9,Subsurface_Weight=.6,Subsurface_Radius=(.5,.5,.6),Sheen_Weight=.4);nm.rel(nm.ruido(5,6,.6),.35,.08)
for i,(x,y,z,e) in enumerate([(-3.5,2.2,8.2,.75),(3.3,3.4,9.6,.85),(-2.9,5,11.4,.7),(3.9,-1.2,4.2,.62),(-4.2,-1.5,3.0,.6)]):
    g=bpy.data.objects.new('nv',None);col.objects.link(g);b=bmesh.new()
    for k in range(9):
        q=bmesh.ops.create_icosphere(b,subdivisions=3,radius=random.uniform(.32,.6));bmesh.ops.translate(b,verts=q['verts'],vec=((k-4)*.27,random.uniform(-.2,.2),random.uniform(-.05,.28)-abs(k-4)*.055))
    me=bpy.data.meshes.new('nv');b.to_mesh(me);b.free();o=bpy.data.objects.new('nuv',me);col.objects.link(o);me.materials.append(nm.m);r=o.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=.06;r.use_smooth_shade=True;q=o.modifiers.new('s','SMOOTH');q.iterations=6;o.scale=(e,e,e);o.location=(x,y,z);o.keyframe_insert('location',frame=0);o.location=(x+(.5 if x<0 else -.5),y,z+.12);o.keyframe_insert('location',frame=N)
# neve caindo / fogos
if NAT:
    fl=mat('floco','#ffffff',.6,Emission_Color=(1,1,1,1),Emission_Strength=.5).m;me=bpy.data.meshes.new('fl');b=bmesh.new();bmesh.ops.create_icosphere(b,subdivisions=2,radius=.035);b.to_mesh(me);b.free();me.materials.append(fl)
    for i in range(330):o=bpy.data.objects.new('fl',me);col.objects.link(o);x,y,z=random.uniform(-5,5),random.uniform(-9,7),random.uniform(0,17);e=random.uniform(.5,1.25);o.scale=(e,e,e);o.location=(x,y,z);o.keyframe_insert('location',frame=0);o.location=(x+random.uniform(-.7,.7),y,z-random.uniform(2.4,4.2));o.keyframe_insert('location',frame=N)
if ANO:
    for k,(x,z,t0,c) in enumerate([(-2.7,12.6,6,'#ffc53d'),(2.6,14.2,16,'#ff5fa8'),(-1.2,15.6,28,'#5fd0ff'),(3.1,11.6,38,'#ffc53d'),(-3.1,13.8,48,'#b6ef2b'),(1.2,15.2,56,'#ff5fa8')]):
        m=mat('fg%d'%k,c,.4,Emission_Color=lin(c),Emission_Strength=16);ms=bpy.data.meshes.new('fg');b=bmesh.new();bmesh.ops.create_icosphere(b,subdivisions=1,radius=.05);b.to_mesh(ms);b.free();ms.materials.append(m.m)
        for i in range(75):
            a=random.random()*6.283;h=math.acos(2*random.random()-1);d=Vector((math.sin(h)*math.cos(a),math.sin(h)*math.sin(a),math.cos(h)))*random.uniform(1.5,2.0);o=bpy.data.objects.new('fg',ms);col.objects.link(o)
            for f in range(0,27,3):
                u=f/24;o.location=Vector((x,9,z))+d*(1-math.exp(-u*3.6))+Vector((0,0,-u*u*.7));o.scale=(max(.001,1-u/1.1),)*3;o.keyframe_insert('location',frame=t0+f);o.keyframe_insert('scale',frame=t0+f)
            o.scale=(0,0,0);o.keyframe_insert('scale',frame=t0-1);o.keyframe_insert('scale',frame=0)
# céu
C=dict(natal=('#12082e','#4a1a63','#d1466f'),anonovo=('#070620','#2a1470','#8a3fd0')).get(FESTA,('#2a0f78','#7a35e0','#ffb3a0'))
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;t=w.node_tree;bg=t.nodes['Background'];tc=t.nodes.new('ShaderNodeTexCoord');mp=t.nodes.new('ShaderNodeSeparateXYZ');rp=t.nodes.new('ShaderNodeValToRGB');t.links.new(tc.outputs['Window'],mp.inputs[0]);t.links.new(mp.outputs[1],rp.inputs[0]);e=rp.color_ramp.elements;e.new(.5)
for q,p,c in zip(e,(0.05,.5,1),reversed(C)):q.position=p;q.color=lin(c)
lp=t.nodes.new('ShaderNodeLightPath');b2=t.nodes.new('ShaderNodeBackground');b2.inputs[0].default_value=lin('#a88cff' if not NAT else '#a99bff');b2.inputs[1].default_value=.55 if not (NAT or ANO) else .34;mx=t.nodes.new('ShaderNodeMixShader');t.links.new(rp.outputs[0],bg.inputs[0]);t.links.new(lp.outputs['Is Camera Ray'],mx.inputs[0]);t.links.new(b2.outputs[0],mx.inputs[1]);t.links.new(bg.outputs[0],mx.inputs[2]);t.links.new(mx.outputs[0],t.nodes['World Output'].inputs[0])
es=mat('astro','#ffffff',.5,Emission_Color=(1,.95,1,1),Emission_Strength=5).m;ms=bpy.data.meshes.new('as');b=bmesh.new();bmesh.ops.create_icosphere(b,subdivisions=1,radius=.05);b.to_mesh(ms);b.free();ms.materials.append(es)
for i in range(0):o=bpy.data.objects.new('as',ms);col.objects.link(o);o.location=(random.uniform(-11,11),24,random.uniform(-6,26));q=random.uniform(.5,1.0);o.scale=(q,q,q)
def luz(p,alvo,en,cor,tam):
    l=bpy.data.lights.new('l','AREA');l.energy=en;l.color=lin(cor)[:3];l.size=tam;o=bpy.data.objects.new('l',l);col.objects.link(o);o.location=p;o.rotation_euler=(Vector(alvo)-Vector(p)).to_track_quat('-Z','Y').to_euler()
al=(0,0,R+1.4);q=.75 if (NAT or ANO) else 1
luz((-6,-8.5,14),al,2100*q,'#ffe3bd',3.2);luz((7,4,10.5),al,1900,'#a06bff',3);luz((-6.5,5,8.5),al,900,'#c8ff5a' if not NAT else '#7fb4ff',2.4);luz((5,-11,6),al,420,'#d9ccff',6)
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);col.objects.link(co);S.camera=co;cam.lens=62;cam.sensor_fit='VERTICAL';cam.sensor_height=36;cam.dof.use_dof=True;fo=bpy.data.objects.new('fo',None);col.objects.link(fo);fo.location=(0,-.45,R+2.4);cam.dof.focus_object=fo;cam.dof.aperture_fstop=.7
ez=lambda x:(lambda t:t*t*(3-2*t))(max(0,min(1,x)))
for f in range(N):
    t=f/24;k=ez((t-.2)/2.9);a=.10+(.50 if VEIC else -.2)*k;d=24-7.6*k;co.location=(math.sin(a)*d,-math.cos(a)*d,R+3.9-.9*k);v=Vector((0,0,R+.3+1.35*k))-co.location;co.rotation_euler=v.to_track_quat('-Z','Y').to_euler();co.keyframe_insert('location',frame=f);co.keyframe_insert('rotation_euler',frame=f)
# ---------- camadas ----------
bpy.context.view_layer.update();ANT=set(bpy.data.objects);BOTS={o for o in ANT if pai(o,('RAIZ',))}
CORF={'chines':['#ff2a2a','#ffc62e'],'carnaval':['#ff2d95','#23c9ff','#ffd400','#7be04a','#9a4dff'],'flores':['#ff8fc7','#ffffff','#c99bff'],'patrick':['#2fbf5f','#ffffff','#ffb02e'],'pascoa':['#ff9ec4','#ffe27a','#9be7c4','#a9c8ff'],'namorados':['#ff2f5f','#ff9fbf','#ffffff'],'festa':['#ff4fa0','#ffd23f','#4fd2ff','#8ee04a'],'junina':['#ff3b3b','#ffd23f','#2fc46b','#3f8cff','#ff8a2a'],'pais':['#ffd23f','#4fa3ff','#ffffff'],'brasil':['#ffd21f','#12a552','#2f6bff'],'diwali':['#ffb800','#ff6a1a','#ff4fa0'],'halloween':['#ff7a18','#7a3fd0','#1d1330']}.get(FESTA,[])
if MODO=='ceu':
    for o in BOTS:
        if o.type=='MESH':o.hide_render=True
if MODO=='capa':
    E=[mat('enf%d'%i,c,.4,Coat_Weight=.4,**(dict(Emission_Color=lin(c),Emission_Strength=.9 if FESTA in('chines','diwali') else .12)) ).m for i,c in enumerate(CORF)];ou=mat('ourof','#ffc62e',.25,Metallic=.8).m;fio=mat('fiof','#2a1c4a',.6).m
    def peca(B,k,z=0):
        m=E[k%len(E)]
        if FESTA in('chines','diwali'):prim('esfera',m,B@T(0,0,-.16,.15,.15,.125));prim('cil',ou,B@T(0,0,-.04,.06,.06,.03));prim('cil',ou,B@T(0,0,-.29,.06,.06,.03));prim('cil',ou,B@T(0,0,-.38,.012,.012,.14))
        elif FESTA=='halloween' and k%2==0:prim('esfera',m,B@T(0,0,-.13,.15,.15,.12));prim('cil',E[2],B@T(0,0,.0,.02,.02,.06))
        elif FESTA=='pascoa':prim('esfera',m,B@T(0,0,-.15,.1,.1,.135))
        elif FESTA in('namorados','flores'):
            h=[]
            for q in range(28):
                a=q/28*2*math.pi
                if FESTA=='namorados':x,y=.0105*16*math.sin(a)**3,.0105*(13*math.cos(a)-5*math.cos(2*a)-2*math.cos(3*a)-math.cos(4*a))
                else:r=.1+.05*math.cos(5*a);x,y=r*math.cos(a),r*math.sin(a)
                h.append((x,y))
            n=len(h);o=malha('hh',[(x,-.03,y) for x,y in h]+[(x,.03,y) for x,y in h],[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)],m);o.matrix_local=B@T(0,0,-.17)
            if FESTA=='flores':prim('esfera',ou,B@T(0,-.04,-.17,.045,.03,.045))
        else:
            ju=FESTA=='junina';V=[(-.13,0,0),(.13,0,0),(.13,0,-.3),(0,0,-.2 if ju else -.36),(-.13,0,-.3)] if ju else [(-.12,0,0),(.12,0,0),(0,0,-.3)];o=malha('bd',V,[tuple(range(len(V)))],m);o.matrix_local=B
    for i in range(11):   # varais de lado a lado da rua
        lo=(i+.12)/11*2*math.pi;B=base(0,lo);L_,H_=1.42,2.15;ant=None
        for s in(-1,1):prim('cil',fio,B@T(s*L_,0,H_/2-.1,.035,.035,H_+.2),s=10);prim('esfera',ou,B@T(s*L_,0,H_+.05,.07))
        n=11
        for k in range(n+1):
            t=k/n;x=(t*2-1)*L_;z=H_-.34*(1-(2*t-1)**2);q=Vector((x,0,z))
            if ant:d=q-ant;prim('cil',fio,B@Matrix.Translation((q+ant)/2)@d.to_track_quat('Z','Y').to_matrix().to_4x4()@Matrix.Diagonal((.011,.011,d.length,1)),s=6)
            ant=q
            if 0<k<n:peca(B@T(x,0,z),k)
    for i in range(22):   # coisas no chao, na beira da rua
        s=-1 if i%2 else 1;B=base(s*.3,(i+.3)/22*2*math.pi);m=E[i%len(E)]
        if FESTA=='pascoa':prim('esfera',m,B@T(0,0,.17,.14,.14,.19));prim('esfera',E[(i+1)%len(E)],B@T(.24,.1,.12,.1,.1,.135))
        elif FESTA=='halloween':
            for a in range(6):prim('esfera',E[0],B@T(.075*math.cos(a*1.047),.075*math.sin(a*1.047),.17,.13,.13,.15))
            prim('cil',mat('cabo','#3f7a2a',.7).m,B@T(0,0,.35,.03,.03,.1))
        elif FESTA=='diwali':prim('cil',ou,B@T(0,0,.06,.13,.13,.08));prim('esfera',mat('chama','#ffb02e',.3,Emission_Color=lin('#ff9a1f'),Emission_Strength=14).m,B@T(0,0,.19,.045,.045,.09))
        elif FESTA=='junina' and i%4==0:
            for a in range(5):prim('cil',mad,B@T(0,0,.12,.05,.05,.55,r=(1.35,0,a*1.257)))
            fo_=mat('fogo','#ff8a1f',.3,Emission_Color=lin('#ff6a10'),Emission_Strength=12).m
            for a in range(4):prim('esfera',fo_,B@T(.06*math.cos(a*1.6),.06*math.sin(a*1.6),.32+.05*a,.1-.015*a,.1-.015*a,.2))
        elif FESTA in('festa','pais','brasil','patrick','carnaval'):
            for a,(x,z) in enumerate([(-.1,.75),(.1,.9),(0,1.1)]):prim('esfera',E[(i+a)%len(E)],B@T(x,0,z,.14,.14,.17));prim('cil',fio,B@T(x/2,0,z/2,.006,.006,z))
if MODO in('capa','ceu'):
    bpy.context.view_layer.update()
    for o in bpy.data.objects:
        if o in ANT and o not in BOTS and o.type in('MESH','CURVE'):
            if o.name.startswith(('capim','as','copa','pin')) and o.name.split('.')[0] in('capim','as'):o.hide_render=True
            elif o.name.split('.')[0]=='nuv':o.is_holdout=True
            else:o.is_holdout=True
    # tudo o que gira junto vira poucas pecas: cada quadro prepara muito mais rapido
    dg=bpy.context.evaluated_depsgraph_get();grupos={}
    for o in list(bpy.data.objects):
        if o in BOTS or o.type!='MESH' or o.hide_render:continue
        p=o
        while p.parent:p=p.parent
        if p!=MUNDO:continue
        k='hold' if o.is_holdout else 'enf';grupos.setdefault(k,[]).append(o)
    iv=MUNDO.matrix_world.inverted()
    for k,l in grupos.items():
        V=[];F=[];MI=[];ms=[];nv_=0;sm=[]
        for o in l:
            e=o.evaluated_get(dg);me=e.to_mesh();w=iv@o.matrix_world;c=np.empty(len(me.vertices)*3,np.float32);me.vertices.foreach_get('co',c);c=c.reshape(-1,3);W_=np.array(w);V.append(c@W_[:3,:3].T+W_[:3,3])
            mm=[m for m in o.data.materials] or [None]
            for q in me.polygons:F.append(tuple(i+nv_ for i in q.vertices));m=mm[min(q.material_index,len(mm)-1)];(ms.append(m) if m not in ms else None);MI.append(ms.index(m));sm.append(q.use_smooth)
            nv_+=len(c);e.to_mesh_clear()
        me=bpy.data.meshes.new(k);me.from_pydata(np.concatenate(V).tolist(),[],F);[me.materials.append(m) for m in ms];me.polygons.foreach_set('material_index',MI);me.polygons.foreach_set('use_smooth',sm);me.update();o=bpy.data.objects.new(k,me);col.objects.link(o);o.parent=MUNDO;o.is_holdout=k=='hold'
        for x in l:bpy.data.objects.remove(x)
if MODO=='base':
    for o in BOTS:o.visible_camera=False
# ---------- render ----------
S.render.engine='CYCLES';c=S.cycles;c.device='CPU';c.samples=SPP;c.use_adaptive_sampling=True;c.adaptive_threshold=.06;c.use_denoising=True;c.denoiser='OPENIMAGEDENOISE';c.denoising_prefilter='FAST';c.max_bounces=5;c.diffuse_bounces=2;c.glossy_bounces=3;c.transmission_bounces=4;c.transparent_max_bounces=6;c.caustics_reflective=c.caustics_refractive=False;c.sample_clamp_indirect=4
S.render.film_transparent=bool(MODO);
if MODO=='ceu':
    c.max_bounces=0;c.use_denoising=False;S.render.film_transparent=False;S.render.use_motion_blur=False
    w=S.world;w.node_tree.nodes.clear();x=w.node_tree.nodes.new('ShaderNodeOutputWorld');y=w.node_tree.nodes.new('ShaderNodeBackground');y.inputs[0].default_value=(1,1,1,1);w.node_tree.links.new(y.outputs[0],x.inputs[0])
S.render.image_settings.color_mode='RGBA';S.render.use_persistent_data=True;S.render.resolution_x=W;S.render.resolution_y=H;S.render.resolution_percentage=100;S.render.use_motion_blur=MODO!='capa';S.render.motion_blur_shutter=.35;S.view_settings.view_transform='Khronos PBR Neutral'
try:S.view_settings.look='AgX - Medium High Contrast'
except Exception:pass
S.view_settings.exposure=.0;S.render.image_settings.file_format='PNG';S.render.threads_mode='AUTO';S.render.fps=24
cara={k:bpy.data.images.load(f'{D}/cara_{k}.png',check_existing=True) for k in('atento','feliz','pisca','estrelas')};vm=[HM['cara']]
expr=lambda f:'atento' if f<11 else 'estrelas' if (NAT or ANO) and 56<=f<66 else 'pisca' if f in(33,34) else 'feliz'
if os.environ.get('SALVA'):
    bpy.ops.file.pack_all();p=f'/mnt/user-data/outputs/{FESTA}.blend';bpy.ops.wm.save_as_mainfile(filepath=p,compress=True);print('BLEND',os.path.getsize(p)/1e6);sys.exit()
import time
fs=range(*[int(x) for x in QUADROS.split(':')]) if ':' in QUADROS else [int(x) for x in QUADROS.split(',')]
SAI=f'{D}/k_{MODO}_{ARQ}';os.makedirs(SAI,exist_ok=True)
for f in fs:
    p=f'{SAI}/{f:03d}.png'
    if os.path.exists(p) and ':' in QUADROS:continue
    t=time.time();S.frame_set(f)
    for m in vm:m.node_tree.nodes['CARA'].image=cara[expr(f)]
    S.render.filepath=p;bpy.ops.render.render(write_still=True);print('QUADRO',f,round(time.time()-t,1),flush=True)
