import * as T from './vendor/three.module.min.js';

// Two shared, indexed sprays. One instance per visible spray, never added
// to the graph, hit targets, label candidates, or citation count.
function spray(warm) {
  let seed=warm ? 421 : 905;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const positions=[],other=[],corners=[],styles=[],indices=[],cuts=[];
  const up=warm ? -1 : 1;
  function quad(a,b,radius,type,shine) {
    const index=positions.length/3;
    const shade=random();
    for (const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      positions.push(a.x,a.y,a.z);
      other.push(b.x,b.y,b.z);
      corners.push(x,y);
      styles.push(radius,type,shine,shade);
    }
    indices.push(index,index+1,index+2,index,index+2,index+3);
  }
  const V=(x,y,z)=>new T.Vector3(x,y,z);
  function strand(origin,ray,depth) {
    const end=origin.clone().add(ray);
    const mid=origin.clone().lerp(end,.55);
    mid.y+=up*(random()-.68)*ray.length()*.44;
    mid.x+=ray.length()*(random()-.5)*.32;
    const curve=new T.QuadraticBezierCurve3(origin,mid,end);
    const count=depth ? 5 : 9;
    let p=origin;
    for (let i=1;i<=count;i++) {
      const t=i/count, next=curve.getPoint(t);
      quad(p,next,(depth ? .27 : .48)*(1-.62*t),0,warm ? (depth ? .42 : .69) : (depth ? .22 : .29));
      p=next;
    }
    if (depth===0) {
      for (let i=0;i<4;i++) {
        const a=random()*Math.PI*2;
        const r=5+random()*(warm ? 17 : 13);
        const shoot=V(Math.cos(a)*r,up*(3+random()*10),Math.sin(a)*r*.7).addScaledVector(ray,.18);
        strand(curve.getPoint(.26+.19*i),shoot,1);
      }
    } else if (!warm) {
      // Thin, pointed blades on an elliptical crown. A larger soft sprite
      // collects the reflected light behind each group at a distance.
      quad(end,end,13+random()*9,2,.036);
      for (let i=0;i<17;i++) {
        const a=random()*Math.PI*2, r=Math.sqrt(random())*11;
        const blade=curve.getPoint(.35+random()*.65).add(V(Math.cos(a)*r,Math.sin(a)*r*.63,random()*13-6.5));
        const dir=V(Math.cos(a)*.9,.32+random(),Math.sin(a)).normalize();
        quad(blade,blade.clone().add(dir),.75+random()*1.5,1,.085+random()*.28);
      }
    } else {
      for (let i=0;i<2;i++) {
        const a=random()*Math.PI*2;
        const tip=end.clone().add(V(10*Math.cos(a),-3-random()*6,6*Math.sin(a)));
        quad(end,tip,.19,0,.35);
      }
    }
  }
  for(let i=0;i<14;i++) {
    const a=i*2.39996;
    const r=(warm ? 17 : 19)+random()*23;
    strand(V(0,0,0),V(Math.cos(a)*r,up*((warm ? 4 : -5)+random()*(warm ? 16 : 24)),Math.sin(a)*r*.79),0);
    cuts.push(indices.length);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('other',new T.Float32BufferAttribute(other,3));
  geometry.setAttribute('corners',new T.Float32BufferAttribute(corners,2));
  geometry.setAttribute('styles',new T.Float32BufferAttribute(styles,4));
  geometry.setIndex(indices);
  geometry.userData.cuts=cuts;
  return geometry;
}

export function ornaments(warm) {
  const material=new T.ShaderMaterial({
    uniforms:{clock:{value:0},focusDistance:{value:300}},
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 other;
      attribute vec2 corners;
      attribute vec4 styles;
      uniform float clock, focusDistance;
      varying vec2 xy;
      varying vec3 pigment;
      varying float opacity,kind;
      void main(){
        vec4 a=modelViewMatrix*instanceMatrix*vec4(position,1.);
        vec4 b=modelViewMatrix*instanceMatrix*vec4(other,1.);
        vec2 axis=normalize(b.xy-a.xy+vec2(.0001,0.));
        vec2 normal2=vec2(-axis.y,axis.x);
        float scale=length(instanceMatrix[0].xyz);
        float radius=styles.x*scale;
        kind=styles.y;
        xy=corners;
        vec4 p=a;
        if(kind<.5) {
          p=mix(a,b,corners.x*.5+.5);
          p.xy+=normal2*corners.y*radius;
        } else if(kind<1.5) {
          p.xy+=radius*(axis*corners.x+normal2*corners.y*.4);
        } else {
          p.xy+=radius*corners;
        }
        float lod=smoothstep(65.,220.,-p.z);
        float twinkle=.9+.1*sin(clock*.8+styles.w*67.);
        float haze=1.-.5*smoothstep(1.,1.5,-p.z/focusDistance);
        opacity=styles.z*twinkle*haze*lod*smoothstep(.01,.35,scale);
        vec3 accent=instanceColor.r>instanceColor.b ? vec3(1.,.45,.17) : mix(vec3(.025,.13,1.),vec3(.01,.83,.59),styles.w);
        pigment=mix(instanceColor,accent,.29);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 xy;
      varying vec3 pigment;
      varying float opacity,kind;
      void main(){
        float alpha=1.;
        if(kind>1.5) alpha=pow(max(0.,1.-dot(xy,xy)),3.);
        else if(kind>.5) alpha=1.-smoothstep(.62,1.,abs(xy.y)+xy.x*xy.x);
        else alpha=1.-.45*abs(xy.y);
        gl_FragColor=vec4(pigment,alpha*opacity);
        #include <colorspace_fragment>
      }`
  });
  material.forceSinglePass=true;
  const mesh=new T.InstancedMesh(spray(warm),material,850);
  mesh.frustumCulled=false;
  mesh.setColorAt(0,new T.Color());
  mesh.renderOrder=1;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return mesh;
}

const matrix = new T.Matrix4(), color=new T.Color();
export function dress(mesh,items,warm,low,time,distance) {
  mesh.material.uniforms.clock.value=time;
  mesh.material.uniforms.focusDistance.value=distance;
  let count=0;
  const density=items.length>280 ? 1 : items.length>90 ? 3 : low ? 6 : 14;
  mesh.geometry.setDrawRange(0,mesh.geometry.userData.cuts[density-1]);
  for(const p of items) {
    const n=p.node;
    if (!p.terminal || !n.parent || (n.direction==='references')!==warm || p.leaving || !p.bloom) continue;
    if (density===1 && n.depth>1 && n.slot%2) continue;
    const scale=p.bloom*(n.depth===1 ? 1 : .55/Math.sqrt(n.depth-1));
    matrix.makeRotationY(n.heading+n.slot*1.827);
    matrix.scale(unit.setScalar(scale)).setPosition(n.pos);
    mesh.setMatrixAt(count,matrix);
    color.copy(p.tint).multiplyScalar(p.intensity*(warm ? .85 : .66));
    if (!warm) color.lerp(blue,.39+.31*Math.sin(n.slot*17.));
    mesh.setColorAt(count++,color);
    // Place smaller sprays on the same existing curve to avoid isolated
    // balls of foliage. They are decorative and have no independent IDs.
    if (n.depth===1 && n.slot<8 && density>=6 && p.parts?.length!==0) {
      const limb=n.path.at(-1);
      matrix.makeRotationY(n.heading+2.8).scale(unit.setScalar(scale*(warm ? .69 : .65)))
        .setPosition(limb.points[3]);
      mesh.setMatrixAt(count,matrix);
      mesh.setColorAt(count++,color.multiplyScalar(.56));
      if (n.slot%2===0) {
        const fork=n.path.at(-2);
        matrix.makeRotationY(n.heading).scale(unit.setScalar(scale*(warm ? .64 : .51)))
          .setPosition(fork.points[4]);
        mesh.setMatrixAt(count,matrix);
        mesh.setColorAt(count++,color);
      }
    }
  }
  mesh.count=count;
  mesh.instanceMatrix.needsUpdate=true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
}
const unit=new T.Vector3(),blue=new T.Color('#2457ea');
