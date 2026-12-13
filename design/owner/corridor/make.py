import bpy,sys,struct,json,random,math
from mathutils import Vector
from pathlib import Path
from math import sin,cos,pi,sqrt
random.seed(1913)
R=random.randrange
out=Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
src=Path(__file__).with_name('source.glb').read_bytes()
u=lambda n:struct.pack('<I',n)
n=struct.unpack_from('<I',src,12)[0]
g=json.loads(src[20:20+n])
nodes=g['nodes']
g['scenes']=[dict(nodes=[14,28,125,128,129,130,154,157,160])]
g['scene']=0
for i in (14,28):nodes[i].pop('children',None)
nodes[130]['children']=[131]
# Separate printed surfaces from their backings without moving the animation anchors.
for i in (125,131,154,157,160):
 nodes[nodes[i]['children'][1]]['translation'][2]+=.002
roots=g['scenes'][0]['nodes']
keep=roots.copy()
for i in keep:keep.extend(nodes[i].get('children',[]))
g['nodes']=[nodes[i] for i in keep]
for node in g['nodes']:
 if 'children' in node:node['children']=[keep.index(i) for i in node['children']]
g['scenes'][0]['nodes']=list(range(len(roots)))
js=json.dumps(g).encode()
js+=b' '*(-len(js)%4)
import tempfile
temp=tempfile.TemporaryDirectory()
tmp=Path(temp.name)/'anchors.glb'
tmp.write_bytes(src[:8]+u(len(src)+len(js)-n)+u(len(js))+b'JSON'+js+src[20+n:])
bpy.ops.import_scene.gltf(filepath=str(tmp))
temp.cleanup()
O=bpy.data.objects
bpy.data.orphans_purge(do_recursive=True)
for o in list(O):
 if o.name.startswith(('ResumePlate','RushRuntime','SilhouetteRuntime')):
  for q in [o,*o.children_recursive]:q.hide_render=True;q.hide_set(True)
def group(name):
 global col
 col=bpy.data.collections.new(name);S.collection.children.link(col)
def obj(name,data):
 o=bpy.data.objects.new(name,data);col.objects.link(o);return o
def material(name,metal,rough,glow=None):
 m=bpy.data.materials.new(name);m.use_nodes=True
 t=m.node_tree;p=t.nodes.get('Principled BSDF')
 p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 c=t.nodes.new('ShaderNodeVertexColor');c.layer_name='Pigment';c.location=(-540,350)
 t.links.new(c.outputs[0],p.inputs['Base Color'])
 if glow:
  p.inputs['Emission Color'].default_value=glow;p.inputs['Emission Strength'].default_value=6
 return m
wood=material('01 | Walnut and lime',0,.61)
iron=material('02 | Tarnished alloy',.62,.33)
glass=material('03 | Lacquer',.23,.19)
hot=material('04 | Filament',0,.4,(1,.46,.1,1))
ice=material('05 | Emergency',0,.4,(.23,.86,1,1))
V=[];F=[];C=[]
def rgb(h):
 return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))+(1,)
