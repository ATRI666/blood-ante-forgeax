import bpy,math
from pathlib import Path
from mathutils import Vector
base=Path(__file__).parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def load(key,pos=None,height=0,yaw=0):
 before=set(bpy.data.objects)
 bpy.ops.import_scene.gltf(filepath=str(base/'temp'/(key+'-preview.glb')))
 objs=list(set(bpy.data.objects)-before)
 if not pos:return
 bpy.context.view_layer.update()
 points=[o.matrix_world@Vector(v) for o in objs if o.type=='MESH' for v in o.bound_box]
 lo,hi=[Vector([fn(p[i] for p in points) for i in range(3)]) for fn in (min,max)]
 origin=(lo+hi)/2;origin.z=lo.z
 root=bpy.data.objects.new(key+' anchor',None);scene.collection.objects.link(root)
 for o in objs:
  if not o.parent:o.parent=root;o.location-=origin
 root.location=pos;root.scale=[height/(hi.z-lo.z)]*3;root.rotation_euler.z=yaw
load('room_environment')
load('gothic_statue',(-3.35,4.35,0),1.74,.55)
load('marble_bust_01',(2.15,5.05,1.48),.51,.5)
for o in bpy.data.objects:
 if o.type=='MESH':
  for f in o.data.polygons:f.use_smooth=False
def camera(name,pos,at):
 bpy.ops.object.camera_add(location=pos)
 c=bpy.context.object;c.name=name;c.data.lens=26
 c.rotation_euler=(Vector(at)-c.location).to_track_quat('-Z','Y').to_euler()
 scene.camera=c
camera('Door',(0,-2.16,1.5),(0,-7.49,1.3))
camera('Room overview',(2,-3.85,2.6),(0,5,2.3))
bpy.ops.wm.save_as_mainfile(filepath=str(base/'Foundry.blend'),compress=True)
