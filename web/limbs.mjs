import * as T from './vendor/three.module.min.js';

export const clamp = x => Math.max(0,Math.min(1,x));
export const ease = x => x*x*(3-2*x);

// A path may reuse already grown portions. Schedule only its missing segments.
export function schedule(items, stems, now, reduced) {
  const wanted = new Set();
  let maxDepth = 0;
  for (const [node,item] of items) {
    if (item.leaving) {
      maxDepth = Math.max(maxDepth,node.depth);
      continue;
    }
    const parentReady = items.get(node.parent)?.ready;
    let ready = parentReady === undefined ? now : parentReady + 140;
    for (const part of item.parts || node.path) {
      wanted.add(part);
      let stem = stems.get(part);
      if (!stem || stem.leaving) {
        const start = Math.max(now,ready);
        const duration = reduced ? 0 : part.start>3 ? 330 : part.start>1 ? 155 : 235;
        stem = { part, start, end:start+duration, amount:stem?.amount || 0, initial:stem?.amount || 0,
          depth:node.depth, index:node.path.indexOf(part), tint:new T.Color(), current:new T.Color() };
        stems.set(part,stem);
      }
      ready = stem.end;
    }
    if (item.ready === undefined) item.ready = reduced ? now : Math.max(now,ready-40);
  }
  for (const [node,item] of items) {
    if (item.leaving && item.retire === undefined) item.retire = now+(reduced ? 0 : (maxDepth-node.depth)*300);
  }
  for (const [part,stem] of stems) {
    if (wanted.has(part) || stem.leaving) continue;
    stem.leaving = true;
    stem.initial = stem.amount;
    stem.start = now+(reduced ? 0 : (maxDepth-stem.depth)*300 + 125 + (stem.depth===1 ? 6-stem.index : 1-stem.index)*65);
    stem.end = stem.start+(reduced ? 0 : 155);
  }
}

export function advance(stem,now) {
  const t = stem.start === stem.end ? 1 : clamp((now-stem.start)/(stem.end-stem.start));
  stem.amount = stem.initial + ((stem.leaving ? 0 : 1)-stem.initial)*ease(t);
  return t<1;
}

// Frenet rings are cached per cubic. The vertex shader trims tubes at the
// advancing growth front without re-tessellating while the camera moves.
function rings(part,sides) {
  if (part.mesh?.sides === sides) return part.mesh;
  const points = part.points;
  const frames = part.curve.computeFrenetFrames(points.length-1,false);
  // Finish connected limbs with a small hemisphere to blend fork intersections.
  const cap = part.end>.64 ? 4 : 0;
  const count = (points.length+cap)*sides;
  const center = new Float32Array(count*3), offset = new Float32Array(count*3);
  const along = new Float32Array(count), indices = [];
  const normal = new T.Vector3();
  for (let i=0; i<points.length+cap; i++) {
    const row=Math.min(i,points.length-1);
    const t = row/(points.length-1);
    const rise = i>row ? (i-row)*Math.PI/(2*cap) : 0;
    const r = part.end+(part.start-part.end)*Math.pow(1-t,1.32);
    for (let j=0;j<sides;j++) {
      const a = j*2*Math.PI/sides, k = i*sides+j;
      normal.copy(frames.normals[row]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[row],Math.sin(a));
      points[row].toArray(center,3*k);
      normal.multiplyScalar(r*Math.cos(rise)).addScaledVector(frames.tangents[row],r*Math.sin(rise)).toArray(offset,3*k);
      along[k]=t;
      if (i) {
        const m = i*sides+(j+1)%sides;
        indices.push(k-sides,m-sides,k,m-sides,m,k);
      }
    }
  }
  part.mesh = {sides,center,offset,along,indices,count};
  return part.mesh;
}

export function tubes(stems, mobile) {
  const sides = mobile || stems.size>420 ? 5 : stems.size>120 ? 9 : 14;
  let count=0,indexCount=0;
  for (const {part} of stems.values()) {
    const mesh = rings(part,sides);
    count+=mesh.count;
    indexCount+=mesh.indices.length;
  }
  const geometry = new T.BufferGeometry();
  const center = new Float32Array(count*3), offset = new Float32Array(count*3);
  const along = new Float32Array(count), indices = new Uint32Array(indexCount);
  const style = new T.BufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
  let i=0,j=0;
  for (const stem of stems.values()) {
    const mesh = stem.part.mesh;
    center.set(mesh.center,3*i);
    offset.set(mesh.offset,3*i);
    along.set(mesh.along,i);
    for (const index of mesh.indices) indices[j++]=index+i;
    stem.first=i;
    stem.last=i+mesh.count;
    i+=mesh.count;
  }
  geometry.setIndex(new T.BufferAttribute(indices,1));
  geometry.setAttribute('position',new T.BufferAttribute(center,3));
  geometry.setAttribute('offset3',new T.BufferAttribute(offset,3));
  geometry.setAttribute('along',new T.BufferAttribute(along,1));
  geometry.setAttribute('tintGrowth',style);
  geometry.setAttribute('route',new T.BufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage));
  return geometry;
}

