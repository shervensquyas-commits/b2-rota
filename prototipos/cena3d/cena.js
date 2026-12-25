import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import carB64 from './car.js';

const P = 26, ROAD = 8, LANE = 1.75, NEVOA = 0xe3daf9;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const back = t => { const c = 1.70158; return t <= 0 ? 0 : t >= 1 ? 1 : 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/* ---------- caminho ---------- */
function caminho() {
  const w = [[0, 3.1], [0, 2], [1, 2], [1, 1], [3, 1], [3, 0], [4, 0], [4, 2], [2.7, 2]].map(p => [p[0] * P, p[1] * P]);
  const pts = [], cantos = [], R = 5.2;
  for (let i = 0; i < w.length; i++) {
    if (!i || i === w.length - 1) { pts.push(w[i]); continue; }
    const a = w[i - 1], b = w[i], c = w[i + 1], n = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; };
    const u = n(a, b), v = n(b, c), dir = u[0] * v[1] - u[1] * v[0] > 0;
    // a faixa da direita corta por dentro ou por fora: raio no eixo da rua
    const p0 = [b[0] - u[0] * R, b[1] - u[1] * R], p2 = [b[0] + v[0] * R, b[1] + v[1] * R];
    for (let k = 0; k <= 14; k++) { const t = k / 14, m = 1 - t; pts.push([m * m * p0[0] + 2 * m * t * b[0] + t * t * p2[0], m * m * p0[1] + 2 * m * t * b[1] + t * t * p2[1]]); }
    cantos.push({ b, dir, i });
  }
  // reamostra e desloca para a faixa da direita
  let seg = [0]; for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = seg.at(-1), N = 520, eixo = [];
  let j = 0; for (let i = 0; i <= N; i++) { const s = tot * i / N; while (j < seg.length - 2 && seg[j + 1] < s) j++; const t = (s - seg[j]) / (seg[j + 1] - seg[j] || 1); eixo.push([mix(pts[j][0], pts[j + 1][0], t), mix(pts[j][1], pts[j + 1][1], t)]); }
  const faixa = eixo.map((p, i) => { const a = eixo[Math.max(0, i - 2)], b = eixo[Math.min(N, i + 2)], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return V(p[0] - (b[1] - a[1]) / d * LANE, 0, p[1] + (b[0] - a[0]) / d * LANE); });
  const cum = [0]; for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + faixa[i].distanceTo(faixa[i - 1]));
  const L = cum[N];
  const em = s => { s = clamp(s, 0, L); let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; cum[m] <= s ? a = m : b = m; } const t = (s - cum[a]) / (cum[b] - cum[a] || 1); return faixa[a].clone().lerp(faixa[b], t); };
  const rumo = s => em(s + .6).sub(em(s - .6)).setY(0).normalize();
  const perto = (x, z) => { let m = 1e9, k = 0; faixa.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < m) { m = d; k = i; } }); return cum[k]; };
  return { faixa, cum, L, em, rumo, perto, cantos: cantos.map(c => ({ s: perto(...c.b), dir: c.dir ? 'direita' : 'esquerda' })) };
}

/* ---------- cidade ---------- */
function rng(s) { return () => { s = (s * 16807) % 2147483647; return (s & 0xfffffff) / 0x10000000; }; }
function cidade(cena, U) {
  const nasce = m => { m.onBeforeCompile = sh => { sh.uniforms.uT = U.nasce; sh.uniforms.uC = U.centro; sh.vertexShader = 'uniform float uT;uniform vec2 uC;\n' + sh.vertexShader.replace('#include <project_vertex>', `
    vec4 wp4 = instanceMatrix * vec4(transformed, 1.0); vec3 o4 = instanceMatrix[3].xyz;
    float k4 = clamp(uT - distance(o4.xz, uC) * .016, 0., 1.); k4 = k4 <= 0. ? 0. : 1. + 2.7 * pow(k4 - 1., 3.) + 1.7 * pow(k4 - 1., 2.);
    wp4.y *= k4; vec4 mvPosition = modelViewMatrix * wp4; gl_Position = projectionMatrix * mvPosition;`); }; return m; };
  const q = {}; const poe = (k, x, y, z, sx, sy, sz, cor, ry = 0) => (q[k] ||= []).push([x, y, z, sx, sy, sz, cor, ry]);
  const PAR = [0xfff6ec, 0xe7d8ff, 0xffdcc6, 0xcdeedd, 0xffeeb5, 0xc9e0ff, 0xffd3df], TEL = [0xe0683a, 0xc94c2c, 0xee9350, 0x7a35e0, 0xd95b34], ARV = [0x58b368, 0x7bc950, 0x3f9d5f, 0xf2c14e];
  const lote = P - ROAD;
  for (let i = -4; i < 8; i++) for (let j = -3; j < 9; j++) {
    const cx = (i + .5) * P, cz = (j + .5) * P, r = rng(j >= 5 ? 77 + j * 131 : 1000 + i * 97 + j * 391 + 50000); r(); r();
    poe('caixa', cx, .09, cz, lote, .18, lote, 0xf3eefc); poe('caixa', cx, .13, cz, lote - 2.4, .2, lote - 2.4, 0xb9e09a);
    for (const lado of [-1, 1]) for (let k = -1; k <= 1; k++) {
      const x = cx + k * 5.1, z = cz + lado * 4.9, h = r() < .3 ? 4.3 : 2.5, w = 3.9, d = 3.7, c = PAR[r() * PAR.length | 0], f = lado * (d / 2);
      if (r() < .1) { poe('copa', x, 2.4, z, 1.9, 1.9, 1.9, ARV[r() * 4 | 0]); poe('caixa', x, .8, z, .32, 1.6, .32, 0x7a5236); continue; }
      poe('caixa', x, h / 2 + .2, z, w, h, d, c); poe('telha', x, h + .2 + .75, z, w * .82, 1.5, d * .82, TEL[r() * TEL.length | 0], Math.PI / 4);
      poe('caixa', x, .95, z + f, .85, 1.5, .1, 0x6b3a24);
      for (const jx of [-1.25, 1.25]) { poe('vidro', x + jx, 1.45, z + f, .8, .8, .1, 0x9fd4ff); if (h > 3) poe('vidro', x + jx, 3.3, z + f, .8, .8, .1, 0x9fd4ff); }
      if (h > 3) poe('vidro', x, 3.3, z + f, .8, .8, .1, 0x9fd4ff);
      if (r() < .55) { const tx = x + 2.5, tz = z + lado * 2.6, e = .75 + r() * .5; poe('copa', tx, 1.5 + e * .5, tz, e, e * 1.15, e, ARV[r() * 4 | 0]); poe('caixa', tx, .7, tz, .18, 1.4, .18, 0x7a5236); }
    }
    for (let k = -3; k <= 3; k++) { poe('traco', cx + k * 2.7, .03, j * P, 1.3, .03, .16, 0xffffff); poe('traco', i * P, .03, cz + k * 2.7, .16, .03, 1.3, 0xffffff); }
  }
  const G = { caixa: new T.BoxGeometry(1, 1, 1), vidro: new T.BoxGeometry(1, 1, 1), traco: new T.BoxGeometry(1, 1, 1), telha: new T.ConeGeometry(1, 1, 4, 1).toNonIndexed(), copa: new T.IcosahedronGeometry(1, 1) }; G.telha.computeVertexNormals();
  const o = new T.Object3D(), c = new T.Color();
  for (const k in q) {
    const m = nasce(k === 'vidro' ? new T.MeshStandardMaterial({ roughness: .15, metalness: .1 }) : new T.MeshLambertMaterial({ flatShading: k === 'copa' })), im = new T.InstancedMesh(G[k], m, q[k].length);
    q[k].forEach((v, i) => { o.position.set(v[0], v[1], v[2]); o.scale.set(v[3], v[4], v[5]); o.rotation.set(0, v[7], 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.set(v[6])); });
    im.frustumCulled = false; im.castShadow = k === 'caixa' || k === 'telha' || k === 'copa'; im.receiveShadow = k !== 'vidro'; cena.add(im);
  }
  const ch = new T.Mesh(new T.PlaneGeometry(900, 900), new T.MeshLambertMaterial({ color: 0xa79dc6 })); ch.rotation.x = -Math.PI / 2; ch.position.set(2 * P, 0, 2 * P); ch.receiveShadow = true; cena.add(ch);
}

