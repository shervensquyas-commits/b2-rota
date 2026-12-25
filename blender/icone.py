# ícone do app em 3D, com o enfeite de cada festa: python3 icone.py <festa|base> <saida.png> [lado] [amostras]
import bpy,sys,math,random
from mathutils import Vector,Matrix
from shapely.geometry import Polygon
from shapely.ops import unary_union
festa,saida=sys.argv[1:3];LADO=int(sys.argv[3]) if len(sys.argv)>3 else 1024;AM=int(sys.argv[4]) if len(sys.argv)>4 else 96
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;C=S.collection
def cor(h):h=h.lstrip('#');return tuple(((int(h[i:i+2],16)/255+.055)/1.055)**2.4 if int(h[i:i+2],16)>10 else int(h[i:i+2],16)/3295 for i in(0,2,4))+(1,)
def mat(h,rug=.28,coat=.7,emi=0,sheen=0,metal=0):
    m=bpy.data.materials.new('m');m.use_nodes=True;p=m.node_tree.nodes['Principled BSDF'];p.inputs['Base Color'].default_value=cor(h);p.inputs['Roughness'].default_value=rug;p.inputs['Coat Weight'].default_value=coat;p.inputs['Coat Roughness'].default_value=.12;p.inputs['Metallic'].default_value=metal
    if sheen:p.inputs['Sheen Weight'].default_value=sheen;p.inputs['Sheen Roughness'].default_value=.5
    if emi:p.inputs['Emission Color'].default_value=cor(h);p.inputs['Emission Strength'].default_value=emi
    return m
