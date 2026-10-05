/* 1. Geometry. Convex outlines are shared by rendering, picking, and physics. */
const Geometry = (() => {
  const TAU = Math.PI * 2;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const mul = (a, s) => [a[0] * s, a[1] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const length = a => Math.hypot(...a);
  const unit = a => mul(a, 1 / (length(a) || 1));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const direction = a => [Math.cos(a), Math.sin(a)];
  const angle = a => Math.atan2(a[1], a[0]);
  const norm = (a, kind = 'euclidean') => kind === 'manhattan'
    ? Math.abs(a[0]) + Math.abs(a[1]) : kind === 'chebyshev'
    ? Math.max(Math.abs(a[0]), Math.abs(a[1])) : length(a);
  function hull(points) {
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const half = list => {
      const out = [];
      for (const v of list) {
        while (out.length > 1 && cross(sub(out.at(-1), out.at(-2)), sub(v, out.at(-1))) <= 1e-8) out.pop();
        out.push(v);
      }
      return out;
    };
    return half(p).slice(0, -1).concat(half(p.reverse()).slice(0, -1));
  }
  function padded(points, radius) {
    return hull(points.flatMap(p => Array.from({length: 12}, (_, i) => add(p, mul(direction(i * TAU / 12), radius)))));
  }
  function rectangle(w, h) { return [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]; }
  function bounds(p) {
    return {x: Math.min(...p.map(v => v[0])), y: Math.min(...p.map(v => v[1])),
      r: Math.max(...p.map(v => v[0])), b: Math.max(...p.map(v => v[1]))};
  }
  function area(p) { return Math.abs(p.reduce((s, a, i) => s + cross(a, p[(i + 1) % p.length]), 0)) / 2; }
  function centroid(p) {
    let total = 0, x = 0, y = 0;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], c = cross(a, b);
      total += c; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c;
    });
    return Math.abs(total) > 1e-8 ? [x / (3 * total), y / (3 * total)] : [0, 0];
  }
  function contains(p, q) { return p.every((a, i) => cross(sub(p[(i + 1) % p.length], a), sub(q, a)) >= -1e-7); }
  function ray(p, center, a) {
    const d = direction(a);
    let best = Infinity;
    p.forEach((v, i) => {
      const e = sub(p[(i + 1) % p.length], v), denominator = cross(d, e);
      if (Math.abs(denominator) < 1e-9) return;
      const delta = sub(v, center), t = cross(delta, e) / denominator, u = cross(delta, d) / denominator;
      if (t >= -1e-7 && u >= -1e-7 && u <= 1 + 1e-7) best = Math.min(best, t);
    });
    return add(center, mul(d, Number.isFinite(best) ? best : 0));
  }
  function segmentNearest(a, b, kind) {
    const d = sub(b, a), candidates = [0, 1];
    if (kind === 'euclidean') candidates.push(-dot(a, d) / (dot(d, d) || 1));
    else {
      if (d[0]) candidates.push(-a[0] / d[0]);
      if (d[1]) candidates.push(-a[1] / d[1]);
      if (d[0] !== d[1]) candidates.push((a[1] - a[0]) / (d[0] - d[1]));
      if (d[0] !== -d[1]) candidates.push((-a[1] - a[0]) / (d[0] + d[1]));
    }
    let best = {distance: Infinity};
    for (const value of candidates) {
      const t = clamp(value, 0, 1), q = add(a, mul(d, t)), distance = norm(q, kind);
      if (distance < best.distance - 1e-8) best = {distance, q, t};
    }
    return best;
  }
  // Minkowski sum in O(n + m); polygons are convex, counterclockwise.
  function minkowski(a, b) {
    const rotate = p => {
      let j = 0;
      for (let i = 1; i < p.length; i++) if (p[i][1] < p[j][1] || (p[i][1] === p[j][1] && p[i][0] < p[j][0])) j = i;
      return p.slice(j).concat(p.slice(0, j));
    };
    a = rotate(a); b = rotate(b);
    let i = 0, j = 0;
    const out = [];
    while (i < a.length || j < b.length) {
      out.push(add(a[i % a.length], b[j % b.length]));
      const ea = sub(a[(i + 1) % a.length], a[i % a.length]);
      const eb = sub(b[(j + 1) % b.length], b[j % b.length]);
      const c = cross(ea, eb);
      if (j >= b.length || (i < a.length && c > 1e-8)) i++;
      else if (i >= a.length || c < -1e-8) j++;
      else { i++; j++; }
    }
    return out;
  }
  // Normal points in the direction that separates B from A. Overlap uses the
  // shortest Euclidean escape vector, independent of the chosen outside norm.
  function contact(a, b, kind = 'euclidean') {
    const difference = minkowski(b, a.map(v => mul(v, -1)));
    const overlap = contains(difference, [0, 0]);
    let best = {distance: Infinity}, edge;
    difference.forEach((v, i) => {
      const w = difference[(i + 1) % difference.length];
      const candidate = segmentNearest(v, w, overlap ? 'euclidean' : kind);
      if (candidate.distance < best.distance - 1e-8) { best = candidate; edge = sub(w, v); }
    });
    if (overlap) {
      const n = best.distance > 1e-8 ? mul(best.q, -1 / best.distance) : unit([edge[1], -edge[0]]);
      return {gap: -best.distance, normal: n};
    }
    let n;
    if (kind === 'euclidean') n = unit(best.q);
    else if (best.t > 1e-7 && best.t < 1 - 1e-7) {
      n = [-edge[1], edge[0]];
      const dual = kind === 'manhattan' ? 'chebyshev' : 'manhattan';
      n = mul(n, 1 / (norm(n, dual) || 1));
    } else if (kind === 'manhattan') n = best.q.map(Math.sign);
    else {
      const [x, y] = best.q;
      n = Math.abs(x) > Math.abs(y) + 1e-8 ? [Math.sign(x), 0]
        : Math.abs(y) > Math.abs(x) + 1e-8 ? [0, Math.sign(y)] : [Math.sign(x)/2, Math.sign(y)/2];
    }
    return {gap: best.distance, normal: n};
  }
  // Proximal map of t/2 * norm(x)^2. This handles L1/Linf creases without jitter.
  function prox(v, t, kind) {
    if (kind === 'euclidean') return mul(v, 1 / (1 + t));
    const swap = Math.abs(v[1]) > Math.abs(v[0]);
    const a = Math.abs(v[swap ? 1 : 0]), b = Math.abs(v[swap ? 0 : 1]);
    let u, w;
    if (kind === 'manhattan') {
      if (b <= t*a/(1+t)) { u = a/(1+t); w = 0; }
      else { const q = t*(a+b)/(1+2*t); u = a-q; w = b-q; }
    } else if (a/(1+t) >= b) { u = a/(1+t); w = b; }
    else u = w = (a+b)/(2+t);
    return [Math.sign(v[0])*(swap?w:u), Math.sign(v[1])*(swap?u:w)];
  }
  function gravity(v, t, kind) {
    if (kind === 'euclidean') return mul(v, Math.max(0, 1-t/(length(v)||1)));
    if (kind === 'manhattan') return v.map(x=>Math.sign(x)*Math.max(0,Math.abs(x)-t));
    const a = Math.abs(v[0]), b = Math.abs(v[1]);
    if (a+b <= t) return [0,0];
    if (Math.abs(a-b) >= t) return [Math.sign(v[0])*(a-(a>b?t:0)), Math.sign(v[1])*(b-(b>a?t:0))];
    return [Math.sign(v[0])*(a+b-t)/2, Math.sign(v[1])*(a+b-t)/2];
  }
  function labelPath(polygon, width) {
    const b=bounds(polygon),half=Math.max(45,width/2+12),steps=40;
    const highest=polygon.filter(p=>p[1]<=b.y+1e-6);
    const pole=(Math.min(...highest.map(p=>p[0]))+Math.max(...highest.map(p=>p[0])))/2;
    function upperY(x) {
      const cx=clamp(x,b.x+1e-7,b.r-1e-7),intersections=[];
      polygon.forEach((a,i)=>{
        const z=polygon[(i+1)%polygon.length];
        if(Math.abs(z[0]-a[0])<1e-9)return;
        const t=(cx-a[0])/(z[0]-a[0]);
        if(t>=-1e-7&&t<=1+1e-7)intersections.push(a[1]+t*(z[1]-a[1]));
      });
      return Math.min(...intersections)+Math.max(0,b.x-x,x-b.r);
    }
    const points=Array.from({length:steps+1},(_,i)=>{
      const x=pole-half+i*2*half/steps;return[x,upperY(x)];
    });
    const original=points.map(p=>p[1]);
    // Smooth small polygon facets, then enforce |dy/dx| <= 1 (45 degrees).
    points.forEach((p,i)=>p[1]=(original[Math.max(0,i-1)]+2*original[i]+original[Math.min(steps,i+1)])/4);
    const middle=steps/2,dx=2*half/steps;
    for(let i=middle+1;i<=steps;i++)points[i][1]=clamp(points[i][1],points[i-1][1]-dx,points[i-1][1]+dx);
    for(let i=middle-1;i>=0;i--)points[i][1]=clamp(points[i][1],points[i+1][1]-dx,points[i+1][1]+dx);
    const lift=12+Math.max(...points.map((p,i)=>p[1]-original[i]));
    points.forEach(p=>p[1]-=lift);
    const lengths=points.slice(1).map((p,i)=>length(sub(p,points[i]))),total=lengths.reduce((a,b)=>a+b,0);
    const offset=100*lengths.slice(0,middle).reduce((a,b)=>a+b,0)/(total||1);
    return {points,center:points[middle],offset,d:'M '+points.map(p=>p.map(x=>x.toFixed(3)).join(' ')).join(' L ')};
  }
  return {TAU,add,sub,mul,dot,cross,length,unit,clamp,wrap,direction,angle,norm,hull,padded,rectangle,bounds,area,centroid,contains,ray,contact,prox,gravity,segmentNearest,labelPath};
})();

