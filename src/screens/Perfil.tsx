import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {diagnosticEnabled,diagnosticCanReview,diagnosticEligibility,subscribeDiagnostic,diagnosticState} from '../lib/diagnostic'; import {DiagnosticScreen,DiagnosticReviewer} from './Diagnostic';
import { Icon } from '../components/Icon';
import { Confirm, Field, NumInput, Seg, Sheet, Toggle, TopBar, avatarFor, compressImage } from '../components/ui';
import { AddressSearch } from '../components/AddressSearch';
import { MapView } from '../components/MapView';
import { type Data, type useRoute as UR, applyTheme, getTheme, go, saveSettings, toast, type Theme } from '../lib/store';
import { appPackage } from '../lib/appLink';
import { db, fixedId, getSession, mine, patch, remove, save, wipeLocal, type AnyRec, type Profile, type Settings, type Supplier, type Vehicle } from '../lib/db';
import { CARS, FUEL_REGIONS, kmPerLFor } from '../lib/cars';
import { brl, num, shortDate, today } from '../lib/format';
import { cloudReady, signOut, syncNow, teamMembers, type SyncState } from '../lib/sync';
import { startUpgrade, supabase } from '../lib/sync';
import { Ajuda } from './Ajuda';
import { HOLIDAY_X, WEEKDAYS, changeFrom, nextHoliday } from '../lib/pay';
import { FestaSheet } from '../components/Festa';
import { seasonsOn, setSeasons } from '../lib/season';
import { NewsSheet } from '../components/News';
import { BUILD } from '../lib/version';
import { syncLabel } from '../App';
import { clearRegion, downloadRegion, offlineStatus, type OfflineStatus } from '../lib/mapOffline';
import { askNotif, notifPermission } from '../lib/notify';
import { downloadText } from './Entregas';
import { autoFuel } from '../lib/fuelAuto';
import { isMobile, useInstall } from '../components/InstallBanner';

export function Perfil({ data, route, sync }: { data: Data; route: ReturnType<typeof UR>; sync?: SyncState }) {
  const sub = route.sub;
  if (diagnosticEnabled && sub === 'diagnostic') return <Wrap title="Diagnóstico"><DiagnosticScreen /></Wrap>;
  if (diagnosticEnabled && sub === 'diagnostic-review') return <Wrap title="Revisão de diagnóstico"><DiagnosticReviewer /></Wrap>;
  if (sub === 'carro') return <Wrap title="Carro e combustível"><CarroCfg data={data} /></Wrap>;
  if (sub === 'ganhos') return <Wrap title="Ganhos"><GanhosCfg data={data} /></Wrap>;
  if (sub === 'fornecedores') return <Wrap title="Fornecedores"><Fornecedores data={data} /></Wrap>;
  if (sub === 'metas') return <Wrap title="Metas"><MetasCfg data={data} /></Wrap>;
  if (sub === 'rota') return <Wrap title="Rota e ponto de partida"><RotaCfg data={data} /></Wrap>;
  if (sub === 'mapa') return <Wrap title="Mapa offline"><MapaCfg /></Wrap>;
  if (sub === 'ajuda') return <Wrap title="Problemas e sugestões"><Ajuda /></Wrap>;
  if (sub === 'dados') return <Wrap title="Dados e cópia de segurança"><Dados data={data} /></Wrap>;
  return <Overview data={data} sync={sync} />;
}

function Wrap({ title, children }: { title: string; children: React.ReactNode }) {
  return <><TopBar title={title} backTo="perfil" /><div className="page" style={{ maxWidth: 720 }}>{children}</div></>;
}

