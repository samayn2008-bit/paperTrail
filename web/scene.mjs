import { ornaments, dress } from './foliage.mjs';
import { starfield, orbMaterial, lightPath } from './celestial.mjs';
import { drawCaptions, reservedAreas } from './captions.mjs';
import { schedule, advance, branchMesh, updateTubes, clamp, ease } from './limbs.mjs';
import * as T from './vendor/three.module.min.js';
import { Orbit, gestures } from './camera.mjs';
import { nodeColor, size } from './network.mjs';

function renderer(canvas) {
  const context = canvas.getContext('webgl2', { alpha:true, antialias:true });
  if (!context) return null;
  const gl = new T.WebGLRenderer({ canvas, context, alpha:true, antialias:true });
  const scene = new T.Scene();
  const sky = starfield();
  const fine = new T.SphereGeometry(1,28,20), compact = new T.SphereGeometry(1,12,9);
  const spheres = new T.InstancedMesh(fine,orbMaterial(),1000);
  spheres.setColorAt(0,new T.Color());
  const leaves=ornaments(false), roots=ornaments(true);
  scene.add(sky,leaves,roots);
  spheres.frustumCulled = false;
  spheres.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const branches = branchMesh();
  scene.add(spheres,branches);
  const matrix = new T.Matrix4();
  return {
    resize(w,h,dpr) { sky.material.uniforms.density.value=dpr; gl.setPixelRatio(dpr); gl.setSize(w,h,false); },
    render(camera, items, stems, dirty, mobile, time, wave, distance, stars, foliage) {
      leaves.visible=roots.visible=foliage;
      if (foliage) {
        dress(leaves,items,false,mobile,time,distance);
        dress(roots,items,true,mobile,time,distance);
      }
      sky.visible=stars;
      sky.geometry.setDrawRange(0,mobile ? 3900 : 7800);
      sky.material.uniforms.clock.value=time;
      for (const mesh of [branches,spheres]) {
        mesh.material.uniforms.clock.value=time;
        mesh.material.uniforms.focusDistance.value=distance;
      }
      branches.material.uniforms.wave.value=wave;
      updateTubes(branches,stems,dirty,mobile);
      let i = 0;
      for (const item of items) {
        const r = item.radius;
        spheres.setMatrixAt(i, matrix.makeScale(r,r,r).setPosition(item.pos));
        spheres.setColorAt(i++, item.color);
      }
      spheres.geometry = mobile || items.length>180 ? compact : fine;
      spheres.count = i;
      spheres.instanceMatrix.needsUpdate = true;
      if (spheres.instanceColor) spheres.instanceColor.needsUpdate = true;
      gl.render(scene, camera);
    },
    dispose() {
      for(const mesh of [leaves,roots]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.dispose();
      }
      sky.geometry.dispose();
      sky.material.dispose();
      branches.geometry.dispose();
      branches.material.dispose();
      fine.dispose();
      compact.dispose();
      spheres.material.dispose();
      spheres.dispose();
      gl.dispose();
    }
  };
}

const tau = 2*Math.PI;

const point = new T.Vector3();

