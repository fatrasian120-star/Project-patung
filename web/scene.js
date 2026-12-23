import * as THREE from 'three';
import {GLTFLoader} from './vendor/GLTFLoader.js';

const W = 1080, H = 1920, FPS = 24, INK = '#1b1622';
const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; document.body.appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 400);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = k => { k = clamp(k); return k * k * k * (k * (k * 6 - 15) + 10); };
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });

// ------------------------------------------------------------------ karakter kit (kartu 2D, rig sama dengan kit: tulang, IK, urutan lapisan)
const ASSET = {};
const EXPR = ['smirk', 'sly', 'laugh', 'grin', 'shock', 'shout', 'rage', 'sad'];
async function loadRole(r) {
  if (ASSET[r]) return ASSET[r];
  const d = `assets/chars/${r}/`, meta = await (await fetch(d + 'meta.json')).json(), a = {meta, face: {}};
  for (const p of ['body', 'head']) a[p] = await img(d + p + '.png');
  if (meta.has_hat) a.hat = await img(d + 'hat.png');
  if (meta.has_tails) a.tails = await img(d + 'tails.png');
  for (const e of EXPR) for (const v of ['', '_t', '_b']) a.face[e + v] = await img(`${d}f_${e}${v}.png`);
  return ASSET[r] = a;
}
const PROP = {};
const PPU = 100, CX = 3.6, TOP = 4.6, CW = 720, CH = 1010;
function ik2(b, t, a, c, pole) {
  let dx = t[0] - b[0], dy = t[1] - b[1], L = Math.hypot(dx, dy) || 1e-6;
  const k = Math.min(Math.max(1, L / (a + c)), 1.12); a *= k; c *= k;
  if (L > a + c) { t = [b[0] + dx / L * (a + c), b[1] + dy / L * (a + c)]; L = a + c; dx = t[0] - b[0]; dy = t[1] - b[1]; }
  const al = Math.acos(clamp((a * a + L * L - c * c) / (2 * a * L), -1, 1)), ux = dx / L, uy = dy / L;
  const el = s => [b[0] + (ux * Math.cos(s * al) - uy * Math.sin(s * al)) * a, b[1] + (ux * Math.sin(s * al) + uy * Math.cos(s * al)) * a];
  const p = el(1), q = el(-1), dist = v => Math.hypot(v[0] - pole[0], v[1] - pole[1]);
  return [dist(p) < dist(q) ? p : q, t];
}
class Toon {
  constructor(a, h, seed) {
    this.a = a; this.seed = seed; this.u = h / 6.02;
    this.cv = document.createElement('canvas'); this.cv.width = CW; this.cv.height = CH; this.g = this.cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const F = a.meta.geom.feet, w = CW / PPU * this.u, hh = CH / PPU * this.u;
    const geo = new THREE.PlaneGeometry(w, hh); geo.translate(0, hh / 2 - (CH / PPU - TOP - F) * this.u, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({map: this.tex, transparent: true, alphaTest: 0.03, toneMapped: false, fog: false}));
    this.shadow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({map: this.tex, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide}));
    this.shadow.castShadow = true;
  }
  draw(P, t) {
    const g = this.g, a = this.a, m = a.meta, G = m.geom, F = G.feet, ph = this.seed * 1.37, fr = t * FPS;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, CW, CH); g.setTransform(PPU, 0, 0, PPU, CX * PPU, TOP * PPU);
    const lean = (P.lean || 0) + 1.1 * Math.sin(6.283 * fr / 71 + ph * 2.1) + .7 * Math.sin(6.283 * fr / 23 + ph * 1.3);
    const sq = (P.squash || 1) + .014 * Math.sin(6.283 * fr / 46 + ph), hop = P.hop || 0;
    const tilt = (P.tilt || 0) + 1.6 * Math.sin(6.283 * fr / 57 + ph * .7) + 1.1 * Math.sin(6.283 * fr / 19 + ph * .4);
    const dir = P.dir || 1, hips = G.hips, rad = Math.PI / 180;
    const bxf = p => { const x = (p[0] - hips[0]) / Math.sqrt(sq), y = (p[1] - hips[1]) * sq, c = Math.cos(lean * rad), s = Math.sin(lean * rad);
      return [hips[0] + x * c - y * s, hips[1] + x * s + y * c - hop]; };
    const up = p => [p[0], F - p[1]], dn = up;
    const onBody = fn => { g.save(); g.translate(hips[0], hips[1] - hop); g.rotate(lean * rad); g.scale(1 / Math.sqrt(sq), sq); g.translate(-hips[0], -hips[1]); fn(); g.restore(); };
    const B = m.body, bodyImg = im => g.drawImage(im, -B.w / 2, -B.oy, B.w, B.h);
    const noodle = (p0, p1, p2, r) => { const l0 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l1 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const d = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) || 1, tx = (p2[0] - p0[0]) / d, ty = (p2[1] - p0[1]) / d, k = Math.min(l0, l1) * .22;
      g.strokeStyle = INK; g.lineWidth = r * 2; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(...p0);
      g.bezierCurveTo(p0[0] + (p1[0] - p0[0]) * .33, p0[1] + (p1[1] - p0[1]) * .33, p1[0] - tx * k, p1[1] - ty * k, ...p1);
      g.bezierCurveTo(p1[0] + tx * k, p1[1] + ty * k, p2[0] + (p1[0] - p2[0]) * .33, p2[1] + (p1[1] - p2[1]) * .33, ...p2); g.stroke(); };
    const ell = (p, rx, ry) => { g.fillStyle = INK; g.beginPath(); g.ellipse(p[0], p[1], rx, ry, 0, 0, 6.29); g.fill(); };
    if (a.tails) onBody(() => bodyImg(a.tails));
    // kaki
    for (const [s, sg, key, hk] of [['L', -1, 'legL', 'hipL'], ['R', 1, 'legR', 'hipR']]) {
      const hp = up(bxf(G[hk])), rest = [up(G[hk])[0] + sg * .06, 0];
      let tg = P[key] ? [rest[0] + P[key][0], P[key][1]] : rest;
      const [kn, ft] = ik2(hp, tg, 1.17, 1.12, [hp[0] + dir * 1.2 + sg * .25, hp[1] - 1.1]);
      noodle(dn(hp), dn(kn), dn(ft), .078); const d_ = P.dir ? dir : sg; ell(dn([ft[0] + d_ * .1, ft[1] + .03]), .22, .085);
    }
    // lengan
    const arms = [];
    for (const [s, sg, sk] of [['L', -1, 'shL'], ['R', 1, 'shR']]) {
      const sh = up(bxf(G[sk])), v = P['a' + s] || [sg * .32, -1.35];
      const sway = P['a' + s] ? 0 : .05 * Math.sin(6.283 * fr / 33 + ph + sg);
      const [el, hd] = ik2(sh, [sh[0] + v[0] + sway, sh[1] + v[1]], .78, .72, [sh[0] + sg * (P['e' + s] ?? 1), sh[1] - .7 * (P['e' + s] ?? 1)]);
      arms.push({front: !!P['f' + s], sh: dn(sh), el: dn(el), hd: dn(hd), prop: P['p' + s]});
    }
    const arm = q => { noodle(q.sh, q.el, q.hd, .068); if (q.prop) this.prop(q.prop, q.hd, P); ell(q.hd, .14, .14); };
    arms.filter(q => !q.front).forEach(arm);
    onBody(() => bodyImg(a.body));
    arms.filter(q => q.front).forEach(arm);
    // kepala + wajah + topi
    const nk = bxf(G.neck);
    g.save(); g.translate(nk[0] + (P.hdx || 0), nk[1] + (P.hdy || 0)); g.rotate((tilt + lean * .5) * rad); g.translate(-G.neck[0], -G.neck[1]);
    const hc = m.head_c / 2; g.drawImage(a.head, -hc, -hc, m.head_c, m.head_c);
    let e = P.face || 'smirk', v = '';
    const blink = ((fr + this.seed * 29) % (58 + this.seed % 5 * 9)) < 3;
    if (P.talk && Math.floor(fr / 3 + this.seed) % 2) v = '_t'; else if (blink && !['laugh', 'grin'].includes(e)) v = '_b';
    g.drawImage(a.face[e + v], -hc, -hc, m.head_c, m.head_c);
    if (a.hat) { const h = m.hat, top = -1.05 * G.headk; g.save(); g.translate(0, top); g.rotate((P.hatTilt || 0) * rad - tilt * rad * .25); g.translate(0, -top - (P.hatLift || 0) - .03 * Math.max(0, Math.sin(6.283 * fr / 46 + ph - .9)));
      g.drawImage(a.hat, -h.w / 2, -h.cy, h.w, h.h); g.restore(); }
    g.restore();
    this.tex.needsUpdate = true;
  }
  prop(kind, p, P) {
    const g = this.g; g.save(); g.translate(...p);
    if (kind === 'shovel') {
      g.rotate((P.tool || 0) * Math.PI / 180); g.lineCap = 'round';
      const line = (w, c, y0, y1) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(0, y0); g.lineTo(0, y1); g.stroke(); };
      line(.19, INK, -.7, 1.25); line(.11, '#a8743e', -.7, 1.25); line(.19, INK, -.72, -.7); g.strokeStyle = INK; g.lineWidth = .08; g.beginPath(); g.moveTo(-.2, -.75); g.lineTo(.2, -.75); g.stroke();
      g.fillStyle = '#9aa4ac'; g.strokeStyle = INK; g.lineWidth = .08; g.beginPath(); g.moveTo(-.3, 1.2); g.lineTo(.3, 1.2); g.lineTo(.27, 1.7); g.quadraticCurveTo(0, 2.0, -.27, 1.7); g.closePath(); g.fill(); g.stroke();
    } else g.drawImage(PROP[kind], -.625, kind === 'coinbag' ? -.3 : -.75, 1.25, 1.25);
    g.restore();
  }
}

