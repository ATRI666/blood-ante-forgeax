# Foundry room

Run from the game root with Blender 5.3 and Node 26. The original three inputs are in source/. Only the room and its two sculptures are written. Runtime light inserts and the animated door slit live in rear-door.ts.

1. node design/owner/foundry/assets.mjs decode
2. blender -b -t 2 --factory-startup --python-exit-code 1 -P design/owner/foundry/voxel.py -- room_environment gothic_statue marble_bust_01 .
3. node design/owner/foundry/assets.mjs apply
4. node design/owner/foundry/verify.mjs
5. node design/owner/foundry/assets.mjs preview
6. blender -b -t 2 --factory-startup --python-exit-code 1 -P design/owner/foundry/scene.py

Foundry.blend is an editable inspection scene assembled from the generated meshes. Change voxel.py to regenerate the runtime GLBs. Wall relief uses 8 cm clusters on a 4 cm grid with smaller hardware. Source geometry is sampled at 43 mm for structural pieces, 22 mm for chains, 12–30 mm for lamp pieces, 20 mm for the large sculpture and 10 mm for the bust. Source bounds and pivot positions take precedence over rounding. Shelf tops stay at 0.58, 1.48, 2.38 and 3.23 m.
