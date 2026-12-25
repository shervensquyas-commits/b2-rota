# B2-Bot "oficial" modelado no Blender a partir do desenho aprovado. Encaixa nas articulações exportadas do app.
import bpy,bmesh,math,os
import numpy as np
from mathutils import Vector,Matrix,Euler
D=os.path.dirname(os.path.abspath(__file__));pi=math.pi;sen,cos=math.sin,math.cos
def lin(h):
    h=h.lstrip('#');c=[int(h[i:i+2],16)/255 for i in(0,2,4)];return tuple((x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4) for x in c)+(1,)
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
    def coord(s,t='Object'):return s.n('TexCoord').outputs[t]
    def ruido(s,e,d=4,r=.55):x=s.n('TexNoise',Scale=e,Detail=d,Roughness=r);s.l(s.coord(),x.inputs['Vector']);return x.outputs[0]
    def rampa(s,f,*pts):
        r=s.n('ValToRGB');e=r.color_ramp.elements
        while len(e)<len(pts):e.new(.5)
        for q,(p,c) in zip(e,pts):q.position=p;q.color=c if len(c)==4 else lin(c)
        s.l(f,r.inputs[0]);return r.outputs[0]
    def rel(s,f,forca=.3,dist=.01):
        b=s.n('Bump',Strength=forca,Distance=dist);s.l(f,b.inputs['Height']);a=s.p.inputs['Normal'].links
        if a:s.l(a[0].from_socket,b.inputs['Normal'])
        s.l(b.outputs[0],s.p.inputs['Normal']);return s
def materiais(jaqueta='#3b0e84',jaq2='#260a5a',calca=None):
    M={}
    def m(n,c,r=.5,**k):x=No(bpy.data.materials.new('h_'+n));x.set(Base_Color=lin(c),Roughness=r,**k);M[n]=x.m;return x
    x=m('branco','#d9d3e2',.3,Coat_Weight=.7,Coat_Roughness=.1,Subsurface_Weight=.08,Subsurface_Radius=(.05,.04,.07));x.rel(x.ruido(90,3),.02,.003)
    if calca:x=m('perna',calca,.45,Sheen_Weight=.5)
    else:M['perna']=M['branco']
    x=m('escuro','#1b1230',.4,Coat_Weight=.2);x.rel(x.ruido(60),.08,.004)
    x=m('borracha','#21123f',.5);v=x.n('TexVoronoi',Scale=55);x.l(x.coord(),v.inputs[0]);x.rel(v.outputs[0],.28,.006);x.set(Sheen_Weight=.25)
    for n,c in(('tecido',jaqueta),('tecido2',jaq2)):
        x=m(n,c,.46,Sheen_Weight=.7,Sheen_Roughness=.32,Coat_Weight=.12,Coat_Roughness=.35);c0=lin(c);x.set(Sheen_Tint=(min(1,c0[0]*3+.25),min(1,c0[1]*3+.15),min(1,c0[2]*2+.35),1))
        for a in('X','Z'):w=x.n('TexWave',Scale=52,_bands_direction=a);x.l(x.coord(),w.inputs[0]);x.rel(w.outputs[1],.16,.003)
        x.rel(x.ruido(4.5,2,.5),.35,.035)
    x=m('plastico','#35107a',.26,Coat_Weight=.9,Coat_Roughness=.08,Metallic=.15)
    x=m('couro','#260f4c',.42,Coat_Weight=.25,Coat_Roughness=.3);v=x.n('TexVoronoi',Scale=75);x.l(x.coord(),v.inputs[0]);x.rel(v.outputs[0],.2,.004)
    x=m('lima','#97d606',.36,Coat_Weight=.45,Coat_Roughness=.2);x.rel(x.ruido(110),.06,.003)
    x=m('sola','#efeaf6',.5,Subsurface_Weight=.15);x.rel(x.ruido(80),.1,.004)
    m('led','#d8ff5a',.3,Emission_Color=lin('#b8ff1e'),Emission_Strength=7);m('metal','#b9b3c6',.25,Metallic=1);m('grafite','#3c3650',.3,Metallic=.85)
    x=m('acrilico','#a970ff',.05,Transmission_Weight=.9,IOR=1.35,Coat_Weight=1,Coat_Roughness=.02);x.set(Base_Color=lin('#b98aff'),Emission_Color=lin('#7a35ff'),Emission_Strength=.12)
    for n,arq,e in(('cara','cara_feliz.png',2.4),('tela','tela.png',1.5)):
        x=m(n,'#050308',.1,Coat_Weight=1,Coat_Roughness=.03,Emission_Strength=e);t=x.n('TexImage');t.image=bpy.data.images.load(f'{D}/{arq}',check_existing=True);t.name='CARA';u=x.n('UVMap');x.l(u.outputs[0],t.inputs[0]);x.l(t.outputs[0],x.p.inputs['Emission Color'])
    x=m('logo','#ffffff',.3,Coat_Weight=.5,Coat_Roughness=.1);t=x.n('TexImage',_extension='CLIP');t.image=bpy.data.images.load(f'{D}/logo.png',check_existing=True);u=x.n('UVMap');x.l(u.outputs[0],t.inputs[0]);x.l(t.outputs[0],x.p.inputs['Base Color']);x.l(t.outputs[1],x.p.inputs['Alpha'])
    return M
