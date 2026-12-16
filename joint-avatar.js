/* JOINT universal verified-avatar helper.
   Verification is based only on the live follower count in joint_follows. */
(function (window, document) {
  'use strict';
  if (window.JointAvatar) return;

  const VERIFIED_AT = 100000;
  const countCache = new Map();
  const observed = new WeakSet();
  let clientPromise;

  function getClient() {
    if (!clientPromise) {
      clientPromise = Promise.resolve(window.jointSupabaseConnection)
        .then(client => client || null)
        .catch(() => null);
    }
    return clientPromise;
  }

  async function userIdFor(element) {
    const explicit = element?.dataset?.userId || element?.dataset?.profileId;
    if (explicit) return String(explicit);
    const link = element?.closest?.('a[href]');
    if (!link) return '';
    try {
      const url = new URL(link.getAttribute('href'), window.location.href);
      if (/member-profile\.html$/i.test(url.pathname)) return url.searchParams.get('id') || '';
      if (/profile\.html$/i.test(url.pathname)) {
        const client = await getClient();
        const result = await client?.auth?.getUser?.();
        return result?.data?.user?.id || '';
      }
      return '';
    } catch (_) { return ''; }
  }

  function avatarNode(img) {
    if (!img) return null;
    const known = img.closest('[class*="avatar" i]:not(img),.joint-profile-photo,.jchat-active-person');
    if (known) {
      if (known.matches('.jchat-active-person')) return known.querySelector('.jchat-avatar-wrap') || known.querySelector('.jchat-avatar')?.parentElement || known;
      return known;
    }
    return img.parentElement;
  }

  function setVerified(node, verified) {
    if (!node) return;
    node.querySelectorAll(':scope > .joint-verified-avatar-tick').forEach(tick => tick.remove());
    node.classList.toggle('joint-avatar-verified', !!verified);
    if (!verified) return;
    const tick = document.createElement('span');
    tick.className = 'joint-verified-avatar-tick';
    tick.textContent = '✓';
    tick.title = 'Verified · 100k+ followers';
    tick.setAttribute('role', 'img');
    tick.setAttribute('aria-label', 'Verified account');
    node.appendChild(tick);
  }

  async function followerCount(userId) {
    if (!userId) return null;
    if (countCache.has(userId)) return countCache.get(userId);
    const pending = (async () => {
      const client = await getClient();
      if (!client) return null;
      const result = await client.from('joint_follows')
        .select('follower_id', { count: 'exact', head: true })
        .eq('followed_user_id', userId);
      if (result.error) return null;
      return Number(result.count || 0);
    })();
    countCache.set(userId, pending);
    const count = await pending;
    if (count === null) countCache.delete(userId);
    else countCache.set(userId, count);
    return count;
  }

  async function decorate(node, userId, knownCount) {
    if (!node) return false;
    const id = userId || await userIdFor(node);
    let count = Number.isFinite(Number(knownCount)) && knownCount !== undefined && knownCount !== null
      ? Number(knownCount) : await followerCount(id);
    if (!Number.isFinite(count)) return false;
    setVerified(node, count >= VERIFIED_AT);
    return count >= VERIFIED_AT;
  }

  function scan(root) {
    if (!root || root.nodeType !== 1 && root !== document) return;
    const selector = 'img[alt*="profile picture" i],[class*="avatar" i],.joint-profile-photo,#profile-picture-preview';
    const nodes = [];
    if (root.matches?.(selector)) nodes.push(root);
    if (root.querySelectorAll) nodes.push(...root.querySelectorAll(selector));
    nodes.forEach(candidate => {
      const img = candidate.tagName === 'IMG' ? candidate : candidate.querySelector?.('img');
      const node = avatarNode(img || candidate);
      if (!node || observed.has(node)) return;
      observed.add(node);
      userIdFor(node).then(id => id || userIdFor(candidate)).then(id => {
        if (!id) { observed.delete(node); return; }
        return decorate(node, id);
      }).catch(() => { observed.delete(node); });
    });
  }

  function start() {
    if (!document.getElementById('joint-universal-avatar-style')) {
      const style = document.createElement('style');
      style.id = 'joint-universal-avatar-style';
      style.textContent = '.joint-avatar-verified{position:relative!important;overflow:visible!important}.joint-verified-avatar-tick{position:absolute!important;right:-2px!important;bottom:-2px!important;width:clamp(9px,38%,18px)!important;height:clamp(9px,38%,18px)!important;min-width:8px;min-height:8px;box-sizing:border-box;display:grid!important;place-items:center!important;border:1.5px solid #fff!important;border-radius:50%!important;background:#16a34a!important;color:#fff!important;font-size:clamp(6px,50%,10px)!important;font-weight:900!important;line-height:1!important;box-shadow:0 1px 3px #0004!important;z-index:20!important;pointer-events:none!important}';
      document.head.appendChild(style);
    }
    scan(document);
    const observer = new MutationObserver(records => records.forEach(record => {
      record.addedNodes.forEach(node => { if (node.nodeType === 1) scan(node); });
    }));
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  window.JointAvatar = Object.freeze({
    threshold: VERIFIED_AT,
    decorate,
    refresh(userId) { if (userId) countCache.delete(String(userId)); },
    scan
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})(window, document);
