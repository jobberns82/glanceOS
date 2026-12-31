// Toont meldingen van glanceOS, ook als de pagina dicht is.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch (e) { /* geen geldige melding */ }
  event.waitUntil(self.registration.showNotification(data.title || "glanceOS", {
    body: data.body || "", tag: "glanceos", icon: "apple-touch-icon.png", data: { url: "/" } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window" }).then((list) => {
    for (const c of list) if ("focus" in c) return c.focus();
    return self.clients.openWindow("/");
  }));
});
