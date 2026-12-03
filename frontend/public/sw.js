// Service Worker ligero para habilitar la instalación nativa (PWA) de PublicStore en Chrome/Android
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Red directa (siempre contenido fresco, sin cachear respuestas privadas ni /api/)
self.addEventListener('fetch', () => {});
