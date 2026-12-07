// Service Worker de PublicStore: PWA instalable + Notificaciones Push (iPhone PWA, Android PWA y Web)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Red directa (siempre contenido fresco, sin cachear respuestas privadas ni /api/)
self.addEventListener('fetch', () => {});

// Recepción de notificaciones Push reales (mensajes, ofertas, calificaciones, pagos y seguridad)
self.addEventListener('push', (event) => {
  let data = {
    title: 'PublicStore',
    body: 'Tienes una nueva notificación en PublicStore.',
    link: '/',
    icon: '/brand/store-icons/icon-192.png',
    badge: '/brand/store-icons/favicon-64.png',
    tag: 'publicstore-notif',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      const txt = event.data.text();
      if (txt) data.body = txt;
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon || '/brand/store-icons/icon-192.png',
      badge: data.badge || '/brand/store-icons/favicon-64.png',
      tag: data.tag || 'publicstore-notif',
      renotify: true,
      data: { link: data.link || '/' },
    })
  );
});

// Al tocar la notificación, abrir directo el chat, anuncio o sección correspondiente
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = (event.notification.data && event.notification.data.link) || '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
