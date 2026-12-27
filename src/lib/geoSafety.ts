// Pure, synthetic-testable safeguards for map pins. No external requests.
export type PinPrecision = 'num'|'interp'|'rua'|'cep'|'manual';
export type PinAddress={street?:string;number?:string;district?:string;city?:string;cep?:string;complement?:string};
const fold=(v:string|undefined)=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
export const canonicalNumber=(v:string|undefined)=>{const n=fold(v).replace(/(\d)\s*[- ]\s*([a-z])$/,'$1$2');return /\d/.test(n)?n:'';};
export const sameNumber=(a:string|undefined,b:string|undefined)=>!!canonicalNumber(a)&&canonicalNumber(a)===canonicalNumber(b);
export const pinContext=(a:PinAddress)=>[fold(a.district),fold(a.city)||'tres lagoas',String(a.cep||'').replace(/\D/g,'')].join('|');
export const pinAddressKey=(a:PinAddress)=>[fold(a.street),canonicalNumber(a.number),pinContext(a),fold(a.complement)].join('|');
export const confidentType=(type:string|undefined)=>['building','house','street_address','premise','subpremise'].includes(String(type||'').toLowerCase());
export function selectedPinPrecision(h:{precision?:PinPrecision;street?:string;number?:string}):PinPrecision{
  return h.precision==='num'&&!!h.street?.trim()&&!!canonicalNumber(h.number)?'num':h.precision==='interp'?'interp':h.precision==='rua'?'rua':'cep';
}
export const matchingContext=(wanted:string|undefined,found:string|undefined)=>!fold(wanted)||!fold(found)||fold(wanted)===fold(found);
/** O endereço que o mapa devolveu é aceitável? Outra cidade nunca. Bairro e CEP sozinhos não chegam para recusar: em Três Lagoas
 *  os mapas e as etiquetas dão nomes diferentes ao mesmo bairro. Só recusa quando os dois contradizem (rua homónima noutro lado). */
export function contextVerdict(want:PinAddress,city:string|undefined,district:string|undefined,cep:string|undefined):'certo'|'duvida'|'outro'{
 if(!matchingContext(want.city||'Três Lagoas',city))return 'outro';
 const digits=(v:string|undefined)=>String(v||'').replace(/\D/g,''),real=(v:string)=>v.length===8&&v!=='79600000'?v:'';
 const a=real(digits(want.cep)),b=real(digits(cep)),badDistrict=!matchingContext(want.district,district),badCep=!!a&&!!b&&a!==b;
 return badDistrict&&badCep?'outro':badDistrict&&!(a&&a===b)||badCep?'duvida':'certo';
}
type RecordSnapshot=PinAddress & {id:string; kind:string;team_id:string;updated_at:string;status?:string;date?:string;geo?:PinPrecision;lat?:number;lng?:number;deleted?:boolean};
export function canApplyAutomaticPin(current:RecordSnapshot|undefined,original:RecordSnapshot,team:string|undefined):boolean{
 return !!current&&!!team&&current.kind==='delivery'&&current.id===original.id&&current.team_id===team&&original.team_id===team&&current.status==='pendente'&&original.status==='pendente'&&!current.deleted&&current.geo!=='manual'&&current.updated_at===original.updated_at&&current.date===original.date&&current.lat===original.lat&&current.lng===original.lng&&pinAddressKey(current)===pinAddressKey(original);
}
export function signaturePoint(p:{lat?:number;lng?:number}|null|undefined):string{
 return p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)?p.lat!.toFixed(6)+','+p.lng!.toFixed(6):'-';
}

export function pinRouteSignature(list:{id:string;lat?:number;lng?:number}[],base:{lat?:number;lng?:number}|null|undefined,zone:unknown,start:unknown):string{
 return 'route2:'+list.map(d=>d.id+':'+signaturePoint(d)).sort().join('|')+'#'+signaturePoint(base)+'#'+JSON.stringify(zone)+JSON.stringify(start);
}
export function legacyRouteCache(sig:unknown):boolean{return typeof sig==='string'&&!sig.startsWith('route2:')}
// Only exact legacy signature matches may resume the saved order; legacy longitude was absent.
export function legacyPinRouteSignature(list:{id:string;lat?:number}[],base:{lat?:number}|null|undefined,zone:unknown,start:unknown):string{
 return list.map(d=>d.id+d.lat!.toFixed(5)).sort().join('|')+(base?base.lat!.toFixed(5):'')+'#'+JSON.stringify(zone)+JSON.stringify(start);
}
export function canResumeLegacy(sig:unknown,list:{id:string;lat?:number}[],base:{lat?:number}|null|undefined,zone:unknown,start:unknown):boolean{
 return legacyRouteCache(sig)&&list.every(d=>Number.isFinite(d.lat))&&(!base||Number.isFinite(base.lat))&&sig===legacyPinRouteSignature(list,base,zone,start);
}
/** Com assinatura route2 compara o ponto: trocar a ordem ou chegar à porta também muda updated_at, mas não o pino. */
export const manualPinNewerThanCache=(list:{id?:string;lat?:number;lng?:number;geo?:PinPrecision;updated_at:string}[],at:string,sig?:unknown)=>list.some(d=>d.geo==='manual'&&(typeof sig==='string'&&!legacyRouteCache(sig)?!sig.includes(d.id+':'+signaturePoint(d)):d.updated_at>at));
/** Ponto sem precisão registada conta como "rua": não é trocado por uma zona de CEP. */
export const pinRank=(p:PinPrecision|undefined)=>({manual:0,num:1,interp:2,rua:3,cep:4})[p||'rua'];
export const keepsPrecision=(current:PinPrecision|undefined,next:PinPrecision|undefined)=>pinRank(next)<=pinRank(current);

