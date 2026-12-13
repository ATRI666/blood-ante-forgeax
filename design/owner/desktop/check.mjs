import {chromium} from 'playwright';
import fs from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-background-networking']})
try{
const page=await browser.newPage({viewport:{width:1200,height:410}});
page.on('pageerror',e=>console.log(e.message));page.on('console',m=>{if(m.type()==='error') console.log(m.text().slice(0,200))});
await page.route('**/*',async route=>{
let k=new URL(route.request().url()).pathname.slice(1);
if(!k)return route.fulfill({contentType:'text/html',body:'<style>body{margin:0;background:#27282e;display:grid;grid-template-columns:repeat(3,400px);color:white;text-align:center;font:16px sans-serif}</style><script type=importmap>{"imports":{"three":"/build/three.module.js"}}</script>'})
if(/^[a-z_-]+\.glb$/.test(k))return route.fulfill({path:'assets/blood-ante/models/'+k})
if(k.endsWith('.js')&&!k.includes('..'))return route.fulfill({path:'node_modules/three/'+k,contentType:'text/javascript'})
return route.abort()
});
await page.goto('http://localhost/');
console.log(await page.evaluate(async()=>{
const T=await import('three'),{GLTFLoader}=await import('/examples/jsm/loaders/GLTFLoader.js'),{MeshoptDecoder}=await import('/examples/jsm/libs/meshopt_decoder.module.js')
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setClearColor(0x27282e);renderer.setSize(400,380)
let gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info'),res=[ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)]
for(let [id,v] of Object.entries({shotgun:[1,.45,.15],table_gothic:[.65,1,.78],'original-cards':[0,1,.22]})){
let {scenes,scene}=await loader.loadAsync('/'+id+'.glb'),box=new T.Box3().setFromObject(scene),c=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()).length()*.54;
let cam=new T.OrthographicCamera(-size,size,size,-size,.001,5);cam.position.copy(c).add(new T.Vector3(...v));cam.lookAt(c)
if(id==='original-cards') for(const s of scenes){renderer.render(s,cam);if(gl.getError())throw Error('GL error')}
scene.background=new T.Color(0x27282e)
scene.add(new T.HemisphereLight(0xffedd6,0xacc9ea,1.45))
for(let pos of [[1,1,2],[-1,2,-1],[.3,1,.1]]){let l=new T.DirectionalLight(0xfff6ee,2);l.position.set(...pos);scene.add(l)}
renderer.render(scene,cam);gl.finish();res.push([id,renderer.info.render.triangles,gl.getError()])
let div=document.createElement('div'),im=new Image();im.src=renderer.domElement.toDataURL();div.append(im,id);document.body.append(div)
}return res
}))
await page.screenshot({path:process.argv[2]+'/Desktop-GPU.png'})
}finally{await browser.close()}
