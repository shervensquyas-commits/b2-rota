// Carros 3D feitos em código (Three.js): carroçaria esculpida a partir do perfil lateral,
// com cantos arredondados, cintura, vidros embutidos, faróis e rodas de liga leve.
// Cinco tipos: hatch (padrão), sedan, SUV, picape e furgão. Frente para +x, chão em y=0.
import * as THREE from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// subdivide faces grandes (para a deformação ficar lisa) e junta vértices (normais suaves)
function smoothGeo(g: THREE.BufferGeometry, edge = 0.09) {
  let t: THREE.BufferGeometry = g.index ? g.toNonIndexed() : g;
  t.deleteAttribute('uv'); t.deleteAttribute('normal'); t.clearGroups();
  t = new TessellateModifier(edge, 14).modify(t);
  t.deleteAttribute('uv'); t.deleteAttribute('normal');
  return mergeVertices(t, 1e-4);
}

export type BodyType = 'hatch' | 'sedan' | 'suv' | 'picape' | 'furgao';
export const BODY_TYPES: { k: BodyType; l: string; ex: string }[] = [
  { k: 'hatch', l: 'Hatch', ex: 'Ka, Mobi, Onix, HB20, Gol' },
  { k: 'sedan', l: 'Sedan', ex: 'Prisma, Voyage, Cronos, Virtus' },
  { k: 'suv', l: 'SUV', ex: 'Duster, Creta, Renegade, T-Cross' },
  { k: 'picape', l: 'Picape', ex: 'Strada, Saveiro, Montana' },
  { k: 'furgao', l: 'Furgão', ex: 'Fiorino, Kangoo, Partner' },
];

const fold = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Tipo de carroçaria a partir do nome do modelo (ex.: "Fiat Strada" → picape). */
export function bodyFromModel(model?: string): BodyType {
  const m = fold(model || '');
  if (/fiorino|kangoo|partner|doblo|berlingo|expert|jumpy|ducato|sprinter|master|daily|van\b|furg/.test(m)) return 'furgao';
  if (/strada|saveiro|montana|toro|oroch|hilux|s10|ranger|amarok|frontier|l200|maverick|courier|picape|pick/.test(m)) return 'picape';
  if (/duster|creta|renegade|t-?cross|hr-?v|kicks|ecosport|tracker|compass|tiguan|captur|nivus|pulse|fastback|2008|3008|tucson|sportage|rav4|corolla cross|taos|commander|suv/.test(m)) return 'suv';
  if (/prisma|onix plus|voyage|virtus|cronos|logan|hb20s|versa|corolla|civic|city|siena|ka sedan|ka\+|cobalt|jetta|sentra|yaris sedan|fiesta sedan|sedan/.test(m)) return 'sedan';
  return 'hatch';
}

export const CAR_COLORS: { name: string; hex: string }[] = [
  { name: 'Prata', hex: '#b9bcc2' }, { name: 'Branco', hex: '#f1f2f4' }, { name: 'Preto', hex: '#17181c' }, { name: 'Cinza', hex: '#5d6168' },
  { name: 'Vermelho', hex: '#a3161c' }, { name: 'Azul', hex: '#1f4f8f' }, { name: 'Verde', hex: '#2f5d3a' }, { name: 'Bege', hex: '#c8b48e' },
];

export type CarFocus = null | 'pneus' | 'capo' | 'luzes' | 'tanque' | 'vidros' | 'traseira';
export interface Built { car: THREE.Group; paint: THREE.MeshPhysicalMaterial; parts: Record<string, THREE.Mesh[]>; hood: THREE.Group; engine: THREE.Group; hatch: THREE.Group; wheels: THREE.Group[] }

