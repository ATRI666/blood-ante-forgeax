import bpy,sys
from mathutils import Vector
from pathlib import Path
s=bpy.context.scene
s.render.engine='BLENDER_WORKBENCH'
s.render.resolution_x=1400;s.render.resolution_y=810;s.render.resolution_percentage=100
v=s.display.shading
v.light='STUDIO';v.color_type='VERTEX';v.show_cavity=True;v.cavity_type='BOTH';v.show_shadows=True
v.curvature_ridge_factor=1.6;v.curvature_valley_factor=1.5
for key,pos,at in [('wide',(2.7,-4.25,2.4),(0,4.2,2.35)),('back',(-2.8,-1.5,1.85),(0,-7.5,1.45)),('lamp',(1.4,-2.1,2.95),(0,0,3.9))]:
 c=s.camera;c.location=pos;c.rotation_euler=(Vector(at)-c.location).to_track_quat('-Z','Y').to_euler()
 s.render.filepath=str(Path(sys.argv[-1])/(key+'.png'))
 bpy.ops.render.render(write_still=True)
