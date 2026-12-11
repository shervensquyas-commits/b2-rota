import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Damage } from '../lib/db';

const DMG_COLORS: Record<string, number> = { pneu: 0xf59e0b, arranhao: 0xdc2626, amassado: 0xe11d48, vidro: 0x0ea5e9, farol: 0xeab308, mecanico: 0x7c3aed, outro: 0x64748b };

// Cores de fábrica do Ford Ka 2015 (aproximadas)
export const KA_COLORS: { name: string; hex: string }[] = [
  { name: 'Prata Dublin', hex: '#b9bcc2' }, { name: 'Branco Ártico', hex: '#f4f5f7' }, { name: 'Preto Gales', hex: '#1b1c20' },
  { name: 'Vermelho Arpoador', hex: '#a3161c' }, { name: 'Azul Belize', hex: '#1f4f8f' }, { name: 'Cinza Moscou', hex: '#5d6168' },
];

export type CarFocus = null | 'pneus' | 'capo' | 'luzes' | 'tanque' | 'vidros' | 'traseira';

// ----------------------------------------------------------------------------
// Geometria por secções (loft): cada estação ao longo do comprimento é um
// trapézio de cantos arredondados. Dá um volume liso, como chapa estampada.
interface Station { x: number; y0: number; y1: number; w0: number; w1: number; r?: number }
function ring(s: Station, seg = 5): THREE.Vector3[] {
  const h = Math.max(0.0001, s.y1 - s.y0);
  const r = Math.min(s.r ?? 0.14, h / 2.05, Math.min(s.w0, s.w1) * 0.9);
  const pts: THREE.Vector3[] = [];
  const corner = (cx: number, cy: number, a0: number) => { for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * (Math.PI / 2); pts.push(new THREE.Vector3(s.x, cy + Math.sin(a) * r, cx + Math.cos(a) * r)); } };
  // percorre: baixo-direita → cima-direita → cima-esquerda → baixo-esquerda (z = lado)
  corner(s.w0 - r, s.y0 + r, -Math.PI / 2);
  corner(s.w1 - r, s.y1 - r, 0);
  corner(-(s.w1 - r), s.y1 - r, Math.PI / 2);
  corner(-(s.w0 - r), s.y0 + r, Math.PI);
  return pts;
}
function loft(stations: Station[], seg = 5): THREE.BufferGeometry {
  const rings = stations.map(s => ring(s, seg));
  const n = rings[0].length;
  const pos: number[] = [];
  const idx: number[] = [];
  rings.forEach(r => r.forEach(p => pos.push(p.x, p.y, p.z)));
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
    idx.push(a, c, b, b, c, d);
  }
  // tampas
  for (const [ri, flip] of [[0, true], [rings.length - 1, false]] as [number, boolean][]) {
    const cen = rings[ri].reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / n);
    const ci = pos.length / 3; pos.push(cen.x, cen.y, cen.z);
    for (let j = 0; j < n; j++) { const a = ri * n + j, b = ri * n + (j + 1) % n; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function interp(keys: [number, number][], x: number) {
  for (let i = 0; i < keys.length - 1; i++) { const [x0, y0] = keys[i], [x1, y1] = keys[i + 1]; if (x >= x0 && x <= x1) return lerp(y0, y1, (x - x0) / (x1 - x0)); }
  return x < keys[0][0] ? keys[0][1] : keys[keys.length - 1][1];
}

// Ford Ka hatch 2015: 3,89 m × 1,70 m × 1,53 m, entre-eixos 2,49 m. Frente para +x.
interface Built { car: THREE.Group; paint: THREE.MeshPhysicalMaterial; parts: Record<string, THREE.Mesh[]>; hood: THREE.Group; hatch: THREE.Group; wheels: THREE.Group[] }
function buildKa(color: string): Built {
  const car = new THREE.Group();
  const parts: Record<string, THREE.Mesh[]> = { pneus: [], capo: [], luzes: [], tanque: [], vidros: [], traseira: [] };
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.55, metalness: 0.2 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x222327, roughness: 0.85 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, metalness: 1, roughness: 0.15 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1b2230, metalness: 0.1, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.9 });
  const add = (m: THREE.Mesh, name: string, part?: string) => { m.name = name; car.add(m); if (part) parts[part].push(m); return m; };

  // ---- carroçaria (soleira até a cintura / capô) ----
  const xs = [-1.94, -1.9, -1.8, -1.6, -1.31, -0.9, -0.3, 0.3, 0.78, 1.18, 1.55, 1.78, 1.9, 1.95];
  const bottom: [number, number][] = [[-1.94, 0.36], [-1.9, 0.27], [-1.6, 0.22], [1.6, 0.22], [1.88, 0.27], [1.95, 0.36]];
  const top: [number, number][] = [[-1.94, 0.93], [-1.9, 1.0], [-1.75, 1.02], [0.8, 1.0], [1.2, 0.95], [1.6, 0.88], [1.82, 0.8], [1.95, 0.64]];
  const half: [number, number][] = [[-1.94, 0.74], [-1.85, 0.81], [-1.6, 0.845], [1.3, 0.845], [1.7, 0.81], [1.9, 0.74], [1.95, 0.68]];
  const bodyGeo = loft(xs.map(x => ({ x, y0: interp(bottom, x), y1: interp(top, x) - (x > 0.86 && x < 1.9 ? 0.07 : x > 0.82 ? 0.02 : 0), w0: interp(half, x) - 0.04, w1: interp(half, x) - 0.03, r: 0.16 })));
  add(new THREE.Mesh(bodyGeo, paint), 'body');

  // capô (abre no checklist de óleo / água)
  const hood = new THREE.Group(); hood.position.set(0.82, 1.0, 0);
  const hxs = [0.82, 1.0, 1.25, 1.5, 1.7, 1.86];
  const hoodGeo = loft(hxs.map(x => ({ x: x - 0.82, y0: interp(top, x) - 1.0 - 0.035, y1: interp(top, x) - 1.0 + 0.012, w0: interp(half, x) - 0.06, w1: interp(half, x) - 0.08, r: 0.02 })), 3);
  const hoodMesh = new THREE.Mesh(hoodGeo, paint); hoodMesh.name = 'body'; hood.add(hoodMesh); parts.capo.push(hoodMesh);
  car.add(hood);
  // motor (aparece com o capô aberto)
  const engine = new THREE.Group();
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 1.0), new THREE.MeshStandardMaterial({ color: 0x3b3e45, metalness: 0.6, roughness: 0.4 })); block.position.set(1.3, 0.83, 0); block.scale.y = 0.7;
  const oil = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 20), new THREE.MeshStandardMaterial({ color: 0xf5c518, emissive: 0x3a2c00 })); oil.position.set(1.25, 0.9, 0.15);
  const coolant = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.16), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.85 })); coolant.position.set(1.15, 0.88, 0.52);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 16), new THREE.MeshStandardMaterial({ color: 0xe8e1c8 })); brake.position.set(1.0, 0.88, -0.5);
  engine.add(block, oil, coolant, brake);
  car.add(engine);
  parts.capo.push(oil, coolant, brake);

  // ---- estufa: vidros com tejadilho ----
  const roofLine: [number, number][] = [[-1.8, 1.02], [-1.6, 1.36], [-1.45, 1.48], [-0.9, 1.52], [-0.1, 1.52], [0.2, 1.45], [0.85, 1.0]];
  const gxs = [-1.8, -1.72, -1.6, -1.45, -1.1, -0.6, -0.1, 0.2, 0.5, 0.85];
  const greenGeo = loft(gxs.map(x => ({ x, y0: 0.99, y1: interp(roofLine, x), w0: interp(half, x) - 0.06, w1: interp(half, x) - 0.22, r: 0.12 })), 4);
  const green = add(new THREE.Mesh(greenGeo, glass), 'vidro', 'vidros');
  parts.traseira.push(green);
  // tejadilho pintado por cima do vidro
  const rxs = [-1.5, -1.4, -1.0, -0.4, 0.0, 0.12];
  add(new THREE.Mesh(loft(rxs.map(x => ({ x, y0: interp(roofLine, x) - 0.05, y1: interp(roofLine, x) + 0.018, w0: interp(half, x) - 0.2, w1: interp(half, x) - 0.24, r: 0.03 })), 3), paint), 'body');
  // colunas B e C (pintadas) e moldura preta
  for (const z of [-1, 1]) {
    const bp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.03), black); bp.position.set(-0.35, 1.24, z * 0.73); bp.rotation.x = z * 0.25; add(bp, 'body');
    const cp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.03), paint); cp.position.set(-1.38, 1.22, z * 0.72); cp.rotation.x = z * 0.25; cp.rotation.z = 0.55; add(cp, 'body');
    // retrovisores
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), black); mirror.position.set(0.62, 1.08, z * 0.93); add(mirror, 'body');
    // maçanetas
    for (const hx of [0.15, -0.75]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.02), black); h.position.set(hx, 0.9, z * 0.83); add(h, 'body'); }
    // frisos laterais (vinco de cintura)
    const crease = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.012, 0.01), new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, opacity: 0.25 })); crease.position.set(-0.1, 0.78, z * 0.818); add(crease, 'body');
    // saias pretas
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.07, 0.03), plastic); skirt.position.set(-0.05, 0.27, z * 0.81); add(skirt, 'body');
  }

  // ---- frente: grade trapezoidal grande do Ka, faróis puxados ----
  const grilleShape = new THREE.Shape();
  grilleShape.moveTo(-0.42, 0.2); grilleShape.lineTo(0.42, 0.2); grilleShape.lineTo(0.34, -0.12); grilleShape.quadraticCurveTo(0, -0.18, -0.34, -0.12); grilleShape.closePath();
  const grille = new THREE.Mesh(new THREE.ExtrudeGeometry(grilleShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2 }), black);
  grille.rotation.y = Math.PI / 2; grille.position.set(1.93, 0.5, 0); add(grille, 'body');
  const grilleFrame = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.006, 4, 4), chrome); grilleFrame.visible = false; car.add(grilleFrame);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.7), chrome); bar.position.set(1.965, 0.58, 0); add(bar, 'body');
  const logo = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 10), new THREE.MeshStandardMaterial({ color: 0x0b3d91, metalness: 0.4, roughness: 0.3 })); logo.scale.set(0.3, 0.6, 1.4); logo.position.set(1.965, 0.66, 0); add(logo, 'body');
  const headMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.1, clearcoat: 1 });
  const tailMat = new THREE.MeshPhysicalMaterial({ color: 0xc4121f, emissive: 0x5a0008, emissiveIntensity: 0.45, roughness: 0.15, clearcoat: 1 });
  for (const z of [-1, 1]) {
    const hs = new THREE.Shape(); hs.moveTo(0, 0); hs.lineTo(0.34, 0.03); hs.lineTo(0.38, 0.12); hs.quadraticCurveTo(0.1, 0.13, 0, 0.08); hs.closePath();
    const hl = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 0.05, bevelEnabled: false }), headMat);
    hl.rotation.y = z > 0 ? -Math.PI / 2 + 0.55 : Math.PI / 2 - 0.55; hl.position.set(1.88, 0.69, z * 0.46);
    if (z < 0) hl.scale.x = -1;
    add(hl, 'farol', 'luzes');
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), headMat); fog.rotation.z = Math.PI / 2; fog.position.set(1.93, 0.35, z * 0.58); add(fog, 'farol', 'luzes');
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.16), tailMat); tl.position.set(-1.9, 0.97, z * 0.69); tl.rotation.z = -0.35; add(tl, 'farol', 'luzes');
  }
  // para-choques
  const fb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.4), plastic); fb.position.set(1.95, 0.27, 0); add(fb, 'body');
  const rb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 1.4), plastic); rb.position.set(-1.95, 0.33, 0); add(rb, 'body', 'traseira');
  // placa
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2 });
  const pf = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.13, 0.4), plateMat); pf.position.set(1.97, 0.38, 0); add(pf, 'body');
  const pr = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.13, 0.4), plateMat); pr.position.set(-1.96, 0.62, 0); add(pr, 'body', 'traseira');
  // porta-malas: limpador traseiro
  const hatch = new THREE.Group(); hatch.position.set(-1.7, 1.25, 0);
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.42), black); wiper.rotation.x = 0.4; hatch.add(wiper); car.add(hatch);
  // tampa de combustível (lado direito, traseira)
  const fuel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 24), paint.clone()); fuel.rotation.x = Math.PI / 2; fuel.position.set(-1.25, 0.86, 0.836); add(fuel, 'body', 'tanque');

  // ---- rodas (aro 14 com calota) ----
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 0.85, roughness: 0.25 });
  const wheels: THREE.Group[] = [];
  for (const [x, z] of [[1.18, 1], [1.18, -1], [-1.31, 1], [-1.31, -1]] as [number, number][]) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.085, 14, 32), tireMat); tire.name = 'pneu';
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.12, 28), rimMat); rim.rotation.x = Math.PI / 2; rim.name = 'pneu';
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.3, 0.02), rimMat); sp.rotation.z = (k / 5) * Math.PI * 2; sp.position.z = z * 0.06; sp.name = 'pneu'; w.add(sp); }
    w.add(tire, rim);
    w.position.set(x, 0.33, z * 0.75);
    car.add(w); wheels.push(w);
    parts.pneus.push(tire);
    // caixa de roda escura
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.05, 28, 1, false, 0, Math.PI), plastic);
    arch.rotation.x = Math.PI / 2; arch.rotation.z = Math.PI; arch.position.set(x, 0.33, z * 0.8); arch.scale.y = 0.6; add(arch, 'body');
  }

  // sombra
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x2a0b6e, transparent: true, opacity: 0.2, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.scale.set(2.3, 1.05, 1); sh.position.y = 0.005; car.add(sh);
  car.position.y = -0.72;
  return { car, paint, parts, hood, hatch, wheels };
}

