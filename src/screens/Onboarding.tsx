import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Field, NumInput, Toggle } from '../components/ui';
import { AddressSearch } from '../components/AddressSearch';
import { CARS, kmPerLFor } from '../lib/cars';
import { fixedId, save, getSession, type Settings, type Supplier, type Vehicle, type Place } from '../lib/db';
import { saveSettings, toast, type Data } from '../lib/store';
import { brl } from '../lib/format';
import { fixNow } from '../lib/device';

const SUP_PRESETS = [
  { name: 'Shopee', color: '#ee4d2d' }, { name: 'Mercado Livre', color: '#ffd400' }, { name: 'Amazon', color: '#ff9900' },
  { name: 'Total Express', color: '#0057b8' }, { name: 'TikTok Shop', color: '#111111' }, { name: 'J&T Express', color: '#d71920' },
  { name: 'Loggi', color: '#00baff' }, { name: 'Jadlog', color: '#e30613' },
];

// Primeira configuração: uma pergunta por tela, para o app calcular tudo certo desde o primeiro dia.
export function Onboarding({ data }: { data: Data }) {
  const s = data.settings;
  const [step, setStep] = useState(0);
  const [car, setCar] = useState({ model: '', fuel: 'flex' as Vehicle['fuel'], kmPerL: undefined as number | undefined, plate: '' });
  const [fuelPrice, setFuelPrice] = useState<number | undefined>(undefined);
  const [anp, setAnp] = useState<{ gasolina?: number; etanol?: number; diesel?: number; city?: string } | null>(null);
  const [maint, setMaint] = useState<number | undefined>(0.25);
  const [pay, setPay] = useState<number | undefined>(undefined);
  const [sups, setSups] = useState<{ name: string; color: string; pay: number }[]>([]);
  const [base, setBase] = useState<Place | null>(null);
  const [ret, setRet] = useState(true);
  const [goalW, setGoalW] = useState<number | undefined>(undefined);
  const [goalM, setGoalM] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const first = (getSession()?.name || '').split(/\s+/)[0];

  // preço médio da semana na cidade (ANP), para sugerir
  useEffect(() => {
    fetch('/api/fuel').then(r => r.json()).then(j => { if (j.ok) setAnp({ gasolina: j.prices.gasolina?.price, etanol: j.prices.etanol?.price, diesel: (j.prices.dieselS10 || j.prices.diesel)?.price, city: j.city }); }).catch(() => {});
  }, []);
  const suggested = car.fuel === 'etanol' ? anp?.etanol : car.fuel === 'diesel' ? anp?.diesel : anp?.gasolina;

  const steps = [
    { t: first ? `${first}, qual é o seu carro?` : 'Qual é o seu carro?', d: 'O consumo serve para calcular quanto gasta em cada entrega.', ok: !!car.model.trim() && !!car.kmPerL && car.kmPerL > 3 },
    { t: 'Quanto paga pelo combustível?', d: 'Com isto o app sabe quanto custa cada quilômetro.', ok: !!fuelPrice && fuelPrice > 1 },
    { t: 'Quanto recebe por entrega?', d: 'E para quem entrega. Dá para ter um valor diferente por empresa.', ok: !!pay && pay > 0 },
    { t: 'De onde sai todos os dias?', d: 'Casa ou ponto de coleta. A rota começa aqui.', ok: true },
    { t: 'Quer definir uma meta?', d: 'O app mostra o progresso e quantas entregas faltam. Pode deixar para depois.', ok: true },
  ];
  const cur = steps[step];
  const last = step === steps.length - 1;

  const finish = async () => {
    setBusy(true);
    await save<Vehicle>({ id: await fixedId('vehicle'), kind: 'vehicle', model: car.model.trim(), fuel: car.fuel, kmPerL: car.kmPerL!, plate: car.plate.toUpperCase(), year: '' } as any);
    for (const x of sups) await save<Supplier>({ kind: 'supplier', name: x.name, pay: x.pay, color: x.color } as any);
    const goals = { ...s.goals, profitWeek: goalW || 0, profitMonth: goalM || 0 };
    await saveSettings(s as Settings, { onboarded: true, fuelPrice: fuelPrice!, maintPerKm: maint ?? 0.25, payDefault: pay!, base, endAtBase: ret && !!base, goals });
    try { history.replaceState(null, '', location.pathname); dispatchEvent(new HashChangeEvent('hashchange')); } catch { location.hash = ''; }
    toast('Tudo pronto! Agora é só importar a lista do dia. 🚀', 'ok');
    setBusy(false);
  };

  return (
    <div className="auth" style={{ alignItems: 'start' }}>
      <div className="auth-card onb" style={{ maxWidth: 520, marginTop: 'max(12px, env(safe-area-inset-top, 0px))' }} key={step}>
        <div className="row">
          <img src="/media/mascote.webp" alt="" style={{ width: 54, height: 66, objectFit: 'cover', objectPosition: 'top', borderRadius: 14 }} />
          <div className="grow">
            <p className="eyebrow">Passo {step + 1} de {steps.length}</p>
            <h1 style={{ fontSize: '1.3rem' }}>{cur.t}</h1>
          </div>
        </div>
        <div className="steps">{steps.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
        <p className="muted small" style={{ margin: 0 }}>{cur.d}</p>

        {step === 0 && (
          <div className="col">
            <Field label="Modelo do carro" hint="Escolha da lista ou escreva. O consumo é preenchido sozinho; ajuste se souber o real.">
              <input className="input" list="cars" autoFocus value={car.model} placeholder="ex.: Fiat Mobi 1.0" onChange={e => { const m = e.target.value; const k = kmPerLFor(m, car.fuel); setCar({ ...car, model: m, kmPerL: k ?? car.kmPerL }); }} />
              <datalist id="cars">{CARS.map(c => <option key={c.name} value={c.name} />)}</datalist>
            </Field>
            <div className="form-grid">
              <Field className="s3" label="Combustível">
                <select className="input" value={car.fuel} onChange={e => { const f = e.target.value as Vehicle['fuel']; setCar({ ...car, fuel: f, kmPerL: kmPerLFor(car.model, f) ?? car.kmPerL }); }}>
                  <option value="flex">Flex</option><option value="etanol">Etanol</option><option value="gasolina">Gasolina</option><option value="diesel">Diesel</option>
                </select>
              </Field>
              <Field className="s3" label="Consumo na cidade"><NumInput value={car.kmPerL} onChange={v => setCar({ ...car, kmPerL: v })} suffix="km/L" decimals={1} /></Field>
            </div>
            <Field label="Placa (opcional)"><input className="input" value={car.plate} onChange={e => setCar({ ...car, plate: e.target.value })} placeholder="ABC1D23" /></Field>
          </div>
        )}

        {step === 1 && (
          <div className="col">
            <Field label={`Preço do litro${car.fuel === 'etanol' ? ' do etanol' : car.fuel === 'diesel' ? ' do diesel' : ''}`} hint={suggested ? <>Média desta semana em {anp?.city}: <b>{brl(suggested)}</b> (ANP).</> : 'O preço que paga no posto onde costuma abastecer.'}>
              <NumInput value={fuelPrice} onChange={setFuelPrice} prefix="R$" suffix="/L" placeholder="ex.: 5,99" autoFocus />
            </Field>
            {suggested && !fuelPrice && <button className="btn soft sm" style={{ alignSelf: 'flex-start' }} onClick={() => setFuelPrice(suggested)}>Usar {brl(suggested)}</button>}
            <Field label="Reserva para manutenção" hint="Quanto separar por km para pneus, óleo e revisões. R$ 0,25/km é comum num carro 1.0.">
              <NumInput value={maint} onChange={setMaint} prefix="R$" suffix="/km" />
            </Field>
            {fuelPrice && car.kmPerL ? <div className="callout info"><Icon name="fuel" /><p>Cada km custa <b>{brl(fuelPrice / car.kmPerL + (maint || 0))}</b>.</p></div> : null}
          </div>
        )}

        {step === 2 && (
          <div className="col">
            <Field label="Valor por pacote"><NumInput value={pay} onChange={v => { setPay(v); setSups(sups.map(x => ({ ...x, pay: x.pay || v || 0 }))); }} prefix="R$" placeholder="ex.: 3,00" autoFocus /></Field>
            <div className="field">
              <span className="lbl">Para quem entrega? (opcional)</span>
              <div className="row wrap">
                {SUP_PRESETS.map(p => {
                  const on = sups.some(x => x.name === p.name);
                  return <button key={p.name} type="button" className={'chip ' + (on ? 'lime' : 'gray')} style={{ padding: '8px 12px', border: 0 }} onClick={() => setSups(on ? sups.filter(x => x.name !== p.name) : [...sups, { ...p, pay: pay || 0 }])}>{on && <Icon name="check" size={14} />}{p.name}</button>;
                })}
              </div>
            </div>
            {sups.map((x, i) => (
              <div key={x.name} className="row">
                <span className="grow" style={{ fontWeight: 600 }}>{x.name}</span>
                <div style={{ width: 150 }}><NumInput value={x.pay} onChange={v => setSups(sups.map((y, j) => j === i ? { ...y, pay: v || 0 } : y))} prefix="R$" /></div>
              </div>
            ))}
          </div>
        )}

        {step === 3 && (
          <div className="col">
            <AddressSearch onPick={h => Number.isFinite(h.lat) && setBase({ lat: h.lat, lng: h.lng, label: [h.label, h.district].filter(Boolean).join(' · ') })} placeholder="Endereço ou CEP" />
            <button className="btn soft" onClick={async () => { const p = await fixNow(12000, 10000); if (!p) return toast('Não foi possível obter a localização. Use a busca.', 'err'); if (p.acc > 60) return toast(`O GPS está com margem de ${Math.round(p.acc)} m. Tente ao ar livre ou use a busca.`, 'err'); setBase({ lat: p.lat, lng: p.lng, label: 'A minha localização atual' }); }}><Icon name="locate" size={18} /> Usar onde estou agora</button>
            {base && <div className="callout good"><Icon name="checkCircle" /><p><b>Base:</b> {base.label}</p></div>}
            {base && <div className="row between"><span>Terminar o dia de volta aqui</span><Toggle checked={ret} onChange={setRet} /></div>}
          </div>
        )}

        {step === 4 && (
          <div className="form-grid">
            <Field className="s3" label="Lucro por semana"><NumInput value={goalW} onChange={setGoalW} prefix="R$" decimals={0} placeholder="ex.: 800" /></Field>
            <Field className="s3" label="Lucro por mês"><NumInput value={goalM} onChange={setGoalM} prefix="R$" decimals={0} placeholder="ex.: 3200" /></Field>
          </div>
        )}

        <div className="row" style={{ marginTop: 6 }}>
          {step > 0 && <button className="btn line" onClick={() => setStep(step - 1)}><Icon name="left" size={18} /> Voltar</button>}
          {(step === 3 && !base) || (step === 4 && !goalW && !goalM)
            ? <button className="btn line grow" disabled={busy} onClick={() => (last ? finish() : setStep(step + 1))}>{step === 3 ? 'Definir depois' : busy ? 'Salvando…' : 'Definir depois e começar'}</button>
            : !last
              ? <button className="btn purple grow" disabled={!cur.ok} onClick={() => setStep(step + 1)}>Continuar <Icon name="right" size={18} /></button>
              : <button className="btn lime grow lg" disabled={busy} onClick={finish}>{busy ? 'Salvando…' : 'Começar a usar'} <Icon name="check" size={18} /></button>}
        </div>
      </div>
    </div>
  );
}
