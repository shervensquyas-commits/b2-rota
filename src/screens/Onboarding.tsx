import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Field, NumInput, Toggle } from '../components/ui';
import { AddressSearch } from '../components/AddressSearch';
import { CARS, FUEL_REGIONS, kmPerLFor } from '../lib/cars';
import { save, getSession, type Settings, type Supplier, type Vehicle, type Place } from '../lib/db';
import { saveSettings, toast, type Data } from '../lib/store';
import { brl } from '../lib/format';

const SUP_PRESETS = [
  { name: 'Shopee', color: '#ee4d2d' }, { name: 'TikTok Shop', color: '#111111' }, { name: 'Total Express', color: '#0057b8' },
  { name: 'Amazon', color: '#ff9900' }, { name: 'Mercado Livre', color: '#ffd400' }, { name: 'J&T Express', color: '#d71920' },
];

export function Onboarding({ data }: { data: Data }) {
  const s = data.settings;
  const [step, setStep] = useState(0);
  const [car, setCar] = useState({ model: 'Ford Ka 2015 1.0', fuel: 'etanol' as Vehicle['fuel'], kmPerL: 12 as number | undefined, plate: '', year: '2015' });
  const [fuelPrice, setFuelPrice] = useState<number | undefined>(undefined);
  const [region, setRegion] = useState('Três Lagoas');
  const [maint, setMaint] = useState<number | undefined>(s.maintPerKm);
  const [pay, setPay] = useState<number | undefined>(s.payDefault);
  const [sups, setSups] = useState<{ name: string; color: string; pay: number }[]>([]);
  const [base, setBase] = useState<Place | null>(s.base);
  const [ret, setRet] = useState(s.endAtBase);
  const [cap, setCap] = useState<number | undefined>(s.tripCapacity);
  const [g, setG] = useState({ ...s.goals });
  const [hours, setHours] = useState<number | undefined>(s.hoursPerDay);
  const [days, setDays] = useState<number | undefined>(s.daysPerWeek);
  const [busy, setBusy] = useState(false);
  const name = getSession()?.name || '';
  const regionRef = FUEL_REGIONS.find(r => r.city === region);

  const steps = ['O carro', 'Combustível', 'Ganhos', 'Ponto de partida', 'Metas'];
  const canNext = [
    !!car.model && !!car.kmPerL && car.kmPerL > 3,
    !!fuelPrice && fuelPrice > 1,
    !!pay && pay > 0,
    true,
    true,
  ][step];

  const finish = async () => {
    setBusy(true);
    const tid = getSession()?.teamId || 'local';
    await save<Vehicle>({ id: 'vehicle:' + tid, kind: 'vehicle', model: car.model, fuel: car.fuel, kmPerL: car.kmPerL!, plate: car.plate.toUpperCase(), year: car.year } as any);
    for (const x of sups) await save<Supplier>({ kind: 'supplier', name: x.name, pay: x.pay, color: x.color } as any);
    await saveSettings(s as Settings, {
      onboarded: true, fuelPrice: fuelPrice!, fuelRegion: region, maintPerKm: maint ?? 0.25, payDefault: pay!,
      base, endAtBase: ret, tripCapacity: cap || 40, goals: g, hoursPerDay: hours || 8, daysPerWeek: days || 6,
    });
    setBusy(false);
  };

  return (
    <div className="auth" style={{ alignItems: 'start' }}>
      <div className="auth-card" style={{ maxWidth: 560, marginTop: 'max(12px, env(safe-area-inset-top, 0px))' }}>
        <div className="row">
          <img src="/media/mascote.webp" alt="" style={{ width: 54, height: 66, objectFit: 'cover', objectPosition: 'top', borderRadius: 14 }} />
          <div className="grow">
            <p className="eyebrow">Passo {step + 1} de {steps.length}</p>
            <h1 style={{ fontSize: '1.3rem' }}>{step === 0 ? `Bem-vinda, ${name}!` : steps[step]}</h1>
          </div>
        </div>
        <div className="steps">{steps.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>

        {step === 0 && (
          <div className="col">
            <p className="muted">Vamos preparar o app em 1 minuto. Primeiro, o carro de trabalho: o consumo serve para calcular o gasto de cada entrega.</p>
            <Field label="Modelo do carro" hint="Escolha da lista ou escreva. O consumo é preenchido sozinho; ajuste se souberem o real.">
              <input className="input" list="cars" value={car.model} onChange={e => { const m = e.target.value; const k = kmPerLFor(m, car.fuel); setCar({ ...car, model: m, kmPerL: k ?? car.kmPerL }); }} />
              <datalist id="cars">{CARS.map(c => <option key={c.name} value={c.name} />)}</datalist>
            </Field>
            <div className="form-grid">
              <Field className="s3" label="Combustível">
                <select className="input" value={car.fuel} onChange={e => { const f = e.target.value as Vehicle['fuel']; setCar({ ...car, fuel: f, kmPerL: kmPerLFor(car.model, f) ?? car.kmPerL }); }}>
                  <option value="etanol">Etanol</option><option value="gasolina">Gasolina</option><option value="flex">Flex (média)</option><option value="diesel">Diesel</option>
                </select>
              </Field>
              <Field className="s3" label="Consumo na cidade"><NumInput value={car.kmPerL} onChange={v => setCar({ ...car, kmPerL: v })} suffix="km/L" decimals={1} /></Field>
              <Field className="s3" label="Placa (opcional)"><input className="input" value={car.plate} onChange={e => setCar({ ...car, plate: e.target.value })} placeholder="ABC1D23" /></Field>
              <Field className="s3" label="Ano"><input className="input" inputMode="numeric" value={car.year} onChange={e => setCar({ ...car, year: e.target.value })} /></Field>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="col">
            <Field label="Cidade de referência">
              <select className="input" value={region} onChange={e => setRegion(e.target.value)}>
                {FUEL_REGIONS.map(r => <option key={r.city}>{r.city}</option>)}
              </select>
            </Field>
            <Field label={`Preço do ${car.fuel === 'etanol' ? 'etanol' : car.fuel === 'diesel' ? 'diesel' : 'combustível'} que pagam`} hint={regionRef ? <>Média da gasolina em {regionRef.city}: <b>{brl(regionRef.price)}</b>/L ({regionRef.ref}). {car.fuel === 'etanol' ? 'Escreva o preço do etanol no posto onde abastecem.' : ''}</> : undefined}>
              <NumInput value={fuelPrice} onChange={setFuelPrice} prefix="R$" suffix="/L" placeholder={car.fuel === 'etanol' ? 'ex.: 4,39' : brl(regionRef?.price || 6.5).replace('R$', '').trim()} autoFocus />
            </Field>
            {car.fuel !== 'etanol' && regionRef && !fuelPrice && <button className="btn soft sm" onClick={() => setFuelPrice(regionRef.price)}>Usar {brl(regionRef.price)}</button>}
            <Field label="Reserva para manutenção" hint="Quanto guardar por km para pneus, óleo, revisões. R$ 0,25/km é um valor comum para carros 1.0.">
              <NumInput value={maint} onChange={setMaint} prefix="R$" suffix="/km" />
            </Field>
            {fuelPrice && car.kmPerL ? (
              <div className="callout info"><Icon name="fuel" /><p>Cada km custa <b>{brl(fuelPrice / car.kmPerL + (maint || 0))}</b> ({brl(fuelPrice / car.kmPerL)} de combustível + {brl(maint || 0)} de manutenção).</p></div>
            ) : null}
          </div>
        )}

        {step === 2 && (
          <div className="col">
            <Field label="Valor padrão por entrega" hint="Usado quando a entrega não tem fornecedor com valor próprio.">
              <NumInput value={pay} onChange={setPay} prefix="R$" />
            </Field>
            <div className="field">
              <span className="lbl">Para quem entregam?</span>
              <div className="row wrap">
                {SUP_PRESETS.map(p => {
                  const on = sups.some(x => x.name === p.name);
                  return <button key={p.name} type="button" className={'chip ' + (on ? 'lime' : 'gray')} style={{ padding: '8px 12px', border: 0 }} onClick={() => setSups(on ? sups.filter(x => x.name !== p.name) : [...sups, { ...p, pay: pay || 3 }])}>{on && <Icon name="check" size={14} />}{p.name}</button>;
                })}
              </div>
            </div>
            {sups.map((x, i) => (
              <div key={x.name} className="row">
                <span className="grow" style={{ fontWeight: 600 }}>{x.name}</span>
                <div style={{ width: 150 }}><NumInput value={x.pay} onChange={v => setSups(sups.map((y, j) => j === i ? { ...y, pay: v || 0 } : y))} prefix="R$" /></div>
              </div>
            ))}
            <p className="hint">Dá para mudar e acrescentar mais em Perfil → Fornecedores.</p>
          </div>
        )}

        {step === 3 && (
          <div className="col">
            <p className="muted">De onde saem para pegar as entregas (casa ou ponto de coleta)? A rota começa e termina aqui.</p>
            <AddressSearch onPick={h => Number.isFinite(h.lat) && setBase({ lat: h.lat, lng: h.lng, label: [h.label, h.district].filter(Boolean).join(' · ') })} placeholder="Morada da base ou CEP" />
            <button className="btn soft" onClick={() => navigator.geolocation?.getCurrentPosition(p => setBase({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'A minha localização atual' }), () => toast('Não foi possível obter a localização. Use a busca.', 'err'))}><Icon name="locate" size={18} /> Usar onde estou agora</button>
            {base && <div className="callout good"><Icon name="checkCircle" /><p><b>Base:</b> {base.label}</p></div>}
            <div className="row between"><span>Terminar o dia de volta na base</span><Toggle checked={ret} onChange={setRet} /></div>
            <Field label="Pacotes que cabem no carro por viagem" hint="Se passar disto, o app divide em várias viagens."><NumInput value={cap} onChange={setCap} decimals={0} suffix="pacotes" /></Field>
            <p className="hint">Pode saltar e definir depois em Perfil.</p>
          </div>
        )}

        {step === 4 && (
          <div className="col">
            <p className="muted">Metas realistas dão ânimo. O app mostra o progresso e quantas entregas faltam.</p>
            <div className="form-grid">
              <Field className="s2" label="Lucro/dia"><NumInput value={g.profitDay} onChange={v => setG({ ...g, profitDay: v || 0 })} prefix="R$" decimals={0} /></Field>
              <Field className="s2" label="Lucro/semana"><NumInput value={g.profitWeek} onChange={v => setG({ ...g, profitWeek: v || 0 })} prefix="R$" decimals={0} /></Field>
              <Field className="s2" label="Lucro/mês"><NumInput value={g.profitMonth} onChange={v => setG({ ...g, profitMonth: v || 0 })} prefix="R$" decimals={0} /></Field>
              <Field className="s2" label="Entregas/dia"><NumInput value={g.delDay} onChange={v => setG({ ...g, delDay: v || 0 })} decimals={0} /></Field>
              <Field className="s2" label="Teto gastos/sem."><NumInput value={g.spendWeek} onChange={v => setG({ ...g, spendWeek: v || 0 })} prefix="R$" decimals={0} /></Field>
              <Field className="s2" label="Teto gastos/mês"><NumInput value={g.spendMonth} onChange={v => setG({ ...g, spendMonth: v || 0 })} prefix="R$" decimals={0} /></Field>
              <Field className="s3" label="Horas por dia"><NumInput value={hours} onChange={setHours} decimals={1} suffix="h" /></Field>
              <Field className="s3" label="Dias por semana"><NumInput value={days} onChange={setDays} decimals={0} suffix="dias" /></Field>
            </div>
          </div>
        )}

        <div className="row" style={{ marginTop: 6 }}>
          {step > 0 && <button className="btn line" onClick={() => setStep(step - 1)}><Icon name="left" size={18} /> Voltar</button>}
          {step < steps.length - 1
            ? <button className="btn purple grow" disabled={!canNext} onClick={() => setStep(step + 1)}>Continuar <Icon name="right" size={18} /></button>
            : <button className="btn lime grow lg" disabled={busy} onClick={finish}>{busy ? 'A guardar…' : 'Tudo pronto!'} <Icon name="check" size={18} /></button>}
        </div>
      </div>
    </div>
  );
}