export function scene(host, select, signal) {
  const [base, surface, overlay] = host.querySelectorAll('canvas');
  const lines = base.getContext('2d');
  const labels = overlay.getContext('2d');
  const gpu = renderer(surface);
  const orbit = new Orbit();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const items = new Map(), stems = new Map();
  let dirty = true;
  const primary=new T.Color('#438bff'), secondary=new T.Color('#39d9c2');
  const copper=new T.Color('#c98555'), honey=new T.Color('#ffbf69');
  const pearl=new T.Color('#fff2d5'), gold=new T.Color('#ffe49a');
  let found=0, lastSearch, trails=[], route=[], ignition=0, idleTimer, obstacles=[];
  const captions = new Map();
  function recolor() {
    for (const stem of stems.values()) stem.rank = 0;
    for (const [node,item] of items) {
      if (item.leaving) continue;
      for (const part of item.parts) {
        const stem = stems.get(part);
        const rank = item.onPath ? 4 : node === hovered ? 3 : item.trail ? 2.5 : item.dim === 1 ? 2 : 1;
        if (stem.rank >= rank) continue;
        stem.rank = rank;
        const main = part.start>2;
        const warm = node.direction==='references';
        const base=part.start>5 ? copper : warm ? (main ? copper : honey) : (main ? primary : secondary);
        if (part.cluster && !stem.accent) stem.accent=new T.Color(part.cluster.accent);
        const accent = stem.accent ? .24 : main ? .06 : .32;
        stem.tint.copy(base).lerp(stem.accent || item.tint,part.start>5 ? .04 : accent)
          .multiplyScalar(rank===3 ? 1.8 : part.bridge ? .22 : rank===1 ? .52 : 1);
        if (rank===2.5) stem.tint.lerp(pearl,.32).multiplyScalar(1.3);
        if (rank===4 && !gpu) stem.tint.copy(gold);
        if (!stem.initialized) { stem.current.copy(stem.tint); stem.initialized=true; }
      }
    }
  }
  let w, h, frame, last = 0, active, hovered, settings, view, edges = [], hits = [];
  function invalidate() {
    clearTimeout(idleTimer);
    if (!frame && !signal.aborted) frame = requestAnimationFrame(draw);
  }
  function set(viewData, selected, path, options, loading) {
    const added = viewData.nodes.filter(n => !items.has(n) || items.get(n).leaving);
    if (options.search?.version!==lastSearch) {
      lastSearch=options.search?.version;
      found=performance.now();
    }
    const previous = view;
    view = viewData;
    const connected=path.size>0;
    const changed=active!==selected || (route.length>0)!==Boolean(connected && selected?.parent);
    const qualityChanged=settings?.quality!==options.quality ||
      (options.quality==='auto' && (previous?.nodes.length>200)!==(view.nodes.length>200));
    active = selected;
    settings = options;
    if (qualityChanged) { dirty=true; resize(true); }
    if (view.nodes.length && !options.through) orbit.setBounds(view.nodes);
    if (added.length && previous && !options.through && !options.search?.ranks.size) {
      if (view.nodes.every(n => n.depth<=1) && view.nodes.length<=17) orbit.fit(view.nodes);
      else if (added.some(n => n.parent===selected)) orbit.include(selected,added.filter(n=>n.parent===selected));
    }
    const now = performance.now();
    const keep = new Set(view.nodes);
    for (const [node, item] of items) {
      if (options.through && (!node.paper.year || node.paper.year>options.through)) {
        items.delete(node); dirty=true; continue;
      }
      if (!keep.has(node) && !item.leaving) { item.leaving = true; item.from = item.amount ?? 1; dirty = true; }
    }
    for (const node of view.nodes) {
      let item = items.get(node);
      if (!item || item.leaving) {
        dirty = true;
        item = { node, pos:node.pos, color:new T.Color(), highlight:0, amount:0, intensity:1 };
        items.set(node, item);
      }
      item.parts = node.parent && keep.has(node.parent) ? node.path : [];
      item.terminal = !node.children.some(n=>keep.has(n) && n.direction===node.direction);
      item.tint = new T.Color(nodeColor(node, options.group));
      item.onPath = path.has(node);
      item.loading = loading.has(node);
      item.scale = size(node, options.size);
      item.result=options.search?.ranks.get(node);
      item.trail=options.search?.trail.has(node);
      item.dim = options.search?.ranks.size ? (item.trail || item.onPath ? 1 : .42) : !view.matches.has(node) ? .32 : selected?.parent && connected && !item.onPath ? .36 : 1;
    }
    // A short sweep on visible, verified tree paths. Draw shared stems only
    // once and leave the gold selection shader in charge of the active path.
    trails=[];
    const seen=new Set();
    for (const node of options.search?.ranks.keys() || []) {
      if (!keep.has(node)) continue;
      for (const span of lightPath(node)) {
        if (seen.has(span.part)) continue;
        seen.add(span.part);
        trails.push(span);
      }
    }
    const before=stems.size;
    schedule(items,stems,now,reduced.matches);
    if (options.through) for (const [part,stem] of stems) {
      if (stem.leaving) { stems.delete(part); dirty=true; }
    }
    if (stems.size!==before) dirty=true;
    if (changed) {
      for (const span of route) {
        const stem=stems.get(span.part);
        if (stem) stem.route=null;
      }
      route=connected ? lightPath(active) : [];
      ignition=now;
    }
    for (const span of route) stems.get(span.part).route=span;
    obstacles=reservedAreas(host);
    edges = view.edges.filter(e=>e.secondary).map(e=>({a:items.get(e.from), b:items.get(e.to),search:options.search?.links.has(e.from.id+'>'+e.to.id)}));
    if (!keep.has(hovered)) hovered = null;
    recolor();
    invalidate();
  }
  function resize(force=false) {
    if (force!==true && w === host.clientWidth && h === host.clientHeight) return;
    obstacles=reservedAreas(host);
    w = Math.max(1,host.clientWidth);
    h = Math.max(1,host.clientHeight);
    const low=settings?.quality==='low', high=settings?.quality==='high';
    const ratio = Math.min(devicePixelRatio || 1,low ? 1 : high ? 2 : view?.nodes.length>200 ? 1.15 : w<700 ? 1.35 : 1.75);
    for (const ctx of [lines,labels]) {
      ctx.canvas.width = Math.round(w*ratio);
      ctx.canvas.height = Math.round(h*ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0);
    }
    gpu?.resize(w,h,ratio);
    orbit.resize(w,h);
    if (force===true) { invalidate(); return; }
    if (view?.nodes.length) {
      orbit.setBounds(view.nodes);
      if (view.nodes.length > 1) orbit.fit(view.nodes);
    } else {
      orbit.distance = orbit.zoom = 240 / Math.min(1, orbit.camera.aspect);
    }
    invalidate();
  }
  const observer = new ResizeObserver(()=>resize());
  observer.observe(host);
  const uiObserver=new ResizeObserver(()=>{obstacles=reservedAreas(host); invalidate();});
  if (host.parentElement) for (const ui of host.parentElement.children) if (ui!==host) uiObserver.observe(ui);
  host.parentElement?.addEventListener('animationend',()=>{obstacles=reservedAreas(host);invalidate();},{signal});
  resize();
  const project = (pos, out) => {
    point.copy(pos).project(orbit.camera);
    out.x = (point.x+1)*w/2;
    out.y = (1-point.y)*h/2;
    out.z = point.z;
    return point.z < 1 && point.z > -1;
  };

  function draw(now) {
    frame = 0;
    if (!view) return;
    const dt = Math.min(50, Math.max(1, now-last));
    last = now;
    const t = reduced.matches ? 1 : 1-Math.exp(-dt/110);
    let changing = orbit.update(t);
    const time=reduced.matches || settings.quality==='low' ? 0 : now/1000;
    const age=now-ignition;
    const wave=reduced.matches || !route.length ? 2 : Math.min(1.18,age/1050);
    const sweep=reduced.matches ? 1 : clamp((now-found)/1250);
    if (wave<1.18 || (settings.search?.ranks.size && sweep<1)) changing=true;
    lines.clearRect(0,0,w,h);
    labels.clearRect(0,0,w,h);
    hits = [];
    const focal = h * orbit.camera.projectionMatrix.elements[5] / 2;
    for (const [part,stem] of stems) {
      const before = stem.amount;
      if (advance(stem,reduced.matches ? stem.end : now)) changing = true;
      else if (stem.leaving) { stems.delete(part); dirty = true; continue; }
      stem.changed = before !== stem.amount;
      if (!stem.current.equals(stem.tint)) {
        stem.current.lerp(stem.tint,t);
        if (Math.abs(stem.current.r-stem.tint.r)+Math.abs(stem.current.g-stem.tint.g)+Math.abs(stem.current.b-stem.tint.b)<.004)
          stem.current.copy(stem.tint);
        stem.changed = changing = true;
      }
    }
    for (const [n,item] of items) {
      const elapsed = now-(item.leaving ? item.retire : item.ready);
      const progress = reduced.matches ? 1 : ease(clamp(elapsed/(item.leaving ? 165 : 290)));
      if (progress < 1) changing = true;
      else if (item.leaving) { items.delete(n); continue; }
      item.amount = item.leaving ? item.from*(1-progress) : progress;
      item.bloom = reduced.matches ? 1 : item.leaving ? item.amount : ease(clamp((elapsed-180)/480));
      if (item.terminal && settings.foliage && item.bloom<1) changing=true;
      if (!item.amount) continue;
      const target = n === active || n === hovered ? 1 : 0;
      item.highlight += (target-item.highlight)*t;
      item.intensity += (item.dim-item.intensity)*t;
      if (Math.abs(target-item.highlight)+Math.abs(item.dim-item.intensity) > .005) changing = true;
      item.radius = item.scale*item.amount;
      const arrival=active===n && wave<1.18 ? Math.max(0,1-Math.abs(wave-1)*7) : 0;
      item.flare = reduced.matches ? 0 : Math.max(arrival,Math.max(0,1-Math.abs(elapsed-310)/230));
      if (item.flare>0) changing=true;
      item.color.copy(item.tint).lerp(pearl,item.highlight*(n.parent ? .19 : .04))
        .multiplyScalar(item.intensity+.14*item.highlight+item.flare*.21);
      item.front = project(item.pos,item);
      if (!item.front) continue;
      const distance = point.subVectors(orbit.camera.position,item.pos).dot(orbit.direction);
      item.r = item.radius * focal / distance;
      if (item.x < -item.r || item.y < -item.r || item.x > w+item.r || item.y > h+item.r) continue;
      hits.push(item);
      if (item.loading && !reduced.matches) changing = true;
    }
    hits.sort((a,b) => b.z-a.z);
    horizon(lines,project,w,h,focal,orbit,time,settings.stars && settings.quality!=='low');
    drawCrossLinks(lines,edges,active);
    if (!gpu) fallbackBranches(lines,stems,project,focal,orbit);
    if (sweep<1) {
      lines.beginPath();
      const point={};
      for (const {part,start,end} of trails) {
        const stem=stems.get(part);
        if (!stem || stem.route || stem.leaving || sweep<=start) continue;
        const last=Math.min(stem.amount,(sweep-start)/(end-start))*(part.points.length-1);
        for (let i=0;i<=last;i++) {
          if (!project(part.points[i],point)) break;
          if (!i) lines.moveTo(point.x,point.y);
          else lines.lineTo(point.x,point.y);
        }
      }
      lines.strokeStyle='#b5fcff';
      lines.globalAlpha=.4*Math.sin(Math.PI*sweep);
      lines.lineWidth=6;
      lines.stroke();
      lines.globalAlpha=1;
    }
    if (route.length) pathGlow(lines,route,project,wave);
    const pulse=1+.075*Math.sin(time*1.62);
    for (const p of hits) {
      const strength = (!p.node.parent ? .7 : p.highlight>.2 ? .52 : p.node.depth===1 ? .24 : .09)+p.flare*.21;
      if (p.r<2 || (hits.length>300 && strength<.2)) continue;
      const radius = p.r*(strength>.3 ? 5 : 3.4);
      const glow = lines.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);
      glow.addColorStop(0,p.tint.getStyle());
      glow.addColorStop(.33,p.tint.getStyle());
      glow.addColorStop(1,'transparent');
      lines.globalAlpha = strength*p.intensity*(p.node===active ? pulse : 1);
      lines.fillStyle=glow;
      lines.beginPath(); lines.arc(p.x,p.y,radius,0,tau); lines.fill();
    }
    lines.globalAlpha = 1;
    if (gpu) {
      gpu.render(orbit.camera,hits,stems,dirty,settings.quality==='low' || (settings.quality!=='high' && w<700),time,wave,orbit.distance,settings.stars,settings.foliage);
      dirty=false;
    }
    else for (const p of hits) {
      if (!p.r) continue;
      const gradient = lines.createRadialGradient(p.x-p.r*.32,p.y-p.r*.4,0,p.x,p.y,p.r);
      gradient.addColorStop(0,'#fff');
      gradient.addColorStop(.34,p.color.getStyle());
      gradient.addColorStop(1,p.color.clone().multiplyScalar(.34).getStyle());
      lines.fillStyle = gradient;
      lines.beginPath(); lines.arc(p.x,p.y,p.r,0,tau); lines.fill();
    }
    drawDirections(labels,hits,project,active,hovered);
    drawRings(labels,hits,active,time);
    drawMatches(labels,hits,reduced.matches ? 1 : Math.min(1,(now-found)/900));
    const fading=drawCaptions(labels,hits,active,hovered,settings.labels,w,h,obstacles,captions,project,reduced.matches ? 1 : t);
    if (changing || fading) invalidate();
    else if (gpu && settings.quality!=='low' && !reduced.matches && !document.hidden)
      idleTimer=setTimeout(invalidate,w<600 || hits.length>240 ? 165 : 85);
  }

  gestures(overlay, orbit, invalidate, e => {
    const rect = overlay.getBoundingClientRect();
    for (let i=hits.length-1; i>=0; i--) {
      const p = hits[i];
      if (!p.leaving && Math.hypot(e.clientX-rect.left-p.x,e.clientY-rect.top-p.y) <= Math.max(9,p.r+3)) return p.node;
    }
  }, select, n => {
    if (hovered === n) return;
    hovered = n;
    recolor();
    overlay.classList.toggle('pointing',Boolean(n));
    invalidate();
  },signal);
  document.addEventListener?.('visibilitychange',invalidate,{signal});
  reduced.addEventListener?.('change',invalidate,{signal});
  signal.addEventListener('abort', () => {
    clearTimeout(idleTimer);
    observer.disconnect();
    uiObserver.disconnect();
    cancelAnimationFrame(frame);
    gpu?.dispose();
  },{once:true});
  return {
    set,
    overlays() { obstacles=reservedAreas(host); invalidate(); },
    cluster(nodes) { orbit.fit(nodes); invalidate(); },
    fit(reset = false) { orbit.fit(view.nodes,reset); invalidate(); },
    select(node) { orbit.select(node); invalidate(); },
    focus(node) { orbit.focus(node); invalidate(); },
    branch(node) {
      const branch = new Set([node]);
      for (const n of view.nodes) if (branch.has(n.parent)) branch.add(n);
      if (branch.size > 1) orbit.fit([...branch]);
      else orbit.focus(node);
      invalidate();
    },
    zoom(factor) { orbit.dolly(factor); invalidate(); }
  };
}