/* 2. Serializable document and hierarchy. Nothing in this section depends on DOM. */
const Model = (() => {
  const clone = value => JSON.parse(JSON.stringify(value));
  const defaults = {spring:'manhattan', repulsion:'euclidean', gravity:'euclidean', speed:1.8, breathing:1, curves:1};
  const empty = () => ({schemaVersion:1, objects:{}, edges:{}, layout:{positions:{}}, settings:{...defaults}});
  function validate(raw) {
    if (!raw || raw.schemaVersion !== 1 || !raw.objects || !raw.edges) throw new Error('Expected a graph with schemaVersion: 1, objects, and edges.');
    if (Array.isArray(raw.objects) || Array.isArray(raw.edges)) throw new Error('Objects and edges must be keyed by stable IDs.');
    const d = empty(), reserved = new Set(['__proto__','constructor','prototype']);
    for (const [id, o] of Object.entries(raw.objects)) {
      if (!id || reserved.has(id) || !o || !['node','group'].includes(o.type)) throw new Error('Invalid object: ' + id);
      d.objects[id] = {type:o.type, parent:o.parent ?? null, label:String(o.label ?? (o.type==='node'?'new node':'Group'))};
      if (o.type === 'node') d.objects[id].content = String(o.content ?? '');
      const p = raw.layout?.positions?.[id];
      if (p !== undefined && (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || p.some(x=>Math.abs(x)>1e7))) throw new Error('Invalid position: ' + id);
      const i = Object.keys(d.objects).length;
      d.layout.positions[id] = p ? p.slice() : [Math.cos(i*2.4)*100, Math.sin(i*2.4)*100];
    }
    if (Object.keys(d.objects).length > 500) throw new Error('This prototype supports up to 500 objects.');
    for (const id of Object.keys(d.objects)) {
      const seen = new Set([id]); let parent = d.objects[id].parent, depth = 0;
      while (parent !== null) {
        if (typeof parent !== 'string' || !Object.hasOwn(d.objects,parent) || d.objects[parent].type !== 'group') throw new Error('Missing parent group for ' + id);
        if (seen.has(parent)) throw new Error('A group cannot contain itself.');
        if (++depth > 30) throw new Error('Groups are nested too deeply.');
        seen.add(parent); parent = d.objects[parent].parent;
      }
    }
    for (const [id, e] of Object.entries(raw.edges)) {
      if (!id || reserved.has(id) || Object.hasOwn(d.objects,id) || !e || !Object.hasOwn(d.objects,e.source) || !Object.hasOwn(d.objects,e.target)) throw new Error('Invalid connection: ' + id);
      if (!canConnect(d,e.source,e.target)) throw new Error('Connection '+id+': an object cannot connect to itself or a containing group.');
      d.edges[id] = {source:e.source,target:e.target,label:String(e.label ?? '')};
    }
    for (const key of ['spring','repulsion']) if (['manhattan','euclidean','chebyshev'].includes(raw.settings?.[key])) d.settings[key] = raw.settings[key];
    if (['euclidean','manhattan','chebyshev'].includes(raw.settings?.gravity)) d.settings.gravity = raw.settings.gravity;
    for (const [key, min, max] of [['speed',.5,3],['breathing',.5,2],['curves',0,2]]) {
      if (Number.isFinite(raw.settings?.[key])) d.settings[key] = Geometry.clamp(raw.settings[key],min,max);
    }
    return d;
  }
  const children = (d, parent) => Object.keys(d.objects).filter(id => d.objects[id].parent === parent);
  function chain(d, id) { const out = []; while (id !== null) { out.push(id); id = d.objects[id].parent; } return out; }
  function ancestor(d,a,b,parents=null) {
    while(b!==null){if(a===b)return true;b=parents?.has(b)?parents.get(b):d.objects[b].parent;}
    return false;
  }
  const canConnect = (d,a,b,parents=null) => !!d.objects[a]&&!!d.objects[b]&&
    !ancestor(d,a,b,parents)&&!ancestor(d,b,a,parents);
  function world(d, id) { return chain(d,id).reduce((p,k)=>Geometry.add(p,d.layout.positions[k]),[0,0]); }
  function commonScope(d, ids) {
    const paths = ids.map(id => chain(d,id).slice(1).concat(null));
    return paths[0]?.find(scope => paths.every(path => path.includes(scope))) ?? null;
  }
  function representative(d, id, scope) {
    while (d.objects[id].parent !== scope) { id = d.objects[id].parent; if (id === null) return null; }
    return id;
  }
  function normalize(d, ids) {
    const valid = [...new Set(ids)].filter(id => Object.hasOwn(d.objects,id));
    const pruned = valid.filter(id => !valid.some(other => id !== other && ancestor(d,other,id)));
    if (pruned.length < 2) return pruned;
    const scope = commonScope(d,pruned);
    return [...new Set(pruned.map(id=>representative(d,id,scope)))];
  }
  function route(d, e) {
    if (!canConnect(d,e.source,e.target)) return null;
    const scope = commonScope(d,[e.source,e.target]);
    return {scope,a:representative(d,e.source,scope),b:representative(d,e.target,scope)};
  }
  function id(d, prefix) { let i = 1; while (Object.hasOwn(d.objects,prefix+i) || Object.hasOwn(d.edges,prefix+i)) i++; return prefix+i; }
  function group(d, ids, label='Group') {
    ids = normalize(d,ids); if (!ids.length) return null;
    const parent = d.objects[ids[0]].parent;
    const center = Geometry.mul(ids.reduce((p,k)=>Geometry.add(p,d.layout.positions[k]),[0,0]),1/ids.length);
    const gid = id(d,'g'); d.objects[gid] = {type:'group',parent,label}; d.layout.positions[gid] = center;
    ids.forEach(k=>{d.objects[k].parent=gid;d.layout.positions[k]=Geometry.sub(d.layout.positions[k],center);});
    return gid;
  }
  function reparentError(d,ids,parent) {
    if(parent!==null&&d.objects[parent]?.type!=='group')return 'Choose a group.';
    for(const k of ids) {
      if(!d.objects[k])return 'This object no longer exists.';
      if(parent!==null&&ancestor(d,k,parent))return 'A group cannot move into itself.';
    }
    const parents=new Map(ids.map(k=>[k,parent]));
    if(Object.values(d.edges).some(e=>!canConnect(d,e.source,e.target,parents)))
      return 'This move would connect an object to a containing group. Remove that connection first.';
    return null;
  }
  function reparent(d, ids, parent) {
    const error=reparentError(d,ids,parent);if(error)throw new Error(error);
    const origin = parent === null ? [0,0] : world(d,parent);
    const positions = ids.map(k=>world(d,k));
    ids.forEach((k,i)=>{d.objects[k].parent=parent;d.layout.positions[k]=Geometry.sub(positions[i],origin);});
  }
  function ungroup(d, gid) {
    const o = d.objects[gid], members = children(d,gid);
    reparent(d,members,o.parent);
    // Preserve group-level relationships on a small labeled node when necessary.
    const connected = Object.values(d.edges).some(e=>e.source===gid || e.target===gid);
    if (connected) d.objects[gid] = {type:'node',parent:o.parent,label:o.label,content:''};
    else { delete d.objects[gid]; delete d.layout.positions[gid]; }
    return connected ? members.concat(gid) : members;
  }
  function remove(d, ids, edgeIds=[]) {
    const doomed = new Set(Object.keys(d.objects).filter(k=>ids.some(id=>ancestor(d,id,k))));
    for (const [id,e] of Object.entries(d.edges)) if (edgeIds.includes(id) || doomed.has(e.source) || doomed.has(e.target)) delete d.edges[id];
    for (const id of doomed) { delete d.objects[id]; delete d.layout.positions[id]; }
  }
  function sample() {
    const d = empty();
    d.objects = {
      g1:{type:'group',parent:null,label:'Evidence'},
      n1:{type:'node',parent:'g1',label:'Observation',content:'What did you notice?\n\nKeep the evidence here.'},
      n2:{type:'node',parent:'g1',label:'A second clue',content:''},
      n3:{type:'node',parent:null,label:'An idea',content:'Open a node to keep the details with your graph.'},
      n4:{type:'node',parent:null,label:'A conclusion',content:''}
    };
    d.layout.positions = {g1:[-240,-35],n1:[0,-67],n2:[0,67],n3:[60,-35],n4:[300,-35]};
    d.edges = {e1:{source:'n1',target:'n3',label:'suggests'},e2:{source:'n2',target:'n3',label:''},e3:{source:'n3',target:'n4',label:'supports'}};
    return d;
  }
  return {clone,defaults,empty,validate,children,chain,ancestor,canConnect,world,commonScope,representative,normalize,route,id,group,reparentError,reparent,ungroup,remove,sample};
})();

