// service_worker.js
// Minimal service worker. We may expand later if background tasks are needed.
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', () => {
  self.clients.claim();
});
