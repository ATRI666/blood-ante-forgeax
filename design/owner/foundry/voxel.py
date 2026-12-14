import random,math
def design(key,index):
 rng=random.Random(1919);R=rng.randrange
 blocks=[]
 def b(x,y,z,w,h,d,c,j=3):
  blocks.append(((x,y,z),(w,h,d),rng.choice(c.split()),j))
 def disc(y,z,w,d,h,c,j=3,grid=.024):
  # Stair-step ellipse in the horizontal plane.
  count=max(2,round(d/grid))
  for k in range(count):
   t=2*(k+.5)/count-1
   width=max(grid,round(w*math.sqrt(1-t*t)/grid)*grid)
   b(0,y,z+t*d/2,width,h,d/count,c,j)
 coal='16141a';black='0b0b0f';iron='34313a';brass='c18a45';gold='f2bf70';leather='392224'
 cloth='49312a 472f2b 48302a';trim='724637';wood='70422f 64392a 76432e 623524 553126'
 steel='403536 51423a 493d36 443733'
 rust='79442e 965032 633622 613029'
 dark='231f23 292329 30272a'
 edge='865333 a56b38'
 # 40 mm wall grid. Raised 80-160 mm patches read at playing distance.
 if key=='RM_Sheet':
  def panel(x,y,z,w,h,side,normal,detail):
   def tile(u,v,t,dx,dy,dz,c):
    if side:b(x+normal*t,y+v,z+u,dz,dy,dx,c)
    else:b(x+u,y+v,z+normal*t,dx,dy,dz,c)
   tile(0,0,0,w-.012,h-.012,.04,steel)
   tile(0,h/2-.024,.023,w-.02,.024,.018,'645149')
   tile(-w/2+.032,0,.024,.04,h-.02,.02,dark)
   for i in [-1,1]:
    for j in [-1,1]:
     tile(i*(w/2-.1),j*(h/2-.1),.038,.065,.065,.036,'907052')
   for k in range(detail*2):
    # Coarse oxide islands surrounded by smaller chipped pixels.
    if k>=detail:
     u=rng.choice([-1,1])*(w/2-.08-R(0,5)*.04)
     v=R(2,int(h/.04)-4)*.04-h/2
     for l in range(R(3,9)):
      tile(u,v,.026+l*.001,.039,.039,.016,rust if k%3 else dark)
      u=max(.06-w/2,min(w/2-.06,u+rng.choice([-.04,.04,0])))
      v=max(.06-h/2,v-.04)
     continue
    u=R(2,int(w/.08)-2)*.08-w/2;v=R(2,int(h/.08)-2)*.08-h/2
    for l in range(R(2,5)):
     tile(u,v,.026+l*.001,.078,.078,.016,'5a4134 3b302d 674232' if k%3 else '34292a')
     u=max(.12-w/2,min(w/2-.12,u+rng.choice([-.08,.08,0])))
     v=max(.12-h/2,min(h/2-.12,v+rng.choice([.08,-.08])))
  for s in [-1,1]:
   b(0,3,1+s*6.59,13.55,6,.08,dark)
   b(s*6.73,3,1,.1,6,13.3,dark)
   for i in range(8):
    for j in range(3):
     panel(s*6.62,1+2*j,-4.74+i*1.64,1.64,2,True,-s,5)
   for i in range(9):
    for j in range(8):
     b((i-4)*1.5,-.037 if s<0 else 6.03,1+(j-3.5)*1.64,1.482,.074,1.625,dark if s>0 else '473833 383237 39343a')
   for i in range(8):
    z=-4.74+1.64*i
    b(0,5.86,z,13.3,.24,.16,dark)
    b(0,5.72,z,13.3,.06,.24,iron)
  # Preserve the window opening, level-one actor silhouette and shelf spacing.
  for a,e in [(-6.6,-5.4),(-5.4,-4.2),(-4.2,-2.95),(-2.95,-1.7),(-1.7,0),(0,1.5),(1.5,3.2),(3.2,4.9),(4.9,6.6)]:
   for lo,hi in [(0,1.1),(1.1,2.48),(2.48,4.22),(4.22,6)]:
    if lo==2.48 and a in [-4.2,-2.95]:continue
    panel((a+e)/2,(lo+hi)/2,-5.485,e-a,hi-lo,False,1,3 if a in [-1.7,0] else 12)
  for x in [-5.4,-4.2,-1.7,1.5,4.9]:
   b(x,3,-5.39,.14,6,.16,dark)
   b(x-.04,3,-5.295,.04,6,.04,'724b36')
   for y in [.25,1.1,2.48,3.35,4.22,5.55]:
    b(x,y,-5.29,.22,.22,.09,iron)
    b(x,y,-5.22,.08,.08,.06,edge)
  for y in [2.5,4.2]:
   b(-2.95,y,-5.33,2.56,.16,.24,dark)
   b(-2.95,y+.06,-5.19,2.56,.04,.04,edge)
   for i in range(9):b(-4.07+.28*i,y,-5.18,.06,.06,.06,edge)
  for x in [-4.17,-1.73]:
   b(x,3.35,-5.3,.16,1.68,.2,iron)
   for j in range(6):b(x,2.65+.28*j,-5.18,.06,.06,.06,edge)
  for i in range(7):
   x=-4+i*.35
   b(x,3.35,-5.32,.072,1.56,.11,'231e20')
   for y in [2.65,3.35,4.05]:b(x,y,-5.25,.104,.104,.064,'56473d')
  b(-2.95,3.35,-5.29,2.34,.068,.08,dark)
  # Cast iron risers and square stepped pipe collars.
  for x in [-5.96,-4.36,5.32,5.84]:
   for dx,dz in [(.24,.12),(.16,.2)]:
    b(x,3,-5.14,dx,5.7,dz,'5b3729')
   for y in [.36,1.52,2.8,4.12,5.4]:
    b(x,y,-5.14,.32,.2,.28,iron)
    for v in [-.08,.08]:b(x,y+v,-5.14,.36,.04,.32,edge)
    for u in [-.1,.1]:b(x+u,y,-4.98,.048,.048,.04,brass)
  for y in [4.54,5.06]:
   b(0,y,-5.22,12,.18,.24,'633d2b')
   for x in range(-5,6,2):b(x,y,-5.22,.16,.32,.34,iron)
  # Low plates sit above the old cast floor. Preserve the original ground plane at the anchors.
  for i in range(16):
   for j in range(16):
    x=(i-7.5)*.82;z=1+(j-7.5)*.81
    b(x,.004,z,.808,.012,.798,'4a4039 36343a 403836 38312f')
    b(x,.012,z-.38,.8,.006,.022,'675648')
    for t in [-1,1]:b(x+t*.34,.014,z-.33,.04,.01,.04,'79604d')
    for k in range(4):
     b(x+R(-6,7)*.05,.012,z+R(-6,7)*.05,R(1,4)*.05,.006,.05,'544537 2b2523 46322a')
  # Back wall around the exact door jamb. +Z is behind the viewer.
  for a,e in [(-6.6,-5.1),(-5.1,-3.6),(-3.6,-2.1),(-2.1,-.665),(-.665,.665),(.665,2.1),(2.1,3.6),(3.6,5.1),(5.1,6.6)]:
   for lo,hi in [(0,1.2),(1.2,2.42),(2.42,3.65),(3.65,6)]:
    if a==-.665 and lo<2.42:continue
    panel((a+e)/2,(lo+hi)/2,7.51,e-a,hi-lo,False,-1,8)
  for sign in [-1,1]:
   for x in [2.1,3.6,5.1]:
    b(sign*x,3,7.415,.12,6,.12,dark)
    for j in range(10):b(sign*x,.32+.56*j,7.33,.064,.064,.064,edge)
   for w,d in [(.24,.14),(.16,.22)]:b(sign*3.92,3,7.27,w,6,d,'71462d')
   for y in [.42,1.82,3.22,4.62,5.82]:
    b(sign*3.92,y,7.27,.29,.18,.28,iron)
    for j in [-1,1]:b(sign*3.92,y+j*.09,7.27,.32,.04,.32,edge)
   b(sign*3.4,.16,7.4,5.36,.2,.16,iron)
   b(sign*.62,1.21,7.46,.09,2.42,.14,wood)
   b(sign*.7,1.24,7.42,.08,2.48,.16,trim)
   for j in range(4):
    b(sign*(.73-j*.055),2.26+j*.055,7.32,.11,.12,.08,edge)
   for j in range(6):b(sign*.62,.18+.4*j,7.36,.055,.055,.06,edge)
  b(0,2.36,7.46,1.33,.12,.14,trim)
  b(0,2.46,7.41,1.44,.08,.18,wood)
  b(0,1.15,7.49,1.15,2.3,.08,dark)
  for i in range(8):
   x=-.504+.14*i
   b(x,1.15,7.45,.134,2.296,.032,wood)
   for j in range(12):b(x+R(-2,3)*.02,R(2,43)*.05,7.432,.02,R(1,6)*.05,.006,'46271c 9e6241 573224')
  for y in [.6,1.7]:
   b(.3,y,7.409,.42,.085,.04,iron)
   for x in [.16,.3,.44]:b(x,y,7.38,.04,.04,.028,brass)
  b(-.36,1.04,7.404,.26,.34,.035,dark)
  b(-.36,1.19,7.38,.2,.06,.04,iron)
  for j in range(5):
   for sign in [-1,1]:b(-.36+sign*[.068,.068,.06,.048,.026][j],1.11+j*.02,7.357,.032,.026,.028,'ba965b')
  b(-.36,1.2,7.357,.062,.02,.028,brass)
  b(-.36,1,7.36,.18,.24,.076,brass)
  for j in range(3):b(-.36,.91+j*.08,7.316,.186,.024,.016,'946024')
  b(-.36,1.02,7.303,.04,.04,.02,coal)
  b(-.36,.99,7.303,.02,.04,.02,coal)
 elif key=='RM_Shelf':
  for x in [1.75,4.85]:
   for z in [-5.41,-4.69]:b(x,1.75,z,.1,3.5,.1,iron)
  for i,y in enumerate([.55,1.45,2.35,3.2]):
   b(3.3,y,-5.05,3.2,.06,.82,wood)
   b(3.3,y-.045,-4.64,3.2,.06,.04,trim)
   for x in [1.75,4.85]:
    b(x,y,-4.64,.18,.18,.08,dark)
    b(x,y,-4.58,.064,.064,.04,edge)
    for j in range(3):b(x,y-.14-j*.04,-4.8,.12,.04,.32-j*.08,iron)
   for x in [[2.25,3.6],[3.12,4.32],[2.32,3.78],[2.48,3.92]][i]:
    w=rng.choice([.52,.68,.8]);h=rng.choice([.28,.36,.4])
    b(x,y+.03+h/2,-5.06,w,h,.52,'4e3025 482c23')
    for j in range(2):
     b(x,y+.06+j*(h-.06),-5.06,w+.04,.06,.56,trim)
     b(x+(j-.5)*(w-.12),y+.03+h/2,-4.76,.064,h,.056,iron)
    b(x,y+.03+h*.65,-4.75,.108,.08,.04,edge)
  # Stepped lamp lip, facing down. Fixed original shade centre and diameter.
  for j in range(7):
   rad=.75-j*.055
   for i in range(-19,19):
    x=(i+.5)*.04
    for k in range(-19,19):
     z=(k+.5)*.04
     if rad-.077<math.hypot(x,z)<=rad:
      b(x,3.52+j*.065,z,.04,.065,.04,edge if j in [0,4] else dark)
 return blocks
