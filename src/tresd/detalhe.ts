// Modelo detalhado do B2-Bot (feito no Blender e compactado). Enquanto baixa, ou se falhar, fica o boneco simples.
import * as T from 'three'; import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
export interface Peca { junta: string; mat: string; geo: T.BufferGeometry; pos: T.Vector3; q: T.Quaternion; esc: T.Vector3 }
let vai: Promise<Peca[]> | null = null, logo: T.Texture | null = null;
export const logoBone = () => logo || (logo = Object.assign(new T.TextureLoader().load('/media/bot/logo.webp'), { colorSpace: T.SRGBColorSpace, anisotropy: 4 }));
export function pecas() {
  return vai || (vai = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/media/bot/b2bot.glb?v=1').then(g => { const r: Peca[] = []; g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => { const m = o as T.Mesh; if (!m.isMesh) return; let n: T.Object3D | null = m; while (n && !n.name.includes('__')) n = n.parent; if (!n) return; const [junta, mat] = n.name.split('__');
      const uv = m.geometry.getAttribute('uv') as T.BufferAttribute | undefined; if (uv) { const a = new Float32Array(uv.count * 2); for (let i = 0; i < uv.count; i++) { a[i * 2] = uv.getX(i); a[i * 2 + 1] = 1 - uv.getY(i); } m.geometry.setAttribute('uv', new T.BufferAttribute(a, 2)); }
      const pos = new T.Vector3(), q = new T.Quaternion(), esc = new T.Vector3(); m.matrixWorld.decompose(pos, q, esc); r.push({ junta, mat, geo: m.geometry, pos, q, esc }); }); if (r.length < 50) throw Error('modelo incompleto'); return r; }).catch(e => { vai = null; throw e; }));
}
