/* JOINT chat video presentation: one compact transparent play control, audible playback, and a user mute toggle. */
(() => {
  'use strict';
  const selector = 'video.joint-video-preview';
  if (window.__jointChatVideoControlsV2) return;
  window.__jointChatVideoControlsV2 = true;

  const style = document.createElement('style');
  style.textContent = `
    .joint-video-frame{position:relative;display:block;width:100%;max-width:100%;overflow:hidden;border-radius:12px;background:#100d16;isolation:isolate}
    .joint-video-frame>video{display:block;width:100%;height:auto;max-width:100%;max-height:420px;object-fit:contain;object-position:center;background:#100d16;border-radius:12px;cursor:pointer}
    .joint-video-frame .joint-video-play-overlay{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;place-items:center;width:38px;height:38px;padding:0;border:1px solid rgba(255,255,255,.72);border-radius:50%;background:transparent!important;color:#fff;font:700 18px/1 system-ui,sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.85);box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;cursor:pointer;z-index:3;opacity:1;transition:opacity .15s ease; -webkit-tap-highlight-color:transparent}
    .joint-video-frame.is-playing .joint-video-play-overlay{opacity:0;pointer-events:none}
    .joint-video-frame .joint-video-chat-controls{position:absolute;left:8px;right:8px;bottom:8px;z-index:4;display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:10px;background:rgba(0,0,0,.42);color:#fff;opacity:0;pointer-events:none;transition:opacity .15s ease}
    .joint-video-frame.controls-visible .joint-video-chat-controls,.joint-video-frame:focus-within .joint-video-chat-controls{opacity:1;pointer-events:auto}
    .joint-video-frame .joint-video-chat-controls button{flex:0 0 auto;min-width:30px;height:28px;padding:0 5px;border:0;border-radius:7px;background:transparent;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer}
    .joint-video-frame .joint-video-chat-controls input[type=range]{flex:1;min-width:20px;width:100%;height:18px;margin:0;accent-color:#fff}
    .joint-video-frame .joint-video-chat-time{white-space:nowrap;font:11px/1.2 system-ui,sans-serif;font-variant-numeric:tabular-nums}
    .joint-video-frame button:focus-visible,.joint-video-frame input:focus-visible{outline:2px solid #fff;outline-offset:2px}
    @media(hover:hover){.joint-video-frame:hover .joint-video-chat-controls{opacity:1;pointer-events:auto}}
    @media(max-width:600px){.joint-video-frame>video{max-height:340px}.joint-video-frame .joint-video-play-overlay{width:36px;height:36px;font-size:17px}}
  `;
  document.head.appendChild(style);

  const formatTime = value => {
    const seconds = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  };

  function enhance(video) {
    if (!(video instanceof HTMLVideoElement) || video.dataset.jointChatVideoReady === '1') return;
    video.dataset.jointChatVideoReady = '1';
    // Native controls draw a second, oversized centre play button on mobile browsers.
    // Use the single custom button below instead, while retaining a seek and mute control.
    video.controls = false;
    video.removeAttribute('controls');
    video.muted = false;
    video.defaultMuted = false;
    video.volume = 1;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', 'true');
    video.preload = video.preload || 'metadata';

    // Capture the decoded first frame as a lightweight poster so Android WebView
    // can show the actual uploaded video preview before the user presses Play.
    // If cross-origin canvas access is denied, keep the browser's native preview.
    const captureFirstFrame = () => {
      if (video.dataset.jointPosterCaptured === '1' || video.videoWidth < 1 || video.videoHeight < 1) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(video.videoWidth, 640);
        canvas.height = Math.max(1, Math.round(canvas.width * video.videoHeight / video.videoWidth));
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) return;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const poster = canvas.toDataURL('image/jpeg', 0.72);
        if (poster && poster !== 'data:,') {
          video.poster = poster;
          video.dataset.jointPosterCaptured = '1';
        }
      } catch (error) {
        // Cross-origin media may not permit canvas extraction; playback still works.
        video.dataset.jointPosterCaptureSkipped = '1';
      }
    };
    video.addEventListener('loadeddata', captureFirstFrame, { once: true });
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) captureFirstFrame();

    let frame = video.closest('.joint-video-frame');
    if (!frame) {
      frame = document.createElement('div');
      frame.className = 'joint-video-frame';
      video.parentNode?.insertBefore(frame, video);
      frame.appendChild(video);
    }

    let playButton = frame.querySelector('.joint-video-play-overlay');
    if (!playButton) {
      playButton = document.createElement('button');
      playButton.type = 'button';
      playButton.className = 'joint-video-play-overlay';
      playButton.textContent = '▶';
      playButton.setAttribute('aria-label', 'Play video with sound');
      frame.appendChild(playButton);
    }

    let controls = frame.querySelector('.joint-video-chat-controls');
    if (!controls) {
      controls = document.createElement('div');
      controls.className = 'joint-video-chat-controls';
      controls.innerHTML = '<button type="button" class="joint-video-chat-mute" aria-label="Mute video">🔊</button><input type="range" min="0" max="1000" value="0" step="1" aria-label="Video position"><span class="joint-video-chat-time">0:00 / 0:00</span>';
      frame.appendChild(controls);
    }

    const muteButton = controls.querySelector('.joint-video-chat-mute');
    const seek = controls.querySelector('input[type="range"]');
    const time = controls.querySelector('.joint-video-chat-time');
    const syncState = () => {
      frame.classList.toggle('is-playing', !video.paused && !video.ended);
      playButton.setAttribute('aria-label', video.paused ? 'Play video with sound' : 'Video playing');
      muteButton.textContent = video.muted || video.volume === 0 ? '🔇' : '🔊';
      muteButton.setAttribute('aria-label', video.muted || video.volume === 0 ? 'Unmute video' : 'Mute video');
      if (Number.isFinite(video.duration) && video.duration > 0 && document.activeElement !== seek) {
        seek.value = String(Math.round(video.currentTime / video.duration * 1000));
      }
      time.textContent = formatTime(video.currentTime) + ' / ' + formatTime(video.duration);
    };
    const showControls = () => {
      frame.classList.add('controls-visible');
      clearTimeout(frame._jointControlsTimer);
      frame._jointControlsTimer = setTimeout(() => frame.classList.remove('controls-visible'), 2600);
    };
    const playWithSound = () => {
      // Playback is initiated by a user gesture, so browsers can allow audible playback.
      if (video.dataset.jointUserMuted !== '1') video.muted = false;
      if (video.volume === 0 && video.dataset.jointUserMuted !== '1') video.volume = 1;
      video.play().then(syncState).catch(error => {
        console.warn('JOINT chat video playback was blocked by the browser:', error);
        syncState();
      });
    };

    playButton.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      playWithSound(); showControls();
    });
    video.addEventListener('click', event => {
      event.stopPropagation();
      if (video.paused || video.ended) playWithSound();
      else video.pause();
      showControls();
    });
    muteButton.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      video.muted = !(video.muted || video.volume === 0);
      video.dataset.jointUserMuted = video.muted ? '1' : '0';
      if (!video.muted && video.paused) playWithSound();
      syncState(); showControls();
    });
    seek.addEventListener('input', () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.min(video.duration, Math.max(0, Number(seek.value) / 1000 * video.duration));
      }
      showControls();
    });
    ['play','pause','ended','volumechange','timeupdate','loadedmetadata','durationchange'].forEach(type => video.addEventListener(type, syncState));
    frame.addEventListener('pointerdown', showControls, {passive:true});
    syncState();
  }

  function scan(node) {
    if (node.nodeType !== 1 && node !== document) return;
    if (node.matches?.(selector)) enhance(node);
    node.querySelectorAll?.(selector).forEach(enhance);
  }
  scan(document);
  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(scan)))
    .observe(document.documentElement, { childList: true, subtree: true });
})();
