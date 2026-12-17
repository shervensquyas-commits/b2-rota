// Atalho para o app da transportadora (ex.: Azul Logística) — abre o app instalado.
// No Android basta o link da Play Store (Partilhar → Copiar link) ou o nome do pacote.
import type { Delivery, Supplier } from './db';

export function appPackage(link?: string) {
  const v = (link || '').trim();
  const m = v.match(/[?&]id=([\w.]+)/); if (m) return m[1];
  if (/^[a-z][\w]*(\.[\w]+)+$/i.test(v)) return v;
  return '';
}
export function appOpenUrl(link?: string): string {
  const v = (link || '').trim(); if (!v) return '';
  const pkg = appPackage(v);
  const android = /android/i.test(navigator.userAgent);
  if (pkg && android) return `intent://#Intent;package=${pkg};S.browser_fallback_url=${encodeURIComponent('https://play.google.com/store/apps/details?id=' + pkg)};end`;
  if (pkg) return 'https://play.google.com/store/apps/details?id=' + pkg;
  return /^[a-z][\w+.-]*:/i.test(v) ? v : '';
}
/** App a abrir para confirmar esta entrega (do fornecedor dela; se não tiver, o primeiro fornecedor com app). */
export function confirmApp(d: Delivery | null | undefined, suppliers: Supplier[]) {
  const s = (d?.supplierId && suppliers.find(x => x.id === d.supplierId && x.appLink)) || suppliers.find(x => x.appLink);
  if (!s) return null;
  const url = appOpenUrl(s.appLink); if (!url) return null;
  return { url, name: s.appName || s.name };
}
