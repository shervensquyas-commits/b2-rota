# veículos virados para a direita, para a barra do dia (sem o mascote): python3 mini.py arq saida
import bpy,sys,math,json
from mathutils import Vector
arq,saida=sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;bpy.ops.import_scene.gltf(filepath=arq);S.frame_set(12 if 0 else 40)
def dentro(o,n):
    while o:
        if o.name==n:return True
        o=o.parent
for o in list(bpy.data.objects):
    if o.type=='MESH' and dentro(o,'RAIZ'):bpy.data.objects.remove(o)
for m in bpy.data.materials:
    p=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None) if m.node_tree else None
    if p and m.name.startswith('veic_'):p.inputs['Coat Weight'].default_value=.6;p.inputs['Coat Roughness'].default_value=.08
bpy.context.view_layer.update()
P=[o.matrix_world@Vector(q) for o in bpy.data.objects if o.type=='MESH' for q in o.bound_box];a,b=[Vector(f(p[i] for p in P) for i in range(3)) for f in(min,max)];c=(a+b)/2;print('caixa',a,b)
def luz(d,en,cor,t):
    l=bpy.data.lights.new('l','AREA');l.energy=en;l.color=cor;l.size=t;o=bpy.data.objects.new('l',l);S.collection.objects.link(o);o.location=c+Vector(d);o.rotation_euler=(-Vector(d)).to_track_quat('-Z','Y').to_euler()
luz((-6,-2,5),700,(1,.97,.92),4);luz((-3,-7,3),380,(.95,.92,1),4);luz((2,5,5),420,(.8,.7,1),3)
w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.78,.95,1);w.node_tree.nodes['Background'].inputs[1].default_value=.55
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);S.collection.objects.link(co);S.camera=co;cam.type='ORTHO';az=-1.12;co.location=c+Vector((math.sin(az)*12,-math.cos(az)*12,3.0));co.rotation_euler=(c-co.location).to_track_quat('-Z','Y').to_euler();bpy.context.view_layer.update()
iv=co.matrix_world.inverted();Q=[iv@p for p in P];x0,x1=min(q.x for q in Q),max(q.x for q in Q);y0,y1=min(q.y for q in Q),max(q.y for q in Q);cam.ortho_scale=max(x1-x0,(y1-y0)*1.5)*.97;co.location+=co.matrix_world.to_3x3()@Vector(((x0+x1)/2,(y0+y1)/2,0))
S.render.engine='CYCLES';S.cycles.samples=48;S.cycles.use_denoising=True;S.render.film_transparent=True;S.render.image_settings.color_mode='RGBA';S.render.resolution_x=504;S.render.resolution_y=336;S.view_settings.view_transform='Khronos PBR Neutral';S.render.filepath=saida;bpy.ops.render.render(write_still=True)