function arrow(ctx,x,y,dx,dy) {
  const length = Math.hypot(dx,dy);
  if (length<1) return;
  const a = 5*dx/length, b = 5*dy/length;
  ctx.moveTo(x-a-.66*b,y-b+.66*a);
  ctx.lineTo(x,y);
  ctx.lineTo(x-a+.66*b,y-b-.66*a);
}

function drawCrossLinks(ctx,edges,selected) {
  if (!edges.length) return;
  for (const related of [false,true]) {
    ctx.beginPath();
    ctx.strokeStyle = related ? '#ccb9ffc9' : '#b8aef73b';
    ctx.lineWidth = related ? 1.4 : 1;
    ctx.setLineDash([3,6]);
    const arrows = [];
    for (const {a,b,search} of edges) {
      if (Boolean(search || a.node===selected || b.node===selected)!==related || !a.front || !b.front || !a.amount || !b.amount) continue;
      const dx=b.x-a.x, dy=b.y-a.y;
      const x=(a.x+b.x)/2, y=(a.y+b.y)/2;
      ctx.moveTo(a.x,a.y);
      ctx.quadraticCurveTo(x-dy*.19,y+dx*.19,b.x,b.y);
      arrows.push([x-dy*.095,y+dx*.095,dx,dy]);
    }
    ctx.stroke(); ctx.setLineDash([]); ctx.beginPath();
    for (const [x,y,dx,dy] of arrows) arrow(ctx,x,y,dx,dy);
    ctx.stroke();
  }
}