P=lambda x,y:((x-256)/100,(256-y)/100)
def spline(pts,n=26):
    Q=[pts[0]]+list(pts)+[pts[-1]];r=[]
    for i in range(1,len(Q)-2):
        a,b,c,d=Q[i-1:i+3]
        for k in range(n):
            t=k/n;r.append(tuple(.5*((2*b[j])+(-a[j]+c[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(-a[j]+3*b[j]-3*c[j]+d[j])*t**3) for j in range(len(a))))
    return r+[tuple(pts[-1])]
def fita(pts,ar=3):  # (x,y,largura) em pixels do desenho original
    s=spline(pts);E=[];D=[]
    for i,(x,y,w) in enumerate(s):
        a=s[max(0,i-1)];b=s[min(len(s)-1,i+1)];dx,dy=b[0]-a[0],b[1]-a[1];l=math.hypot(dx,dy) or 1;E.append((x-dy/l*w/2,y+dx/l*w/2));D.append((x+dy/l*w/2,y-dx/l*w/2))
    g=unary_union([Polygon([E[i],E[i+1],D[i+1],D[i]]).buffer(.3) for i in range(len(E)-1) if Polygon([E[i],E[i+1],D[i+1],D[i]]).area>0])
    g=g.buffer(ar*2).buffer(-ar*4).buffer(ar*2).simplify(.25);g=max(getattr(g,'geoms',[g]),key=lambda q:q.area);return list(g.exterior.coords)[:-1]
def placa(aneis,z,alt,m,bev=.045,pai=None):
    c=bpy.data.curves.new('p','CURVE');c.dimensions='2D';c.fill_mode='BOTH';c.extrude=alt/2;c.bevel_depth=bev;c.bevel_resolution=5;c.offset=-bev
    for an in aneis:
        sp=c.splines.new('POLY');sp.points.add(len(an)-1);sp.use_cyclic_u=True
        for q,p in zip(sp.points,an):q.co=(*P(*p),0,1)
    o=bpy.data.objects.new('p',c);C.objects.link(o);o.location.z=z;c.materials.append(m)
    if pai:o.parent=pai
    return o
raiz=bpy.data.objects.new('raiz',None);C.objects.link(raiz)
LIMA,ROXO,CLARO=mat('#a8ea0a',.3),mat('#b483ff',.26),mat('#ffffff',.3,.7,.12)
# a mesma marca: B de duas fitas, a estrada que vira 2 e o pino
placa([fita([(88,318,20),(104,262,44),(150,222,52),(238,206,46)])],.05,.3,CLARO,pai=raiz)
placa([fita([(104,214,6),(150,176,34),(224,160,58),(330,160,64),(410,184,70),(438,238,70),(402,294,68),(330,330,56),(262,362,30),(216,392,4)])],.12,.34,ROXO,pai=raiz)
placa([fita([(352,350,52),(410,352,56),(444,392,58),(410,436,60),(330,438,60),(200,438,60)])],.06,.3,CLARO,pai=raiz)
estr=[(116,466,132),(130,408,112),(176,344,92),(250,300,76),(318,274,64),(346,240,52),(322,214,38),(282,206,20)]
placa([fita(estr)],.34,.34,LIMA,pai=raiz)
esc=mat('#2a0b5c',.6,0);ce=[(116,452,11),(124,412,10.5),(160,358,10),(214,318,9),(272,292,8),(322,262,7),(332,238,6)];s=spline(ce);tot=len(s)
for k in range(7):
    i0=int(tot*(k+.12)/7);seg=s[i0:i0+int(tot*.52/7)]
    if len(seg)>2:placa([fita(seg,.5)],.545,.02,esc,.004,raiz)
# pino
cx,cy,r=264,112,68;an=[];tang=math.radians(34)
for k in range(61):
    a=math.pi-tang+(math.pi+2*tang)*k/60;an.append((cx+r*math.cos(a),cy+r*math.sin(a)))
an+=[(270,232),(264,237),(258,232)]
pino=bpy.data.objects.new('pino',None);C.objects.link(pino);pino.parent=raiz
placa([an,[(cx+30*math.cos(-k*math.tau/40),cy+30*math.sin(-k*math.tau/40)) for k in range(40)]],.72,.36,LIMA,.06,pino)
# --- enfeites (z para fora da tela, y para cima)
def malha(v,f,m,liso=True,sub=0):
    me=bpy.data.meshes.new('x');me.from_pydata(v,[],f);me.update();o=bpy.data.objects.new('x',me);C.objects.link(o);me.materials.append(m)
    if liso:
        for q in me.polygons:q.use_smooth=True
    if sub:o.modifiers.new('s','SUBSURF').render_levels=sub
    return o
def torno(perfil,m,desvio=lambda t:(0,0),n=56,sub=1):  # perfil (raio, altura); desvio entorta
    v=[];f=[]
    for j,(ra,h) in enumerate(perfil):
        dx,dy=desvio(j/(len(perfil)-1))
        for k in range(n):v.append((ra*math.cos(k*math.tau/n)+dx,h+dy,ra*math.sin(k*math.tau/n)))
    for j in range(len(perfil)-1):
        for k in range(n):f.append((j*n+k,(j+1)*n+k,(j+1)*n+(k+1)%n,j*n+(k+1)%n))
    return malha(v,f,m,sub=sub)
def bola(p,r,m,esc=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=p,segments=40,ring_count=24);o=bpy.context.object;o.scale=esc;o.data.materials.append(m);bpy.ops.object.shade_smooth();return o
def pelo(o,f=.05,esc=.13):
    t=bpy.data.textures.new('n','CLOUDS');t.noise_scale=esc;t.noise_depth=2;o.modifiers.new('s','SUBSURF').render_levels=2;d=o.modifiers.new('d','DISPLACE');d.texture=t;d.strength=f;d.mid_level=.45
def rosca(R,r,y,m,sx=1):
    v=[];f=[];n,k=72,20
    for i in range(n):
        for j in range(k):a,b=i*math.tau/n,j*math.tau/k;v.append(((R+r*math.cos(b))*math.cos(a),y+r*math.sin(b)*sx,(R+r*math.cos(b))*math.sin(a)))
    for i in range(n):
        for j in range(k):f.append((i*k+j,i*k+(j+1)%k,((i+1)%n)*k+(j+1)%k,((i+1)%n)*k+j))
    return malha(v,f,m)
O=[]
if festa=='natal':
    v,b=mat('#e01226',.55,.05,sheen=.6),mat('#ffffff',.85,0,sheen=.6);N=16
    pf=[(.70*(1-t)**.8+.07,1.12*math.sin(t*math.pi*.62)) for t in[i/N for i in range(N+1)]]
    O+=[torno(pf,v,lambda t:(.98*t**2.1,-.12*t**3))];a=rosca(.68,.155,.02,b);pelo(a,.075);O+=[a];x,h=pf[-1];p=bola((1.02,h-.17,0),.21,b);pelo(p,.09);O+=[p]
elif festa in('anonovo','aniversario','carnaval'):
    c1,c2={'anonovo':('#ffc62e','#ff9a1f'),'aniversario':('#ff4f9a','#ffd23f'),'carnaval':('#12c7e8','#ff2d95')}[festa];A,B=mat(c1,.25,.8,metal=.35 if festa=='anonovo' else 0),mat(c2,.3)
    N=7
    for i in range(N):
        t,u=i/N,(i+1)/N;O+=[torno([(.6*(1-t)+.02,1.35*t),(.6*(1-u)+.02,1.35*u)],A if i%2==0 else B,sub=0)]
    O+=[rosca(.6,.07,0,B)]
    p=bola((0,1.4,0),.19,mat('#ffffff' if festa=='anonovo' else '#ffe14d',.8,0,sheen=.6));pelo(p,.12);O+=[p]
elif festa=='junina':
    pa,fx=mat('#eeb84a',.75,.05),mat('#e0233c',.5,.1);O+=[torno([(0,0),(1.12,.07),(1.15,.12),(1.1,.15),(.6,.12),(.57,.2),(.52,.62),(.44,.7),(0,.72)],pa),torno([(.6,.14),(.61,.16),(.59,.32),(.57,.33)],fx)]
elif festa=='halloween':
    pr,la=mat('#1d1330',.5,.25,sheen=.4),mat('#ff7a18',.35);O+=[torno([(0,-.03),(1.05,.02),(1.1,.06),(1.05,.09),(.56,.1),(.5,.2)],pr),torno([(.52,.12),(.5,.2),(.38,.5),(.25,.85),(.12,1.15),(.02,1.35)],pr,lambda t:(.42*t**3,-.12*t**4)),torno([(.545,.1),(.55,.13),(.5,.3),(.47,.31)],la)]
elif festa=='pascoa':
    b,rs=mat('#ffffff',.7,.05,sheen=.5),mat('#ff9cc0',.6,.1)
    for l in(-1,1):
        g=[bola((0,.62,0),.3,b,(.92,2.15,.5)),bola((0,.6,.1),.19,rs,(.85,2.3,.45))]
        for o in g:o.matrix_world=Matrix.Translation((l*.3,-.12,0))@Matrix.Rotation(-l*.2,4,'Z')@o.matrix_world if 0 else o.matrix_world
        e=bpy.data.objects.new('e',None);C.objects.link(e);e.location=(l*.3,-.1,0);e.rotation_euler=(0,0,-l*.2)
        for o in g:o.parent=e
        O+=[e]
elif festa=='coracao':
    h=[];
    for k in range(80):t=k*math.tau/80;h.append((16*math.sin(t)**3,13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t)))
    c=bpy.data.curves.new('h','CURVE');c.dimensions='2D';c.fill_mode='BOTH';c.extrude=.06;c.bevel_depth=.09;c.bevel_resolution=8;sp=c.splines.new('POLY');sp.points.add(79);sp.use_cyclic_u=True
    hh=list(Polygon([(p[0]*.044,p[1]*.044+.55) for p in h]).buffer(-.12).buffer(.06).exterior.coords)[:-1];c.splines.clear();sp=c.splines.new('POLY');sp.points.add(len(hh)-1);sp.use_cyclic_u=True
    for q,p in zip(sp.points,hh):q.co=(*p,0,1)
    o=bpy.data.objects.new('h',c);C.objects.link(o);c.materials.append(mat('#ff2f5f',.18,1));O+=[o]
elif festa=='coroa':
    ou=mat('#ffc62e',.2,.6,metal=.75);v=[];f=[];n=60
    for i in range(n):
        a=i*math.tau/n;k=abs(((i/n*6)%1)-.5)*2;hh=.38+.42*k
        for R in(.6,.52):v+=[(R*math.cos(a),0,R*math.sin(a)),(R*1.12*math.cos(a),hh,R*1.12*math.sin(a))]
    for i in range(n):
        q=i*4;w=((i+1)%n)*4;f+=[(q,q+1,w+1,w),(q+2,w+2,w+3,q+3),(q+1,q+3,w+3,w+1)]
    O+=[malha(v,f,ou,False),rosca(.58,.06,.03,ou)]
    for i in range(6):a=i*math.tau/6;O+=[bola((.67*math.cos(a),.86,.67*math.sin(a)),.085,mat('#ff3b6b' if i%2 else '#36c5ff',.1,1))]
if O:
    e=bpy.data.objects.new('enf',None);C.objects.link(e);e.parent=raiz
    for o in O:
        if not o.parent:o.parent=e
    x,y=P(cx,cy-46);e.location=(x+(-.02),y,.74);e.scale=(1.12,)*3;e.rotation_euler=(math.radians(17),0,math.radians({'natal':9,'coroa':8,'coracao':-10,'pascoa':0}.get(festa,13)))
    if festa=='coracao':e.location=(x+.02,y+.02,.95);e.rotation_euler=(0,0,math.radians(-10))
# a marca cabe no círculo que o Android recorta
alto={'base':0,'junina':.3,'coracao':.45,'coroa':.35}.get(festa,.55);raiz.scale=(.95-alto*.12,)*3;raiz.location=(0,-alto*.42-.06,0)
bpy.ops.mesh.primitive_plane_add(size=30,location=(0,0,-.12));f=bpy.context.object;m=mat('#5a16c4',.62,0);f.data.materials.append(m)
nt=m.node_tree;g=nt.nodes.new('ShaderNodeTexGradient');g.gradient_type='SPHERICAL';mp=nt.nodes.new('ShaderNodeMapping');co=nt.nodes.new('ShaderNodeTexCoord');rp=nt.nodes.new('ShaderNodeValToRGB');mp.inputs['Scale'].default_value=(.17,)*3;mp.inputs['Location'].default_value=(.16,-.24,0)
nt.links.new(co.outputs['Object'],mp.inputs[0]);nt.links.new(mp.outputs[0],g.inputs[0]);nt.links.new(g.outputs[0],rp.inputs[0]);nt.links.new(rp.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color']);rp.color_ramp.elements[0].color=cor('#2b0878');rp.color_ramp.elements[1].color=cor('#8b2ff5')
if festa=='natal':
    random.seed(8);ne=mat('#ffffff',.7,0,.35)
    for _ in range(46):
        x,y=random.uniform(-3.4,3.4),random.uniform(-3.4,3.4)
        if math.hypot(x,y-.0)>2.05:bola((x,y,.05),random.uniform(.035,.085),ne)
def luz(p,en,c,t):
    l=bpy.data.lights.new('l','AREA');l.energy=en;l.color=c;l.size=t;o=bpy.data.objects.new('l',l);C.objects.link(o);o.location=p;o.rotation_euler=(-Vector(p)).to_track_quat('-Z','Y').to_euler()
luz((-4.5,5.5,7),620,(1,.98,1),3);luz((5,-2,6),190,(.85,.75,1),4);luz((0,6,2.2),160,(1,1,1),2)
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.7,1,1);w.node_tree.nodes['Background'].inputs[1].default_value=.5
c=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',c);C.objects.link(co);S.camera=co;c.type='ORTHO';c.ortho_scale=6.7;co.location=(0,0,12)
S.render.engine='CYCLES';S.cycles.samples=AM;S.cycles.use_denoising=True;S.render.resolution_x=S.render.resolution_y=LADO;S.view_settings.view_transform='Khronos PBR Neutral';S.render.filepath=saida;bpy.ops.render.render(write_still=True)
