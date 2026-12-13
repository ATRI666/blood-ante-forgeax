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
def mat(name,color,metal,rough,alpha=1):
 m=bpy.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 m.diffuse_color=(*color,1)
 return m
from mathutils import Quaternion,geometry
from mathutils.bvhtree import BVHTree
root=out;out=root/'outputs';temp=root/'work/props'
def xyz(v):return (v[0],-v[2],v[1])
def voxel(name,verts,faces,uv,scale):
 v=np.array(verts);lo=v.min(0);hi=v.max(0)
 pitch={'shotgun':.006,'table_gothic':.008,'saw':.00165,'handcuffs':.00185,'hammer':.0025,'aegis':.0025,'gloves':.003,'iou':.0022}[id]
 if 'Rivet' in name or 'Keyhole' in name:pitch=.00085
 if 'Chain' in name:pitch=.001
 count=np.maximum(2,2*np.round((hi-lo)*scale/(2*pitch)).astype(int))
 step=(hi-lo)/count
 field=np.zeros(tuple(count),dtype=np.int8)
 tree=BVHTree.FromPolygons(verts,faces,all_triangles=True)
 axis=int(np.argmin(count));u=(axis+1)%3;w=(axis+2)%3
 direction=Vector((0,0,0));direction[axis]=1
 arr=field.transpose(u,w,axis)
 for i,j in np.ndindex(*arr.shape[:2]):
  pt=Vector((0,0,0));pt[u]=lo[u]+(i+.50001)*step[u];pt[w]=lo[w]+(j+.50001)*step[w];pt[axis]=-2
  hit=[]
  for r in range(32):
   p=tree.ray_cast(pt,direction)[0]
   if p is None:break
   hit.append((p[axis]-lo[axis])/step[axis]);pt=p+direction*.00001
  if not hit:continue
  if uv is None and len(hit)<4:hit=[hit[0],hit[-1]]
  for k in range(0,len(hit),2):
   a=max(0,min(count[axis]-1,round(hit[k])));b=round(hit[min(k+1,len(hit)-1)])
   arr[i,j,a:max(a+1,b)]=1
 if id=='table_gothic':
  for ax in range(3):
   pad=np.pad(field,1)
   near=np.roll(pad,1,axis=ax)&np.roll(pad,-1,axis=ax)
   field|=near[1:-1,1:-1,1:-1]
 # Merge exposed faces.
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
    while (not uv or a-i<5) and a<mask.shape[0] and mask[a,j]==sign:a+=1
    while (not uv or b-j<5) and b<mask.shape[1] and np.all(mask[i:a,b]==sign):b+=1
    mask[i:a,j:b]=0;face=[]
    for x,y in [(i,j),(a,j),(a,b),(i,b)]:
     q=np.zeros(3,dtype=int);q[axis]=k;q[u]=x;q[w]=y;face.append(index(q))
    fs.append(face[::-1] if sign>0 else face)
 actual=np.array(vs)
 actual=lo+(actual-actual.min(0))*(hi-lo)/np.ptp(actual,axis=0)
 mapping=[]
 if uv:
  for face in fs:
   center=Vector(actual[face].mean(0));p,_,idx,_=tree.find_nearest(center)
   tri=faces[idx];s=[Vector(verts[k]) for k in tri];t=[Vector((*uv[k],0)) for k in tri]
   val=geometry.barycentric_transform(p,*s,*t)
   for idx2 in face:
    diff=geometry.barycentric_transform(p+Vector(actual[idx2])-center,*s,*t)-val
    if not math.isfinite(diff.length) or diff.length>.04:diff=Vector((0,0,0))
    point=val+diff*.93
    mapping.append((point.x,1-point.y))
 return actual.tolist(),fs,mapping

