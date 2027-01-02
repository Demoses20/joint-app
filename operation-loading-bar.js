/* JOINT: button-scoped, text-free operation progress indicator. */
(function () {
  'use strict';
  if (window.__jointOperationBarInstalled) return;
  window.__jointOperationBarInstalled = true;
  var active = null, requestCount = 0, startTimer = 0, finishTimer = 0, stallTimer = 0;
  var actionPattern = /save|publish|upload|send|post|submit|create|update|record|share|reply|message|finish|complete|unpublish/i;

  function isAction(el) {
    if (!el || !el.matches) return false;
    // Category switching is instant local filtering, not a network operation; keep the icon row free of progress strips.
    if (el.closest('.novus-icon-controls .novus-categories, .novus-categories')) return false;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    if (el.matches('input[type="file"]')) return false;
    // School / institute / course cards use a stable compact layout: never
    // insert the animated progress strip beside their buttons or comment-sheet controls.
    var learningSurface = el.closest('.joint-learning-feed-card, .joint-learning-comment-sheet, .course-card');
    if (learningSurface && /^(school|institute|course)$/i.test(learningSurface.getAttribute('data-engagement-type') || '')) return false;
    if (el.closest('.joint-learning-feed-card[data-engagement-type="school"], .joint-learning-feed-card[data-engagement-type="institute"], .joint-learning-feed-card[data-engagement-type="course"]')) return false;
    if (!el.matches('button, input[type="submit"], input[type="button"], [role="button"]')) return false;

    // Reaction controls update counts in place. Never insert a progress element
    // beside them: doing so creates a new grid/flex item and expands the post card.
    if (el.classList.contains('action') || el.classList.contains('joint-profile-action')) return false;
    if (el.closest('.joint-learning-engagement, .joint-learning-comment-sheet, .mp-post-actions, .joint-profile-action, .post-actions, .reaction-row, [data-reaction], [data-action]')) return false;

    var text = ((el.innerText || el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.value || '')).replace(/\s+/g, ' ').trim();
    if (/^(like|unlike|save|unsave|remove saved|share|follow|unfollow|react|show comments|comments|unique views|views|bookmark)(?:\b|\s)/i.test(text)) return false;
    if (!actionPattern.test(text)) return false;
    if (/cancel|clear|preview|download|sign\s*out|log\s*out|search|filter|open|edit\s+this/i.test(text)) return false;
    return true;
  }
  function clearTimers() { clearTimeout(startTimer); clearTimeout(finishTimer); clearTimeout(stallTimer); }
  function removeBar() {
    clearTimers();
    if (active && active.bar && active.bar.parentNode) active.bar.parentNode.removeChild(active.bar);
    if (active && active.button) active.button.removeAttribute('data-joint-operation-active');
    active = null; requestCount = 0;
  }
  function markActivity() {
    if (!active) return;
    active.bar.classList.remove('joint-operation-stalled');
    clearTimeout(stallTimer);
    stallTimer = setTimeout(function () { if (active) active.bar.classList.add('joint-operation-stalled'); }, 15000);
  }
  function begin(button) {
    if (active) removeBar();
    var bar = document.createElement('div');
    bar.className = 'joint-operation-progress';
    bar.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 3; i++) {
      var ball = document.createElement('span');
      ball.className = 'joint-operation-progress-ball';
      ball.style.animationDelay = (i * 0.14) + 's';
      bar.appendChild(ball);
    }
    button.insertAdjacentElement('afterend', bar);
    active = { button: button, bar: bar, requestsStarted: false };
    button.setAttribute('data-joint-operation-active', 'true');
    requestCount = 0;
    startTimer = setTimeout(function () { if (active && !active.requestsStarted) removeBar(); }, 2500);
    markActivity();
  }
  function requestStart() {
    if (!active) return;
    clearTimeout(startTimer); clearTimeout(finishTimer);
    active.requestsStarted = true; requestCount++; markActivity();
  }
  function requestEnd() {
    if (!active || !active.requestsStarted) return;
    requestCount = Math.max(0, requestCount - 1); markActivity();
    if (requestCount === 0) finishTimer = setTimeout(removeBar, 350);
  }
  document.addEventListener('click', function (event) {
    var button = event.target && event.target.closest ? event.target.closest('button, input[type="submit"], input[type="button"], [role="button"]') : null;
    if (!isAction(button)) return;
    begin(button);
  }, true);
  document.addEventListener('submit', function (event) {
    var submitter = event.submitter;
    if (!isAction(submitter)) {
      submitter = event.target.querySelector('button[type="submit"], input[type="submit"]');
    }
    if (isAction(submitter)) begin(submitter);
  }, true);

  if (window.fetch) {
    var originalFetch = window.fetch;
    window.fetch = function () {
      var tracked = !!active; if (tracked) requestStart();
      var result;
      try { result = originalFetch.apply(this, arguments); }
      catch (err) { if (tracked) requestEnd(); throw err; }
      return Promise.resolve(result).then(function (response) { if (tracked) requestEnd(); return response; }, function (err) { if (tracked) requestEnd(); throw err; });
    };
  }
  if (window.XMLHttpRequest) {
    var OriginalXHR = window.XMLHttpRequest;
    window.XMLHttpRequest = function () {
      var xhr = new OriginalXHR(), tracked = false;
      var originalSend = xhr.send;
      xhr.send = function () { tracked = !!active; if (tracked) requestStart(); return originalSend.apply(xhr, arguments); };
      xhr.addEventListener('loadend', function () { if (tracked) { tracked = false; requestEnd(); } });
      return xhr;
    };
    window.XMLHttpRequest.prototype = OriginalXHR.prototype;
    Object.keys(OriginalXHR).forEach(function (key) { try { window.XMLHttpRequest[key] = OriginalXHR[key]; } catch (_) {} });
  }
  var style = document.createElement('style');
  style.textContent = '.joint-operation-progress{display:inline-flex;position:relative;align-items:center;justify-content:center;gap:4px;width:30px;height:14px;margin:5px 7px 8px;vertical-align:middle;z-index:1;flex:0 0 30px}.joint-operation-progress-ball{display:block;width:6px;height:6px;flex:0 0 6px;border-radius:50%;background:#6938d1;animation:joint-operation-progress-bounce .75s ease-in-out infinite alternate}.joint-operation-progress.joint-operation-stalled .joint-operation-progress-ball{animation-play-state:paused;opacity:.75}@keyframes joint-operation-progress-bounce{from{transform:translateY(2px);opacity:.55}to{transform:translateY(-3px);opacity:1}}@media(prefers-reduced-motion:reduce){.joint-operation-progress-ball{animation-duration:1.5s}}';
  (document.head || document.documentElement).appendChild(style);
})();
