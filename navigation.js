/* JOINT in-app navigation continuity.
   When a user revisits a page already present in this tab's history, return to
   that existing history entry so the browser can restore its live document
   (feed DOM, media elements, playback and scroll) instead of loading a copy. */
(function () {
  if (window.__jointNavigationContinuityInstalled) return;
  window.__jointNavigationContinuityInstalled = true;

  const STORE_KEY = 'joint_navigation_history_v3';
  const STATE_KEY = '__jointNavigationIndex';
  let historyData = { entries: [], index: -1 };
  let currentIndex = -1;
  let lastTap = { href: '', at: 0 };

  function routeKey(value) {
    try {
      const url = value instanceof URL ? value : new URL(value, location.href);
      if (url.origin !== location.origin) return '';
      let path = url.pathname.replace(/\/+$/, '') || '/';
      // Treat the site root and index.html as the same Home destination.
      if (path === '/') path = '/index.html';
      return path + url.search + url.hash;
    } catch (_) { return ''; }
  }
  function readStore() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null');
      if (parsed && Array.isArray(parsed.entries)) historyData = parsed;
    } catch (_) {}
  }
  function writeStore() {
    try {
      historyData.index = currentIndex;
      sessionStorage.setItem(STORE_KEY, JSON.stringify(historyData));
    } catch (_) {}
  }
  function stampCurrentEntry() {
    try {
      const state = history.state && typeof history.state === 'object' ? history.state : {};
      history.replaceState({ ...state, [STATE_KEY]: currentIndex }, '', location.href);
    } catch (_) {}
  }
  function initializeEntry() {
    readStore();
    const key = routeKey(location.href);
    const stateIndex = history.state && Number.isInteger(history.state[STATE_KEY])
      ? history.state[STATE_KEY] : -1;

    if (stateIndex >= 0 && historyData.entries[stateIndex] === key) {
      currentIndex = stateIndex;
    } else {
      const previousIndex = Number.isInteger(historyData.index) ? historyData.index : -1;
      historyData.entries = historyData.entries.slice(0, Math.max(0, previousIndex + 1));
      currentIndex = historyData.entries.length;
      historyData.entries.push(key);
      stampCurrentEntry();
    }
    writeStore();
  }
  function isCurrentPage(url) {
    return !!url && routeKey(url) === routeKey(location.href);
  }
  function targetOf(anchor) {
    try { return new URL(anchor.href, location.href); } catch (_) { return null; }
  }
  function eligibleInternalLink(anchor, url) {
    if (!anchor || !url || url.origin !== location.origin) return false;
    if (anchor.target && anchor.target !== '_self') return false;
    if (anchor.hasAttribute('download')) return false;
    if (!/\.html?$/i.test(url.pathname) && url.pathname !== '/') return false;
    if (anchor.closest('[data-no-joint-history], .external-navigation')) return false;
    return true;
  }
  function findPreviousEntry(key) {
    for (let i = Math.min(currentIndex - 1, historyData.entries.length - 1); i >= 0; i--) {
      if (historyData.entries[i] === key) return i;
    }
    return -1;
  }

  initializeEntry();

  window.addEventListener('popstate', function (event) {
    const index = event.state && Number.isInteger(event.state[STATE_KEY])
      ? event.state[STATE_KEY] : -1;
    if (index >= 0) currentIndex = index;
    writeStore();
    lastTap = { href: '', at: 0 };
  });
  window.addEventListener('pageshow', function (event) {
    // On BFCache restoration, the page's original DOM and media nodes are live.
    const index = history.state && Number.isInteger(history.state[STATE_KEY])
      ? history.state[STATE_KEY] : -1;
    if (index >= 0) currentIndex = index;
    writeStore();
    if (event.persisted) lastTap = { href: '', at: 0 };
  });

  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target && event.target.closest
      ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    const url = targetOf(anchor);
    if (!eligibleInternalLink(anchor, url)) {
      lastTap = { href: '', at: 0 };
      return;
    }

    const key = routeKey(url);
    if (isCurrentPage(url)) {
      const now = Date.now();
      if (lastTap.href === key && now - lastTap.at <= 800) {
        lastTap = { href: '', at: 0 };
        // Let the page-specific handler decide whether this is a refresh gesture.
        return;
      }
      event.preventDefault();
      lastTap = { href: key, at: now };
      return;
    }

    lastTap = { href: '', at: 0 };
    const priorIndex = findPreviousEntry(key);
    if (priorIndex >= 0) {
      event.preventDefault();
      history.go(priorIndex - currentIndex);
    }
    // First visit: preserve the page's existing native load and initialization.
  }, true);
})();