/* 3. Shape cache and simulation. Layout positions are parent-local; groups never rotate. */
class GraphEngine {
  constructor(document) { this.reset(document); }
  reset(document) { this.doc=document;this.velocities=new Map();this.shapes=new Map();this.sizes=new Map();this.ports=new Map();this.brackets=new Map();this.pinned=new Set();this.dragInfluence=new Map();this.rebuild(); }
  rebuild() {
    const d=this.doc, G=Geometry;
    const build=id=>{
      const o=d.objects[id]; let points, title, center=[0,0];
      if(o.type==='node') {
        const size=this.sizes.get(id) || [Math.max(112,Math.min(240,o.label.length*7.5+34)),52];
        points=G.rectangle(...size);
      } else {
        const childPoints=Model.children(d,id).flatMap(k=>{
          const child=build(k),dragged=this.dragInfluence.get(k);
          if(dragged?.ignored)return [];
          // Stationary children use their exact boxes. Only dragged children
          // contribute a delayed position, leaving the rest fully enclosed.
          const origin=dragged?G.sub(dragged.world,Model.world(d,id)):d.layout.positions[k];
          return child.points.map(p=>G.add(p,origin));
        });
        points=G.padded(childPoints.length?childPoints:G.rectangle(112,52),26);
        // A single hull centroid serves inward gravity, outward gravity,
        // springs, and visible ports. The stored position is a coordinate origin.
        center=G.centroid(points);
        const highest=Math.min(...points.map(p=>p[1]));
        const top=points.filter(p=>p[1]<highest+1e-6);
        title=[(Math.min(...top.map(p=>p[0]))+Math.max(...top.map(p=>p[0])))/2,highest-12];
      }
      const shape={points,center,area:G.area(points),bounds:G.bounds(points),title};
      this.shapes.set(id,shape);return shape;
    };
    Model.children(d,null).forEach(build);
  }
  center(id) { return Geometry.add(Model.world(this.doc,id),this.shapes.get(id).center); }
  polygon(id) { const w=Model.world(this.doc,id);return this.shapes.get(id).points.map(p=>Geometry.add(p,w)); }
  attachment(id, angle) { const s=this.shapes.get(id);return Geometry.add(Model.world(this.doc,id),Geometry.ray(s.points,s.center,angle)); }
  label(id,width) {
    const G=Geometry,shape=this.shapes.get(id),label=G.labelPath(shape.points,width),origin=Model.world(this.doc,id);
    const top=this.brackets.get(id)?.find(b=>b.side===0);
    // Keep the title above an occupied top bracket, and recompute from the live hull.
    const lift=top?Math.max(0,Math.max(...label.points.map(p=>p[1]))+origin[1]-top.start[1]+12):0;
    return {...label,points:label.points.map(p=>G.add(p,[origin[0],origin[1]-lift])),center:G.add(label.center,[origin[0],origin[1]-lift])};
  }
  frozen(id) { return Model.chain(this.doc,id).some(k=>this.pinned.has(k)); }
  routes() {
    const used=new Set(), out=[];
    for(const e of Object.values(this.doc.edges)) {
      const r=Model.route(this.doc,e);if(!r)continue;
      const key=[r.a,r.b].sort().join('\0');
      if(!used.has(key)){used.add(key);out.push(r);}
    }
    return out;
  }
  step(h=1/120) {
    const d=this.doc,G=Geometry,speed=d.settings.speed,K=4.8*speed*speed,maxSpeed=160*speed;
    this.rebuild();
    const forces=new Map(Object.keys(d.objects).map(k=>[k,[0,0]]));
    const scopes=[null,...Object.keys(d.objects).filter(k=>d.objects[k].type==='group')];
    for(const scope of scopes) {
      const ids=Model.children(d,scope);
      for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++) {
        const a=ids[i],b=ids[j],sa=this.shapes.get(a),sb=this.shapes.get(b);
        const pa=sa.points.map(p=>G.add(p,d.layout.positions[a]));
        const pb=sb.points.map(p=>G.add(p,d.layout.positions[b]));
        const c=G.contact(pa,pb,d.settings.repulsion);
        // Area scales the force coefficient directly. The reference area merely
        // sets units; there is no square root or depth-dependent multiplier.
        const strength=K*1600000*d.settings.breathing**3*(sa.area+sb.area)/12000;
        // Only a selected object pushing an unselected group is softened.
        const gentle=this.dragInfluence.size>0&&(
          (this.pinned.has(a)&&!this.pinned.has(b)&&d.objects[b].type==='group')||
          (this.pinned.has(b)&&!this.pinned.has(a)&&d.objects[a].type==='group'));
        const dragCap=gentle
          ?650*speed:22000*speed*speed;
        const magnitude=Math.min(dragCap,strength/(Math.max(0,c.gap)+9)**2 + Math.max(0,-c.gap)*120*speed*speed);
        const f=G.mul(c.normal,magnitude);
        forces.set(a,G.sub(forces.get(a),f));forces.set(b,G.add(forces.get(b),f));
      }
    }
    const previous=new Map(),predicted=new Map();
    for(const id of Object.keys(d.objects)) {
      const p=d.layout.positions[id].slice();previous.set(id,p);
      let v=this.velocities.get(id)||[0,0];
      if(this.frozen(id))v=[0,0];
      else {
        v=G.mul(G.add(v,G.mul(forces.get(id),h)),Math.exp(-5.8*speed*h));
        if(G.length(v)>maxSpeed)v=G.mul(G.unit(v),maxSpeed);
      }
      predicted.set(id,this.frozen(id)?p:G.add(p,G.mul(v,h)));
    }
    const routes=this.routes().map(r=>({...r,dualA:[0,0],dualB:[0,0]}));
    const gravityDual=new Map();
    // Dykstra sweeps combine implicit nonsmooth springs and constant gravity.
    for(let pass=0;pass<12;pass++) {
      for(const r of routes) {
        const wa=this.frozen(r.a)?0:1,wb=this.frozen(r.b)?0:1;if(!wa&&!wb)continue;
        const sa=this.shapes.get(r.a),sb=this.shapes.get(r.b);
        const a=G.add(predicted.get(r.a),r.dualA),b=G.add(predicted.get(r.b),r.dualB);
        const delta=G.sub(G.add(b,sb.center),G.add(a,sa.center));
        // Every spring uses the same anchor-to-anchor geometry at every depth.
        // Shape size is handled by hull repulsion, independently of edge bending.
        const fitted=G.prox(delta,h*h*K*(wa+wb),d.settings.spring);
        const correction=G.mul(G.sub(delta,fitted),1/(wa+wb));
        const na=G.add(a,G.mul(correction,wa)),nb=G.sub(b,G.mul(correction,wb));
        r.dualA=G.sub(a,na);r.dualB=G.sub(b,nb);
        predicted.set(r.a,na);predicted.set(r.b,nb);
      }
      for(const id of Object.keys(d.objects)) {
        if(this.frozen(id))continue;
        const q=G.add(predicted.get(id),gravityDual.get(id)||[0,0]);
        const parent=d.objects[id].parent;
        const offset=G.sub(this.shapes.get(id).center,parent?this.shapes.get(parent).center:[0,0]);
        const next=G.sub(G.gravity(G.add(q,offset),h*h*600*speed*speed,d.settings.gravity),offset);
        gravityDual.set(id,G.sub(q,next));predicted.set(id,next);
      }
    }
    for(const [id,target]of predicted) {
      const old=previous.get(id),change=G.sub(target,old),distance=G.length(change);
      // Springs and gravity are implicit; limit their final displacement too.
      const p=distance>maxSpeed*h?G.add(old,G.mul(change,maxSpeed*h/distance)):target;
      const v=G.mul(G.sub(p,old),1/h);
      if(!p.every(Number.isFinite))throw new Error('The layout became non-finite.');
      d.layout.positions[id]=p;this.velocities.set(id,v);
    }
  }
}

