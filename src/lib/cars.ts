// Consumo urbano aproximado (km/L) com gasolina e com etanol, baseado nas
// médias do Programa Brasileiro de Etiquetagem Veicular (Inmetro) para as
// versões mais comuns. É um ponto de partida: o app recalcula com os
// abastecimentos reais registados.
export interface CarModel { name: string; gas: number; eth: number }

export const CARS: CarModel[] = [
  { name: 'Fiat Mobi 1.0', gas: 13.5, eth: 9.4 },
  { name: 'Fiat Uno 1.0', gas: 12.3, eth: 8.6 },
  { name: 'Fiat Argo 1.0', gas: 13.1, eth: 9.2 },
  { name: 'Fiat Argo 1.3', gas: 12.4, eth: 8.6 },
  { name: 'Fiat Cronos 1.3', gas: 12.3, eth: 8.6 },
  { name: 'Fiat Strada 1.3', gas: 11.6, eth: 8.1 },
  { name: 'Fiat Fiorino 1.4', gas: 9.9, eth: 6.9 },
  { name: 'Fiat Palio 1.0', gas: 11.8, eth: 8.2 },
  { name: 'Fiat Pulse 1.3', gas: 11.8, eth: 8.2 },
  { name: 'Chevrolet Onix 1.0', gas: 13.9, eth: 9.7 },
  { name: 'Chevrolet Onix 1.0 Turbo', gas: 13.0, eth: 9.0 },
  { name: 'Chevrolet Onix Plus 1.0', gas: 13.3, eth: 9.3 },
  { name: 'Chevrolet Prisma 1.4', gas: 11.4, eth: 7.9 },
  { name: 'Chevrolet Celta 1.0', gas: 12.5, eth: 8.6 },
  { name: 'Chevrolet Spin 1.8', gas: 9.6, eth: 6.7 },
  { name: 'Chevrolet Montana 1.2 Turbo', gas: 11.0, eth: 7.7 },
  { name: 'Volkswagen Gol 1.0', gas: 12.8, eth: 8.9 },
  { name: 'Volkswagen Polo 1.0', gas: 13.3, eth: 9.3 },
  { name: 'Volkswagen Polo Track 1.0', gas: 13.6, eth: 9.5 },
  { name: 'Volkswagen Voyage 1.0', gas: 12.6, eth: 8.8 },
  { name: 'Volkswagen Fox 1.6', gas: 10.9, eth: 7.6 },
  { name: 'Volkswagen Saveiro 1.6', gas: 10.6, eth: 7.4 },
  { name: 'Volkswagen Up! 1.0', gas: 13.8, eth: 9.6 },
  { name: 'Volkswagen T-Cross 1.0 TSI', gas: 11.6, eth: 8.1 },
  { name: 'Hyundai HB20 1.0', gas: 13.4, eth: 9.3 },
  { name: 'Hyundai HB20S 1.0', gas: 13.3, eth: 9.2 },
  { name: 'Hyundai Creta 1.0 Turbo', gas: 11.7, eth: 8.1 },
  { name: 'Renault Kwid 1.0', gas: 14.9, eth: 10.4 },
  { name: 'Renault Sandero 1.0', gas: 12.8, eth: 8.9 },
  { name: 'Renault Logan 1.0', gas: 12.6, eth: 8.8 },
  { name: 'Renault Duster 1.6', gas: 10.3, eth: 7.2 },
  { name: 'Renault Kangoo 1.6', gas: 9.5, eth: 6.6 },
  { name: 'Toyota Etios 1.3', gas: 13.0, eth: 9.1 },
  { name: 'Toyota Yaris 1.5', gas: 12.4, eth: 8.6 },
  { name: 'Toyota Corolla 2.0', gas: 11.4, eth: 7.9 },
  { name: 'Honda Fit 1.5', gas: 11.6, eth: 8.1 },
  { name: 'Honda City 1.5', gas: 12.2, eth: 8.5 },
  { name: 'Nissan March 1.0', gas: 12.9, eth: 9.0 },
  { name: 'Nissan Versa 1.6', gas: 11.8, eth: 8.2 },
  { name: 'Ford Ka 1.0', gas: 13.5, eth: 9.4 },
  { name: 'Ford Ka 2015 1.0', gas: 13.2, eth: 9.2 },
  { name: 'Ford Fiesta 1.6', gas: 11.0, eth: 7.7 },
  { name: 'Peugeot 208 1.0', gas: 13.6, eth: 9.5 },
  { name: 'Citroën C3 1.0', gas: 13.2, eth: 9.2 },
  { name: 'Jeep Renegade 1.3 Turbo', gas: 10.5, eth: 7.3 },
];

export function kmPerLFor(model: string, fuel: 'gasolina' | 'etanol' | 'flex' | 'diesel') {
  const f = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const q = f(model);
  if (q.length < 3) return null;
  // aceita o nome exato ou parcial ("Fiat Mobi", "mobi", "onix 1.0")
  const m = CARS.find(c => f(c.name) === q) || CARS.find(c => f(c.name).startsWith(q)) || CARS.find(c => q.split(' ').every(w => f(c.name).includes(w)));
  if (!m) return null;
  return fuel === 'etanol' ? m.eth : fuel === 'flex' ? +((m.gas + m.eth) / 2).toFixed(1) : m.gas;
}

// Preço médio da gasolina comum (R$/L) — levantamento semanal da ANP divulgado
// pela imprensa local. Editável nos Ajustes; o app avisa quando estiver velho.
export const FUEL_REGIONS: { city: string; price: number; ref: string }[] = [
  { city: 'Três Lagoas', price: 6.52, ref: 'ANP, semana 1–7 nov 2026' },
  { city: 'Campo Grande', price: 6.29, ref: 'ANP, semana 29 nov–5 dez 2026' },
  { city: 'Dourados', price: 6.68, ref: 'ANP, semana 4–10 out 2026' },
  { city: 'Ponta Porã', price: 6.71, ref: 'ANP, semana 4–10 out 2026' },
];

export const TRES_LAGOAS = { lat: -20.7849, lng: -51.7007 };
export const TL_BBOX: [number, number, number, number] = [-51.86, -20.9, -51.58, -20.66]; // w, s, e, n