interface Spec {
  L: number; W: number; R: number; gc: number; xf: number; xr: number;
  hf: number; bh: number; bhRear: number; deck?: number; // nariz, cintura (frente/trás), tampa da mala (sedan)
  wf: number; rf: number; rr: number; wr: number; h: number; cw0: number; cw1: number; // estufa
  doors: 2 | 4; bed?: number; van?: boolean; rails?: boolean; cladding?: boolean;
}
const SPECS: Record<BodyType, Spec> = {
  hatch: { L: 3.9, W: 0.85, R: 0.3, gc: 0.19, xf: 1.22, xr: -1.27, hf: 0.8, bh: 0.95, bhRear: 0.98, wf: 0.72, rf: -0.02, rr: -1.42, wr: -1.84, h: 1.5, cw0: 0.77, cw1: 0.6, doors: 4 },
  sedan: { L: 4.35, W: 0.85, R: 0.31, gc: 0.19, xf: 1.36, xr: -1.3, hf: 0.79, bh: 0.95, bhRear: 1.0, deck: 1.02, wf: 0.86, rf: 0.08, rr: -0.92, wr: -1.5, h: 1.47, cw0: 0.77, cw1: 0.6, doors: 4 },
  suv: { L: 4.25, W: 0.9, R: 0.36, gc: 0.29, xf: 1.31, xr: -1.33, hf: 1.0, bh: 1.13, bhRear: 1.16, wf: 0.86, rf: 0.02, rr: -1.72, wr: -1.98, h: 1.7, cw0: 0.82, cw1: 0.68, doors: 4, rails: true, cladding: true },
  picape: { L: 4.45, W: 0.86, R: 0.32, gc: 0.24, xf: 1.47, xr: -1.32, hf: 0.84, bh: 1.0, bhRear: 1.0, wf: 0.98, rf: 0.22, rr: -0.42, wr: -0.52, h: 1.55, cw0: 0.78, cw1: 0.63, doors: 2, bed: -0.62 },
  furgao: { L: 4.4, W: 0.87, R: 0.31, gc: 0.22, xf: 1.36, xr: -1.26, hf: 0.82, bh: 0.99, bhRear: 1.0, wf: 0.82, rf: 0.05, rr: -2.12, wr: -2.16, h: 1.88, cw0: 0.82, cw1: 0.74, doors: 2, van: true },
};

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function softShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(20,10,40,0.55)'); gr.addColorStop(0.55, 'rgba(20,10,40,0.28)'); gr.addColorStop(1, 'rgba(20,10,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildCar(type: BodyType, color: string): Built {
  const S = SPECS[type] || SPECS.hatch;
  const car = new THREE.Group();
  const parts: Record<string, THREE.Mesh[]> = { pneus: [], capo: [], luzes: [], tanque: [], vidros: [], traseira: [] };
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.04 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.45, metalness: 0.3 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.85 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe6e9ef, metalness: 1, roughness: 0.12 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0d1422, metalness: 0.1, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, envMapIntensity: 0.7 });
  const sideGlass = glass.clone(); sideGlass.envMapIntensity = 0.3; sideGlass.color.set(0x0a0f1a);
  const headMat = new THREE.MeshPhysicalMaterial({ color: 0xf4f7ff, emissive: 0xdfe8ff, emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.05, clearcoat: 1 });
  const headHousing = new THREE.MeshPhysicalMaterial({ color: 0x23262d, metalness: 0.8, roughness: 0.2, clearcoat: 1 });
  const tailMat = new THREE.MeshPhysicalMaterial({ color: 0xb80f1c, emissive: 0x6a0610, emissiveIntensity: 0.7, roughness: 0.12, clearcoat: 1 });
  const add = (m: THREE.Mesh, name: string, part?: string) => { m.name = name; car.add(m); if (part) parts[part].push(m); return m; };

  // ---------- carroçaria baixa: perfil lateral extrudado com cantos boleados ----------
  const b = 0.1, bt = 0.15; // bevel no perfil e na largura
  const F = S.L / 2 - b, B = -S.L / 2 + b, gc = S.gc + b, Ra = S.R + 0.07 + b;
  const hf = S.hf - b, bh = S.bh - b, bhR = S.bhRear - b;
  const sh = new THREE.Shape();
  sh.moveTo(B + 0.28, gc);
  for (const xw of [S.xr, S.xf]) { sh.lineTo(xw - Ra, gc); sh.lineTo(xw - Ra, S.R); sh.absarc(xw, S.R, Ra, Math.PI, 0, true); sh.lineTo(xw + Ra, gc); }
  sh.lineTo(F - 0.3, gc);
  sh.quadraticCurveTo(F, gc, F, gc + 0.2);           // para-choque dianteiro
  sh.lineTo(F - 0.02, hf - 0.22);
  sh.quadraticCurveTo(F - 0.04, hf, F - 0.32, hf);    // nariz
  sh.lineTo(S.wf + 0.05, bh);                         // capô reto até ao para-brisas
  if (S.deck) {                                       // sedan: mala
    sh.lineTo(S.wr - 0.05, bh + 0.03);
    sh.lineTo(B + 0.35, S.deck - b);
    sh.quadraticCurveTo(B + 0.02, S.deck - b, B, S.deck - b - 0.25);
  } else {
    sh.lineTo(B + 0.2, bhR);
    sh.quadraticCurveTo(B, bhR, B, bhR - 0.2);
  }
  sh.lineTo(B, gc + 0.22);
  sh.quadraticCurveTo(B, gc, B + 0.28, gc);
  const depth = 2 * (S.W - bt);
  const bodyGeo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: b, bevelSegments: 6, curveSegments: 24, steps: 1 });
  bodyGeo.translate(0, 0, -depth / 2);
  const bodyG = smoothGeo(bodyGeo);
  // em planta, frente e traseira estreitam; em baixo, a lateral recolhe um pouco
  { const p = bodyG.attributes.position as THREE.BufferAttribute; const half = S.L / 2;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const e = Math.abs(x) / half;
      const taper = 1 - 0.13 * Math.pow(smooth(0.5, 1.02, e), 1.5);
      const tuck = 1 - 0.05 * (1 - smooth(gc - b, gc + 0.35, y));
      const shoulder = 1 - 0.025 * smooth(bh - 0.25, bh + 0.05, y);
      p.setZ(i, z * taper * tuck * shoulder);
    }
    bodyG.computeVertexNormals(); }
  const body = add(new THREE.Mesh(bodyG, paint), 'body');

  // ---------- estufa (cabine) ----------
  const bc = 0.06, base = S.bh - 0.07;
  const wsX = (y: number) => S.wf + (S.rf - S.wf) * (y - base) / (S.h - base);
  const reX = (y: number) => S.wr + (S.rr - S.wr) * (y - base) / (S.h - base);
  const zSide = (y: number) => S.cw0 + (S.cw1 - S.cw0) * clamp01((y - base) / (S.h - base));
  const cab = new THREE.Shape();
  const y1 = S.h - bc - 0.07, top = S.h - bc;
  cab.moveTo(reX(base) + bc, base); cab.lineTo(wsX(base) - bc, base); cab.lineTo(wsX(y1) - bc, y1);
  cab.quadraticCurveTo(wsX(S.h) - bc, top, wsX(S.h) - bc - 0.16, top);
  cab.lineTo(reX(S.h) + bc + 0.14, top);
  cab.quadraticCurveTo(reX(S.h) + bc, top, reX(y1) + bc, y1);
  cab.lineTo(reX(base) + bc, base);
  const cdepth = 2 * (S.cw0 - bc);
  const cabGeo = new THREE.ExtrudeGeometry(cab, { depth: cdepth, bevelEnabled: true, bevelThickness: bc, bevelSize: bc, bevelSegments: 5, curveSegments: 16 });
  cabGeo.translate(0, 0, -cdepth / 2);
  const cabG = smoothGeo(cabGeo, 0.1);
  { const p = cabG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * zSide(p.getY(i)) / S.cw0);
    cabG.computeVertexNormals(); }
  const cabin = add(new THREE.Mesh(cabG, paint), 'body');

  // vidros laterais: polígono deitado na lateral inclinada da cabine (moldura preta + vidro)
  const yb = S.bh + 0.02, yt = S.h - 0.11;
  const sidePanel = (poly: [number, number][], mat: THREE.Material, side: 1 | -1, off: number, name: string, part?: string) => {
    const shp = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ShapeGeometry(shp);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, side * (zSide(p.getY(i)) + off));
    g.computeVertexNormals();
    return add(new THREE.Mesh(g, mat), name, part);
  };
  const aX = (y: number) => wsX(y) - 0.1, cX = (y: number) => reX(y) + (S.van ? 0.08 : 0.13);
  const frameMat = black;
  for (const side of [1, -1] as const) {
    if (S.van) {
      const bx = -0.32;
      sidePanel([[aX(yb) + 0.02, yb - 0.02], [aX(yt) + 0.02, yt + 0.02], [bx, yt + 0.02], [bx, yb - 0.02]], frameMat, side, 0.003, 'body');
      sidePanel([[aX(yb) + 0.04, yb], [aX(yt) + 0.04, yt], [bx - 0.03, yt], [bx - 0.03, yb]], sideGlass, side, 0.006, 'vidro', 'vidros');
    } else {
      sidePanel([[aX(yb) + 0.02, yb - 0.02], [aX(yt) + 0.02, yt + 0.02], [cX(yt) - 0.02, yt + 0.02], [cX(yb) - 0.02, yb - 0.02]], frameMat, side, 0.003, 'body');
      const xm = S.doors === 4 ? (aX(yb) + cX(yb)) / 2 + 0.05 : cX(yb) - 0.0001;
      if (S.doors === 4) {
        sidePanel([[aX(yb) + 0.04, yb], [aX(yt) + 0.04, yt], [xm + 0.04, yt], [xm + 0.04, yb]], sideGlass, side, 0.006, 'vidro', 'vidros');
        sidePanel([[xm - 0.05, yb], [xm - 0.05, yt], [cX(yt) - 0.04, yt], [cX(yb) - 0.04, yb]], sideGlass, side, 0.006, 'vidro', 'vidros');
      } else sidePanel([[aX(yb) + 0.04, yb], [aX(yt) + 0.04, yt], [cX(yt) - 0.04, yt], [cX(yb) - 0.04, yb]], sideGlass, side, 0.006, 'vidro', 'vidros');
      void xm;
    }
  }
  // para-brisas e vidro traseiro (quadriláteros sobre as faces inclinadas)
  const quad = (pts: THREE.Vector3[], mat: THREE.Material, name: string, part?: string) => {
    const g = new THREE.BufferGeometry().setFromPoints([pts[0], pts[1], pts[2], pts[0], pts[2], pts[3]]);
    g.computeVertexNormals(); return add(new THREE.Mesh(g, mat), name, part);
  };
  const slantPanel = (lx: (y: number) => number, dirX: 1 | -1, inset: number, off: number, mat: THREE.Material, name: string, part?: string) => {
    const y0 = base + 0.08, y2 = S.h - 0.1;
    const dx = lx(y2) - lx(y0), dy = y2 - y0, len = Math.hypot(dx, dy);
    const n = new THREE.Vector2(dy / len * dirX, -dx / len * dirX); if (n.x * dirX < 0) n.multiplyScalar(-1);
    const P = (y: number, s: number) => new THREE.Vector3(lx(y) + n.x * off, y + n.y * off, s * (zSide(y) - inset));
    return quad([P(y0, -1), P(y0, 1), P(y2, 1), P(y2, -1)], mat, name, part);
  };
  slantPanel(wsX, 1, 0.1, 0.004, frameMat, 'body');
  slantPanel(wsX, 1, 0.13, 0.008, glass, 'vidro', 'vidros');
  slantPanel(reX, -1, 0.12, 0.004, frameMat, 'body', 'traseira');
  parts.traseira.push(slantPanel(reX, -1, 0.15, 0.008, glass, 'vidro', 'vidros'));

  // ---------- encaixe de peças à superfície (raycast na carroçaria) ----------
  body.updateMatrixWorld(true); cabin.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const hitOn = (o: THREE.Vector3, d: THREE.Vector3) => { ray.set(o, d.normalize()); const h = ray.intersectObjects([body, cabin], false)[0]; if (!h) return null; const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() : d.clone().negate(); return { p: h.point, n }; };
  const sideAt = (x: number, y: number, s: number) => hitOn(new THREE.Vector3(x, y, s * 5), new THREE.Vector3(0, 0, -s));
  const frontAt = (y: number, z: number) => hitOn(new THREE.Vector3(10, y, z), new THREE.Vector3(-1, 0, 0));
  const backAt = (y: number, z: number) => hitOn(new THREE.Vector3(-10, y, z), new THREE.Vector3(1, 0, 0));
  const topAt = (x: number, z: number) => hitOn(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0));
  const stick = (m: THREE.Object3D, h: { p: THREE.Vector3; n: THREE.Vector3 } | null, off = 0.004) => {
    if (!h) { m.visible = false; return m; } m.position.copy(h.p).addScaledVector(h.n, off); m.lookAt(h.p.clone().add(h.n)); return m;
  };
  const tube = (pts: THREE.Vector3[], r: number, mat: THREE.Material, name = 'body') => {
    if (pts.length < 2) return; add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, r, 5, false), mat), name);
  };
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.7 });
  const seamV = (x: number, yFrom: number, yTo: number, s: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) { const y = yFrom + (yTo - yFrom) * i / 6; const h = sideAt(x, y, s); if (h) pts.push(h.p.clone().addScaledVector(h.n, 0.001)); }
    tube(pts, 0.0045, seamMat);
  };

  // portas: vincos, maçanetas, retrovisores, friso de cintura
  const doorTop = S.bh - 0.04, doorBot = S.gc + 0.14;
  for (const s of [1, -1] as const) {
    const front = S.xf + S.R + 0.12, mid = S.doors === 4 ? (S.wf + S.wr) / 2 + 0.05 : S.xr + S.R + 0.18;
    seamV(front, doorBot, doorTop, s);
    seamV(mid, doorBot, doorTop, s);
    if (S.doors === 4) seamV(S.xr + S.R + 0.12, doorBot, doorTop, s);
    if (S.van) { seamV(-0.4, doorBot, doorTop, s); seamV(-1.45, doorBot, doorTop, s); }
    // vinco de cintura (linha de luz)
    const line: THREE.Vector3[] = [];
    for (let x = S.xf + 0.35; x >= S.xr - 0.25; x -= 0.25) { const h = sideAt(x, S.bh - 0.16, s); if (h) line.push(h.p.clone().addScaledVector(h.n, 0.0015)); }
    tube(line, 0.003, new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
    for (const hx of S.doors === 4 ? [mid + 0.1, S.xr + S.R + 0.22] : [mid + 0.1]) {
      const hm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.025), S.van || type === 'picape' ? black : chrome);
      add(stick(hm, sideAt(hx, S.bh - 0.11, s), 0.012) as THREE.Mesh, 'body');
      hm.rotateY(0); // a caixa fica alinhada com a lateral
    }
    // retrovisor
    const mirror = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), paint); shell.scale.set(0.1, 0.065, 0.13); shell.name = 'body';
    const glassM = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), glass); glassM.rotation.y = -Math.PI / 2; glassM.position.x = -0.07; glassM.scale.set(1, 0.85, 1); glassM.name = 'vidro';
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.1), black); arm.position.z = -s * 0.09; arm.name = 'body';
    mirror.add(shell, glassM, arm);
    mirror.position.set(S.wf - 0.08, S.bh + 0.06, s * (zSide(S.bh + 0.06) + 0.1));
    car.add(mirror); parts.vidros.push(glassM);
    // saia preta / proteção (SUV)
    const sill: THREE.Vector3[] = [];
    for (let x = S.xf - S.R - 0.12; x >= S.xr + S.R + 0.12; x -= 0.2) { const h = sideAt(x, S.gc + 0.09, s); if (h) sill.push(h.p.clone().addScaledVector(h.n, 0.012)); }
    tube(sill, S.cladding ? 0.045 : 0.022, plastic);
  }
  // proteção de para-lamas (SUV)
  if (S.cladding) for (const xw of [S.xf, S.xr]) for (const s of [1, -1] as const) {
    const pts: THREE.Vector3[] = [];
    for (let a = 0; a <= 12; a++) { const ang = Math.PI - (a / 12) * Math.PI; const x = xw + Math.cos(ang) * (S.R + 0.11), y = S.R + Math.sin(ang) * (S.R + 0.11); const h = sideAt(x, y, s); if (h) pts.push(h.p.clone().addScaledVector(h.n, 0.01)); }
    tube(pts, 0.04, plastic);
  }

  // ---------- frente ----------
  const zHead = S.W * 0.63;
  for (const s of [1, -1] as const) {
    const hs = new THREE.Shape(); // farol rasgado, puxado para o lado
    hs.moveTo(-0.17, -0.05); hs.lineTo(0.15, -0.03); hs.quadraticCurveTo(0.2, 0.0, 0.17, 0.06); hs.lineTo(-0.14, 0.06); hs.quadraticCurveTo(-0.2, 0.05, -0.17, -0.05);
    const housing = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2 }), headHousing);
    const hit = frontAt(S.hf - 0.15, s * zHead);
    stick(housing, hit, 0.0); housing.rotateY(0); if (s < 0) housing.scale.x = -1; add(housing, 'farol', 'luzes');
    const lens = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 0.01, bevelEnabled: false }), headMat); lens.scale.set(0.82, 0.62, 1);
    stick(lens, hit, 0.028); if (s < 0) lens.scale.x = -0.82; add(lens, 'farol', 'luzes');
    // luz diurna em LED
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.01), headMat);
    stick(drl, frontAt(S.hf - 0.22, s * (zHead - 0.02)), 0.02); add(drl, 'farol', 'luzes');
    // farol de neblina
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 18), headMat); fog.rotation.x = Math.PI / 2;
    const fg = new THREE.Group(); fg.add(fog); stick(fg, frontAt(S.gc + 0.2, s * (S.W * 0.62)), 0.008); car.add(fg); fog.name = 'farol'; parts.luzes.push(fog);
  }
  // grade e entrada de ar
  const roundRect = (w: number, h: number, r: number) => { const s = new THREE.Shape(); s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); return s; };
  const grille = new THREE.Mesh(new THREE.ExtrudeGeometry(roundRect(S.W * 0.95, 0.12, 0.04), { depth: 0.015, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 2 }), black);
  add(stick(grille, frontAt(S.hf - 0.16, 0), 0.0) as THREE.Mesh, 'body');
  const gbar = new THREE.Mesh(new THREE.BoxGeometry(S.W * 0.9, 0.012, 0.01), chrome); add(stick(gbar, frontAt(S.hf - 0.16, 0), 0.025) as THREE.Mesh, 'body');
  const logo = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 24), chrome); add(stick(logo, frontAt(S.hf - 0.16, 0), 0.03) as THREE.Mesh, 'body');
  const intake = new THREE.Mesh(new THREE.ExtrudeGeometry(roundRect(S.W * 1.1, 0.14, 0.05), { depth: 0.015, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 2 }), plastic);
  add(stick(intake, frontAt(S.gc + 0.2, 0), 0.0) as THREE.Mesh, 'body');
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4 });
  const plateTop = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.035, 0.012), new THREE.MeshStandardMaterial({ color: 0x1f5ea8 }));
  const pf = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.13, 0.01), plateMat); add(stick(pf, frontAt(S.gc + 0.2, 0), 0.03) as THREE.Mesh, 'body');
  const pft = plateTop.clone(); pft.position.copy(pf.position); pft.quaternion.copy(pf.quaternion); pft.translateY(0.05); pft.translateZ(0.002); add(pft, 'body');
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, S.W * 1.7), plastic); const lh = frontAt(S.gc + 0.04, 0); if (lh) lip.position.set(lh.p.x - 0.03, S.gc + 0.02, 0); add(lip, 'body');

  // ---------- traseira ----------
  const rearY = S.deck ? S.deck - 0.13 : S.bhRear - 0.08;
  for (const s of [1, -1] as const) {
    const ts = new THREE.Shape();
    const tw2 = S.deck || type === 'picape' ? 0.13 : 0.1;
    ts.moveTo(-tw2, -0.04); ts.lineTo(tw2 - 0.03, -0.04); ts.quadraticCurveTo(tw2 + 0.02, 0, tw2 - 0.03, 0.045); ts.lineTo(-tw2, 0.045); ts.closePath();
    const tl = new THREE.Mesh(new THREE.ExtrudeGeometry(ts, { depth: 0.02, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), tailMat);
    const yT = S.deck || type === 'picape' ? rearY - 0.04 : rearY - 0.04;
    stick(tl, backAt(yT, s * S.W * 0.58), 0.0); tl.up.set(0, 1, 0); if (s < 0) tl.scale.x = -1; add(tl, 'farol', 'luzes');
  }
  const rb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, S.W * 1.75), plastic); const rh = backAt(S.gc + 0.12, 0); if (rh) rb.position.set(rh.p.x + 0.02, S.gc + 0.12, 0); add(rb, 'body', 'traseira');
  const pr = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.13, 0.01), plateMat); add(stick(pr, backAt(S.gc + (S.deck ? 0.36 : 0.32), 0), 0.006) as THREE.Mesh, 'body', 'traseira');
  if (S.van) { // portas traseiras
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) { const y = S.gc + 0.2 + (S.h - 0.2 - S.gc - 0.2) * i / 6; const h = backAt(Math.min(y, S.bhRear - 0.05), 0); if (h) pts.push(h.p.clone().add(new THREE.Vector3(-0.002, 0, 0))); }
    tube(pts, 0.005, seamMat);
  }
  // picape: caçamba aberta
  if (S.bed != null) {
    const x0 = S.bed, x1 = -S.L / 2 + 0.05, len = x0 - x1, wall = 0.24, yTop = S.bhRear;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(len - 0.08, 0.02, S.W * 1.65), plastic); floor.position.set((x0 + x1) / 2, yTop + 0.01, 0); add(floor, 'body', 'traseira');
    for (const s of [1, -1] as const) {
      const zw = (topAt((x0 + x1) / 2, 0) ? S.W - 0.12 : S.W - 0.12);
      const wl = new THREE.Mesh(new THREE.BoxGeometry(len, wall, 0.07), paint); wl.position.set((x0 + x1) / 2, yTop + wall / 2, s * zw); add(wl, 'body');
      const cap = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.09), black); cap.position.set((x0 + x1) / 2, yTop + wall + 0.01, s * zw); add(cap, 'body');
    }
    const fw = new THREE.Mesh(new THREE.BoxGeometry(0.07, wall + 0.04, S.W * 1.7), paint); fw.position.set(x0 + 0.02, yTop + wall / 2, 0); add(fw, 'body');
    const tg = new THREE.Mesh(new THREE.BoxGeometry(0.07, wall, S.W * 1.7), paint); tg.position.set(x1 + 0.03, yTop + wall / 2, 0); add(tg, 'body', 'traseira');
  }
  // barras de tejadilho (SUV)
  if (S.rails) for (const s of [1, -1] as const) {
    const pts = [S.rf - 0.15, (S.rf + S.rr) / 2, S.rr + 0.15].map(x => new THREE.Vector3(x, S.h + 0.03, s * (S.cw1 - 0.09)));
    tube(pts, 0.022, black);
    for (const x of [S.rf - 0.15, S.rr + 0.15]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.05), black); f.position.set(x, S.h + 0.01, s * (S.cw1 - 0.09)); add(f, 'body'); }
  }
  // limpadores
  for (const s of [1, -1] as const) { const wp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.48), black); wp.position.set(wsX(base + 0.1) + 0.02, base + 0.11, s * 0.22); wp.rotation.y = s * 0.25; add(wp, 'body'); }
  const hatch = new THREE.Group(); car.add(hatch);
  if (!S.deck && S.bed == null) { const rw = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.4), black); rw.position.set(reX(base + 0.2) - 0.02, base + 0.2, 0.05); rw.rotation.x = 0.5; hatch.add(rw); }

  // tampa do combustível (lado direito, atrás)
  const fuel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 28), paint.clone()); fuel.rotation.x = Math.PI / 2;
  const fuelG = new THREE.Group(); fuelG.add(fuel); stick(fuelG, sideAt(S.xr + S.R + 0.3, S.bh - 0.13, 1), 0.006); car.add(fuelG); fuel.name = 'body'; parts.tanque.push(fuel);
  const fuelRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.004, 6, 28), seamMat); fuelG.add(fuelRing); fuelRing.position.z = 0.004;

  // ---------- capô (abre no checklist) e motor ----------
  const hoodX0 = S.wf + 0.02, hoodX1 = S.L / 2 - 0.3;
  const t0 = topAt(hoodX0, 0), t1 = topAt(hoodX1, 0);
  const hy0 = t0 ? t0.p.y : S.bh, hy1 = t1 ? t1.p.y : S.hf;
  const hoodOuter = new THREE.Group(); hoodOuter.position.set(hoodX0, hy0 + 0.006, 0);
  hoodOuter.rotation.z = Math.atan2(hy1 - hy0, hoodX1 - hoodX0);
  const hood = new THREE.Group(); hoodOuter.add(hood); car.add(hoodOuter);
  const hlen = Math.hypot(hoodX1 - hoodX0, hy1 - hy0) + 0.06;
  const hw = S.W - bt - 0.06;
  const hshape = new THREE.Shape(); hshape.moveTo(0, -hw); hshape.lineTo(hlen - 0.12, -hw * 0.9); hshape.quadraticCurveTo(hlen, -hw * 0.85, hlen, -hw * 0.6); hshape.lineTo(hlen, hw * 0.6); hshape.quadraticCurveTo(hlen, hw * 0.85, hlen - 0.12, hw * 0.9); hshape.lineTo(0, hw); hshape.closePath();
  const hg = new THREE.ExtrudeGeometry(hshape, { depth: 0.022, bevelEnabled: false, curveSegments: 10 });
  hg.rotateX(Math.PI / 2); hg.translate(0, 0.02, 0);
  const hoodMesh = new THREE.Mesh(hg, paint); hoodMesh.name = 'body'; hood.add(hoodMesh); parts.capo.push(hoodMesh);
  const engine = new THREE.Group(); engine.visible = false;
  const eY = (hy0 + hy1) / 2 + 0.02, eX = (hoodX0 + hoodX1) / 2;
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.8), new THREE.MeshStandardMaterial({ color: 0x3b3e45, metalness: 0.6, roughness: 0.4 })); block.position.set(eX, eY, 0);
  const oil = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0xf5c518, emissive: 0x3a2c00 })); oil.position.set(eX - 0.05, eY + 0.06, 0.15);
  const coolant = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.14), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.85 })); coolant.position.set(eX - 0.15, eY + 0.05, hw * 0.65);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 16), new THREE.MeshStandardMaterial({ color: 0xe8e1c8 })); brake.position.set(hoodX0 + 0.12, eY + 0.05, -hw * 0.6);
  engine.add(block, oil, coolant, brake); car.add(engine);
  parts.capo.push(oil, coolant, brake);

  // ---------- rodas de liga leve ----------
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: type === 'suv' ? 0x2b2d33 : 0xc9cdd5, metalness: 0.9, roughness: 0.22 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x6b6e75, metalness: 0.8, roughness: 0.45 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xb6ef2b, roughness: 0.4 });
  const wellMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 1, side: THREE.DoubleSide });
  const wheels: THREE.Group[] = [];
  const R = S.R, tw = 0.21, rimR = R * 0.64;
  const tprof: THREE.Vector2[] = [];
  const tp: [number, number][] = [[rimR, -tw / 2 + 0.02], [rimR + 0.01, -tw / 2], [R - 0.05, -tw / 2], [R - 0.012, -tw / 2 + 0.02], [R, -tw / 2 + 0.06], [R, tw / 2 - 0.06], [R - 0.012, tw / 2 - 0.02], [R - 0.05, tw / 2], [rimR + 0.01, tw / 2], [rimR, tw / 2 - 0.02]];
  for (const [r, y] of tp) tprof.push(new THREE.Vector2(r, y));
  const tireGeo = new THREE.LatheGeometry(tprof, 40); tireGeo.rotateX(Math.PI / 2);
  for (const [x, s] of [[S.xf, 1], [S.xf, -1], [S.xr, 1], [S.xr, -1]] as [number, 1 | -1][]) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat); tire.name = 'pneu'; w.add(tire);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, tw - 0.03, 32, 1, true), rimMat); barrel.rotation.x = Math.PI / 2; barrel.name = 'pneu'; w.add(barrel);
    const face = new THREE.Group(); face.position.z = s * (tw / 2 - 0.035);
    const lipR = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.008, 0.012, 8, 40), rimMat); lipR.name = 'pneu'; face.add(lipR);
    const back = new THREE.Mesh(new THREE.CircleGeometry(rimR, 32), new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.8, side: THREE.DoubleSide })); back.position.z = -s * 0.05; back.name = 'pneu'; face.add(back);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.02, 28), discMat); disc.rotation.x = Math.PI / 2; disc.position.z = -s * 0.04; disc.name = 'pneu'; face.add(disc);
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.04), caliperMat); cal.position.set(-0.08 * (x > 0 ? 1 : -1), 0.07, -s * 0.025); cal.name = 'pneu'; face.add(cal);
    for (let k = 0; k < 5; k++) { // 5 raios duplos
      const a = (k / 5) * Math.PI * 2;
      for (const da of [-0.13, 0.13]) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.028, rimR * 0.82, 0.03), rimMat);
        sp.position.set(Math.sin(a + da * 0.5) * rimR * 0.47, Math.cos(a + da * 0.5) * rimR * 0.47, 0); sp.rotation.z = -(a + da * 0.35); sp.name = 'pneu'; face.add(sp);
      }
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.27, 0.05, 20), rimMat); hub.rotation.x = Math.PI / 2; hub.name = 'pneu'; face.add(hub);
    const capC = new THREE.Mesh(new THREE.CircleGeometry(rimR * 0.13, 20), black); capC.position.z = s * 0.026; if (s < 0) capC.rotation.y = Math.PI; capC.name = 'pneu'; face.add(capC);
    w.add(face);
    w.position.set(x, R, s * (S.W - tw / 2 - 0.04));
    car.add(w); wheels.push(w); parts.pneus.push(tire);
  }
  // caixas de roda (forro escuro) para não se ver através do arco
  for (const xw of [S.xf, S.xr]) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(S.R + 0.07, S.R + 0.07, 2 * S.W - 0.12, 28, 1, true, -Math.PI / 2, Math.PI), wellMat);
    well.rotation.x = Math.PI / 2; well.position.set(xw, S.R, 0); add(well, 'body');
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(2 * (S.R + 0.07), S.R * 0.9), wellMat); cap.position.set(xw, S.R + 0.02, 0); cap.visible = false; car.add(cap);
  }
  // fundo escuro (vê-se entre as rodas)
  const under = new THREE.Mesh(new THREE.BoxGeometry(S.L - 0.5, 0.02, 2 * S.W - 0.25), plastic); under.position.set(0, S.gc + 0.02, 0); car.add(under);

  // sombra suave
  const shMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false }));
  shMesh.rotation.x = -Math.PI / 2; shMesh.scale.set(S.L * 1.35, S.W * 3.1, 1); shMesh.position.y = 0.003; car.add(shMesh);

  car.position.y = -0.72;
  return { car, paint, parts, hood, engine, hatch, wheels };
}