/* ---------- mascote ---------- */
function tela(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
function mascote() {
  const M = (color, roughness = .35, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness }), roxo = M(0x5a1fc4), esc = M(0x24104f), br = M(0xf6f3fb, .28), lim = new T.MeshStandardMaterial({ color: 0xb6ef2b, emissive: 0x7fbf00, emissiveIntensity: .35, roughness: .4 });
  const add = (p, g, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; p.add(o); return o; };
  const S = new T.SphereGeometry(1, 28, 20), raiz = new T.Group(), corpo = new T.Group(), cab = new T.Group(); raiz.add(corpo);
  // frente = +z
  add(corpo, new T.CapsuleGeometry(.36, .34, 6, 18), roxo, 0, .92, 0, 1, 1, .85); add(corpo, new T.BoxGeometry(.05, .62, .03), lim, -.17, .98, .3); add(corpo, new T.BoxGeometry(.05, .62, .03), lim, .17, .98, .3);
  const mala = add(corpo, new T.BoxGeometry(.78, .78, .5), roxo, 0, 1.02, -.52); add(corpo, new T.BoxGeometry(.8, .07, .52), lim, 0, .76, -.52); add(corpo, new T.BoxGeometry(.8, .05, .52), lim, 0, 1.33, -.52);
  const logo = tela(256, 256, (c, w) => { c.clearRect(0, 0, w, w); c.font = '800 150px Poppins, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText('B2', w / 2, w / 2 + 8); });
  const lg = new T.Mesh(new T.PlaneGeometry(.6, .6), new T.MeshBasicMaterial({ map: logo, transparent: true })); lg.position.set(0, 1.05, -.775); lg.rotation.y = Math.PI; corpo.add(lg);
  cab.position.y = 1.45; corpo.add(cab);
  add(cab, S, br, 0, .5, 0, .68, .58, .6);
  const rosto = tela(512, 320, (c, w, h) => { c.fillStyle = '#0d0820'; c.fillRect(0, 0, w, h); c.strokeStyle = '#efe6ff'; c.lineWidth = 22; c.lineCap = 'round'; c.shadowColor = '#a66bff'; c.shadowBlur = 30; for (const x of [150, 362]) { c.beginPath(); c.arc(x, 165, 46, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); } c.lineWidth = 18; c.beginPath(); c.arc(256, 180, 42, Math.PI * .15, Math.PI * .85); c.stroke(); });
  const vis = new T.Mesh(new T.SphereGeometry(1, 32, 20, Math.PI * .5 - 1, 2, .98, 1.12), new T.MeshStandardMaterial({ map: rosto, emissiveMap: rosto, emissive: 0xffffff, emissiveIntensity: .9, roughness: .12 })); vis.scale.set(.7, .6, .64); vis.position.y = .48; vis.rotation.y = 0; cab.add(vis);
  add(cab, new T.SphereGeometry(1, 28, 12, 0, 6.3, 0, 1.25), roxo, 0, .57, -.02, .72, .6, .66); add(cab, new T.CylinderGeometry(.56, .56, .05, 28, 1, false, -Math.PI / 2, Math.PI), roxo, 0, .8, .3, 1, 1, .85); 
  const lb = new T.Mesh(new T.PlaneGeometry(.42, .42), lg.material); lb.position.set(0, 1.0, .545); lb.rotation.x = -.62; cab.add(lb);
  for (const s of [-1, 1]) { const f = add(cab, new T.CylinderGeometry(.24, .24, .2, 22), esc, s * .7, .48, 0); f.rotation.z = Math.PI / 2; const g = add(cab, new T.CylinderGeometry(.15, .15, .23, 20), lim, s * .71, .48, 0); g.rotation.z = Math.PI / 2; }
  const braco = s => { const b = new T.Group(); b.position.set(s * .4, 1.2, 0); add(b, new T.CapsuleGeometry(.12, .3, 4, 12), br, 0, -.24, 0); add(b, S, esc, 0, -.54, 0, .17, .17, .17); corpo.add(b); return b; };
  const be = braco(-1), bd = braco(1), pernas = new T.Group(); for (const s of [-1, 1]) { add(pernas, new T.CapsuleGeometry(.14, .22, 4, 12), br, s * .19, .4, 0); add(pernas, S, roxo, s * .2, .15, .08, .19, .15, .28); add(pernas, new T.BoxGeometry(.34, .06, .52), br, s * .2, .04, .08); } raiz.add(pernas);
  return { raiz, corpo, cab, be, bd, pernas };
}

/* ---------- carro ---------- */
async function carro() {
  const bin = Uint8Array.from(atob(carB64), c => c.charCodeAt(0)), dv = new DataView(bin.buffer), jl = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(bin.subarray(20, 20 + jl))), b0 = 28 + jl;
  const acc = i => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], A = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5122: Int16Array, 5120: Int8Array, 5121: Uint8Array }[a.componentType], sz = A.BYTES_PER_ELEMENT, st = v.byteStride || n * sz, off = b0 + (v.byteOffset || 0) + (a.byteOffset || 0), out = new A(a.count * n); for (let k = 0; k < a.count; k++) out.set(new A(bin.buffer.slice(off + k * st, off + k * st + n * sz)), k * n); return new T.BufferAttribute(out, n, !!a.normalized); };
  const pr = j.meshes[0].primitives[0], g = new T.BufferGeometry(); g.setAttribute('position', acc(pr.attributes.POSITION)); g.setAttribute('normal', acc(pr.attributes.NORMAL)); g.setAttribute('uv', acc(pr.attributes.TEXCOORD_0)); g.setIndex(acc(pr.indices));
  const tex = async (i, cor) => { const t = j.textures[i], im = j.images[t.extensions?.EXT_texture_webp?.source ?? t.source], v = j.bufferViews[im.bufferView], o = b0 + (v.byteOffset || 0), bm = await createImageBitmap(new Blob([bin.subarray(o, o + v.byteLength)], { type: im.mimeType })), x = new T.Texture(bm); x.flipY = false; x.wrapS = x.wrapT = T.RepeatWrapping; if (cor) x.colorSpace = T.SRGBColorSpace; x.anisotropy = 4; x.needsUpdate = true; return x; };
  const m = j.materials[0], p = m.pbrMetallicRoughness, mr = await tex(p.metallicRoughnessTexture.index), mat = new T.MeshStandardMaterial({ map: await tex(p.baseColorTexture.index, true), roughnessMap: mr, metalnessMap: mr, normalMap: m.normalTexture ? await tex(m.normalTexture.index) : null, metalness: p.metallicFactor ?? 1, roughness: p.roughnessFactor ?? 1, envMapIntensity: 1.1 });
  const mesh = new T.Mesh(g, mat); mesh.castShadow = true; const no = j.nodes[0]; if (no.rotation) mesh.quaternion.fromArray(no.rotation); if (no.scale) mesh.scale.fromArray(no.scale); mesh.updateMatrixWorld(true);
  const bx = new T.Box3().setFromObject(mesh), sz = bx.getSize(V()), e = 4.7 / Math.max(sz.x, sz.z), c = bx.getCenter(V()), gr = new T.Group(); mesh.position.set(-c.x, -bx.min.y, -c.z); gr.add(mesh); gr.scale.setScalar(e); if (sz.x > sz.z) gr.rotation.y = -Math.PI / 2; // frente = +z
  return { gr, mat, alt: sz.y * e };
}

