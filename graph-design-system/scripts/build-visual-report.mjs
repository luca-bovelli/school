import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(root, "preview/qa/visual-audit");
const reports = await Promise.all(
  ["chromium", "webkit"].map(async (name) =>
    JSON.parse(
      await fs.readFile(path.join(directory, name + "-manifest.json"), "utf8"),
    ),
  ),
);
const refinementFile = path.join(root, "preview/qa/refinements/manifest.json");
const refinements = JSON.parse(await fs.readFile(refinementFile, "utf8"));
for (const report of reports) {
  if (refinements.buildSHA256 !== report.buildSHA256)
    throw Error("Refinement captures do not match build");
  report.frames.push(
    ...refinements.frames
      .filter((f) => f.engine === report.engine)
      .map((f) => ({
        ...f,
        file: "../refinements/" + f.file,
        caption: f.caption || f.state.replaceAll("-", " "),
        metadata: f.metadata || {},
      })),
  );
  report.checks.push(
    ...refinements.checks.filter((c) => c.engine === report.engine),
  );
  report.errors.push(
    ...refinements.errors.filter((e) => e.engine === report.engine),
  );
}
const build = crypto
  .createHash("sha256")
  .update(await fs.readFile(path.join(root, "preview/index.html")))
  .digest("hex");
