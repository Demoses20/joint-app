/* JOINT service worker: displays notification media independently from sender avatar. */
self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_) {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'JOINT notification';
  const avatar = payload.avatar_url || payload.actor_avatar_url || payload.icon || '';
  const attachmentPreview =
    payload.attachment_preview_url ||
    payload.image ||
    '';
  let body = payload.body || 'You have a new notification on JOINT.';

  // Defensive fallback for older notification rows that still contain sticker JSON.
  if (body.includes('JOINT_CHAT_STICKER::')) {
    const prefix = body.split('JOINT_CHAT_STICKER::')[0].trim().replace(/[:\-–—]+$/, '').trim();
    body = prefix ? `${prefix}: sent a sticker` : 'Sent you a sticker';
  }

  const options = {
    body,
    icon: avatar || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    data: {
      url: payload.url || payload.target_url || '/notifications.html',
      attachment_url: payload.attachment_url || '',
      attachment_type: payload.attachment_type || ''
    },
    tag: payload.tag || payload.notification_id || undefined,
    renotify: false
  };

  // The large image must be the message attachment, never the sender avatar.
  if (attachmentPreview) options.image = attachmentPreview;

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/notifications.html';
  const destination = new URL(target, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(destination);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(destination);
  })());
});


/* JOINT offline support. Network/API writes are never cached by this worker. */
const JOINT_SHELL_CACHE = 'joint-shell-v2';
const JOINT_MEDIA_CACHE = 'joint-media-v2';
const JOINT_OFFLINE_FALLBACK = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#6938d1"><title>JOINT offline</title><body style="margin:0;background:#f7f4fc;color:#242033;font:16px/1.5 Arial,sans-serif;display:grid;min-height:100vh;place-items:center"><main style="max-width:420px;padding:28px;text-align:center"><div style="font-size:42px;font-weight:900;color:#6938d1">J</div><h1 style="font-size:24px">You're offline</h1><p>Previously opened JOINT pages and cached content remain available. Connect to the internet to load something new.</p><button onclick="location.href='/'" style="border:0;border-radius:10px;background:#6938d1;color:#fff;padding:12px 20px;font-weight:700">Try JOINT home</button></main></body></html>`;

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  // Claim existing JOINT tabs without deleting any caches owned by other features.
  event.waitUntil(self.clients.claim());
});

function jointIsApiUrl(url) {
  return /\/(?:rest\/v1|auth\/v1|functions\/v1)\//.test(url.pathname);
}

function jointNavigationKey(request) {
  const url = new URL(request.url);
  return new Request(url.origin + url.pathname, { method: 'GET' });
}

