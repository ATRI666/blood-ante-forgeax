import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const sets={original:'../qoder-game-main/src',compat:'../forgeax-three-evaluation/src',native:'assets/blood-ante'};
const out={};
for(const [name,base] of Object.entries(sets)){
const all=out[name]={};
for(const file of fs.readdirSync(base,{recursive:true}).filter(f=>/\.(tsx?|css|json)$/.test(f)&&!f.endsWith('.meta.json'))){
const src=fs.readFileSync(path.join(base,file),'utf8'), row=all[file.replaceAll('\\','/')]={lines:src.split('\n').length,functions:[],events:[],cases:[],imports:[],async:[],jsx:[],resources:[]};
if(file.endsWith('.json')){row.keys=Object.keys(JSON.parse(src));continue}
if(file.endsWith('.css')){row.selectors=[...src.matchAll(/([^{}]+)\{/g)].map(m=>m[1].trim());continue}
const sf=ts.createSourceFile(file,src,ts.ScriptTarget.Latest,true);
const loc=node=>sf.getLineAndCharacterOfPosition(node.getStart(sf)).line+1;
function visit(n,owner){
 if(ts.isFunctionLike(n)&&n.body){
 const label=n.name?.getText(sf)??n.parent?.name?.getText(sf)??(ts.isConstructorDeclaration(n)?'constructor':'callback');
 owner={name:label,start:loc(n),end:sf.getLineAndCharacterOfPosition(n.end).line+1,calls:[],branches:0,parent:owner?.name};
 row.functions.push(owner);
 }
 if(ts.isImportDeclaration(n))row.imports.push(n.moduleSpecifier.text);
 if(ts.isCallExpression(n)||ts.isNewExpression(n)){
 const k=n.expression.getText(sf).slice(0,110);
 if(owner&&!owner.calls.includes(k))owner.calls.push(k);
 if(/(addEventListener|removeEventListener|subscribe|dispatch|onMessage|postMessage|setTimeout|setInterval|requestAnimationFrame)$/.test(k))row.events.push([loc(n),owner?.name,k,n.arguments?.[0]?.getText(sf).slice(0,90)]);
 if(/(Geometry|Material|Texture|Light|Loader|load|instantiate|createElement|createBuffer|dispose|release|despawn)/.test(k))row.resources.push([loc(n),owner?.name,k]);
 }
 if(ts.isIfStatement(n)||ts.isConditionalExpression(n)||ts.isSwitchStatement(n)){if(owner)owner.branches++}
 if(ts.isCaseClause(n))row.cases.push([loc(n),owner?.name,n.expression.getText(sf)]);
 if(ts.isAwaitExpression(n))row.async.push([loc(n),owner?.name,n.expression.getText(sf).slice(0,100)]);
 if(ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n))row.jsx.push([loc(n),n.tagName.getText(sf)]);
 ts.forEachChild(n,ch=>visit(ch,owner))
}
visit(sf)
}
console.log(name,Object.keys(all).length,Object.values(all).reduce((s,r)=>s+r.functions.length,0))
}
fs.writeFileSync('artifacts/visual-baseline/reports/source-index.json',JSON.stringify(out,null,2));
