import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Damage } from '../lib/db';
import { buildCar, type BodyType, type CarFocus } from './carModels';

const DMG_COLORS: Record<string, number> = { pneu: 0xf59e0b, arranhao: 0xdc2626, amassado: 0xe11d48, vidro: 0x0ea5e9, farol: 0xeab308, mecanico: 0x7c3aed, outro: 0x64748b };

export { CAR_COLORS as KA_COLORS, CAR_COLORS, BODY_TYPES, bodyFromModel } from './carModels';
export type { CarFocus, BodyType } from './carModels';

const dentro = (o: THREE.Object3D | null, r: THREE.Object3D | null) => { while (o && r) { if (o === r) return true; o = o.parent; } return false; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const CAM: Record<string, [number, number, number]> = {
  default: [5.2, 2.4, 5.4], pneus: [2.4, 0.9, 4.6], capo: [4.6, 3.2, 1.6], luzes: [5.6, 1.3, 0.8], tanque: [-2.4, 1.2, 4.4], vidros: [3.6, 2.6, 4.2], traseira: [-5.4, 1.8, 1.6],
};

export function Car3D({ damages, onPick, onSelect, selected, color = '#b9bcc2', focus = null, compact, body = 'hatch', modelo }: {
  /** Usa o veículo da Garagem por cima do modelo simples (que continua por baixo, para dizer qual parte foi tocada). */
  modelo?: 'car' | 'van' | 'moto' | null;
  damages: Damage[];
  onPick?: (p: [number, number, number], n: [number, number, number], part: string) => void;
  onSelect?: (id: string) => void;
  selected?: string | null;
  color?: string;
  focus?: CarFocus;
  compact?: boolean;
  body?: BodyType;
}) {
  const cur = useRef({ damages, selected, focus, color }); cur.current = { damages, selected, focus, color };
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ setDamages: (d: Damage[], sel?: string | null) => void; setColor: (c: string) => void; setFocus: (f: CarFocus) => void } | null>(null);
  const cb = useRef({ onPick, onSelect }); cb.current = { onPick, onSelect };

  useEffect(() => {
    const el = box.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const cam = new THREE.PerspectiveCamera(34, el.clientWidth / el.clientHeight, 0.1, 100);
    cam.position.set(...CAM.default); if (modelo) cam.position.multiplyScalar(1.17);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x5b3d9e, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(4, 7, 3); scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe6ff, 0.5); fill.position.set(-3, 3, 5); scene.add(fill);
    const rimL = new THREE.DirectionalLight(0xb6ef2b, 0.35); rimL.position.set(-5, 2, -4); scene.add(rimL);
    const built = buildCar(body, cur.current.color);
    const { car, parts, hood, wheels, engine } = built;
    scene.add(car);
    const marks = new THREE.Group(); car.add(marks);
    // veículo da garagem: mesmas medidas do modelo simples, para as marcações antigas caírem no lugar certo
    let casco: THREE.Object3D | null = null, morto = false; const olho = new THREE.Raycaster();
    const pele = (d: Damage) => { // encosta a marcação na lataria do veículo novo
      const n = new THREE.Vector3(...d.n).normalize(), p = new THREE.Vector3(...d.p); if (!casco) return { p, n };
      car.updateMatrixWorld(true); const o = car.localToWorld(p.clone().addScaledVector(n, 1.2)), dir = n.clone().negate().transformDirection(car.matrixWorld); olho.set(o, dir); olho.far = 2.6;
      const h = olho.intersectObject(casco, true)[0]; return { p: h ? car.worldToLocal(h.point.clone()) : p, n };
    };
    if (modelo) car.visible = false;
    if (modelo) void new GLTFLoader().loadAsync(`/media/garage/${modelo}.glb`).then(g => {
      if (morto) return; const caixa = new THREE.Box3(); car.updateMatrixWorld(true); car.children.forEach(c => { if (c !== marks && c.visible) caixa.expandByObject(c); }); caixa.applyMatrix4(car.matrixWorld.clone().invert());
      const v = g.scene, b = new THREE.Box3().setFromObject(v), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), t = caixa.getSize(new THREE.Vector3()), eixo = new THREE.Group();
      v.position.sub(new THREE.Vector3(c.x, b.min.y, c.z)); eixo.add(v); if (s.z > s.x) eixo.rotation.y = Math.PI / 2; eixo.scale.setScalar(t.x / Math.max(s.x, s.z)); eixo.position.set((caixa.min.x + caixa.max.x) / 2, caixa.min.y, (caixa.min.z + caixa.max.z) / 2);
      car.children.forEach(ch => { if (ch !== marks) ch.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const some = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.material = some; m.renderOrder = -1; m.castShadow = false; }); });
      car.add(eixo); casco = eixo; car.updateMatrixWorld(true); api.current?.setDamages(cur.current.damages, cur.current.selected);
    }).catch(() => { /* fica o modelo simples */ }).finally(() => { car.visible = true; });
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
      const hit = ray.intersectObjects(car.children.filter(c => c !== marks), true).find(h => h.object.name && !dentro(h.object, casco));
      const fora = casco ? ray.intersectObject(casco, true)[0] : null; if (!hit && !fora) return;
      const ponto = fora || hit!, nome = hit?.object.name || 'lataria';
      const local = car.worldToLocal(ponto.point.clone());
      const n = ponto.face ? ponto.face.normal.clone().transformDirection(ponto.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
      cb.current.onPick([+local.x.toFixed(3), +local.y.toFixed(3), +local.z.toFixed(3)], [+n.x.toFixed(3), +n.y.toFixed(3), +n.z.toFixed(3)], nome);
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
          const q = pele(d); g.position.copy(q.p).addScaledVector(q.n, .04);
          marks.add(g);
        }
      },
      setColor(c) { built.paint.color.set(c); (parts.tanque[0]?.material as THREE.MeshPhysicalMaterial)?.color?.set(c); },
      setFocus(f) {
        focus = f; setGlow(f);
        camGoal = new THREE.Vector3(...(CAM[f || 'default'])).multiplyScalar(modelo ? 1.17 : 1);
        hoodGoal = f === 'capo' ? 0.8 : 0;
        controls.autoRotate = false;
      },
    };
    api.current.setDamages(cur.current.damages, cur.current.selected);
    if (cur.current.focus) api.current.setFocus(cur.current.focus);

    let raf = 0; let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (camGoal) { cam.position.lerp(camGoal, 1 - Math.pow(0.02, dt)); if (cam.position.distanceTo(camGoal) < 0.02) camGoal = null; }
      hood.rotation.z = lerp(hood.rotation.z, hoodGoal, 1 - Math.pow(0.01, dt));
      engine.visible = hood.rotation.z > 0.04;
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
    return () => { morto = true; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); pmrem.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); api.current = null; };
  }, [body, modelo]);

  useEffect(() => { api.current?.setDamages(damages, selected); }, [damages, selected]);
  useEffect(() => { api.current?.setColor(color); }, [color]);
  useEffect(() => { api.current?.setFocus(focus); }, [focus]);

  return <div className={'car3d' + (compact ? ' compact' : '')} ref={box} aria-label="Modelo 3D do carro. Arraste para girar e toque para marcar um dano." />;
}

export const DAMAGE_LABEL: Record<string, string> = { pneu: 'Pneu', arranhao: 'Arranhão', amassado: 'Amassado', vidro: 'Vidro', farol: 'Farol/lanterna', mecanico: 'Mecânico', outro: 'Outro' };
export const DAMAGE_HEX: Record<string, string> = { pneu: '#f59e0b', arranhao: '#dc2626', amassado: '#e11d48', vidro: '#0ea5e9', farol: '#eab308', mecanico: '#7c3aed', outro: '#64748b' };
