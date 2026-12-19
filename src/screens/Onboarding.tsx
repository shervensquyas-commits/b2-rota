import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Field, NumInput } from '../components/ui';
import { CARS, kmPerLFor } from '../lib/cars';
import { save, getSession, type Settings, type Vehicle } from '../lib/db';
import { saveSettings, type Data } from '../lib/store';

export function Onboarding({ data }: { data: Data }) {
  const s = data.settings;
  const [car, setCar] = useState({ model: '', fuel: 'flex' as Vehicle['fuel'], kmPerL: undefined as number | undefined });
  const [fuelPrice, setFuelPrice] = useState<number | undefined>(undefined);
  const [pay, setPay] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const name = (getSession()?.name || '').split(/\s+/)[0];
  const ok = !!car.model.trim() && !!car.kmPerL && car.kmPerL > 3 && !!fuelPrice && fuelPrice > 1 && !!pay && pay > 0;

  const finish = async () => {
    if (!ok) return;
    setBusy(true);
    const tid = getSession()?.teamId || 'local';
    await save<Vehicle>({ id: 'vehicle:' + tid, kind: 'vehicle', model: car.model.trim(), fuel: car.fuel, kmPerL: car.kmPerL!, plate: '', year: '' } as any);
    await saveSettings(s as Settings, { onboarded: true, fuelPrice: fuelPrice!, payDefault: pay! });
    setBusy(false);
  };

  return (
    <div className="auth" style={{ alignItems: 'start' }}>
      <div className="auth-card" style={{ maxWidth: 520, marginTop: 'max(12px, env(safe-area-inset-top, 0px))' }}>
        <div className="row">
          <img src="/media/mascote.webp" alt="" style={{ width: 54, height: 66, objectFit: 'cover', objectPosition: 'top', borderRadius: 14 }} />
          <div className="grow">
            <p className="eyebrow">Só isto e já pode usar</p>
            <h1 style={{ fontSize: '1.3rem' }}>{name ? `${name}, ` : ''}qual é o seu carro?</h1>
          </div>
        </div>
        <p className="muted small" style={{ margin: 0 }}>Serve para calcular quanto gasta e quanto ganha de verdade em cada entrega.</p>
        <Field label="Modelo do carro" hint="Escolha da lista ou escreva. O consumo é preenchido sozinho.">
          <input className="input" list="cars" value={car.model} placeholder="ex.: Fiat Mobi 1.0" onChange={e => { const m = e.target.value; const k = kmPerLFor(m, car.fuel); setCar({ ...car, model: m, kmPerL: k ?? car.kmPerL }); }} />
          <datalist id="cars">{CARS.map(c => <option key={c.name} value={c.name} />)}</datalist>
        </Field>
        <div className="form-grid">
          <Field className="s3" label="Combustível">
            <select className="input" value={car.fuel} onChange={e => { const f = e.target.value as Vehicle['fuel']; setCar({ ...car, fuel: f, kmPerL: kmPerLFor(car.model, f) ?? car.kmPerL }); }}>
              <option value="flex">Flex</option><option value="etanol">Etanol</option><option value="gasolina">Gasolina</option><option value="diesel">Diesel</option>
            </select>
          </Field>
          <Field className="s3" label="Consumo na cidade"><NumInput value={car.kmPerL} onChange={v => setCar({ ...car, kmPerL: v })} suffix="km/L" decimals={1} /></Field>
          <Field className="s3" label="Preço do litro"><NumInput value={fuelPrice} onChange={setFuelPrice} prefix="R$" placeholder="ex.: 5,99" /></Field>
          <Field className="s3" label="Recebe por entrega"><NumInput value={pay} onChange={setPay} prefix="R$" placeholder="ex.: 3,00" /></Field>
        </div>
        <p className="hint">Base, fornecedores e metas ficam para depois, em Perfil. O app lembra-o no Início.</p>
        <button className="btn lime lg block" disabled={!ok || busy} onClick={finish}>{busy ? 'A guardar…' : 'Começar a usar'} <Icon name="right" size={18} /></button>
      </div>
    </div>
  );
}
