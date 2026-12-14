import bpy,sys,math,numpy as np
from pathlib import Path
from mathutils import Vector
root=Path(sys.argv[-1])
out=root/'outputs/Turnaround'
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
def load(name,suffix):
 before=set(bpy.data.objects)
 bpy.ops.import_scene.gltf(filepath=str(root/'work/room'/(name+suffix+'.glb')))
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
for part in parts:
 for suffix in ['','-preview']:
  o=load(part,suffix);l,h=bounds(o);print(o.name,l.round(4),h.round(4))
  if suffix:print([m.name for m in o.data.materials])
  o.hide_render=not suffix;o.hide_set(not suffix)
from mathutils import Matrix
def fit(o,lo,hi):
 l,h=bounds(o)
 for v in o.data.vertices:v.co=lo+(np.array(v.co)-l)*(hi-lo)/(h-l)
for k in parts:
 o=bpy.data.objects[k+'-preview'];l,h=bounds(bpy.data.objects[k])
 if k=='bosshead':
  lo,hi=bounds(o);lo[2]=l[2];hi[2]=h[2];fit(o,lo,hi)
 if k=='torso':
  lo,hi=bounds(o);lo[2]=l[2];hi[2]=h[2];lo[0]=l[0];hi[0]=h[0];fit(o,lo,hi)
for k in parts:
 o=bpy.data.objects[k+'-preview']
 for f in o.data.polygons:f.use_smooth=False
 for i,ang in enumerate([0,math.pi/2,math.pi]):
  item=o if not i else o.copy()
  if i:s.collection.objects.link(item)
  item.location.x=(i-1)*1.91
  item.rotation_euler.z=ang
# Costume relief, in original bind-space coordinates (Blender Z up).
def material(name,col,emit=False):
 m=bpy.data.materials.new(name);m.use_nodes=True
 ns=m.node_tree.nodes
 if emit:
  sh=ns.new('ShaderNodeEmission');sh.inputs[0].default_value=(*col,1)
  m.node_tree.links.new(sh.outputs[0],ns.get('Material Output').inputs[0])
 else:
  sh=ns.get('Principled BSDF');sh.inputs['Base Color'].default_value=(*col,1);sh.inputs['Roughness'].default_value=.75
 return m
ink=material('Coal',(.014,.009,.009));leather=material('Cordovan',(.048,.019,.012));edge=material('Saddle',(.124,.051,.022));gold=material('Old brass',(.46,.22,.05));wool=material('Mantle',(.060,.031,.024))
def box(x,y,z,w,d,h,m):
 bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z));o=bpy.context.object;o.dimensions=(w,d,h);o.data.materials.append(m)
 return o
def details():
 import random
 rng=random.Random(23)
 worn=material('Weathered umber',(.087,.042,.024))
 shade=material('Patina',(.053,.026,.016))
 for side in [-1,1]:
  for j in range(17):
   x=side*(.07+.017*rng.randrange(1,19));z=.24+.02*rng.randrange(1,42)
   for i in range(rng.randrange(2,6)):
    box(x,-.276,z,.019,.004,.019,rng.choice([worn,shade]))
    z+=.02;x+=rng.choice([-.02,0,.02])
  for j in range(12):
   x=side*(.2+.02*rng.randrange(1,9));z=1.43+.02*rng.randrange(1,14)
   box(x,-.301,z,.019,.004,.039,rng.choice([worn,shade]))
  for i in range(6):
   box(side*(.599+i*.017),-.105,1.776-.02*i,.025,.387,.024,leather)
  for i in range(4):
   box(side*(.07+i*.038),-.181,2.39,.037,.018,.023,leather)
 box(0,.28,.185,.96,.068,.061,leather)
 box(0,-.276,.185,.96,.054,.061,leather)

 box(0,.306,.722,.026,.025,1.13,leather)
 box(0,.31,1.56,.032,.027,.385,leather)
 box(0,.344,1.317,.23,.043,.084,leather)
 for sign in [-1,1]:
  box(sign*.069,.37,1.317,.026,.012,.026,gold)
  for j in range(14):
   x=(j+.5)*.043;z=1.73+.012*j
   if j>=11:z-=.051*(j-10)
   top=2.102-.023*j
   box(sign*x,.298,(z+top)/2,.044,.105,top-z,wool)
   box(sign*x,.30,z,.044,.109,.025,edge)
   box(sign*x,.308,z+.04,.044,.096,.016,leather)
  for j in range(9):
   x=.253+j*.043;z=2.038-j*.024
   box(sign*x,-.018,z,.044,.59,.057,wool)
   box(sign*x,-.321,z-.045,.043,.026,.021,edge)
  for j in range(12):
   x=.268+.011*j;z=1.177-.084*j
   box(sign*x,.289,z,.027,.023,.084,leather)
   box(sign*x,-.288,z,.022,.021,.084,leather)
  for y in [-.329,.323]:
   box(sign*.317,y,1.316,.047,.03,.151,leather)
   box(sign*.317,y*1.054,1.354,.018,.012,.018,gold)
  for j in range(4):
   box(sign*(.464+j*.037),0,.181,.037,.385,.036,leather)
  box(sign*.234,.196,2.012,.044,.226,.116,leather)
  box(sign*.142,-.338,1.884,.044,.02,.036,gold)
  for j in range(5):
   box(sign*(.053+.022*j),-.146,2.508,.022,.028,.028,ink)
 for j in range(3):
  box(0,-.188,2.083+.029*j,.352-.034*j,.024,.018,ink)
 box(0,0,2.565,.26,.23,.028,ink)
 box(0,.347,1.949,.028,.016,.235,leather)
 box(0,.282,.18,.96,.036,.035,leather)
 box(0,-.284,.18,.96,.036,.035,leather)
