import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {pickGarageZone} from './garagePicker';
import type {InspectZone} from '../lib/garageZone';
import type { GarageVehicle } from '../lib/garageMetrics';
export type GarageVisualState = 'loading'|'ready'|'unavailable';
export interface GarageStage {
  load(id:GarageVehicle):Promise<void>;
  reset():void;
  setAutoRotate(enabled:boolean):void;
  dispose():void;
}
function release(root:THREE.Object3D){
  const gs=new Set<THREE.BufferGeometry>(), ms=new Set<THREE.Material>(), ts=new Set<THREE.Texture>();
  root.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.geometry)gs.add(mesh.geometry);for(const mat of Array.isArray(mesh.material)?mesh.material:mesh.material?[mesh.material]:[]){ms.add(mat);for(const val of Object.values(mat)){const t=val as THREE.Texture|undefined;if(t?.isTexture)ts.add(t);}}});
  const images=new Set<ImageBitmap>();gs.forEach(g=>g.dispose());ts.forEach(t=>{const data=t.source?.data;if(typeof data?.close==='function')images.add(data);t.dispose()});ms.forEach(m=>m.dispose());images.forEach(i=>i.close());
}
/** All three approved models have one PBR material with albedo, metallic/roughness and normal textures.
 * GLTFLoader can resolve a scene after a failed texture fetch (white clay); do not claim readiness then. */
