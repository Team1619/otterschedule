// OtterSchedule's service worker: shows push notifications and opens the app when one is
// tapped. It caches nothing; the app always loads from the server.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "OtterSchedule", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "OtterSchedule", {
      body: data.body || "",
      tag: data.tag,
      icon: data.icon || undefined,
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const here = open.find((c) => new URL(c.url).origin === self.location.origin);
      if (here) {
        await here.focus();
        return here.navigate(url);
      }
      return self.clients.openWindow(url);
    })(),
  );
});