function Overview({ data, sync }: { data: Data; sync?: SyncState }) {
  const s = getSession()!;
  const [theme, setTheme] = useState<Theme>(getTheme());
  const [members, setMembers] = useState<{ display_name: string }[]>([]);
  const [perm, setPerm] = useState(notifPermission());
  const [out, setOut] = useState(false);
  const inst = useInstall();
  const [instHelp, setInstHelp] = useState(false);
  const [tut, setTut] = useState<false | 'curto' | 'longo' | 'boas'>(false);
  const [sounds, setSounds] = useState(() => { try { return localStorage.getItem('b2-sons') !== '0'; } catch { return true; } });
  useEffect(() => { teamMembers().then(setMembers); }, []);
  const [isAdmin, setIsAdmin] = useState(false);
  const [diagReviewer,setDiagReviewer]=useState(false);const [diagEligible,setDiagEligible]=useState(false);const diagSession=useSyncExternalStore(subscribeDiagnostic,diagnosticState);useEffect(()=>{if(diagSession.session||diagSession.pendingRevoke)setDiagEligible(false)},[diagSession.session?.id,diagSession.pendingRevoke]);useEffect(()=>{let on=true;setDiagReviewer(false);setDiagEligible(false);if(diagnosticEnabled&&s.mode==='cloud'){void diagnosticCanReview().then(v=>{if(on)setDiagReviewer(v)});void diagnosticEligibility().then(v=>{if(on)setDiagEligible(!!v)})}return()=>{on=false}},[s.userId,s.mode]);
  useEffect(() => { if (s.mode === 'cloud' && supabase) void supabase.rpc('is_app_admin').then(({ data }) => setIsAdmin(data === true), () => {}); }, [s.mode]);
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
  const items: [string, string, string, string][] = [
    ...(diagnosticEnabled && s.mode==='cloud' && (diagEligible||!!diagSession.session||!!diagSession.pendingRevoke) ? [['perfil/diagnostic','route','Compartilhar diagnóstico','Opcional; somente categorias e contagens'] as [string,string,string,string]] : []),
    ...(diagnosticEnabled && diagReviewer ? [['perfil/diagnostic-review','bars','Revisão de diagnóstico','Consulta com consentimento'] as [string,string,string,string]] : []),
    ['perfil/ajuda', 'chat', 'Problemas e sugestões', 'Reportar um erro, sugerir melhorias ou tirar dúvidas'],
    ['perfil/carro', 'car', 'Carro e combustível', `${data.vehicle?.model || '—'} · ${brl(data.settings.fuelPrice)}/L`],
    ['perfil/ganhos', 'dollar', 'Ganhos e divisão', `${brl(data.settings.payDefault)} por pacote${(data.settings.payHolidayX ?? 1) !== 1 ? ` · feriado ${data.settings.payHolidayX}×` : ''} · ${data.settings.splitMode === 'metade' ? 'meio a meio' : 'por entregas'}`],
    ['perfil/fornecedores', 'tag', 'Fornecedores', `${data.suppliers.length} cadastrados`],
    ['perfil/metas', 'target', 'Metas', data.settings.goals.profitWeek || data.settings.goals.profitMonth ? `${brl(data.settings.goals.profitWeek)}/semana · ${brl(data.settings.goals.profitMonth)}/mês` : 'Ainda não definidas'],
    ['perfil/rota', 'route', 'Rota e ponto de partida', data.settings.base?.label || 'Base não definida'],
    ['perfil/mapa', 'download', 'Mapa offline', 'Três Lagoas para usar sem internet'],
    ['carro', 'wrench', 'Checklist e danos do carro', ''],
    ['perfil/dados', 'layers', 'Dados e cópia de segurança', 'Exportar, importar, limpar'],
    ...(isAdmin ? [['admin', 'bars', 'Painel de administrador', 'Contas, equipes e relatórios de rota'] as [string, string, string, string]] : []),
  ];
  return (
    <>
      <TopBar title="Perfil" noBack />
      <div className="page" style={{ maxWidth: 760 }}>
        <div className="card">
          <div className="row">
            <label className="avatar-edit" title="Mudar a minha foto">
              <img className="avatar" src={avatarFor(s.name)} alt="" style={{ width: 72, height: 72, borderColor: 'var(--brand-100)' }} />
              <span className="cam"><Icon name="camera" size={14} /></span>
              <input type="file" accept="image/*" hidden onChange={async e => {
                const f = e.target.files?.[0]; e.target.value = '';
                if (!f) return;
                const b = await compressImage(f, 320, 0.8);
                const url = await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); });
                await save<Profile>({ id: await fixedId('profile', s.name.toLowerCase()), kind: 'profile', name: s.name, photo: url } as any);
                toast('Foto atualizada 📸');
              }} />
            </label>
            <div className="grow">
              <h2>{s.name}</h2>
              <p className="small muted">{s.email || (s.mode === 'local' ? 'Só neste aparelho' : '')}</p>
              <span className="chip purple" style={{ marginTop: 4 }}><Icon name={s.mode === 'cloud' ? 'cloudCheck' : 'lock'} size={12} /> {syncLabel(sync)}</span>
            </div>
            {s.mode === 'cloud' && <button className="iconbtn" aria-label="Sincronizar agora" onClick={() => { void syncNow(); toast('A sincronizar…', 'info'); }}><Icon name="refresh" /></button>}
          </div>
          {s.mode === 'cloud' && (
            <div className="callout info" style={{ marginTop: 12 }}>
              <Icon name="users" />
              <div className="grow">
                <p><b>Equipe:</b> {s.teamName} · {members.map(m => m.display_name).join(' e ') || '…'}</p>
                <p className="small">Código de convite: <b style={{ letterSpacing: '.18em', fontSize: '1.05rem' }}>{s.inviteCode}</b></p>
              </div>
              <button className="btn soft sm" onClick={async () => { try { await navigator.clipboard.writeText(s.inviteCode || ''); toast('Código copiado'); } catch { toast(s.inviteCode || '', 'info'); } }}>Copiar</button>
            </div>
          )}
          {s.mode === 'local' && cloudReady && <button className="btn lime sm" style={{ marginTop: 10 }} onClick={() => void startUpgrade()}><Icon name="cloud" size={16} /> Criar conta e guardar os dados na nuvem</button>}
        </div>

        {!inst.installed && (
          <div className="card col install-card">
            <div className="row">
              <span className="badge-ic" style={{ background: 'var(--lime)', color: 'var(--lime-ink)' }}><Icon name="download" /></span>
              <div className="grow"><h3>Instalar o app</h3><p className="small muted">Fica com ícone no ecrã, abre mais rápido e funciona sem internet.</p></div>
            </div>
            <button className="btn lime block" onClick={async () => {
              if (inst.ready) { const ok = await inst.prompt(); toast(ok ? 'A instalar o B2 Rota… 🎉' : 'Pode instalar quando quiser.', ok ? 'ok' : 'info'); }
              else setInstHelp(true);
            }}><Icon name="download" size={18} /> Instalar agora</button>
            {instHelp && (
              <div className="callout info small" style={{ alignItems: 'flex-start' }}>
                <Icon name="info" />
                {inst.ios
                  ? <p>No iPhone: toque em <b>Partilhar</b> (o quadrado com a seta, em baixo no Safari) e depois em <b>“Adicionar ao ecrã principal”</b>.</p>
                  : <p>Abra o menu <b>⋮</b> do Chrome (canto de cima) e toque em <b>“Instalar app”</b> ou <b>“Adicionar ao ecrã principal”</b>. Se não aparecer, abra este endereço no Chrome.</p>}
              </div>
            )}
          </div>
        )}

        <div className="card pad0">
          <div className="list">
            {items.map(([k, i, t, sub]) => (
              <a key={k} className="li" href={'#' + k}>
                <span className="badge-ic"><Icon name={i} size={18} /></span>
                <span className="col grow" style={{ gap: 0 }}><span className="t">{t}</span>{sub && <span className="s">{sub}</span>}</span>
                <Icon name="right" size={18} />
              </a>
            ))}
          </div>
        </div>

        <div className="card col">
          <div className="row between"><span><b>Tema</b></span></div>
          <Seg value={theme} onChange={t => { setTheme(t); applyTheme(t); }} options={[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']]} />
          <div className="row between" style={{ marginTop: 6 }}>
            <span><b>Notificações</b><br /><span className="small muted">Lembretes do plano e da revisão</span></span>
            {perm === 'granted' ? <span className="chip good">Ativas</span> : perm === 'unsupported' ? <span className="chip gray">Indisponível</span> : <button className="btn soft sm" onClick={async () => setPerm(await askNotif() as any)}>Ativar</button>}
          </div>
          <div className="row between"><span><b>Sons e voz</b><br /><span className="small muted">Som do mascote e resumo do dia falado</span></span><Toggle checked={sounds} onChange={v => { setSounds(v); try { localStorage.setItem('b2-sons', v ? '1' : '0'); localStorage.setItem('b2-voz', v ? '1' : '0'); } catch { /* */ } }} /></div>
          {data.profiles.some(p => p.name.toLowerCase() === s.name.toLowerCase() && p.photo) && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { await save<Profile>({ id: await fixedId('profile', s.name.toLowerCase()), kind: 'profile', name: s.name, photo: '' } as any); toast('Voltou à foto padrão', 'info'); }}>Voltar à foto padrão</button>}

        </div>

        <FestasCard />
        <NewsCard />
        <div className="card col" style={{ gap: 4 }}>
          <h3>Vídeos de ajuda</h3>
          <p className="small muted" style={{ marginTop: -2 }}>Veja como tirar o máximo do app.</p>
          {([
            ['boas', 'Boas-vindas do B2-Bot', 'O que o app faz por si', '10 s'],
            ['curto', 'Tutorial rápido', 'Da lista do dia à rota pronta', '1 min'],
            ['longo', 'Tutorial completo', 'Todas as funções, passo a passo', '2 min 30'],
          ] as const).map(([k, t, d, len]) => (
            <button key={k} className="video-row" onClick={() => setTut(k)}>
              <span className="video-thumb"><Icon name="play" size={18} /></span>
              <span className="grow" style={{ textAlign: 'left', minWidth: 0 }}><b>{t}</b><br /><span className="small muted">{d}</span></span>
              <span className="chip gray">{len}</span>
            </button>
          ))}
          {/^(b[aá]r|bea)/i.test(s.name.trim()) && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { await db.meta.delete('welcome:' + s.name); location.reload(); }}>Ver de novo o meu vídeo de boas-vindas</button>}
        </div>

        <button className="btn danger" onClick={() => setOut(true)}><Icon name="logout" size={18} /> Sair</button>
        <p className="tiny muted" style={{ textAlign: 'center' }}>B2 Rota · feito em Três Lagoas/MS</p>
      </div>
      <Sheet open={!!tut} onClose={() => setTut(false)} title="Como usar o B2 Rota" wide>
        <video key={String(tut)} src={tut === 'longo' ? '/media/tutorial-longo-b2-rota.mp4' : tut === 'boas' ? '/media/welcome-geral.mp4' : '/media/tutorial-b2-rota.mp4'} controls autoPlay playsInline preload="metadata" style={{ width: '100%', borderRadius: 16, background: '#000', maxHeight: '70dvh' }} />
      </Sheet>
      <Confirm open={out} onClose={() => setOut(false)} title="Sair da conta?" text={s.mode === 'local' ? 'Os dados continuam guardados neste aparelho.' : `Os dados ficam guardados na nuvem.${(sync?.pending || 0) > 0 ? ` Atenção: ${sync!.pending} alteração(ões) ainda por enviar.` : ''}`} ok="Sair" danger onOk={async () => { await signOut(); }} />
    </>
  );
}

