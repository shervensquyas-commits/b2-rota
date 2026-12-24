import { json } from './_lib/llm.js';

// Google Maps (opcional): só funciona se GOOGLE_MAPS_API_KEY estiver nas variáveis da Vercel.
// - action=geocode: morada → ponto (o Google conhece muito melhor os números das casas no Brasil)
// - action=route: tempo e km de uma viagem com várias paradas, para comparar com a previsão do app
const BBOX = { w: -51.86, s: -20.9, e: -51.58, n: -20.66 };
const inside = (lat: number, lng: number) => lat >= BBOX.s && lat <= BBOX.n && lng >= BBOX.w && lng <= BBOX.e;

// ---- Geoapify (chave grátis, sem cartão) — usada primeiro se existir GEOAPIFY_API_KEY ----
async function geoapify(key: string, body: any) {
  const rect = `rect:${BBOX.w},${BBOX.s},${BBOX.e},${BBOX.n}`; // vale para todas as ações
  if (body.action === 'geocode') {
    const address = String(body.address || '').slice(0, 200);
    const u = new URL('https://api.geoapify.com/v1/geocode/search');
    u.searchParams.set('text', address); u.searchParams.set('filter', rect); u.searchParams.set('bias', 'proximity:-51.7007,-20.7849');
    u.searchParams.set('lang', 'pt'); u.searchParams.set('limit', '5'); u.searchParams.set('format', 'json'); u.searchParams.set('apiKey', key);
    const r = await fetch(u);
    if (r.status === 401 || r.status === 403) return json({ error: 'chave_recusada', status: r.status }, 501);
    const j: any = await r.json();
    const res = (j.results || []).filter((x: any) => inside(x.lat, x.lon));
    if (!res.length) return json({ hit: null, status: 'ZERO_RESULTS' });
    const x = res[0];
    const precision = x.street && x.housenumber && (x.result_type === 'building' || x.rank?.match_type === 'full_match') ? 'num' : x.result_type === 'street' ? 'rua' : 'cep';
    return json({ hit: { lat: x.lat, lng: x.lon, precision, label: x.formatted, route: x.street || '', number: x.housenumber || '', city:x.city||'', district:x.suburb||x.district||'',cep:x.postcode||'' }, via: 'geoapify' });
  }
  if (body.action === 'search') {
    // sugestões enquanto a pessoa escreve (base, morada manual)
    const text = String(body.q || '').slice(0, 200);
    if (text.length < 3) return json({ hits: [] });
    const u = new URL('https://api.geoapify.com/v1/geocode/autocomplete');
    u.searchParams.set('text', text + ', Três Lagoas'); u.searchParams.set('filter', rect); u.searchParams.set('bias', 'proximity:-51.7007,-20.7849');
    u.searchParams.set('lang', 'pt'); u.searchParams.set('limit', '6'); u.searchParams.set('format', 'json'); u.searchParams.set('apiKey', key);
    const r = await fetch(u);
    if (r.status === 401 || r.status === 403) return json({ error: 'chave_recusada', status: r.status }, 501);
    const j: any = await r.json();
    const hits = (j.results || []).filter((x: any) => inside(x.lat, x.lon)).map((x: any) => ({
      lat: x.lat, lng: x.lon, street: x.street || '', number: x.housenumber || '', district: x.suburb || x.district || '', city: x.city || 'Três Lagoas', cep: x.postcode || '',
      label: [x.street || x.name || x.address_line1, x.housenumber].filter(Boolean).join(', ') || x.formatted,
      precision: x.street && x.housenumber && x.result_type === 'building' ? 'num' : x.result_type === 'street' ? 'rua' : 'cep',
      sub: [x.suburb || x.district, x.city].filter(Boolean).join(' · '),
    }));
    const seen = new Set<string>();
    return json({ hits: hits.filter((h: any) => { const k = h.label + '|' + h.sub; if (seen.has(k)) return false; seen.add(k); return true; }), via: 'geoapify' });
  }
  if (body.action === 'route') {
    const pts: { lat: number; lng: number }[] = (body.points || []).slice(0, 50);
    if (pts.length < 2) return json({ error: 'poucos pontos' }, 400);
    const u = new URL('https://api.geoapify.com/v1/routing');
    u.searchParams.set('waypoints', pts.map(p => `${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}`).join('|'));
    u.searchParams.set('mode', 'drive'); u.searchParams.set('apiKey', key);
    const r = await fetch(u);
    if (r.status === 401 || r.status === 403) return json({ error: 'chave_recusada', status: r.status }, 501);
    const j: any = await r.json();
    const f = j.features?.[0]?.properties;
    if (!f) return json({ error: 'sem rota' }, 502);
    return json({ min: f.time / 60, km: f.distance / 1000, legsMin: (f.legs || []).map((l: any) => l.time / 60), via: 'geoapify' });
  }
  return json({ error: 'ação desconhecida' }, 400);
}

export async function POST(req: Request) {
  const geo = process.env.GEOAPIFY_API_KEY;
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!geo && !key) return json({ error: 'sem_chave' }, 501);
  try {
    const body = await req.json();
    if (geo) return await geoapify(geo, body);
    if (!key) return json({ error: 'sem_chave' }, 501);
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
      const precision = !r.partial_match && t === 'ROOFTOP' && isAddr ? 'num' : !r.partial_match && t === 'RANGE_INTERPOLATED' && isAddr ? 'interp' : (r.types || []).includes('route') ? 'rua' : 'cep';
      const comp = (t: string) => (r.address_components || []).find((c: any) => (c.types || []).includes(t))?.long_name || '';
      return json({ hit: { lat: r.geometry.location.lat, lng: r.geometry.location.lng, precision, label: r.formatted_address, route: comp('route'), number: comp('street_number'),city:comp('locality')||comp('administrative_area_level_2'),district:comp('sublocality')||comp('neighborhood'),cep:comp('postal_code') } });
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