type StopLike=PinAddress&{lat?:number;lng?:number;geo?:PinPrecision};
const metres=(a:StopLike,b:StopLike)=>Math.hypot((a.lat!-b.lat!)*110540,(a.lng!-b.lng!)*111320*Math.cos(a.lat!*Math.PI/180));
const cepDigits=(a:PinAddress)=>String(a.cep||'').replace(/\D/g,'');
const compatible=(a:PinAddress,b:PinAddress)=>sameNumber(a.number,b.number)&&matchingContext(a.district,b.district)&&matchingContext(a.city||'Três Lagoas',b.city||'Três Lagoas')&&matchingContext(cepDigits(a),cepDigits(b));
/** Morada da parada. `base` = rua|número já normalizados; sem rua ou número vale o ponto. */
export function stopKey(d:StopLike,base:string):string{
 if((base.startsWith('|')||base.endsWith('|'))&&(d.lat==null||d.lng==null))return '@?'; // sem rua ou número e ainda sem ponto: não dá para dizer que é a mesma parada
 return base.startsWith('|')||base.endsWith('|')?'@'+d.lat!.toFixed(4)+','+d.lng!.toFixed(4):[base,canonicalNumber(d.number),pinContext(d)].join('|');
}
/** Bairro, cidade ou CEP conhecidos dos dois lados e diferentes. */
const contextConflict=(a:PinAddress,b:PinAddress)=>!matchingContext(a.district,b.district)||!matchingContext(a.city,b.city)||!matchingContext(cepDigits(a),cepDigits(b));
const exactPin=(d:StopLike)=>d.geo==='num'||d.geo==='interp'||d.geo==='manual';
const known=(a:string,b:string)=>!!a&&!!b&&a!==b;
/** Moradas diferentes só são vizinhas se os dois pontos forem da casa: dois pontos "da rua" iguais não provam nada. */
const notNeighbours=(a:StopLike,aBase:string,b:StopLike,bBase:string)=>contextConflict(a,b)||
 ((known(canonicalNumber(a.number),canonicalNumber(b.number))||known(aBase.split('|')[0],bBase.split('|')[0]))&&!(exactPin(a)&&exactPin(b)));
/** Junta entregas da mesma parada. Rua e número iguais noutro bairro, cidade ou CEP são outra parada, mesmo no mesmo ponto.
 *  O conflito é visto contra todos do grupo: uma entrega sem bairro não serve de ponte entre dois bairros.
 *  Contexto em falta só junta até 150 m. O primeiro de cada grupo dá o ponto: o mais preciso (manual primeiro) da mesma morada. */
export function groupStops<T extends StopLike>(list:T[],baseOf:(d:T)=>string,nearM=15):T[][]{
 const groups:{base:string;keys:Set<string>;items:T[];rep:T}[]=[];
 for(const d of list){
  const base=baseOf(d);let key=stopKey(d,base);if(key==='@?')key+=groups.length;
  const addressed=!key.startsWith('@');
  const open=groups.filter(g=>!g.items.some(x=>contextConflict(x,d)));
  const same=addressed?open.find(g=>g.keys.has(key))??open.find(g=>g.base===base&&compatible(g.rep,d)&&metres(g.rep,d)<=150):undefined;
  const g=same??open.find(x=>((!addressed&&x.keys.has(key))||(nearM>0&&metres(x.rep,d)<nearM))&&!x.items.some(y=>notNeighbours(y,baseOf(y),d,base)));
  if(!g){groups.push({base,keys:new Set([key]),items:[d],rep:d});continue;}
  g.items.push(d);g.keys.add(key);
  if(addressed&&g.base===base&&compatible(g.rep,d)&&pinRank(d.geo)<pinRank(g.rep.geo))g.rep=d;
 }
 return groups.map(g=>[g.rep,...g.items.filter(x=>x!==g.rep)]);
}
export type PinIdentity={userId:string;teamId:string};
export const samePinIdentity=(a:PinIdentity|null|undefined,b:PinIdentity|null|undefined)=>!!a&&!!b&&a.userId===b.userId&&a.teamId===b.teamId;
export function canApplyManualEdit(current:RecordSnapshot|undefined,original:RecordSnapshot,team:string):boolean{
 return !!current&&current.kind==='delivery'&&current.id===original.id&&current.team_id===team&&original.team_id===team&&!current.deleted&&current.updated_at===original.updated_at&&current.status===original.status&&current.date===original.date&&current.lat===original.lat&&current.lng===original.lng&&pinAddressKey(current)===pinAddressKey(original);
}
export function exactProviderAddress(type:string|undefined,number:string|undefined,wanted:string|undefined,roadMatches:boolean,city?:string,district?:string,cep?:string,context:PinAddress={}):boolean{
 return confidentType(type)&&sameNumber(number,wanted)&&roadMatches&&!!city&&(!context.district||!!district)&&(!context.cep||!!cep)&&matchingContext(context.city,city)&&matchingContext(context.district,district)&&matchingContext(context.cep?.replace(/\D/g,''),cep?.replace(/\D/g,''));
}
