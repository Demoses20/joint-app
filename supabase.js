
/* JOINT offline layer: user-partitioned read cache, safe read-receipt queue and media preloading.
   This runs before Supabase is initialized so its requests use the wrapped fetch. */
(function installJointOfflineLayer() {
  'use strict';
  if (window.JOINTOffline) return;

  const DB_NAME = 'joint-offline-v1';
  const DB_VERSION = 2;
  const API_MAX_BYTES = 4 * 1024 * 1024;
  const API_MAX_ROWS = 1400;
  const API_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const APP_PAGES = ['index.html','meetings.html','classes.html','my-learning.html','friends.html','chat.html','conversation.html','member-profile.html','profile.html','settings.html','notifications.html'];
  const inflight = new Map();
  let warmUserId = '';
  const READ_TABLES = new Set([
    'joint_posts', 'joint_post_media', 'joint_post_views', 'joint_post_shares',
    'joint_comments', 'joint_comment_reactions', 'joint_likes', 'joint_saves',
    'joint_follows', 'joint_profiles', 'joint_conversations', 'joint_messages',
    'joint_message_reactions', 'joint_message_reads', 'joint_conversation_user_state'
  ]);
  const QUEUE_TABLES = new Set(['joint_message_reads', 'joint_conversation_user_state']);
  const nativeFetch = window.fetch.bind(window);
  // Ask Chromium/Android to retain JOINT's local cache under storage pressure.
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
  } catch (_) {}
  let dbPromise;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('apiCache')) {
          const store = db.createObjectStore('apiCache', { keyPath: 'key' });
          store.createIndex('userId', 'userId', { unique: false });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('pendingActions')) {
          const store = db.createObjectStore('pendingActions', { keyPath: 'id' });
          store.createIndex('userId', 'userId', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open JOINT offline storage'));
    });
    return dbPromise;
  }

  async function idbRequest(storeName, mode, operation) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let request;
      try { request = operation(store); }
      catch (error) { reject(error); return; }
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function jwtUserId(request) {
    try {
      const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const part = token.split('.')[1];
      if (!part) return null;
      let base64 = part.replace(/-/g, '+').replace(/_/g, '/');
      base64 += '='.repeat((4 - base64.length % 4) % 4);
      const payload = JSON.parse(decodeURIComponent(Array.from(atob(base64), c =>
        '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('')));
      return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
    } catch (_) { return null; }
  }

  function restTable(request) {
    try {
      const url = new URL(request.url);
      if (!url.pathname.includes('/rest/v1/')) return null;
      const table = url.pathname.split('/rest/v1/')[1].split('/')[0];
      return table && !['rpc', ''].includes(table) ? table : null;
    } catch (_) { return null; }
  }

  function requestMeta(request) {
    const table = restTable(request);
    const userId = jwtUserId(request);
    return table && userId ? { table, userId, key: userId + '|' + request.url } : null;
  }

  function cacheMeta(request) {
    if (request.method !== 'GET') return null;
    const meta = requestMeta(request);
    if (!meta || !READ_TABLES.has(meta.table)) return null;
    const url = new URL(request.url);
    const select = (url.searchParams.get('select') || '').toLowerCase();
    // Account status is a live security gate and must never come from offline cache.
    if (meta.table === 'joint_profiles' && (!select || select.includes('*') || select.includes('account_status'))) return null;
    return meta;
  }

  async function saveApiResponse(meta, response) {
    try {
      if (!meta || !response || !response.ok || response.status !== 200) return;
      const type = (response.headers.get('content-type') || '').toLowerCase();
      if (!type.includes('json')) return;
      const body = await response.clone().text();
      if (!body || body.length > API_MAX_BYTES) return;
      const record = {
        key: meta.key, userId: meta.userId, url: response.url,
        status: response.status, statusText: response.statusText,
        headers: Array.from(response.headers.entries()).filter(([name]) =>
          !['content-length', 'content-encoding', 'transfer-encoding', 'connection', 'set-cookie'].includes(name.toLowerCase())),
        body, updatedAt: Date.now()
      };
      await idbRequest('apiCache', 'readwrite', store => store.put(record));
      const all = await idbRequest('apiCache', 'readonly', store => store.getAll());
      if (all.length > API_MAX_ROWS) {
        all.sort((a, b) => a.updatedAt - b.updatedAt);
        const remove = all.slice(0, all.length - API_MAX_ROWS);
        const db = await openDb();
        const tx = db.transaction('apiCache', 'readwrite');
        const store = tx.objectStore('apiCache');
        remove.forEach(item => store.delete(item.key));
      }
    } catch (_) { /* Cache quota/storage failures must never break the live request. */ }
  }

  async function readApiCache(meta) {
    try {
      const item = await idbRequest('apiCache', 'readonly', store => store.get(meta.key));
      if (!item || Date.now() - item.updatedAt > API_TTL_MS) return null;
      return new Response(item.body, {
        status: item.status || 200,
        statusText: item.statusText || 'OK',
        headers: item.headers || [['content-type', 'application/json']]
      });
    } catch (_) { return null; }
  }

  async function queueEligibleReadReceipt(request, meta) {
    if (!meta || !QUEUE_TABLES.has(meta.table) || request.method !== 'POST') return false;
    const url = new URL(request.url);
    const prefer = (request.headers.get('prefer') || '').toLowerCase().replace(/\s/g, '');
    if (!url.searchParams.has('on_conflict') ||
        !prefer.includes('resolution=merge-duplicates') ||
        !prefer.includes('return=minimal')) return false;
    try {
      const body = JSON.parse(await request.clone().text());
      const rows = Array.isArray(body) ? body : [body];
      if (!rows.length || rows.some(row => !row || row.user_id !== meta.userId)) return false;
      const headers = {};
      ['apikey', 'content-type', 'prefer', 'accept'].forEach(name => {
        const value = request.headers.get(name);
        if (value) headers[name] = value;
      });
      const id = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : String(Date.now()) + '-' + Math.random().toString(16).slice(2);
      await idbRequest('pendingActions', 'readwrite', store => store.put({
        id, userId: meta.userId, url: request.url, method: 'POST',
        headers, body: JSON.stringify(body), createdAt: Date.now()
      }));
      try {
        const registration = await navigator.serviceWorker.ready;
        if (registration.sync && registration.sync.register) {
          await registration.sync.register('joint-pending-actions');
        }
      } catch (_) {}
      return true;
    } catch (_) { return false; }
  }

  async function flushPendingActions() {
    try {
      if (!navigator.onLine || !window.jointSupabaseConnection) return;
      const client = await window.jointSupabaseConnection;
      const { data, error } = await client.auth.getSession();
      if (error || !data || !data.session || !data.session.access_token || !data.session.user) return;
      const userId = data.session.user.id;
      const items = await idbRequest('pendingActions', 'readonly', store => store.getAll());
      const pending = items.filter(item => item.userId === userId).sort((a, b) => a.createdAt - b.createdAt);
      for (const item of pending) {
        try {
          const headers = new Headers(item.headers || {});
          headers.set('authorization', 'Bearer ' + data.session.access_token);
          const response = await nativeFetch(item.url, {
            method: item.method, headers, body: item.body
          });
          if (response.ok || response.status === 409) {
            await idbRequest('pendingActions', 'readwrite', store => store.delete(item.id));
          } else if (response.status >= 400 && response.status < 500 &&
                     response.status !== 401 && response.status !== 403) {
            // Invalid/stale read receipts should not remain queued forever.
            await idbRequest('pendingActions', 'readwrite', store => store.delete(item.id));
          } else {
            break;
          }
        } catch (_) { break; }
      }
    } catch (_) { /* Keep queued actions for the next online opportunity. */ }
  }

  window.fetch = function jointOfflineFetch(input, init) {
    let request;
    try { request = new Request(input, init); }
    catch (_) { return nativeFetch(input, init); }
    const meta = cacheMeta(request);
    const writeMeta = request.method === 'POST' ? requestMeta(request) : null;
    return (async () => {
      if (meta) {
        const cached = await readApiCache(meta);
        if (cached) {
          const refresh = () => {
            if (inflight.has(meta.key)) return inflight.get(meta.key);
            const task = nativeFetch(request.clone()).then(async response => {
              if (response && response.ok) {
                await saveApiResponse(meta, response);
                try {
                  window.dispatchEvent(new CustomEvent('joint-offline-cache-updated', {
                    detail: { table: meta.table, url: request.url }
                  }));
                } catch (_) {}
              }
              return response;
            }).catch(() => null).finally(() => inflight.delete(meta.key));
            inflight.set(meta.key, task);
            return task;
          };
          // Return local data immediately; refresh the stored copy without blocking UI.
          refresh().catch(() => {});
          return cached;
        }
        if (inflight.has(meta.key)) {
          const shared = await inflight.get(meta.key);
          return shared ? shared.clone() : nativeFetch(request.clone());
        }
      }
      try {
        let task;
        if (meta) {
          task = nativeFetch(request.clone()).then(async response => {
            if (meta) await saveApiResponse(meta, response);
            return response;
          }).finally(() => inflight.delete(meta.key));
          inflight.set(meta.key, task);
          return await task;
        }
        const response = await nativeFetch(request.clone());
        return response;
      } catch (networkError) {
        if (meta) {
          const cached = await readApiCache(meta);
          if (cached) return cached;
        }
        if (await queueEligibleReadReceipt(request, writeMeta)) {
          return new Response(null, { status: 204 });
        }
        throw networkError;
      }
    })();
  };

  function clearUserCache(userId) {
    if (!userId) return;
    // Private signed chat media is shared only within the active device session.
    // Clear it on sign-out/account switch so another account cannot inherit it.
    try { if ('caches' in window) caches.delete('joint-private-media-v1'); } catch (_) {}
    openDb().then(db => {
      const tx = db.transaction(['apiCache', 'pendingActions'], 'readwrite');
      ['apiCache', 'pendingActions'].forEach(name => {
        const store = tx.objectStore(name);
        const index = store.index('userId');
        const cursor = index.openCursor(IDBKeyRange.only(userId));
        cursor.onsuccess = () => {
          const current = cursor.result;
          if (current) { current.delete(); current.continue(); }
        };
      });
    }).catch(() => {});
  }

  function attachAuth(client) {
    if (!client || !client.auth || !client.auth.onAuthStateChange ||
        client.auth.__jointOfflineAttached) return;
    client.auth.__jointOfflineAttached = true;
    const originalGetUser = client.auth.getUser.bind(client.auth);
    client.auth.getUser = async function jointOfflineGetUser(...args) {
      const result = await originalGetUser(...args);
      if (!result || !result.error || args.length) return result;
      const error = result.error;
      const networkFailure = error.name === 'AuthRetryableFetchError' ||
        (!error.status && (!navigator.onLine ||
          /failed to fetch|network|connection|timeout/i.test(String(error.message || ''))));
      if (!networkFailure) return result;
      try {
        const local = await client.auth.getSession();
        const session = local && local.data && local.data.session;
        if (!local.error && session && session.user &&
            (!session.expires_at || session.expires_at * 1000 > Date.now())) {
          return { data: { user: session.user }, error: null };
        }
      } catch (_) {}
      return result;
    };
    client.auth.onAuthStateChange((event, session) => {
      try {
        const previous = localStorage.getItem('joint_offline_user_scope_v1');
        const next = session && session.user ? session.user.id : '';
        if (previous && previous !== next) clearUserCache(previous);
        if (next) localStorage.setItem('joint_offline_user_scope_v1', next);
        else localStorage.removeItem('joint_offline_user_scope_v1');
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          setTimeout(() => flushPendingActions(), 0);
          if (session && session.user) scheduleWarmStart(client);
        }
      } catch (_) {}
    });
    client.auth.getSession().then(({ data }) => {
      try {
        const next = data && data.session && data.session.user ? data.session.user.id : '';
        const previous = localStorage.getItem('joint_offline_user_scope_v1');
        if (previous && previous !== next) clearUserCache(previous);
        if (next) localStorage.setItem('joint_offline_user_scope_v1', next);
        else localStorage.removeItem('joint_offline_user_scope_v1');
      } catch (_) {}
      flushPendingActions();
      if (data && data.session && data.session.user) scheduleWarmStart(client);
    }).catch(() => {});
  }

  function setupMediaPreloading() {
    if (!('IntersectionObserver' in window)) return;
    if (navigator.connection && navigator.connection.saveData) return;
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        if (el.tagName === 'IMG' && (!el.loading || el.loading === 'lazy')) {
          el.loading = 'eager';
        } else if (el.tagName === 'VIDEO' && (!el.preload || el.preload === 'none')) {
          el.preload = 'metadata';
        }
        observer.unobserve(el);
      });
    }, { rootMargin: '700px 0px' });
    const scan = root => {
      (root || document).querySelectorAll('img,video').forEach(el => {
        if (el.dataset.jointPreloadObserved) return;
        el.dataset.jointPreloadObserved = '1';
        observer.observe(el);
      });
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => scan(document), { once: true });
    } else scan(document);
    const mutationObserver = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(node => {
        if (node.nodeType === 1) {
          if (node.matches && node.matches('img,video')) scan(node.parentNode || document);
          else scan(node);
        }
      }));
    });
    const start = () => {
      if (document.body) mutationObserver.observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  }

  function restorePagePosition() {
    // Save each screen independently, including conversation IDs/query strings.
    // Persist while scrolling as well as on pagehide so Android can restore the
    // last position even if it kills the WebView while the app is backgrounded.
    const key = 'joint-page-position-v2:' + location.pathname + location.search + location.hash;
    let saved = null;
    let lastWrite = 0;
    let forceHomeTop = false;
    try { forceHomeTop = sessionStorage.getItem('joint_home_force_top_v1') === '1'; } catch (_) {}
    const writePosition = (force) => {
      const now = Date.now();
      if (!force && now - lastWrite < 350) return;
      lastWrite = now;
      try {
        sessionStorage.setItem(key, JSON.stringify({
          x: window.scrollX || 0, y: window.scrollY || 0, at: now
        }));
      } catch (_) {}
    };
    window.addEventListener('scroll', () => writePosition(false), { passive: true });
    window.addEventListener('pagehide', () => writePosition(true));
    try { saved = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (_) {}
    if (forceHomeTop) {
      try { sessionStorage.removeItem(key); } catch (_) {}
      try { history.scrollRestoration = 'manual'; } catch (_) {}
      return;
    }
    if (!saved || Date.now() - Number(saved.at || 0) >= 12 * 60 * 60 * 1000) return;

    let attempts = 0;
    let finished = false;
    const targetY = Math.max(0, Number(saved.y) || 0);
    const targetX = Math.max(0, Number(saved.x) || 0);
    const restore = () => {
      if (finished) return;
      attempts += 1;
      // Wait until async feed/chat rendering has produced enough height; an
      // early scrollTo would otherwise clamp to zero and lose the old position.
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (maxY >= targetY || attempts >= 40) {
        window.scrollTo(targetX, Math.min(targetY, maxY));
        if (maxY >= targetY || attempts >= 40) finished = true;
      }
      if (!finished) setTimeout(restore, 200);
    };
    const beginRestore = (event) => {
      if (event && event.persisted) return; // BFCache kept the exact live page and scroll.
      requestAnimationFrame(() => requestAnimationFrame(restore));
    };
    window.addEventListener('pageshow', beginRestore);
    if (document.readyState === 'complete') beginRestore();
    else window.addEventListener('load', beginRestore, { once: true });
    // Retry as data arrives after DOMContentLoaded (feed and chat are async).
    if ('MutationObserver' in window && document.documentElement) {
      const observer = new MutationObserver(() => {
        if (!finished) restore();
        else observer.disconnect();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(() => observer.disconnect(), 9000);
    }
  }


  function restoreMediaPlayback() {
    const storageKey = 'joint-media-state-v1:' + location.pathname + location.search + location.hash;
    const snapshot = () => {
      const items = Array.from(document.querySelectorAll('video,audio')).map((media, index) => {
        const source = media.currentSrc || media.src ||
          (media.querySelector('source') && media.querySelector('source').src) || '';
        if (!source) return null;
        return {
          index, source, time: Number.isFinite(media.currentTime) ? media.currentTime : 0,
          paused: media.paused, muted: media.muted, volume: media.volume,
          rate: media.playbackRate
        };
      }).filter(Boolean);
      try { sessionStorage.setItem(storageKey, JSON.stringify({ at: Date.now(), items })); } catch (_) {}
    };
    let saved = null;
    let forceHomeTop = false;
    try {
      forceHomeTop = sessionStorage.getItem('joint_home_force_top_v1') === '1';
      saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (forceHomeTop) sessionStorage.removeItem(storageKey);
    } catch (_) {}
    if (!forceHomeTop && saved && Date.now() - Number(saved.at || 0) < 12 * 60 * 60 * 1000) {
      const restore = () => {
        const mediaElements = Array.from(document.querySelectorAll('video,audio'));
        (saved.items || []).forEach(item => {
          const media = mediaElements[item.index];
          if (!media) return;
          const source = media.currentSrc || media.src ||
            (media.querySelector('source') && media.querySelector('source').src) || '';
          if (!source || source !== item.source) return;
          const apply = () => {
            try {
              if (Number.isFinite(item.time) && item.time > 0) media.currentTime = item.time;
              media.muted = !!item.muted;
              if (Number.isFinite(item.volume)) media.volume = Math.max(0, Math.min(1, item.volume));
              if (Number.isFinite(item.rate)) media.playbackRate = item.rate;
              // Never force autoplay after a return; restore the playback position safely.
            } catch (_) {}
          };
          if (media.readyState >= 1) apply();
          else media.addEventListener('loadedmetadata', apply, { once: true });
        });
      };
      window.addEventListener('pageshow', event => { if (!event.persisted) requestAnimationFrame(restore); }, { once: true });
      if (document.readyState !== 'loading') requestAnimationFrame(restore);
      else document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(restore), { once: true });
    }
    let writeTimer = 0;
    const save = () => {
      if (writeTimer) clearTimeout(writeTimer);
      writeTimer = setTimeout(snapshot, 250);
    };
    document.addEventListener('timeupdate', save, true);
    document.addEventListener('pause', save, true);
    document.addEventListener('play', save, true);
    window.addEventListener('pagehide', snapshot);
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') snapshot();
    });
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', snapshot, { once: true });
    } else snapshot();
  }

  function lowDataMode() {
    const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return !!(c && (c.saveData || /^(slow-2g|2g)$/i.test(c.effectiveType || '')));
  }

  async function prefetchPages() {
    if (!('caches' in window) || !navigator.onLine || lowDataMode()) return;
    const cache = await caches.open('joint-shell-v4');
    const pages = APP_PAGES.slice();
    let cursor = 0;
    const worker = async () => {
      while (cursor < pages.length) {
        const page = pages[cursor++];
        const url = new URL(page, location.origin);
        const key = new Request(url.origin + url.pathname, { method: 'GET' });
        try {
          if (await cache.match(key)) continue;
          const response = await nativeFetch(new Request(url.href, {
            method: 'GET', credentials: 'same-origin',
            headers: { 'Accept': 'text/html' }
          }));
          const type = (response.headers.get('content-type') || '').toLowerCase();
          if (response.ok && !response.redirected && type.includes('text/html') &&
              response.type !== 'opaque') await cache.put(key, response.clone());
        } catch (_) { /* A single unavailable page must not stop other pages. */ }
      }
    };
    await Promise.all([worker(), worker()]);
  }

  async function preloadMediaUrl(url, kind, privateMedia) {
    try {
      if (!url || !navigator.onLine) return;
      const parsed = new URL(url, location.href);
      if (parsed.hostname !== 'pkadxjsadopktlnlxnhc.supabase.co') return;
      const isPublic = parsed.pathname.includes('/storage/v1/object/public/');
      const isPrivateChat = parsed.pathname.includes('/storage/v1/object/sign/joint-chat-media/');
      if (privateMedia ? !isPrivateChat : !isPublic) return;
      const isVideo = String(kind || '').toLowerCase() === 'video';
      const headers = {};
      if (isVideo) headers.Range = 'bytes=0-1048575';
      const response = await nativeFetch(parsed.href, { method: 'GET', headers });
      if (!response || (!response.ok && response.status !== 206)) return;
      // The service worker stores public and signed private media in Cache Storage.
      // If it is not controlling this first visit yet, store a bounded response here.
      if (!('caches' in window)) return;
      const cacheName = privateMedia ? 'joint-private-media-v1' : 'joint-media-v3';
      const cache = await caches.open(cacheName);
      // Signed chat URLs are bearer credentials. Keep their signature/token in
      // the cache key so two signed URLs for the same path cannot share bytes.
      const cacheUrl = privateMedia
        ? new URL(parsed.href)
        : new URL(parsed.origin + parsed.pathname);
      if (isVideo) cacheUrl.searchParams.set(
        privateMedia ? '__joint_private_range_v1' : '__joint_range_cache_v2',
        'bytes=0-1048575'
      );
      const key = new Request(cacheUrl.href, { method: 'GET' });
      const length = Number(response.headers.get('content-length') || 0);
      const limit = isVideo ? 4 * 1024 * 1024 : 8 * 1024 * 1024;
      if (length && length > limit) return;
      const clone = response.clone();
      const blob = await clone.blob();
      if (blob.size > limit) return;
      const storedHeaders = new Headers(response.headers);
      if (response.status === 206) {
        storedHeaders.set('X-JOINT-Cached-Status', '206');
        storedHeaders.delete('content-length');
      }
      await cache.put(key, new Response(blob, {
        status: 200, statusText: 'OK', headers: storedHeaders
      }));
      const keys = await cache.keys();
      const maxEntries = privateMedia ? 160 : 260;
      if (keys.length > maxEntries) {
        await Promise.all(keys.slice(0, keys.length - maxEntries).map(k => cache.delete(k)));
      }
    } catch (_) { /* Preloading is optional and never blocks visible media. */ }
  }

  async function preloadFeedMedia(posts) {
    if (!Array.isArray(posts) || lowDataMode()) return;
    const tasks = [];
    for (const post of posts) {
      const media = Array.isArray(post.mediaItems) ? post.mediaItems :
        (Array.isArray(post.media_urls) ? post.media_urls : []);
      for (const item of media) {
        const entry = typeof item === 'string'
          ? { url: item, type: /\.(mp4|webm|mov)(\?|$)/i.test(item) ? 'video' : 'image' }
          : item;
        if (entry && entry.url && String(entry.type || entry.media_type || 'image').toLowerCase() !== 'video') tasks.push({ url: entry.url, kind: 'image' });
      }
      if (post.mediaUrl && String(post.mediaType || 'image').toLowerCase() !== 'video') tasks.push({ url: post.mediaUrl, kind: 'image' });
      if (tasks.length >= 28) break;
    }
    const seen = new Set();
    const unique = tasks.filter(item => {
      if (seen.has(item.url)) return false;
      seen.add(item.url); return true;
    }).slice(0, 8);
    // Images are cached in full; videos get only an initial segment to avoid
    // unexpectedly consuming a large amount of mobile data.
    for (let i = 0; i < unique.length; i += 3) {
      await Promise.all(unique.slice(i, i + 3).map(item =>
        preloadMediaUrl(item.url, item.kind, false)));
    }
  }

  async function warmChatData(client, user) {
    try {
      const uid = user.id;
      const [profilesResult, conversationsResult] = await Promise.all([
        client.from('joint_profiles').select('id,display_name,avatar_url,account_type,country,state_region,username')
          .neq('id', uid).order('display_name').limit(500),
        client.from('joint_conversations').select('id,user1_id,user2_id,updated_at')
          .or(`user1_id.eq.${uid},user2_id.eq.${uid}`).order('updated_at', { ascending: false }).limit(100)
      ]);
      const conversations = conversationsResult.data || [];
      if (conversationsResult.error || !conversations.length) return;
      const ids = conversations.map(c => c.id);
      const others = [...new Set(conversations.map(c => c.user1_id === uid ? c.user2_id : c.user1_id))];
      const [otherProfiles, listMessages, states, reads] = await Promise.all([
        client.from('joint_profiles').select('id,display_name,avatar_url,account_type').in('id', others),
        client.from('joint_messages').select('id,conversation_id,body,message_type,created_at,sender_id')
          .in('conversation_id', ids).order('created_at', { ascending: false }).limit(1000),
        client.from('joint_conversation_user_state').select('conversation_id,is_hidden,is_unread,last_read_at')
          .eq('user_id', uid).in('conversation_id', ids),
        client.from('joint_message_reads').select('conversation_id,last_read_at')
          .eq('user_id', uid).in('conversation_id', ids)
      ]);
      const recent = conversations.slice(0, 8);
      const mediaItems = [];
      for (let i = 0; i < recent.length; i += 2) {
        const group = recent.slice(i, i + 2);
        await Promise.all(group.map(async conversation => {
          try {
            const [messagesResult] = await Promise.all([
              client.from('joint_messages').select('*').eq('conversation_id', conversation.id)
                .order('created_at', { ascending: true }).limit(500)
            ]);
            const messages = messagesResult.data || [];
            const messageIds = messages.map(m => m.id).filter(Boolean);
            const senderIds = [...new Set(messages.map(m => m.sender_id).filter(Boolean))];
            const otherId = conversation.user1_id === uid ? conversation.user2_id : conversation.user1_id;
            await Promise.all([
              messageIds.length ? client.from('joint_message_reactions')
                .select('message_id,user_id,reaction').in('message_id', messageIds) : Promise.resolve(),
              senderIds.length ? client.from('joint_profiles')
                .select('id,display_name,avatar_url').in('id', senderIds) : Promise.resolve(),
              client.from('joint_message_reads').select('last_read_at')
                .eq('conversation_id', conversation.id).eq('user_id', otherId).maybeSingle()
            ]);
            messages.filter(m => m.media_path && ['image','audio','video'].includes(String(m.message_type || '').toLowerCase()))
              .forEach(m => mediaItems.push({ path: m.media_path, type: m.message_type }));
          } catch (_) {}
        }));
      }
      if (!lowDataMode() && navigator.onLine) {
        const unique = [];
        const seen = new Set();
        for (const item of mediaItems) {
          if (!seen.has(item.path)) { seen.add(item.path); unique.push(item); }
        }
        // Warm the newest private attachments first; cap work to keep mobile data
        // and local storage predictable. Videos are prefetched as a 1 MB first chunk.
        for (let i = 0; i < Math.min(unique.length, 24); i += 2) {
          await Promise.all(unique.slice(i, i + 2).map(async item => {
            try {
              const signed = await client.storage.from('joint-chat-media').createSignedUrl(item.path, 3600);
              if (signed.data?.signedUrl) await preloadMediaUrl(signed.data.signedUrl, item.type, true);
            } catch (_) {}
          }));
        }
      }
    } catch (_) { /* Chat warming must never block the visible page. */ }
  }

  async function warmStart(client) {
    try {
      const { data, error } = await client.auth.getSession();
      const user = data && data.session && data.session.user;
      if (error || !user || !user.id || !navigator.onLine) return;
      // Never warm private data for an account that the live JOINT status gate
      // has suspended or permanently deleted.
      const statusResult = await client.from('joint_profiles').select('account_status')
        .eq('id', user.id).maybeSingle();
      if (statusResult.error) return;
      if (statusResult.data?.account_status === 'suspended' ||
          statusResult.data?.account_status === 'permanently_deleted') {
        clearUserCache(user.id);
        return;
      }
      if (warmUserId === user.id) return;
      const warmKey = 'joint_device_warm_v2:' + user.id;
      let lastWarm = 0;
      try { lastWarm = Number(localStorage.getItem(warmKey) || 0); } catch (_) {}
      if (Date.now() - lastWarm < 10 * 60 * 1000) return;
      warmUserId = user.id;
      try { localStorage.setItem(warmKey, String(Date.now())); } catch (_) {}
      // Warm the common feed and private inbox in the background. Queries mirror
      // the current JOINT screens so their first render can hit the same cache keys.
      const feedPromise = (async () => {
        try {
          const result = await client.from('joint_posts').select('*')
            .order('created_at', { ascending: false }).limit(100);
          if (result.error || !Array.isArray(result.data)) return;
          const rows = result.data;
          const ids = [...new Set(rows.map(r => r.author_id || r.user_id).filter(Boolean))];
          if (ids.length) await client.from('joint_profiles')
            .select('id,display_name,avatar_url,account_type,interests').in('id', ids);
          const postIds = rows.map(r => r.id).filter(Boolean);
          const authorIds = [...new Set(rows.map(r => r.author_id || r.user_id).filter(Boolean))];
          const socialResults = await Promise.all([
            postIds.length ? client.from('joint_likes').select('post_id,user_id').in('post_id', postIds) : Promise.resolve({data:[]}),
            postIds.length ? client.from('joint_saves').select('post_id,user_id').in('post_id', postIds) : Promise.resolve({data:[]}),
            client.from('joint_follows').select('follower_id,followed_user_id').eq('follower_id', user.id),
            postIds.length ? client.from('joint_comments').select('id,post_id,user_id,content,created_at,parent_comment_id')
              .in('post_id', postIds).order('created_at', { ascending: false }) : Promise.resolve({data:[]}),
            postIds.length ? client.from('joint_post_views').select('post_id,user_id').in('post_id', postIds) : Promise.resolve({data:[]}),
            postIds.length ? client.from('joint_post_shares').select('post_id,user_id,share_method').in('post_id', postIds) : Promise.resolve({data:[]}),
            authorIds.length ? client.from('joint_follows').select('followed_user_id').in('followed_user_id', authorIds) : Promise.resolve({data:[]})
          ]);
          const commentAuthors = [...new Set((socialResults[3]?.data || []).map(row => row.user_id).filter(Boolean))];
          if (commentAuthors.length) await client.from('joint_profiles')
            .select('id,display_name,username,avatar_url').in('id', commentAuthors);
          await preloadFeedMedia(rows.slice(0, 24).map(r => ({
            mediaItems: Array.isArray(r.media_urls) ? r.media_urls : [],
            mediaUrl: r.media_url || r.image_url || r.video_url || '',
            mediaType: r.media_type || (r.video_url ? 'video' : 'image')
          })));
        } catch (_) {}
      })();
      const friendsPromise = (async () => {
        try {
          await Promise.all([
            client.from('joint_profiles').select('id,username,display_name,bio,avatar_url,account_type,country,state_region')
              .neq('id', user.id).order('display_name', { ascending: true }).limit(200),
            client.from('joint_follows').select('follower_id,followed_user_id'),
            client.from('joint_profiles').select('country,state_region').eq('id', user.id).maybeSingle()
          ]);
        } catch (_) {}
      })();
      const chatPromise = warmChatData(client, user);
      await Promise.allSettled([feedPromise, chatPromise, friendsPromise]);

    } catch (_) {}
  }

  function scheduleWarmStart(client) {
    const pageName = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (pageName === 'index.html' || pageName === '') return;
    const run = () => warmStart(client);
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 3500 });
    else setTimeout(run, 900);
  }

  function registerOfflineWorker() {
    if (!('serviceWorker' in navigator) ||
        (location.protocol !== 'https:' && location.hostname !== 'localhost')) return;
    navigator.serviceWorker.register('/joint-sw.js', { updateViaCache: 'none' })
      .then(registration => {
        if (registration.sync && registration.sync.register) {
          window.addEventListener('online', () => flushPendingActions());
        }
        if (navigator.serviceWorker) {
          navigator.serviceWorker.addEventListener('message', event => {
            if (event.data && event.data.type === 'JOINT_SYNC_PENDING') flushPendingActions();
          });
        }
      })
      .catch(error => console.warn('JOINT offline worker registration failed:', error));
  }

  window.JOINTOffline = {
    flushPendingActions,
    clearUserCache,
    attachAuth,
    prefetchPages,
    preloadFeedMedia,
    warmStart,
    getPendingCount: async () => {
      try { return (await idbRequest('pendingActions', 'readonly', store => store.getAll())).length; }
      catch (_) { return 0; }
    }
  };

  registerOfflineWorker();
  setupMediaPreloading();
  restorePagePosition();
  restoreMediaPlayback();
  window.addEventListener('online', flushPendingActions);
  window.addEventListener('pageshow', flushPendingActions);
})();

