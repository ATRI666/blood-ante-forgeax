import fs from 'node:fs';
import ts from 'typescript';
import {chromium} from 'playwright';
const root=process.argv[2],folder=root+'/work/trumps/',base='assets/blood-ante/';
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r','');
const cat=JSON.parse(read(base+'original/data/game.json')).trumpCatalog;
const src=read(base+'table-trumps.ts');
const preview=process.argv[3]==='preview';
const art=read(preview?'design/owner/trumps/art.ts':base+'trump-voxel.ts');
let body=src.slice(src.indexOf('function mulberry32'),src.indexOf('interface Entry'));
if(preview)body=body.replace(/  ctx.font = `700 \$\{definition.glyph[\s\S]*?(?=  const safeWidth)/,'  paintGlyph(ctx, definition.glyph);\n');
const js=ts.transpile('const FACE_W=256, FACE_H=358, TRUMP_CATALOG='+JSON.stringify(cat)+';\n'+art.split('// Geometry')[0]+body,{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}).replaceAll('export ','');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-background-networking']});
try{
 const page=await browser.newPage({viewport:{width:1392,height:1170},deviceScaleFactor:1});
 await page.setContent('<meta charset=utf-8><style>body{background:#151311;margin:0;padding:36px;display:flex;flex-wrap:wrap;gap:10px;justify-content:center}canvas{box-shadow:0 4px 10px #050404}</style>');
 await page.addScriptTag({content:js});
 const data=await page.evaluate(()=>{
 const cards={};
 for(const id of Object.keys(TRUMP_CATALOG)){
  let c=document.createElement('canvas');c.width=256;c.height=358;
  drawTrumpFace(c.getContext('2d'),id);document.body.append(c);
  const runs=glyphRuns(TRUMP_CATALOG[id].glyph);
  if(!runs.length)throw Error(id);
  cards[id]={runs,png:c.toDataURL().split(',')[1]};
 }
 return cards
 });
 for(let [id,d] of Object.entries(data)){
  fs.writeFileSync(folder+id+'.png',Buffer.from(d.png,'base64'));delete d.png
 }
 fs.writeFileSync(folder+'cards.json',JSON.stringify(data));
 await page.screenshot({path:root+'/outputs/Trump-'+(preview?'Preview':'Faces')+'.png',fullPage:true})
 console.log(Object.keys(data).length,'faces')
}finally{await browser.close()}
