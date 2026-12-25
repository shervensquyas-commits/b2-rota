# ---------- trenó, renas e saco (só no filme do Noel) ----------
TR=bpy.data.objects.new('TRENO',None);col.objects.link(TR)
for o in list(BOT):
    if o.name in bpy.data.objects and o.type=='MESH' and not pai(o,('RAIZ',)):bpy.data.objects.remove(o)
E=bpy.data.objects.new('ASSENTO',None);col.objects.link(E);E.parent=TR;E.location=(0,.04,-.33);E.scale=(.76,)*3
rz=J['RAIZ'];rz.parent=E;rz.matrix_parent_inverse=Matrix()
INI,VELO=13,.62   # começo e ritmo dos gestos dentro do filme
for ac in bpy.data.actions:
    for ly in ac.layers:
        for st in ly.strips:
            for cb in st.channelbags:
                for fc in cb.fcurves:
                    for kp in fc.keyframe_points:kp.co.x=(kp.co.x-INI)/VELO;kp.handle_left.x=(kp.handle_left.x-INI)/VELO;kp.handle_right.x=(kp.handle_right.x-INI)/VELO
def curva(P,r,m,pai=TR,fecha=False,res=8,ts=None):
    c=bpy.data.curves.new('cv','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=4;c.resolution_u=res;c.use_fill_caps=True;s=c.splines.new('NURBS');s.points.add(len(P)-1);s.use_endpoint_u=not fecha;s.use_cyclic_u=fecha;s.order_u=4
    for i,p in enumerate(P):s.points[i].co=(*p,1);s.points[i].radius=ts[i] if ts else 1
    c.materials.append(m);o=bpy.data.objects.new('cv',c);col.objects.link(o);o.parent=pai;return o
ouro=mat('dourado','#ffc23a',.2,Metallic=1);ouro.rel(ouro.ruido(12),.05,.01);ouro=ouro.m
laca=mat('laca','#430a96',.2,Coat_Weight=1,Coat_Roughness=.04);laca.rel(laca.ruido(3,2),.05,.03);laca=laca.m
velu=mat('veludo','#b3122a',.9,Sheen_Weight=1,Sheen_Roughness=.35,Sheen_Tint=(1,.4,.4,1));velu.rel(velu.ruido(40,6,.7),.3,.012);velu=velu.m
lim=mat('limao2','#9fe00c',.35,Coat_Weight=.5).m
def liso2(P,n=6):
    Q=[];L=len(P)
    for i in range(L):
        a,b,c,d=(Vector(P[(i+k)%L]) for k in(-1,0,1,2))
        for k in range(n):t=k/n;Q.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return Q
PF=[(-1.08,.92),(-1.02,1.10),(-.86,1.12),(-.75,.96),(-.68,.74),(-.52,.62),(-.1,.60),(.26,.62),(.42,.80),(.50,1.16),(.62,1.36),(.80,1.36),(.90,1.14),(.88,.66),(.74,.34),(.42,.18),(-.5,.18),(-.88,.38),(-1.06,.66)]
def extru(P,x0,x1,m,bis,pai=TR):
    n=len(P);V=[(x0,*p) for p in P]+[(x1,*p) for p in P];F=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)];o=malha('ext',V,F,m,pai,True);o.data.validate();b=bmesh.new();b.from_mesh(o.data);bmesh.ops.recalc_face_normals(b,faces=b.faces);b.to_mesh(o.data);b.free()
    if bis:x=o.modifiers.new('b','BEVEL');x.width=bis;x.segments=4;x.limit_method='ANGLE';x.angle_limit=.9;x.harden_normals=True
    return o
