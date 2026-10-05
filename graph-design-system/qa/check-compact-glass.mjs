import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire('C:/Users/luca/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json');
const {chromium,webkit}=require('playwright');
const name=process.argv[2]||'chromium',phase=process.argv[3]||'before',engine=name==='webkit'?webkit:chromium;
const root=path.resolve('graph-design-system/preview/glass-lab');
const browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--enable-unsafe-swiftshader']}: {})});
try{
 const page=await browser.newPage({viewport:{width:1280,height:960},deviceScaleFactor:1}),errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:4178/glass-lab/index.html?revision=smooth-axis',{waitUntil:'load'});
 await page.waitForFunction(()=>window.glassLab||document.getElementById('error').textContent,{timeout:60000});
 const profile=await page.evaluate((phase)=>{
  glassLab.set({w:320,h:60,r:30,flatness:.8,n:2,zScale:.2,lightingMode:phase==='before'?0:1});
  const p={...glassLab.state};
  return{state:p,axisDerivativeNearZero:[-.001,0,.001].map(y=>glassLab.axis(y,30,p).derivative),normalNearZero:[-.001,0,.001].map(y=>glassLab.sample(0,y,p).optical)};
 },phase);
 console.log(name+' '+phase+' '+JSON.stringify(profile));
 const box=await page.locator('#object').boundingBox();
 const clip={x:box.x-20,y:box.y-20,width:box.width+45,height:box.height+45};
 for(const [view,label] of [[0,'glass'],[1,'normal'],[3,'displacement'],[5,'environment']]){
  await page.evaluate(view=>glassLab.set({view}),view);
  await page.screenshot({path:path.join(root,name+'-'+phase+'-compact-'+label+'.png'),clip});
 }
if(phase==='after'){
 const checks=await page.evaluate(async()=>{
  const failures=[],p={...glassLab.state};
  const check=(name,pass)=>{if(!pass)failures.push(name)};
  check('Preferred defaults',defaults.flatness===.8&&defaults.lightingMode===1);
  let derivativeError=0,normalError=0,quadraticError=0,fieldError=0;
  for(const n of [1,2,8,128,Infinity])for(const halfExtent of [30,30.00001,30.5,32,90]){
   const q={...p,r:30,n};
   for(const x of [-.001,0,.001,halfExtent*.4,halfExtent*.95]){
    const eps=.00001,a=glassLab.axis(x,halfExtent,q);
    const numerical=(glassLab.axis(x+eps,halfExtent,q).value-glassLab.axis(x-eps,halfExtent,q).value)/(2*eps);
    derivativeError=Math.max(derivativeError,Math.abs(numerical-a.derivative));
    if(halfExtent===30)quadraticError=Math.max(quadraticError,Math.abs(a.value-x*x/900));
   }
   check('Zero central slope '+n+' '+halfExtent,glassLab.axis(0,halfExtent,q).derivative===0);
   check('Smooth central slope '+n+' '+halfExtent,Math.abs(glassLab.axis(.001,halfExtent,q).derivative)<.00001);
  }
  for(const dims of [[320,60,30],[320,60,29.995],[100,180,50],[100,100,50]])for(const f of [.5,.8,.95]){
   const q={...p,w:dims[0],h:dims[1],r:dims[2],flatness:f};
   for(const xy of [[0,0],[0,.001],[dims[0]*.3,dims[1]*.2]]){
    const s=glassLab.sample(...xy,q),eps=.00001;
    fieldError=Math.max(fieldError,Math.abs(glassLab.solidField(xy[0],xy[1],s.z,q)));
    const pos=[xy[0],xy[1],s.z],g=pos.map((_,axis)=>{
     const hi=pos.slice(),lo=pos.slice();hi[axis]+=eps;lo[axis]-=eps;
     return (glassLab.solidField(...hi,q)-glassLab.solidField(...lo,q))/(2*eps);
    });
    const length=Math.hypot(...g),dot=g.reduce((sum,v,i)=>sum+v/length*s.optical[i],0);
    normalError=Math.max(normalError,Math.abs(1-dot));
   }
  }
  check('Analytic axis derivative',derivativeError<1e-7);
  check('Circular 2r axis',quadraticError<1e-14);
  check('Same 3D surface equation',fieldError<1e-10);
  check('Analytic surface normals',normalError<1e-7);
  async function read(view){const img=new Image;img.src=glassLab.exportMap(view);await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return{width:c.width,height:c.height,pixels:ctx.getImageData(0,0,c.width,c.height).data}}
  glassLab.set({w:320,h:60,r:30,flatness:.8,lightingMode:1});
  const normal=await read(1),displacement=await read(3);
  const seam=[];
  for(const [label,image] of [['normal',normal],['displacement',displacement]]){
   let maximumJump=0;
   for(let x=Math.floor(image.width*.2);x<image.width*.8;x++){
    const upper=((image.height/2-1)*image.width+x)*4,lower=((image.height/2)*image.width+x)*4;
    for(let c=0;c<3;c++)maximumJump=Math.max(maximumJump,Math.abs(image.pixels[upper+c]-image.pixels[lower+c]));
   }
   seam.push({label,maximumJump});
   check('GPU centre seam '+label,maximumJump<=3);
  }
  const a=glassLab.sample(0,-.001),b=glassLab.sample(0,.001);
  check('No centre normal jump',Math.abs(a.optical[1]-b.optical[1])<.0001);
  return{derivativeError,normalError,quadraticError,fieldError,seam,failures};
 });
 console.log(name+' continuity '+JSON.stringify(checks));
 if(checks.failures.length)throw Error(checks.failures.join(', '));
 await fs.writeFile(path.join(root,name+'-smooth-axis-check.json'),JSON.stringify({checks,errors},null,2));
 for(const [tag,values] of [
  ['near-2r',{w:320,h:60,r:29.995}],
  ['width-2r',{w:100,h:180,r:50}],
  ['circle-2r',{w:100,h:100,r:50}]
 ]){
  await page.evaluate(values=>glassLab.set({...values,view:0,flatness:.8,lightingMode:1}),values);
  const b=await page.locator('#object').boundingBox();
  await page.screenshot({path:path.join(root,name+'-'+tag+'.png'),clip:{x:b.x-20,y:b.y-20,width:b.width+45,height:b.height+45}});
 }
 await page.click('#reset');
 await page.screenshot({path:path.join(root,name+'-smooth-axis-default.png')});
}

 if(errors.length)throw Error(errors.join('\n'));
 await fs.writeFile(path.join(root,name+'-'+phase+'-compact.json'),JSON.stringify({profile,errors},null,2));
}finally{await browser.close();}
