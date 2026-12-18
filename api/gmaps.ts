import { json } from './_lib/llm.js';

// Google Maps (opcional): só funciona se GOOGLE_MAPS_API_KEY estiver nas variáveis da Vercel.
// - action=geocode: morada → ponto (o Google conhece muito melhor os números das casas no Brasil)
// - action=route: tempo e km de uma viagem com várias paradas, para comparar com a previsão do app
const BBOX = { w: -51.86, s: -20.9, e: -51.58, n: -20.66 };
const inside = (lat: number, lng: number) => lat >= BBOX.s && lat <= BBOX.n && lng >= BBOX.w && lng <= BBOX.e;

export async function POST(req: Request) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return json({ error: 'sem_chave' }, 501);
  try {
    const body = await req.json();
    if (body.action === 'geocode') {
      const address = String(body.address || '').slice(0, 200);
      if (!address) return json({ error: 'morada vazia' }, 400);
      const u = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      u.searchParams.set('address', address);
      u.searchParams.set('components', 'country:BR|administrative_area:MS|locality:Três Lagoas');
      u.searchParams.set('region', 'br'); u.searchParams.set('language', 'pt-BR'); u.searchParams.set('key', key);
      const j: any = await (await fetch(u)).json();
      if (j.status === 'REQUEST_DENIED' || j.status === 'OVER_DAILY_LIMIT') return json({ error: 'chave_recusada', status: j.status, detail: j.error_message }, 501);
      if (j.status !== 'OK') return json({ hit: null, status: j.status });
      const r = j.results.find((x: any) => inside(x.geometry.location.lat, x.geometry.location.lng));
      if (!r) return json({ hit: null, status: 'FORA_DA_CIDADE' });
      const t = r.geometry.location_type; // ROOFTOP | RANGE_INTERPOLATED | GEOMETRIC_CENTER | APPROXIMATE
      const isAddr = (r.types || []).some((x: string) => x === 'street_address' || x === 'premise' || x === 'subpremise');
      const precision = (t === 'ROOFTOP' || t === 'RANGE_INTERPOLATED') && isAddr ? 'num' : (r.types || []).includes('route') ? 'rua' : 'cep';
      const comp = (t: string) => (r.address_components || []).find((c: any) => (c.types || []).includes(t))?.long_name || '';
      return json({ hit: { lat: r.geometry.location.lat, lng: r.geometry.location.lng, precision, label: r.formatted_address, route: comp('route'), number: comp('street_number') } });
    }
    if (body.action === 'route') {
      const pts: { lat: number; lng: number }[] = (body.points || []).slice(0, 27);
      if (pts.length < 2) return json({ error: 'poucos pontos' }, 400);
      const u = new URL('https://maps.googleapis.com/maps/api/directions/json');
      const f = (p: any) => `${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}`;
      u.searchParams.set('origin', f(pts[0])); u.searchParams.set('destination', f(pts[pts.length - 1]));
      if (pts.length > 2) u.searchParams.set('waypoints', pts.slice(1, -1).map(f).join('|'));
      u.searchParams.set('mode', 'driving'); u.searchParams.set('departure_time', 'now'); u.searchParams.set('key', key);
      const j: any = await (await fetch(u)).json();
      if (j.status === 'REQUEST_DENIED' || j.status === 'OVER_DAILY_LIMIT') return json({ error: 'chave_recusada', status: j.status, detail: j.error_message }, 501);
      if (j.status !== 'OK') return json({ error: j.status }, 502);
      const legs = j.routes[0].legs;
      const sec = legs.reduce((a: number, l: any) => a + (l.duration_in_traffic?.value ?? l.duration.value), 0);
      const m = legs.reduce((a: number, l: any) => a + l.distance.value, 0);
      return json({ min: sec / 60, km: m / 1000, legsMin: legs.map((l: any) => (l.duration_in_traffic?.value ?? l.duration.value) / 60) });
    }
    return json({ error: 'ação desconhecida' }, 400);
  } catch (e: any) { return json({ error: String(e?.message || e).slice(0, 200) }, 500); }
}
