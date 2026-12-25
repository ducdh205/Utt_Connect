// Service worker của UTT Connect: chỉ xử lý Web Push, không lưu cache.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'UTT Connect';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      // `tag`: thông báo sau thay thông báo trước (các tin của một người), nhưng vẫn kêu.
      tag: data.tag || data.notificationId || undefined,
      renotify: !!data.tag,
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || '/';
  let url = '/';
  try {
    const u = new URL(raw, self.location.origin);
    if (u.origin === self.location.origin) url = u.href;
  } catch (e) {
    url = '/';
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if ('focus' in c) {
          return c.focus().then(() => ('navigate' in c ? c.navigate(url) : undefined));
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