def build(id,mode):
 global s
 bpy.ops.wm.read_factory_settings(use_empty=True);s=bpy.context.scene
 objects=[];materials={}
 for n in json.loads((temp/(id+'.json')).read_text()):
  d=n['m'];props=d['pbrMetallicRoughness']
  if d['name'] not in materials:
   m=mat(d['name'],props.get('baseColorFactor',[1]*4)[:3],props.get('metallicFactor',1),props.get('roughnessFactor',1))
   materials[d['name']]=m
   if n['uv']:
    t=m.node_tree;im=t.nodes.new('ShaderNodeTexImage');im.image=bpy.data.images.load(str(temp/(id+'.png')));im.image.pack();im.location=(-600,200)
    t.links.new(im.outputs[0],t.nodes.get('Principled BSDF').inputs['Base Color'])
  v=[xyz(p) for p in n['v']];f=list(zip(*[iter(n['f'])]*3));uv=n['uv']
  if mode=='Original':mapping=[(uv[k][0],1-uv[k][1]) for k in n['f']] if uv else []
  else:v,f,mapping=voxel(n['name'],v,f,uv,n['scale'][0])
  mesh=bpy.data.meshes.new(n['name']);mesh.from_pydata(v,[],f);mesh.update()
  if mapping:
   layer=mesh.uv_layers.new();layer.data.foreach_set('uv',np.array(mapping,dtype=np.float32).ravel())
  o=obj(n['name'],mesh);objects.append(o);mesh.materials.append(materials[d['name']])
  o.location=xyz(n['translation']);o.scale=n['scale']
  x,y,z,w=n.get('rotation',[0,0,0,1]);o.rotation_mode='QUATERNION';o.rotation_quaternion=Quaternion((w,x,-z,y))
 if mode=='Final':bpy.ops.export_scene.gltf(filepath=str(temp/(id+'-mesh.glb')),export_format='GLB',export_animations=False,export_materials='PLACEHOLDER',export_texcoords=True)
 bpy.context.view_layer.update()
 coords=[o.matrix_world@Vector(p) for o in objects for p in o.bound_box]
 lo=np.min(coords,0);hi=np.max(coords,0);target=Vector((lo+hi)/2)
 def aim(o,p):
  o.location=p;o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
 cam=obj('Camera',bpy.data.cameras.new('Camera'));cam.data.type='ORTHO'
 vec={'shotgun':(1,-.22,.34),'table_gothic':(.52,-.86,.55),'saw':(1,-.16,.28),'handcuffs':(.16,-1,.39),'aegis':(.32,-1,.26),'hammer':(.43,-1,.37),'iou':(.13,-.36,1),'gloves':(.28,-.35,1)}[id]
 aim(cam,target+Vector(vec));s.camera=cam
 if id in ('saw','hammer','aegis'):cam.rotation_euler.rotate_axis('Z',-.52 if id=='saw' else .42)
 inv=cam.rotation_euler.to_matrix().inverted()
 xy=np.array([inv@(p-target) for p in coords]);span=np.ptp(xy,axis=0)
 aspect=1.65 if id in ('iou','handcuffs') else 1
 width=max(span[0],span[1]*aspect)*1.12
 cam.data.ortho_scale=width
 mid=(xy.max(0)+xy.min(0))/2;cam.location+=cam.rotation_euler.to_matrix()@Vector((mid[0],mid[1],0))
 s.world=bpy.data.worlds.new('Studio');s.world.color=(.22,.19,.17)
 bpy.ops.mesh.primitive_plane_add(size=4,location=target-cam.rotation_euler.to_matrix()@Vector((0,0,span[2]/2+.012)))
 plane=bpy.context.object;plane.rotation_euler=cam.rotation_euler;plane.data.materials.append(mat('Slate',(.027,.028,.035),0,.82))
 for name,pos,color,power,size in [('Warm',(-.45,.35,.52),(1,.7,.46),6,.31),('Cold',(.4,.3,.25),(.45,.76,1),5,.3),('Fill',(.08,-.1,.56),(1,.94,.87),3,.42)]:
  l=bpy.data.lights.new(name,'AREA');l.energy=power*max(1,width*3)**2;l.color=color;l.shape='DISK';l.size=size
  aim(obj(name,l),target+cam.rotation_euler.to_matrix()@Vector(pos)*max(1,width*3))
 s.render.engine='CYCLES';s.cycles.samples=5 if mode!='Final' else 10;s.cycles.use_denoising=True
 s.render.resolution_x=720 if mode!='Final' else 1024;s.render.resolution_y=int(s.render.resolution_x/aspect);s.render.resolution_percentage=100
 for screen in bpy.data.screens:
  for area in screen.areas:
   if area.type=='VIEW_3D':
    view=area.spaces.active;view.region_3d.view_perspective='CAMERA';view.shading.color_type='MATERIAL';view.clip_start=.001
 s.render.filepath=str(out/(id+'-'+mode+'.png'))
 if mode=='Final':
  bpy.ops.object.select_all(action='DESELECT')
  for q in s.objects:q.hide_select=q not in objects
  bpy.ops.wm.save_as_mainfile(filepath=str(out/(id+'.blend')),compress=True)
 bpy.ops.render.render(write_still=True)
for id in sys.argv[sys.argv.index('--')+1:-2]:
 for mode in sys.argv[-2].split(','):build(id,mode)
