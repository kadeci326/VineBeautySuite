const CACHE_NAME = "vine-beautysuite-v4";
const APP_SHELL = [
  "./",
  "./index.html",
  "./vine-admin.html",
  "./manifest.json",
  "./vine-admin-manifest.json",
  "./vine-icon.svg",
  "./vine-admin-icon-192.svg",
  "./vine-admin-icon-512.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith("vine-beautysuite-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match(request).then(cached => cached || caches.match("./index.html")))
    );
    return;
  }

  if (["style", "script", "image", "font"].includes(request.destination) ||
      url.pathname.endsWith("/manifest.json") ||
      url.pathname.endsWith("/vine-admin-manifest.json")) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }))
    );
  }
});