function CarroCfg({ data }: { data: Data }) {
  const v = data.vehicle;
  const s = data.settings;
  const [f, setF] = useState({ model: v?.model || '', fuel: v?.fuel || 'etanol', kmPerL: v?.kmPerL as number | undefined, plate: v?.plate || '', year: v?.year || '', odometer: v?.odometer as number | undefined });
  const [price, setPrice] = useState<number | undefined>(s.fuelPrice);
  const [region, setRegion] = useState(s.fuelRegion);
  const [maint, setMaint] = useState<number | undefined>(s.maintPerKm);
  const ref = FUEL_REGIONS.find(r => r.city === region);
  const [auto, setAuto] = useState(s.fuelAuto !== false);
  const ok = async () => {
    if (!f.kmPerL || !price) return toast('Preencha consumo e preço.', 'err');
    await save<Vehicle>({ ...(v || {}), id: v?.id || await fixedId('vehicle'), kind: 'vehicle', ...f, kmPerL: f.kmPerL, plate: f.plate.toUpperCase() } as any);
    await saveSettings(s, { fuelPrice: price, fuelRegion: region, maintPerKm: maint ?? 0.25, fuelAuto: auto });
    toast('Guardado'); go('perfil');
  };
  return (
    <div className="col">
      <div className="card col">
        <Field label="Modelo"><input className="input" list="cars2" value={f.model} onChange={e => { const k = kmPerLFor(e.target.value, f.fuel as any); setF({ ...f, model: e.target.value, kmPerL: k ?? f.kmPerL }); }} /><datalist id="cars2">{CARS.map(c => <option key={c.name} value={c.name} />)}</datalist></Field>
        <div className="form-grid">
          <Field className="s3" label="Combustível"><select className="input" value={f.fuel} onChange={e => setF({ ...f, fuel: e.target.value as any, kmPerL: kmPerLFor(f.model, e.target.value as any) ?? f.kmPerL })}><option value="etanol">Etanol</option><option value="gasolina">Gasolina</option><option value="flex">Flex</option><option value="diesel">Diesel</option></select></Field>
          <Field className="s3" label="Consumo (cidade)"><NumInput value={f.kmPerL} onChange={x => setF({ ...f, kmPerL: x })} suffix="km/L" decimals={1} /></Field>
          <Field className="s2" label="Placa"><input className="input" value={f.plate} onChange={e => setF({ ...f, plate: e.target.value })} /></Field>
          <Field className="s2" label="Ano"><input className="input" value={f.year} onChange={e => setF({ ...f, year: e.target.value })} /></Field>
          <Field className="s2" label="Km atual"><NumInput value={f.odometer} onChange={x => setF({ ...f, odometer: x })} decimals={0} /></Field>
        </div>
      </div>
      <div className="card col">
        <Field label="Cidade de referência"><select className="input" value={region} onChange={e => setRegion(e.target.value)}>{FUEL_REGIONS.map(r => <option key={r.city}>{r.city}</option>)}</select></Field>
        <Field label="Preço pago por litro" hint={ref ? `Gasolina em ${ref.city}: ${brl(ref.price)} (${ref.ref}). Ao lançar um abastecimento com litros, o app sugere o preço real.` : undefined}><NumInput value={price} onChange={setPrice} prefix="R$" suffix="/L" /></Field>
        <label className="row between"><span><b>Atualizar o preço sozinho</b><br /><span className="small muted">{s.fuelRef ? `Último: ${s.fuelRef}` : 'Média semanal da ANP em Três Lagoas'}</span></span><Toggle checked={auto} onChange={setAuto} /></label>
        <button type="button" className="btn soft sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { const j: any = await autoFuel({ ...s, fuelAuto: true }, data.vehicle, true); if (j?.ok) { const k = f.fuel === 'etanol' ? 'etanol' : 'gasolina'; if (j.prices[k]) setPrice(j.prices[k].price); toast('Preço da ANP carregado'); } }}><Icon name="refresh" size={16} /> Buscar preço da ANP agora</button>
        <Field label="Reserva de manutenção"><NumInput value={maint} onChange={setMaint} prefix="R$" suffix="/km" /></Field>
        {price && f.kmPerL && <p className="small">Custo por km: <b>{brl(price / f.kmPerL + (maint || 0))}</b></p>}
      </div>
      <button className="btn lime lg block" onClick={ok}>Guardar</button>
    </div>
  );
}

