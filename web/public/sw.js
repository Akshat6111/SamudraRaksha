// Push alerts only: no caching. Step 3.5 replaces this with the offline worker.

// sent by supabase/functions/send-push
self.addEventListener("push", (event) => {
  const { title, body, case_id, kind } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      tag: `${case_id}-${kind}`,
    }),
  );
});

// bring the app forward, or open it on the person's own screen
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((open) => {
      return open.length ? open[0].focus() : self.clients.openWindow("/home");
    }),
  );
});