function fallbackBranches(ctx,stems,project,focal,orbit) {
  ctx.lineCap='round';
  for (const {part,current,amount} of stems.values()) {
    if (!amount) continue;
    const {points,start,end} = part;
    const count=points.length-1;
    const a={}, b={};
    ctx.strokeStyle=current.getStyle();
    for (let i=0;i<count*amount;i++) {
      const tip = i+1>count*amount ? part.curve.getPoint(amount) : points[i+1];
      if (!project(points[i],a) || !project(tip,b)) continue;
      const depth = point.subVectors(orbit.camera.position,tip).dot(orbit.direction);
      ctx.lineWidth = Math.max(.6,2*focal*(start+(end-start)*i/count)/depth);
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
    }
  }
}

function drawDirections(ctx,hits,project,selected,hovered) {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#e3f1f7';
  ctx.beginPath();
  for (const p of hits) {
    const n = p.node;
    if (!n.parent || !p.parts.length || p.amount<.9 || (!(p.onPath || n===hovered) && (hits.length>32 || selected?.parent))) continue;
    const pts = n.path.at(-1).points;
    const a={}, b={};
    if (!project(pts[4],a) || !project(pts[6],b)) continue;
    const sign = n.direction==='citing' ? -1 : 1;
    if (Math.hypot(b.x-p.x,b.y-p.y)>p.r+3)
      arrow(ctx,(a.x+b.x)/2,(a.y+b.y)/2,sign*(b.x-a.x),sign*(b.y-a.y));
  }
  ctx.stroke();
}

