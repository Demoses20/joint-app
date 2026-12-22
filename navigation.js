/* JOINT in-app navigation continuity + distinct single/double tap handling.
   A single tap restores a visited entry. A double tap refreshes the destination
   instead of allowing the first tap to navigate away before the second arrives. */
(function () {
  if (window.__jointNavigationContinuityInstalled) return;
  window.__jointNavigationContinuityInstalled = true;

  const STORE_KEY = 'joint_navigation_history_v3';
  const STATE_KEY = '__jointNavigationIndex';
  const HOME_TOP_KEY = 'joint_home_force_top_v1';
  const DOUBLE_TAP_MS = 320;
  let historyData = { entries: [], index: -1 };
  let currentIndex = -1;
  let pendingTap = null;

  function routeKey(value) {
    try {
      const url = value instanceof URL ? value : new URL(value, location.href);
      if (url.origin !== location.origin) return '';
      const path = url.pathname.replace(/\/+$/, '') || '/';
      if (path === '/' || /\/index\.html?$/i.test(path)) return '/index.html';
      return path + url.search + url.hash;
    } catch (_) { return ''; }
  }
  function isHomeRoute(value) {
    try {
      const url = value instanceof URL ? value : new URL(value, location.href);
      return url.origin === location.origin &&
        (url.pathname.replace(/\/+$/, '') === '' || /\/index\.html?$/i.test(url.pathname));
    } catch (_) { return false; }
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
    if (stateIndex >= 0 && historyData.entries[stateIndex] === key) currentIndex = stateIndex;
    else {
      const previousIndex = Number.isInteger(historyData.index) ? historyData.index : -1;
      historyData.entries = historyData.entries.slice(0, Math.max(0, previousIndex + 1));
      currentIndex = historyData.entries.length;
      historyData.entries.push(key);
      stampCurrentEntry();
    }
    writeStore();
  }
  function isCurrentPage(url) { return !!url && routeKey(url) === routeKey(location.href); }
  function targetOf(anchor) {
    try { return new URL(anchor.href, location.href); } catch (_) { return null; }
  }
  function eligibleInternalLink(anchor, url) {
    return !!(anchor && url && url.origin === location.origin &&
      (!anchor.target || anchor.target === '_self') &&
      !anchor.hasAttribute('download') &&
      (/\.html?$/i.test(url.pathname) || url.pathname === '/') &&
      !anchor.closest('[data-no-joint-history], .external-navigation'));
  }
  function findPreviousEntry(key) {
    for (let i = Math.min(currentIndex - 1, historyData.entries.length - 1); i >= 0; i--) {
      if (historyData.entries[i] === key) return i;
    }
    return -1;
  }
  function clearHomeSnapshots() {
    try {
      const prefixes = [
        'joint_page_scroll_v1:', 'joint-page-position-v2:', 'joint-media-state-v1:'
      ];
      const homePaths = new Set(['/', '/index.html', location.pathname]);
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (!key) continue;
        for (const prefix of prefixes) {
          if (!key.startsWith(prefix)) continue;
          const suffix = key.slice(prefix.length);
          const path = suffix.split(/[?#]/)[0];
          if (homePaths.has(path) || /\/index\.html?$/i.test(path)) {
            sessionStorage.removeItem(key);
          }
        }
      }
    } catch (_) {}
  }
  function refreshDestination(url) {
    const destination = new URL(url.href);
    if (isHomeRoute(destination)) {
      destination.search = '';
      destination.hash = '';
      try {
        sessionStorage.setItem(HOME_TOP_KEY, '1');
        history.scrollRestoration = 'manual';
      } catch (_) {}
      clearHomeSnapshots();
    }
    // Use replace for a double-tap so the stale destination entry is not
    // retained as another back-stack copy. The destination loads afresh.
    if (isCurrentPage(destination)) location.reload();
    else location.replace(destination.href);
  }
  function singleTap(url) {
    if (isCurrentPage(url)) return; // One tap on the current tab never reloads.
    const previousIndex = findPreviousEntry(routeKey(url));
    if (previousIndex >= 0) {
      history.go(previousIndex - currentIndex);
      return;
    }
    location.assign(url.href);
  }
  function cancelPending() {
    if (!pendingTap) return null;
    clearTimeout(pendingTap.timer);
    const item = pendingTap;
    pendingTap = null;
    return item;
  }

  initializeEntry();

  window.addEventListener('popstate', event => {
    const index = event.state && Number.isInteger(event.state[STATE_KEY])
      ? event.state[STATE_KEY] : -1;
    if (index >= 0) currentIndex = index;
    writeStore();
    cancelPending();
  });
  window.addEventListener('pageshow', event => {
    const index = history.state && Number.isInteger(history.state[STATE_KEY])
      ? history.state[STATE_KEY] : -1;
    if (index >= 0) currentIndex = index;
    writeStore();
    if (event.persisted) cancelPending();
  });

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target && event.target.closest
      ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    const url = targetOf(anchor);
    if (!eligibleInternalLink(anchor, url)) return;

    event.preventDefault();
    const key = routeKey(url);
    if (pendingTap && pendingTap.key === key &&
        Date.now() - pendingTap.at <= DOUBLE_TAP_MS) {
      cancelPending();
      refreshDestination(url);
      return;
    }

    // A different tap first commits the earlier single tap, then starts its own.
    const earlier = cancelPending();
    if (earlier) singleTap(earlier.url);

    const tap = { key, url, at: Date.now(), timer: 0 };
    tap.timer = setTimeout(() => {
      if (pendingTap !== tap) return;
      pendingTap = null;
      singleTap(tap.url);
    }, DOUBLE_TAP_MS);
    pendingTap = tap;
  }, true);

  // Prevent the browser's native double-click zoom from swallowing the gesture.
  document.addEventListener('dblclick', event => {
    const anchor = event.target && event.target.closest
      ? event.target.closest('a[href]') : null;
    if (anchor && eligibleInternalLink(anchor, targetOf(anchor))) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
})();


document.addEventListener('DOMContentLoaded', async () => {
  // Apply the JOINT purple-and-white floating mobile navigation skin.
  // Existing destinations and page functionality remain unchanged.
  const bottomNavIcons = {
    'index.html': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5M9.5 21v-7h5v7"/></svg>',
    'meetings.html': '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M7.5 3v4M16.5 3v4M3.5 10h17M8 14h2m4 0h2M8 17h2"/></svg>',
    'classes.html': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.3 5.7L20 11l-5.7 2.3L12 19l-2.3-5.7L4 11l5.7-2.3L12 3Z"/><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></svg>',
    'friends.html': '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-2a6.5 6.5 0 0 1 13 0v2M16 5a3.5 3.5 0 0 1 0 6.8M18 14a5 5 0 0 1 3.5 4.8V20"/></svg>',
    'chat.html': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-4.1A8.5 8.5 0 1 1 20.5 11.5Z"/></svg>',
    'settings.html': '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m19.4 13.5 1.1 1.8-2 3.4-2.1-.2-1.4 1.3-.3 2H9.3l-.3-2-1.8-1-2 .5-2-3.4 1.2-1.8-.1-2-1.1-1.8 2-3.4 2.1.2 1.4-1.3.3-2h5.4l.3 2 1.8 1 2-.5 2 3.4-1.2 1.8.1 2Z"/></svg>'
  };
  const bottomNavLabels = {
    'index.html': 'Home', 'meetings.html': 'Meetings',
    'classes.html': 'Novus', 'friends.html': 'Friends',
    'chat.html': 'Chat', 'settings.html': 'Account'
  };
  document.querySelectorAll('.bottom-nav').forEach((bar) => {
    Object.keys(bottomNavLabels).forEach((href) => {
      let link = Array.from(bar.querySelectorAll('a')).find((item) =>
        (item.getAttribute('href') || '').split(/[?#]/)[0].split('/').pop() === href
      );
      if (!link) { link = document.createElement('a'); link.href = href; bar.appendChild(link); }
      link.innerHTML = '<span class="joint-bottom-icon">' + bottomNavIcons[href] +
        '</span><span class="joint-bottom-label">' + bottomNavLabels[href] + '</span>';
      link.setAttribute('aria-label', bottomNavLabels[href]);
      link.classList.remove('active');
      link.removeAttribute('aria-current');
    });
    const currentPage = window.location.pathname.split('/').pop() || 'index.html';
    bar.querySelectorAll('a').forEach((link) => {
      const target = (link.getAttribute('href') || '').split(/[?#]/)[0].split('/').pop();
      if (target === currentPage || (currentPage === 'my-learning.html' && target === 'classes.html')) {
        link.classList.add('active'); link.setAttribute('aria-current','page');
      }
    });
  });
  const jointBottomNavStyle = document.createElement('style');
  jointBottomNavStyle.id = 'joint-purple-bottom-nav-style';
  jointBottomNavStyle.textContent = `
    @media(max-width:760px){
      .bottom-nav{box-sizing:border-box;position:fixed;z-index:100;left:3%;right:3%;bottom:calc(8px + env(safe-area-inset-bottom));width:94%;display:flex;align-items:stretch;justify-content:space-between;gap:1px;padding:5px 5px;background:#fbf7ff;border:2px solid #d9b8ff;border-radius:30px;box-shadow:0 0 0 3px #8c2bdf30,0 8px 26px #32104f45}
      .bottom-nav a{box-sizing:border-box;flex:1 1 0;min-width:0;min-height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:4px 1px;border:1px solid transparent;border-radius:18px;background:transparent;color:#35164f;text-decoration:none;font-size:clamp(8px,2.35vw,10px);font-weight:750;line-height:1;white-space:nowrap;letter-spacing:-.25px}
      .bottom-nav a .joint-bottom-icon{display:flex;align-items:center;justify-content:center;width:24px;height:24px;color:currentColor}
      .bottom-nav a .joint-bottom-icon svg{display:block;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      .bottom-nav a .joint-bottom-label{display:block}
      .bottom-nav a.active{color:#fff;background:linear-gradient(145deg,#a22cff,#6d0bc5);border-color:#c38aff;box-shadow:0 3px 12px #7420c94d, inset 0 0 0 1px #ffffff30}
      .bottom-nav a:active{transform:scale(.96)}
      body{padding-bottom:82px}
    }
  `;
  document.head.appendChild(jointBottomNavStyle);
  // Standardize the account navigation on every authenticated page.
  // Keep page-specific links in the markup for compatibility, but ensure these
  // four account destinations always exist in the same order.
  const accountNavItems = [
    ['my-learning.html', 'My novus'],
    ['profile.html', 'Profile'],
    ['settings.html', 'Settings'],
    ['notifications.html', 'Notifications']
  ];
  document.querySelectorAll('a[href$="classes.html"]:not(.bottom-nav a)').forEach((link) => {
    if (link.closest('.bottom-nav')) {
      let glyph = link.querySelector('span');
      if (!glyph) { glyph = document.createElement('span'); link.prepend(glyph); }
      glyph.textContent = '✧';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.style.opacity = '.72';
      glyph.style.fontSize = '1.15em';
      const label = Array.from(link.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
      if (label) label.textContent = 'Novus'; else link.append('Novus');
    } else {
      link.textContent = 'Novus';
    }
  });
  document.querySelectorAll('a[href$="my-learning.html"]').forEach((link) => { link.textContent = 'My novus'; });
  document.querySelectorAll('.main-nav').forEach((nav) => {
    accountNavItems.forEach(([href, label]) => {
      let link = Array.from(nav.querySelectorAll('a')).find((item) =>
        (item.getAttribute('href') || '').split(/[?#]/)[0].split('/').pop() === href
      );
      if (!link) {
        link = document.createElement('a');
        link.href = href;
        link.textContent = label;
        nav.appendChild(link);
      }
      link.textContent = label;
      link.style.removeProperty('display');
      const currentPage = window.location.pathname.split('/').pop() || 'index.html';
      if (currentPage === href) {
        link.classList.add('active');
        link.setAttribute('aria-current', 'page');
      } else {
        link.classList.remove('active');
        link.removeAttribute('aria-current');
      }
    });
    // Put the four account links first and consistently ordered.
    accountNavItems.forEach(([href]) => {
      const link = Array.from(nav.querySelectorAll('a')).find((item) =>
        (item.getAttribute('href') || '').split(/[?#]/)[0].split('/').pop() === href
      );
      if (link) nav.appendChild(link);
    });
  });

  // Keep bottom navigation intact; simplify only the top navigation across app pages.
  const topNavStyle = document.createElement('style');
  topNavStyle.textContent = '.main-nav a:not([href$="my-learning.html"]):not([href$="profile.html"]):not([href$="notifications.html"]):not([href$="settings.html"]) { display:none !important; } .main-nav { gap:8px; overflow-x:auto; scrollbar-width:thin; } .main-nav a[href$="my-learning.html"], .main-nav a[href$="profile.html"], .main-nav a[href$="notifications.html"], .main-nav a[href$="settings.html"] { display:inline-flex !important; white-space:nowrap; flex:0 0 auto; }';
  document.head.appendChild(topNavStyle);

  // Require a valid JOINT Supabase session before opening app pages.
  // This is a navigation guard, not a replacement for database RLS policies.
  async function loadJointSupabase() {
    if (window.jointSupabaseConnection) return window.jointSupabaseConnection;

    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './supabase.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load JOINT authentication.'));
      document.head.appendChild(script);
    });

    if (!window.jointSupabaseConnection) {
      throw new Error('JOINT Supabase client did not initialize.');
    }
    return window.jointSupabaseConnection;
  }

  let authClient;
  try {
    authClient = await loadJointSupabase();
    const { data, error } = await authClient.auth.getSession();
    if (error) throw error;

    if (!data.session) {
      const next = window.location.pathname.split('/').pop() +
        window.location.search + window.location.hash;
      window.location.replace('auth.html?next=' + encodeURIComponent(next || 'index.html'));
      return;
    }

    // Warm common JOINT page shells on this device after sign-in. This keeps
    // navigation responsive without changing existing page-specific behaviour.
    if (window.JOINTOffline && typeof window.JOINTOffline.prefetchPages === 'function') {
      const warmPages = () => window.JOINTOffline.prefetchPages().catch(() => {});
      if ('requestIdleCallback' in window) requestIdleCallback(warmPages, { timeout: 2500 });
      else setTimeout(warmPages, 700);
    }
  } catch (error) {
    console.error('JOINT session check failed:', error);
    document.body.innerHTML = '<main style="max-width:560px;margin:12vh auto;padding:24px;font:16px/1.6 Arial,sans-serif"><h1>JOINT could not verify your sign-in</h1><p>Check your internet connection and reload this page. If the problem continues, return to the sign-in page.</p><p><a href="auth.html">Go to JOINT sign in</a></p></main>';
    return;
  }

  // JOINT Live: add a prominent entry point beside the account avatar on every authenticated page.
  document.querySelectorAll('.top-actions').forEach((actions) => {
    if (!actions.querySelector('.joint-live-launch')) {
      const liveLink = document.createElement('a');
      liveLink.className = 'joint-live-launch';
      liveLink.href = 'live.html';
      liveLink.setAttribute('aria-label', 'Open JOINT Live');
      liveLink.title = 'JOINT Live';
      liveLink.innerHTML = '<span class="joint-live-launch-dot" aria-hidden="true"></span><span class="joint-live-launch-label">LIVE</span>';
      actions.insertBefore(liveLink, actions.querySelector('.avatar') || actions.firstChild);
    }
  });
  if (!document.getElementById('joint-live-launch-styles')) {
    const liveStyle = document.createElement('style');
    liveStyle.id = 'joint-live-launch-styles';
    liveStyle.textContent = `
      .top-actions{display:flex;align-items:center;gap:12px}
      .joint-live-launch{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;padding:0 12px;border-radius:999px;text-decoration:none!important;color:#fff!important;background:linear-gradient(135deg,#c91532,#f04452);box-shadow:0 3px 11px rgba(211,24,55,.25),inset 0 1px 0 #ffffff55;border:1px solid rgba(255,255,255,.75);font-weight:900;letter-spacing:.45px;transition:transform .18s ease,box-shadow .18s ease;white-space:nowrap}
      .joint-live-launch:hover{transform:translateY(-1px);box-shadow:0 5px 15px rgba(211,24,55,.32)}
      .joint-live-launch:focus-visible{outline:3px solid #ff9ba8;outline-offset:3px}
      .joint-live-launch-dot{display:inline-block;width:8px;height:8px;flex:0 0 8px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.2);animation:joint-live-pulse 1.5s ease-in-out infinite}
      .joint-live-launch-label{font-size:12px;line-height:1}
      @keyframes joint-live-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(.78)}}
      @media(max-width:520px){.top-actions{gap:7px}.joint-live-launch{min-height:33px;padding:0 9px;gap:6px}.joint-live-launch-dot{width:7px;height:7px;flex-basis:7px}.joint-live-launch-label{font-size:11px}}
    `;
    document.head.appendChild(liveStyle);
  }

  // Make the account avatar a link and hydrate it from the signed-in user's Supabase profile.
  document.querySelectorAll('.top-actions .avatar, .joint-settings-avatar').forEach((avatar) => {
    let profileLink = avatar;
    if (avatar.tagName.toLowerCase() !== 'a') {
      profileLink = document.createElement('a');
      profileLink.className = avatar.className;
      profileLink.innerHTML = avatar.innerHTML;
      for (const attr of avatar.attributes) {
        if (attr.name !== 'class') profileLink.setAttribute(attr.name, attr.value);
      }
      avatar.replaceWith(profileLink);
    }
    profileLink.href = 'profile.html';
    profileLink.title = 'Open your profile';
    profileLink.setAttribute('aria-label', 'Open your profile');
    profileLink.style.cursor = 'pointer';

    try {
      const saved = JSON.parse(localStorage.getItem('joint_profile_demo_v2') || '{}');
      const name = String(saved.name || '').trim();
      if (name) {
        const initials = name.split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase();
        if (initials) profileLink.textContent = initials;
      }
      if (saved.avatar) {
        profileLink.style.backgroundImage = 'url("' + String(saved.avatar).replace(/"/g, '') + '")';
        profileLink.style.backgroundSize = 'cover';
        profileLink.style.backgroundPosition = 'center';
        profileLink.style.color = 'transparent';
      }
    } catch (_) {
      // Keep the default avatar if browser storage is unavailable.
    }
  });

  // Prefer the authenticated profile stored in Supabase over the local cache.
  try {
    const { data: userResult, error: userError } = await authClient.auth.getUser();
    if (userError) throw userError;
    const user = userResult.user;
    if (user) {
      const { data: profile, error: profileError } = await authClient
        .from('joint_profiles')
        .select('display_name, avatar_url')
        .eq('id', user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (profile) {
        const name = String(profile.display_name || '').trim();
        const initials = name.split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase();
        document.querySelectorAll('.top-actions .avatar, .joint-settings-avatar').forEach((avatar) => {
          if (initials && !profile.avatar_url) avatar.textContent = initials;
          if (profile.avatar_url) {
            avatar.style.backgroundImage = 'url("' + String(profile.avatar_url).replace(/"/g, '') + '")';
            avatar.style.backgroundSize = 'cover';
            avatar.style.backgroundPosition = 'center';
            avatar.style.color = 'transparent';
          }
          if (name) avatar.title = name + ' — Open your profile';
        });
      }
    }
  } catch (error) {
    // The cached initials remain available if profile lookup is unavailable.
    console.warn('JOINT header profile could not be loaded:', error);
  }

  // Add a visible sign-out control to the existing app header.
  const topActions = document.querySelector('.joint-settings-account-card') || document.querySelector('.top-actions');
  if (topActions && !document.getElementById('joint-signout-button')) {
    const signout = document.createElement('button');
    signout.id = 'joint-signout-button';
    signout.type = 'button';
    signout.textContent = 'Sign out';
    signout.style.cssText = 'margin-left:10px;border:1px solid #d8d2e5;border-radius:10px;padding:9px 12px;background:#fff;color:#40345a;font:600 14px Arial,sans-serif;cursor:pointer';
    signout.addEventListener('click', async () => {
      signout.disabled = true;
      signout.textContent = 'Signing out…';
      try {
        const { error } = await authClient.auth.signOut();
        if (error) throw error;
        window.location.replace('auth.html');
      } catch (error) {
        console.error('JOINT sign-out failed:', error);
        signout.disabled = false;
        signout.textContent = 'Sign out';
        window.jointAlert('Could not sign out. Please try again.');
      }
    });
    const existingSettingsSignout = document.getElementById('joint-settings-signout');
    if (existingSettingsSignout && existingSettingsSignout !== signout) {
      existingSettingsSignout.addEventListener('click', () => signout.click());
      signout.id = 'joint-signout-handler';
      signout.hidden = true;
      topActions.appendChild(signout);
    } else topActions.appendChild(signout);
  }


});


/* Load the unread-message badge globally without changing existing navigation behavior. */
(function(){
  if (document.querySelector('script[data-joint-message-notifications]')) return;
  const s = document.createElement('script');
  s.src = './message-notifications.js';
  s.defer = true;
  s.dataset.jointMessageNotifications = 'true';
  document.head.appendChild(s);
})();


/* Show the count of active public meetings on Meetings navigation links. */
(function(){
  const s=document.createElement('script');
  s.src='./meeting-notifications.js';
  s.defer=true;
  document.head.appendChild(s);
})();

/* Load the JOINT inbox badge and notification center on all authenticated pages. */
(function(){
  if (document.querySelector('script[data-joint-notifications-center]')) return;
  const s = document.createElement('script');
  s.src = './notifications-center.js'; s.defer = true; s.dataset.jointNotificationsCenter = 'true';
  document.head.appendChild(s);
})();
