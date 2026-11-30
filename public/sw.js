// Service worker mínimo: permite instalar la app. No guarda datos en caché
// para que siempre se vean los resultados actualizados.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
