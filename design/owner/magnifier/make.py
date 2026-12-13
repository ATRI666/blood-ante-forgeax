import bpy,math,random,sys
from mathutils import Vector
from pathlib import Path
out=Path(sys.argv[-1])
random.seed(48)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
s=bpy.context.scene
def obj(name,data):
 o=bpy.data.objects.new(name,data);s.collection.objects.link(o);return o
from mathutils.bvhtree import BVHTree
import json,numpy as np
def surface(name,verts,faces,loc,m):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
 o=obj(name,mesh);o.location=loc;mesh.materials.append(m)
def mat(name,color,metal,rough,alpha=1):
 m=bpy.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 m.diffuse_color=(*color,1)
 if alpha<1:
  p.inputs['Transmission Weight'].default_value=.92;p.inputs['IOR'].default_value=1.48;p.inputs['Alpha'].default_value=alpha;m.surface_render_method='BLENDED'
  p.inputs['Emission Color'].default_value=(.0675,.1575,.2475,1);p.inputs['Emission Strength'].default_value=1
 return m
metal=mat('AgedBrass',(1,1,1),.88,.34)
glass=mat('BlueGlass',(.62,.78,.88),0,.06,.35)
def xyz(v):return (v[0],-v[2],v[1])
def voxel(name,verts,faces,mode):
 # Sample original local geometry, keeping all six pivots and exact bounds.
 v=np.array(verts);lo=v.min(0);hi=v.max(0)
 pitch=.0022 if name in ('BrassRing','Lens') else .00165
 count=np.maximum(1,2*np.round((hi-lo)/(2*pitch)).astype(int))
 if name=='Lens':count[:2]=52
 step=(hi-lo)/count
 field=np.zeros(tuple(count),dtype=np.int8)
 tree=BVHTree.FromPolygons(verts,faces,all_triangles=True)
 for i,j in np.ndindex(*count[:2]):
  x,y=lo[:2]+(np.array([i,j])+.5)*step[:2]
  top=tree.ray_cast((x,y,.05),(0,0,-1))[0]
  if top is None:continue
  bot=tree.ray_cast((x,y,-.05),(0,0,1))[0]
  if name=='Lens':field[i,j,:]=1;continue
  if bot is not None:
   a,b=np.rint((np.array([bot.z,top.z])-lo[2])/step[2]).astype(int)
   field[i,j,a:b]=1
 # Merge exposed, coplanar voxel faces into rectangles.
 vs=[];fs=[];indexes={}
 def index(q):
  key=tuple(q)
  if key not in indexes:
   indexes[key]=len(vs);vs.append(tuple(lo+step*q))
  return indexes[key]
 for axis in range(3):
  u=(axis+1)%3;w=(axis+2)%3
  delta=np.diff(field.transpose(axis,u,w),axis=0,prepend=0,append=0)
  for k,mask in enumerate(delta):
   for i,j in np.argwhere(mask):
    sign=mask[i,j]
    if not sign:continue
    a=i+1;b=j+1
    while a<mask.shape[0] and mask[a,j]==sign:a+=1
    while b<mask.shape[1] and np.all(mask[i:a,b]==sign):b+=1
    mask[i:a,j:b]=0;face=[]
    for x,y in [(i,j),(a,j),(a,b),(i,b)]:
     q=np.zeros(3,dtype=int);q[axis]=k;q[u]=x;q[w]=y;face.append(index(q))
    fs.append(face[::-1] if sign>0 else face)
 return vs,fs
mode=sys.argv[-2]
for n in json.loads(Path(__file__).with_name('base.json').read_text()):
 name=n['name'];loc=xyz(n['translation']);m=glass if name=='Lens' else metal
 verts=[xyz([v[i]*n['scale'][i] for i in range(3)]) for v in n['v']]
 faces=list(zip(*[iter(n['f'])]*3))
 if mode=='Original':surface(name,verts,faces,loc,m);continue
 verts,faces=voxel(name,verts,faces,mode)
 surface(name,verts,faces,loc,m)
if mode=='Magnifier':bpy.ops.export_scene.gltf(filepath=str(out/'item_magnifier.glb'),export_format='GLB',export_animations=False)
if mode=='Magnifier':
 import struct
 path=out/'item_magnifier.glb'
 def readglb(path):
  raw=path.read_bytes();end=20+struct.unpack_from('<I',raw,12)[0]
  return json.loads(raw[20:end]),raw[end:]
 original,_=readglb(Path(__file__).with_name('source.glb'))
 g,tail=readglb(path)
 for i,m in enumerate(g['materials']):
  g['materials'][i]=next(t for t in original['materials'] if t['name']==m['name'])
 g['extensionsUsed']=['KHR_materials_ior','KHR_materials_transmission']
 data=json.dumps(g,separators=(',',':')).encode();data+=b' '*(-len(data)%4)
 path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,20+len(data)+len(tail),len(data),b'JSON')+data+tail)
floor=mat('Slate',(.022,.022,.027),0,.84)
bpy.ops.mesh.primitive_plane_add(size=3,location=(0,0,-.001))
bpy.context.object.data.materials.append(floor)
target=Vector((0,.054,.016))
def aim(o,p):
 o.location=p;o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
cam=obj('Portrait',bpy.data.cameras.new('Portrait'));cam.data.type='ORTHO';cam.data.ortho_scale=.285
aim(cam,(.16,.214,.52));s.camera=cam
s.world=bpy.data.worlds.new('Studio');s.world.color=(.21,.17,.13)
for name,pos,color,power,size in [('Amber',(.14,-.13,.3),(1,.68,.42),2.8,.21),('Edge',(-.22,.04,.08),(.41,.73,1),2,.12),('Soft',(-.1,.14,.38),(1,.88,.76),1.5,.23)]:
 l=bpy.data.lights.new(name,'AREA');l.energy=power;l.color=color;l.shape='DISK';l.size=size
 aim(obj(name,l),pos)
s.render.engine='CYCLES';s.cycles.samples=12;s.cycles.use_denoising=True
s.render.resolution_x=s.render.resolution_y=900;s.render.resolution_percentage=100
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   v=area.spaces.active;v.region_3d.view_perspective='CAMERA';v.shading.color_type='MATERIAL';v.clip_start=.001
s.render.filepath=str(out/(mode+'.png'))
if mode=='Magnifier':bpy.ops.wm.save_as_mainfile(filepath=str(out/'Magnifier.blend'))
bpy.ops.render.render(write_still=True)
