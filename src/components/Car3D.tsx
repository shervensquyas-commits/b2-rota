import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Damage } from '../lib/db';

const DMG_COLORS: Record<string, number> = { pneu: 0xf59e0b, arranhao: 0xdc2626, amassado: 0xe11d48, vidro: 0x0ea5e9, farol: 0xeab308, mecanico: 0x7c3aed, outro: 0x64748b };

// Hatch compacto (tipo Ford Ka) feito de perfis extrudidos — leve e sem ficheiros externos.
function buildCar(bodyColor: number) {
  const car = new THREE.Group();
  const W = 1.7;
  const extrude = (pts: [number, number][], depth: number, bevel: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(p => sh.lineTo(p[0], p[1])); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  const paint = new THREE.MeshPhysicalMaterial({ color: bodyColor, metalness: 0.15, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x241a4a, metalness: 0.2, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.94 });
  // carroçaria até à linha de cintura (frente à direita)
  const body = new THREE.Mesh(extrude([
    [-1.95, 0.32], [-1.99, 0.62], [-1.92, 0.94], [-1.62, 1.02], [1.12, 1.02], [1.76, 0.9], [1.95, 0.72], [1.98, 0.42], [1.86, 0.3],
  ], W - 0.24, 0.12), paint);
  body.name = 'body'; car.add(body);
  // vidros (estufa) e tejadilho
  const cabin = new THREE.Mesh(extrude([[-1.58, 1.0], [-1.36, 1.43], [0.28, 1.45], [1.1, 1.0]], W - 0.46, 0.05), glass);
  cabin.name = 'vidro'; car.add(cabin);
  const roof = new THREE.Mesh(extrude([[-1.42, 1.42], [-1.3, 1.53], [0.22, 1.55], [0.42, 1.44]], W - 0.4, 0.05), paint);
  roof.name = 'body'; car.add(roof);
  for (const z of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.48, 0.04), paint);
    pillar.position.set(-0.32, 1.22, z * (W / 2 - 0.2)); pillar.name = 'body'; car.add(pillar);
  }

  // faixa roxa + filete limão
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x5b18c0, metalness: 0.2, roughness: 0.4 });
  const limeMat = new THREE.MeshStandardMaterial({ color: 0xb6ef2b, emissive: 0x2a3a00, roughness: 0.4 });
  for (const s of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.16, 0.02), stripeMat);
    stripe.position.set(-0.05, 0.55, s * (W / 2 + 0.005)); stripe.name = 'body'; car.add(stripe);
    const fil = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.035, 0.02), limeMat);
    fil.position.set(0.05, 0.68, s * (W / 2 + 0.006)); fil.name = 'body'; car.add(fil);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.02), new THREE.MeshStandardMaterial({ color: 0x3a3156 }));
    handle.position.set(0.2, 0.88, s * (W / 2 + 0.006)); handle.name = 'body'; car.add(handle);
  }

  // faróis e lanternas
  const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7c2, emissiveIntensity: 0.6 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xd61f3a, emissive: 0x7a0010, emissiveIntensity: 0.5 });
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.34), head); h.position.set(1.97, 0.78, s * 0.55); h.name = 'farol'; car.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.26), tail); t.position.set(-2.02, 0.8, s * 0.6); t.name = 'farol'; car.add(t);
  }
  // grade
  const grill = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.7), new THREE.MeshStandardMaterial({ color: 0x1a1430, roughness: 0.6 }));
  grill.position.set(1.98, 0.52, 0); grill.name = 'body'; car.add(grill);

  // rodas
  const tire = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xc9c4d8, metalness: 0.8, roughness: 0.3 });
  const wheelPos: [number, number][] = [[1.25, 1], [1.25, -1], [-1.22, 1], [-1.22, -1]];
  for (const [x, s] of wheelPos) {
    const w = new THREE.Group();
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 28), tire); t.rotation.x = Math.PI / 2; t.name = 'pneu';
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 18), rim); r.rotation.x = Math.PI / 2; r.name = 'pneu';
    w.add(t, r); w.position.set(x, 0.34, s * (W / 2 - 0.04)); car.add(w);
  }
  // sombra
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x2a0b6e, transparent: true, opacity: 0.18 }));
  sh.rotation.x = -Math.PI / 2; sh.scale.set(2.4, 1.15, 1); sh.position.y = 0.002; car.add(sh);
  car.position.y = -0.7;
  return car;
}

