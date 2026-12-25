// Notificações push do B2 Rota (carregado pelo service worker).
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'B2 Rota', { body: d.body || 'Você tem um recado.', tag: 'recado-' + (d.id || 0), icon: d.icon || '/icons/base-192.png', badge: '/icons/selo.png', vibrate: [120, 60, 120], data: { url: '/#inicio' } }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.forEach(c => c.postMessage({ b2: 'recado' }))),
  ]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const c = l[0]; if (c) { c.postMessage({ b2: 'recado' }); return c.focus(); } return self.clients.openWindow((e.notification.data && e.notification.data.url) || '/'); }));
});
