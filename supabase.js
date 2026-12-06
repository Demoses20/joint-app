
/* JOINT offline layer: user-partitioned read cache, safe read-receipt queue and media preloading.
   This runs before Supabase is initialized so its requests use the wrapped fetch. */
(function installJointOfflineLayer() {
  'use strict';
  if (window.JOINTOffline) return;

  const DB_NAME = 'joint-offline-v1';
  const DB_VERSION = 1;
  const API_MAX_BYTES = 2 * 1024 * 1024;
  const API_MAX_ROWS = 450;
  const API_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const READ_TABLES = new Set([
    'joint_posts', 'joint_post_media', 'joint_post_views', 'joint_post_shares',
    'joint_comments', 'joint_comment_reactions', 'joint_likes', 'joint_saves',
    'joint_follows', 'joint_profiles', 'joint_conversations', 'joint_messages',
    'joint_message_reactions', 'joint_message_reads', 'joint_conversation_user_state'
  ]);
  const QUEUE_TABLES = new Set(['joint_message_reads', 'joint_conversation_user_state']);
  const nativeFetch = window.fetch.bind(window);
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
      // Fast revisit: serve this user's recently viewed, RLS-filtered read result
      // immediately, while refreshing it quietly for the next visit.
      if (meta) {
        const cached = await readApiCache(meta);
        if (cached) {
          nativeFetch(request.clone()).then(async response => {
            if (response && response.ok) {
              await saveApiResponse(meta, response);
              try {
                window.dispatchEvent(new CustomEvent('joint-offline-cache-updated', {
                  detail: { table: meta.table, url: request.url }
                }));
              } catch (_) {}
            }
          }).catch(() => {});
          return cached;
        }
      }
      try {
        const response = await nativeFetch(request.clone());
        if (meta) await saveApiResponse(meta, response);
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
    }, { rootMargin: '1800px 0px' });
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
    const key = 'joint-page-position-v1:' + location.pathname + location.search;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (_) {}
    window.addEventListener('pagehide', () => {
      try {
        sessionStorage.setItem(key, JSON.stringify({
          x: window.scrollX || 0, y: window.scrollY || 0, at: Date.now()
        }));
      } catch (_) {}
    });
    if (saved && Date.now() - Number(saved.at || 0) < 12 * 60 * 60 * 1000) {
      const restore = () => {
        if (Number.isFinite(Number(saved.y))) window.scrollTo(Number(saved.x) || 0, Number(saved.y) || 0);
      };
      window.addEventListener('pageshow', () => {
        requestAnimationFrame(() => requestAnimationFrame(restore));
        setTimeout(restore, 250);
        setTimeout(restore, 900);
      }, { once: true });
    }
  }

  function registerOfflineWorker() {
    if (!('serviceWorker' in navigator) ||
        (location.protocol !== 'https:' && location.hostname !== 'localhost')) return;
    navigator.serviceWorker.register('/joint-sw.js')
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
    getPendingCount: async () => {
      try { return (await idbRequest('pendingActions', 'readonly', store => store.getAll())).length; }
      catch (_) { return 0; }
    }
  };

  registerOfflineWorker();
  setupMediaPreloading();
  restorePagePosition();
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


/* Fallback attachment for pages that initialize the shared client asynchronously. */
if (window.JOINTOffline && window.jointSupabaseConnection &&
    typeof window.JOINTOffline.attachAuth === 'function') {
  window.jointSupabaseConnection
    .then(client => window.JOINTOffline.attachAuth(client))
    .catch(() => {});
}