export function branchMesh() {
  const material = new T.ShaderMaterial({
    transparent:true, side:T.DoubleSide, depthWrite:true,
    uniforms:{wave:{value:2},clock:{value:0},focusDistance:{value:240}},
    vertexShader:`
      attribute vec3 offset3;
      attribute float along, route;
      attribute vec4 tintGrowth;
      varying vec3 tint, normalEye, eye;
      varying float reveal, pathCoord, taper, opacity;
      varying vec4 veinFrame;
      void main(){
        reveal = tintGrowth.a - along;
        float thickness = smoothstep(-.09,0.,reveal);
        normalEye=normalMatrix*normalize(offset3);
        tint=tintGrowth.rgb;
        veinFrame=vec4(offset3.xz,position.y,position.x);
        pathCoord=route;
        taper=along;
        opacity=mix(.78,1.,smoothstep(.35,1.65,length(offset3)));
        eye=(modelViewMatrix*vec4(position+offset3*thickness,1.)).xyz;
        gl_Position=projectionMatrix*vec4(eye,1.);
      }`,
    fragmentShader:`
      uniform float wave, clock, focusDistance;
      varying vec3 tint, normalEye, eye;
      varying float reveal, pathCoord, taper, opacity;
      varying vec4 veinFrame;
      void main(){
        if(reveal < 0.) discard;
        vec3 n=normalize(normalEye), v=normalize(-eye);
        vec3 l=normalize(vec3(-.51,.73,.64));
        float diffuse=.5+.5*dot(n,l);
        float satin=pow(max(0.,dot(n,normalize(v+l))),14.);
        float edge=pow(1.-clamp(abs(dot(n,v)),0.,1.),2.);
        float atmosphere=smoothstep(.9,1.62,-eye.z/focusDistance);
        vec3 color=tint*(.46+.62*diffuse+.21*edge+.15*taper);
        color+=mix(tint,vec3(.64,.72,1.),.23)*(.33*satin);
        float angle=atan(veinFrame.y,veinFrame.x+.00001);
        float phase=angle*4.+veinFrame.z*.115+sin(veinFrame.w*.3);
        float veins=pow(abs(cos(phase)),18.)*smoothstep(1.6,4.6,length(veinFrame.xy));
        color+=vec3(.93,.62,.24)*veins*(.55+.1*sin(clock+eye.y*.4));
        color+=tint*(.09+.14*edge);
        if(pathCoord>=0.){
          float front=1.-smoothstep(.0,.085,abs(wave-pathCoord));
          float lit=smoothstep(-.045,.055,wave-pathCoord);
          vec3 gold=mix(vec3(.96,.52,.14),vec3(1.,.78,.32),pathCoord);
          color=mix(color,gold*(.75+.34*diffuse+.025*sin(clock*1.2+pathCoord*5.)),lit);
          color+=vec3(.78,.62,.45)*front;
        }
        gl_FragColor=vec4(mix(color,vec3(.009,.017,.044),atmosphere*.43),opacity);
        #include <colorspace_fragment>
      }`
  });
  material.forceSinglePass = true;
  const mesh = new T.Mesh(new T.BufferGeometry(),material);
  mesh.frustumCulled=false;
  return mesh;
}

export function updateTubes(mesh,stems,dirty,mobile) {
  if (dirty) {
    mesh.geometry.dispose();
    mesh.geometry=tubes(stems,mobile);
  }
  const style = mesh.geometry.getAttribute('tintGrowth');
  const route = mesh.geometry.getAttribute('route');
  const along = mesh.geometry.getAttribute('along');
  let reroute=false;
  let changed = false;
  for (const stem of stems.values()) {
    if (dirty || stem.lastRoute!==stem.route) {
      const span=stem.route;
      for (let i=stem.first;i<stem.last;i++)
        route.setX(i,span ? span.start+(span.end-span.start)*along.getX(i) : -1);
      stem.lastRoute=span;
      reroute=true;
    }
    if (!dirty && !stem.changed) continue;
    const {r,g,b} = stem.current;
    for (let i=stem.first;i<stem.last;i++) style.setXYZW(i,r,g,b,stem.amount);
    stem.changed=false;
    changed=true;
  }
  if (changed) style.needsUpdate=true;
  if (reroute) route.needsUpdate=true;
}
