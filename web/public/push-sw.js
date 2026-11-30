// Imported into the Workbox service worker (vite.config.ts → workbox.importScripts). iOS requires every push to show a notification.
self.addEventListener("push", (e) => {
  const msg = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(msg.title || "Finance", { body: msg.body, icon: "/pwa-192x192.png", tag: "nightly" }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((wins) => (wins[0] ? wins[0].focus() : self.clients.openWindow("/"))),
  );
});