def b(x,y,z,w,d,h,c):
 i=len(V)
 for k in (-1,1):
  for a,l in ((-1,-1),(1,-1),(1,1),(-1,1)):
   V.append((x+a*w/2,y+l*d/2,z+k*h/2))
 F.extend(tuple(i+j for j in f) for f in [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
 C.extend([rgb(random.choice(c.split()))]*8)
def flush(name,m=wood,parent=None):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(V,[],F);mesh.update()
 att=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
 att.data.foreach_set('color_srgb',[a for c in C for a in c])
 o=obj(name,mesh);mesh.materials.append(m)
 if parent:
  o.parent=O[parent];o.location=-o.parent.location
 V.clear();F.clear();C.clear()
 return o
def disk(x,y,z,r,h,c,step=.02):
 for j in range(-r,r):
  w=round(sqrt(r*r-(j+.5)**2))
  b(x,y+(j+.5)*step,z,2*w*step,step,h,c)
def rod(x,y,z,X,Y,Z,t,c):
 n=max(1,round(max(abs(X-x),abs(Y-y),abs(Z-z))/t))
 for i in range(n+1):
  v=[round((a+(l-a)*i/n)/t)*t for a,l in zip((x,y,z),(X,Y,Z))]
  b(*v,t,t,t,c)
dark='22191c';oak='492923 513128 60352a 452421';gold='be8544';rust='80402a 683529 975137';steel='35343a 414041 524644';light='d4ad6b'
group('01   /   Parquet')
for i in range(16):
 x=(i-7.5)*.17;y=-2
 while y<14:
  d=min(14-y,R(10,31)*.1)
  if d<.01:break
  b(x,y+d/2,-.045,.166,d-.004,.09,'88523b 71402d 6b3e30 81513b 63392c')
  for j in range(int(d*6)):
   l=R(2,12)*.02
   b(x+R(-7,8)*.01,y+random.uniform(l/2,d-l/2),.001,.01,l,.002,'562e24 653728 955f42')
  for a in [-1,1]:b(x+a*.05,y+.04,.002,.012,.012,.004,dark)
  y+=d
b(0,6,-.1,2.8,16,.03,dark)
flush('Floor • staggered walnut')
group('02   /   Lime • boiserie')
for s in [-1,1]:
 b(s*1.36,6,1.5,.08,16,3,'ba945f')
 for j in range(40):
  y=-1.8+j*.4
  b(1.302*s,y,.5,.036,.395,.94,oak)
  b(1.278*s,y,.54,.02,.31,.61,dark)
  b(1.266*s,y,.54,.012,.274,.574,oak)
  b(1.25*s,y+.2,.52,.04,.044,.8,'70402a')
  for z in [.214,.864]:b(s*1.254,y,z,.024,.348,.018,'885233')
 for z,x,w,h,c in [(.076,1.26,.12,.152,dark),(.168,1.24,.08,.032,'784226'),(.94,1.26,.12,.09,dark),(.99,1.25,.14,.024,'8b5131'),(.938,1.195,.012,.012,gold),(2.87,1.29,.06,.1,oak),(2.95,1.245,.15,.1,dark)]:
  b(s*x,6,z,w,16,h,c)
 flush('Dado • '+str(s))
 for j in range(77):
  y=R(-90,680)*.02;z=R(57,132)*.02;r=R(2,11)
  c=random.choice(['9b784e','a88658','c9a36e','7d6147'])
  for k in range(-r,r):
   w=max(1,int(sqrt(r*r-k*k)*random.uniform(.6,1.3)))
   b(s*(1.318-j*.00004),y+R(-1,2)*.02,z+.02*k,.004,w*.04,.02,c)
  if j%3==0:
   h=R(3,24)*.02;b(s*1.312,y,z-h/2,.008,.02,h,'93704c')
 for y,z in [(2.32,1.17),(5.5,2.36),(8.32,1.27),(12.64,1.56)]:
  if s==1:y+=.94;z+=.16
  for k,w in enumerate(random.choice([[1,2,4,2,2,1],[2,3,2,1],[1,2,3,3,1]])):
   for a in range(w):b(s*1.304,y+(a-w/2)*.17+(k%2)*.065,z+.08*k,.028,.164,.074,rust)
 flush('Spalled plaster • '+str(s))
group('03   /   Mechanical')
b(0,6,3.06,2.74,16,.12,'4c3830')
for y in [-.6,4.4,9.4,13.68]:
 b(0,y,2.91,2.64,.18,.18,oak)
 for s in (-1,1):
  for i in range(5):b(s*(1.23-.05*i),y,2.56+.056*i,.13,.16,.056,dark)
flush('Beams and corbels')
for x,z,r in [(-.92,2.67,5),(1.21,2.24,2),(1.21,2.42,2)]:
 for k in range(-r,r):
  h=round(sqrt(r*r-(k+.5)**2))
  b(x+(k+.5)*.02,6,z,.02,16,.04*h,rust)
 for y in [-.4,1.5,5.5,9.5,12.4]:
  w=.04*r+.04;b(x,y,z,w,.08,w,steel)
  b(x,y,2.85,.04,.04,.3,'323339') if x<0 else b(1.24,y,2.33,.08,.06,.36,steel)
  for s in [-1,1]:b(x+s*(w/2-.02),y-.05,z-.025,.022,.02,.022,gold)
flush('Steam • collars',iron)
group('04   /   Threshold')
b(0,14.05,1.5,.64,.14,3,'74513b')
b(0,14.09,2.64,2.8,.14,.78,'845e40')
for i in range(-3,4):b(i*.08,13.98,1.44,.014,.02,2.88,'5a392a')
for s in (-1,1):
 x=s*.85
 for a in [-1,1]:
  u=x+.494*a
  b(u,13.94,1.1,.084,.18,2.2,dark)
  b(u,13.836,1.09,.05,.032,2.18,'774327')
  b(u,13.816,1.09,.01,.01,2.18,gold)
  for z in [.1,2.14]:b(u,13.82,z,.096,.09,.18,oak)
 for i,w in enumerate([1.08,1.14,1.18,1.22]):
  b(x,13.91,2.22+.04*i,w,.22+i*.02,.04,[dark,oak,gold,dark][i])
 flush('Architrave '+str(s))
 parent='DoorPivot'+('L' if s<0 else 'R')
 b(x,13.96,1.08,.936,.064,2.16,dark)
 for i in range(9):
  u=x+(i-4)*.104;b(u,13.919,1.08,.102,.018,2.15,oak)
  for j in range(12):b(u+R(-4,5)*.01,13.909,R(10,205)*.01,.01,.002,.12,'492622')
 for z,h in [(.52,.68),(1.46,.72)]:
  for a in [-1,1]:
   u=x+.195*a
   for i,c in enumerate([dark,'8d5230','422521','62382a']):
    b(u,13.90-i*.01,z,.344-i*.032,.01,h-i*.032,c)
   for k in (-1,1):
    for l in (-1,1):
     for q in range(3):b(u+k*(.124-q*.01),13.856,z+l*(h/2-.046+q*.01),.012,.012,.012,gold)
 flush('Carved leaf '+str(s),wood,parent)
 u=.506*s
 for i,w in enumerate([.06,.1,.13,.1,.06]):b(u,13.866,1+(i-2)*.05,w,.024,.05,'80542a')
 b(u,13.82,1.02,.05,.08,.05,gold)
 for i,w in enumerate([.06,.1,.12,.1,.06]):b(u,13.77,1.02+(i-2)*.024,w,.068,.024,light)
 b(u,13.85,.939,.018,.014,.032,dark)
 for z in [.24,1.08,1.92]:
  b(s*1.29,13.86,z,.06,.08,.16,gold)
 flush('Escutcheon '+str(s),iron,parent)
seal='RightDoorSealRuntime'
for s in (-1,1):
 for i in range(79):
  x=.85+s*round((i-39)*.46)*.02;z=.22+i*.02
  b(x,13.794+s*.023,z,.156,.044,.02,'9b603a a36940 b8794b')
  b(x-.05,13.77+s*.023,z,.014,.006,.02,'6c3925')
  if i in (3,74):b(x,13.76+s*.023,z,.036,.02,.036,steel)
flush('Barricade',wood,seal)
for i in range(17):
 x=.85+(i-8)*.05;z=.89+round((i-8)**2*.16)*.01
 if i%2:b(x,13.708,z,.074,.06,.018,'897965')
 else:
  for s in (-1,1):
   b(x,13.71,z+s*.026,.074,.018,.014,'ac9576')
   b(x+s*.036,13.71,z,.014,.018,.044,'776854')
for s in [-1,1]:b(.85+.04*s,13.69,.865,.02,.026,.12,light)
b(.85,13.69,.93,.1,.026,.018,light)
b(.85,13.68,.79,.16,.068,.14,gold)
b(.85,13.64,.795,.03,.014,.048,dark)
flush('Seventeen links',iron,seal)
group('05   /   Practicals')
def lamp(name,p,color,power,r):
 l=bpy.data.lights.new(name,'POINT');l.energy=power;l.color=color;l.shadow_soft_size=r
 obj(name,l).location=p
for x,y,z in [(-1.04,3.2,2.02),(0,12,2.48)]:
 if x:b(-1.18,y,z+.28,.3,.06,.06,steel);b(-1.295,y,z+.28,.05,.18,.22,steel)
 b(x,y,(z+.14+ (z+.28 if x else 3))/2,.04,.04,.14 if x else 3-z-.14,steel)
 for i in range(9):disk(x,y,z+.05+i*.02,11-i,.02,'29282a' if i else gold)
 flush('Stepped enamel shade',iron)
 for i,r in enumerate([2,3,3,3,2]):disk(x,y,z-.04+i*.02,r,.02,'ffce83')
 flush('Opal',hot)
 lamp('Tungsten',(x+.06,y,z-.13),(1,.46,.16),78 if x else 98,.24)
b(1.255,6.8,2.04,.12,.3,.36,steel)
for i in range(5):b(1.096,6.8,1.9+i*.07,.028,.24,.014,steel)
for s in [-1,1]:b(1.14,6.8+s*.12,2.04,.12,.024,.34,steel)
flush('Bulkhead',iron)
b(1.152,6.8,2.04,.08,.22,.3,'9efaff');flush('Cold glass',ice)
lamp('Emergency',(.96,6.8,2.04),(.11,.67,1),90,.32)
lamp('Bounce',(.6,1.5,1.48),(.29,.43,.63),6,.85)
lamp('Spill',(-.7,9,1.4),(.85,.31,.12),9,.8)
lamp('Lintel',(0,13.23,2.32),(1,.6,.28),34,.45)
group('06   /   Lost property')
# Enamel hazard motif and a torn notice.
for k,w in enumerate([9,7,5,3,1]):
 b(-1.073,4,1.35+k*.02,.006,w*.02,.02,'ddaa42')
b(-1.066,4,1.39,.008,.016,.05,dark)
b(-1.066,4,1.35,.008,.016,.012,dark)
b(-1.288,4.48,1.44,.02,.25,.34,'d7b279')
for i in range(7):b(-1.276,4.48,1.36+i*.02,.008,.12+i%3*.03,.008,'644333')
b(-1.276,4.48,1.55,.008,.18,.04,'862e22')
flush('Notice')
b(-1.21,4,1.49,.2,.52,.66,rust)
b(-1.098,4,1.49,.032,.48,.6,'80372a')
for i in range(5):b(-1.07,4,1.63+i*.028,.026,.31,.014,dark)
b(-1.068,3.84,1.41,.032,.04,.14,gold)
b(-1.18,4,.58,.048,.048,1.16,steel)
b(-1.28,11,1.68,.08,.72,.52,dark)
for i in range(8):b(-1.22,11,1.48+i*.056,.058,.66,.022,steel)
flush('Fuse box • vent',iron)
for i in range(15):disk(1.04,6.58,.92+.02*i,round(6*sqrt(1-((i-7)/8)**2)),.02,'bb1320')
disk(1.04,6.58,.9,1,.04,'861322')
flush('Vermilion balloon',glass)
rod(1.04,6.58,.9,.82,6.21,.02,.01,dark)
rod(.82,6.21,.02,.51,6.1,.02,.01,dark)
flush('String')
for s in [-1,1]:
 for z in [.055,.465]:b(-.94+s*.2,4.23,z,.054,.48,.054,oak)
 b(-.94+s*.2,4.77,.06,.054,.64,.054,oak)
b(-.94,4.47,.26,.46,.06,.46,oak)
for i in range(4):b(-.94,4.66+.12*i,.06,.38,.04,.04,'81472d')
flush('Overturned chair')
for i in range(13):
 x=R(-10,11)*.1;y=R(32,130)*.1
 b(0,0,.007,.16,.24,.014,random.choice([oak,'ad8954','884036']))
 b(0,0,.016,.14,.22,.004,'cfa56a')
 for k in range(4):b(0,k*.018,.019,.08,.006,.002,'876144')
 q=flush('Letter');q.location=(x,y,0);q.rotation_euler.z=random.uniform(-1,1)
b(-.89,8.9,.1,.56,.34,.2,oak)
for i in range(8):b(-1.07+i%4*.12,8.85+i//4*.12,.24,.11,.11,.11,'aa3531 e2a234 387384')
b(1.208,10.6,.56,.07,.64,1.1,oak)
flush('Chair • letters • toy chest')
b(1.16,10.6,.56,.032,.54,.99,'698084')
flush('Clouded mirror',glass)
group('07   /   Camera')
def camera(name,p,t,f):
 c=bpy.data.cameras.new(name);c.lens=f
 o=obj(name,c);o.location=p;o.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler();return o
a=camera('Entry',(0,0,1.6),(0,12,1.36),24)
d=camera('Decision',(0,10.92,1.52),(0,14,1.32),24)
S.camera=a
S.render.engine='CYCLES';S.cycles.samples=14;S.cycles.max_bounces=3;S.cycles.use_denoising=True
S.render.resolution_x=1280;S.render.resolution_y=720;S.render.resolution_percentage=100
S.view_settings.exposure=-.36
S.view_settings.look='AgX - Medium High Contrast'
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   v=area.spaces.active;v.region_3d.view_perspective='CAMERA';v.shading.color_type='VERTEX'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Corridor.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(out/'Corridor.glb'),export_format='GLB',export_animations=False,export_cameras=False,export_lights=False,export_vertex_color='ACTIVE',use_visible=False,use_renderable=False)
for cam in (a,d):
 S.camera=cam;S.render.filepath=str(out/(cam.name+'.png'));bpy.ops.render.render(write_still=True)