const CAM: Record<string, [number, number, number]> = {
  default: [5.2, 2.4, 5.4], pneus: [2.4, 0.9, 4.6], capo: [4.6, 3.2, 1.6], luzes: [5.6, 1.3, 0.8], tanque: [-2.4, 1.2, 4.4], vidros: [3.6, 2.6, 4.2], traseira: [-5.4, 1.8, 1.6],
};

export function Car3D({ damages, onPick, onSelect, selected, color = '#b9bcc2', focus = null, compact }: {
  damages: Damage[];
  onPick?: (p: [number, number, number], n: [number, number, number], part: string) => void;
  onSelect?: (id: string) => void;
  selected?: string | null;
  color?: string;
  focus?: CarFocus;
  compact?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ setDamages: (d: Damage[], sel?: string | null) => void; setColor: (c: string) => void; setFocus: (f: CarFocus) => void } | null>(null);
  const cb = useRef({ onPick, onSelect }); cb.current = { onPick, onSelect };

  useEffect(() => {
    const el = box.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const cam = new THREE.PerspectiveCamera(34, el.clientWidth / el.clientHeight, 0.1, 100);
    cam.position.set(...CAM.default);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x5b3d9e, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 1.1); key.position.set(4, 6, 3); scene.add(key);
    const rimL = new THREE.DirectionalLight(0xb6ef2b, 0.35); rimL.position.set(-5, 2, -4); scene.add(rimL);
    const built = buildKa(color);
    const { car, parts, hood, wheels } = built;
    scene.add(car);
    const marks = new THREE.Group(); car.add(marks);
    const controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true; controls.enablePan = false; controls.minDistance = 3.6; controls.maxDistance = 11;
    controls.minPolarAngle = 0.3; controls.maxPolarAngle = 1.52; controls.target.set(0, 0, 0);
    controls.autoRotate = !compact; controls.autoRotateSpeed = 0.7;

    // destaque (pulsar em verde-limão) das peças do checklist
    let focus: CarFocus = null;
    let camGoal: THREE.Vector3 | null = null;
    let hoodGoal = 0;
    const glowMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const setGlow = (f: CarFocus) => {
      glowMats.forEach((m, mesh) => { mesh.material = m; }); glowMats.clear();
      if (!f) return;
      for (const mesh of parts[f] || []) {
        glowMats.set(mesh, mesh.material);
        const base = (mesh.material as THREE.MeshStandardMaterial).clone();
        base.emissive = new THREE.Color(0xb6ef2b); base.emissiveIntensity = 0.6;
        mesh.material = base;
      }
    };

    const ray = new THREE.Raycaster(); const v2 = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; controls.autoRotate = false; camGoal = null; };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6 || !cb.current.onPick) return;
      const r = renderer.domElement.getBoundingClientRect();
      v2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v2, cam);
      const mk = ray.intersectObjects(marks.children, true)[0];
      if (mk) { const id = (mk.object.userData.id || mk.object.parent?.userData.id) as string; if (id) { cb.current.onSelect?.(id); return; } }
      const hit = ray.intersectObjects(car.children.filter(c => c !== marks), true).find(h => h.object.name);
      if (!hit) return;
      const local = car.worldToLocal(hit.point.clone());
      const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
      cb.current.onPick([+local.x.toFixed(3), +local.y.toFixed(3), +local.z.toFixed(3)], [+n.x.toFixed(3), +n.y.toFixed(3), +n.z.toFixed(3)], hit.object.name);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    api.current = {
      setDamages(ds, sel) {
        marks.clear();
        for (const d of ds) {
          const g = new THREE.Group(); g.userData.id = d.id;
          const c = d.status === 'resolvido' ? 0x16a34a : DMG_COLORS[d.type] ?? 0xdc2626;
          const ball = new THREE.Mesh(new THREE.SphereGeometry(d.id === sel ? 0.12 : 0.09, 20, 16), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5 }));
          ball.userData.id = d.id;
          const ringM = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.17, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
          ringM.lookAt(new THREE.Vector3(...d.n)); ringM.userData.id = d.id;
          g.add(ball, ringM);
          g.position.set(d.p[0] + d.n[0] * 0.04, d.p[1] + d.n[1] * 0.04, d.p[2] + d.n[2] * 0.04);
          marks.add(g);
        }
      },
      setColor(c) { built.paint.color.set(c); (parts.tanque[0]?.material as THREE.MeshPhysicalMaterial)?.color?.set(c); },
      setFocus(f) {
        focus = f; setGlow(f);
        camGoal = new THREE.Vector3(...(CAM[f || 'default']));
        hoodGoal = f === 'capo' ? 0.8 : 0;
        controls.autoRotate = false;
      },
    };
    api.current.setDamages(damages, selected);

    let raf = 0; let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (camGoal) { cam.position.lerp(camGoal, 1 - Math.pow(0.02, dt)); if (cam.position.distanceTo(camGoal) < 0.02) camGoal = null; }
      hood.rotation.z = lerp(hood.rotation.z, hoodGoal, 1 - Math.pow(0.01, dt));
      const t = now / 400;
      marks.children.forEach(m => m.scale.setScalar(1 + Math.sin(t) * 0.08));
      if (focus) glowMats.forEach((_, mesh) => { const m = mesh.material as THREE.MeshStandardMaterial; m.emissiveIntensity = 0.35 + 0.35 * (1 + Math.sin(t * 1.6)) / 2; });
      if (focus === 'pneus') wheels.forEach(w => { w.rotation.z -= dt * 2.2; });
      controls.update();
      renderer.render(scene, cam);
    };
    loop();
    const ro = new ResizeObserver(() => { renderer.setSize(el.clientWidth, el.clientHeight); cam.aspect = el.clientWidth / Math.max(1, el.clientHeight); cam.updateProjectionMatrix(); });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); pmrem.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); api.current = null; };
  }, []);

  useEffect(() => { api.current?.setDamages(damages, selected); }, [damages, selected]);
  useEffect(() => { api.current?.setColor(color); }, [color]);
  useEffect(() => { api.current?.setFocus(focus); }, [focus]);

  return <div className={'car3d' + (compact ? ' compact' : '')} ref={box} aria-label="Modelo 3D do Ford Ka. Arraste para girar e toque para marcar um dano." />;
}

export const DAMAGE_LABEL: Record<string, string> = { pneu: 'Pneu', arranhao: 'Arranhão', amassado: 'Amassado', vidro: 'Vidro', farol: 'Farol/lanterna', mecanico: 'Mecânico', outro: 'Outro' };
export const DAMAGE_HEX: Record<string, string> = { pneu: '#f59e0b', arranhao: '#dc2626', amassado: '#e11d48', vidro: '#0ea5e9', farol: '#eab308', mecanico: '#7c3aed', outro: '#64748b' };
