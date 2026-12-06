/* JOINT shared video controls.
   Keeps the existing preview playback controls and adds one fullscreen icon to
   content videos across JOINT. Existing page-specific buttons are reused. */
(() => {
  'use strict';
  if (window.__jointVideoThumbnailsV3) return;
  window.__jointVideoThumbnailsV3 = true;

  const previewSelector = 'video.joint-video-preview';
  const hostSelector = '.joint-video-player,.joint-video-frame,.room-video-frame,.jconv-video-wrap,.jconv-media-viewer,.joint-notification-media-wrap';
  const existingFullscreenSelector = '.room-video-fullscreen,.jconv-video-expand,.joint-video-fullscreen-button,[data-joint-video-fullscreen]';
  const excludedSelector = '[data-joint-video-no-fullscreen],.live-media,.focus-video,#local-tile-video,.joint-comment-media-viewer video,.joint-comment-sticker-media,.comment-sticker,.jconv-sticker-message,.room-sticker-message,[data-jointCommentSticker],.joint-sticker-preview-overlay video';

  const style = document.createElement('style');
  style.id = 'joint-video-thumbnails-v3-style';
  style.textContent = `
    .joint-video-fullscreen-host{position:relative!important;isolation:isolate}
    .joint-video-fullscreen-button{position:absolute!important;right:8px!important;top:8px!important;z-index:30!important;display:grid!important;place-items:center!important;width:40px!important;height:40px!important;min-width:40px!important;min-height:40px!important;padding:0!important;margin:0!important;border:1px solid rgba(255,255,255,.78)!important;border-radius:50%!important;background:rgba(30,22,42,.22)!important;box-shadow:none!important;color:#fff!important;cursor:pointer!important;-webkit-tap-highlight-color:transparent!important}
    .joint-video-fullscreen-button svg{display:block!important;width:25px!important;height:25px!important;overflow:visible!important;pointer-events:none!important}
    .joint-video-fullscreen-button:focus-visible{outline:2px solid #fff!important;outline-offset:2px!important}
    .joint-video-fullscreen-host:fullscreen{width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;max-height:none!important;aspect-ratio:auto!important;margin:0!important;padding:0!important;display:grid!important;place-items:center!important;overflow:hidden!important;border-radius:0!important;background:transparent!important}
    .joint-video-fullscreen-host:fullscreen>video{display:block!important;width:auto!important;height:auto!important;max-width:100vw!important;max-height:100vh!important;max-height:100dvh!important;aspect-ratio:auto!important;object-fit:contain!important;object-position:center!important;background:transparent!important;border-radius:0!important}
    .joint-video-fullscreen-host:fullscreen .joint-video-fullscreen-button{top:max(12px,env(safe-area-inset-top))!important;right:max(12px,env(safe-area-inset-right))!important}
    .joint-video-fullscreen-host:-webkit-full-screen{width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;aspect-ratio:auto!important;margin:0!important;padding:0!important;display:grid!important;place-items:center!important;overflow:hidden!important;border-radius:0!important;background:transparent!important}
    .joint-video-fullscreen-host:-webkit-full-screen>video{display:block!important;width:auto!important;height:auto!important;max-width:100vw!important;max-height:100vh!important;aspect-ratio:auto!important;object-fit:contain!important;object-position:center!important;background:transparent!important;border-radius:0!important}
    .joint-video-frame{position:relative;display:block;width:100%;max-width:100%;overflow:hidden;border-radius:12px;background:#100d16;isolation:isolate}
    .joint-video-frame>video{display:block;width:100%;height:auto;max-width:100%;max-height:420px;object-fit:contain;object-position:center;background:transparent;border-radius:12px;cursor:pointer}
    .joint-video-frame .joint-video-play-overlay{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;place-items:center;width:38px;height:38px;padding:0;border:1px solid rgba(255,255,255,.72);border-radius:50%;background:transparent!important;color:#fff;font:700 18px/1 system-ui,sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.85);box-shadow:none;cursor:pointer;z-index:3;opacity:1;transition:opacity .15s ease;-webkit-tap-highlight-color:transparent}
    .joint-video-frame.is-playing .joint-video-play-overlay{opacity:0;pointer-events:none}
    .joint-video-frame .joint-video-chat-controls{position:absolute;left:8px;right:8px;bottom:8px;z-index:4;display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:10px;background:rgba(0,0,0,.42);color:#fff;opacity:0;pointer-events:none;transition:opacity .15s ease}
    .joint-video-frame.controls-visible .joint-video-chat-controls,.joint-video-frame:focus-within .joint-video-chat-controls{opacity:1;pointer-events:auto}
    .joint-video-frame .joint-video-chat-controls button{flex:0 0 auto;min-width:30px;height:28px;padding:0 5px;border:0;border-radius:7px;background:transparent;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer}
    .joint-video-frame .joint-video-chat-controls input[type=range]{flex:1;min-width:20px;width:100%;height:18px;margin:0;accent-color:#fff}
    .joint-video-frame .joint-video-chat-time{white-space:nowrap;font:11px/1.2 system-ui,sans-serif;font-variant-numeric:tabular-nums}
    .joint-video-frame button:focus-visible,.joint-video-frame input:focus-visible{outline:2px solid #fff;outline-offset:2px}
    @media(hover:hover){.joint-video-frame:hover .joint-video-chat-controls{opacity:1;pointer-events:auto}}
    @media(max-width:600px){.joint-video-frame>video{max-height:340px}.joint-video-frame .joint-video-play-overlay{width:36px;height:36px;font-size:17px}}
    @media(prefers-reduced-motion:reduce){.joint-video-fullscreen-button,.joint-video-chat-controls,.joint-video-play-overlay{transition:none!important}}
  `;
  document.head.appendChild(style);

  const formatTime = value => {
    const seconds = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  };

  function hasSource(video) {
    return !!(video.currentSrc || video.getAttribute('src') || video.querySelector('source[src]'));
  }

  function getHost(video, createForPreview = false) {
    let host = video.closest(hostSelector);
    if (!host && createForPreview) {
      host = document.createElement('div');
      host.className = 'joint-video-frame';
      video.parentNode?.insertBefore(host, video);
      host.appendChild(video);
    } else if (!host && video.parentNode) {
      host = document.createElement('div');
      host.className = 'joint-video-fullscreen-host';
      video.parentNode.insertBefore(host, video);
      host.appendChild(video);
    }
    if (host) host.classList.add('joint-video-fullscreen-host');
    return host;
  }

  function fallbackFullscreen(source) {
    document.querySelector('.joint-video-fullscreen-fallback')?.remove();
    const overlay = document.createElement('div');
    overlay.className = 'joint-video-fullscreen-fallback';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:#100d16;padding:0;';
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '×';
    close.setAttribute('aria-label', 'Close fullscreen video');
    close.style.cssText = 'position:absolute;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));z-index:2;width:46px;height:46px;border:1px solid rgba(255,255,255,.8);border-radius:50%;background:#5424b5;color:#fff;font:700 30px/1 system-ui;';
    const player = document.createElement('video');
    player.src = source.currentSrc || source.src;
    if (source.poster) player.poster = source.poster;
    player.controls = false; player.autoplay = true; player.playsInline = true;
    player.muted = source.muted; player.volume = source.volume;
    player.style.cssText = 'display:block;width:100vw;height:100vh;height:100dvh;max-width:100vw;max-height:100vh;max-height:100dvh;object-fit:contain;object-position:center;background:transparent;';
    const closeOverlay = () => { try { player.pause(); player.removeAttribute('src'); player.load(); } catch (_) {} overlay.remove(); };
    close.addEventListener('click', closeOverlay);
    overlay.addEventListener('click', event => { if (event.target === overlay) closeOverlay(); });
    overlay.append(player, close); document.body.appendChild(overlay);
    player.play().catch(() => {});
    const onKey = event => { if (event.key === 'Escape') { closeOverlay(); document.removeEventListener('keydown', onKey); } };
    document.addEventListener('keydown', onKey);
  }

  function addFullscreenButton(video) {
    if (!(video instanceof HTMLVideoElement) || video.dataset.jointFullscreenReady === '1') return;
    if (video.matches(excludedSelector) || video.closest(excludedSelector) || video.srcObject || !hasSource(video)) return;
    if (video.closest('[hidden],[aria-hidden="true"]')) return;
    const host = getHost(video, video.matches(previewSelector));
    if (!host) return;
    // Do not add a second fullscreen button where a page already owns one.
    if (host.querySelector(existingFullscreenSelector)) { video.dataset.jointFullscreenReady = '1'; return; }
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'joint-video-fullscreen-button';
    button.dataset.jointVideoFullscreen = '1';
    button.setAttribute('aria-label', 'View video fullscreen'); button.title = 'Fullscreen';
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 4.5H4.5V9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    button.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      const request = host.requestFullscreen || host.webkitRequestFullscreen || host.msRequestFullscreen;
      if (request) {
        try { const result = request.call(host, { navigationUI: 'hide' }); if (result?.catch) result.catch(() => fallbackFullscreen(video)); return; }
        catch (_) {}
      }
      if (typeof video.webkitEnterFullscreen === 'function') { try { video.webkitEnterFullscreen(); return; } catch (_) {} }
      fallbackFullscreen(video);
    });
    host.appendChild(button);
    video.dataset.jointFullscreenReady = '1';
  }

  function enhancePreview(video) {
    if (!(video instanceof HTMLVideoElement) || video.dataset.jointChatVideoReady === '1') return;
    video.dataset.jointChatVideoReady = '1';
    video.controls = false; video.removeAttribute('controls');
    video.muted = false; video.defaultMuted = false; video.volume = 1;
    video.playsInline = true; video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', 'true');
    video.preload = video.preload || 'metadata';

    // Reuse the meeting player's existing frame and play button instead of creating a second one.
    const frame = getHost(video, true);
    if (!frame) return;
    if (!frame.classList.contains('room-video-frame') && !frame.classList.contains('joint-video-player')) frame.classList.add('joint-video-frame');
    let playButton = frame.querySelector('.room-video-play,.joint-video-play-overlay,.jconv-video-play,.joint-post-video-play');
    const ownsPlayButton = !playButton;
    if (!playButton) {
      playButton = document.createElement('button');
      playButton.type = 'button'; playButton.className = 'joint-video-play-overlay';
      playButton.textContent = '▶'; playButton.setAttribute('aria-label', 'Play video with sound');
      frame.appendChild(playButton);
    }

    let controls = frame.querySelector('.joint-video-chat-controls');
    if (!controls) {
      controls = document.createElement('div'); controls.className = 'joint-video-chat-controls';
      controls.innerHTML = '<button type="button" class="joint-video-chat-mute" aria-label="Mute video">🔊</button><input type="range" min="0" max="1000" value="0" step="1" aria-label="Video position"><span class="joint-video-chat-time">0:00 / 0:00</span>';
      frame.appendChild(controls);
    }
    const muteButton = controls.querySelector('.joint-video-chat-mute');
    const seek = controls.querySelector('input[type="range"]');
    const time = controls.querySelector('.joint-video-chat-time');
    const syncState = () => {
      frame.classList.toggle('is-playing', !video.paused && !video.ended);
      playButton.setAttribute('aria-label', video.paused ? 'Play video with sound' : 'Video playing');
      if (ownsPlayButton) playButton.textContent = video.paused || video.ended ? '▶' : 'Ⅱ';
      muteButton.textContent = video.muted || video.volume === 0 ? '🔇' : '🔊';
      muteButton.setAttribute('aria-label', video.muted || video.volume === 0 ? 'Unmute video' : 'Mute video');
      if (Number.isFinite(video.duration) && video.duration > 0 && document.activeElement !== seek) seek.value = String(Math.round(video.currentTime / video.duration * 1000));
      time.textContent = formatTime(video.currentTime) + ' / ' + formatTime(video.duration);
    };
    const showControls = () => {
      frame.classList.add('controls-visible'); clearTimeout(frame._jointControlsTimer);
      frame._jointControlsTimer = setTimeout(() => frame.classList.remove('controls-visible'), 2600);
    };
    const playWithSound = () => {
      if (video.dataset.jointUserMuted !== '1') video.muted = false;
      if (video.volume === 0 && video.dataset.jointUserMuted !== '1') video.volume = 1;
      video.play().then(syncState).catch(error => { console.warn('JOINT video playback was blocked by the browser:', error); syncState(); });
    };

    if (ownsPlayButton) playButton.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); playWithSound(); showControls(); });
    // The meeting page already owns its video click handler; don't attach a second toggle.
    if (!frame.classList.contains('room-video-frame')) {
      video.addEventListener('click', event => { event.stopPropagation(); if (video.paused || video.ended) playWithSound(); else video.pause(); showControls(); });
    }
    muteButton.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      video.muted = !(video.muted || video.volume === 0); video.dataset.jointUserMuted = video.muted ? '1' : '0';
      if (!video.muted && video.paused) playWithSound(); syncState(); showControls();
    });
    seek.addEventListener('input', () => {
      if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = Math.min(video.duration, Math.max(0, Number(seek.value) / 1000 * video.duration));
      showControls();
    });
    ['play','pause','ended','volumechange','timeupdate','loadedmetadata','durationchange'].forEach(type => video.addEventListener(type, syncState));
    frame.addEventListener('pointerdown', showControls, { passive: true });
    syncState();
  }

  function scan(root) {
    if (!root) return;
    if (root instanceof HTMLVideoElement) { addFullscreenButton(root); if (root.matches(previewSelector)) enhancePreview(root); return; }
    root.querySelectorAll?.('video').forEach(video => { addFullscreenButton(video); if (video.matches(previewSelector)) enhancePreview(video); });
  }

  function start() {
    scan(document);
    new MutationObserver(records => records.forEach(record => {
      if (record.type === 'childList') record.addedNodes.forEach(node => { if (node.nodeType === 1) scan(node); });
      else if (record.target instanceof HTMLVideoElement) {
        record.target.dataset.jointFullscreenReady = '';
        addFullscreenButton(record.target);
      } else if (record.target instanceof Element) {
        scan(record.target);
      }
    })).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src','class','style','hidden','aria-hidden'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