// ========================================
// JOINT — SUPABASE CONNECTION
// ========================================

const JOINT_SUPABASE_URL = "https://pkadxjsadopktlnlxnhc.supabase.co";

const JOINT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_giX0L5ZYqHypU89hq269hw_1uP1KrlC";

// Load the official Supabase browser library.
const jointSupabaseReady = new Promise((resolve, reject) => {
  if (window.supabase?.createClient) {
    resolve(window.supabase);
    return;
  }

  const script = document.createElement("script");

  script.src =
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";

  script.onload = () => {
    if (window.supabase?.createClient) {
      resolve(window.supabase);
    } else {
      reject(new Error("Supabase library loaded incorrectly."));
    }
  };

  script.onerror = () => {
    reject(new Error("Could not load the Supabase library."));
  };

  document.head.appendChild(script);
});

window.jointSupabase = null;

window.jointSupabaseConnection = jointSupabaseReady
  .then((library) => {
    if (
      !JOINT_SUPABASE_URL.startsWith("https://") ||
      JOINT_SUPABASE_URL.includes("PASTE_") ||
      JOINT_SUPABASE_PUBLISHABLE_KEY.includes("PASTE_")
    ) {
      throw new Error(
        "Add your JOINT Project URL and publishable key to supabase.js."
      );
    }

    window.jointSupabase = library.createClient(
      JOINT_SUPABASE_URL,
      JOINT_SUPABASE_PUBLISHABLE_KEY
    );
    // Patch only retryable offline auth lookups to use the still-valid local session.
    // Server authorization and all write operations continue to require connectivity.
    if (window.JOINTOffline) window.JOINTOffline.attachAuth(window.jointSupabase);

    console.log("JOINT Supabase client initialized.");

    // Account-status gate: suspended members may access only the appeal page;
    // permanently deleted accounts are signed out. Keep this in the shared
    // Supabase bootstrap so an already-open session is checked on every page.
    const pageName = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    const statusGateExempt = pageName === "auth.html" ||
      pageName === "account-appeal.html" || pageName === "reset-password.html" ||
      pageName.startsWith("admin-") || pageName === "admin.html";
    if (!statusGateExempt) {
      let statusCheckInFlight = false;
      const enforceAccountStatus = async (sessionUser) => {
        if (!sessionUser || statusCheckInFlight) return;
        statusCheckInFlight = true;
        try {
          const { data: profile, error } = await window.jointSupabase
            .from("joint_profiles").select("account_status")
            .eq("id", sessionUser.id).maybeSingle();
          if (error) {
            console.error("JOINT account-status check failed:", error);
            return;
          }
          if (profile?.account_status === "suspended") {
            window.location.replace("account-appeal.html");
          } else if (profile?.account_status === "permanently_deleted") {
            await window.jointSupabase.auth.signOut();
            window.location.replace("auth.html");
          }
        } finally {
          statusCheckInFlight = false;
        }
      };
      window.jointSupabase.auth.onAuthStateChange((event, session) => {
        if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
          window.setTimeout(() => { enforceAccountStatus(session?.user || null); }, 0);
        }
      });
      window.jointSupabase.auth.getUser().then(({ data, error }) => {
        if (!error && data?.user) enforceAccountStatus(data.user);
      }).catch(error => console.error("JOINT account-status check failed:", error));
    }

    return window.jointSupabase;
  })
  .catch((error) => {
    console.error("JOINT Supabase connection setup failed:", error);
    throw error;
  });


/* Load the universal profile-avatar decorator wherever JOINT's shared client is used. */
(function loadJointAvatarHelper() {
  if (window.JointAvatar || document.querySelector('script[data-joint-avatar-helper]')) return;
  const script = document.createElement('script');
  script.src = 'joint-avatar.js?v=20261216-universal1';
  script.async = true;
  script.dataset.jointAvatarHelper = 'true';
  (document.head || document.documentElement).appendChild(script);
})();

/* Fallback attachment for pages that initialize the shared client asynchronously. */
if (window.JOINTOffline && window.jointSupabaseConnection &&
    typeof window.JOINTOffline.attachAuth === 'function') {
  window.jointSupabaseConnection
    .then(client => window.JOINTOffline.attachAuth(client))
    .catch(() => {});
}
