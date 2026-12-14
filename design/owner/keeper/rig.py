# Import the production GLBs, verify common rest matrices and share one armature for editing.
import bpy, sys, math
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
parts=Path.cwd()/'assets/blood-ante/models/boss_1-skins'
out=Path(sys.argv[-1])
master=None
for part in ['torso','bosshead','arm-l','arm-r','leg-l','leg-r']:
    before=set(s.objects)
    bpy.ops.import_scene.gltf(filepath=str(parts/(part+'.glb')))
    bpy.context.view_layer.update()
    group=set(s.objects)-before
    arm=next(o for o in group if o.type=='ARMATURE')
    mesh=next(o for o in group if o.type=='MESH' and len(o.data.materials)>0)
    print('LINK',part,mesh.parent_type,mesh.parent_bone,mesh.parent,[(m.type,m.name) for m in mesh.modifiers])
    if master is None:
        master=arm
        master.name='Keeper'
        master.data.display_type='STICK'
    else:
        for b in master.data.bones:
            m=arm.data.bones[b.name].matrix_local
            assert max(abs(a-bb) for row,row2 in zip(m,b.matrix_local) for a,bb in zip(row,row2))<.0001
        world=mesh.matrix_world.copy()
        mesh.parent=master
        mesh.matrix_world=world
        if mesh.parent_type!='BONE':next(m for m in mesh.modifiers if m.type=='ARMATURE').object=master
    for o in group:
        if o!=master and o!=mesh:
            bpy.data.objects.remove(o,do_unlink=True)
    mesh.name=part
    bpy.context.view_layer.update()
    ev=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    h=[(ev.matrix_world@v.co).z for v in ev.data.vertices]
    print('MESH',part,min(h),max(h))
    assert min(h)>-.00001 and max(h)<2.6001
    if part=='bosshead':assert abs(max(h)-2.6)<.00001
s.render.engine='CYCLES'
s.cycles.samples=6
s.cycles.use_denoising=True
s.world=bpy.data.worlds.new('Studio')
s.world.color=(.155,.19,.23)
s.view_settings.look='AgX - Medium High Contrast'
def focus(pos):
    o=bpy.context.object
    o.rotation_euler=(Vector((0,0,1.45))-Vector(pos)).to_track_quat('-Z','Y').to_euler()
for pos,color,w,size in [((-2,-4,4.5),(1,.8,.65),340,3),((3,-2,3),(.65,.79,1),160,2),((-1,2,3),(.55,.75,1),470,2)]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    o=bpy.context.object
    o.data.energy=w
    o.data.color=color
    o.data.shape='DISK'
    o.data.size=size
    focus(pos)
pos=(1.58,-5.8,2.1)
bpy.ops.object.camera_add(location=pos)
s.camera=bpy.context.object
focus(pos)
s.camera.data.lens=68
s.camera.data.shift_y=-.04
s.render.resolution_x=900
s.render.resolution_y=1150
bpy.ops.object.select_all(action='DESELECT')
master.select_set(True)
bpy.context.view_layer.objects.active=master
s.render.filepath=str(out/'Keeper-quarter.png')
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Keeper-rig.blend'),compress=True)
bpy.ops.render.render(write_still=True)