/* ---------- cena ---------- */
function criar(host, op = {}) {
  const calmo = matchMedia('(prefers-reduced-motion: reduce)'), r = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: false });
  r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; r.domElement.setAttribute('aria-hidden', 'true'); host.appendChild(r.domElement);
  const cena = new T.Scene(), cam = new T.PerspectiveCamera(36, 1, .5, 600); cena.background = new T.Color(NEVOA); cena.fog = new T.Fog(NEVOA, 40, 150);
  const pm = new T.PMREMGenerator(r), sala = new RoomEnvironment(); cena.environment = pm.fromScene(sala, .04).texture; cena.environmentIntensity = .55; pm.dispose();
  cena.add(new T.HemisphereLight(0xffffff, 0xb49be8, 1.9)); const sol = new T.DirectionalLight(0xfff0d8, 2.5); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024); sol.shadow.bias = -.0006; sol.shadow.normalBias = .05; cena.add(sol, sol.target);
  const U = { nasce: { value: calmo.matches ? 9 : 0 }, centro: { value: new T.Vector2() }, t: { value: 0 }, feito: { value: 0 }, fim: { value: 1e4 }, forca: { value: 1 }, fogN: { value: 40 }, fogF: { value: 150 }, larg: { value: 1 }, perto: { value: 1 } };
  const C = caminho(); cidade(cena, U);

  // fita da rota
  const fg = new T.BufferGeometry(), ps = [], us = [], ix = []; C.faixa.forEach((p, i) => { const d = C.rumo(C.cum[i]); ps.push(p.x, .1, p.z, p.x, .1, p.z); us.push(-d.z, d.x, C.cum[i], -1, d.z, -d.x, C.cum[i], 1); if (i) { const a = i * 2 - 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
  fg.setAttribute('position', new T.Float32BufferAttribute(ps, 3)); fg.setAttribute('u', new T.Float32BufferAttribute(us, 4)); fg.setIndex(ix);
  const fita = new T.Mesh(fg, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...U, nev: { value: new T.Color(NEVOA) } }, vertexShader: 'attribute vec4 u;uniform float larg;varying vec2 k;varying float z;void main(){k=u.zw;vec3 p=position+vec3(u.x,0.,u.y)*larg;vec4 m=modelViewMatrix*vec4(p,1.);z=-m.z;gl_Position=projectionMatrix*m;}',
    fragmentShader: 'uniform float t,feito,fim,forca,fogN,fogF,larg;uniform vec3 nev;varying vec2 k;varying float z;void main(){float e=smoothstep(1.,.86,abs(k.y));float s=k.x;float q=fract((s-abs(k.y)*larg*.9)/(3.4*larg)-t*1.1);float c=smoothstep(.0,.04,q)*smoothstep(.34,.3,q);vec3 rox=mix(vec3(.17,.02,.62),vec3(.62,.36,1.),c);vec3 lim=vec3(.46,.86,.03);float d=step(s,feito);vec3 cor=mix(rox,lim,d);float a=e*mix(1.,.45,step(fim,s))*mix(1.,.8,d)*forca;float bri=exp(-abs(s-feito)*.5)*.5*(1.-d);cor+=bri;gl_FragColor=vec4(cor,a);\n#include <colorspace_fragment>\nfloat f=smoothstep(fogN,fogF,z);gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.89,.855,.976),f);}' })); fita.renderOrder = 1; fita.frustumCulled = false; cena.add(fita);

  // paradas
  const PAR = [{ n: 11, x: .62, z: 2 }, { n: 12, x: 1.62, z: 1 }, { n: 0, x: 2.55, z: 1, nova: true }, { n: 13, x: 3.55, z: 0 }, { n: 14, x: 3.4, z: 2 }].map(p => ({ ...p, s: C.perto(p.x * P, p.z * P + (p.n === 14 ? -LANE : LANE)), pop: 0, ok: false }));
  const pino = (txt, bg, fg) => tela(160, 200, (c) => { c.beginPath(); c.moveTo(80, 194); c.lineTo(52, 142); c.arc(80, 80, 66, 2.05, 1.09); c.lineTo(80, 194); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.arc(80, 80, 55, 0, 7); c.fillStyle = bg; c.fill(); c.fillStyle = fg; if (txt === 'ok') { c.strokeStyle = fg; c.lineWidth = 15; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(54, 82); c.lineTo(73, 101); c.lineTo(108, 62); c.stroke(); } else { c.font = '700 60px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 80, 84); } });
  PAR.forEach(p => { const sp = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false, fog: false })); sp.center.set(.5, .03); sp.renderOrder = 5; const q = C.em(p.s), d = C.rumo(p.s); sp.position.set(q.x - d.z * 2.6, .3, q.z + d.x * 2.6); cena.add(sp); p.sp = sp; });
  let vez = 0, dentro = op.nova === false; const ordem = () => PAR.filter(p => !p.nova || dentro);
  function pinta() { ordem().forEach((p, i) => { p.rot = String(11 + i); }); PAR.forEach(p => { const o = ordem().indexOf(p), feito = p.ok || (o >= 0 && o < vez), prox = o === vez, k = feito ? 'ok' : p.nova && !dentro ? '+' : p.rot, id = k + prox; if (p.id === id) return; if (p.id) p.pop = 0; p.id = id; p.sp.material.map?.dispose(); p.sp.material.map = pino(k, feito ? '#15803d' : k === '+' ? '#ff9a5c' : prox ? '#b6ef2b' : '#5b18c0', prox && !feito || k === '+' ? '#1b2500' : '#fff'); p.sp.material.needsUpdate = true; }); }
  pinta();

  // seta 3D da curva, farol do destino, anel do sinal
  const setaF = new T.Shape(); setaF.moveTo(-.9, -1); setaF.lineTo(.5, 0); setaF.lineTo(-.9, 1); setaF.lineTo(-.1, 1); setaF.lineTo(1.3, 0); setaF.lineTo(-.1, -1); const setaG = new T.ExtrudeGeometry(setaF, { depth: .3, bevelEnabled: true, bevelSize: .08, bevelThickness: .08, bevelSegments: 2 }); setaG.translate(0, 0, -.15);
  const setas = new T.Group(), setaM = new T.MeshStandardMaterial({ color: 0xb6ef2b, emissive: 0x8fcf06, emissiveIntensity: .55, roughness: .3 }); for (let i = 0; i < 3; i++) { const m = new T.Mesh(setaG, setaM); m.position.x = i * 1.75 - 1.75; m.castShadow = true; setas.add(m); } cena.add(setas);
  const farol = new T.Mesh(new T.CylinderGeometry(1.5, 1.5, 15, 28, 1, true), new T.ShaderMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.NormalBlending, uniforms: U, vertexShader: 'varying float y;void main(){y=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float t,perto;varying float y;void main(){float o=.55+.45*sin(y*26.-t*7.);gl_FragColor=vec4(.6,.92,.1,pow(1.-y,2.2)*(.22+.3*o)*perto);}' })); farol.position.y = 7.5; cena.add(farol);
  const anel = new T.Mesh(new T.CircleGeometry(1, 64), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: U.t, a: { value: 0 } }, vertexShader: 'varying vec2 k;void main(){k=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float t,a;varying vec2 k;void main(){float d=length(k);float b=smoothstep(1.,.97,d);float on=smoothstep(.12,0.,abs(d-fract(t*.45)));float bor=smoothstep(.93,.96,d);gl_FragColor=vec4(.93,.4,.05,b*(.16+.55*on*(1.-d)+.8*bor)*a);}' })); anel.rotation.x = -Math.PI / 2; anel.position.y = .16; anel.renderOrder = 2; cena.add(anel);

  // carro + mascote
  const veic = new T.Group(), caixaV = new T.Group(); veic.add(caixaV); cena.add(veic); const bot = mascote(); let car = null, holo = 0;
  const holoM = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: U.t, a: { value: 0 } }, vertexShader: 'varying vec3 n,v;varying float y;void main(){vec4 m=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-m.xyz);y=(modelMatrix*vec4(position,1.)).y;gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform float t,a;varying vec3 n,v;varying float y;void main(){float f=pow(1.-abs(dot(normalize(n),v)),1.6);float l=.5+.5*sin(y*34.-t*9.);gl_FragColor=vec4(mix(vec3(.42,.13,.84),vec3(1.,.55,.2),f),(.22+f*.9+l*.16)*a);}' }); let holoMesh = null;
  const pronto = carro().then(c => { car = c; caixaV.add(c.gr); holoMesh = new T.Mesh(c.gr.children[0].geometry, holoM); const o = c.gr.children[0]; holoMesh.position.copy(o.position); holoMesh.quaternion.copy(o.quaternion); holoMesh.scale.copy(o.scale); holoMesh.visible = false; c.gr.add(holoMesh); t0 = performance.now(); acorda(); }).catch(e => { console.warn('carro 3D', e); });
  cena.add(bot.raiz);
  // caixas de papelão
  const cxM = new T.MeshLambertMaterial({ color: 0xd9a066 }), fitaM = new T.MeshLambertMaterial({ color: 0x6b21d6 }), caixas = []; for (let i = 0; i < 6; i++) { const g = new T.Group(), a = new T.Mesh(new T.BoxGeometry(1, .72, .86), cxM), b = new T.Mesh(new T.BoxGeometry(1.01, .73, .2), fitaM); a.castShadow = true; g.add(a, b); g.visible = false; cena.add(g); caixas.push(g); }
  // poeira e festa
  const NP = 220, pp = new Float32Array(NP * 3), pr = Array.from({ length: NP }, () => [Math.random(), Math.random(), Math.random(), .3 + Math.random()]), pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pp, 3)); const po = new T.Points(pg, new T.PointsMaterial({ color: 0xffffff, size: .24, transparent: true, opacity: .85, fog: false, depthWrite: false, map: tela(32, 32, c => { const g = c.createRadialGradient(16, 16, 1, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); }) })); po.frustumCulled = false; cena.add(po);
  const NF = 150, festa = new T.InstancedMesh(new T.BoxGeometry(.2, .2, .06), new T.MeshLambertMaterial(), NF), fp = Array.from({ length: NF }, () => ({ p: V(), v: V(), r: Math.random() * 6 })); { const c = new T.Color(); fp.forEach((_, i) => festa.setColorAt(i, c.set([0xb6ef2b, 0x6b21d6, 0xffffff, 0xff9a5c][i % 4]))); } festa.visible = false; festa.frustumCulled = false; cena.add(festa); let festaT = -1;

  /* estado */
  let tl = op.tela || 'inicio', s = 0, vel = 0, av = 0, qtd = 2, espera = 0, chegou = false, previa = true, fracoT = 0, entregaT = -1, tick = 0, t0 = 0, corta = null, ang = 0, giro = 0, inc = 0, mx = 0, my = 0, ax = 0, ay = 0, vivo = true, raf = 0, ant = 0, ult = 0, tempo = 0;
  const alvo = () => ordem()[vez % ordem().length], ini = () => vez % ordem().length ? ordem()[vez % ordem().length - 1].s : 4;
  const vista = { p: V(), o: V(), f: 36, y: 0 }, de = { p: V(), o: V(), f: 36, y: 0 }; let tr = 1, trD = 1.7, mergulho = 0, suave = null;
  const noCarro = v => v === 'nav' || v === 'fraco' || v === 'porta' || v === 'rota';
  function posCarro(dt) {
    if (tl === 'inicio') { av = (av + 6.2 * dt) % P; veic.position.set(1.2 * P + av, 0, 6 * P + LANE); ang = Math.PI / 2; return; }
    const p = C.em(s), d = C.rumo(s), a = Math.atan2(d.x, d.z); let k = a - ang; k = Math.atan2(Math.sin(k), Math.cos(k)); giro = mix(giro, dt ? clamp(k * 6, -1, 1) : 0, .15); ang = a; veic.position.copy(p); 
  }
  function quer() {
    const c = veic.position, f = V(Math.sin(ang), 0, Math.cos(ang)), l = V(-f.z, 0, f.x), H = alt; // l = direita do carro
    if (tl === 'inicio') { const o = Math.sin(tempo * .22) * 1.4; return { p: c.clone().addScaledVector(f, 21).addScaledVector(l, -7.4 + o).setY(4.6 + Math.sin(tempo * .3) * .4), o: c.clone().addScaledVector(f, .4).setY(1.95), f: 33, y: .25, n: 26, z: 110 }; }
    if (tl === 'rota') { const g = Math.sin(tempo * .16) * .1 + .12, m = V(1.98 * P, 0, 1.38 * P); return { p: m.clone().add(V(Math.sin(g) * 235, 335, Math.cos(g) * 235)), o: m, f: 36, y: .235, n: 400, z: 900 }; }
    if (tl === 'porta') { const o = Math.sin(tempo * .3) * .9, e = entregaT >= 0 ? clamp(entregaT / 1.6) : 0; return { p: c.clone().addScaledVector(f, 22).addScaledVector(l, -5.4 + o + e * 1.2).setY(4.4 + e * 1.4), o: c.clone().addScaledVector(f, 2.4).addScaledVector(l, 2.05).setY(1.9), f: 32.5, y: .215, n: 28, z: 110 }; }
    const v = clamp(vel / 6); return { p: c.clone().addScaledVector(f, -11.5 - v * 1.5).setY(9 + v * .6), o: c.clone().addScaledVector(f, 4.6).setY(.6), f: 42 + v * 4, y: .43, n: 38, z: 120 };
  }
  let alt = 1;
  function ir(nova, imediato) {
    if (nova === tl && !imediato) return; const antes = tl; const longe = antes === 'inicio' || nova === 'inicio';
    de.p.copy(vista.p); de.o.copy(vista.o); de.f = vista.f; de.y = vista.y;
    const aplica = () => { tl = nova; espera = 0; chegou = false; entregaT = -1; festa.visible = festaT >= 0; vel = 0; if (nova === 'nav') s = ini(); if (nova === 'fraco') { s = mix(ini(), alvo().s, .22); fracoT = 0; } if (nova === 'porta') { s = alvo().s; chegou = true; } if (nova === 'rota') { s = ini(); PAR.forEach(p => { p.ok = false; }); } pinta(); posCarro(0); caixas.forEach(c => { c.visible = false; }); };
    if (imediato || calmo.matches) { aplica(); tr = 1; mergulho = 0; suave = null; acorda(); return; }
    if (longe) { mergulho = 1.15; corta = aplica; } else { aplica(); tr = 0; suave = null; }
    acorda();
  }
  function anda(dt) {
    U.fim.value = 1e4; U.forca.value = 1;
    if (tl === 'nav' || tl === 'fraco') {
      const f = alvo().s, a = ini(); let falta = f - s; U.fim.value = f;
      if (tl === 'fraco') { fracoT = (fracoT + dt) % 11; const fr = fracoT < 6.5; holo = mix(holo, fr ? 1 : 0, 1 - Math.exp(-dt * 6)); if (fr) { vel = 0; } else { vel = mix(vel, 4.5, .06); s = Math.min(f - 2, s + vel * dt); } if (fracoT < dt * 1.5) s = mix(a, f, .22); op.sinal?.(!fr); }
      else {
        holo = mix(holo, 0, .2); const cv = Math.min(1, ...C.cantos.map(c => Math.abs(c.s - s - 1) < 7 ? .55 + Math.abs(c.s - s - 1) * .064 : 1)); const q = falta < .05 ? 0 : Math.min(6.4 * cv, .5 + falta * 1.05); if (tr > .55) vel = mix(vel, q, 1 - Math.exp(-dt * 3)); s = Math.min(f, s + vel * dt); falta = f - s;
        if (falta < .12 && !chegou) { chegou = true; espera = 0; op.chegou?.(); } if (chegou && op.laco) { espera += dt; if (espera > 3) { chegou = false; tr = 0; de.p.copy(vista.p); de.o.copy(vista.o); de.f = vista.f; de.y = vista.y; s = a; vel = 0; suave = null; } }
      }
      const cn = C.cantos.find(c => c.s > s + 1.5 && c.s < f); op.passo?.({ total: Math.max(0, (f - s) * 8), curva: cn ? { m: (cn.s - s) * 8, dir: cn.dir, i: C.cantos.indexOf(cn) } : null, chegou });
      U.feito.value = s;
      if (cn) { const p = C.em(cn.s), d = C.rumo(cn.s + 6), d0 = C.rumo(cn.s - 7), perto = clamp(1 - (cn.s - s - 26) / 10) * clamp((cn.s - s - 1.5) / 3); setas.visible = perto > .02; setas.position.set(p.x + d0.x * 3.6, 3.4 + Math.sin(tempo * 3) * .2, p.z + d0.z * 3.6); setas.rotation.y = Math.atan2(-d.z, d.x); setas.scale.setScalar(back(perto) * .95); setas.children.forEach((m, i) => { m.position.y = Math.max(0, Math.sin(tempo * 6 - i * .9)) * .3; }); } else setas.visible = false;
    } else setas.visible = false;
    if (tl === 'rota') {
      holo = 0; const o = ordem();
      if (previa && tr > .7) { if (espera > 0) espera -= dt; else { const nx = o.find(p => !p.ok && o.indexOf(p) >= vez % o.length); const fim = nx ? nx.s : C.L; vel = mix(vel, 19, .08); s = Math.min(fim, s + vel * dt); if (s >= fim) { if (nx) { nx.ok = true; nx.pop = 0; pinta(); espera = .4; vel = 0; } else if (espera > -1.6) espera -= dt; else { s = ini(); espera = .8; vel = 0; PAR.forEach(p => { p.ok = false; }); pinta(); } } } }
      U.feito.value = s;
    }
    if (tl === 'inicio') { holo = 0; U.forca.value = 0; }
    if (tl === 'porta') { holo = 0; U.feito.value = s; U.fim.value = s; }
  }
  function boneco(dt) {
    const b = bot, fora = tl === 'porta', f = V(Math.sin(ang), 0, Math.cos(ang)), l = V(-f.z, 0, f.x), c = veic.position; b.pernas.visible = fora;
    const resp = Math.sin(tempo * 3) * .02; b.cab.rotation.set(Math.sin(tempo * 1.7) * .05, Math.sin(tempo * .9) * .22, Math.sin(tempo * 1.3) * .05); b.corpo.rotation.set(0, 0, 0); b.corpo.position.set(0, resp, 0); b.be.rotation.set(0, 0, -.35); b.bd.rotation.set(0, 0, .35);
    if (!fora) { const e = tl === 'rota' ? 1.5 : 1.12; b.raiz.position.copy(c).addScaledVector(f, -.25).setY(alt - .82 * e + caixaV.position.y); b.raiz.rotation.set(0, ang, 0); b.raiz.scale.setScalar(e); b.corpo.rotation.z = -giro * .28; b.corpo.rotation.x = clamp((6 - vel) * 0) ;
      if (tl === 'inicio') { b.bd.rotation.set(0, 0, 2.55 + Math.sin(tempo * 7) * .32); b.cab.rotation.y = -.35 + Math.sin(tempo * .9) * .14; }
      else if (chegou) { b.be.rotation.z = -2.7 + Math.sin(tempo * 9) * .2; b.bd.rotation.z = 2.7 - Math.sin(tempo * 9) * .2; b.corpo.position.y = Math.abs(Math.sin(tempo * 7)) * .14; }
      else if (tl === 'fraco' && holo > .5) { b.cab.rotation.y = Math.sin(tempo * 2.4) * .8; b.bd.rotation.set(-1.9, 0, .5); }
      else { b.be.rotation.set(-.9, 0, -.5); b.bd.rotation.set(-.9 - Math.abs(giro) * .6, 0, .5); b.cab.rotation.y = -giro * .5; }
    } else {
      const x = c.clone().addScaledVector(f, 4.3).addScaledVector(l, 2.5), e = 1.42, olha = Math.atan2(cam.position.x - x.x, cam.position.z - x.z); b.raiz.scale.setScalar(e); b.raiz.position.copy(x).setY(.2); b.raiz.rotation.set(0, olha + .1, 0);
      const base = x.clone().addScaledVector(f, .9).addScaledVector(l, -1.75), porta = x.clone().addScaledVector(l, 3.6).addScaledVector(f, -.6), k = entregaT;
      caixas.forEach((g, i) => { const on = i < qtd; g.alvo = mix(g.alvo || 0, on ? 1 : 0, 1 - Math.exp(-dt * 11)); g.visible = g.alvo > .02; g.scale.setScalar(back(clamp(g.alvo)) || .001); const lin = i % 2, alt2 = (i / 2 | 0), p0 = V(base.x, .56 + alt2 * .74 + (1 - g.alvo) * 2.2, base.z).addScaledVector(f, -lin * 1.08 + .1); const t = clamp((k - .15 - i * .16) / .75); g.position.lerpVectors(p0, V(porta.x, .56 + alt2 * .74, porta.z).addScaledVector(f, -lin * 1.08), ease(t)); g.position.y += Math.sin(t * Math.PI) * 2.3; g.rotation.set(0, ang + Math.PI / 2 + t * Math.PI * 2 + i * .12, 0); });
      if (k < 0) { b.bd.rotation.set(0, 0, 2.5 + Math.sin(tempo * 6) * .25); b.be.rotation.set(-.3, 0, -.5); } else { b.be.rotation.z = -2.75 + Math.sin(tempo * 10) * .15; b.bd.rotation.z = 2.75 - Math.sin(tempo * 10) * .15; b.raiz.position.y = .2 + Math.abs(Math.sin(k * 5.5)) * .55 * clamp(3 - k); b.raiz.rotation.y += ease(clamp((k - .7) / .8)) * Math.PI * 2; }
    }
  }
  function quadro(now) {
    raf = 0; if (!vivo) return; const dtR = ant ? (now - ant) / 1000 : .034; if (op.laco && dtR < .03) { acorda(); return; } ant = now; const dt = calmo.matches ? 0 : clamp(dtR, 0, .05); tempo += dt; U.t.value = tempo % 1000; alt = car ? car.alt : 1.6;
    if (car && U.nasce.value < 9) U.nasce.value += dt * 1.15;
    if (mergulho > 0) { mergulho -= dt; if (mergulho <= .55 && corta) { corta(); corta = null; tr = 1; suave = null; U.nasce.value = .35; } }
    anda(dt); posCarro(dt); U.centro.value.set(veic.position.x, veic.position.z);
    if (tl === 'rota') U.centro.value.set(2 * P, 1.2 * P);
    const q = quer(); ax = mix(ax, mx, .06); ay = mix(ay, my, .06);
    if (!suave) suave = { p: q.p.clone(), o: q.o.clone() }; const kk = calmo.matches || tl === 'inicio' ? 1 : 1 - Math.exp(-dt * 4.2); suave.p.lerp(q.p, kk); suave.o.lerp(q.o, tl === 'nav' ? 1 - Math.exp(-dt * 7) : kk);
    if (tr < 1) tr = Math.min(1, tr + dt / trD); const e = ease(tr); vista.p.lerpVectors(de.p, suave.p, e); vista.o.lerpVectors(de.o, suave.o, e); if (tr < 1) vista.p.y += Math.sin(e * Math.PI) * 9 * (tl === 'rota' ? 0 : 1); vista.f = mix(de.f, q.f, e); vista.y = mix(de.y, q.y, e);
    const D = vista.p.distanceTo(vista.o), pr2 = vista.p.clone().sub(vista.o); pr2.applyAxisAngle(V(0, 1, 0), -ax * .16); pr2.y += -ay * D * .06; cam.position.copy(vista.o).add(pr2); if (mergulho > 0) cam.position.y += Math.sin(clamp(mergulho > .55 ? (1.15 - mergulho) / .6 : mergulho / .55) * Math.PI / 2) * 13; cam.lookAt(vista.o); cam.fov = vista.f; const W = r.domElement.clientWidth || 390, Hh = r.domElement.clientHeight || 844; cam.setViewOffset(W, Hh, 0, Hh * (.5 - vista.y), W, Hh);
    const m = mergulho > 0 ? 1 - clamp(mergulho > .55 ? (mergulho - .55) / .6 : (.55 - mergulho) / .55) : 0, nn = tr < 1 && tl !== 'rota' ? Math.max(q.n, D * .8) : q.n, nz = tr < 1 ? Math.max(q.z, D * 2) : q.z; cena.fog.near = mix(nn, -30, m); cena.fog.far = mix(nz, 1.5, m); U.fogN.value = cena.fog.near; U.fogF.value = cena.fog.far; po.material.opacity = tl === 'rota' ? 0 : .85;
    // carroçaria: balanço, curva e escala na vista de cima
    const cE = tl === 'rota' ? 4.8 : 1; const esc = mix(veic.scale.x, cE, calmo.matches ? 1 : .09); veic.scale.setScalar(esc); veic.rotation.y = ang; caixaV.rotation.set(clamp((vel - (tick || vel)) * -.03, -.05, .05), 0, giro * .06); tick = mix(tick, vel, .1); caixaV.position.y = (tl === 'inicio' || vel > .3) ? Math.abs(Math.sin(tempo * 11)) * .035 : Math.sin(tempo * 14) * .008;
    boneco(dt); if (tl !== 'porta') { bot.raiz.position.y = (bot.raiz.position.y) * esc; bot.raiz.scale.multiplyScalar(esc / (tl === 'rota' ? 1.25 : 1)); }
    if (car) { const h = holo > .04; holoMesh.visible = h; holoM.uniforms.a.value = holo; car.mat.transparent = h; car.mat.opacity = 1 - holo * .72; bot.raiz.traverse(o => { if (o.material && 'opacity' in o.material && !o.material.map) { o.material.transparent = h; o.material.opacity = 1 - holo * .45; } }); }
    anel.visible = holo > .03; anel.position.x = veic.position.x; anel.position.z = veic.position.z; anel.material.uniforms.a.value = holo; anel.scale.setScalar(6.2 * back(clamp(holo)) + .01);
    const al = alvo(), pt = C.em(al.s); farol.position.set(pt.x, 7.5, pt.z); farol.visible = tl === 'nav' || tl === 'fraco'; U.perto.value = clamp((pt.distanceTo(veic.position) - 4) / 12, .12, 1); const fs = 1 + Math.sin(tempo * 3) * .06; farol.scale.set(fs, chegou ? mix(farol.scale.y, .001, .1) : 1, fs);
    U.larg.value = mix(U.larg.value, tl === 'rota' ? 3 : 1.05, .1);
    PAR.forEach(p => { p.pop = Math.min(1, p.pop + dt * 1.9 || 1); const ti = tl === 'rota', o = ordem().indexOf(p), on = ti || ((tl === 'nav' || tl === 'fraco') && p === al); p.sp.visible = on; const e2 = ti ? 17 : 3.6, bb = back(p.pop); p.sp.scale.set(e2 * .8 * bb, e2 * bb, 1); p.sp.position.y = (ti ? .3 : 3.6) + (1 - bb) * 6 + (p.nova && !dentro ? Math.abs(Math.sin(tempo * 3)) * 6 : !ti ? Math.sin(tempo * 2.5) * .25 : 0); });
    // poeira
    const cc = vista.o; for (let i = 0; i < NP; i++) { const a = pr[i], R = 34, wx = a[0] * R + tempo * a[3] * .5 + Math.sin(tempo * a[3] + i), wz = a[2] * R + tempo * .35, wy = a[1] * 11 + tempo * a[3] * -.45, md = (x, m2) => ((x % m2) + m2) % m2; pp[i * 3] = cc.x + md(wx - cc.x, R) - R / 2; pp[i * 3 + 1] = md(wy, 11) + .4; pp[i * 3 + 2] = cc.z + md(wz - cc.z, R) - R / 2; } pg.attributes.position.needsUpdate = true;
    if (tl === 'porta' && entregaT >= 0) { const a = entregaT; entregaT += dt; if (a < 1.05 && entregaT >= 1.05) { festaT = 0; festa.visible = true; fp.forEach(q2 => { q2.p.copy(bot.raiz.position).setY(1.6); q2.v.set((Math.random() - .5) * 13, 6 + Math.random() * 8, (Math.random() - .5) * 13); }); } if (a < 3 && entregaT >= 3) op.entregue?.(); }
    if (festaT >= 0) { festaT += dt; const o3 = new T.Object3D(); fp.forEach((q2, i) => { q2.v.y -= 13 * dt; q2.v.multiplyScalar(1 - dt * .9); q2.p.addScaledVector(q2.v, dt); if (q2.p.y < .3) { q2.p.y = .3; q2.v.set(0, 0, 0); } o3.position.copy(q2.p); o3.rotation.set(q2.r + festaT * 7, festaT * 5 + i, 0); o3.scale.setScalar(clamp((4 - festaT) * 1.5)); o3.updateMatrix(); festa.setMatrixAt(i, o3.matrix); }); festa.instanceMatrix.needsUpdate = true; if (festaT > 4) { festaT = -1; festa.visible = false; } }
    const foco = tl === 'rota' ? V(2 * P, 0, 1.2 * P) : veic.position, R = tl === 'rota' ? 110 : 27; if (sol.shadow.camera.right !== R) { Object.assign(sol.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 260 }); sol.shadow.camera.updateProjectionMatrix(); } const g = R * 2 / 1024, fx = Math.round(foco.x / g) * g, fz = Math.round(foco.z / g) * g; sol.target.position.set(fx, 0, fz); sol.position.set(fx - 46, 88, fz - 40); if (tl === 'porta') sol.position.set(fx + 30, 80, fz - 60);
    r.render(cena, cam); if (op.pediuFoto) { const f = op.pediuFoto; op.pediuFoto = null; try { f(r.domElement.toDataURL('image/jpeg', .8)); } catch { f(''); } }
    if (!calmo.matches || U.nasce.value < 9) acorda();
  }
  function acorda() { if (!raf && vivo && !document.hidden) raf = requestAnimationFrame(quadro); }
  function mede() { const w = host.clientWidth || 390, h = host.clientHeight || 844; r.setPixelRatio(Math.min(devicePixelRatio || 1, op.laco ? 1.25 : 1.75)); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); acorda(); }
  const ro = new ResizeObserver(mede); ro.observe(host); const vis = () => { ant = 0; acorda(); }; document.addEventListener('visibilitychange', vis); calmo.addEventListener?.('change', vis);
  const mv = e => { const b = host.getBoundingClientRect(); mx = clamp((e.clientX - b.left) / b.width * 2 - 1, -1, 1); my = clamp((e.clientY - b.top) / b.height * 2 - 1, -1, 1); }; const pai = host.parentElement || host; pai.addEventListener('pointermove', mv);
  mede(); ir(tl, true);
  return { ir, pronto, info: () => ({ tl, s, pos: veic.position.toArray(), cam: cam.position.toArray(), o: vista.o.toArray(), fog: [cena.fog.near, cena.fog.far], ang, tr, mergulho, L: C.L, cantos: C.cantos, par: PAR.map(p => p.s) }), get tela() { return tl; }, qtd(n) { qtd = n; }, previa(b) { previa = b; if (!b) { s = ini(); PAR.forEach(p => { p.ok = false; }); pinta(); } acorda(); }, encaixar() { dentro = true; s = ini(); espera = 1; PAR.forEach(p => { p.ok = false; }); pinta(); acorda(); }, entregar() { if (entregaT < 0) entregaT = 0; if (calmo.matches) op.entregue?.(); acorda(); }, proxima() { vez = (vez + 1) % ordem().length; pinta(); }, foto(f) { op.pediuFoto = f; acorda(); }, avanca(seg) { let n = performance.now(); for (let i = 0; i < seg * 25; i++) { ant = n; n += 40; cancelAnimationFrame(raf); raf = 0; if (i < seg * 25 - 1) { const rr = r.render; r.render = () => { }; quadro(n); r.render = rr; } else quadro(n); } },
    dispose() { vivo = false; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); pai.removeEventListener('pointermove', mv); r.dispose(); r.forceContextLoss(); r.domElement.remove(); } };
}
window.B2Cena = { criar };