function GanhosCfg({ data }: { data: Data }) {
  const s = data.settings;
  const [pay, setPay] = useState<number | undefined>(s.payDefault);
  const [split, setSplit] = useState(s.splitMode);
  const [minH, setMinH] = useState<number | undefined>(s.minPerHour);
  const [cycle, setCycle] = useState<'semanal' | 'mensal'>(s.payCycle || 'semanal');
  const [wd, setWd] = useState(s.payWeekday ?? 3);
  const [md, setMd] = useState<number | undefined>(s.payMonthDay ?? 5);
  const [past, setPast] = useState(false);
  const [hx, setHx] = useState(s.payHolidayX ?? HOLIDAY_X); const [days, setDays] = useState<Record<number, number>>(s.payDays || {}); const [dates, setDates] = useState<Record<string, number>>(s.payDates || {});
  return (
    <div className="col">
      <div className="card col">
        <Field label="Valor por pacote" hint="Vários pacotes no mesmo endereço contam todos. Cada fornecedor pode ter o seu valor."><NumInput value={pay} onChange={setPay} prefix="R$" /></Field>
        {pay !== s.payDefault && <PastToggle on={past} set={setPast} old={s.payDefault} />}
        <div className="field"><span className="lbl">Como dividir o lucro entre as duas</span><Seg value={split} onChange={setSplit} options={[['entregas', 'Pelas entregas de cada uma'], ['metade', 'Meio a meio']]} /></div>
        <Field label="Mínimo que compensa por hora" hint="Usado no “Vale a pena?”."><NumInput value={minH} onChange={setMinH} prefix="R$" suffix="/h" /></Field>
      </div>
      <PayDays base={pay || s.payDefault} hx={hx} setHx={setHx} days={days} setDays={setDays} dates={dates} setDates={setDates} />
      <div className="card col">
        <h3>Quando recebem</h3>
        <Seg value={cycle} onChange={setCycle} options={[['semanal', 'Toda semana'], ['mensal', 'Uma vez por mês']]} />
        {cycle === 'semanal'
          ? <Field label="Dia do pagamento" hint="Paga as entregas da semana anterior (segunda a domingo)."><select className="input" value={wd} onChange={e => setWd(Number(e.target.value))}>{['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map((d, i) => <option key={i} value={i}>{d}</option>)}</select></Field>
          : <Field label="Dia do mês" hint="Paga as entregas do mês anterior."><NumInput value={md} onChange={setMd} decimals={0} /></Field>}
      </div>
      <button className="btn lime lg block" onClick={async () => { const np = pay || 3; await saveSettings(s, { payDefault: np, payLog: np === s.payDefault ? s.payLog : past ? [] : changeFrom(s.payLog, s.payDefault, today()), payHolidayX: hx, payDays: days, payDates: dates, splitMode: split, minPerHour: minH || 0, payCycle: cycle, payWeekday: wd, payMonthDay: Math.min(28, Math.max(1, md || 5)) }); toast('Guardado'); go('perfil'); }}>Guardar</button>
    </div>
  );
}

function Fornecedores({ data }: { data: Data }) {
  const [edit, setEdit] = useState<Supplier | 'new' | null>(null);
  const [name, setName] = useState(''); const [pay, setPay] = useState<number | undefined>(); const [color, setColor] = useState('#6b21d6');
  const [appName, setAppName] = useState(''); const [appLink, setAppLink] = useState('');
  const [del, setDel] = useState(false); const [past, setPast] = useState(false);
  useEffect(() => { setPast(false); if (edit && edit !== 'new') { setName(edit.name); setPay(edit.pay); setColor(edit.color); setAppName(edit.appName || ''); setAppLink(edit.appLink || ''); } else if (edit) { setName(''); setPay(data.settings.payDefault); setColor('#6b21d6'); setAppName(''); setAppLink(''); } }, [edit]);
  const count = (id: string) => data.deliveries.filter(d => d.supplierId === id).length;
  return (
    <div className="col">
      <div className="card pad0">
        <div className="list">
          {data.suppliers.length === 0 && <p className="muted small" style={{ padding: 16 }}>Nenhum fornecedor. Todas as entregas usam o valor padrão de {brl(data.settings.payDefault)}.</p>}
          {data.suppliers.map(s => (
            <button key={s.id} className="li" onClick={() => setEdit(s)}>
              <span className="badge-ic" style={{ background: s.color + '22', color: s.color }}><Icon name="tag" size={18} /></span>
              <span className="col grow" style={{ gap: 0 }}><span className="t">{s.name}</span><span className="s">{count(s.id)} entregas</span></span>
              <b className="num">{brl(s.pay)}</b><Icon name="right" size={18} />
            </button>
          ))}
        </div>
      </div>
      <button className="btn lime block" onClick={() => setEdit('new')}><Icon name="plus" size={18} /> Novo fornecedor</button>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Novo fornecedor' : 'Fornecedor'}>
        <div className="col">
          <Field label="Nome"><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Shopee, TikTok Shop…" /></Field>
          <div className="form-grid">
            <Field className="s4" label="Valor por pacote"><NumInput value={pay} onChange={setPay} prefix="R$" /></Field>
            <Field className="s2" label="Cor"><input className="input" type="color" value={color} onChange={e => setColor(e.target.value)} style={{ padding: 6 }} /></Field>
          </div>
          {edit && edit !== 'new' && pay !== edit.pay && <PastToggle on={past} set={setPast} old={edit.pay} />}
          <p className="small muted">Feriados e dias especiais valem para todos: Perfil → Ganhos e divisão.</p>
          <div className="card col" style={{ background: 'var(--surface)' }}>
            <b>App onde confirmam as entregas</b>
            <p className="small muted">Ex.: Azul Logística. Na Play Store, abra o app deles → ⋮ → Partilhar → Copiar link, e cole aqui. Depois de cada entrega aparece o botão para o abrir.</p>
            <Field label="Nome do app"><input className="input" value={appName} onChange={e => setAppName(e.target.value)} placeholder="Azul" /></Field>
            <Field label="Link da Play Store (ou do app)"><input className="input" value={appLink} onChange={e => setAppLink(e.target.value)} placeholder="https://play.google.com/store/apps/details?id=…" /></Field>
            {appLink && !appPackage(appLink) && !/^[a-z][\w+.-]*:/i.test(appLink) && <p className="small" style={{ color: 'var(--warn)' }}>Este link não parece da Play Store. Copie pelo botão “Partilhar” da página do app.</p>}
          </div>
          <button className="btn lime lg block" onClick={async () => { if (!name.trim()) return; await save<Supplier>({ ...(edit !== 'new' && edit ? edit : {}), kind: 'supplier', name: name.trim(), pay: pay || 0, payLog: edit && edit !== 'new' && (pay || 0) !== edit.pay ? (past ? [] : changeFrom(edit.payLog, edit.pay, today())) : edit && edit !== 'new' ? edit.payLog : undefined, color, appName: appName.trim() || undefined, appLink: appLink.trim() || undefined } as any); toast('Guardado'); setEdit(null); }}>Guardar</button>
          {edit && edit !== 'new' && <button className="btn danger" onClick={() => setDel(true)}>Apagar</button>}
        </div>
      </Sheet>
      <Confirm open={del} onClose={() => setDel(false)} title="Apagar fornecedor?" text="As entregas dele passam a usar o valor padrão." ok="Apagar" danger onOk={async () => { if (edit && edit !== 'new') { await remove(edit.id); setEdit(null); } }} />
    </div>
  );
}

function MetasCfg({ data }: { data: Data }) {
  const s = data.settings;
  const [g, setG] = useState({ ...s.goals });
  const [hours, setHours] = useState<number | undefined>(s.hoursPerDay);
  const [days, setDays] = useState<number | undefined>(s.daysPerWeek);
  const F = (k: keyof typeof g, l: string, money = true) => <Field className="s2" label={l}><NumInput value={g[k]} onChange={v => setG({ ...g, [k]: v || 0 })} prefix={money ? 'R$' : undefined} decimals={0} /></Field>;
  return (
    <div className="col">
      <div className="card col"><h3>Lucro</h3><div className="form-grid">{F('profitDay', 'Por dia')}{F('profitWeek', 'Por semana')}{F('profitMonth', 'Por mês')}</div></div>
      <div className="card col"><h3>Entregas</h3><div className="form-grid">{F('delDay', 'Por dia', false)}{F('delWeek', 'Por semana', false)}{F('delMonth', 'Por mês', false)}</div></div>
      <div className="card col"><h3>Teto de gastos</h3><p className="small muted">Combustível + manutenção + extras + perdas. O app avisa quando passar.</p><div className="form-grid"><Field className="s3" label="Por semana"><NumInput value={g.spendWeek} onChange={v => setG({ ...g, spendWeek: v || 0 })} prefix="R$" decimals={0} /></Field><Field className="s3" label="Por mês"><NumInput value={g.spendMonth} onChange={v => setG({ ...g, spendMonth: v || 0 })} prefix="R$" decimals={0} /></Field></div></div>
      <div className="card col"><h3>Rotina</h3><div className="form-grid"><Field className="s3" label="Horas por dia"><NumInput value={hours} onChange={setHours} suffix="h" decimals={1} /></Field><Field className="s3" label="Dias por semana"><NumInput value={days} onChange={setDays} decimals={0} /></Field></div></div>
      <button className="btn lime lg block" onClick={async () => { await saveSettings(s, { goals: g, hoursPerDay: hours || 8, daysPerWeek: days || 6 }); toast('Metas guardadas 🎯'); go('perfil'); }}>Guardar metas</button>
    </div>
  );
}

function RotaCfg({ data }: { data: Data }) {
  const s = data.settings;
  const [base, setBase] = useState(s.base);
  const [ret, setRet] = useState(s.endAtBase);
  const [cap, setCap] = useState<number | undefined>(s.tripCapacity);
  const [speed, setSpeed] = useState<number | undefined>(s.speedKmh);
  const [stop, setStop] = useState<number | undefined>(s.stopMin);
  const [detour, setDetour] = useState<number | undefined>(s.detour);
  return (
    <div className="col">
      <div className="card col">
        <h3>Ponto de partida (base)</h3>
        <AddressSearch onPick={h => Number.isFinite(h.lat) && setBase({ lat: h.lat, lng: h.lng, label: [h.label, h.district].filter(Boolean).join(' · ') })} placeholder="Morada da base ou CEP" />
        <MapView pins={base ? [{ id: 'b', ...base, label: 'B', cls: 'base' }] : []} fitKey={base ? base.lat + ',' + base.lng : 'x'} onPick={p => setBase({ ...p, label: 'Ponto marcado no mapa' })} />
        <p className="hint">Também pode tocar no mapa para marcar.</p>
        {base && <p className="small"><b>Base:</b> {base.label}</p>}
        <label className="row between"><span>Voltar à base no fim</span><Toggle checked={ret} onChange={setRet} /></label>
      </div>
      <div className="card col">
        <div className="form-grid">
          <Field className="s3" label="Pacotes por viagem"><NumInput value={cap} onChange={setCap} decimals={0} /></Field>
          <Field className="s3" label="Minutos por paragem"><NumInput value={stop} onChange={setStop} decimals={1} suffix="min" /></Field>
          <Field className="s3" label="Velocidade média" hint="Só sem internet"><NumInput value={speed} onChange={setSpeed} decimals={0} suffix="km/h" /></Field>
          <Field className="s3" label="Fator de desvio" hint="Linha reta × fator, sem internet"><NumInput value={detour} onChange={setDetour} decimals={2} /></Field>
        </div>
      </div>
      <button className="btn lime lg block" onClick={async () => { await saveSettings(s, { base, endAtBase: ret, tripCapacity: cap || 40, speedKmh: speed || 28, stopMin: stop ?? 4, detour: detour || 1.3 }); toast('Guardado'); go('perfil'); }}>Guardar</button>
    </div>
  );
}

function MapaCfg() {
  const [st, setSt] = useState<OfflineStatus | null>(null);
  const [prog, setProg] = useState<[number, number] | null>(null);
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => { offlineStatus().then(setSt); }, []);
  const start = async () => {
    if (!navigator.onLine) return toast('Precisa de internet para baixar (de preferência Wi-Fi).', 'err');
    ctl.current = new AbortController();
    setProg([0, 1]);
    try {
      const r = await downloadRegion((a, b) => setProg([a, b]), ctl.current.signal);
      setSt(r); toast(r.failed ? `Mapa baixado (${r.failed} partes falharam, tente de novo)` : 'Mapa de Três Lagoas pronto para usar offline 🗺️', r.failed ? 'info' : 'ok');
    } catch (e: any) { if (e?.name !== 'AbortError') toast(e.message || 'Falhou o download', 'err'); }
    finally { setProg(null); }
  };
  return (
    <div className="col">
      <div className="card col">
        <div className="row"><span className="badge-ic"><Icon name="layers" /></span><div className="grow"><h3>Três Lagoas e arredores</h3><p className="small muted">Ruas, nomes e números de toda a cidade. Uns poucos MB.</p></div></div>
        {st ? <div className="callout good"><Icon name="checkCircle" /><p>Baixado em {shortDate(st.at.slice(0, 10))} · {st.tiles} partes{st.bytes ? ` · ${num(st.bytes / 1048576)} MB` : ''}. O mapa já abre sem internet.</p></div>
          : <div className="callout warn"><Icon name="wifiOff" /><p>Ainda não baixado. Sem internet o mapa fica em branco (a lista e a rota continuam a funcionar).</p></div>}
        {prog ? (
          <>
            <div className="bar"><i style={{ width: `${(prog[0] / prog[1]) * 100}%` }} /></div>
            <p className="small muted">{prog[0]} de {prog[1]}…</p>
            <button className="btn line" onClick={() => ctl.current?.abort()}>Cancelar</button>
          </>
        ) : (
          <button className="btn lime lg block" onClick={start}><Icon name="download" /> {st ? 'Atualizar mapa' : 'Baixar mapa de Três Lagoas'}</button>
        )}
        {st && !prog && <button className="btn ghost sm" onClick={async () => { await clearRegion(); setSt(null); toast('Mapa offline removido', 'info'); }}>Remover mapa do aparelho</button>}
      </div>
      <div className="card"><p className="small muted">Dica: otimize a rota do dia ainda com internet. O desenho pelas ruas fica guardado e funciona offline. Sem internet o app ainda ordena as entregas, por estimativa.</p></div>
    </div>
  );
}

function Dados({ data }: { data: Data }) {
  const [wipe, setWipe] = useState(false);
  const exportAll = async () => {
    const recs = (await db.recs.toArray()).filter(r => !r.deleted && mine(r));
    downloadText(`b2rota-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'b2-rota', version: 1, at: new Date().toISOString(), recs }, null, 1), 'application/json');
  };
  const importAll = async (f?: File) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const recs: AnyRec[] = j.recs || [];
      let n = 0, other = 0;
      for (const r of recs) {
        if (!r.kind) continue;
        const id = r.kind === 'settings' ? await fixedId('settings') : r.kind === 'vehicle' && String(r.id).startsWith('vehicle:') ? await fixedId('vehicle') : r.id;
        const existing = await db.recs.get(id);
        if (existing && !mine(existing)) { other++; continue; } // guardado aqui para outra conta ou para o modo sem conta
        if (existing && existing.updated_at >= r.updated_at) continue;
        await save({ ...(r as any), id, team_id: undefined }); n++; // importar é escolha da pessoa: entra na conta aberta
      }
      toast(`${n} registos importados` + (other ? ` · ${other} ignorados (são de outra conta neste aparelho)` : ''));
    } catch { toast('Ficheiro inválido', 'err'); }
  };
  return (
    <div className="col">
      <div className="card col">
        <p className="muted small">{data.deliveries.length} entregas · {data.expenses.length} despesas · {data.bills.length} contas guardadas.</p>
        <button className="btn soft" onClick={exportAll}><Icon name="download" size={18} /> Exportar cópia (JSON)</button>
        <label className="btn soft" style={{ cursor: 'pointer' }}><Icon name="upload" size={18} /> Importar cópia<input type="file" accept="application/json,.json" hidden onChange={e => importAll(e.target.files?.[0])} /></label>
        <p className="hint">Com conta na nuvem os dados já ficam guardados e partilhados. A cópia serve para passar do modo “só neste aparelho” para a conta.</p>
      </div>
      <button className="btn danger" onClick={() => setWipe(true)}><Icon name="trash" size={18} /> Limpar dados deste aparelho</button>
      <Confirm open={wipe} onClose={() => setWipe(false)} title="Limpar este aparelho?" text={getSession()?.mode === 'cloud' ? 'Apaga a cópia local desta conta. Os dados na nuvem ficam e voltam ao entrar de novo. O que ainda falta enviar continua guardado aqui.' : 'ATENÇÃO: sem conta na nuvem, isto apaga para sempre tudo o que é deste perfil. Exporte uma cópia antes.'} ok="Limpar" danger onOk={async () => { await wipeLocal(); await signOut(); location.reload(); }} />
    </div>
  );
}

export const _p = patch;
export type _S = Settings;

function FestasCard() {
  const [on, setOn] = useState(seasonsOn); const [open, setOpen] = useState(false);
  return (
    <div className="card col" style={{ gap: 12 }}>
      <div className="row between"><span><b>Clima de festa</b><br /><span className="small muted">Mascote fantasiado, cores e animações nas festas do ano</span></span><Toggle checked={on} onChange={v => { setOn(v); setSeasons(v); }} /></div>
      <button className="btn soft sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}><Icon name="calendar" size={16} /> Ver as festas do ano</button>
      <FestaSheet open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
function NewsCard() {
  const [open, setOpen] = useState(false);
  return <>
    <button className="card row" style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => setOpen(true)}>
      <span className="badge-ic"><Icon name="sparkle" size={18} /></span>
      <span className="grow"><b>Novidades</b><br /><span className="small muted">Versão {BUILD.split('-')[0]}</span></span><Icon name="right" size={18} />
    </button>
    <NewsSheet open={open} onClose={() => setOpen(false)} />
  </>;
}

function PastToggle({ on, set, old }: { on: boolean; set: (v: boolean) => void; old: number }) {
  return <div className="row between" style={{ gap: 12 }}><span className="small">{on ? 'O valor novo vale também para os dias que já passaram.' : `O valor novo vale a partir de hoje. Os dias anteriores ficam com ${brl(old)}.`}<br /><b>Mudar também os dias anteriores</b></span><Toggle checked={on} onChange={set} label="Mudar também os dias anteriores" /></div>;
}

const FACTORS: [number, string][] = [[1, 'Normal'], [1.5, '1,5×'], [2, 'Dobro'], [3, 'Triplo']];
const XSelect = ({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) => (
  <select className="input" aria-label={label} style={{ width: 118, flex: 'none' }} value={value} onChange={e => onChange(Number(e.target.value))}>
    {FACTORS.some(f => f[0] === value) ? null : <option value={value}>{num(value, 2)}×</option>}{FACTORS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
  </select>
);
/** Dias que pagam diferente: feriados, dias da semana e datas combinadas. */
function PayDays({ base, hx, setHx, days, setDays, dates, setDates }: { base: number; hx: number; setHx: (n: number) => void; days: Record<number, number>; setDays: (d: Record<number, number>) => void; dates: Record<string, number>; setDates: (d: Record<string, number>) => void }) {
  const [nd, setNd] = useState(''); const [nx, setNx] = useState(2);
  const nh = nextHoliday(today()); const next = nh ? `${nh.name}, ${shortDate(nh.date)}` : '';
  return (
    <div className="card col">
      <h3>Dias que pagam diferente</h3>
      <div className="row between" style={{ gap: 12 }}><span><b>Feriados</b><br /><span className="small muted">{hx !== 1 ? `${brl(base * hx)} por pacote. ` : ''}Nacionais, de MS e de Três Lagoas. Próximo: {next}</span></span><XSelect label="Quanto paga no feriado" value={hx} onChange={setHx} /></div>
      <details open={Object.values(days).some(x => x !== 1)}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, padding: '6px 0' }}>Dias da semana{Object.entries(days).filter(([, x]) => x !== 1).map(([k, x]) => ` · ${WEEKDAYS[+k]} ${num(x, 1)}×`).join('')}</summary>
        <div className="col" style={{ gap: 8, marginTop: 6 }}>{[1, 2, 3, 4, 5, 6, 0].map(k => <div key={k} className="row between"><span>{WEEKDAYS[k]}</span><XSelect label={`Quanto paga: ${WEEKDAYS[k]}`} value={days[k] ?? 1} onChange={v => { const n = { ...days }; if (v === 1) delete n[k]; else n[k] = v; setDays(n); }} /></div>)}</div>
      </details>
      <b>Datas combinadas</b>
      <p className="small muted" style={{ marginTop: -6 }}>Negociou um valor para um dia? Marque aqui. Também serve para um feriado que paga normal.</p>
      {Object.entries(dates).sort().map(([d, x]) => <div key={d} className="row between"><span>{shortDate(d)}/{d.slice(0, 4)} · {brl(base * x)} por pacote</span><button className="iconbtn ghost" aria-label={`Tirar ${shortDate(d)}`} onClick={() => { const n = { ...dates }; delete n[d]; setDates(n); }}><Icon name="x" size={18} /></button></div>)}
      <div className="row" style={{ gap: 8 }}><input className="input grow" type="date" aria-label="Data combinada" value={nd} onChange={e => setNd(e.target.value)} style={{ minWidth: 0 }} /><XSelect label="Quanto paga nessa data" value={nx} onChange={setNx} /><button className="btn soft sm" disabled={!nd} onClick={() => { setDates({ ...dates, [nd]: nx }); setNd(''); }}>Juntar</button></div>
      <p className="tiny muted">Se um feriado cair num dia que também paga mais, vale o maior dos dois. Toque em Guardar no fim.</p>
    </div>
  );
}
