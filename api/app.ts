import { enfeite, localDay } from './_lib/festas.js';

// Ficha do app para o celular (nome, cores e ícone). O endereço é sempre /manifest.webmanifest; só o ícone muda com a época.
// O Android confere esta ficha cerca de uma vez por dia e troca o ícone do app instalado.
export function GET(req: Request) {
  const dia = new URL(req.url).searchParams.get('dia') || '', e = enfeite(/^\d{4}-\d\d-\d\d$/.test(dia) ? dia : localDay()), i = (n: string) => `/icons/${e}-${n}.png`;
  return new Response(JSON.stringify({
    id: '/', name: 'B2 Rota', short_name: 'B2 Rota', description: 'Planeje, entregue e ganhe. Rotas, ganhos e carro num só app.', lang: 'pt-BR', start_url: '/', scope: '/', display: 'standalone', orientation: 'any',
    background_color: '#170a3a', theme_color: '#4c1d95', categories: ['business', 'productivity', 'navigation'],
    icons: [{ src: i('192'), sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: i('512'), sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: i('m192'), sizes: '192x192', type: 'image/png', purpose: 'maskable' }, { src: i('m512'), sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'Rota de hoje', url: '/#rotas', icons: [{ src: i('192'), sizes: '192x192' }] }, { name: 'Nova entrega', url: '/#entregas/nova', icons: [{ src: i('192'), sizes: '192x192' }] }],
  }), { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=900' } });
}
