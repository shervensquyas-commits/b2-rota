import bpy,sys;sys.path.insert(0,'/home/claude/filme');import heroi_web as h;h.QF=.42
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath='pose_b2_pose.glb')
J={o.name:o for o in bpy.data.objects}
for o in [o for o in bpy.data.objects if o.type=='MESH']:bpy.data.objects.remove(o)
O=h.monta(J,h.materiais());MP=dict(tecido='casaco',tecido2='casaco2',plastico='roxo',couro='luva',borracha='luva',metal='metal',grafite='metal',acrilico='aba')
dg=bpy.context.evaluated_depsgraph_get();G={}
for o in O:
    me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg);me.transform(o.matrix_local);G.setdefault(o['g'],[]).append(me)
for o in list(bpy.data.objects):bpy.data.objects.remove(o)
import bmesh
tot=0;novos={}
def mat(n):
    if n not in novos:novos[n]=bpy.data.materials.new(n)
    return novos[n]
for g,ms in G.items():
    S={}
    for me in ms:
        bm=bmesh.new();bm.from_mesh(me);sh=me.attributes.get('sharp_edge')
        for k,m in enumerate(me.materials):
            n=m.name.split('.')[0][2:];n=MP.get(n,n);b=bm.copy();bmesh.ops.delete(b,geom=[f for f in b.faces if f.material_index!=k],context='FACES')
            if not b.faces:b.free();continue
            for f in b.faces:f.material_index=0
            x=bpy.data.meshes.new('x');b.to_mesh(x);b.free();S.setdefault(n,[]).append(x)
    for n,xs in S.items():
        os=[]
        for x in xs:o=bpy.data.objects.new(f'{g}__{n}',x);x.materials.clear();x.materials.append(mat(n));bpy.context.scene.collection.objects.link(o);os.append(o)
        bpy.ops.object.select_all(action='DESELECT')
        for o in os:o.select_set(True)
        bpy.context.view_layer.objects.active=os[0]
        if len(os)>1:bpy.ops.object.join()
        o=os[0];o.name=f'{g}__{n}'
        if n not in('cara','tela','logo'):
            while o.data.uv_layers:o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.calc_loop_triangles();tot+=len(o.data.loop_triangles)
print('tri',tot,'malhas',len(bpy.data.objects));bpy.ops.export_scene.gltf(filepath='web_bruto.glb',export_format='GLB',export_yup=True,export_apply=True,export_materials='EXPORT',export_animations=False)