Q=[tuple(q) for q in liso2(PF)];extru(Q,-.52,.52,laca,.035)
IN=[((y+.09)*.93-.09,(z-.62)*.9+.62) for y,z in Q];extru([(y,z+.03) for y,z in Q if -.7<y<.45 and .55<z<.9],-.44,.44,velu,.02)
prim('caixa',velu,T(0,.47,.93,.86,.10,.62,r=(-.12,0,0)),bisel=.045,sub=5,pai=TR)
for s in(-1,1):
    curva([(s*.535,*q) for q in Q[::2]],.024,ouro,fecha=True)
    curva([(s*.537,*p) for p in [(-.92,.72),(-.7,.50),(-.4,.36),(.1,.32),(.5,.40),(.70,.62),(.72,.95)]],.013,lim)
    curva([(s*.44,1.42,.02),(s*.44,.9,-.10),(s*.44,.2,-.12),(s*.44,-.7,-.12),(s*.44,-1.15,-.08),(s*.44,-1.45,.10),(s*.44,-1.52,.38),(s*.44,-1.36,.55),(s*.44,-1.20,.46),(s*.44,-1.26,.34)],.034,ouro)
    for y in(-.62,0,.62):curva([(s*.44,y,-.1),(s*.47,y+.05,.08),(s*.46,y,.26)],.022,ouro)
    # marca na lateral
    o=malha('mk',[(s*.542,-s*-.24-.02,.30),(s*.542,s*-.24-.02,.30),(s*.542,s*-.24-.02,.78),(s*.542,-s*-.24-.02,.78)],[(0,1,2,3)],HM['logo'],TR);uvl=o.data.uv_layers.new().data
    for k,uv in enumerate([(1,0),(0,0),(0,1),(1,1)]):uvl[k].uv=uv
    for i in range(12):
        q=Q[(i*9+4)%len(Q)];prim('esfera',LUZ[i%4],T(s*.575,q[0],q[1],.03),d=2,pai=TR)
# plataforma, saco e presentes
prim('caixa',laca,T(0,1.12,.26,.92,.62,.09),bisel=.03,pai=TR);curva([(-.46,.85,.31),(-.46,1.42,.31),(.46,1.42,.31),(.46,.85,.31)],.02,ouro)
b=bmesh.new()
for x,y,z,r in[(0,1.13,.62,.36),(.16,1.2,.55,.28),(-.17,1.08,.55,.28),(0,1.12,.95,.24),(.03,1.1,1.13,.13)]:q=bmesh.ops.create_icosphere(b,subdivisions=3,radius=r);bmesh.ops.translate(b,verts=q['verts'],vec=(x,y,z))
me=bpy.data.meshes.new('saco');b.to_mesh(me);b.free();o=bpy.data.objects.new('saco',me);col.objects.link(o);me.materials.append(velu);o.parent=TR;r=o.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=.03;r.use_smooth_shade=True;q=o.modifiers.new('s','SMOOTH');q.iterations=8
curva([(.17*math.cos(a),1.115+.17*math.sin(a),1.10) for a in[i/10*6.283 for i in range(10)]],.025,ouro,fecha=True)
# renas
pel=mat('pelagem','#a8683a',.75,Sheen_Weight=.6,Sheen_Roughness=.4);pel.l(pel.rampa(pel.ruido(9,6,.65),(.3,'#8a4f27'),(.7,'#c08148')),pel.p.inputs['Base Color']);w=pel.n('TexNoise',Scale=60,Detail=5);mm=pel.n('Mapping');mm.inputs['Scale'].default_value=(1,.18,.5);pel.l(pel.coord(),mm.inputs[0]);pel.l(mm.outputs[0],w.inputs['Vector']);pel.rel(w.outputs[0],.45,.012);pel=pel.m
crm=mat('creme','#f3dcbc',.8,Sheen_Weight=.6);crm.rel(crm.ruido(50,5,.7),.35,.01);crm=crm.m;chi=mat('chifre','#6b4226',.6);chi.rel(chi.ruido(20,5),.3,.01);chi=chi.m;cas=mat('casco','#2a1712',.3,Coat_Weight=.5).m;olh=mat('olho','#0a0508',.05,Coat_Weight=1).m;bri=mat('brilho','#ffffff',.3,Emission_Color=(1,1,1,1),Emission_Strength=3).m;nzv=mat('nariz','#ff2a2a',.2,Emission_Color=lin('#ff1c1c'),Emission_Strength=3.2,Coat_Weight=1).m;nzp=mat('nariz2','#3a1a14',.15,Coat_Weight=1).m;arr=mat('arreio','#c4152c',.4,Coat_Weight=.4).m
def bolhas(L,m,pai,vox=.028,it=7):
    b=bmesh.new()
    for x,y,z,a,bb,c in L:q=bmesh.ops.create_icosphere(b,subdivisions=3,radius=1);bmesh.ops.scale(b,verts=q['verts'],vec=(a,bb,c));bmesh.ops.translate(b,verts=q['verts'],vec=(x,y,z))
    me=bpy.data.meshes.new('blh');b.to_mesh(me);b.free();o=bpy.data.objects.new('blh',me);col.objects.link(o);me.materials.append(m);o.parent=pai;r=o.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=vox;r.use_smooth_shade=True;q=o.modifiers.new('s','SMOOTH');q.iterations=it;return o