before=set(bpy.data.objects);details()
for obj in set(bpy.data.objects)-before:
 for i,ang in enumerate([0,math.pi/2,math.pi]):
  item=obj if not i else obj.copy()
  if i:s.collection.objects.link(item)
  loc=obj.location.copy()
  if i:loc.x+=1.91
  item.location=Matrix.Rotation(ang,3,'Z')@loc+Vector(((i-1)*1.91,0,0))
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
# Drawing furniture is behind the subject, isolated from the light rig.
paper=material('Blueprint',(.115,.143,.17),True)
line=material('Grid',(.163,.194,.219),True)
white=material('Chalk',(.91,.88,.79),True)
accent=material('Amber',(.96,.49,.138),True)
muted=material('Labels',(.49,.574,.61),True)
font=bpy.data.fonts.load('C:/Windows/Fonts/arialbd.ttf')
def label(t,x,z,size,m=white,align='LEFT'):
 bpy.ops.object.text_add(location=(x,1.18,z),rotation=(math.pi/2,0,0))
 o=bpy.context.object;o.data.body=t;o.data.font=font;o.data.size=size;o.data.align_x=align;o.data.align_y='CENTER';o.data.materials.append(m)
def rule(x,z,w,h,m=line):
 o=box(x,1.22,z,w,.001,h,m)
 o.visible_shadow=False
bg=box(0,1.28,1.3,9,.01,6,paper);bg.visible_shadow=False
for h in [0,.75,1.35,1.72,2.06,2.6]:
 rule(0,h,5.92,.003 if h in [0,2.6] else .002)
 for x in [-2.96,2.96]:rule(x,h,.052,.006,accent)
for x in [-1.91,0,1.91]:
 for i in range(27):rule(x,i*.10,.002,.046)
for x in [-.955,.955]:rule(x,1.3,.002,2.84)
label('BLOOD  ANTE',-2.94,2.926,.128)
label('01    /    THE KEEPER',-1.82,2.925,.074,accent)
label('VOXEL STUDY     /     ORTHOGRAPHIC     +     BIND POSE',2.94,2.925,.060,muted,'RIGHT')
rule(0,2.797,5.89,.004,accent)
label('2.600',-2.93,2.67,.065,accent)
label('0.000',-2.93,-.068,.06,accent)
for x,t in zip([-1.91,0,1.91],['01    FRONT','02    SIDE','03    BACK']):label(t,x,-.17,.083,white,'CENTER')
rule(0,-.285,5.89,.003)
label('HEIGHT   2.600     /     SCENE   2.150',-2.94,-.375,.057,muted)
label('BIND LANDMARKS    /    HIP  0.750     SHOULDER  1.720     HEAD  2.060',2.94,-.375,.054,muted,'RIGHT')
s.render.resolution_x=3100;s.render.resolution_y=1780;c.data.ortho_scale=6.2
s.cycles.samples=7
s.render.filepath=str(out/'Blood-Ante-Turnaround.png')
for k in parts:
 o=bpy.data.objects[k+'-preview']
 low,high=bounds(o)
 print('CHECK',k,low,high)
 assert low[2]>-.0001 and high[2]<2.6001
assert abs(bounds(bpy.data.objects['bosshead-preview'])[1][2]-2.6)<.0001
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Keeper-study.blend'),compress=True)
bpy.ops.render.render(write_still=True)