for (const report of reports) {
  if (report.buildSHA256 !== build)
    throw Error(report.engine + " screenshots do not match current build");
  for (const frame of report.frames)
    await fs.access(path.join(directory, frame.file));
}
const summary = {
  date: new Date().toISOString(),
  buildSHA256: build,
  frames: reports.reduce((n, r) => n + r.frames.length, 0),
  checks: reports.reduce((n, r) => n + r.checks.length, 0),
  failed: reports.flatMap((r) => r.checks.filter((c) => !c.pass)),
  engines: reports.map((r) => ({
    engine: r.engine,
    frames: r.frames.length,
    checks: r.checks.length,
    errors: r.errors,
  })),
};
const data = JSON.stringify({ summary, reports }).replace(/</g, "\\u003c");
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Graph Notes — screenshot verification</title><style>
*{box-sizing:border-box}body{margin:0;background:#000;color:#f5f5f7;font:15px/1.5 system-ui,sans-serif}main{max-width:1500px;margin:auto;padding:32px 24px}h1{font-size:28px;letter-spacing:-.03em;margin:0 0 10px}p{max-width:920px;color:#aaa}a{color:#8dc5ff}label{display:inline-flex;flex-direction:column;gap:6px;margin:0 16px 20px 0}select,button{font:inherit;color:inherit;background:#1b1b1e;border:0;border-radius:12px;min-height:44px;padding:8px 14px}section{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}.card{min-width:0;background:#141416;border-radius:18px;padding:14px}.card h2{font-size:15px;margin:8px 0}.card small{color:#aaa}.capture{background:#000;border-radius:12px;overflow:hidden;position:relative;margin:auto}.capture img{position:absolute;max-width:none}.card details{font-size:12px;margin-top:10px}pre{white-space:pre-wrap;word-break:break-word;color:#aaa;max-height:300px;overflow:auto}.checks{display:block;padding:16px;background:#141416;border-radius:18px;margin:20px 0}.checks summary{cursor:pointer}.pass{color:#9bdda9}.fail{color:#ff8888}body.compact main{padding:16px}body.compact header,body.compact .filters,body.compact .checks,body.compact .card details{display:none}body.compact section{grid-template-columns:repeat(4,minmax(300px,1fr))}body.compact .card{padding:10px}@media(max-width:660px){main{padding:22px 14px}section{grid-template-columns:1fr}label{width:calc(50% - 20px)}select{width:100%}}
</style><main><header><h1>Graph Notes — screenshot verification</h1><p id="result"></p><p>The captures show the current standalone build in Chromium and WebKit. Menus, toolbar states, note editing, settings, help, import errors, responsive layouts and the group preview timeline are included. Open a capture for its original PNG and expand its recorded state for geometry and timing.</p><p>The UI catalogue uses reduced motion for stable photographs. The refinement set verifies moving selection dots and panel alignment under normal motion.</p><p>WebKit here is an automated desktop engine with phone viewport emulation. Physical iPhone Safari, device performance and visual equivalence to Apple’s native material remain unverified.</p><p><a href="../../index.html">Open notebook</a> · <a href="../../design-system.html">Open component library</a> · <a href="summary.json">Verification summary</a></p></header><div class="filters"><label>Browser<select id="engine"></select></label><label>Viewport<select id="viewport"></select></label><label>UI / interaction<select id="category"></select></label><label>Preview<select id="crop"><option value="focus">Relevant UI region</option><option value="full">Complete capture</option></select></label></div><details class="checks"><summary id="check-summary"></summary><div id="checks"></div></details><p id="count"></p><section id="gallery"></section></main><script type="application/json" id="data">${data}</script><script>
const {summary,reports}=JSON.parse(document.getElementById('data').textContent),frames=reports.flatMap(r=>r.frames.map(f=>({...f,engine:r.engine}))),params=new URLSearchParams(location.search)
const categories=['All','Toolbar','Menus','Connections','Grouping','Glass','Panels','Library','Responsive']
const group=s=>s.startsWith('library-')?'Library':s.startsWith('toolbar-')||s==='default'?'Toolbar':s.includes('menu')?'Menus':s.startsWith('group-')||s.startsWith('nested-')||s==='node-selected'?'Grouping':s.startsWith('connection-')||s.startsWith('touch-')?'Connections':s.startsWith('glass')||s.startsWith('optical-')||s.startsWith('progressive-')||s==='opaque'?'Glass':s.startsWith('responsive')?'Responsive':'Panels'
function fill(id,values){const el=document.getElementById(id);for(const value of values){const op=document.createElement('option');op.textContent=op.value=value;el.append(op)}if(values.includes(params.get(id)))el.value=params.get(id);el.addEventListener('change',render)}
fill('engine',['All',...reports.map(r=>r.engine)]);fill('viewport',['All',...new Set(frames.map(f=>f.viewport.width+'x'+f.viewport.height))]);fill('category',categories);document.getElementById('crop').addEventListener('change',render)
if(params.get('compact'))document.body.classList.add('compact')
document.getElementById('result').textContent=summary.frames+' screenshots · '+summary.checks+' screenshot-flow checks · '+summary.failed.length+' failures · build '+summary.buildSHA256.slice(0,12)
document.getElementById('check-summary').textContent='Recorded checks ('+summary.checks+')'
for(const r of reports){const h=document.createElement('h3');h.textContent=r.engine;document.getElementById('checks').append(h);for(const c of r.checks){const p=document.createElement('div');p.className=c.pass?'pass':'fail';p.textContent=(c.pass?'✓ ':'✗ ')+c.name;document.getElementById('checks').append(p)}}
function crop(f){let w=f.clip?.width||f.viewport.width,h=f.clip?.height||f.viewport.height,x=0,y=0;if(f.clip||f.state.includes('progressive')||f.state.startsWith('optical-')||document.getElementById('crop').value==='full')return {x,y,w,h,iw:w,ih:h};const m=f.metadata||{};let r=m.sheet||m.menu||(group(f.state)==='Toolbar'?m.bar:null);if(r){x=Math.max(0,r.x-10);y=Math.max(0,r.y-10);w=Math.min(f.viewport.width-x,r.width+20);h=Math.min(f.viewport.height-y,r.height+20)}else if(f.viewport.width>1000){if(group(f.state)==='Glass'){x=f.viewport.width/2-340;y=f.viewport.height-280;w=680;h=280}else{x=f.viewport.width/2-340;y=200;w=680;h=f.viewport.height-200}}return {x,y,w,h,iw:f.viewport.width,ih:f.viewport.height}}
function render(){const gallery=document.getElementById('gallery');gallery.replaceChildren();const engine=document.getElementById('engine').value,viewport=document.getElementById('viewport').value,category=document.getElementById('category').value,list=frames.filter(f=>(engine==='All'||f.engine===engine)&&(viewport==='All'||f.viewport.width+'x'+f.viewport.height===viewport)&&(category==='All'||group(f.state)===category));document.getElementById('count').textContent=list.length+' captures shown';const offset=Number(params.get('offset')||0),limit=Number(params.get('limit')||list.length);for(const f of list.slice(offset,offset+limit)){const card=document.createElement('article');card.className='card';const a=document.createElement('a');a.href=f.file;a.target='_blank';a.setAttribute('aria-label','Open original capture: '+f.caption);const c=crop(f),scale=Math.min(310/c.w,420/c.h,1),box=document.createElement('div');box.className='capture';box.style.width=c.w*scale+'px';box.style.height=c.h*scale+'px';const img=document.createElement('img');img.src=f.file;img.alt=f.caption;img.style.width=c.iw*scale+'px';img.style.height=c.ih*scale+'px';img.style.left=-c.x*scale+'px';img.style.top=-c.y*scale+'px';box.append(img);a.append(box);const title=document.createElement('h2');title.textContent=f.state;const text=document.createElement('small');text.textContent=f.engine+' · '+f.viewport.width+' × '+f.viewport.height+' · '+f.caption;const details=document.createElement('details'),label=document.createElement('summary'),pre=document.createElement('pre');label.textContent='Recorded state';pre.textContent=JSON.stringify(f.metadata,null,2);details.append(label,pre);card.append(a,title,text,details);gallery.append(card)} }
render()
</script></html>`;
await fs.writeFile(path.join(directory, "index.html"), html);
await fs.writeFile(
  path.join(directory, "summary.json"),
  JSON.stringify(summary, null, 2),
);
console.log(JSON.stringify(summary));
if (summary.failed.length) process.exitCode = 1;