def vazio(pai,p):o=bpy.data.objects.new('e',None);col.objects.link(o);o.parent=pai;o.location=p;return o
RENAS=[]
def rena(x,y,fase,verm):
    g=vazio(TR,(x,y,-.05));g.scale=(.80,)*3
    bolhas([(0,.28,1.02,.27,.36,.28),(0,-.08,1.03,.25,.36,.27),(0,-.36,1.08,.26,.27,.30),(0,-.52,1.30,.17,.19,.24),(0,-.62,1.50,.15,.16,.2)],pel,g)
    bolhas([(0,-.55,1.08,.17,.13,.24),(0,-.67,1.32,.11,.1,.17)],crm,g)
    bolhas([(0,.64,1.16,.09,.13,.11),(0,.70,1.24,.07,.08,.09)],crm,g,.02)
    c=vazio(g,(0,-.66,1.62));bolhas([(0,-.02,.10,.215,.22,.21),(0,-.22,.03,.15,.17,.14),(0,.02,.0,.16,.16,.16)],pel,c,.022,6);bolhas([(0,-.33,-.005,.145,.12,.115)],crm,c,.02,5)
    prim('esfera',nzv if verm else nzp,T(0,-.455,.055,.072 if verm else .055),d=3,pai=c)
    if verm:l=bpy.data.lights.new('nz','POINT');l.energy=5;l.color=(1,.08,.05);l.shadow_soft_size=.07;q=bpy.data.objects.new('nz',l);col.objects.link(q);q.parent=c;q.location=(0,-.6,.07)
    for s in(-1,1):
        prim('esfera',olh,T(s*.135,-.175,.15,.055,.045,.075),d=3,pai=c);prim('esfera',bri,T(s*.135-.012,-.219,.185,.016),d=2,pai=c)
        bolhas([(s*.27,.02,.18,.12,.035,.06)],pel,c,.014,3);prim('esfera',crm,T(s*.28,-.018,.18,.08,.015,.035),d=2,pai=c)
        curva([(s*.09,.02,.28),(s*.14,.04,.42),(s*.26,.06,.54),(s*.30,.05,.70),(s*.24,.02,.84)],.030,chi,c,ts=[1.1,1,.9,.75,.5]);curva([(s*.15,.04,.44),(s*.13,-.08,.54),(s*.15,-.14,.64)],.022,chi,c,ts=[1,.9,.5]);curva([(s*.28,.06,.60),(s*.38,.03,.68),(s*.42,.0,.78)],.022,chi,c,ts=[1,.9,.5])
    prim('esfera',crm,T(0,-.02,.30,.09,.09,.07),d=3,pai=c)
    def cinta(yy,zz,a,b_,r,m,inc=0,n=16):return curva([(math.cos(k/n*6.283)*a,yy+math.sin(k/n*6.283)*b_*math.sin(inc),zz+math.sin(k/n*6.283)*b_*math.cos(inc)) for k in range(n)],r,m,g,fecha=True)
    cinta(-.1,1.03,.262,.285,.03,arr);cinta(-.50,1.22,.215,.27,.034,arr,.62);curva([(.27,-.4,1.12),(.285,-.1,1.10),(.29,.3,1.05)],.018,arr,g);curva([(-.27,-.4,1.12),(-.285,-.1,1.10),(-.29,.3,1.05)],.018,arr,g)
    for k in range(7):a=math.pi*(1.12+.76*k/6);prim('esfera',ouro,T(math.cos(a)*.235,-.50+math.sin(a)*.27*math.sin(.62)-.03,1.22+math.sin(a)*.27*math.cos(.62),.04),d=2,pai=g)
    pern=[]
    for s in(-1,1):
        for fr in(-1,1):
            q=vazio(g,(s*.15,-.36 if fr<0 else .34,.92));bolhas([(0,0,0,.105,.13,.15),(0,0,-.16,.075,.09,.15),(0,0,-.30,.055,.06,.1)],pel,q,.02,4);j=vazio(q,(0,0,-.36));bolhas([(0,0,0,.055,.06,.07),(0,0,-.14,.042,.046,.14),(0,0,-.27,.05,.054,.08)],crm,j,.016,3);prim('cil',cas,T(0,-.01,-.36,.062,.07,.10),r2=.8,bisel=0,pai=j);pern.append((q,j,s,fr))
    RENAS.append((g,c,pern,fase,Vector((x,y,-.05))))
