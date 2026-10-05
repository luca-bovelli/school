import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire('C:/Users/luca/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json');
const {chromium,webkit}=require('playwright');
const root=path.resolve('graph-design-system/preview/glass-lab');
const name=process.argv[2]||'chromium', engine=name==='webkit'?webkit:chromium;
const browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--enable-unsafe-swiftshader']}: {})});
try{
 const page=await browser.newPage({viewport:{width:1280,height:960},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.goto('http://127.0.0.1:4178/glass-lab/index.html?revision=ray-frosting',{waitUntil:'load'});
 await page.waitForFunction(()=>window.glassLab||document.getElementById('error').textContent,{timeout:60000});
 console.log(JSON.stringify(await page.evaluate(()=>({error:document.getElementById('error').textContent,state:window.glassLab?.state,capabilities:window.glassLab?.capabilities}))));
 if(errors.length)throw Error(errors.join('\n'));
 await page.screenshot({path:path.join(root,name+'-frosting.png')});
 await page.evaluate(()=>glassLab.set({roughness:.25,backgroundGap:30}));
 await page.screenshot({path:path.join(root,name+'-frosting-heavy.png')});
 await page.evaluate(()=>glassLab.set({view:5}));
 await page.screenshot({path:path.join(root,name+'-environment.png')});
 await page.evaluate(()=>glassLab.set({view:6}));
 await page.screenshot({path:path.join(root,name+'-footprint.png')});
 await page.evaluate(()=>glassLab.set({view:0,lightingMode:1,roughness:.12,backgroundGap:2}));
 await page.screenshot({path:path.join(root,name+'-normal-pattern.png')});
const math=await page.evaluate(async()=>{
 const original={...glassLab.state},failures=[];
 function check(name,pass){if(!pass)failures.push(name)}
 const normalize=v=>{const len=Math.hypot(...v);return v.map(x=>x/len)},dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(v,t)=>v.map(x=>x*t),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const refract=(i,n,eta)=>{const c=-dot(n,i),k=1-eta*eta*(1-c*c);return k<0?null:add(scale(i,eta),scale(n,eta*c-Math.sqrt(k)))};
 const frame=n=>{const a=normalize(cross(Math.abs(n[2])<.95?[0,0,1]:[0,1,0],n));return[a,cross(n,a)]};
 const field=p=>Math.abs(p[2])>original.r&&original.flatness!==1?Math.abs(p[2])/original.r-1:glassLab.solidField(...p,original);
 async function pixels(url){const img=new Image;img.src=url;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return{w:c.width,h:c.height,data:ctx.getImageData(0,0,c.width,c.height).data}}
 glassLab.set({roughness:0,backgroundGap:2,view:6});const zero=glassLab.exportMap(6);
 const normalsBefore=glassLab.exportMap(1),bendBefore=glassLab.exportMap(3);
 glassLab.set({roughness:.12});const footprint=await pixels(glassLab.exportMap(6));
 const results=[];
 for(const requested of [[0,0],[145,55],[125,78]]){
  const ix=Math.floor((requested[0]+original.w/2)*3),iy=Math.floor((requested[1]+original.h/2)*3);
  const x=(ix+.5)/3-original.w/2,y=(iy+.5)/3-original.h/2;
  const s=glassLab.sample(x,y,original),entry=[x,y,s.z],inside=refract([0,0,-1],s.optical,1/original.ior);
  let low=.00001,high=Math.hypot(original.w,original.h,2*original.r)+1;
  for(let i=0;i<18;i++){const mid=(low+high)/2;if(field(add(entry,scale(inside,mid)))<=0)low=mid;else high=mid}
  const travel=(low+high)/2,exit=add(entry,scale(inside,travel));
  const backSurface=glassLab.sample(exit[0],exit[1],original),backNormal=[backSurface.optical[0],backSurface.optical[1],Math.sign(exit[2])*backSurface.optical[2]];
  const rearIncidentNormal=scale(backNormal,-1);
  const project=(frontNormal,rearNormal)=>{
   const di=refract([0,0,-1],frontNormal,1/original.ior);
   const distance=dot(backNormal,sub(exit,entry))/dot(backNormal,di);
   const dp=add(entry,scale(di,distance)),out=refract(di,rearNormal,original.ior);
   if(!out||out[2]>=0)return null;
   const air=(-original.r-2-dp[2])/out[2];return add(dp,scale(out,air)).slice(0,2);
  };
  const base=project(s.optical,rearIncidentNormal);if(!base)throw Error('Probe has no transmitted ray');
  const eps=.00001,columns=[];
  for(const tangent of frame(s.optical)){const positive=project(normalize(add(s.optical,scale(tangent,eps))),rearIncidentNormal),negative=project(normalize(add(s.optical,scale(tangent,-eps))),rearIncidentNormal);columns.push(scale(sub(positive,negative),1/(2*eps)))}
  for(const tangent of frame(rearIncidentNormal)){const positive=project(s.optical,normalize(add(rearIncidentNormal,scale(tangent,eps)))),negative=project(s.optical,normalize(add(rearIncidentNormal,scale(tangent,-eps))));columns.push(scale(sub(positive,negative),1/(2*eps)))}
  let xx=0,xy=0,yy=0;for(const j of columns){xx+=j[0]*j[0]*.12*.12;xy+=j[0]*j[1]*.12*.12;yy+=j[1]*j[1]*.12*.12}
  const expected=Math.sqrt((xx+yy+Math.hypot(xx-yy,2*xy))/2);
  const pixel=footprint.data[(iy*footprint.w+ix)*4],measured=pixel/255*12;
  check('Ray differential '+requested,Math.abs(measured-Math.min(expected,12))<.07);
  results.push({point:[x,y],expectedSigma:expected,measuredSigma:measured});
 }
 glassLab.set({roughness:.24,backgroundGap:40});
 check('Optical normals independent of frosting',normalsBefore===glassLab.exportMap(1));
 glassLab.set({backgroundGap:2});
 check('Centre displacement independent of roughness',bendBefore===glassLab.exportMap(3));
 const centre=(p)=>p.data[(Math.floor(p.h/2)*p.w+Math.floor(p.w/2))*4]/255*12;
 const sigmaDouble=centre(await pixels(glassLab.exportMap(6)));
 glassLab.set({backgroundGap:40});const sigmaFar=centre(await pixels(glassLab.exportMap(6)));
 check('Roughness doubles sigma',Math.abs(sigmaDouble-results[0].measuredSigma*2)<.10);
 check('Background separation increases frosting',sigmaFar>sigmaDouble*1.5);
 glassLab.set({roughness:0,backgroundGap:2});const clear=await pixels(zero);
 check('Zero roughness has zero footprint',centre(clear)===0);
 glassLab.set({roughness:.12,ior:1,backgroundGap:2});const matched=await pixels(glassLab.exportMap(6));
 check('Matched IOR has zero angular frosting',centre(matched)===0);
 glassLab.set({ior:original.ior,view:5,lightingMode:0,zScale:.1});const env=glassLab.exportMap(5);
 glassLab.set({zScale:.9});check('Environment reflection independent of stylized normals',env===glassLab.exportMap(5));
 glassLab.set({lightingMode:1,zScale:.2});const pattern=await pixels(glassLab.exportMap(5));
 const px=760,py=445,x=(px+.5)/3-original.w/2,y=(py+.5)/3-original.h/2;
 const expectedPattern=glassLab.sample(x,y,{...original,zScale:.2}).brightness;
 check('Original lighting pattern preserved',Math.abs(pattern.data[(py*pattern.w+px)*4]/255-expectedPattern)<.005);
 glassLab.set({...original,roughness:0,backgroundGap:2,view:0,environmentStrength:0});
 draw();
 const probeX=original.x+original.w/2+5,probeY=original.y+original.h/2+5;
 const sampled=new Uint8Array(4);gl.readPixels(Math.floor(probeX),canvas.height-1-Math.floor(probeY),1,1,gl.RGBA,gl.UNSIGNED_BYTE,sampled);
 const c=Math.floor(probeX/original.cell)+Math.floor(probeY/original.cell);
 const raw=c%2?[132,138,150]:[216,220,228];
 const f0=((original.ior-1)/(original.ior+1))**2,weight=(1-f0)**2,tint=[.88,.89,.91];
 const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
 const display=v=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
 const expectedColour=raw.map((v,i)=>Math.round(display(linear(v/255)*weight*tint[i])*255));
 check('Two-interface transmission weighting',sampled.slice(0,3).every((v,i)=>Math.abs(v-expectedColour[i])<=2));
 glassLab.set(original);
 return{results,sigmaDouble,sigmaFar,originalPatternError:Math.abs(pattern.data[(py*pattern.w+px)*4]/255-expectedPattern),transmissionPixel:[...sampled],expectedColour,failures};
});
console.log(name+' optical checks '+JSON.stringify(math));
if(math.failures.length)throw Error(math.failures.join(', '));

 const box=await page.locator('#object').boundingBox();
 const before=await page.evaluate(()=>({...glassLab.state}));
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+35,box.y+box.height/2+20,{steps:4});await page.mouse.up();
 const after=await page.evaluate(()=>({...glassLab.state}));
 const handle=await page.locator('#resize').boundingBox();
 await page.mouse.move(handle.x+14,handle.y+14);await page.mouse.down();await page.mouse.move(handle.x+49,handle.y+34,{steps:4});await page.mouse.up();
 const resized=await page.evaluate(()=>({...glassLab.state}));
 if(Math.abs(after.x-before.x-35)>.1||Math.abs(after.y-before.y-20)>.1||resized.w-after.w!==35||resized.h-after.h!==20)throw Error('Drag or resize failed');
 console.log(name+' drag / resize pass; '+errors.length+' errors');
 await fs.writeFile(path.join(root,name+'-frosting-check.json'),JSON.stringify({name,errors,capabilities:await page.evaluate(()=>glassLab.capabilities),drag:true,resize:true,math},null,2));
}finally{await browser.close();}
