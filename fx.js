// חלקיקים: פיצוצים, עשן, ניצוצות ושובלים
import * as THREE from 'three';
import { getTextures } from './world.js';
export class FX {
  constructor(scene, max = 700) {
    this.max = max; this.p = []; this.scene = scene;
    const g = this.g = new THREE.BufferGeometry(); for (const [n, k] of [['position', 3], ['aC', 4], ['aS', 1]]) { const a = new THREE.BufferAttribute(new Float32Array(max * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
    const mk = (map, blending) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { map: { value: map }, h: { value: 800 } }, vertexShader: 'attribute vec4 aC; attribute float aS; varying vec4 vC; uniform float h; void main(){ vC=aC; vec4 m=modelViewMatrix*vec4(position,1.); gl_PointSize=min(420.,aS*h/-m.z); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec4 vC; uniform sampler2D map; void main(){ vec4 t=texture2D(map,gl_PointCoord); float q=length(gl_PointCoord-.5)*2.; float s=1.-smoothstep(0.,1.,q); gl_FragColor=vec4(vC.rgb*mix(t.rgb,vec3(1.),step(.93,vC.r)),vC.a*mix(t.a,s*mix(.6,1.,t.a),step(.93,vC.r))); }' });
    this.m = mk(getTextures().puff, THREE.NormalBlending); this.o = new THREE.Points(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = 8; scene.add(this.o); this.c = new THREE.Color();
  }
  add(x, y, z, vx, vy, vz, size, life, color, o = {}) { if (this.p.length >= this.max) this.p.shift(); this.p.push({ x, y, z, vx, vy, vz, size, life, max: life, color, grow: o.grow ?? 1.5, a: o.a ?? .9, drag: o.drag ?? 1, g: o.g ?? 0 }); }
  boom(x, y, z, s) {
    const R = () => Math.random() - .5, n = 26 + s * 6;
    for (let i = 0; i < n; i++) { const v = 5 * s; this.add(x + R() * s * 2, y, z + R() * s * 2, R() * v, Math.random() * v, R() * v, s * (1.6 + Math.random() * 2.2), 1.6 + Math.random() * 2.4, [0x2a2624, 0x46403b, 0x1c1a19][i % 3], { drag: 1.7, grow: 2.6, a: .5, g: -1.5 }); }
    for (let i = 0; i < n; i++) { const v = 7 * s; this.add(x, y, z, R() * v, Math.random() * v * .8, R() * v, s * (1.6 + Math.random() * 2.2), .5 + Math.random() * .8, [0xffd98a, 0xff9a2e, 0xff6a14][i % 3], { drag: 2.4, grow: 2 }); }
    for (let i = 0; i < 14; i++) this.add(x, y, z, R() * 26 * Math.sqrt(s), Math.random() * 22 * Math.sqrt(s), R() * 26 * Math.sqrt(s), .7 * Math.sqrt(s), 1.2 + Math.random(), 0xffc05a, { g: 14, drag: .3, grow: .6 });
  }
  update(dt, h) {
    this.m.uniforms.h.value = h; const P = this.g.attributes.position, C = this.g.attributes.aC, S = this.g.attributes.aS; let n = 0;
    this.p = this.p.filter(q => (q.life -= dt) > 0);
    for (const q of this.p) { const k = Math.max(0, 1 - q.drag * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const f = q.life / q.max; this.c.setHex(q.color, THREE.SRGBColorSpace); P.setXYZ(n, q.x, q.y, q.z); C.setXYZW(n, this.c.r ** .45, this.c.g ** .45, this.c.b ** .45, q.a * Math.min(1, f * 1.8)); S.setX(n, q.size * (1 + (q.grow - 1) * (1 - f))); n++; }
    this.g.setDrawRange(0, n); P.needsUpdate = C.needsUpdate = S.needsUpdate = true;
  }
}