export function Car3D({ damages, onPick, onSelect, selected }: {
  damages: Damage[];
  onPick: (p: [number, number, number], n: [number, number, number], part: string) => void;
  onSelect: (id: string) => void;
  selected?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ setDamages: (d: Damage[], sel?: string | null) => void } | null>(null);
  const cb = useRef({ onPick, onSelect }); cb.current = { onPick, onSelect };

  useEffect(() => {
    const el = box.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const cam = new THREE.PerspectiveCamera(36, el.clientWidth / el.clientHeight, 0.1, 100);
    cam.position.set(5.2, 2.6, 5.6);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x5b3d9e, 0.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.0); key.position.set(4, 6, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0xb6ef2b, 0.5); rim.position.set(-5, 2, -4); scene.add(rim);
    const car = buildCar(0xf7f5ff);
    scene.add(car);
    const marks = new THREE.Group(); car.add(marks);
    const controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true; controls.enablePan = false; controls.minDistance = 4.5; controls.maxDistance = 11;
    controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.5; controls.target.set(0, 0.0, 0);
    controls.autoRotate = true; controls.autoRotateSpeed = 0.8;

    const ray = new THREE.Raycaster(); const v2 = new THREE.Vector2();
    let down: { x: number; y: number; t: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; controls.autoRotate = false; };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const r = renderer.domElement.getBoundingClientRect();
      v2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v2, cam);
      const mk = ray.intersectObjects(marks.children, true)[0];
      if (mk) { const id = (mk.object.userData.id || mk.object.parent?.userData.id) as string; if (id) { cb.current.onSelect(id); return; } }
      const hit = ray.intersectObjects(car.children.filter(c => c !== marks), true).find(h => h.object.name && h.object.name !== '');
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
          const color = d.status === 'resolvido' ? 0x16a34a : DMG_COLORS[d.type] ?? 0xdc2626;
          const ball = new THREE.Mesh(new THREE.SphereGeometry(d.id === sel ? 0.13 : 0.1, 20, 16), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45 }));
          ball.userData.id = d.id;
          const ringM = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.19, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
          const n = new THREE.Vector3(...d.n);
          ringM.lookAt(n); ringM.userData.id = d.id;
          g.add(ball, ringM);
          g.position.set(d.p[0] + d.n[0] * 0.04, d.p[1] + d.n[1] * 0.04, d.p[2] + d.n[2] * 0.04);
          marks.add(g);
        }
      },
    };
    api.current.setDamages(damages, selected);

    let raf = 0;
    const loop = () => { raf = requestAnimationFrame(loop); controls.update(); const t = performance.now() / 400; marks.children.forEach(m => m.scale.setScalar(1 + Math.sin(t) * 0.08)); renderer.render(scene, cam); };
    loop();
    const ro = new ResizeObserver(() => { renderer.setSize(el.clientWidth, el.clientHeight); cam.aspect = el.clientWidth / Math.max(1, el.clientHeight); cam.updateProjectionMatrix(); });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); pmrem.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); api.current = null; };
  }, []);

  useEffect(() => { api.current?.setDamages(damages, selected); }, [damages, selected]);

  return <div className="car3d" ref={box} aria-label="Modelo 3D do carro. Arraste para girar e toque para marcar um dano." />;
}

export const DAMAGE_LABEL: Record<string, string> = { pneu: 'Pneu', arranhao: 'Arranhão', amassado: 'Amassado', vidro: 'Vidro', farol: 'Farol/lanterna', mecanico: 'Mecânico', outro: 'Outro' };
export const DAMAGE_HEX: Record<string, string> = { pneu: '#f59e0b', arranhao: '#dc2626', amassado: '#e11d48', vidro: '#0ea5e9', farol: '#eab308', mecanico: '#7c3aed', outro: '#64748b' };