LG=None;QF=1.
q_=lambda n,m=4:max(m,int(round(n*QF))) if QF<1 else n
def altura_logo(u,v):
    global LG
    if LG is None:
        im=bpy.data.images.load(f'{D}/logo.png',check_existing=True);a=np.array(im.pixels[:]).reshape(im.size[1],im.size[0],4)[...,3]
        for ax in(0,1):
            for _ in range(3):a=sum(np.roll(a,s,ax) for s in range(-5,6))/11
        LG=a
    h,w=LG.shape;x=min(w-1.001,max(0,u*(w-1)));y=min(h-1.001,max(0,v*(h-1)));i,j=int(x),int(y);fx,fy=x-i,y-j
    return float((LG[j,i]*(1-fx)+LG[j,i+1]*fx)*(1-fy)+(LG[j+1,i]*(1-fx)+LG[j+1,i+1]*fx)*fy)
class Fab:
    tag=''
    def __init__(s,J,M,pre='H_'):s.J=J;s.M=M;s.objs=[]
    def pos(s,me,j,m,suave=True,mt=None,sub=0,bis=0,seg=3,ang=.9):
        o=bpy.data.objects.new('H_'+j,me);o['g']=s.tag or j;bpy.context.scene.collection.objects.link(o)
        for q in(m if isinstance(m,list) else [m]):me.materials.append(s.M[q])
        o.parent=s.J[j];o.matrix_local=mt or Matrix()
        if suave:
            for q in me.polygons:q.use_smooth=True
        if bis:x=o.modifiers.new('b','BEVEL');x.width=bis;x.segments=seg;x.limit_method='ANGLE';x.angle_limit=.6;x.harden_normals=True
        if sub:x=o.modifiers.new('s','SUBSURF');x.levels=sub;x.render_levels=sub
        if not bis and not sub and ang:me.set_sharp_from_angle(angle=ang)
        s.objs.append(o);return o
    def grade(s,j,m,f,nu,nv,fecha=False,mi=None,uv=False,**k):
        """superfície f(u,v)->xyz"""
        if QF<1:nu,nv=(110,110) if m=='logo' else (q_(nu,6) if nu>12 else nu,q_(nv,3) if nv>12 else nv)
        V=[];F=[];mat=[];n=nu if fecha else nu+1
        for b in range(nv+1):
            for a in range(n):V.append(tuple(f(a/nu,b/nv)))
        for b in range(nv):
            for a in range(nu):p=b*n+a;q=b*n+(a+1)%n;F.append((p,q,q+n,p+n));mat.append(mi((a+.5)/nu,(b+.5)/nv) if mi else 0)
        me=bpy.data.meshes.new('g');me.from_pydata(V,[],F)
        if uv:
            l=me.uv_layers.new().data
            for i,q in enumerate(me.polygons):
                b,a=divmod(i,nu)
                for z,(da,db) in zip(q.loop_indices,((0,0),(1,0),(1,1),(0,1))):l[z].uv=((a+da)/nu,(b+db)/nv)
        for q,x in zip(me.polygons,mat):q.material_index=x
        bm=bmesh.new();bm.from_mesh(me);
        if k.pop('solda',True):bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
        if k.pop('norm',True):bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        bm.to_mesh(me);bm.free();return s.pos(me,j,m,**{'ang':0,**k})
    def torno(s,j,m,perf,mt=None,n=48,mi=None,**k):
        n=q_(n,14)
        """perfil [(raio,z)] girado em z"""
        return s.grade(j,m,lambda u,v:(lambda r,z:(cos(u*2*pi)*r,sen(u*2*pi)*r,z))(*perf[round(v*(len(perf)-1))]),n,len(perf)-1,fecha=True,mi=(lambda u,v:mi[int(v*(len(perf)-1))]) if mi else None,mt=mt,**{'ang':.7,**k})
    def caixa(s,j,m,x,y,z,sx,sy,sz,r=(0,0,0),bis=.012,seg=4):
        if QF<1:seg=1 if bis<.03 else 3
        b=bmesh.new();bmesh.ops.create_cube(b,size=1);bmesh.ops.scale(b,verts=b.verts,vec=(sx,sy,sz));me=bpy.data.meshes.new('c');b.to_mesh(me);b.free();return s.pos(me,j,m,mt=Matrix.Translation((x,y,z))@Euler(r).to_matrix().to_4x4(),bis=min(bis,min(sx,sy,sz)*.49),seg=seg)
    def esf(s,j,m,x,y,z,a,b=None,c=None,r=(0,0,0)):
        q=bmesh.new();bmesh.ops.create_uvsphere(q,u_segments=q_(32),v_segments=q_(20),radius=1);me=bpy.data.meshes.new('e');q.to_mesh(me);q.free();return s.pos(me,j,m,mt=Matrix.Translation((x,y,z))@Euler(r).to_matrix().to_4x4()@Matrix.Diagonal((a,b or a,c or a,1)),ang=0)
    def tubo(s,j,m,P,r,fecha=False,n=10,achata=None,sub=4):
        """tubo por pontos (Catmull); achata=(largura,espessura,normal(t)) faz fita"""
        n,sub=(max(5,int(n*.6)),max(1,sub//2) if len(P)<20 else 1) if QF<1 else (n,sub);P=[Vector(p) for p in P];Q=[];N=len(P);L=N if fecha else N-1
        for i in range(L):
            a,b,c,d=(P[(i-1)%N],P[i],P[(i+1)%N],P[(i+2)%N]) if fecha else (P[max(0,i-1)],P[i],P[i+1],P[min(N-1,i+2)])
            for k in range(sub):t=k/sub;Q.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
        if not fecha:Q.append(P[-1])
        V=[];K=len(Q);up=None
        for i,q in enumerate(Q):
            t=((Q[(i+1)%K]-Q[i-1]) if fecha else (Q[min(K-1,i+1)]-Q[max(0,i-1)])).normalized()
            if achata:u=Vector(achata[2](i/(K-1)));sd=t.cross(u).normalized();u=sd.cross(t)
            else:
                if up is None:up=t.orthogonal().normalized()
                sd=t.cross(up).normalized();u=sd.cross(t);up=u
            rr=r(i/(K-1)) if callable(r) else r
            for k in range(n):
                a=k/n*2*pi
                if achata:e=.35;V.append(q+sd*achata[0]*np.sign(cos(a))*abs(cos(a))**e+u*achata[1]*np.sign(sen(a))*abs(sen(a))**e)
                else:V.append(q+(sd*cos(a)+u*sen(a))*rr)
        F=[(i*n+k,i*n+(k+1)%n,((i+1)%K)*n+(k+1)%n,((i+1)%K)*n+k) for i in range(K if fecha else K-1) for k in range(n)]
        if not fecha:F+=[tuple(range(n-1,-1,-1)),tuple((K-1)*n+k for k in range(n))]
        me=bpy.data.meshes.new('t');me.from_pydata([tuple(v) for v in V],[],F);return s.pos(me,j,m,ang=.8)
    def pino(s,j,m,mt,e,esp=.02):
        b=bmesh.new();ex=[];fu=[];n=36
        for i in range(n):a=-pi*.22+i/(n-1)*pi*1.44;ex.append((cos(a)*.5*e,(sen(a)*.5+.18)*e))
        ex.append((0,-.78*e));fu=[(cos(i/24*2*pi)*.2*e,(sen(i/24*2*pi)*.2+.18)*e) for i in range(24)]
        A=[b.verts.new((x,y,0)) for x,y in ex];B=[b.verts.new((x,y,0)) for x,y in fu];ed=[b.edges.new((A[i],A[(i+1)%len(A)])) for i in range(len(A))]+[b.edges.new((B[i],B[(i+1)%24])) for i in range(24)];bmesh.ops.triangle_fill(b,edges=ed,use_beauty=True);f=[x for x in b.faces];r=bmesh.ops.extrude_face_region(b,geom=f);bmesh.ops.translate(b,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,0,esp));bmesh.ops.recalc_face_normals(b,faces=b.faces);me=bpy.data.meshes.new('p');b.to_mesh(me);b.free();return s.pos(me,j,m,mt=mt,bis=.004,seg=2)
def sm(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def monta(J,M,bone=True,logo=True):
    F=Fab(J,M);J['CR'].delta_scale=(.9,.9,.9);J['CR'].delta_location=(0,0,-.035)
    # ================= CABEÇA (CR: centro) =================
    HX,HY,HZ=.75,.63,.60
    def cab(yaw,pit,inc=1.):
        x,y,z=sen(yaw)*cos(pit),-cos(yaw)*cos(pit),sen(pit);e=2.55;r=1/(abs(x)**e+abs(y)**e+abs(z)**e)**(1/e);p=Vector((x*r*HX,y*r*HY,z*r*HZ));
        if p.z<0:p.x*=1-.10*(p.z/HZ)**2;p.y*=1-.06*(p.z/HZ)**2
        return p*inc
    VW,VH,VY=.92,.60,-.07
    def rho(yaw,pit):a=abs(yaw)/VW;b=abs(pit-VY)/VH;return (a**2.7+b**2.7)**(1/2.7)
    def cranio(u,v):
        yaw=(u-.5)*2*pi;pit=(v-.5)*pi;q=rho(yaw,pit);d=-.05*(1-sm(.93,1.0,q))+.022*math.exp(-((q-1.085)/.065)**2);g=-.010*math.exp(-((abs(yaw)-1.24)/.012)**2)*(1 if pit<.9 else 0);return cab(yaw,pit,1+d+g)
    F.grade('CR','branco',cranio,300,170,fecha=True)
    sq=lambda t:(np.sign(cos(t))*abs(cos(t))**(2/2.7),np.sign(sen(t))*abs(sen(t))**(2/2.7))
    N,K=(56,8) if QF<1 else (96,16);V=[];U=[];FF=[]
    for k in range(K+1):
        for i in range(N):a,b=sq(i/N*2*pi);r=k/K*.985;V.append(tuple(cab(a*r*VW,VY+b*r*VH,.975+.035*(1-r**4))));U.append((.5+a*r*.5,.5+b*r*.5))
    for k in range(K):
        for i in range(N):p=k*N+i;q=k*N+(i+1)%N;FF.append((p,q,q+N,p+N))
    me=bpy.data.meshes.new('v');me.from_pydata(V,[],FF);l=me.uv_layers.new().data
    for q in me.polygons:
        for z,vi in zip(q.loop_indices,q.vertices):l[z].uv=U[vi]
    F.pos(me,'CR','cara',ang=0)
    # fone
    for s in(-1,1):
        mt=Matrix.Translation((s*.70,.03,-.05))@Matrix.Rotation(s*pi/2,4,'Y')
        F.torno('CR',['escuro','branco','plastico','escuro'],[(0,-.02),(.31,-.02),(.325,.0),(.325,.035),(.30,.05),(.30,.06),(.335,.065),(.345,.085),(.335,.15),(.30,.185),(.262,.195),(.258,.182),(.255,.178),(.245,.2),(.225,.212),(.19,.205),(.155,.175),(.15,.165),(.0,.165)],mt,64,mi=[0,0,0,0,0,1,1,1,1,3,3,3,3,2,2,2,2,3],ang=.6)
        F.pino('CR','led',mt@Matrix.Translation((0,0,.163))@Matrix.Rotation(s*pi/2,4,'Z')@Matrix.Translation((0,.012,0)),.17)
        F.tubo('CR','led',[mt@Vector((cos(a)*.208,sen(a)*.208,.212)) for a in [(.9+i*.09)*1 if s<0 else pi-.9-i*.09 for i in range(10)]],.0095)
        F.tubo('CR','lima',[mt@Vector((cos(a)*.318,sen(a)*.318,.02)) for a in [i/36*2*pi for i in range(36)]],.018,fecha=True)
    # ================= BONÉ =================
    if bone:
        F.tag='BONE'
        CX,CY=.80,.73
        def zb(a):return .16+.23*(cos(a)*.5+.5)**1.3   # altura da base (frente mais alta)
        def cop(a,v,inc=0.):   # a=0 é a frente
            zt=1.06;q=v**1.0;r=(1-q**2.35)**(1/2.35) if q<1 else 0;b=zb(a);z=b+(zt-b)*q;ry=CY+.05*max(0,cos(a));p=Vector((sen(a)*r*CX,-cos(a)*r*ry+.05*q,z));
            if inc:n=Vector((p.x/CX**2,(p.y)/ry**2,(z-b)*1.05/(zt-b)**2)).normalized();p+=n*inc
            return p
        def coroa(u,v):
            a=(u-.5)*2*pi;k=v**.8;d=0
            for c in(-pi/2+.0,pi/2,0 if False else 9,pi*.78,-pi*.78,pi*.27,-pi*.27):d-=.011*math.exp(-((a-c)/.016)**2)*(1-k**4)
            return cop(a,k,d)
        F.grade('CR','tecido',coroa,260,70,fecha=True)
        for c in(pi*.27,-pi*.27):
            for q in(-.03,.03):F.tubo('CR','tecido2',[cop(c+q*(1-v),v,.004) for v in [i/24*.97 for i in range(25)]],.0045,n=6)
        F.tubo('CR','tecido2',[cop(i/60*2*pi,.02,.004) for i in range(60)],.022,fecha=True)
        F.esf('CR','lima',0,.05,1.06,.06,.06,.028)
        def placa(a0,a1,v0,v1,m,esp,fo=3.2,nu=30,nv=16,cunha=0):
            def f(u,v):
                x,y=u*2-1,v*2-1;r=max(abs(x),abs(y));k=(abs(x)**fo+abs(y)**fo)**(1/fo) or 1;x*=r/k;y*=r/k;h=esp*(1-sm(.82,1.,r))-.012*sm(.9,1,r);return cop(a0+(a1-a0)*(x*.5+.5)+cunha*y,v0+(v1-v0)*(y*.5+.5),h)
            F.grade('CR',m,f,nu,nv)
        for s in(-1,1):
            placa(s*1.18,s*2.35,.12,.60,'plastico',.045,4.5);placa(s*1.62,s*2.2,.34,.66,'branco',.062,3.4,cunha=s*-.12);placa(s*1.66,s*2.75,.70,.83,'escuro',.03,5);placa(s*1.72,s*2.6,.735,.79,'escuro',.05,4);placa(s*1.32,s*1.86,.18,.27,'escuro',.058,4,cunha=s*-.05);placa(s*1.36,s*1.82,.198,.252,'led',.066,5,cunha=s*-.05);placa(s*2.3,s*2.62,.16,.52,'lima',.05,4)
        # aba de acrílico
        A=1.22
        def aba(a,v,dz=0):
            p=cop(a,.03,.0);k=v*.56*max(0,cos(min(1.57,abs(a)/A*1.5)))**.6;return Vector((p.x*(1+k*.10),p.y-k,p.z-.015-k*.10-(p.x*p.x)*.16*v+dz-.03*v*v))
        def f(u,v):
            if v<.5:return aba((u*2-1)*A,v*2,.011)
            return aba((u*2-1)*A,2-v*2,-.011)
        F.grade('CR','acrilico',f,90,28);F.tubo('CR','acrilico',[aba((i/60*2-1)*A,1) for i in range(61)],.0165,n=12)
        F.grade('CR','tecido2',lambda u,v:aba((u*2-1)*A*.99,v*.16,.018 if v<.97 else .008),80,5)
        # logo em relevo no boné
        L=.60
        def lg(u,v):
            h=altura_logo(u,v);x=(u-.5)*L;y=(v-.5)*L;vv=.46+y/.80;q=min(.96,max(.02,vv));r=(1-q**2.35)**(1/2.35);return cop(x/(CX*max(.35,r)),q,.004+.024*sm(.12,.5,h))
        F.grade('CR','logo',lg,300,300,uv=True,solda=False)
    F.tag=''
    # ================= PESCOÇO E JAQUETA (CORPO) =================
    F.torno('CORPO',['grafite'],[(.0,.60),(.13,.60),(.135,.66),(.12,.67),(.12,.70),(.135,.71),(.135,.76),(.12,.77),(.12,.80),(.14,.81),(.15,.86),(0,.87)],n=40)
    def casca(a,z):   # a=0 frente
        k=z/.70;w=.385+.03*sen(k*pi*.9)-.11*sm(.72,1.02,k)+.028*(1-sm(0,.14,k));d=.315+.03*sen(k*pi)-.09*sm(.7,1.02,k)+.028*(1-sm(0,.14,k));e=2.5;c,s=cos(a),sen(a);r=1/(abs(s)**e+abs(c)**e)**(1/e);return Vector((s*r*w,-c*r*d,z))
    def jaq(u,v):
        a=(u-.5)*2*pi;z=-.03+.75*v;p=casca(a,z);am=.013*sen(a*3+z*9)*sen(z*7+1)+.010*sen(a*7+z*4)*sm(.05,.3,v)*(1-sm(.6,.9,v));n=Vector((p.x,p.y,0)).normalized();g=-.016*math.exp(-((z-.085)/.010)**2)+.012*math.exp(-((z-.03)/.05)**4);g-=.012*math.exp(-(a/.016)**2);return p+n*(am+g)
    F.grade('CORPO',['tecido','tecido2'],jaq,220,90,fecha=True,mi=lambda u,v:1 if -.03+.75*v<.082 else 0)
    F.grade('CORPO','escuro',lambda u,v:casca(u*2*pi,-.03)*(1-v)+Vector((0,0,-.03*v)),60,4,fecha=True)
    # zíper
    for i in range(44):
        z=-.02+i*.0148;p=casca(0,z)
        if z<.27 or .56<z<.62:F.caixa('CORPO','metal',(.007 if i%2 else -.007),p.y-.006,z,.020,.016,.0085,bis=.002,seg=2)
    for s in(-1,1):F.tubo('CORPO','tecido2',[(s*.024,casca(0,z).y-.002,z) for z in [-.03+i*.03 for i in range(23)]],.008)
    F.caixa('CORPO','metal',0,casca(0,.0).y-.018,-.015,.045,.022,.05,bis=.008);F.caixa('CORPO','metal',0,casca(0,.6).y-.022,.60,.038,.024,.05,bis=.008);F.caixa('CORPO','metal',0,casca(0,.55).y-.03,.555,.018,.010,.07,bis=.004)
    # gola alta aberta na frente, com friso limão
    def gola(a,v,o=0):   # a de -2.7..2.7, 0 = nuca
        ab=sm(1.5,2.75,abs(a));r=.215+.115*v+o;h=.665+.165*v*(1-.35*ab)-.06*ab;x=sen(a)*r*1.12;y=cos(a)*r*.98-.01-.035*ab;return Vector((x,y,h))
    GA=2.78
    def gg(u,v):
        a=(u*2-1)*GA;q=v*2;return gola(a,q) if q<=1 else gola(a,2-q,.046*(1-abs(1.5-q)*.6))
    F.grade('CORPO','tecido',gg,110,24);F.tubo('CORPO','lima',[gola((i/60*2-1)*GA,1.02,.022) for i in range(61)],.0165)
    # bolsos, luzes e botão
    for s in(-1,1):
        def noc(a,z,m,sx,sz,esp,rz=0,b=.012):p=casca(a,z);n=Vector((p.x*1.2,p.y,0)).normalized();F.caixa('CORPO',m,p.x+n.x*esp*.35,p.y+n.y*esp*.35,z,sx,esp,sz,r=(0,rz,math.atan2(n.x,-n.y)),bis=b)
        noc(s*1.02,.215,'tecido2',.165,.215,.045,0,.03);noc(s*1.02,.235,'lima',.06,.13,.075,s*.05,.014);noc(s*.56,.125,'escuro',.145,.05,.03,0,.014);noc(s*.56,.125,'led',.115,.026,.045,0,.009);noc(s*1.42,.14,'metal',.036,.036,.04,0,.016)
    if logo:
        L=.31
        def lp(u,v):h=altura_logo(u,v);x=(u-.5)*L;z=.43+(v-.5)*L;p=casca(x/.36,z);n=Vector((p.x*.8,p.y,0)).normalized();return p+n*(.016+.016*sm(.12,.5,h))
        F.grade('CORPO','logo',lp,260,260,uv=True,solda=False)
    # alças da mochila
    for s in(-1,1):
        P=[(s*.27,.33,.44),(s*.285,.27,.60),(s*.275,.12,.725),(s*.265,-.05,.735),(s*.262,-.20,.66),(s*.268,-.315,.52),(s*.288,-.352,.38)];nn=lambda t:Vector((s*.25,.9-t*2.1,.55+.9*sen(t*pi)))
        F.tubo('CORPO','lima',P,0,achata=(.052,.017,nn),n=16,sub=7);F.tubo('CORPO','escuro',[(s*.288,-.352,.40),(s*.305,-.352,.28),(s*.335,-.315,.16),(s*.385,-.20,.07),(s*.40,.05,.05)],0,achata=(.034,.012,lambda t:Vector((s*(.2+t),-1+t,.05))),n=12,sub=6)
        F.caixa('CORPO','escuro',s*.288,-.375,.385,.135,.035,.075,r=(.12,0,s*.16),bis=.012);F.caixa('CORPO','grafite',s*.288,-.396,.385,.10,.02,.022,r=(.12,0,s*.16),bis=.006);F.caixa('CORPO','lima',s*.291,-.385,.30,.10,.03,.028,r=(.1,0,s*.2),bis=.01)
    # ================= MOCHILA =================
    def bl(m,x,y,z,sx,sy,sz,b=.06,r=(0,0,0)):F.caixa('MALA',m,x,y,z,sx,sy,sz,r,b,6)
    bl('tecido2',0,-.0,0,.84,.50,.92,.13);bl('couro',0,.02,0,.89,.36,.80,.10);bl('escuro',0,.235,0,.72,.10,.80,.06);bl('couro',0,.262,.0,.66,.09,.58,.055);bl('escuro',0,.30,.0,.585,.035,.50,.03)
    F.grade('MALA','tela',lambda u,v:Vector((.262-u*.524,.3215+.004*(1-(2*u-1)**4)*(1-(2*v-1)**4),-.222+v*.444)),20,20,uv=True,norm=False)
    for z in(.365,-.365):bl('escuro',0,.285,z,.33,.04,.075,.02);bl('led',0,.303,z,.25,.03,.036,.014)
    for s in(-1,1):
        for z in(-1,1):bl('lima',s*.385,.12,z*.40,.11,.24,.10,.035,(0,s*z*.5,0));bl('plastico',s*.36,.24,z*.33,.10,.08,.16,.03)
        bl('escuro',s*.445,.0,0,.03,.30,.46,.014);bl('lima',s*.452,.0,.17,.03,.20,.05,.014)
        for i in range(4):bl('couro',s*.458,.0,-.17+i*.075,.02,.25,.03,.009)
    F.tubo('MALA','couro',[(-.24,.02,.42),(-.23,.02,.52),(-.13,.02,.575),(0,.02,.585),(.13,.02,.575),(.23,.02,.52),(.24,.02,.42)],.036,n=16,sub=6)
    # ================= BRAÇOS =================
    def membro(j,m,perf,ex=1.,mi=None,sul=(),ey=1.):
        """perf: [(z,r)], cascas com friso"""
        zs=np.array([p[0] for p in perf]);rs=np.array([p[1] for p in perf]);o=np.argsort(zs)
        def f(u,v):
            z=perf[0][0]+(perf[-1][0]-perf[0][0])*v;r=float(np.interp(z,zs[o],rs[o]));a=(u-.5)*2*pi
            for k in sul:r-=.007*math.exp(-((z-k)/.005)**2)
            r-=.006*math.exp(-((abs(a)-1.35)/.03)**2);return Vector((sen(a)*r*ex,-cos(a)*r*ey,z))
        return F.grade(j,m,f,72,60,fecha=True,mi=mi,sub=0)
    def liso(pts):   # interpola perfil suavemente
        z=np.linspace(pts[0][0],pts[-1][0],40);a=sorted(pts);return [(float(q),float(np.interp(q,[p[0] for p in a],[p[1] for p in a]))) for q in z]
    for L_,s in(('E',-1),('D',1)):
        j='OMB_'+L_;F.grade(j,'tecido',lambda u,v:(lambda a,q:Vector((sen(a)*(.172-.02*q)*(sen(min(1,q*2.6)*pi/2)**.7),-cos(a)*(.168-.02*q)*(sen(min(1,q*2.6)*pi/2)**.7),.13-.36*q+.006*sen(a*5+q*8))))(u*2*pi,v),64,34,fecha=True)
        F.tubo(j,'lima',[(cos(a)*.150,sen(a)*.148,-.222) for a in [i/32*2*pi for i in range(32)]],.0165,fecha=True)
        # ombreira
        def omb(u,v,e=.0,k=1.):
            x,y=(u*2-1)*k,(v*2-1)*k;r=max(abs(x),abs(y));q=(abs(x)**4+abs(y)**4)**.25 or 1;x*=r/q;y*=r/q;a=x*1.15;h=.02+y*.13;R=.176+e-.02*sm(.85,1,r/k);return Vector((s*cos(a)*R*(1-.25*max(0,h)),sen(a)*R,h))
        F.grade(j,'branco',lambda u,v:omb(u,v,.018),30,24);F.grade(j,'plastico',lambda u,v:omb(u,v,.03,.62),24,18);F.grade(j,'lima',lambda u,v:omb(u,v*.24+.0,.034,.7),20,8)
        membro(j,'branco',liso([(-.20,.105),(-.24,.118),(-.29,.112),(-.335,.092),(-.35,.05),(-.352,.0)]),sul=(-.285,))
        j='COT_'+L_;F.esf(j,'escuro',0,0,0,.092)
        for q in(-1,1):
            mt=Matrix.Translation((q*.055,0,0))@Matrix.Rotation(q*pi/2,4,'Y');F.torno(j,['escuro','grafite','plastico'],[(.0,.0),(.088,.0),(.092,.01),(.092,.035),(.082,.045),(.07,.045),(.066,.036),(.05,.036),(.046,.046),(.0,.05)],mt,40,mi=[0,0,0,0,1,1,1,2,2])
        membro(j,'branco',liso([(-.035,.0),(-.04,.07),(-.07,.098),(-.13,.122),(-.19,.118),(-.245,.098),(-.262,.09)]),sul=(-.15,))
        F.torno(j,['borracha'],[(.0,-.24),(.10,-.24),(.118,-.248),(.124,-.27),(.120,-.33),(.108,-.345),(.0,-.345)],n=48);F.tubo(j,'lima',[(cos(a)*.123,sen(a)*.123,-.262) for a in [i/32*2*pi for i in range(32)]],.0125,fecha=True);F.caixa(j,'led',0,.122,-.30,.075,.022,.028,bis=.01)
        # mão
        j='MAO_'+L_;F.caixa(j,'borracha',0,0,-.075,.212,.108,.196,bis=.05,seg=8);F.caixa(j,'couro',0,-.05,-.085,.15,.03,.125,bis=.014,seg=6);F.caixa(j,'couro',0,.052,-.07,.165,.03,.13,bis=.014,seg=6);F.caixa(j,'led',0,.071,-.055,.075,.012,.022,bis=.005);F.esf(j,'borracha',-s*.085,-.015,-.05,.052,.05,.075)
        for i in range(4):
            c=1.0+(.10 if i in(1,2) else (-.06 if (i==0)==(s>0) else -.02));d=f'DEDO_{L_}{i}';F.torno(d,['borracha'],[(0,.024),(.026,.02),(.0335,.006),(.034,-.045*c),(.030,-.062),(.022,-.066),(0,-.066)],n=24);F.esf(d,'escuro',0,0,-.07,.024);F.caixa(d,'couro',0,.026,-.022,.044,.018,.052,bis=.008)
            d=f'PONTA_{L_}{i}';F.torno(d,['borracha'],[(0,-.002),(.022,-.003),(.0325,-.012),(.0325,-.046),(.026,-.054),(.024,-.058),(.0315,-.066),(.031,-.092*c),(.024,-.108*c),(.012,-.116*c),(0,-.118*c)],n=24);F.caixa(d,'couro',0,.025,-.03,.04,.016,.032,bis=.007)
        d='POL_'+L_;F.torno(d,['borracha'],[(0,-.03),(.034,-.025),(.040,.0),(.038,.05),(.030,.062),(.028,.068),(.036,.076),(.035,.118),(.026,.136),(.012,.144),(0,.146)],n=24)
        # ================= PERNAS =================
        j='COXA_'+L_;F.esf(j,'escuro',0,0,-.01,.135,.135,.12);p=liso([(-.02,.0),(-.03,.10),(-.07,.138),(-.16,.146),(-.28,.128),(-.40,.105),(-.49,.095),(-.525,.088),(-.53,.0)]);membro(j,'perna',p,sul=(-.375,),ex=.96)
        def lado(z0,z1,m,e,am=.62,perf=p,ce=0.,fr=4):
            zs=sorted(perf)
            def f(u,v):
                x,y=u*2-1,v*2-1;r=max(abs(x),abs(y));q=(abs(x)**fr+abs(y)**fr)**(1/fr) or 1;x*=r/q;y*=r/q;z=(z0+z1)/2+(z1-z0)/2*y;R=float(np.interp(z,[k[0] for k in zs],[k[1] for k in zs]))+e*(1-sm(.8,1,r))-.008*sm(.9,1,r);a=ce+x*am;return Vector((s*cos(a)*R,sen(a)*R,z))
            F.grade(j,m,f,26,30)
        lado(-.09,-.36,'plastico',.026,.72);lado(-.12,-.20,'escuro',.034,.35);lado(-.135,-.185,'lima',.040,.26)
        j='JOE_'+L_;F.esf(j,'escuro',0,0,0,.112)
        for q in(-1,1):
            mt=Matrix.Translation((q*.062,0,0))@Matrix.Rotation(q*pi/2,4,'Y');F.torno(j,['escuro','grafite','led'],[(.0,.0),(.112,.0),(.118,.012),(.118,.045),(.106,.06),(.09,.06),(.085,.046),(.064,.046),(.060,.056),(.048,.062),(.046,.054),(.0,.054)],mt,44,mi=[0,0,0,0,1,1,1,0,0,2,2]);F.tubo(j,'led',[mt@Vector((cos(a)*.074,sen(a)*.074,.047)) for a in [i/28*2*pi for i in range(28)]],.0055,fecha=True)
        def rot(u,v):
            x,y=u*2-1,v*2-1;r=max(abs(x),abs(y));q=(abs(x)**3+abs(y)**3)**(1/3) or 1;x*=r/q;y*=r/q;a=x*.95;R=.124-.02*sm(.8,1,r);return Vector((sen(a)*R*.92,-cos(a)*R,-.005+y*.135-.0))
        F.grade(j,'perna',rot,28,28)
        p=liso([(-.055,.0),(-.06,.065),(-.10,.096),(-.17,.116),(-.25,.112),(-.36,.088),(-.46,.070),(-.515,.066),(-.52,.0)]);membro(j,'perna',p,sul=(-.33,),ey=1.04);lado(-.12,-.40,'plastico',.022,.62,p,.55);F.torno(j,['escuro','grafite'],[(0,-.50),(.066,-.50),(.074,-.52),(.074,-.56),(.062,-.58),(0,-.58)],n=32,mi=[0,1,1,1,0])
        tenis(F,'PE_'+L_,s)
    F.esf('QUADRIL','escuro',0,.0,-.02,.27,.20,.10)
    return F.objs
def tenis(F,j,s):
    """y negativo = bico. solado em z≈-.115, origem no tornozelo"""
    Y0,Y1=.215,-.385   # calcanhar → bico
    X=[0,.06,.16,.3,.45,.6,.75,.87,.95,1];
    lar=lambda t:float(np.interp(t,X,[.045,.105,.132,.130,.127,.143,.158,.150,.112,.03]));cen=lambda t:s*.022*sen(t*pi*1.05)*1.0
    alt=lambda t:float(np.interp(t,[0,.05,.14,.30,.42,.55,.70,.84,.94,1],[.13,.215,.255,.250,.215,.150,.098,.072,.045,.0]))
    pt=lambda t,l,z:Vector((cen(t)+l,Y0+(Y1-Y0)*t,z))
    # entressola esculpida
    zt=lambda t:-.040+.040*(1-sm(0,.28,t))+.030*sm(.82,1.,t)+.010*sen(t*13);zb=lambda t:-.112+.032*sm(.86,1.,t)+.020*(1-sm(0,.05,t))
    def volta(u):   # contorno fechado
        t=u*2 if u<.5 else 2-u*2;t=.5-.5*cos(t*pi);return t,(1 if u<.5 else -1)
    def ent(u,v):
        t,q=volta(u);w=lar(t);z=zb(t)+(zt(t)-zb(t))*v;ab=1.10+.045*sen(v*pi)+.02*(1-v);on=.013*sen(t*30)*sen(v*pi)*(1-sm(.75,.95,t));su=-.012*math.exp(-((v-.56)/.07)**2);r=w*ab+on+su;e=Vector((0,.03*(1 if t<.03 else 0)-.022*sm(.93,1,t)*(1+.3*sen(v*pi)),0));p=pt(t,q*r,z)+e
        if t<.06:p.y+=.022*(1-t/.06)*(.6+.6*v)
        return p
    F.grade(j,'sola',ent,150,20,fecha=True)
    F.grade(j,'sola',lambda u,v:(lambda t,q:pt(t,q*lar(t)*1.10*(1-v),zt(t)+.002))(*volta(u)),150,3,fecha=True)
    def pis(u,v):
        t,q=volta(u);d=.006*(.5+.5*sen(u*76*pi))**6;z=zb(t)+.012-.040*v-(0 if v<1 else 0);p=pt(t,q*(lar(t)*1.135-d*(v>.3)),z)
        if t<.06:p.y+=.022*(1-t/.06)
        if t>.93:p.y-=.024*sm(.93,1,t)
        return p
    F.grade(j,'lima',pis,304,5,fecha=True,ang=.5);F.grade(j,'lima',lambda u,v:(lambda t,q:pt(t,q*lar(t)*1.13*(1-v),zb(t)-.028))(*volta(u)),152,3,fecha=True)
    # cabedal
    def cab(t,a,o=0.):   # a: 0..pi de um lado ao outro por cima
        w=lar(t)*1.02;h=alt(t);z0=zt(t)-.006;e=2.35;c,q=cos(a),sen(a);r=1/(abs(c)**e+abs(q)**e)**(1/e);p=pt(t,c*r*w*(1-.22*q*sm(0,.5,1-t)),z0+max(0,q)*r*(h-z0));
        if t<.10:p.y+=.012*sen(a)
        if o:n=Vector((c,(-.5*(t-.45) if t>.45 else .7*(.12-t)/.12 if t<.12 else 0),q*.9)).normalized();p+=n*o
        return p
    F.grade(j,'couro',lambda u,v:cab(u**.95,v*pi),90,48)
    def tira(t0,t1,a0,a1,m,o,nu=26,nv=14,cu=0.,fo=5):
        def f(u,v):
            x,y=u*2-1,v*2-1;r=max(abs(x),abs(y));q=(abs(x)**fo+abs(y)**fo)**(1/fo) or 1;x*=r/q;y*=r/q;a=a0+(a1-a0)*(y*.5+.5);t=t0+(t1-t0)*(x*.5+.5)+cu*(a-pi/2)**2;return cab(max(.0,min(.995,t)),a,o*(1-sm(.84,1,r))-.006*sm(.9,1,r))
        F.grade(j,m,f,nu,nv)
    tira(.80,.985,.06,pi-.06,'plastico',.013,24,40,.0,6);tira(.735,.80,.08,pi-.08,'branco',.016,10,40,-.035,8)       # bico e faixa clara
    for q in(0,1):
        A=(lambda x:pi-x) if q else (lambda x:x)
        tira(.30,.62,A(.12),A(.62),'branco',.014,26,12,0,4);tira(.05,.36,A(.10),A(.95),'plastico',.014,26,16,0,4);tira(.12,.30,A(.28),A(.42),'lima',.022,20,6,0,5);tira(.40,.66,A(.72),A(1.02),'plastico',.016,24,10,0,4)
        for i in range(4):tb=.44+i*.062;p=cab(tb,A(.98),.018);F.esf(j,'metal',p.x,p.y,p.z,.0085)
    tira(.0,.05,1.0,pi-1.0,'lima',.016,8,14,0,4)
    # gola acolchoada, língua e puxador
    F.tubo(j,'tecido2',[pt(.045+.31*(.5-.5*cos(i/28*2*pi)),.098*sen(i/28*2*pi),.232+.03*(1-sm(0,.35,.045+.31*(.5-.5*cos(i/28*2*pi))))-.008*0) for i in range(28)],.034,fecha=True,n=14)
    F.caixa(j,'tecido',0+cen(.4),Y0+(Y1-Y0)*.385,.235,.165,.055,.205,r=(-.42,0,0),bis=.026,seg=6);F.caixa(j,'plastico',cen(.4),Y0+(Y1-Y0)*.405,.262,.105,.03,.10,r=(-.42,0,0),bis=.013);F.caixa(j,'escuro',cen(0),Y0+.012,.225,.05,.03,.10,r=(.1,0,0),bis=.012)
    # cadarço em fita
    for i in range(4):
        t=.44+i*.062;F.tubo(j,'lima',[cab(t+.006*((k/12-.5)**2)*4,.92+(pi-1.84)*k/12,.022+.012*sen(k/12*pi)) for k in range(13)],0,achata=(.0175,.0085,lambda q,t=t:(cab(t,.92+(pi-1.84)*q,.05)-cab(t,.92+(pi-1.84)*q,0))),n=14,sub=3)
    return