// ------------------------------------------------------------------ set, langit, cahaya
const SKY = {
  day: {top: '#2f74c8', hor: '#bfe0f2', cloud: '#ffffff', sun: '#fff0d4', si: 2.7, hemi: 1.15, hs: '#cfe4ff', hg: '#7a6240', tint: '#ffffff', fog: [30, 120]},
  gold: {top: '#3a6cab', hor: '#ffd9a0', cloud: '#fff0d8', sun: '#ffc880', si: 2.8, hemi: 1.0, hs: '#ffe2c0', hg: '#6a4a30', tint: '#fff1de', fog: [26, 110]},
  night: {top: '#07102a', hor: '#2c4470', cloud: '#415580', sun: '#8fb0ff', si: 1.0, hemi: .55, hs: '#6f8fd0', hg: '#1a1a2a', tint: '#c6cde8', fog: [16, 90]},
  indoor: {top: '#1a1420', hor: '#1a1420', cloud: '#1a1420', sun: '#ffe2b0', si: 2.3, hemi: 1.45, hs: '#fff0d8', hg: '#4a3426', tint: '#fff3e2', fog: [40, 200]},
  court: {top: '#20180f', hor: '#20180f', cloud: '#20180f', sun: '#fff2d8', si: 2.0, hemi: 1.1, hs: '#fff4e0', hg: '#5a4030', tint: '#fffaf0', fog: [40, 200]},
};
const skyMat = new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  uniforms: {top: {value: new THREE.Color()}, hor: {value: new THREE.Color()}, cloud: {value: new THREE.Color()}, t: {value: 0}, night: {value: 0}},
  vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 top,hor,cloud; uniform float t,night;
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float v=0.,a=.5; for(int k=0;k<5;k++){ v+=a*n(p); p*=2.03; a*=.5; } return v; }
  void main(){ float y=max(d.y,0.); vec3 c=mix(hor,top,pow(clamp(y*2.2,0.,1.),.7));
    vec2 uv=vec2(atan(d.x,-d.z)*3.2+t*.03, y*13.); float k=smoothstep(.46,.72,fbm(uv+fbm(uv*.7)))*smoothstep(.0,.05,y);
    c=mix(c,cloud,k*.9);
    if(night>.5){ vec2 s=floor(vec2(atan(d.x,-d.z),d.y)*220.); c+=step(.996,h(s))*(1.-k)*.8;
      float m=distance(normalize(d),normalize(vec3(.16,.24,-1.))); c=mix(c,vec3(.95,.96,.86),smoothstep(.034,.030,m)); c+=vec3(.12,.16,.26)*smoothstep(.16,.02,m); }
    gl_FragColor=vec4(c,1.); }`});
const loader = new GLTFLoader(), SETS = {};
function grassTufts() {
  const geo = new THREE.BufferGeometry(), v = [], col = [];
  for (let b = 0; b < 7; b++) { const a = b * 2.4, r = .045 * (b % 3), x = Math.cos(a) * r, z = Math.sin(a) * r, h = .11 + .08 * rnd(b), lx = Math.cos(a) * .05;
    v.push(x - .012, 0, z, x + .012, 0, z, x + lx, h, z); col.push(.07, .14, .025, .07, .14, .025, .42, .52, .12); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide}), 5200);
  const d = new THREE.Object3D(); let n = 0, i = 0;
  while (n < 5200) { i++; const x = (rnd(i) - .5) * 30, z = rnd(i + 9999) * 20 - 14;
    if (Math.abs(x) < 2.35 && Math.abs(z) < 1.35) continue; if (Math.abs(x) < 3.4 && z > 1.3 && z < 7 && rnd(i + 5) > .08) continue;
    d.position.set(x, 0, z); d.rotation.y = rnd(i + 3) * 6.28; d.scale.setScalar(.7 + rnd(i + 4) * .9); d.updateMatrix(); mesh.setMatrixAt(n++, d.matrix); }
  return mesh;
}
async function loadSet(name) {
  const gl = await loader.loadAsync(`assets/${name}.glb`), scene = new THREE.Scene(), root = gl.scene;
  root.traverse(o => { if (o.isMesh) { o.castShadow = !/tanah|lubang|lantai|halaman|bukit/.test(o.name); o.receiveShadow = true; o.material.side = THREE.DoubleSide; o.material.shadowSide = THREE.BackSide; if (o.material.map) o.material.map.anisotropy = 8; } });
  scene.add(root);
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .025;
  Object.assign(sun.shadow.camera, {left: -10, right: 10, top: 10, bottom: -10, far: 60});
  sun.position.set(-7, 11, 6); const hemi = new THREE.HemisphereLight(); scene.add(sun, hemi);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 24), skyMat); scene.add(sky);
  const lamp = new THREE.PointLight('#ffac48', 0, 12, 1.6); lamp.position.set(.12, 1.45, -1.1); scene.add(lamp);
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({length: 450}, (_, i) => (rnd(i) - .5) * (i % 3 === 1 ? 3.5 : 10)), 3)),
    new THREE.PointsMaterial({color: '#fff2c8', size: .022, transparent: true, opacity: .5})); dust.position.y = 2; scene.add(dust);
  const dirt = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.045, 0), new THREE.MeshStandardMaterial({color: '#6a4426'}), 40); dirt.frustumCulled = false; scene.add(dirt);
  const chars = new THREE.Group(); scene.add(chars);
  if (name === 'farm') scene.add(grassTufts());
  const node = n => root.getObjectByName(n);
  return SETS[name] = {scene, root, sun, hemi, lamp, dust, dirt, chars, node};
}

// ------------------------------------------------------------------ adegan
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (role, pos, h, seed, pose) => ({role, pos, h, seed, pose});
const dig = (phase, side) => t => { const k = (t * 1.5 + phase) % 1, d = k < .55 ? ease(k / .55) : 1 - ease((k - .55) / .45);
  return {aR: [side * lerp(.35, .1, d), lerp(-.2, -1.0, d)], aL: [side * .9 + .2, lerp(-.6, -1.2, d)], fR: 1, fL: 1, pR: 'shovel', tool: side * lerp(-55, -12, d), lean: side * lerp(-4, 13, d), squash: lerp(1.03, .95, d)}; };
const cheer = (seed, face) => t => ({face, aL: [-.75, .55 + .18 * Math.sin(t * 9 + seed)], aR: [.75, .55 + .18 * Math.cos(t * 9 + seed)], hop: .14 * Math.abs(Math.sin(t * 6 + seed)), talk: 1});
const watch = (seed, face) => t => ({face, hop: .03 * Math.abs(Math.sin(t * 3 + seed)), tilt: 6 * Math.sin(t * 1.3 + seed), aR: seed % 2 ? [.25, -.2 + .1 * Math.sin(t * 4)] : undefined, fR: seed % 2});
const CROWD = ['x3', 'x5', 'x6', 'x9', 'x11', 'x13', 'x31', 'x32', 'e4'];

// cam: [detik relatif 0..1, posisi, sasaran]
export const SCENES = [
  {id: 'gali', words: 11, set: 'farm', sky: 'gold', show: {tutup: 1, tenda: 0, loket: 0, gerobak: 1, lentera: 0},
    cam: [[0, V(3.3, 2.2, 3.4), V(1.2, .05, -.2)], [.18, V(3.2, 2.25, 3.55), V(1.15, .1, -.25)], [.6, V(.1, 3.6, 8.6), V(0, .65, -.6)], [1, V(-.1, 3.65, 8.3), V(0, .65, -.6)]],
    cast: [C('hand1', V(-1.2, 0, -1.25), 1.75, 1, (t, k) => k < .55 ? dig(0, 1)(t) : {face: 'shock', aL: [-.8, .35], aR: [.8, .35], hop: .3 * Math.max(0, Math.sin((k - .55) * 12)), hatLift: .35, pR: 'shovel', tool: -40}),
           C('hand2', V(1.3, 0, -1.25), 1.75, 2, (t, k) => k < .55 ? dig(.45, -1)(t) : {face: 'shock', aL: [-.55, .1], aR: [.9, .5], lean: 5, hatLift: .2})],
    dirt: (t, k) => k < .55},
  {id: 'patung', words: 10, set: 'farm', sky: 'day', show: {tutup: 0, tenda: 0, loket: 0, gerobak: 1, lentera: 0},
    cam: [[0, V(-3.0, 2.9, 3.6), V(-1.0, .1, -.1)], [.55, V(.8, 4.8, 5.2), V(.2, 0, -.2)], [1, V(.1, 6.4, 7.6), V(0, .25, -.5)]],
    cast: [C('hand1', V(-1.12, 0, -1.35), 1.7, 1, () => ({face: 'shock', aR: [.95, -.35], aL: [-.3, -.6]})), C('hand2', V(.05, 0, -1.6), 1.7, 2, () => ({face: 'shock', aL: [-.6, .4], aR: [.6, .4], hatLift: .12})),
           C('hand3', V(1.18, 0, -1.3), 1.72, 3, t => ({face: 'grin', aL: [.2, -.5], aR: [-.2, -.5], fL: 1, fR: 1, tilt: 6 * Math.sin(t * 2)}))]},
  {id: 'tenda', words: 12, set: 'farm', sky: 'day', show: {tutup: 0, tenda: 1, loket: 1, gerobak: 0, lentera: 0},
    cam: [[0, V(-1.2, 2.6, 9.8), V(.2, 1.25, 0)], [.35, V(-.6, 2.4, 9.0), V(.3, 1.2, 0)], [.8, V(.5, 2.1, 7.4), V(.8, 1.3, 1.1)], [1, V(.6, 2.05, 7.1), V(.82, 1.3, 1.1)]],
    cast: [C('hand3', V(.75, 0, 1.75), 1.72, 3, t => ({face: 'grin', talk: 1, aL: [-.95, .1 + .2 * Math.sin(t * 7)], aR: [.45, -.15], fR: 1, pR: 'coin', hop: .05 * Math.abs(Math.sin(t * 5))})),
           C('x5', V(-.95, 0, 2.0), 1.68, 4, t => ({face: 'shock', aR: [.9, -.45 + .08 * Math.sin(t * 6)], fR: 1, pR: 'coin', lean: 5}))]},
  {id: 'antre', words: 16, set: 'farm', sky: 'day', show: {tutup: 0, tenda: 1, loket: 0, gerobak: 0, lentera: 0},
    cam: [[0, V(3.4, 2.5, 8.6), V(.1, 1.0, .6)], [.5, V(.5, 4.3, 8.4), V(0, .7, 0)], [1, V(-.6, 5.6, 7.6), V(0, .1, -.1)]],
    cast: [...[[-2.0, -1.2], [-.95, -1.55], [.15, -1.3], [1.15, -1.6], [2.05, -1.15], [-2.45, .3], [2.5, .25]].map(([x, z], i) => C(CROWD[i], V(x, 0, z), 1.62 + .12 * rnd(i), i + 5, i % 3 ? watch(i, 'shock') : cheer(i, 'laugh'))),
           ...[[-2.25, 1.9], [-1.5, 2.5], [-.55, 1.95]].map(([x, z], i) => C(CROWD[7 + i] || 'x3', V(x, 0, z), 1.6, i + 14, watch(i + 1, i === 1 ? 'grin' : 'shock'))),
           C('hand3', V(1.7, 0, 2.0), 1.7, 3, t => ({face: 'laugh', aL: [-.8, .5], aR: [.5, -.3], fR: 1, pR: 'coinbag', hop: .08 * Math.abs(Math.sin(t * 6))}))]},
  {id: 'rahasia', words: 19, set: 'farm', sky: 'night', show: {tutup: 1, tenda: 0, loket: 0, gerobak: 1, lentera: 1},
    bury: k => ease((k - .42) / .5),
    cam: [[0, V(-4.3, 2.3, 4.6), V(-2.0, .9, -1.8)], [.3, V(-2.2, 2.4, 6.0), V(-.9, .85, -1.0)], [.62, V(.5, 3.9, 6.2), V(.2, .5, -.5)], [1, V(.3, 3.6, 6.7), V(.15, .7, -.6)]],
    cast: [C('he', V(-.75, 0, -1.3), 1.8, 7, (t, k) => k < .4 ? {face: 'sly', aL: [-.9, -.3], aR: [.35, -.35], fR: 1, tilt: -6, lean: -3} : k < .9 ? {...dig(0, 1)(t), face: 'sly'} : {face: 'sly', aR: [-.35, .35], fR: 1, tilt: 8}),
           C('hand3', V(1.0, 0, -1.3), 1.7, 3, (t, k) => k < .4 ? {face: 'shock', aL: [-.8, -.2], aR: [.3, -.5], tilt: 5 * Math.sin(t * 3)} : {...dig(.5, -1)(t), face: 'smirk'})],
    dirt: (t, k) => k > .42 && k < .9},
  {id: 'barnum', words: 11, set: 'farm', sky: 'gold', show: {tutup: 0, tenda: 1, loket: 0, gerobak: 0, lentera: 0},
    cam: [[0, V(-.25, 2.0, 7.6), V(-.5, 1.25, 1.2)], [.45, V(0, 2.05, 7.9), V(0, 1.2, 1.2)], [1, V(.1, 2.1, 8.2), V(.05, 1.2, 1.2)]],
    cast: [C('buyer', V(-.72, 0, 1.7), 1.82, 8, (t, k) => ({face: k < .7 ? 'grin' : 'shock', talk: k < .5, aR: [1.0, k < .7 ? -.25 : -.9], fR: 1, pR: 'coinbag', aL: [-.3, -.8], lean: k < .7 ? 4 : -5})),
           C('hand3', V(.82, 0, 1.6), 1.72, 3, (t, k) => k < .65 ? {face: 'smirk', aL: [.7, -.45], aR: [-.7, -.55], fL: 1, fR: 1} : {face: 'rage', talk: 1, aL: [-.9, .15 + .15 * Math.sin(t * 16)], aR: [.9, .15 - .15 * Math.sin(t * 16)], lean: -6 + 2 * Math.sin(t * 16)})]},
  {id: 'tiruan', words: 13, set: 'hall', sky: 'indoor', show: {},
    cam: [[0, V(-1.6, 1.7, 3.6), V(-.9, .95, -.7)], [.4, V(.2, 2.3, 6.6), V(0, 1.45, -1)], [1, V(.1, 2.5, 8.4), V(0, 1.85, -1.5)]],
    cast: [C('buyer', V(1.0, 0, .15), 1.8, 8, (t, k) => ({face: k < .45 ? 'sly' : 'laugh', talk: k > .45, aL: [-1.0, k < .45 ? -.6 : .3], aR: k < .45 ? [.3, -.6] : [.6, .7], hop: k > .45 ? .07 * Math.abs(Math.sin(t * 7)) : 0})),
           C('x9', V(-1.55, 0, -.1), 1.55, 9, (t) => ({face: 'smirk', aR: [.8, .1 + .2 * Math.sin(t * 12)], fR: 1}))]},
  {id: 'penonton', words: 8, set: 'hall', sky: 'indoor', show: {},
    cam: [[0, V(1.4, 2.0, 7.0), V(.2, 1.1, -.5)], [1, V(-.3, 3.3, 9.6), V(0, 1.1, -.4)]],
    cast: [...[[-1.6, .5], [-.8, .9], [0, .55], [.8, .95], [1.6, .55], [-1.15, 2.1], [-.4, 2.5], [.4, 2.1], [1.15, 2.55]].map(([x, z], i) => C(CROWD[i], V(x, 0, z), 1.5 + .12 * rnd(i + 2), i + 5, i % 2 ? watch(i, 'shock') : cheer(i, i % 4 ? 'laugh' : 'grin')))]},
  {id: 'sidang', words: 22, set: 'court', sky: 'court', show: {},
    cam: [[0, V(1.5, 2.1, 6.8), V(.8, 1.2, .1)], [.28, V(0, 2.5, 8.8), V(0, 1.45, 0)], [.55, V(0, 2.3, 3.0), V(0, 2.05, -2.7)], [.78, V(0, 2.35, 3.3), V(0, 2.05, -2.7)], [1, V(-.2, 2.25, 8.4), V(0, 1.35, 0)]],
    cast: [C('x13', V(0, .75, -2.75), 1.75, 4, (t, k) => ({face: k > .5 && k < .9 ? 'shout' : 'smirk', talk: k > .5 && k < .88, aR: [.55, (k > .55 && k < .6) || k > .86 ? -.85 : -.1], fR: 1})),
           C('buyer', V(-.92, 0, .2), 1.75, 8, (t, k) => k < .75 ? {face: 'smirk', aL: [.6, -.5], aR: [-.6, -.6], fL: 1, fR: 1} : {face: 'laugh', aL: [-.7, .6], aR: [.7, .6], hop: .1 * Math.abs(Math.sin(t * 7))}),
           C('hand3', V(.92, 0, .2), 1.7, 3, (t, k) => k < .75 ? {face: 'rage', talk: k < .3, aL: [-1.0, -.1 + .2 * Math.sin(t * 14)], aR: [.4, -.9], lean: -7} : {face: 'sad', aL: [-.25, -1.35], aR: [.25, -1.35], squash: .94, tilt: 9})]},
  {id: 'penutup', words: 11, set: 'hall', sky: 'indoor', show: {},
    cam: [[0, V(-.2, 2.1, 7.6), V(0, 1.3, -.4)], [.6, V(.35, 1.9, 5.6), V(.35, 1.35, .2)], [1, V(.4, 1.85, 5.3), V(.4, 1.37, .2)]],
    cast: [C('he', V(.75, 0, .75), 1.8, 7, (t, k) => ({face: k < .55 ? 'sly' : 'laugh', aR: [.55, .05 + .08 * Math.sin(t * 8)], fR: 1, pR: 'coinbag', aL: [-.3, -.9], tilt: k < .55 ? -7 : 5})),
           C('x3', V(-1.3, 0, .2), 1.6, 5, watch(1, 'shock')), C('x11', V(-.45, 0, -.15), 1.6, 6, watch(2, 'grin'))]},
];

let TIMES = null;   // [[mulai, selesai], ...]
const toons = new Map();
async function toon(sceneId, c, i) {
  const key = sceneId + ':' + i; let q = toons.get(key);
  if (!q) { q = new Toon(await loadRole(c.role), c.h, c.seed); toons.set(key, q); }
  return q;
}
function camAt(keys, k, p, l) {
  let i = 0; while (i < keys.length - 2 && k > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], u = ease((k - a[0]) / (b[0] - a[0]));
  p.lerpVectors(a[1], b[1], u); l.lerpVectors(a[2], b[2], u);
}
window.renderAt = async time => {
  let i = TIMES.findIndex(([a, b]) => time < b); if (i < 0) i = TIMES.length - 1;
  const S = SCENES[i], [a, b] = TIMES[i], t = time - a, k = clamp(t / (b - a)), set = SETS[S.set], sk = SKY[S.sky];
  for (const [n, v] of Object.entries(S.show)) set.node(n).visible = !!v;
  if (S.set === 'farm') {
    const cover = set.node('tutup'), bury = S.bury ? S.bury(k) : 1;
    cover.visible = S.bury ? bury > .01 : !!S.show.tutup; cover.scale.y = 1; cover.position.y = S.bury ? lerp(-.55, 0, bury) : 0;
    set.node('gerobak').position.x = S.id === 'rahasia' ? lerp(-3.6, -2.5, ease(k / .3)) : -2.5;
  }
  set.sun.color.set(sk.sun); set.sun.intensity = sk.si; set.hemi.color.set(sk.hs); set.hemi.groundColor.set(sk.hg); set.hemi.intensity = sk.hemi;
  set.scene.fog = new THREE.Fog(sk.hor, ...sk.fog);
  skyMat.uniforms.top.value.set(sk.top); skyMat.uniforms.hor.value.set(sk.hor); skyMat.uniforms.cloud.value.set(sk.cloud); skyMat.uniforms.t.value = time + i * 9; skyMat.uniforms.night.value = S.sky === 'night' ? 1 : 0;
  set.lamp.intensity = S.sky === 'night' ? 11 + Math.sin(time * 23) * .7 + Math.sin(time * 37) * .5 : 0;
  set.dust.position.x = Math.sin(time * .25) * .4; set.dust.position.y = 2 + (time * .05) % .5;
  const p = V(0, 0, 0), l = V(0, 0, 0); camAt(S.cam, k, p, l);
  p.x += .025 * Math.sin(time * 1.1); p.y += .018 * Math.sin(time * .83);
  camera.position.copy(p); camera.lookAt(l); camera.updateMatrixWorld();
  set.chars.clear();
  const sunYaw = Math.atan2(set.sun.position.x, set.sun.position.z);
  const t2 = Math.floor(time * 12) / 12 - a;    // pose ditahan 2 frame seperti animasi 2D
  for (let j = 0; j < S.cast.length; j++) {
    const c = S.cast[j], q = await toon(S.id, c, j);
    q.draw(c.pose(Math.max(0, t2), k), Math.max(0, t2));
    q.mesh.position.copy(c.pos); q.mesh.quaternion.copy(camera.quaternion); q.shadow.position.copy(c.pos); q.shadow.rotation.set(0, sunYaw, 0);
    q.mesh.material.color.set(sk.tint); set.chars.add(q.mesh, q.shadow);
  }
  const d = new THREE.Object3D(), on = S.dirt && S.dirt(t, k);
  for (let n = 0; n < 40; n++) {
    const who = n % 2, age = (t * 1.5 + who * .47 + rnd(n) * .14 + .45) % 1, c = S.cast[who];
    const sx = c ? c.pos.x + (who ? -.7 : .7) : 0;
    d.position.set(sx + (who ? -1 : 1) * (rnd(n + 3) - .5) * age, .1 + (2.4 + rnd(n + 1)) * age - 3.4 * age * age, -.95 + (rnd(n + 2) - .5) * .4 + age * .2);
    d.scale.setScalar(on ? .5 + rnd(n + 7) : 0); d.updateMatrix(); set.dirt.setMatrixAt(n, d.matrix);
  }
  set.dirt.instanceMatrix.needsUpdate = true;
  renderer.render(set.scene, camera);
  return renderer.domElement.toDataURL('image/jpeg', .93);
};
window.boot = async times => {
  TIMES = times;
  for (const k of ['coinbag', 'coin']) PROP[k] = await img(`assets/chars/prop_${k}.png`);
  for (const n of ['farm', 'hall', 'court']) await loadSet(n);
};
window.sceneWords = SCENES.map(s => ({id: s.id, words: s.words}));
window.ready = true;
