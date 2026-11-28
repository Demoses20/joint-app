/* JOINT comment media viewer + native scroll chaining.
   Intentionally delegated so dynamically loaded comments/replies are covered. */
(function () {
  'use strict';
  if (window.__jointCommentMediaViewerInstalled) return;
  window.__jointCommentMediaViewerInstalled = true;

  var style = document.createElement('style');
  style.id = 'joint-comment-scroll-chain-fix';
  style.textContent = [
    '.joint-own-comment-list,.comments,.comment-replies,.mp-comment-list,',
    '.mp-comment-replies,.reply-list,.jconv-messages,.room-chat-messages,',
    '[class*="comment-list"],[class*="reply-list"],[class*="comment-replies"]',
    '{overscroll-behavior-y:auto!important;-webkit-overflow-scrolling:touch;touch-action:pan-y}'
  ].join('');
  document.head.appendChild(style);

  var overlay, stage, closeButton, activeVideo = null, previousOverflow = '';
  function ensureViewer() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'joint-comment-media-viewer';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Comment media viewer');
    closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'joint-comment-media-close';
    closeButton.textContent = '×';
    closeButton.setAttribute('aria-label', 'Close full-screen media');
    stage = document.createElement('div');
    stage.className = 'joint-comment-media-stage';
    overlay.append(closeButton, stage);
    document.body.appendChild(overlay);
    closeButton.addEventListener('click', closeViewer);
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) closeViewer();
    });
  }
  function closeViewer() {
    if (!overlay || overlay.hidden) return;
    if (activeVideo) {
      try { activeVideo.pause(); activeVideo.removeAttribute('src'); activeVideo.load(); } catch (_) {}
      activeVideo = null;
    }
    stage.replaceChildren();
    overlay.hidden = true;
    document.body.style.overflow = previousOverflow;
  }
  function openViewer(source) {
    ensureViewer();
    var url = source.currentSrc || source.src || source.getAttribute('src');
    if (!url) return;
    stage.replaceChildren();
    if (source.tagName.toLowerCase() === 'video' ||
        /\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(url)) {
      var video = document.createElement('video');
      video.src = url;
      video.autoplay = true;
      video.loop = true;
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.controls = true;
      video.preload = 'auto';
      video.setAttribute('aria-label', 'Animated comment sticker video');
      stage.appendChild(video);
      activeVideo = video;
      var play = video.play();
      if (play && typeof play.catch === 'function') play.catch(function () {});
    } else {
      var image = document.createElement('img');
      image.src = url;
      image.alt = source.alt || 'Comment sticker';
      image.draggable = false;
      stage.appendChild(image);
    }
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    overlay.hidden = false;
    closeButton.focus();
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var media = target.closest(
      'img.joint-comment-sticker-media,video.joint-comment-sticker-media,' +
      'img.comment-sticker,video.comment-sticker,' +
      'img.jconv-sticker-message,video.jconv-sticker-message,' +
      'img.room-sticker-message,video.room-sticker-message,' +
      'img[data-joint-comment-sticker],video[data-joint-comment-sticker]'
    );
    if (!media) return;
    if (target.closest('a') && target.closest('a').getAttribute('href')) {
      event.preventDefault();
    }
    event.preventDefault();
    event.stopPropagation();
    openViewer(media);
  }, true);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && overlay && !overlay.hidden) closeViewer();
  });
  window.addEventListener('pagehide', closeViewer);
})();
