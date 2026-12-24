// Show each push as a notification. For the desktop test page only.
self.addEventListener("push", (event) => {
  const { title, body, case_id, kind } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, tag: `${case_id}-${kind}` }));
});
