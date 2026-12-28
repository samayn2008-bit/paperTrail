import { PerspectiveCamera, Vector3, Box3, MathUtils } from './vendor/three.module.min.js';

const clamp = MathUtils.clamp;
export class Orbit {
  constructor() {
    this.camera = new PerspectiveCamera(42, 1, .2, 10000);
    this.center = new Vector3();
    this.target = new Vector3();
    this.yaw = this.azimuth = .27;
    this.pitch = this.elevation = .23;
    this.distance = this.zoom = 225;
    this.bounds = new Box3();
    this.direction = new Vector3();
    this.update(1);
  }
  resize(width, height) {
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  setBounds(nodes) {
    this.bounds.setFromPoints(nodes.map(n => n.pos)).expandByScalar(12);
    this.max = Math.max(420, this.bounds.getSize(new Vector3()).length() * 4 / Math.min(1, this.camera.aspect));
    this.bounds.clampPoint(this.target, this.target);
  }
  fit(nodes, reset = false) {
    if (reset) { this.azimuth = .27; this.elevation = .23; }
    new Box3().setFromPoints(nodes.map(n => n.pos)).getCenter(this.target);
    // Use camera-space extents instead of a bounding sphere so tall crowns
    // fill the stage and still leave space for the root caption and legend.
    const right = new Vector3(Math.cos(this.azimuth),0,-Math.sin(this.azimuth));
    const forward = new Vector3().setFromSphericalCoords(1,Math.PI/2-this.elevation,this.azimuth);
    const up = new Vector3().crossVectors(forward,right);
    const slope = Math.tan(this.camera.fov*Math.PI/360);
    const delta = new Vector3();
    this.zoom = 115;
    for (const n of nodes) {
      delta.subVectors(n.pos,this.target);
      const horizontal = (Math.abs(delta.dot(right))+10)/(.90*this.camera.aspect);
      const vertical = (Math.abs(delta.dot(up))+10)/(delta.dot(up)<0 ? .68 : .86);
      this.zoom = Math.max(this.zoom,delta.dot(forward)+Math.max(horizontal,vertical)/slope);
    }
    this.target.addScaledVector(up,-.067*this.zoom*slope);
  }
  include(parent,added) {
    const previous=this.target.clone(), zoom=this.zoom;
    this.fit([parent,...added]);
    this.target.lerp(previous,.22);
    this.zoom=Math.max(zoom,this.zoom*1.12);
  }
  select(node) {
    this.target.lerp(node.pos,.54);
    this.zoom=Math.max(135/Math.min(1,this.camera.aspect),this.zoom*.89);
  }
  focus(node) {
    this.target.copy(node.pos);
    this.zoom = 128 / Math.min(1, this.camera.aspect);
  }
  dolly(factor) { this.zoom = clamp(this.zoom * factor, 25, this.max); }
  drag(dx, dy, pan) {
    if (!pan) {
      this.azimuth -= dx * .007;
      this.elevation = clamp(this.elevation + dy * .007, -1.48, 1.48);
      return;
    }
    const scale = this.distance * .77 / this.height;
    this.target.add(new Vector3(-dx, dy, 0).applyQuaternion(this.camera.quaternion).multiplyScalar(scale));
    this.bounds.clampPoint(this.target, this.target);
  }
  update(t) {
    if (t===1) this.center.copy(this.target);
    else this.center.lerp(this.target, t);
    this.distance += (this.zoom - this.distance) * t;
    this.yaw += (this.azimuth - this.yaw) * t;
    this.pitch += (this.elevation - this.pitch) * t;
    const c = Math.cos(this.pitch);
    this.direction.set(Math.sin(this.yaw)*c, Math.sin(this.pitch), Math.cos(this.yaw)*c);
    this.camera.position.copy(this.center).addScaledVector(this.direction, this.distance);
    this.camera.lookAt(this.center);
    this.camera.updateMatrixWorld();
    return this.center.distanceToSquared(this.target) > .0001 || Math.abs(this.zoom - this.distance) > .01 ||
      Math.abs(this.azimuth - this.yaw) + Math.abs(this.elevation - this.pitch) > .0001;
  }
}

export function gestures(canvas, orbit, invalidate, pick, select, hover, signal) {
  const points = new Map();
  let moved = false, pan = false, lastTap = 0, lastNode;
  const listen = (type, fn) => canvas.addEventListener(type, fn, { signal, passive:false });
  listen('contextmenu', e => e.preventDefault());
  listen('wheel', e => {
    e.preventDefault();
    orbit.dolly(Math.exp(clamp(e.deltaY * (e.ctrlKey ? .012 : .0016), -.45, .45)));
    invalidate();
  });
  listen('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    if (!points.size) {
      pan = e.button !== 0 || e.shiftKey || e.altKey;
      moved = pan;
    } else moved = true;
    points.set(e.pointerId, e);
    hover(null);
  });
  listen('pointermove', e => {
    const prev = points.get(e.pointerId);
    if (!prev) { if (!points.size) hover(pick(e)); return; }
    const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    points.set(e.pointerId, e);
    const other = [...points.values()].find(p => p.pointerId !== e.pointerId);
    if (other) {
      const gap = p => Math.max(1, Math.hypot(p.clientX-other.clientX, p.clientY-other.clientY));
      orbit.dolly(gap(prev)/gap(e));
      orbit.drag(dx/2, dy/2, true);
    } else orbit.drag(dx, dy, pan);
    invalidate();
  });
  listen('pointerup', e => {
    if (!points.delete(e.pointerId) || moved) return;
    const n = pick(e);
    if (!n) return;
    select(n);
    if (lastNode === n && e.timeStamp - lastTap < 360) { orbit.focus(n); invalidate(); }
    lastTap = e.timeStamp;
    lastNode = n;
  });
  listen('lostpointercapture', e => points.delete(e.pointerId));
  listen('pointerleave', () => hover(null));
  listen('keydown', e => {
    const keys = { ArrowLeft:[-30,0], ArrowRight:[30,0], ArrowUp:[0,-30], ArrowDown:[0,30] };
    if (Object.hasOwn(keys,e.key)) orbit.drag(...keys[e.key], e.shiftKey);
    else if (['+','=','-'].includes(e.key)) orbit.dolly(e.key === '-' ? 1.2 : .83);
    else return;
    e.preventDefault();
    invalidate();
  });
}
