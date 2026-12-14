import bpy,json,sys
from pathlib import Path
from mathutils import Vector
root=Path(sys.argv[-1])
src=root/'work/trumps'
out=root/'outputs'
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
def material(name,color):
 m=bpy.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1)
 p.inputs['Roughness'].default_value=.66
 return m
def box(n,p,sz,m):
 bpy.ops.mesh.primitive_cube_add(size=1,location=p)
 o=bpy.context.object;o.name=n;o.dimensions=sz;o.data.materials.append(m)
 return o
edge=material('Cut paper',(.085,.041,.021))
for i,(name,g) in enumerate(json.loads((src/'geometry.json').read_text()).items()):
 x=(i%7-3)*.332;y=(.5-i//7)*.456
 mesh=bpy.data.meshes.new(name)
 mesh.from_pydata(list(zip(*[iter(g['position'])]*3)),[],list(zip(*[iter(g['indices'])]*3)));mesh.update()
 uv=mesh.uv_layers.new()
 for l in mesh.loops:
  k=l.vertex_index*2;uv.data[l.index].uv=(g['uv'][k],1-g['uv'][k+1])
 o=bpy.data.objects.new(name,mesh);s.collection.objects.link(o);o.location=(x,y,.0075)
 m=material(name,(1,1,1));t=m.node_tree
 im=t.nodes.new('ShaderNodeTexImage');im.image=bpy.data.images.load(str(src/(name+'.png')));im.image.pack();im.location=(-600,300)
 t.links.new(im.outputs[0],t.nodes.get('Principled BSDF').inputs['Base Color']);mesh.materials.append(m)
 for j,z in enumerate([-.0045,0,.0045]):
  delta=.004 if j==1 else 0
  b=box(name+' paper',(0,0,z-.0075),(.30-delta,.42-delta,.006 if j==1 else .003),edge);b.parent=o
bpy.ops.export_scene.gltf(filepath=str(out/'Trumps.glb'),export_format='GLB',export_animations=False)
box('Backdrop',(0,0,-.026),(5,4,.02),material('Slate',(.013,.015,.018)))
bpy.ops.object.camera_add(location=(0,-1.4,4))
s.camera=bpy.context.object;s.camera.rotation_euler=(-s.camera.location).to_track_quat('-Z','Y').to_euler();s.camera.data.type='ORTHO';s.camera.data.ortho_scale=2.5
for loc,power in [((-.9,-.8,2),110),((1,.7,2),65)]:
 bpy.ops.object.light_add(type='AREA',location=loc)
 l=bpy.context.object;l.data.energy=power;l.data.size=1.2
s.render.engine='CYCLES';s.cycles.samples=6;s.cycles.use_denoising=True
s.render.resolution_x=1920;s.render.resolution_y=800;s.render.resolution_percentage=100
s.render.filepath=str(out/'Trumps.png')
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':area.spaces.active.region_3d.view_perspective='CAMERA'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Trumps.blend'),compress=True)
bpy.ops.render.render(write_still=True)
