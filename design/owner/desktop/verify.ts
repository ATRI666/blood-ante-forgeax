import * as kit from '../../../assets/blood-ante/table-voxel.ts';
import {rim} from '../../../assets/blood-ante/trump-voxel.ts';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.argv[2]+'/work/trumps/';
const data=JSON.parse(fs.readFileSync(root+'cards.json','utf8'));
const models:any={};
function check(id:string,m:any){
 const {vertices,indices,attributes}=m.unwrap();
 assert(vertices.every(Number.isFinite)&&indices.every((i:number)=>i*12<vertices.length));
 assert(indices.length>0);
 models[id]={position:[...attributes.position],uv:[...attributes.uv],indices:[...indices]};
}
for(const [id,card] of Object.entries<any>(data)){
 check(id,kit.reliefPlane(.30,.42,256,358,[...rim(256,358,9,2),...card.runs]));
}
assert.equal(Object.keys(models).length,14);
fs.writeFileSync(root+'geometry.json',JSON.stringify(models));
check('box',kit.createBoxGeometry(.54,.006,.54));
check('ring',kit.createTorusGeometry(.036,.009));
check('cap',kit.createCapsuleGeometry(.022,.07));
check('round',kit.createCylinderGeometry(.014,.014,.008));
check('sphere',kit.createSphereGeometry(1));
check('plate',kit.createPlaneGeometry(.525,.325));
check('label',kit.reliefPlane(.30*200/256,.42*126/358,200,126,rim(200,126,0,1.5)));
console.log(Object.keys(models).length,'valid meshes');
