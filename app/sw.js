// Keeps the app's own files on the phone so it opens fast and works offline for the test.
// Requests to the server always go to the network.
const CACHE = "tp-web-1";
const FILES = ["./", "index.html", "app.css", "js/app.js", "js/api.js", "js/study.js", "js/sample.js",
  "sounds/correct.wav", "sounds/wrong.wav", "sounds/finish.wav", "icons/icon-192.png", "manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The app's files: network first (so updates arrive), the saved copy when offline.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then((hit) => hit ?? caches.match("index.html"))),
  );
});
