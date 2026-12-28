import { CubicBezierCurve3, Vector3 } from './vendor/three.module.min.js';

const up = new Vector3(0,1,0);
const golden = Math.PI * (3 - Math.sqrt(5));
const v = (x,y,z) => new Vector3(x,y,z);
const turn = (p,angle) => p.applyAxisAngle(up,angle);

// Junctions belong to geometry only. Sharing the same segment object lets the
// renderer grow and draw a common stem once, even for many descendant papers.
function limb(a,b,start,end,lean,phase) {
  const delta = b.clone().sub(a);
  const side = v(-delta.z,0,delta.x).normalize().multiplyScalar(Math.sin(phase)*delta.length()*.11);
  const c = a.clone().addScaledVector(delta,.29).add(lean).add(side);
  const d = b.clone().addScaledVector(delta,-.12).addScaledVector(side,-.45);
  c.y = a.y + delta.y*.52;
  d.y = b.y - delta.y*.47;
  // Shape depth independently of paper sites and the camera fit bounds.
  const lift = Math.sin(phase*1.7+.63)*Math.min(9,delta.length()*.23);
  c.z += lift;
  d.z += lift*.78;
  const curve = new CubicBezierCurve3(a,c,d,b);
  const points = curve.getPoints(start>1.2 ? 16 : 9);
  return { curve, points, start, end };
}

function shared(parent,key,create) {
  if (!parent.stems.has(key)) parent.stems.set(key,create());
  return parent.stems.get(key);
}

// Crown leaders split into four successive double forks on each side.
// Further pages turn into free depth around the vertical axis.
const crown = [
  [142,65,14], [111,80,-23], [139,73,-10], [107,91,19],
  [85,99,22], [53,112,-16], [77,112,-20], [26,124,16]
];
const roots = [
  [144,37,-9], [112,52,20], [140,48,20], [99,58,-19],
  [80,73,-14], [43,87,15], [72,86,12], [20,96,-22]
];

function leader(parent,dir,slot) {
  const page=Math.floor(slot/8), tier=Math.floor(slot%8/2);
  const warm=dir==='references', sign=warm ? -1 : 1;
  const angle=.27+page*golden;
  const side=(slot%4<2 ? 1 : -1)*sign;
  const local=(x,y,z)=>turn(v(x*side,y*sign,z*sign),angle);
  const trunk=shared(parent,dir+':trunk',()=>limb(parent.pos,
    warm ? v(-2,-12,1) : v(3,33,-2),warm ? 6.1 : 6.5,warm ? 5.4 : 5.2,
    v(warm ? 3 : -6,0,0),.32));
  const path=[trunk];
  const knot=j=>j<0 ? trunk.curve.v3 : local(
    (warm ? [21,30,32,24,19] : [13,25,29,22,15])[j],
    (warm ? 17+10*j : 44+10*j)+page*4+side*1.6,Math.sin(j+sign)*7+side*10);
  for (let j=0;j<=tier;j++) {
    const prev=path.at(-1).curve.v3;
    const stem=shared(parent,dir+':'+page+':'+side+':'+j,()=>{
      const end=knot(j);
      const piece=limb(prev,end,4.45-j*.82,3.63-j*.82,local(0,0,1),j+sign);
      const a=j ? knot(j-2) : parent.pos;
      piece.curve.v1.copy(prev).addScaledVector(end.clone().sub(a),.16);
      piece.curve.v2.copy(end).addScaledVector(knot(j+1).sub(prev),-.16);
      piece.points=piece.curve.getPoints(16);
      return piece;
    });
    path.push(stem);
  }
  const joint=path.at(-1).curve.v3;
  const fork=shared(parent,dir+':fork:'+page+':'+tier,()=>{
    const end=local([82,78,53,35][tier],(warm ? [24,35,52,61] : [53,65,82,91])[tier]+page*5,
      Math.cos(tier)*12+side*13);
    return limb(joint,end,3.05-tier*.43,1.56-tier*.18,local(-7,0,3),tier+sign);
  });
  path.push(fork);
  const [x,y,z]=(warm ? roots : crown)[slot%8];
  const tip=local(x+page*6+4*Math.sin(slot+sign),y+page*8+3*Math.cos(slot*2+sign),z);
  return {path,tip,heading:Math.atan2(tip.z,tip.x)};
}

function shoot(parent,dir,slot) {
  const sign = dir === 'citing' ? 1 : -1;
  const group = Math.floor(slot/4);
  const heading = parent.heading + sign*(.69+group*golden);
  const side = v(Math.cos(heading),0,Math.sin(heading));
  const crossing=sign*parent.pos.y<0;
  const width = crossing ? .5 : Math.max(.6,1.5/Math.sqrt(parent.depth));
  const stem = shared(parent,dir+group,()=>{
    const joint = parent.pos.clone().addScaledVector(side,11+group*2);
    // Crossing from a citation into its sources (or vice versa) must cross
    // the ground plane, even if the selected work is several levels up.
    joint.y = sign*(Math.max(0,sign*parent.pos.y)+15+group*3);
    if (!crossing) return limb(parent.pos,joint,width,width*.7,side.clone().multiplyScalar(-4),heading);
    // A traversal that reverses direction connects across the horizon. Arc
    // behind the trunk instead of drawing a forest of vertical pillars.
    joint.x*=.81;
    joint.z+=Math.cos(heading)*24;
    const bridge=limb(parent.pos,joint,width,width*.83,side.clone().multiplyScalar(15),heading);
    bridge.curve.v1.x*=.47;
    bridge.curve.v2.x*=.55;
    bridge.curve.v1.z-=32;
    bridge.curve.v2.z-=28;
    bridge.points=bridge.curve.getPoints(24);
    bridge.bridge=true;
    return bridge;
  });
  const a = heading + [-.98,.38,-.3,1.04][slot%4];
  const tip = stem.curve.v3.clone().addScaledVector(v(Math.cos(a),0,Math.sin(a)),21+slot%3*4);
  tip.y += sign*(13+[0,14,25,4][slot%4]+Math.sin(heading+slot)*3);
  return { path:[stem], tip, heading:a };
}

export function grow(parent,dir,slot,nodes) {
  const {path,tip,heading} = parent.depth ? shoot(parent,dir,slot) : leader(parent,dir,slot);
  const origin = path.at(-1).curve.v3;
  const pos = tip.clone();
  // Deterministic local search. Old tips and forks are never moved.
  for (let k=1; ; k++) {
    let clear = true;
    for (const other of nodes.values()) {
      if (other.pos.distanceToSquared(pos)<15*15) { clear=false; break; }
    }
    if (clear) break;
    const a = heading+k*golden;
    const r = 10+Math.sqrt(k)*5;
    pos.copy(tip).add(v(r*Math.cos(a),k*(dir === 'citing' ? 1.6 : -1.6),r*Math.sin(a)));
  }
  const width = Math.max(.45,1.36/Math.sqrt(parent.depth+1));
  const lean = origin.clone().sub(pos).multiplyScalar(.22);
  path.push(limb(origin,pos,width,width*.38,lean,heading+slot));
  return { pos, path, heading, slot };
}
