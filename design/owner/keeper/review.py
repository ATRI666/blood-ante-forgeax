import bpy,sys,math,numpy as np
from pathlib import Path
from mathutils import Vector
root=Path(__file__).parent.resolve()
out=root/'temp'
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
def load(name,suffix):
 before=set(bpy.data.objects)
 bpy.ops.import_scene.gltf(filepath=str(out/(name+suffix+'.glb')))
 bpy.context.view_layer.update()
 objs=list(set(bpy.data.objects)-before)
 m=next(o for o in objs if o.type=='MESH' and len(o.data.materials)>0)
 mesh=bpy.data.meshes.new_from_object(m.evaluated_get(bpy.context.evaluated_depsgraph_get()))
 mesh.transform(m.matrix_world)
 for o in objs:bpy.data.objects.remove(o,do_unlink=True)
 o=bpy.data.objects.new(name+suffix,mesh);s.collection.objects.link(o)
 return o
def bounds(o):
 v=np.array([v.co[:] for v in o.data.vertices])
 return v.min(0),v.max(0)
parts=['torso','arm-l','arm-r','leg-l','leg-r','bosshead']
for j,k in enumerate(parts):
 o=load(k,'')
 for f in o.data.polygons:f.use_smooth=False
 for i,ang in enumerate([0,math.pi/2,math.pi]):
  item=o if not i else o.copy()
  if i:s.collection.objects.link(item)
  item.location.x=(i-1)*1.78
  item.rotation_euler.z=ang
s.render.engine='CYCLES';s.cycles.samples=4;s.cycles.use_denoising=True;s.cycles.max_bounces=2
s.world=bpy.data.worlds.new('Studio');s.world.color=(.32,.35,.41)
s.view_settings.look='AgX - Medium High Contrast'
def light(pos,color,power,size):
 bpy.ops.object.light_add(type='AREA',location=pos)
 l=bpy.context.object;l.data.energy=power;l.data.color=color;l.data.shape='DISK';l.data.size=size
 l.rotation_euler=(Vector((0,0,1.3))-l.location).to_track_quat('-Z','Y').to_euler()
light((-2,-4,5),(1,.76,.54),530,4)
light((3,-2,3),(.56,.72,1),220,3)
light((0,1.5,4),(.65,.8,1),600,4)
bpy.ops.object.camera_add(location=(0,-10,1.3),rotation=(math.pi/2,0,0))
c=bpy.context.object;s.camera=c;c.data.type='ORTHO';c.data.ortho_scale=5.9
s.render.resolution_x=1780;s.render.resolution_y=960;c.data.ortho_scale=5.46
s.render.filepath=str(out/'Keeper.png')
bpy.ops.render.render(write_still=True)
