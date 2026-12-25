// Veículo da garagem com o B2-Bot em cima, vestido para a festa do dia. Frente = +z, chão em y = 0, comprimento 4,7.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { criaBot, telaTex, Mola, type Bot3D, type Roupa } from './bot3d';
export type Veiculo = 'car' | 'van' | 'moto';
const ASSENTO: Record<Veiculo, [number, number, number]> = { car: [-.05, -1.34, 1.05], van: [.35, -1.34, 1.1], moto: [.1, -1.86, .92] }; // z, y a partir do teto, escala do boneco
export interface Carro3D { grupo: T.Group; bot: Bot3D; altura: number; passo(dt: number, op?: { vel?: number; giro?: number }): void; fantasma(k: number): void; veste(r: Roupa, cores?: string[]): void; dispose(): void }
export function sombraMole() { const t = telaTex(128, 128, c => { const g = c.createRadialGradient(64, 64, 8, 64, 64, 62); g.addColorStop(0, 'rgba(22,8,52,.62)'); g.addColorStop(.6, 'rgba(22,8,52,.3)'); g.addColorStop(1, 'rgba(22,8,52,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }); const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = .03; m.renderOrder = 1; return m; }
export async function criaCarro(v: Veiculo, roupa: Roupa, cores: string[] = [], sombra = true): Promise<Carro3D> {
  const gltf = await new GLTFLoader().loadAsync(`/media/garage/${v}.glb`), casco = new T.Group(), grupo = new T.Group(), lata = new T.Group(), mats: T.MeshStandardMaterial[] = [];
  gltf.scene.traverse(o => { const m = o as T.Mesh; if (m.isMesh) { m.castShadow = sombra; const x = m.material as T.MeshStandardMaterial; x.envMapIntensity = 1.15; mats.push(x); } }); if (!mats.length || !mats[0].map) throw new Error('modelo incompleto');
  gltf.scene.updateMatrixWorld(true); const b = new T.Box3().setFromObject(gltf.scene), s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3()), e = (v === 'moto' ? 3.6 : 4.7) / Math.max(s.x, s.z), altura = s.y * e;
  gltf.scene.position.set(-c.x, -b.min.y, -c.z); casco.add(gltf.scene); casco.scale.setScalar(e); if (s.x > s.z) casco.rotation.y = -Math.PI / 2; lata.add(casco); grupo.add(lata);
  const sb = sombraMole(); sb.scale.set(Math.min(s.x, s.z) * e * 1.75, 6.3, 1); grupo.add(sb);
  const [az, ay, ae] = ASSENTO[v], bot = criaBot(roupa, sombra); bot.grupo.position.set(0, altura + ay * ae, az); bot.grupo.scale.setScalar(ae); lata.add(bot.grupo);
  // enfeites do carro
  const enf = new T.Group(); lata.add(enf); let luzes: T.MeshStandardMaterial[] = [];
  const larg = Math.min(s.x, s.z) * e;
  function veste(r: Roupa, cs: string[] = []) {
    bot.veste(r); enf.traverse(o => { const m = o as T.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as T.Material).dispose(); } }); enf.clear(); luzes = []; if (r === 'b2' || v === 'moto') return;
    const n = 14, y = altura * .985, zf = 1.0, zt = -1.35; const pal = cs.length ? cs : ['#b6ef2b', '#ffd23f', '#ff5a8a'];
    for (let i = 0; i < 4; i++) { const m = new T.MeshStandardMaterial({ color: pal[i % pal.length], emissive: pal[i % pal.length], emissiveIntensity: 1 }); luzes.push(m); }
    const fio = new T.MeshStandardMaterial({ color: 0x1d1236 }); for (const l of [-1, 1]) { const pt = Array.from({ length: n + 1 }, (_, i) => new T.Vector3(l * larg * .37, y - .06 - Math.abs(Math.sin(i / 2 * Math.PI)) * .1 - Math.pow((i / n - .5) * 2, 4) * .16, T.MathUtils.lerp(zf, zt, i / n))); enf.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pt), 40, .014, 5), fio.clone())); pt.forEach((p, i) => { const q = new T.Mesh(new T.SphereGeometry(.068, 10, 8), luzes[(i + (l > 0 ? 1 : 0)) % 4]); q.position.copy(p).add(new T.Vector3(l * .03, -.05, 0)); enf.add(q); }); } fio.dispose();
    if (r === 'natal') { const mm = new T.MeshStandardMaterial({ color: 0x8a5530, roughness: .7 }); for (const l of [-1, 1]) { const g = new T.Group(); g.position.set(l * larg * .4, altura * .92, .75); g.rotation.z = -l * .3; const cano = (p: number[][], q: number) => g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(p.map(k => new T.Vector3(l * k[0], k[1], k[2]))), 16, q, 7), mm)); cano([[0, 0, 0], [.08, .35, 0], [.3, .62, 0], [.34, .95, 0]], .055); cano([[.12, .42, 0], [.02, .62, 0], [.0, .82, 0]], .045); cano([[.3, .62, 0], [.5, .72, 0], [.58, .9, 0]], .042); enf.add(g); } const nz = new T.Mesh(new T.SphereGeometry(.2, 18, 14), new T.MeshStandardMaterial({ color: 0xff2030, emissive: 0xff0010, emissiveIntensity: .7, roughness: .2 })); nz.position.set(0, altura * .43, 2.3); enf.add(nz); }
  }
  veste(roupa, cores);
  let t = 0; const rol = new Mola(0, 90, 9), arf = new Mola(0, 110, 10), pulo = new Mola(0, 260, 12); let vA = 0;
  return { grupo, bot, altura, veste,
    passo(dt, op = {}) { t += dt; const vel = op.vel || 0, giro = op.giro || 0, ac = dt > 0 ? (vel - vA) / dt : 0; vA = vel; if (vel > 1.5 && Math.random() < dt * 1.6) pulo.v += .55; lata.rotation.z = rol.passo(giro * .075, dt); lata.rotation.x = arf.passo(Math.max(-.06, Math.min(.06, -ac * .006)), dt); lata.position.y = Math.max(-.02, pulo.passo(0, dt)) + (vel > .5 ? Math.abs(Math.sin(t * 13)) * .02 : Math.sin(t * 16) * .006); bot.passo(dt, { vel, giro, sentado: true }); luzes.forEach((m, i) => { m.emissiveIntensity = .35 + 1.1 * Math.max(0, Math.sin(t * 4 + i * 1.57)); }); },
    fantasma(k) { for (const m of mats) { m.transparent = k > .02; m.opacity = 1 - k * .55; } bot.opacidade(1 - k * .3); },
    dispose() { bot.dispose(); grupo.traverse(o => { const m = o as T.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const x of Array.isArray(m.material) ? m.material : [m.material]) { for (const q of Object.values(x)) if ((q as any)?.isTexture) (q as T.Texture).dispose(); x.dispose(); } } }); } };
}