rena(-.42,-2.35,0,True);rena(.42,-2.2,.45,False)
# rédeas das mãos até o arreio
for x,y,s in((-.42,-2.35,-1),(.42,-2.2,1)):
    for q in(-1,1):curva([(s*.23+q*.02,-.50,.98),(s*.30,-.95,.93),(x+q*.23,-1.6,.80),(x+q*.23,y+.05,.84)],.012,arr)
curva([(0,-1.1,.2),(0,-1.7,.25),(0,-2.3,.45)],.028,ouro);curva([(-.62,-2.05,.62),(0,-2.0,.60),(.62,-2.0,.62)],.022,ouro)
# caminho: vem de longe, passa pela vila e sobe
NF=int(os.environ.get('NF','112'));N=NF;ez=lambda x:(lambda t:t*t*(3-2*t))(max(0,min(1,x)))
def pos(t):
    a=1-ez(t/1.55);p=Vector((-1.5*a,15*a,R+2.75+5.5*a+.16*math.sin(t*2.6)));k=max(0,(t-3.05)/1.35);p+=Vector((-.6*k*k,-9.5*k**2.2,6.6*k**2));return p
for f in range(-1,N+1):
    t=f/24;p=pos(t);v=pos(t+.04)-pos(t-.04);TR.location=p;pt=math.atan2(v.z,abs(v.y)+1.5)*.62;TR.rotation_euler=(-pt-.03*math.sin(t*2.6+1),.05*math.sin(t*1.9),.05*math.sin(t*1.7));TR.keyframe_insert('location',frame=f);TR.keyframe_insert('rotation_euler',frame=f)
    for g,c,pern,fa,b0 in RENAS:
        w=(t*2.15+fa)*6.283;g.location=b0+Vector((0,0,.05*math.sin(w)));g.rotation_euler=(.06*math.sin(w+.8),0,0);c.rotation_euler=(-.08+.09*math.sin(w+1.9),0,.06*math.sin(t*2+fa*7));g.keyframe_insert('location',frame=f);g.keyframe_insert('rotation_euler',frame=f);c.keyframe_insert('rotation_euler',frame=f)
        for q,j,s,fr in pern:
            h=w+(0 if fr<0 else 2.4)+s*.35;q.rotation_euler=(-.15*fr+.72*math.sin(h),0,0);j.rotation_euler=((-1 if fr<0 else 1)*0+max(0,.55-.75*math.cos(h))*(1 if fr<0 else .85),0,0);q.keyframe_insert('rotation_euler',frame=f);j.keyframe_insert('rotation_euler',frame=f)
