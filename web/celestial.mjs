import * as T from './vendor/three.module.min.js';

// Fixed samples in a thick spherical shell. Camera translation is attenuated
// independently of rotation, so the stars have parallax without following the tree.
export function starfield(count=7800) {
  let seed = 43131;
  const random = () => ((seed = Math.imul(1664525,seed)+1013904223 >>> 0)/4294967296);
  const positions = new Float32Array(count*3), traits = new Float32Array(count*3);
  for (let i=0;i<count;i++) {
    const angle = random()*Math.PI*2;
    const y = random()*2-1, radial = Math.sqrt(1-y*y), distance = 870+random()*2650;
    positions.set([Math.cos(angle)*radial*distance,y*distance,Math.sin(angle)*radial*distance],i*3);
    traits.set([random(),random(),random()],i*3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('traits',new T.BufferAttribute(traits,3));
  const material = new T.ShaderMaterial({
    uniforms:{clock:{value:0},density:{value:1}},
    transparent:true, blending:T.AdditiveBlending, depthWrite:false,depthTest:true,
    vertexShader:`
      uniform float clock, density;
      attribute vec3 traits;
      varying vec3 hue;
      varying float intensity, bright;
      void main() {
        vec3 p = mat3(viewMatrix)*(position-0.085*cameraPosition);
        gl_Position = projectionMatrix*vec4(p,1.);
        float power = pow(traits.x,4.);
        bright = smoothstep(.967,1.,traits.x);
        gl_PointSize = density * (1.15+1.55*power+7.*bright);
        hue = mix(vec3(.66,.78,1.),vec3(.975,.96,1.),traits.y);
        if (traits.y<.17) hue=vec3(.77,.68,1.);
        float sparkle = sin(clock*(.43+traits.z*.87)+traits.y*37.);
        intensity = (.20+.49*power)*(1.+.105*sparkle);
      }`,
    fragmentShader:`
      varying vec3 hue;
      varying float intensity, bright;
      void main(){
        float d = length(gl_PointCoord-.5)*2.;
        float core = 1.-smoothstep(.04,mix(1.,.27,bright),d);
        float halo = bright*.27*exp(-4.*d*d);
        gl_FragColor = vec4(hue,intensity*(core+halo));
      }`
  });
  const stars = new T.Points(geometry,material);
  stars.frustumCulled=false;
  stars.renderOrder=-10;
  // Transparent objects render after opaque orbs. Depth testing puts stars behind both.
  return stars;
}

export function orbMaterial() {
  return new T.ShaderMaterial({
    uniforms:{clock:{value:0},focusDistance:{value:240}},
    vertexShader:`
      varying vec3 tint, normalEye, viewDir;
      varying float depth, phase;
      void main() {
        vec4 center = instanceMatrix[3];
        vec4 eye = modelViewMatrix * instanceMatrix * vec4(position,1.);
        normalEye = normalMatrix*normal;
        viewDir = -eye.xyz;
        depth = -eye.z;
        phase = dot(center.xyz,vec3(.71,.43,.08));
        tint = instanceColor;
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float clock, focusDistance;
      varying vec3 tint, normalEye, viewDir;
      varying float depth, phase;
      void main() {
        vec3 n=normalize(normalEye), v=normalize(viewDir);
        vec3 light=normalize(vec3(-.51,.73,.64));
        float rim=pow(1.-clamp(dot(n,v),0.,1.),2.6);
        float key=max(dot(n,light),0.);
        float shine=pow(max(0.,dot(n,normalize(v+light))),24.);
        float ambient=.55+.024*sin(clock*.84+phase);
        vec3 body=tint*(ambient+.61*key+.11*n.y);
        body+=mix(tint,vec3(.98,.96,1.),.45)*(.52*rim+.56*shine);
        body+=.19*tint*pow(max(dot(n,v),0.),3.);
        float haze=smoothstep(.96,1.62,depth/focusDistance);
        gl_FragColor=vec4(mix(body,vec3(.018,.026,.067),haze*.38),1.);
        #include <colorspace_fragment>
      }`
  });
}

// Allocate a single root-to-tip coordinate across curves of unequal lengths.
export function lightPath(node) {
  const route=[];
  for (let current=node;current?.parent;current=current.parent) route.push(current.path);
  const parts=route.reverse().flat();
  const lengths=parts.map(part=>part.length ??= part.curve.getLength());
  const total=lengths.reduce((sum,x)=>sum+x,0);
  let position=0;
  return parts.map((part,i)=>{
    const start=position/total;
    position+=lengths[i];
    return {part,start,end:position/total};
  });
}
