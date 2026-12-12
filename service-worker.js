const CACHE_NAME = "vine-beautysuite-v73";
const APP_SHELL = ["./", "./index.html", "./register.html", "./login.html", "./login.js", "./dashboard.html", "./review.html", "./booking.html", "./vine-admin.html", "./manifest.json", "./vine-admin-manifest.json", "./vine-icon.svg", "./vine-admin-icon-192.png", "./vine-admin-icon-512.png", "./style.css", "./supabase-config.js", "./app.js", "./review-portal.js", "./booking.js", "./booking-portal.js", "./whatsapp.js", "./mpesa.js", "./mpesa-history.js"];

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
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith("vine-beautysuite-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Always try the latest app pages first, with offline cache as fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request).then(cached => cached || caches.match("./index.html")))
    );
    return;
  }

  // Network-first for scripts and styles so installed apps receive fixes.
  if (["script", "style"].includes(request.destination)) {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request))
    );
    return;
  }

  // Cache-first for images/fonts; refresh the cache when not yet stored.
  if (["image", "font"].includes(request.destination) ||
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


self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = event.notification.data && event.notification.data.url
    ? event.notification.data.url
    : new URL("./dashboard.html#appointments", self.location.origin).toString();
  event.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(windows=>{
    for(const client of windows){if("focus"in client){client.navigate(target);return client.focus();}}
    if(clients.openWindow)return clients.openWindow(target);
  }));
});