# rastro de estrelas douradas e presentes jogados
for k,cc in enumerate(['#ffd76a','#fff3c4','#b8ff3a']):
    m=mat('rst%d'%k,cc,.3,Emission_Color=lin(cc),Emission_Strength=9).m;ms=bpy.data.meshes.new('rs');b=bmesh.new();bmesh.ops.create_icosphere(b,subdivisions=2,radius=.045);b.to_mesh(ms);b.free();ms.materials.append(m)
    for i in range(95 if k<2 else 40):
        o=bpy.data.objects.new('rs',ms);col.objects.link(o);t0=random.uniform(-.2,4.4);vida=random.uniform(.6,1.2);p0=pos(t0)+Vector((random.uniform(-.55,.55),1.3+random.uniform(0,.3),random.uniform(-.15,.7)));e=random.uniform(.5,1.35)
        o.scale=(0,0,0);o.keyframe_insert('scale',frame=int(t0*24)-1)
        for u in(0,.25,.6,1):o.location=p0+Vector((random.uniform(-.12,.12),4.2*u*vida,-.8*u*u));o.scale=(e*(1-u)**.7,)*3;o.keyframe_insert('location',frame=int((t0+u*vida)*24));o.keyframe_insert('scale',frame=int((t0+u*vida)*24))
CORP=[('#e02b36','#fff4d6'),('#1f9d57','#ffd23f'),('#7a35e0','#b6ef2b'),('#f0a818','#e02b36')]
for i in range(9):
    g=vazio(None,(0,0,0));antes=set(bpy.data.objects);presente(T(0,0,-.2),.72,*CORP[i%4])
    for o in set(bpy.data.objects)-antes:o.parent=g
    t0=1.35+i*.24;p0=pos(t0)+Vector((0,.95,1.1));vx=(-1 if i%2 else 1)*random.uniform(.7,1.5)
    for f in range(int(t0*24)-1,int(t0*24)+54,3):
        u=max(0,f/24-t0);g.location=p0+Vector((vx*u,1.6*u,2.6*u-3.4*u*u));g.rotation_euler=(u*3.2*(1 if i%3 else -1),u*2.1,u*1.4);e=min(1,u*7);g.scale=(max(.001,e),)*3;g.keyframe_insert('location',frame=f);g.keyframe_insert('rotation_euler',frame=f);g.keyframe_insert('scale',frame=f)
    g.scale=(0,0,0);g.keyframe_insert('scale',frame=-2);g.keyframe_insert('scale',frame=int(t0*24)+56)
# lua
LUA=(-21.9+2.0,26+1.7,R+11.0)
lu=mat('lua','#fff0c8',1,Emission_Strength=1.25);cr=lu.ruido(1.1,5,.55);lu.l(lu.rampa(cr,(.38,'#d9bd86'),(.56,'#fff3d2')),lu.p.inputs['Emission Color']);prim('esfera',lu.m,T(*LUA,3.0),d=5,pai=None)
halo=No(bpy.data.materials.new('halo'));tc_=halo.n('TexCoord');gr=halo.n('TexGradient',_gradient_type='SPHERICAL');halo.l(tc_.outputs['Object'],gr.inputs[0]);em=halo.n('Emission');em.inputs[0].default_value=lin('#ffd9a0');tp=halo.n('BsdfTransparent');mx_=halo.n('MixShader');pw=halo.n('Math',_operation='POWER');pw.inputs[1].default_value=2.2;mu=halo.n('Math',_operation='MULTIPLY');mu.inputs[1].default_value=.42;halo.l(gr.outputs[1],pw.inputs[0]);halo.l(pw.outputs[0],mu.inputs[0]);halo.l(mu.outputs[0],mx_.inputs[0]);halo.l(tp.outputs[0],mx_.inputs[1]);halo.l(em.outputs[0],mx_.inputs[2]);halo.l(mx_.outputs[0],halo.o.inputs[0])
o=malha('halo',[(-1,0,-1),(1,0,-1),(1,0,1),(-1,0,1)],[(0,1,2,3)],halo.m,None);o.matrix_local=T(LUA[0]-.65*1.5,LUA[1]+.76*3.5,LUA[2],9,r=(0,0,.70))