async function jointStaleWhileRevalidateNavigation(request) {
  const cache = await caches.open(JOINT_SHELL_CACHE);
  const key = jointNavigationKey(request);
  const update = fetch(request).then(async response => {
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (response.ok && !response.redirected && contentType.includes('text/html') &&
        response.type !== 'opaque') {
      await cache.put(key, response.clone());
    }
    return response;
  }).catch(() => null);

  // A previously opened JOINT screen appears immediately; the network refresh
  // updates the cached document for the next visit without interrupting this one.
  const cached = await cache.match(key);
  if (cached) {
    update.catch(() => {});
    return cached;
  }
  const response = await update;
  return response || new Response(JOINT_OFFLINE_FALLBACK, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function jointStaleWhileRevalidate(request) {
  const cache = await caches.open(JOINT_SHELL_CACHE);
  const cached = await cache.match(request);
  const update = fetch(request).then(async response => {
    if (response && (response.ok || response.type === 'opaque')) {
      await cache.put(request, response.clone());
    }
    return response;
  }).catch(() => null);
  if (cached) {
    update.catch(() => {});
    return cached;
  }
  const response = await update;
  return response || new Response('', { status: 504, statusText: 'Offline resource unavailable' });
}

async function jointServeCachedRange(request) {
  const cache = await caches.open(JOINT_MEDIA_CACHE);
  const url = new URL(request.url);
  const range = request.headers.get('range') || '';
  const rangeUrl = new URL(url.href);
  rangeUrl.searchParams.set('__joint_range_cache_v2', range);
  const rangeKey = new Request(rangeUrl.href, { method: 'GET' });
  const exactCached = await cache.match(rangeKey);
  if (exactCached) return exactCached;

  const fullRequest = new Request(url.href, { method: 'GET' });
  const fullCached = await cache.match(fullRequest);
  if (fullCached) {
    const blob = await fullCached.blob();
    const match = range.match(/^bytes=(\d*)-(\d*)$/i);
    if (match) {
      const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2] || 0));
      const end = match[2] ? Math.min(blob.size - 1, Number(match[2])) : blob.size - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < blob.size) {
        const headers = new Headers(fullCached.headers);
        headers.set('Accept-Ranges', 'bytes');
        headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + blob.size);
        headers.set('Content-Length', String(end - start + 1));
        return new Response(blob.slice(start, end + 1), {
          status: 206, statusText: 'Partial Content', headers
        });
      }
    }
  }

  const response = await fetch(request);
  // Store only bounded public-media chunks. This lets a previously viewed
  // segment replay offline without downloading an entire large video.
  const length = Number(response.headers.get('content-length') || 0);
  if (response.status === 206 && response.type !== 'opaque' && length > 0 &&
      length <= 4 * 1024 * 1024) {
    try {
      await cache.put(rangeKey, response.clone());
      const keys = await cache.keys();
      if (keys.length > 180) {
        await Promise.all(keys.slice(0, keys.length - 180).map(key => cache.delete(key)));
      }
    } catch (_) { /* Storage pressure must not interrupt media playback. */ }
  }
  return response;
}

async function jointMediaCacheFirst(request) {
  const cache = await caches.open(JOINT_MEDIA_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (!response || response.status !== 200 || response.type === 'opaque') return response;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  const length = Number(response.headers.get('content-length') || 0);
  const isImage = type.startsWith('image/');
  const isAudio = type.startsWith('audio/');
  const isVideo = type.startsWith('video/');
  const maxBytes = isImage ? 8 * 1024 * 1024 : 25 * 1024 * 1024;
  if ((isImage || isAudio || isVideo) && length > 0 && length <= maxBytes) {
    try {
      await cache.put(request, response.clone());
      const keys = await cache.keys();
      if (keys.length > 90) {
        await Promise.all(keys.slice(0, keys.length - 90).map(key => cache.delete(key)));
      }
    } catch (_) { /* Quota pressure must not block playback. */ }
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (!request || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (jointIsApiUrl(url)) return;
  if (request.headers.has('range')) {
    if (['audio', 'video'].includes(request.destination) &&
        url.pathname.includes('/storage/v1/object/public/')) {
      event.respondWith(jointServeCachedRange(request));
    }
    return;
  }

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(jointStaleWhileRevalidateNavigation(request));
    return;
  }

  // Cache only the fixed Supabase JS bundle needed to reopen JOINT offline.
  if (request.destination === 'script' &&
      url.hostname === 'cdn.jsdelivr.net' &&
      url.pathname === '/npm/@supabase/supabase-js@2/dist/umd/supabase.js') {
    event.respondWith(jointStaleWhileRevalidate(request));
    return;
  }

  // Public Supabase Storage media only. Signed/private object URLs are deliberately excluded.
  if (['image', 'audio', 'video'].includes(request.destination) &&
      url.pathname.includes('/storage/v1/object/public/')) {
    event.respondWith(jointMediaCacheFirst(request));
    return;
  }

  if (url.origin === self.location.origin &&
      ['script', 'style', 'font', 'image'].includes(request.destination)) {
    event.respondWith(jointStaleWhileRevalidate(request));
  }
});

self.addEventListener('sync', event => {
  if (event.tag !== 'joint-pending-actions') return;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach(client => {
      try { client.postMessage({ type: 'JOINT_SYNC_PENDING' }); } catch (_) {}
    });
  })());
});

