import sys,bpy,math,time;sys.path.insert(0,'/home/claude/filme')
from heroi import *
arq,yaw,W,H,SPP,saida=sys.argv[1],float(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5]),sys.argv[6];foco=sys.argv[7] if len(sys.argv)>7 else ''
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;bpy.ops.import_scene.gltf(filepath=arq)
J={o.name:o for o in bpy.data.objects}
for o in [o for o in bpy.data.objects if o.type=='MESH']:bpy.data.objects.remove(o)
t=time.time();O=monta(J,materiais());print('pecas',len(O),sum(len(o.data.polygons) for o in O),round(time.time()-t,1))
r=J['CENA'];r.rotation_mode='XYZ';r.rotation_euler=(0,0,yaw)
def luz(p,alvo,en,cor,tam):l=bpy.data.lights.new('l','AREA');l.energy=en;l.color=lin(cor)[:3];l.size=tam;o=bpy.data.objects.new('l',l);S.collection.objects.link(o);o.location=p;o.rotation_euler=(Vector(alvo)-Vector(p)).to_track_quat('-Z','Y').to_euler()
al=(0,0,2);luz((-4,-6,7),al,1000,'#fff4e8',2.2);luz((5,-5,3.5),al,220,'#e4d8ff',3);luz((4.5,4.5,5),al,900,'#b98aff',2.5);luz((-5,4,4),al,650,'#d8b8ff',2.5)
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.42,.85,1);w.node_tree.nodes['Background'].inputs[1].default_value=.22
ch=No(bpy.data.materials.new('ch'));ch.set(Base_Color=lin('#5b3fa0'),Roughness=.38);F0=Fab(J,{'ch':ch.m});V=[(x,y,z) for y,z in [(-30,0),(4,0)]+[(4+4*math.sin(a),4-4*math.cos(a)) for a in [i/16*math.pi/2 for i in range(1,17)]]+[(8,30)] for x in(-40,40)];me=bpy.data.meshes.new('fundo');me.from_pydata(V,[],[(i*2,i*2+1,i*2+3,i*2+2) for i in range(len(V)//2-1)]);me.materials.append(ch.m);fo=bpy.data.objects.new('fundo',me);S.collection.objects.link(fo);[setattr(q,'use_smooth',True) for q in me.polygons];luz((0,3.6,6.5),(0,8,2.6),420,'#9a5cff',3)
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);S.collection.objects.link(co);S.camera=co;cam.sensor_fit='VERTICAL';cam.lens=85
z,d={'':(1.95,14.6),'cabeca':(2.95,5.),'pes':(.42,4.6),'tronco':(1.75,4.6)}[foco];co.location=(0,-d,z+.25);co.rotation_euler=(Vector((0,0,z))-co.location).to_track_quat('-Z','Y').to_euler()
S.render.engine='CYCLES';c=S.cycles;c.samples=SPP;c.use_denoising=True;c.max_bounces=6;c.sample_clamp_indirect=4;S.render.resolution_x=W;S.render.resolution_y=H;S.view_settings.view_transform='Khronos PBR Neutral';S.render.filepath=saida;t=time.time();bpy.ops.render.render(write_still=True);print('render',round(time.time()-t,1))