/* 4. Brackets. A pure layout from current hulls and natural connection directions.
   Minimize occupied sides first, then squared angular error. No previous choice,
   animation clock, or relaxed edge angle participates in this calculation. */
const Brackets = (() => {
  const G=Geometry,gap=18,cap=10;
  const normals=[[0,-1],[1,0],[0,1],[-1,0]]; // Stable tie order: top, right, bottom, left.
  const compareKeys=(a,b)=>a.key<b.key?-1:a.key>b.key?1:0;
  function sides(polygon) {
    return normals.map((normal,side)=>{
      const tangent=[-normal[1],normal[0]],along=polygon.map(p=>G.dot(p,tangent));
      const low=Math.min(...along),high=Math.max(...along),support=Math.max(...polygon.map(p=>G.dot(p,normal)))+gap;
      const at=value=>G.add(G.mul(normal,support),G.mul(tangent,value));
      const start=at(low),end=at(high),points=[G.sub(start,G.mul(normal,cap)),start,end,G.sub(end,G.mul(normal,cap))];
      return {side,normal,tangent,angle:G.angle(normal),low,high,support,start,end,points,
        d:'M '+points.map(p=>p.join(' ')).join(' L ')};
    });
  }
  function candidates(engine,node,ports,frame) {
    return ports.slice().sort((a,b)=>a.base-b.base||compareKeys(a,b)).map(port=>{
      const edge=engine.doc.edges[port.edge],other=engine.center(edge[port.type==='source'?'target':'source']);
      const options=frame.map(side=>({side:side.side,angle:port.base+G.wrap(side.angle-port.base),
        cost:G.wrap(side.angle-port.base)**2,visible:G.dot(other,side.normal)>side.support+1e-7}));
      let allowed=options.filter(o=>o.visible);
      // During a physical overlap there may be no exterior side. Keep drawing a
      // finite, deterministic connection until repulsion separates the objects.
      if(!allowed.length)allowed=[options.reduce((a,b)=>b.cost<a.cost-1e-12?b:a)];
      return {port,allowed};
    });
  }
  function assign(items,mask) {
    let best=null;
    // Fix the first side, then find the cheapest nondecreasing sequence around
    // the frame. This keeps neighbors in natural cyclic order across the seam.
    for(const first of items[0].allowed.filter(o=>mask&(1<<o.side))) {
      let states=[{...first,previous:null}];
      for(const item of items.slice(1)) {
        const next=[];
        for(const option of item.allowed) {
          if(!(mask&(1<<option.side))||option.angle>first.angle+G.TAU+1e-7)continue;
          let previous=null;
          for(const state of states)if(state.angle<=option.angle+1e-7&&(!previous||state.cost<previous.cost-1e-12))previous=state;
          if(previous)next.push({...option,cost:option.cost+previous.cost,previous});
        }
        states=next;if(!states.length)break;
      }
      for(const state of states)if(!best||state.cost<best.cost-1e-12)best=state;
    }
    if(!best)return null;
    const result={cost:best.cost,sides:[]};
    for(let p=best;p;p=p.previous)result.sides.push(p.side);
    result.sides.reverse();return result;
  }
  function choose(items) {
    let best=null;
    for(let count=1;count<=4;count++) {
      for(let mask=1;mask<16;mask++) {
        if(mask.toString(2).replace(/0/g,'').length!==count)continue;
        const result=assign(items,mask);
        if(result&&(!best||result.cost<best.cost-1e-12))best=result;
      }
      if(best)return best.sides;
    }
    // Only overlapping objects can make exterior access and order incompatible.
    return items.map(({port})=>normals.map(n=>G.wrap(G.angle(n)-port.base)**2)
      .reduce((best,cost,side,all)=>cost<all[best]-1e-12?side:best,0));
  }
  function project(values,spacing) {
    const blocks=[];
    values.forEach((v,i)=>{
      blocks.push({sum:v-i*spacing,count:1});
      while(blocks.length>1&&blocks.at(-2).sum/blocks.at(-2).count>blocks.at(-1).sum/blocks.at(-1).count) {
        const b=blocks.pop(),a=blocks.pop();blocks.push({sum:a.sum+b.sum,count:a.count+b.count});
      }
    });
    const high=1-(values.length-1)*spacing;
    return blocks.flatMap(b=>Array(b.count).fill(G.clamp(b.sum/b.count,0,high))).map((v,i)=>v+i*spacing);
  }
  function attach(engine,node,bracket,ports) {
    const center=engine.center(node),inset=Math.min(12,(bracket.high-bracket.low)/4);
    const low=bracket.low+inset,span=bracket.high-inset-low;
    const list=ports.slice().sort((a,b)=>G.wrap(a.base-bracket.angle)-G.wrap(b.base-bracket.angle)||compareKeys(a,b));
    const distance=bracket.support-G.dot(center,bracket.normal),centerAlong=G.dot(center,bracket.tangent);
    const preferred=list.map(p=>G.clamp((centerAlong+distance*Math.tan(G.wrap(p.base-bracket.angle))-low)/span,0,1));
    const spacing=Math.min(12/span,1/Math.max(1,list.length-1));
    let positions=project(preferred,spacing);
    // Solve the same neighbor attraction / opposite-type repulsion along a line.
    // Always restart from natural positions, so attachment positions are memoryless too.
    for(let pass=0;pass<36&&list.length>1&&engine.doc.settings.curves>0;pass++) {
      const forces=list.map(()=>0);
      for(let i=0;i<list.length-1;i++) {
        const delta=positions[i+1]-positions[i];
        const force=list[i].type===list[i+1].type?.72*delta:-.005/(delta+.05)**2;
        forces[i]+=force;forces[i+1]-=force;
      }
      positions=project(positions.map((v,i)=>{
        const offset=v+.12*forces[i]*engine.doc.settings.curves-preferred[i];
        return preferred[i]+Math.sign(offset)*Math.max(0,Math.abs(offset)-.006);
      }),spacing);
    }
    list.forEach((p,i)=>{
      const point=G.add(G.mul(bracket.normal,bracket.support),G.mul(bracket.tangent,low+positions[i]*span));
      p.bracket={point,normal:bracket.normal,side:bracket.side};
      p.angle=G.angle(G.sub(point,center));p.constrained=true;
    });
    bracket.ports=list.map(p=>p.key);
  }
  function sync(engine,grouped) {
    engine.brackets.clear();
    for(const [node,ports]of grouped)if(engine.doc.objects[node].type==='group') {
      const frame=sides(engine.polygon(node)),items=candidates(engine,node,ports,frame),assignment=choose(items),used=[];
      frame.forEach(bracket=>{
        const members=items.filter((_,i)=>assignment[i]===bracket.side).map(item=>item.port);
        if(members.length){attach(engine,node,bracket,members);used.push(bracket);}
      });
      engine.brackets.set(node,used);
    }
  }
  return {sync,sides};
})();