import sys,json,struct
import bpy,numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector,geometry
from pathlib import Path
base=Path(__file__).parent/'temp'
def run(name):
 raw=(base/(name+'.glb')).read_bytes()
 size=struct.unpack_from('<I',raw,12)[0]
 g=json.loads(raw[20:20+size])
 def get(i):
  a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
  dt=np.dtype({5120:'i1',5121:'u1',5122:'i2',5123:'u2',5125:'u4',5126:'f4'}[a['componentType']])
  n={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[a['type']]
  return np.ndarray((a['count'],n),dt,raw,28+size+v['byteOffset']+a.get('byteOffset',0),strides=(v.get('byteStride',n*dt.itemsize),dt.itemsize)).copy()
 skin='skins' in g
 room=name=='room_environment'
 palette=[];info=[];out=bytearray()
 def put(k,data,typ,dtype,norm=False):
  data=np.asarray(data,dtype=dtype)
  d={'offset':len(out),'type':typ,'componentType':{'i2':5122,'u1':5121,'f4':5126,'u4':5125}[dtype],'count':len(data)}
  if norm:d['normalized']=True
  if k=='POSITION':d.update(min=data.min(0).tolist(),max=data.max(0).tolist())
  length=data.shape[1]*data.itemsize
  if length%4:
   data=np.pad(data,((0,0),(0,1)));d['stride']=data.shape[1]*data.itemsize
  d['length']=data.nbytes;info[-1][k]=d;out.extend(data.tobytes())
 for mi,mesh in enumerate(g['meshes']):
  n=next(n for n in g['nodes'] if n.get('mesh')==mi)
  scale=get(g['skins'][0]['inverseBindMatrices'])[0,0] if skin else n['scale'][0]
  for p in mesh['primitives']:
   info.append({})
   attrs={k:get(v) for k,v in p['attributes'].items()}
   key=n['name']
   blocks=design(key,p['material']-({'BossHead':6,'Torso':15}.get(key,0)))
   if blocks:
    pts=[];norm=[];cols=[];bones=[];tex=[]
    center=get(g['skins'][0]['inverseBindMatrices'])[0,12:15] if skin else np.array(n['translation'])
    for origin,extent,col,joint in blocks:
     rgb=tuple(int(col[k:k+2],16) for k in (0,2,4))
     if col not in palette:palette.append(col)
     ix=palette.index(col)
     # Flush surface chips share a substrate. Emit only their visible cap.
     cap=None
     if key=='RM_Sheet':
      if extent[1]<=.01 and origin[1]<.04:cap=(1,1)
      elif extent[2]<=.025 and abs(origin[2])>5:cap=(2,1 if origin[2]<0 else -1)
      elif extent[0]<=.025 and abs(origin[0])>6:cap=(0,1 if origin[0]<0 else -1)
     for axis in range(3):
      for sign in [-1,1]:
       if cap and cap!=(axis,sign):continue
       normal=[0,0,0];normal[axis]=sign
       for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]:
        t=[0,0,0];t[axis]=sign;t[(axis+1)%3]=a*sign;t[(axis+2)%3]=b
        pts.append([origin[k]+extent[k]*t[k]/2 for k in range(3)])
        norm.append(normal);cols.append([round(255*(c/255)**2.2) for c in rgb])
        bones.append([joint,0,0,0]);tex.append([(ix+.5)/64,.5])
    points=(np.array(pts)-center)/scale
    put('POSITION',points,'VEC3','f4')
    put('NORMAL',norm,'VEC3','f4')
    put('indices',(np.arange(len(pts)//4)[:,None]*4+np.array([0,1,2,0,2,3])).reshape(-1,1),'SCALAR','u4')
    if skin:
     put('JOINTS_0',bones,'VEC4','u1');put('WEIGHTS_0',[[255,0,0,0]]*len(pts),'VEC4','u1',True)
     put('TEXCOORD_0',tex,'VEC2','f4')
    else:put('COLOR_0',cols,'VEC3','u1',True)
    continue
   v=attrs['POSITION'].astype(float)/32767
   faces=get(p['indices']).reshape(-1,3)
   lo=v.min(0);hi=v.max(0)
   pitch={'torso':.024,'bosshead':.009,'gothic_statue':.02,'marble_bust_01':.01}.get(name,.019)
   if room:pitch=.043 if n['name'].startswith('RM_') else .012
   if key=='LampShade':pitch=.03
   if n['name']=='RM_Chain':pitch=.022
   if g['materials'][p['material']]['name']=='boss_eye':pitch=.004
   span=hi-lo
   count=np.maximum(1,np.rint(span*scale/pitch).astype(int))
   step=np.where(span>0,span/count,1e-6)
   tree=BVHTree.FromPolygons(v.tolist(),faces.tolist(),all_triangles=True)
   field=np.zeros(tuple(count),dtype=np.uint8)
   if room:
    # Stamp all source surfaces independently to keep disconnected beams and windows.
    vv=(v-lo)/step
    for a,b,c in vv[faces]:
     e=b-a;f=c-a
     div=max(1,int(np.ceil(1.45*max(abs(e).max(),abs(f).max(),abs(e-f).max()))))
     i,j=np.tril_indices(div+1)
     q=np.clip(np.floor(a+(i-j)[:,None]*e/div+j[:,None]*f/div).astype(int),0,count-1)
     field[tuple(q.T)]=1
   else:
    for axis in range(3):
     u=(axis+1)%3;w=(axis+2)%3
     direction=Vector((0,0,0));direction[axis]=1
     arr=field.transpose(u,w,axis)
     for i,j in np.ndindex(*arr.shape[:2]):
      pt=Vector((0,0,0));pt[u]=lo[u]+(i+.50001)*step[u];pt[w]=lo[w]+(j+.50001)*step[w];pt[axis]=-2
      hit=[]
      for r in range(40):
       q=tree.ray_cast(pt,direction)[0]
       if q is None:break
       hit.append((q[axis]-lo[axis])/step[axis]);pt=q+direction*.00001
      for k in range(0,len(hit),2):
       a=max(0,min(count[axis]-1,round(hit[k])));b=round(hit[min(k+1,len(hit)-1)])
       arr[i,j,a:max(a+1,b)]=1
   if not field.any():field[:]=1
   fs=[];normals=[]
   for axis in range(3):
    u=(axis+1)%3;w=(axis+2)%3
    delta=np.diff(field.transpose(axis,u,w).astype('i1'),axis=0,prepend=np.int8(0),append=np.int8(0))
    for k,mask in enumerate(delta):
     for i,j in np.argwhere(mask):
      sign=mask[i,j]
      if not sign:continue
      a=i+1;b=j+1
      while (room or a-i<5) and a<mask.shape[0] and mask[a,j]==sign:a+=1
      while (room or b-j<5) and b<mask.shape[1] and np.all(mask[i:a,b]==sign):b+=1
      mask[i:a,j:b]=0;face=[]
      for x,y in [(i,j),(a,j),(a,b),(i,b)]:
       q=[0,0,0];q[axis]=k;q[u]=x;q[w]=y;face.append(q)
      fs.append(face[::-1] if sign>0 else face);normal=[0,0,0];normal[axis]=-int(sign);normals.append(normal)
   coords=np.array(fs).reshape(-1,3)
   pos=lo+(coords-coords.min(0))*span/np.maximum(1,np.ptp(coords,axis=0))
   if key=='RM_Rust':
    # Quantized 43 mm shell overshoots the original floor. Flatten the upper
    # substrate in world space, leaving the wall bases and anchors unchanged.
    y=pos[:,1]*scale+n['translation'][1]
    pos[(y>0)&(y<.04),1]=-n['translation'][1]/scale
   put('POSITION',np.rint(pos*32767),'VEC3','i2',True)
   put('NORMAL',np.repeat(normals,4,axis=0),'VEC3','f4')
   put('indices',(np.arange(len(fs))[:,None]*4+np.array([0,1,2,0,2,3])).reshape(-1,1),'SCALAR','u4')
   centers=pos.reshape(-1,4,3).mean(1)
   nearest=[tree.find_nearest(Vector(pt)) for pt in centers]
   tri=faces[[t[2] for t in nearest]]
   for k in attrs:
    if k.startswith('COLOR'):
     cols=np.rint(attrs[k][tri].mean(1));put(k,np.repeat(cols,4,axis=0),'VEC'+str(cols.shape[1]),'u1',True)
   if 'TEXCOORD_0' in attrs:
    uv=attrs['TEXCOORD_0']/65535;mapping=[]
    for idx,(pt,_,_,_) in enumerate(nearest):
     aa,bb,cc=tri[idx];s=[Vector(v[k]) for k in (aa,bb,cc)];t=[Vector((*uv[k],0)) for k in (aa,bb,cc)]
     val=geometry.barycentric_transform(pt,*s,*t)
     for xx in pos[idx*4:idx*4+4]:
      diff=geometry.barycentric_transform(pt+Vector(xx-centers[idx]),*s,*t)-val
      mapping.append((val+diff*.9 if diff.length<.05 else val)[:2])
    put('TEXCOORD_0',np.nan_to_num(mapping),'VEC2','f4')
   if skin:
    # Identical lattice vertices share weights even across hard normal seams.
    points,back=np.unique(pos,axis=0,return_inverse=True)
    chosen=[]
    for pt in points:
     f=faces[tree.find_nearest(Vector(pt))[2]]
     chosen.append(f[np.argmin(((v[f]-pt)**2).sum(1))])
    for k in ['JOINTS_0','WEIGHTS_0']:put(k,attrs[k][chosen][back.flatten()],'VEC4','u1',k=='WEIGHTS_0')
   print(name,n['name'],len(fs)*2,flush=True)
 (base/(name+'.pal')).write_text(json.dumps(palette))
 (base/(name+'.json')).write_text(json.dumps(info));(base/(name+'.bin')).write_bytes(out)
for name in sys.argv[sys.argv.index('--')+1:-1]:run(name)