function pathGlow(ctx,route,project,wave) {
  ctx.lineCap='round';
  ctx.beginPath();
  const p={};
  for (const {part,start,end} of route) {
    if (start>wave) break;
    let drawing=false;
    const count=part.points.length-1;
    for (let i=0;i<=count;i++) {
      if (start+(end-start)*i/count>wave) break;
      if (!project(part.points[i],p)) { drawing=false; continue; }
      if (!drawing) ctx.moveTo(p.x,p.y);
      else ctx.lineTo(p.x,p.y);
      drawing=true;
    }
  }
  ctx.strokeStyle='#ffe49a20';
  ctx.lineWidth=11;
  ctx.shadowColor='#ffbd61';
  ctx.shadowBlur=12;
  ctx.stroke();
  ctx.shadowBlur=0;
}

function drawRings(ctx,hits,active,time) {
  for (const p of hits) {
    const root=!p.node.parent;
    if (p.leaving || (!root && p.highlight<.02 && !p.loading)) continue;
    const pulse=p.node===active ? Math.sin(time*1.62) : 0;
    ctx.strokeStyle=p.loading ? '#4de0c1' : root ? '#ffcb78' : '#fff2d5';
    ctx.lineWidth=p.loading ? 2.3 : 1.2;
    ctx.globalAlpha=root || p.loading ? .92 : p.highlight*(.87+.11*pulse);
    ctx.beginPath();
    ctx.arc(p.x,p.y,p.r+4+6*(1-p.highlight)+pulse,time*4,time*4+(p.loading ? 4 : tau));
    ctx.stroke();
    if (root) {
      ctx.globalAlpha=.37;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r+11+pulse,0,tau); ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
}

// A translucent ground glow tracks the origin during orbit and pan. It never
// writes depth or intercepts a pointer. Motes are deliberately sub-pixel sized.
const origin=new T.Vector3();
function horizon(ctx,project,w,h,focal,orbit,time,motes) {
  if (!ctx.save) return;
  const p={};
  if (!project(origin,p)) return;
  const depth=point.copy(orbit.camera.position).dot(orbit.direction);
  const scale=Math.min(5,focal/depth);
  const extent=Math.min(w*1.25,scale*210);
  ctx.save();
  ctx.translate(p.x,p.y);
  for (const [width,height,color] of [[extent,extent*.22,'#d47f3218'],[extent,.07*extent,'#ffab511c'],[extent,2,'#ffda916e']]) {
    ctx.save();
    ctx.scale(width,height);
    const haze=ctx.createRadialGradient(0,0,0,0,0,1);
    haze.addColorStop(0,color); haze.addColorStop(1,'transparent');
    ctx.fillStyle=haze; ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  if (motes) {
    ctx.scale(scale,scale);
    for(let i=0;i<115;i++){
      const x=Math.sin(i*75.37)*164+Math.cos(time*.13+i)*1.7;
      const y=(i%2 ? -1 : 1)*(4+Math.pow(Math.sin(i*7.73),4)*99)+Math.sin(time*.22+i*2)*3;
      ctx.fillStyle=y>0?'#ffcb77':'#65ebfa';
      ctx.globalAlpha=.23+.15*Math.sin(i+time*.69);
      ctx.fillRect(x,y,.5,.5);
    }
  }
  ctx.restore();
}

function drawMatches(ctx,hits,phase) {
  ctx.strokeStyle='#d6faff';
  ctx.shadowColor='#72f6ff';
  ctx.shadowBlur=7;
  for (const p of hits) {
    if (!p.result || p.leaving || p.amount<.5) continue;
    const top=p.result<=3;
    ctx.globalAlpha=(top ? .96 : .74)*p.amount;
    ctx.lineWidth=top?2:1;
    ctx.beginPath();
    ctx.arc(p.x,p.y,p.r+8+(1-phase)*5,0,tau);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
  ctx.shadowBlur=0;
}