/* 5. Cosmetic ports. Natural cyclic order is an invariant, including at +/- pi. */
const Curves = (() => {
  const G=Geometry;
  function ordered(ports) { return ports.slice().sort((a,b)=>a.base-b.base || a.key.localeCompare(b.key)); }
  function project(ports) {
    const list=ordered(ports),gap=1e-5;if(list.length<2)return;
    const blocks=[];
    list.forEach((p,i)=>{
      blocks.push({sum:p.base+G.wrap(p.angle-p.base)-i*gap,count:1});
      while(blocks.length>1 && blocks.at(-2).sum/blocks.at(-2).count > blocks.at(-1).sum/blocks.at(-1).count) {
        const b=blocks.pop(),a=blocks.pop();blocks.push({sum:a.sum+b.sum,count:a.count+b.count});
      }
    });
    const v=blocks.flatMap(b=>Array(b.count).fill(b.sum/b.count)),span=G.TAU-list.length*gap;
    if(v.at(-1)-v[0]>span) {
      let low=v[0],high=v.at(-1)-span;
      for(let i=0;i<40;i++) {
        const m=(low+high)/2,derivative=v.reduce((s,x)=>s+(x<m?m-x:x>m+span?m+span-x:0),0);
        if(derivative>0)high=m;else low=m;
      }
      const floor=(low+high)/2;v.forEach((x,i)=>v[i]=G.clamp(x,floor,floor+span));
    }
    list.forEach((p,i)=>p.angle=G.wrap(v[i]+i*gap));
  }
  function sync(engine,dt) {
    const grouped=new Map(),active=new Set();
    for(const [id,e]of Object.entries(engine.doc.edges))for(const end of ['source','target']) {
      const key=id+':'+end,node=e[end],other=e[end==='source'?'target':'source'];
      const base=G.angle(G.sub(engine.center(other),engine.center(node)));
      let p=engine.ports.get(key);
      if(!p)p={key,node,type:end,base,angle:base};
      else {p.angle=G.wrap(p.angle+G.wrap(base-p.base));p.base=base;p.node=node;p.type=end;}
      p.edge=id;p.bracket=null;
      engine.ports.set(key,p);active.add(key);
      if(!grouped.has(node))grouped.set(node,[]);grouped.get(node).push(p);
    }
    for(const key of engine.ports.keys())if(!active.has(key))engine.ports.delete(key);
    for(const ports of grouped.values()) {
      if(engine.doc.objects[ports[0].node].type==='group')continue;
      project(ports);const list=ordered(ports),forces=new Map(list.map(p=>[p.key,0]));
      const count=list.length===2?1:list.length;
      if(list.length>1)for(let i=0;i<count;i++) {
        const a=list[i],b=list[(i+1)%list.length],delta=G.wrap(b.angle-a.angle);
        if(Math.abs(Math.abs(delta)-Math.PI)<1e-7)continue;
        const sign=Math.sign(delta)||1;
        const f=a.type===b.type?.72*delta:-sign*.15/(Math.abs(delta)+.2)**2;
        forces.set(a.key,forces.get(a.key)+f);forces.set(b.key,forces.get(b.key)-f);
      }
      for(const p of list) {
        p.constrained=list.length>1 && engine.doc.settings.curves>0;
        if(!p.constrained){p.angle=p.base;continue;}
        const value=G.wrap(p.angle+dt*forces.get(p.key)*engine.doc.settings.curves-p.base);
        const offset=Math.sign(value)*Math.max(0,Math.abs(value)-.30*dt);
        p.angle=G.wrap(p.base+G.clamp(offset,-.7,.7));
      }
      project(list);
    }
    Brackets.sync(engine,grouped);
  }
  const pathPoint = p => p.map(x=>x.toFixed(3)).join(' ');
  function bezier(points) {
    return {
      points,
      d:points.length===3?`M ${pathPoint(points[0])} Q ${pathPoint(points[1])} ${pathPoint(points[2])}`:
        `M ${pathPoint(points[0])} C ${pathPoint(points[1])} ${pathPoint(points[2])} ${pathPoint(points[3])}`,
      at(t) {
        let row=points;
        while(row.length>1)row=row.slice(1).map((p,i)=>G.add(G.mul(row[i],1-t),G.mul(p,t)));
        return row[0];
      }
    };
  }
  function edge(engine,id) {
    const e=engine.doc.edges[id],a=engine.ports.get(id+':source'),b=engine.ports.get(id+':target');
    if(a.bracket||b.bracket)return bracketEdge(engine,e,a,b);
    const ac=engine.center(e.source),bc=engine.center(e.target),centerDelta=G.sub(bc,ac);
    const centerAngle=G.angle(centerDelta),centerLength=G.length(centerDelta);
    let p=engine.attachment(e.source,a.angle),q=engine.attachment(e.target,b.angle);
    if(!a.constrained&&!b.constrained)return bezier([p,G.mul(G.add(p,q),.5),q]);
    if(a.constrained!==b.constrained) {
      const forward=a.constrained,port=forward?a:b,fixedCenter=forward?ac:bc,freeCenter=forward?bc:ac;
      const natural=forward?centerAngle:centerAngle+Math.PI;
      const deviation=G.clamp(G.wrap(port.angle-natural),-.7,.7);
      // Determine the free attachment once from the shared anchor geometry.
      // Convex hull/ray intersections preserve the constrained port ordering.
      const guide=G.add(fixedCenter,G.mul(G.direction(natural+deviation),centerLength/(2*Math.cos(deviation))));
      const free=engine.attachment(forward?e.target:e.source,G.angle(G.sub(guide,freeCenter)));
      const fixed=forward?p:q,delta=G.sub(free,fixed),chord=G.angle(delta);
      const bend=G.clamp(G.wrap(port.angle-chord),-1.05,1.05);
      const control=G.add(fixed,G.mul(G.direction(chord+bend),G.length(delta)/(2*Math.cos(bend))));
      return forward?bezier([fixed,control,free]):bezier([free,control,fixed]);
    }
    const delta=G.sub(q,p),len=G.length(delta),theta=G.angle(delta);
    let da=G.clamp(G.wrap(a.angle-theta),-.85,.85);
    let db=G.clamp(G.wrap(b.angle+Math.PI-theta),-.85,.85);
    // This is continuous when either side is the smaller bend. The old either/or
    // branch changed the whole curve at that boundary, while endpoints barely moved.
    if(da*db>0){const common=Math.sign(da)*Math.min(Math.abs(da),Math.abs(db));da-=common;db-=common;}
    return bezier([p,G.add(p,G.mul(G.direction(theta+da),len*.36)),G.sub(q,G.mul(G.direction(theta+db),len*.36)),q]);
  }
  function bracketEdge(engine,e,a,b) {
    const p=a.bracket?.point||engine.attachment(e.source,a.angle),q=b.bracket?.point||engine.attachment(e.target,b.angle);
    const na=a.bracket?.normal||G.direction(a.angle),nb=b.bracket?.normal||G.direction(b.angle);
    if(a.constrained!==b.constrained) {
      const forward=a.constrained,fixed=forward?p:q,normal=forward?na:nb,freeId=forward?e.target:e.source;
      const delta=G.sub(engine.center(freeId),fixed),length=G.length(delta);
      const handle=Math.min(length*.8,length*length/(2*Math.max(1,G.dot(delta,normal))));
      const control=G.add(fixed,G.mul(normal,handle));
      const free=engine.attachment(freeId,G.angle(G.sub(control,engine.center(freeId))));
      return forward?bezier([fixed,control,free]):bezier([free,control,fixed]);
    }
    const handle=G.length(G.sub(q,p))*.34;
    return bezier([p,G.add(p,G.mul(na,handle)),G.add(q,G.mul(nb,handle)),q]);
  }
  return {ordered,project,sync,edge,bezier};
})();


export { Geometry, Model, GraphEngine, Curves, Brackets };