function hasApprovedTextures(root:THREE.Object3D){
  let textured=0, invalid=false;
  const decoded=(t:THREE.Texture|null|undefined)=>{const image=t?.source?.data;return !!t&&!!image&&Number(image.width)>0&&Number(image.height)>0;};
  root.traverse(o=>{const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material]){const p=m as THREE.MeshStandardMaterial;if(!p?.isMeshStandardMaterial){invalid=true;continue;}if(decoded(p.map)&&decoded(p.normalMap)&&decoded(p.roughnessMap)&&decoded(p.metalnessMap))textured++;else invalid=true;}});
  return textured>0&&!invalid;
}
/** Local CC0 model, no network except existing same-origin static asset. No GPS or DB. */
export function createGarageStage(host:HTMLElement,onState:(s:GarageVisualState)=>void,onPick?:(zone:InspectZone)=>void):GarageStage {
  const calm=matchMedia('(prefers-reduced-motion: reduce)');
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  try {
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;renderer.setClearColor(0,0);
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','Veículo 3D ilustrativo. Arraste ou use as setas para mudar o ângulo.');host.append(canvas);
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(33,1,.1,50),pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();
  const env=pmrem.fromScene(room,.04);room.dispose();pmrem.dispose();scene.environment=env.texture;
  scene.add(new THREE.HemisphereLight(0xffffff,0x423353,1.1));
  for(const [color,intensity,x,y,z] of [[0xfff0dc,1.85,-4,5,5],[0xb9a1ff,1.1,4,3,-4],[0xe2f3ff,.65,4,2,5]]){const l=new THREE.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l)}
  const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');
  if(ctx){const grad=ctx.createRadialGradient(64,64,3,64,64,64);grad.addColorStop(0,'rgba(8,5,12,.86)');grad.addColorStop(1,'rgba(8,5,12,0)');ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);}
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(5.2,3.8),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=-.012;scene.add(shadow);
  let rawBounds:THREE.Box3|null=null,vehicle:GarageVehicle='car';let model:THREE.Group|null=null,targetY=.68,radius=5.35,raf=0,disposed=false,visible=true,theta=.88,goal=.88,pitch=.29,goalPitch=.29,drag:{id:number;x:number;y:number;goal:number;pitch:number}|null=null,begin=0,from=.88,transition=0,version=0,frames=0,autoRotate=true,focused=false,lastFrame=0,nextFrame=0,timer=0;
  const spinning=()=>autoRotate&&!focused&&!drag&&!calm.matches&&visible&&!document.hidden&&!!model;
  function cancelFrame(){cancelAnimationFrame(raf);raf=0;clearTimeout(timer);timer=0;lastFrame=0;nextFrame=0;}
  function setAutoRotate(enabled:boolean){autoRotate=enabled;cancelFrame();request();}
  function focus(){focused=true;cancelFrame();request()}
  function blur(){focused=false;cancelFrame();request()}
  function draw(now:number){raf=0;if(disposed||!visible||document.hidden||!model)return;const spin=spinning()&&!transition;const dt=lastFrame?Math.min(100,now-lastFrame):0;lastFrame=now;if(spin){theta+=dt*2*Math.PI/30000;goal=theta;}const p=transition?Math.min(1,(now-begin)/transition):1;if(p<1){theta=from+(goal-from)*(1-(1-p)**3)}else{transition=0;theta+=(goal-theta)*(calm.matches?1:.27)}pitch+=(goalPitch-pitch)*(calm.matches?1:.27);camera.position.set(Math.cos(theta)*radius,targetY+.32+Math.sin(pitch)*3.65,Math.sin(theta)*radius);camera.lookAt(0,targetY,0);renderer.render(scene,camera);canvas.dataset.frames=String(++frames);canvas.dataset.angle=theta.toFixed(5);canvas.dataset.rotating=String(spinning());nextFrame=now+1000/25;canvas.dataset.drawCalls=String(renderer.info.render.calls);canvas.dataset.triangles=String(renderer.info.render.triangles);if(spinning()||p<1||Math.abs(goal-theta)>.001||Math.abs(goalPitch-pitch)>.001)request();else lastFrame=0}
  function request(){if(raf||timer||disposed||!visible||document.hidden)return;const delay=Math.max(0,nextFrame-performance.now());if(delay>2)timer=window.setTimeout(()=>{timer=0;request()},delay);else raf=requestAnimationFrame(draw)}
  function resize(){const r=host.getBoundingClientRect();if(r.width<2||r.height<2)return;renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.25));renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();request()}
  function reset(){goal=.88;goalPitch=.29;from=calm.matches?goal:theta-.43;theta=from;transition=calm.matches?0:560;begin=performance.now();request()}
  function move(e:PointerEvent){if(!drag||drag.id!==e.pointerId)return;transition=0;goal=drag.goal+(e.clientX-drag.x)*.012;goalPitch=Math.max(.08,Math.min(.62,drag.pitch+(e.clientY-drag.y)*.006));request()}
  function down(e:PointerEvent){if(e.button!==0&&e.pointerType!=='touch')return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,goal,pitch:goalPitch};cancelFrame();request();try{canvas.setPointerCapture?.(e.pointerId)}catch{}}
  function up(e:PointerEvent){const d=drag;drag=null;cancelFrame();if(e.type==='pointerup'&&d?.id===e.pointerId&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<8&&model&&rawBounds&&onPick){const zone=pickGarageZone(e,canvas,camera,model,rawBounds,vehicle);if(zone)onPick(zone)}request()}
  function key(e:KeyboardEvent){if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;e.preventDefault();transition=0;if(e.key==='Home'){goal=.88;goalPitch=.29}else if(e.key==='ArrowLeft')goal-=.18;else if(e.key==='ArrowRight')goal+=.18;else goalPitch=Math.max(.08,Math.min(.62,goalPitch+(e.key==='ArrowDown'?.08:-.08)));request()}
  function vis(){cancelFrame();if(!document.hidden)request()}
  function motion(){cancelFrame();if(calm.matches){transition=0;theta=goal;pitch=goalPitch}request()}
  const ro=new ResizeObserver(resize);ro.observe(host);const io=new IntersectionObserver(x=>{visible=x[0]?.isIntersecting??false;cancelFrame();if(visible)request()});io.observe(host);document.addEventListener('visibilitychange',vis);calm.addEventListener?.('change',motion);
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);canvas.addEventListener('lostpointercapture',up);canvas.addEventListener('keydown',key);canvas.addEventListener('focus',focus);canvas.addEventListener('blur',blur);
  function lost(e:Event){e.preventDefault();if(!disposed){dispose();onState('unavailable')}}canvas.addEventListener('webglcontextlost',lost);
  async function load(id:GarageVehicle){const token=++version;delete canvas.dataset.brand;delete canvas.dataset.textures;onState('loading');try{const result=await new GLTFLoader().loadAsync('/media/garage/'+id+'.glb');if(disposed||token!==version){release(result.scene);return}if(!hasApprovedTextures(result.scene)){release(result.scene);throw Error('GLB embedded textures unavailable')}canvas.dataset.textures='3';if(model){scene.remove(model);release(model)}model=result.scene;vehicle=id;const box=new THREE.Box3().setFromObject(model);rawBounds=box.clone();const s=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),scale=(id==='moto'?3.15:4.05)/Math.max(s.x,s.z);if(!Number.isFinite(scale)||scale<=0){throw Error('invalid model bounds')}targetY=s.y*scale*.49;radius=id==='moto'?6.3:id==='van'?6.05:5.35;model.scale.setScalar(scale);model.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);scene.add(model);canvas.dataset.brand='B2-UV';request();onState('ready');resize();reset()}catch{if(!disposed&&token===version){dispose();onState('unavailable')}}}
  function dispose(){if(disposed)return;disposed=true;version++;cancelFrame();ro.disconnect();io.disconnect();document.removeEventListener('visibilitychange',vis);calm.removeEventListener?.('change',motion);canvas.removeEventListener('webglcontextlost',lost);release(scene);env.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove()}
  return{load,reset,setAutoRotate,dispose};
  }catch(error){renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();throw error;}
}