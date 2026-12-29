(() => {
  'use strict';
  const compactJointCount=value=>{const n=Math.max(0,Number(value)||0);if(n>=1e9)return (n/1e9).toFixed(n>=1e10?0:1).replace(/\.0$/,'')+'b';if(n>=1e6)return (n/1e6).toFixed(n>=1e7?0:1).replace(/\.0$/,'')+'m';if(n>=1e3)return (n/1e3).toFixed(n>=1e4?0:1).replace(/\.0$/,'')+'k';return String(Math.floor(n))};

  const mpLiveBadgeStyle=document.createElement('style');mpLiveBadgeStyle.textContent=`.mp-live-now-badge{display:inline-flex;align-items:center;gap:7px;margin:4px 0 8px;padding:7px 10px;border-radius:999px;text-decoration:none;font-size:.76rem;font-weight:900;letter-spacing:.035em;color:#b42345;background:linear-gradient(120deg,#fff0f3,#ffe1e9);border:1px solid #ffc3d1;box-shadow:0 3px 12px #d92d5520;animation:mpLivePulse 1.8s ease-in-out infinite}.mp-live-dot{width:9px;height:9px;border-radius:50%;background:#f01445;box-shadow:0 0 0 4px #f0144520}.mp-live-watch{margin-left:3px;padding-left:8px;border-left:1px solid #f0b6c5;color:#8f1736}@keyframes mpLivePulse{0%,100%{box-shadow:0 3px 12px #d92d5520}50%{box-shadow:0 4px 16px #d92d5540}}`;document.head.appendChild(mpLiveBadgeStyle);
  const mpCommentMediaStyle = document.createElement('style');
  mpCommentMediaStyle.textContent = `
    @keyframes jointCommentStickerMotion{0%,100%{transform:translateY(0) rotate(-4deg) scale(1)}50%{transform:translateY(-5px) rotate(4deg) scale(1)}}.joint-comment-animated-emoji{display:inline-block;transform-origin:center;animation:jointCommentStickerMotion 1.15s ease-in-out infinite;will-change:transform;}
    .comment-sticker,.joint-comment-sticker-media,.jconv-sticker-message,.room-sticker-message{display:block!important;width:100px!important;height:100px!important;min-width:100px!important;min-height:100px!important;max-width:100px!important;max-height:100px!important;aspect-ratio:1/1!important;object-fit:contain!important;object-position:center center!important;box-sizing:border-box!important;border:0!important;border-radius:8px!important;padding:0!important;margin:2px 0!important;flex:0 0 100px!important;}
    .joint-gift-comment-card{display:flex!important;flex-direction:column!important;align-items:flex-start!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow:visible!important;box-sizing:border-box!important}
    .joint-gift-comment-card .joint-video-player{display:block!important;position:relative!important;width:100px!important;height:100px!important;min-width:100px!important;min-height:100px!important;max-width:100px!important;max-height:100px!important;aspect-ratio:1/1!important;overflow:hidden!important;margin:2px 0!important;padding:0!important;border:0!important;border-radius:8px!important;background:transparent!important;box-sizing:border-box!important;isolation:auto!important}
    .joint-gift-comment-card .joint-video-player>video,.joint-gift-comment-card video.comment-sticker,.joint-gift-comment-card video.joint-comment-sticker-media{display:block!important;position:static!important;width:100px!important;height:100px!important;min-width:100px!important;min-height:100px!important;max-width:100px!important;max-height:100px!important;aspect-ratio:1/1!important;object-fit:contain!important;object-position:center!important;background:transparent!important;border:0!important;border-radius:8px!important;margin:0!important;padding:0!important;transform:none!important;box-shadow:none!important}
    .joint-gift-comment-card .joint-video-controls{display:none!important}

    /* Member-profile post-comment animated stickers: enforce the same fixed 100px square as social.js/index.html. */
    .mp-comment-list .joint-gift-comment-card img.comment-sticker,
    .mp-comment-list .joint-gift-comment-card img.joint-comment-sticker-media,
    .mp-comment-list .joint-gift-comment-card video.comment-sticker,
    .mp-comment-list .joint-gift-comment-card video.joint-comment-sticker-media,
    .mp-comment-list .joint-gift-comment-card video.jconv-sticker-message,
    .mp-comment-list .joint-gift-comment-card video.room-sticker-message,
    .mp-comment-list .joint-gift-comment-card .joint-video-player,
    .mp-comment-list .joint-gift-comment-card .joint-video-player>video{
      display:block!important;width:100px!important;height:100px!important;
      min-width:100px!important;min-height:100px!important;
      max-width:100px!important;max-height:100px!important;
      aspect-ratio:1/1!important;object-fit:contain!important;
      object-position:center center!important;box-sizing:border-box!important;
      flex:0 0 100px!important;overflow:hidden!important;
      background:transparent!important;border:0!important;
      border-radius:8px!important;margin:2px 0!important;padding:0!important;
    }
    .mp-comment-list .joint-gift-comment-card .joint-video-player{position:relative!important}


    
    .mp-comment 
    
    .mp-comment-panel[hidden] { display:none!important; }
    .mp-comment-panel:not([hidden]) { display:flex!important;flex-direction:column!important;max-height:none!important;overflow:visible!important;min-height:0!important;width:100%!important; }
    .mp-comment-list{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:7px!important;width:100%!important;min-height:50px!important;max-height:52vh!important;overflow-y:auto!important;overflow-x:hidden!important}
    .mp-comment-form{display:flex!important;flex-wrap:nowrap!important;width:100%!important;min-width:0!important}
    .mp-comment-composer{width:100%!important;max-width:100%!important;}
    .mp-comment-list { flex:1 1 auto!important;min-height:0!important;max-height:42vh!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior-y:auto!important;touch-action:pan-y!important;-webkit-overflow-scrolling:touch!important; }
    .mp-comment-form { position:sticky!important;bottom:0!important;z-index:5!important;flex:0 0 auto!important;background:#fff!important;padding:10px 0 calc(10px + env(safe-area-inset-bottom))!important;border-top:1px solid #eee7f5!important; }
  
    .mp-comment-list .mp-comment{background:#d9c9f2!important;border:1px solid #bda5e5!important;border-radius:12px!important;color:#211b2b!important;padding:12px!important}
    .mp-comment-list .mp-comment-reply{background:#f2eafa!important;border-color:#e4d7f3!important}
    .mp-comment-list .mp-comment p,.mp-comment-list .mp-comment strong{color:#211b2b!important;font-weight:700}
    .mp-comment-replies{background:#fff!important;border:1px solid #d8cde8!important;border-radius:12px!important}
    .mp-comment-reply-list{background:#eee8f5!important}
    .mp-comment-reply-list .mp-comment{background:#f2eafa!important;border-color:#e4d7f3!important}
    .mp-avatar,.mp-post-avatar{cursor:zoom-in}
    /* Compact media-overlay avatar: center initials and use the member's real profile photo. */
    .mp-own-media-stage .mp-post-avatar{display:inline-flex!important;align-items:center!important;justify-content:center!important;text-align:center!important;vertical-align:middle!important;line-height:1!important;padding:0!important;box-sizing:border-box!important;overflow:hidden!important;position:relative!important;}
    .mp-own-media-stage .mp-post-avatar.mp-post-avatar-fallback{font-size:13px!important;font-weight:900!important;letter-spacing:0!important;white-space:nowrap!important;text-indent:0!important;}
    .mp-own-media-stage .mp-post-avatar>.mp-post-avatar-image{display:block!important;width:100%!important;height:100%!important;min-width:100%!important;min-height:100%!important;max-width:none!important;max-height:none!important;flex:0 0 100%!important;object-fit:cover!important;object-position:center center!important;border:0!important;border-radius:50%!important;margin:0!important;padding:0!important;box-sizing:border-box!important;}
    .mp-identity>.mp-avatar-frame{position:relative!important;width:92px!important;height:92px!important;min-width:92px!important;min-height:92px!important;max-width:92px!important;max-height:92px!important;flex:0 0 92px!important;display:grid!important;place-items:center!important;padding:4px!important;border:0!important;border-radius:50%!important;overflow:hidden!important;box-sizing:border-box!important;background:conic-gradient(from 210deg,#5422b8,#a879ff 24%,#e5d5ff 43%,#7541db 64%,#49209e 82%,#5422b8)!important;box-shadow:0 0 0 3px #fff,0 0 0 5px rgba(128,83,218,.22),0 8px 20px rgba(75,40,145,.2)!important;cursor:zoom-in!important;touch-action:manipulation!important;transition:box-shadow .2s ease,transform .2s ease!important}
    .mp-identity>.mp-avatar-frame.joint-profile-avatar-verified{overflow:visible!important}
    .mp-identity>.mp-avatar-frame:active{transform:scale(.98)!important}
    .mp-identity>.mp-avatar-frame>.mp-avatar{display:block!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;flex:none!important;object-fit:cover!important;border:2px solid #fff!important;border-radius:50%!important;box-sizing:border-box!important;background:#f2edfa!important}
    .mp-identity>.mp-avatar-frame>div.mp-avatar{display:grid!important;place-items:center!important;color:#5424b5!important;font-weight:800!important}
    .joint-profile-image-preview{position:fixed;inset:0;z-index:100100;background:rgba(17,13,27,.88);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}
    .joint-profile-image-preview img{display:block;max-width:min(88vw,620px);max-height:82vh;width:auto;height:auto;object-fit:contain;border-radius:18px;box-shadow:0 16px 60px #0008}
    .joint-profile-image-preview button{position:absolute;top:max(16px,env(safe-area-inset-top));right:18px;width:42px;height:42px;border:0;border-radius:50%;background:#fff;color:#211b2b;font-size:30px;font-weight:800;line-height:1;cursor:pointer}
`;
  document.head.appendChild(mpCommentMediaStyle);

  // Full-screen sticker preview on member-profile comments, replies and gifts.
  function openMemberStickerPreview(sticker) {
    if (!sticker || document.querySelector('.joint-sticker-preview-overlay')) return;
    const overlay=document.createElement('div');
    overlay.className='joint-sticker-preview-overlay';
    overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Sticker preview');
    overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:24px;background:rgba(10,8,16,.94)';
    const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Close sticker preview');
    close.style.cssText='position:absolute;top:calc(14px + env(safe-area-inset-top));right:16px;z-index:2;width:48px;height:48px;border:0;border-radius:50%;background:#fff;color:#241735;font-size:36px;line-height:1;display:grid;place-items:center;cursor:pointer';
    const stage=document.createElement('div');stage.style.cssText='display:flex;align-items:center;justify-content:center;width:100%;height:100%;min-width:0;min-height:0';
    let preview;
    if(sticker.tagName==='VIDEO'){preview=document.createElement('video');preview.src=sticker.currentSrc||sticker.src;preview.muted=true;preview.defaultMuted=true;preview.loop=true;preview.autoplay=true;preview.playsInline=true;preview.controls=false;preview.preload='auto';preview.setAttribute('muted','');preview.setAttribute('autoplay','');preview.setAttribute('loop','');preview.setAttribute('playsinline','');preview.addEventListener('loadeddata',()=>preview.play().catch(()=>{}),{once:true})}
    else if(sticker.tagName==='IMG'){preview=document.createElement('img');preview.src=sticker.currentSrc||sticker.src;preview.alt=sticker.alt||'Sticker';preview.decoding='async'}
    else {preview=document.createElement('div');preview.textContent=sticker.textContent||'';preview.setAttribute('aria-label','Animated sticker')}
    preview.style.cssText='display:block;width:auto;height:auto;max-width:min(88vw,900px);max-height:82vh;object-fit:contain;object-position:center;border:0;border-radius:12px;background:transparent;box-shadow:0 12px 50px rgba(0,0,0,.3)';
    if(preview.tagName==='DIV'){preview.style.width='min(88vw,900px)';preview.style.height='min(82vh,900px)';preview.style.fontSize='min(58vw,340px)';preview.style.lineHeight='1';preview.style.textAlign='center';preview.style.display='grid';preview.style.placeItems='center';preview.style.boxShadow='none'}
    stage.appendChild(preview);overlay.append(stage,close);
    const previousOverflow=document.body.style.overflow;
    const dismiss=()=>{if(preview.tagName==='VIDEO'){preview.pause();preview.removeAttribute('src');preview.load()}overlay.remove();document.body.style.overflow=previousOverflow;document.removeEventListener('keydown',onKey)};
    const onKey=e=>{if(e.key==='Escape')dismiss()};
    close.addEventListener('click',dismiss);overlay.addEventListener('click',e=>{if(e.target===overlay)dismiss()});
    stage.addEventListener('click',e=>{if(e.target===stage)dismiss();else e.stopPropagation()});
    document.body.appendChild(overlay);document.body.style.overflow='hidden';document.addEventListener('keydown',onKey);close.focus();
    if(preview.tagName==='VIDEO')preview.play().catch(()=>{});
  }
  document.addEventListener('click',event=>{
    const target=event.target instanceof Element?event.target:null;
    const sticker=target?.closest?.('.mp-comment-list .joint-comment-animated-emoji,.mp-comment-list .joint-comment-sticker-media,.mp-comment-list .joint-gift-comment-card img,.mp-comment-list .joint-gift-comment-card video');
    if(!sticker)return;
    event.preventDefault();event.stopImmediatePropagation();openMemberStickerPreview(sticker);
  },true);


  // Profile-card polish is injected here so the replacement remains limited
  // to member-profile.js and does not alter shared site styles.
  const mpProfilePolish = document.createElement('style');
  mpProfilePolish.textContent = `
    .mp-wrap>.card{
      padding:14px!important;
      min-height:0!important;
      border:1px solid #e9e1f4!important;border-radius:22px!important;
      background:linear-gradient(155deg,#fff 0%,#fdfbff 100%)!important;
      box-shadow:0 8px 24px rgba(49,25,88,.065)!important;
    }
    .mp-hero{gap:8px!important;align-items:center!important}
    .mp-identity{gap:15px!important;align-items:center!important;flex-wrap:nowrap!important}
    .mp-identity>.mp-avatar-frame{
      width:92px!important;height:92px!important;min-width:92px!important;
      min-height:92px!important;max-width:92px!important;max-height:92px!important;
      flex:0 0 92px!important;padding:4px!important;border:0!important;
      outline:0!important;outline-offset:0!important;
      background:conic-gradient(from 210deg,#5422b8,#a879ff 24%,#e5d5ff 43%,#7541db 64%,#49209e 82%,#5422b8)!important;
      box-shadow:0 0 0 3px #fff,0 0 0 5px rgba(128,83,218,.22),0 8px 20px rgba(75,40,145,.2)!important;
    }
    .mp-identity>.mp-avatar-frame>.mp-avatar{width:100%!important;height:100%!important;border:2px solid #fff!important;border-radius:50%!important;object-fit:cover!important;box-sizing:border-box!important;background:#f2edfa!important}
    .mp-identity>.mp-avatar-frame>div.mp-avatar{display:grid!important;place-items:center!important;color:#5424b5!important;font-weight:800!important}
    .mp-details{min-width:0!important}
    .mp-details h1{font-size:clamp(1.35rem,4.2vw,1.9rem)!important;line-height:1.14!important;letter-spacing:-.035em!important;margin:0 0 3px!important}
    .mp-meta{font-size:.9rem!important;margin:0!important}
    .mp-bio{margin:9px 0 5px!important;font-size:.94rem!important;line-height:1.45!important;color:#514b60!important}
    .mp-stats{margin:9px 0!important;gap:7px!important}
    .mp-stats .mp-stat-follow,.mp-stats>.mp-stat-post-compact{
      padding:7px 10px!important;border-radius:12px!important;
      background:#faf7ff!important;border-color:#e8def7!important;
      box-shadow:0 2px 6px rgba(55,31,91,.03)!important;
    }
    .mp-interests{margin:8px 0 7px!important;gap:7px!important}
    .mp-interest-chip{padding:6px 10px!important;font-size:.82rem!important}
    .mp-actions{margin-top:8px!important;gap:8px!important}
    .mp-actions .mp-button{min-height:40px!important;padding:9px 13px!important;border-radius:11px!important;font-size:.9rem!important}
    @media(max-width:520px){
      .mp-wrap>.card{padding:13px!important}
      .mp-identity{gap:13px!important}
      .mp-identity>.mp-avatar-frame{width:86px!important;height:86px!important;min-width:86px!important;min-height:86px!important;max-width:86px!important;max-height:86px!important;flex-basis:86px!important}
      .mp-stats{gap:6px!important}
      .mp-stats .mp-stat-follow,.mp-stats>.mp-stat-post-compact{padding:7px 8px!important;font-size:.78rem!important}
    }
    /* Refined member-profile post media overlay: subtle purple avatar ring and clean, borderless controls. */
    .mp-own-media-stage .mp-post-avatar{
      outline:2px solid #cdb5f5!important;
      outline-offset:2px!important;
      box-shadow:0 0 0 1px rgba(205,181,245,.22)!important;
    }
    /* Force the two media-overlay controls to render as text/icons only,
       overriding site-wide button styles (including pseudo-element effects). */
    .mp-own-media-stage button.mp-own-media-caption-toggle,
    .mp-own-media-stage button.mp-post-menu-simple,
    .mp-own-media-stage .mp-post-report-wrap>button{
      -webkit-appearance:none!important;
      appearance:none!important;
      border:0!important;
      outline:0!important;
      background:transparent!important;
      background-color:transparent!important;
      box-shadow:none!important;
      filter:none!important;
      backdrop-filter:none!important;
      -webkit-backdrop-filter:none!important;
      text-shadow:none!important;
      border-radius:0!important;
    }
    .mp-own-media-stage button.mp-own-media-caption-toggle::before,
    .mp-own-media-stage button.mp-own-media-caption-toggle::after,
    .mp-own-media-stage button.mp-post-menu-simple::before,
    .mp-own-media-stage button.mp-post-menu-simple::after,
    .mp-own-media-stage .mp-post-report-wrap>button::before,
    .mp-own-media-stage .mp-post-report-wrap>button::after{
      content:none!important;
      display:none!important;
      border:0!important;
      background:transparent!important;
      box-shadow:none!important;
    }
  `;
  document.head.appendChild(mpProfilePolish);
  document.addEventListener('click', event => {
    const trigger = event.target.closest('.mp-avatar, .mp-post-avatar');
    if (!trigger) return;
    const source = trigger.tagName === 'IMG' ? trigger : trigger.querySelector('img');
    if (!source?.src) return;
    event.preventDefault();
    event.stopPropagation();
    const overlay = document.createElement('div');
    overlay.className = 'joint-profile-image-preview';
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-modal','true');
    overlay.setAttribute('aria-label','Profile picture preview');
    const image = document.createElement('img');
    image.src = source.currentSrc || source.src;
    image.alt = source.alt || 'Profile picture';
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label','Close image preview');
    const dismiss = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = keyEvent => { if (keyEvent.key === 'Escape') dismiss(); };
    close.addEventListener('click', dismiss);
    overlay.addEventListener('click', e => { if (e.target === overlay) dismiss(); });
    overlay.append(image, close); document.body.append(overlay);
    document.addEventListener('keydown', onKey); close?.focus?.();
  }, true);


  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const params = new URLSearchParams(location.search);
  const memberId = params.get('id');
  let client, me, profile;
  const compact = n => { n = Number(n) || 0; if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return String(n); };
  function status(text) { const el = $('mp-status'); if (el) el.textContent = text || ''; }
  function initials(name) { return String(name || 'J').trim().split(/\s+/).slice(0,2).map(x => x[0] || '').join('').toUpperCase() || 'J'; }
  function profileUrl(id) { return 'member-profile.html?id=' + encodeURIComponent(id); }
  async function trackProfileBoostEvent(postId, eventType, source) {
    if (!client || !me || !profile || profile.id === me.id) return;
    try {
      const { data, error } = await client.rpc('joint_track_post_boost_event_by_post', {
        p_post_id: String(postId), p_event_type: eventType,
        p_source: source || 'member_profile',
        p_metadata: { post_id: String(postId), placement: source || 'member_profile' }
      });
      if (error) throw error;
      const result = Array.isArray(data) ? (data[0] || {}) : (data || {});
      if (result.ok === false || result.stopped || result.ineligible) {
        console.info('Profile post boost event was not charged:', result.message || result.status || 'Not eligible');
      }
      return result;
    } catch (error) {
      console.warn('Profile post boost tracking unavailable:', error.message);
      return { ok: false, error: error.message };
    }
  }
  function observeProfileBoostCard(card, postId) {
    if (!me || !profile || profile.id === me.id) return;
    if (!('IntersectionObserver' in window)) {
      void trackProfileBoostEvent(postId, 'impression', 'member_profile');
      void trackProfileBoostEvent(postId, 'view', 'member_profile');
      return;
    }
    let impressionSent = false, viewSent = false;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!impressionSent && entry.intersectionRatio >= 0.35) {
          impressionSent = true;
          void trackProfileBoostEvent(postId, 'impression', 'member_profile');
        }
        if (!viewSent && entry.intersectionRatio >= 0.5) {
          viewSent = true;
          void trackProfileBoostEvent(postId, 'view', 'member_profile');
        }
        if (impressionSent && viewSent) observer.disconnect();
      }
    }, { threshold: [0.35, 0.5] });
    observer.observe(card);
  }
  function appendPostLinkButtons(container, text, postId) {
    const matches = [...String(text || '').matchAll(/(?:https?:\/\/|www\.)[^\s<>()]+/ig)]
      .map(match => match[0].replace(/[.,!?;:]+$/, ''));
    const urls = [...new Set(matches.map(raw => {
      const candidate = raw.startsWith('www.') ? 'https://' + raw : raw;
      try { const parsed = new URL(candidate); return /^https?:$/.test(parsed.protocol) ? parsed.href : ''; }
      catch (_) { return ''; }
    }).filter(Boolean))].slice(0, 5);
    if (!urls.length) return;
    const box = document.createElement('div');
    box.className = 'post-link-buttons';
    box.style.cssText = 'display:grid;gap:8px;margin:8px 0';
    urls.forEach((href, index) => {
      const link = document.createElement('a');
      link.className = 'link-card';
      link.textContent = urls.length > 1 ? 'Open link ' + (index + 1) + ' →' : 'Open link →';
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;align-self:start;padding:10px 15px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);backdrop-filter:blur(10px);color:#fff;font-weight:800;text-decoration:none';
      link.addEventListener('click', () => { void trackProfileBoostEvent(postId, 'click', 'member_profile_link'); });
      box.appendChild(link);
    });
    container.appendChild(box);
  }
  function parseMedia(value) {
    if (typeof value === 'string') { try { value = JSON.parse(value); } catch (_) { value = [value]; } }
    if (!Array.isArray(value)) value = value ? [value] : [];
    return value.map(item => {
      if (typeof item === 'string') return { url: item, type: '' };
      if (!item || typeof item !== 'object') return null;
      return { url: item.url || item.publicUrl || item.public_url || item.src || item.path || item.href || '', type: String(item.type || item.mime_type || item.contentType || item.mimetype || ''), name: String(item.name || item.filename || '') };
    }).filter(item => item && item.url);
  }
  function mediaUrl(item) {
    const url = String(item.url || '').trim();
    if (!url) return '';
    if (/^(https?:|data:image\/|blob:|\/\/)/i.test(url)) return url;
    try {
      let path = url.replace(/^\/+/, '').replace(/^joint-post-media\//, '');
      return client.storage.from('joint-post-media').getPublicUrl(path).data?.publicUrl || url;
    } catch (_) { return url; }
  }
  function isVideo(item, url) { return /video/i.test(item.type) || /\.(mp4|webm|ogg|mov|m4v)(?:[?#].*)?$/i.test(url) || /\.(mp4|webm|ogg|mov|m4v)$/i.test(item.name); }

  function ensureFollowListStyles() {
    if (document.getElementById('joint-follow-list-styles')) return;
    const style = document.createElement('style'); style.id = 'joint-follow-list-styles';
    style.textContent = `.mp-stats{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:22px 0}.mp-stat-follow{appearance:none;display:inline-flex;flex-direction:row-reverse;align-items:center;justify-content:center;gap:6px;width:auto;min-width:0;min-height:0;padding:7px 11px;border:1px solid #e7dcfb;border-radius:999px;background:#fbf9ff;color:#5424b5;font:inherit;font-size:.82rem;line-height:1.15;cursor:pointer;white-space:nowrap;box-shadow:none}.mp-stat-follow strong{display:inline-block;font-size:.86rem;line-height:1;color:#5424b5}.mp-stat-follow span{display:inline;color:#654e91;font-size:.8rem;margin:0}.mp-stat-follow:hover{border-color:#cbb4f4;background:#f5efff;transform:translateY(-1px)}.mp-stat-follow:focus-visible{outline:2px solid #8c62e8;outline-offset:2px}.mp-stats>.mp-stat-post-compact{appearance:none!important;display:inline-flex!important;flex:0 0 auto!important;flex-direction:row-reverse!important;align-items:center!important;justify-content:center!important;gap:6px!important;width:auto!important;min-width:0!important;min-height:0!important;height:auto!important;margin:0!important;padding:7px 11px!important;border:1px solid #e7dcfb!important;border-radius:999px!important;background:#fbf9ff!important;color:#5424b5!important;font:inherit!important;font-size:.82rem!important;line-height:1.15!important;box-shadow:none!important;text-align:center!important;white-space:nowrap!important}.mp-stats>.mp-stat-post-compact strong{display:inline-block!important;margin:0!important;padding:0!important;font-size:.86rem!important;line-height:1!important;color:#5424b5!important}.mp-stats>.mp-stat-post-compact span{display:inline!important;margin:0!important;padding:0!important;color:#654e91!important;font-size:.8rem!important;line-height:1.15!important}.mp-stats>.mp-stat-post-compact:hover{border-color:#cbb4f4!important;background:#f5efff!important}.mp-stats>.mp-stat{appearance:none;display:inline-flex;flex:0 0 auto;flex-direction:row-reverse;align-items:center;justify-content:center;gap:6px;width:auto;min-width:0;min-height:0;padding:7px 11px;border:1px solid #e7dcfb;border-radius:999px;background:#fbf9ff;color:#5424b5;font:inherit;font-size:.82rem;line-height:1.15;box-shadow:none;white-space:nowrap}.mp-stats>.mp-stat strong{display:inline-block;font-size:.86rem;line-height:1;color:#5424b5}.mp-stats>.mp-stat span{display:inline;color:#654e91;font-size:.8rem;margin:0}.mp-stats>.mp-stat:hover{border-color:#cbb4f4;background:#f5efff}.joint-follow-overlay{position:fixed;inset:0;z-index:10000;background:#17112680;display:flex;align-items:center;justify-content:center;padding:16px}.joint-follow-dialog{width:min(100%,430px);max-height:min(78vh,680px);display:flex;flex-direction:column;background:#fff;border:1px solid #e9e1f4;border-radius:20px;box-shadow:0 20px 70px #17112640;overflow:hidden}.joint-follow-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px;border-bottom:1px solid #f0ebf6}.joint-follow-dialog-head h2{margin:0;font-size:1.1rem;color:#292238}.joint-follow-close{width:34px;height:34px;border:0;border-radius:50%;background:#f4effb;color:#51465f;font-size:22px;cursor:pointer}.joint-follow-list{overflow:auto;padding:8px 12px 14px}.joint-follow-row{display:flex;align-items:center;gap:12px;padding:10px;border-radius:12px;color:inherit;text-decoration:none}.joint-follow-row:hover{background:#f8f4ff}.joint-follow-avatar{width:44px;height:44px;flex:0 0 44px;border-radius:50%;object-fit:cover;display:grid;place-items:center;background:#eee5ff;color:#5424b5;font-weight:800}.joint-follow-person{min-width:0;display:flex;flex-direction:column;gap:3px}.joint-follow-person strong{overflow-wrap:anywhere;color:#292238}.joint-follow-person small{color:#777486;overflow-wrap:anywhere}.joint-follow-empty{padding:26px 16px;text-align:center;color:#777486}.mp-button.mp-message{display:inline-flex;align-items:center;justify-content:center;width:auto;max-width:100%;min-height:40px;padding:9px 14px;border-radius:10px;font-size:.92rem;line-height:1.2;white-space:normal;overflow-wrap:anywhere}`;
    document.head.appendChild(style);
  }
  async function openFollowList(kind, profileId) {
    ensureFollowListStyles(); document.querySelector('.joint-follow-overlay')?.remove();
    const overlay=document.createElement('div');overlay.className='joint-follow-overlay';
    const dialog=document.createElement('section');dialog.className='joint-follow-dialog';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',kind==='followers'?'Followers':'Following');
    const head=document.createElement('div');head.className='joint-follow-dialog-head';const title=document.createElement('h2');title.textContent=kind==='followers'?'Followers':'Following';const close=document.createElement('button');close.type='button';close.className='joint-follow-close';close.setAttribute('aria-label','Close');close.textContent='×';
    const list=document.createElement('div');list.className='joint-follow-list';list.innerHTML='<p class="joint-follow-empty">Loading people…</p>';close.onclick=()=>overlay.remove();head.append(title,close);dialog.append(head,list);overlay.append(dialog);document.body.append(overlay);overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove()});const onKey=e=>{if(e.key==='Escape'){overlay.remove();document.removeEventListener('keydown',onKey)}};document.addEventListener('keydown',onKey);close?.focus?.();
    try {
      const q=kind==='followers'?client.from('joint_follows').select('follower_id').eq('followed_user_id',profileId):client.from('joint_follows').select('followed_user_id').eq('follower_id',profileId);
      const {data:relations,error}=await q;if(error)throw error;const ids=[...new Set((relations||[]).map(r=>kind==='followers'?r.follower_id:r.followed_user_id).filter(Boolean))];
      if(!ids.length){list.innerHTML='<p class="joint-follow-empty">No '+(kind==='followers'?'followers':'following')+' yet.</p>';return}
      const {data:people,error:peopleError}=await client.from('joint_profiles').select('id,username,display_name,avatar_url').in('id',ids);if(peopleError)throw peopleError;const map=new Map((people||[]).map(p=>[p.id,p]));list.replaceChildren();
      ids.forEach(id=>{const person=map.get(id)||{id,display_name:'JOINT member',username:'',avatar_url:''};const row=document.createElement('a');row.className='joint-follow-row';row.href='member-profile.html?id='+encodeURIComponent(id);let avatar;if(person.avatar_url){avatar=document.createElement('img');avatar.className='joint-follow-avatar';avatar.src=person.avatar_url;avatar.alt='';avatar.loading='lazy';avatar.onerror=()=>{const fallback=document.createElement('span');fallback.className='joint-follow-avatar';fallback.textContent=(person.display_name||'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();avatar.replaceWith(fallback)}}else{avatar=document.createElement('span');avatar.className='joint-follow-avatar';avatar.textContent=(person.display_name||'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()}row.append(avatar);const text=document.createElement('span');text.className='joint-follow-person';const name=document.createElement('strong');name.textContent=person.display_name||'JOINT member';text.append(name);if(person.username){const username=document.createElement('small');username.textContent='@'+person.username;text.append(username)}row.append(text);list.append(row)});
    }catch(error){console.error('Could not load JOINT follow list:',error);list.innerHTML='<p class="joint-follow-empty">Could not load this list. Please try again.</p>'}
  }

  if (!document.getElementById('mp-hosted-space-style')) {
    const style=document.createElement('style');style.id='mp-hosted-space-style';
    style.textContent='.mp-hosted-space{display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:6px!important;flex:0 0 auto!important;min-width:0!important;padding:8px 11px!important;text-decoration:none!important}';
    document.head.append(style);
  }
  function renderProfile() {
    const p = profile;
    const verified=Number(p.follower_count||0)>=100000;
    const avatar = '<span data-user-id="' + esc(p.id) + '" class="mp-avatar-frame' + (verified?' joint-profile-avatar-verified':'') + '">' + (p.avatar_url ? '<img class="mp-avatar" src="' + esc(p.avatar_url) + '" alt="' + esc(p.display_name || 'Member') + ' profile picture">' : '<span class="mp-avatar">' + esc(initials(p.display_name)) + '</span>') + (verified?'<span class="joint-verified-avatar-tick" title="Verified · 100k+ followers" aria-label="Verified account">✓</span>':'') + '</span>';
    $('mp-hero').innerHTML = '<div class="mp-cover-banner">' + (p.banner_url ? '<img src="' + esc(p.banner_url) + '" alt="Member cover photo">' : '<span>JOINT · YOUR COVER</span>') + '</div><div class="mp-identity">' + avatar + '<div class="mp-details"><h1>' + esc(p.display_name || 'JOINT member') + '</h1><p class="mp-meta">' + esc(p.username ? '@' + p.username : '') + '</p></div></div>';
    // Member profile banner media: show the full asset without cropping and offer a compact enlarged viewer.
    if (!document.getElementById('joint-member-banner-fit-expand-style')) {
      const style=document.createElement('style'); style.id='joint-member-banner-fit-expand-style';
      style.textContent=`.mp-cover-banner{cursor:zoom-in!important;display:flex!important;align-items:center!important;justify-content:center!important;background:linear-gradient(#24123f,#24123f) padding-box,linear-gradient(125deg,#6d28d9 0%,#a855f7 24%,#e879f9 48%,#8b5cf6 70%,#5b21b6 100%) border-box!important;border:3px solid transparent!important;box-shadow:0 0 0 1px rgba(255,255,255,.95),0 0 0 4px rgba(139,92,246,.16),0 8px 24px rgba(88,42,160,.18)!important;overflow:hidden!important;isolation:isolate!important}.mp-details{transform:translateY(12px)!important;position:relative!important;z-index:2!important}.mp-cover-banner img,.mp-cover-banner video{position:absolute!important;inset:4px!important;width:calc(100% - 8px)!important;height:calc(100% - 8px)!important;object-fit:contain!important;object-position:center!important;border-radius:11px!important;background:#24123f!important}.joint-banner-viewer{position:fixed;inset:0;z-index:99999;background:rgba(12,7,22,.88);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}.joint-banner-viewer .joint-banner-content{position:relative;width:min(96vw,900px);height:min(82vh,680px);display:flex;align-items:center;justify-content:center;background:#1d1034;border:2px solid #b994f4;border-radius:18px;box-shadow:0 18px 60px #0008;overflow:hidden}.joint-banner-viewer img,.joint-banner-viewer video{width:100%;height:100%;object-fit:contain;object-position:center;background:#1d1034}.joint-banner-viewer .joint-banner-close{position:absolute;right:10px;top:10px;z-index:2;width:40px;height:40px;border:1px solid #fff8;border-radius:50%;background:#fff;color:#32165f;font-size:28px;line-height:1;font-weight:700;box-shadow:0 2px 12px #0005;cursor:pointer}.joint-banner-viewer .joint-banner-content{padding:0}@media(max-width:520px){.joint-banner-viewer{padding:10px}.joint-banner-viewer .joint-banner-content{width:96vw;height:76vh;border-radius:14px}}`;
      document.head.append(style);
    }
    const banner=$('mp-hero').querySelector('.mp-cover-banner');
    if(banner && p.banner_url){
      const bannerUrl=String(p.banner_url); const videoMatch=/\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(bannerUrl);
      if(videoMatch){const video=document.createElement('video');video.src=bannerUrl;video.autoplay=true;video.muted=true;video.loop=true;video.playsInline=true;video.setAttribute('aria-label','Member profile banner video');banner.replaceChildren(video);video.play().catch(()=>{});}
      banner.setAttribute('role','button');banner.setAttribute('tabindex','0');banner.setAttribute('aria-label','Tap to view profile banner larger');
      const openBanner=()=>{const viewer=document.createElement('div');viewer.className='joint-banner-viewer';viewer.setAttribute('role','dialog');viewer.setAttribute('aria-modal','true');viewer.setAttribute('aria-label','Expanded profile banner');const content=document.createElement('div');content.className='joint-banner-content';const close=document.createElement('button');close.className='joint-banner-close';close.type='button';close.textContent='×';close.setAttribute('aria-label','Close expanded banner');let media;if(videoMatch){media=document.createElement('video');media.src=bannerUrl;media.controls=true;media.autoplay=true;media.muted=true;media.loop=true;media.playsInline=true;media.play().catch(()=>{});}else{media=document.createElement('img');media.src=bannerUrl;media.alt='Expanded member profile banner';}const dismiss=()=>{viewer.remove();document.removeEventListener('keydown',keyClose);};const keyClose=e=>{if(e.key==='Escape')dismiss();};close.addEventListener('click',dismiss);viewer.addEventListener('click',e=>{if(e.target===viewer)dismiss();});document.addEventListener('keydown',keyClose);content.append(media,close);viewer.append(content);document.body.append(viewer);close.focus();};
      banner.addEventListener('click',openBanner);banner.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openBanner();}});
    }
 
    if (p.id !== me.id) { const wrap=document.createElement('div');wrap.className='mp-profile-report-wrap';wrap.style.cssText='position:relative;margin-left:auto';const btn=document.createElement('button');btn.type='button';btn.className='mp-post-menu-simple';btn.textContent='⋯';btn.setAttribute('aria-label','Profile options');const menu=document.createElement('div');menu.hidden=true;menu.style.cssText='position:absolute;right:0;top:100%;z-index:50;min-width:190px;background:#fff;border:1px solid #e6e0ee;border-radius:12px;padding:7px;box-shadow:0 10px 28px #20133424';['sexual content','violence','scam','misleading'].forEach(reason=>{const item=document.createElement('button');item.type='button';item.textContent=reason;item.style.cssText='display:block;width:100%;text-align:left;padding:10px;border:0;border-radius:8px;background:#fff;color:#292238';item.onclick=async()=>{menu.hidden=true;try{const {data,error}=await client.rpc('joint_submit_report',{p_target_type:'profile',p_reason:reason,p_post_id:null,p_target_user_id:profile.id});if(error)throw error;window.jointAlert(data?.message||'Reported.')}catch(e){window.jointAlert('Could not submit report: '+e.message)}};menu.append(item)});btn.onclick=()=>menu.hidden=!menu.hidden;wrap.append(btn,menu);$('mp-hero').append(wrap); }
    $('mp-bio').textContent = p.bio || 'No introduction has been added yet.';
    const interestNode = $('mp-interests');
    interestNode.replaceChildren();
    let interestValues = p.interests || [];
    if (typeof interestValues === 'string') {
      const raw = interestValues.trim();
      try {
        const parsed = JSON.parse(raw);
        interestValues = Array.isArray(parsed) ? parsed : raw.split(/[,;|]/);
      } catch (_) {
        interestValues = raw.split(/[,;|]/);
      }
    }
    if (!Array.isArray(interestValues)) interestValues = [interestValues];
    const cleanInterests = [...new Set(interestValues.map(value => String(value || '').trim()).filter(Boolean))];
    if (cleanInterests.length) {
      const label = document.createElement('strong');
      label.className = 'mp-interests-label';
      label.textContent = 'Interests';
      const chips = document.createElement('div');
      chips.className = 'mp-interest-chips';
      cleanInterests.forEach(value => {
        const chip = document.createElement('span');
        chip.className = 'mp-interest-chip';
        chip.textContent = value.replace(/[-_]+/g, ' ').replace(/\b\w/g, character => character.toUpperCase());
        chips.appendChild(chip);
      });
      interestNode.append(label, chips);
    }
    $('mp-actions').innerHTML = p.id === me.id ? '<a class="mp-button mp-primary" href="profile.html">✎ Edit profile</a><a class="mp-button mp-secondary" href="profile.html#joint-post-form">＋ Create a post</a>' : '<a class="mp-button mp-primary mp-message" href="conversation.html?user=' + encodeURIComponent(p.id) + '"><svg class="mp-contact-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.1a8.5 8.5 0 1 1 16.1-4.4Z"/></svg><span class="mp-contact-label">Message</span></a><button type="button" id="mp-profile-follow" class="mp-button mp-primary" aria-pressed="false"><svg class="mp-contact-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M19 8v6M16 11h6"/></svg><span class="mp-contact-label">Follow</span></button><a class="mp-button mp-secondary mp-hosted-space" id="mp-hosted-space" href="classes.html" title="Visit this member’s Novus hosted space" aria-label="Visit this member’s Novus hosted space"><span aria-hidden="true" style="font-size:1.25rem;line-height:1">✧</span><span class="mp-contact-label">Novus</span></a>';
  }
  async function load() {
    if (!memberId) { status('This profile link is missing its member ID.'); return; }
    try {
      client = await window.jointSupabaseConnection;
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      me = auth?.user;
      if (!me) { location.replace('auth.html?next=' + encodeURIComponent('member-profile.html?id=' + memberId)); return; }
      let { data: p, error } = await client.from('joint_profiles').select('id,username,display_name,bio,interests,avatar_url,banner_url,account_type').eq('id', memberId).maybeSingle();
      // Keep profile/member content working on databases where the optional banner column
      // has not been added yet. Banner rendering gracefully falls back to the JOINT cover.
      if (error && /banner_url|column .* does not exist|schema cache/i.test(error.message || '')) {
        const fallback = await client.from('joint_profiles').select('id,username,display_name,bio,interests,avatar_url,account_type').eq('id', memberId).maybeSingle();
        p = fallback.data ? { ...fallback.data, banner_url: null } : null;
        error = fallback.error;
      }
      if (error) throw error;
      if (!p) throw new Error('This member profile could not be found or is not visible.');
      profile = p;try{const countResult=await client.from('joint_follows').select('follower_id',{count:'exact',head:true}).eq('followed_user_id',memberId);profile.follower_count=countResult.error?0:Number(countResult.count||0)}catch(_){profile.follower_count=0}renderProfile();
      // Live badge follows the active session state; remove it immediately on end and
      // re-add only when a new/returned session is actually marked live.
      const liveBadgeId='mp-live-now-badge';
      let liveBadgeSyncInFlight=false;
      const hostIsPresentInLiveRoom=async(session)=>{
        if(!session?.id||!session.host_user_id||!client)return false;
        let channel;
        try{
          channel=client.channel('joint-live-engagement-'+session.id,{
            config:{presence:{key:'member-profile-check-'+memberId}}
          });
          const present=await new Promise(resolve=>{
            let settled=false;
            const finish=value=>{if(settled)return;settled=true;resolve(!!value);};
            channel.on('presence',{event:'sync'},()=>{
              const entries=Object.values(channel.presenceState()||{}).flat();
              finish(entries.some(entry=>String(entry?.user_id)===String(session.host_user_id)&&entry?.role==='host'));
            });
            channel.subscribe(status=>{
              if(status==='SUBSCRIBED'){
                // Match the presence confirmation used by the public live discovery flow.
                window.setTimeout(()=>{
                  const entries=Object.values(channel.presenceState()||{}).flat();
                  finish(entries.some(entry=>String(entry?.user_id)===String(session.host_user_id)&&entry?.role==='host'));
                },350);
              }else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status))finish(false);
            });
            window.setTimeout(()=>finish(false),2200);
          });
          return present;
        }catch(_){return false;}
        finally{if(channel)try{await client.removeChannel(channel);}catch(_){}}
      };
      const syncMemberLiveBadge=async()=>{
        if(liveBadgeSyncInFlight)return;
        liveBadgeSyncInFlight=true;
        try{
          const current=document.getElementById(liveBadgeId);
          if(current)current.remove();
          const liveResult=await client.from('joint_live_sessions')
            .select('id,title,room_code,status,started_at,ended_at,host_user_id')
            .eq('host_user_id',memberId).eq('status','live').is('ended_at',null)
            .order('started_at',{ascending:false}).limit(1).maybeSingle();
          const session=liveResult.data;
          if(liveResult.error||!session||!session.id||
             String(session.host_user_id)!==String(memberId)||
             String(session.status)!=='live'||session.ended_at){return;}
          const startedAt=session.started_at?Date.parse(session.started_at):NaN;
          if(!Number.isFinite(startedAt)||startedAt>Date.now())return;
          // Database status alone can be stale when the host closes the browser
          // or loses the stream without updating ended_at. Require live host presence.
          if(!await hostIsPresentInLiveRoom(session))return;
          const badge=document.createElement('a');
          badge.id=liveBadgeId;badge.className='mp-live-now-badge';
          badge.dataset.sessionId=String(session.id);
          badge.href='live.html?watch_session='+encodeURIComponent(session.id);
          badge.innerHTML='<span class="mp-live-dot" aria-hidden="true"></span><span>LIVE NOW</span><span class="mp-live-watch">Watch live&nbsp; ↗</span>';
          badge.setAttribute('aria-label',(p.display_name||p.username||'Member')+' is live now. Tap to watch.');
          const details=document.querySelector('.mp-details');
          details?.insertBefore(badge,details.querySelector('.mp-meta'));
        }catch(e){
          console.warn('Member live status unavailable:',e.message||e);
          document.getElementById(liveBadgeId)?.remove();
        }finally{liveBadgeSyncInFlight=false;}
      };
      await syncMemberLiveBadge();
      const liveBadgePoll=window.setInterval(syncMemberLiveBadge,8000);
      window.addEventListener('pagehide',()=>window.clearInterval(liveBadgePoll),{once:true});
      try{client.channel('member-live-status-'+memberId).on('postgres_changes',{event:'*',schema:'public',table:'joint_live_sessions',filter:'host_user_id=eq.'+memberId},syncMemberLiveBadge).subscribe();}catch(_){}


      if (p.id !== me.id) {
        // Novus space is the public school/host detail view, not the private host dashboard.
        const hostedSpaceBtn = document.getElementById('mp-hosted-space');
        if (hostedSpaceBtn) {
          hostedSpaceBtn.classList.remove('mp-secondary');
          hostedSpaceBtn.classList.add('mp-primary');
          hostedSpaceBtn.style.cssText += ';background:linear-gradient(135deg,#7c3aed,#5b21b6 70%,#4f46e5)!important;color:#fff!important;box-shadow:0 7px 20px #6d28d933!important;border:1px solid #8b5cf6!important';
          hostedSpaceBtn.href = 'classes.html';
          hostedSpaceBtn.title = 'Visit this member’s Novus hosted space';
          hostedSpaceBtn.setAttribute('aria-label', hostedSpaceBtn.title);

          // Resolve the public Novus space using the profile's actual user ID.
          // Novus opens spaces by application ID (schoolId), not by user ID;
          // never pass a user ID into the search box as a fallback.
          const resolveMemberSpace = async () => {
            let applicationId = '';
            try {
              const publicRows = await client.from('joint_public_schools')
                .select('*').eq('owner_id', p.id).limit(20);
              if (!publicRows.error) {
                const row = (publicRows.data || []).find(x =>
                  x && (x.application_id || x.host_application_id || x.id));
                if (row) applicationId = String(row.application_id || row.host_application_id || row.id);
              }
            } catch (_) {}
            if (!applicationId) {
              try {
                const hostedRows = await client.from('joint_school_host_applications')
                  .select('*').eq('owner_id', p.id).eq('status', 'approved')
                  .order('updated_at', { ascending: false }).limit(20);
                if (!hostedRows.error) {
                  const row = (hostedRows.data || []).find(x =>
                    x && x.status === 'approved' && x.id &&
                    x.application_data?.joint_school_is_published !== false);
                  if (row) applicationId = String(row.application_id || row.host_application_id || row.id);
                }
              } catch (_) {}
            }
            return applicationId;
          };
          hostedSpaceBtn.addEventListener('click', async event => {
            event.preventDefault();
            if (hostedSpaceBtn.dataset.resolving === '1') return;
            hostedSpaceBtn.dataset.resolving = '1';
            const originalLabel = hostedSpaceBtn.querySelector('.mp-contact-label')?.textContent;
            const label = hostedSpaceBtn.querySelector('.mp-contact-label');
            if (label) label.textContent = 'Opening…';
            try {
              const applicationId = await resolveMemberSpace();
              if (!applicationId) {
                window.jointAlert?.('This member has no published Novus hosted space available to visit yet.');
                return;
              }
              window.location.href = 'classes.html?schoolId=' + encodeURIComponent(applicationId);
            } catch (error) {
              console.warn('Could not resolve member Novus space:', error);
              window.jointAlert?.('Could not open this member’s Novus space. Please try again.');
            } finally {
              delete hostedSpaceBtn.dataset.resolving;
              if (label && document.contains(label)) label.textContent = originalLabel || 'Novus space';
            }
          });
        }
        const profileFollowBtn = document.getElementById('mp-profile-follow');
        const profileFollowLabel = profileFollowBtn?.querySelector('.mp-contact-label');
        let profileIsFollowing = false;
        const followState = await client.from('joint_follows').select('follower_id').eq('follower_id',me.id).eq('followed_user_id',p.id).maybeSingle();
        if (followState.error) console.warn('Could not load profile follow state:',followState.error.message);
        profileIsFollowing = !!followState.data;
        const updateProfileFollowUI = () => { if(profileFollowLabel)profileFollowLabel.textContent=profileIsFollowing?'Following':'Follow'; if(profileFollowBtn){profileFollowBtn.setAttribute('aria-pressed',String(profileIsFollowing));profileFollowBtn.title=profileIsFollowing?'Unfollow member':'Follow member';} };
        updateProfileFollowUI();
        profileFollowBtn?.addEventListener('click',async()=>{
          if(profileFollowBtn.dataset.pending==='1')return;
          profileFollowBtn.dataset.pending='1';profileFollowBtn.disabled=true;
          const previous=profileIsFollowing;profileIsFollowing=!previous;updateProfileFollowUI();
          try{
            if(previous){
              const result=await client.from('joint_follows').delete().eq('follower_id',me.id).eq('followed_user_id',p.id);
              if(result.error)throw result.error;
            }else{
              const result=await client.from('joint_follows').insert({follower_id:me.id,followed_user_id:p.id});
              if(result.error&&result.error.code!=='23505')throw result.error;
            }
            const followerCountNode=$('mp-stats')?.querySelector('[data-follow-list="followers"] strong');
            if(followerCountNode){const current=Number(String(followerCountNode.textContent).replace(/[^0-9]/g,''))||0;followerCountNode.textContent=compactJointCount(Math.max(0,current+(previous?-1:1)));}
            document.querySelectorAll('.mp-post-actions .action[data-action="follow"]').forEach(button=>{button.classList.toggle('selected',profileIsFollowing);const count=button.querySelector('.action-count');if(count)count.textContent=profileIsFollowing?'On':'Follow';button.title=profileIsFollowing?'Unfollow creator':'Follow creator';});
          }catch(e){profileIsFollowing=previous;updateProfileFollowUI();window.jointAlert('Could not update follow: '+e.message);}
          finally{delete profileFollowBtn.dataset.pending;profileFollowBtn.disabled=false;}
        });
      }
      const [followers, following, posts] = await Promise.all([
        client.from('joint_follows').select('follower_id', { count: 'exact', head: true }).eq('followed_user_id', memberId),
        client.from('joint_follows').select('followed_user_id', { count: 'exact', head: true }).eq('follower_id', memberId),
        client.from('joint_posts').select('id,author_id,content,media_urls,created_at').eq('author_id', memberId).order('created_at', { ascending: false }).limit(200)
      ]);
      if (followers.error) throw followers.error; if (following.error) throw following.error; if (posts.error) throw posts.error;
      const followerTotal=Number(followers.count||0);const profileTitle=$('mp-hero').querySelector('h1');if(profileTitle){profileTitle.textContent=p.display_name||'JOINT member';if(followerTotal>=100000){profileTitle.dataset.verified='true';profileTitle.setAttribute('aria-label',(p.display_name||'JOINT member')+' · Verified account')}else{profileTitle.removeAttribute('data-verified')}}$('mp-stats').innerHTML = '<button type="button" class="mp-stat-follow" data-follow-list="followers"><strong>' + compactJointCount(followerTotal) + '</strong><span>Followers</span></button><button type="button" class="mp-stat-follow" data-follow-list="following"><strong>' + compactJointCount(following.count || 0) + '</strong><span>Following</span></button><div class="mp-stat-post-compact"><strong>' + compactJointCount((posts.data || []).length) + '</strong><span>Posts</span></div>'; 
      ensureFollowListStyles();
      $('mp-stats').querySelectorAll('[data-follow-list]').forEach(button => button.addEventListener('click', () => openFollowList(button.dataset.followList, memberId)));
      $('mp-post-heading').textContent = 'Posts & community activity';
      // Record a unique signed-in view for each post shown on this profile, matching the home feed.
      for (const post of (posts.data || [])) { try { const {error:viewError}=await client.from('joint_post_views').insert({post_id:post.id,user_id:me.id}); if(viewError&&viewError.code!=='23505') console.warn('Profile post view was not recorded:',viewError.message); } catch(_){} }
      let profilePosts=(posts.data||[]).slice();
      if(profilePosts.length){try{const boostResult=await client.rpc('joint_get_active_boosted_post_ids',{p_post_ids:profilePosts.map(post=>post.id)});if(!boostResult.error){const activeBoostIds=new Set((boostResult.data||[]).map(item=>String(item.post_id||item)));profilePosts.sort((a,b)=>{const ab=activeBoostIds.has(String(a.id))?1:0,bb=activeBoostIds.has(String(b.id))?1:0;return bb-ab||new Date(b.created_at||0)-new Date(a.created_at||0)})}}catch(boostErr){console.warn('Profile boost ranking unavailable; retaining chronological order:',boostErr?.message||boostErr)}}
      await renderPosts(profilePosts); status('');
    } catch (error) {
      console.error('Member profile load failed:', error);
      $('mp-hero').innerHTML = '<p class="mp-status">Could not load this profile. Please refresh and try again.</p>';
      status(error.message || 'Profile unavailable. Check Supabase profile, post and follow read policies.');
    }
  }
  if (!document.getElementById('joint-media-wait-style')) {
  const style = document.createElement('style'); style.id = 'joint-media-wait-style';
  style.textContent = '@keyframes jointMediaWaitPulse{0%,100%{opacity:.35;transform:scale(.82)}50%{opacity:1;transform:scale(1.18)}}.joint-media-waiting>:not(.joint-media-wait-dot){visibility:hidden!important}';
  document.head.appendChild(style);
}

function jointHoldVideoStageUntilReady(stage, videos) {
  const list = Array.from(videos || []).filter(v => v && v.tagName === 'VIDEO');
  if (!stage || !list.length) return;
  stage.style.position = 'relative';
  stage.style.width = '100%';
  stage.style.maxWidth = '100%';
  stage.style.aspectRatio = '9 / 16';
  stage.style.maxHeight = '82vh';
  stage.style.overflow = 'hidden';
  stage.style.background = '#09070d';
  stage.classList.add('joint-media-waiting');
  list.forEach(video => {
    video.style.setProperty('display', 'block', 'important');
    video.style.setProperty('width', '100%', 'important');
    video.style.setProperty('height', '100%', 'important');
    video.style.setProperty('max-width', '100%', 'important');
    video.style.setProperty('max-height', '100%', 'important');
    video.style.setProperty('object-fit', 'contain', 'important');
    video.style.setProperty('object-position', 'center', 'important');
    video.style.setProperty('aspect-ratio', '9 / 16', 'important');
  });
  const loader = document.createElement('div');
  loader.className = 'joint-media-wait-dot';
  loader.setAttribute('role', 'status');
  loader.setAttribute('aria-label', 'Loading video and post details');
  loader.textContent = '●';
  loader.style.cssText = 'position:absolute;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;color:#8b5ce0;font-size:19px;pointer-events:none;animation:jointMediaWaitPulse 1s ease-in-out infinite;';
  stage.appendChild(loader);
  const ready = list.map(video => new Promise(resolve => {
    if (video.readyState >= 3) { resolve(true); return; }
    let settled = false;
    const finish = ok => { if (settled) return; settled = true; resolve(ok); };
    video.addEventListener('canplay', () => finish(true), { once: true });
    video.addEventListener('error', () => finish(false), { once: true });
    try { video.load(); } catch (_) {}
  }));
  Promise.all(ready).then(results => {
    loader.remove();
    stage.classList.remove('joint-media-waiting');
    if (results.every(Boolean)) {
      list.forEach(video => { if (video.paused) video.play().catch(() => {}); });
    } else {
      const failed = document.createElement('div');
      failed.className = 'joint-media-load-error';
      failed.textContent = 'Video could not be loaded. Please refresh and try again.';
      failed.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;text-align:center;color:#fff;background:#09070d;';
      stage.appendChild(failed);
    }
  });
}

async function renderPosts(posts) {
    const root = $('mp-posts'); root.replaceChildren();
    if (!posts.length) { root.innerHTML = '<div class="mp-empty"><strong>No posts yet</strong><p>When this member shares an update, it will appear here.</p></div>'; return; }
    for (const post of posts) {
      const card = document.createElement('article'); card.className = 'mp-post'; card.dataset.postId = post.id;
      const head = document.createElement('div'); head.className = 'mp-post-head';
      const authorLink = document.createElement('a'); authorLink.className = 'mp-post-author'; authorLink.href = profileUrl(profile.id); authorLink.textContent = profile.display_name || 'JOINT member';
      const avatar = document.createElement('a'); avatar.className = 'mp-post-avatar'; avatar.href = profileUrl(profile.id);
      const avatarInitials = initials(profile.display_name);
      if (profile.avatar_url) {
        const img = document.createElement('img');
        img.className = 'mp-post-avatar-image';
        img.src = profile.avatar_url;
        img.alt = (profile.display_name || 'Member') + ' profile picture';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.onerror = () => { avatar.replaceChildren(); avatar.textContent = avatarInitials; avatar.classList.add('mp-post-avatar-fallback'); };
        avatar.append(img);
      } else {
        avatar.textContent = avatarInitials;
        avatar.classList.add('mp-post-avatar-fallback');
      }
      if(Number(profile?.follower_count||0)>=100000){avatar.classList.add('joint-avatar-verified');const tick=document.createElement('span');tick.className='joint-verified-avatar-tick';tick.textContent='✓';tick.title='Verified · 100k+ followers';tick.setAttribute('aria-label','Verified account');avatar.append(tick)}
      const identity = document.createElement('div'); identity.className = 'mp-post-identity'; identity.style.cssText='flex:1 1 auto;min-width:0;overflow-wrap:anywhere'; identity.append(authorLink);
      const time = document.createElement('time'); time.textContent = post.created_at ? new Date(post.created_at).toLocaleString() : ''; identity.append(time); head.append(avatar, identity);
      if (true) { const wrap=document.createElement('div');wrap.className='mp-post-report-wrap';wrap.style.cssText='position:relative;margin-left:auto;display:flex!important;flex:0 0 42px;width:42px;min-width:42px;visibility:visible;opacity:1;z-index:20';const more=document.createElement('button');more.type='button';more.className='mp-post-menu-simple';more.textContent='⋯';more.style.cssText='display:inline-flex!important;align-items:center;justify-content:center;flex:0 0 42px;width:42px;min-width:42px;height:42px;min-height:42px;visibility:visible;opacity:1;position:relative;z-index:5;border:0!important;outline:0!important;background:transparent!important;box-shadow:none!important;border-radius:0!important;color:#6d6878;font:700 27px/1 system-ui,sans-serif;padding:0;margin:0;cursor:pointer';more.setAttribute('aria-label','Post options');more.dataset.action='post-options';const menu=document.createElement('div');menu.hidden=true;menu.style.cssText='position:absolute;right:0;top:100%;z-index:40;min-width:180px;background:#fff;border:1px solid #e6e0ee;border-radius:12px;padding:7px;box-shadow:0 10px 28px #20133424';['sexual content','violence','scam','misleading'].forEach(reason=>{const item=document.createElement('button');item.type='button';item.textContent=reason;item.style.cssText='display:block;width:100%;text-align:left;padding:10px;border:0;border-radius:8px;background:#fff;color:#292238';item.onclick=async()=>{menu.hidden=true;try{const {data,error}=await client.rpc('joint_submit_report',{p_target_type:'post',p_reason:reason,p_post_id:String(post.id),p_target_user_id:null});if(error)throw error;window.jointAlert(data?.message||'Reported.');if(data?.removed)card.remove()}catch(e){window.jointAlert('Could not submit report: '+e.message)}};menu.append(item)});more.onclick=()=>menu.hidden=!menu.hidden;wrap.append(more,menu);head.append(wrap)}
      card.append(head);
      if (post.content) {
        const body = document.createElement('p');
        body.className = 'mp-post-text mp-post-caption-collapsed';
        body.textContent = post.content;
        body.style.cssText = 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;max-height:3.3em;margin:8px 0 2px;white-space:pre-wrap;overflow-wrap:anywhere';
        card.append(body);
        // Keep long captions, hashtags and URLs compact below the author row;
        // the <> control reveals the complete original text inline.
        if (post.content.length > 115 || post.content.split(/\s+/).length > 18) {
          const captionToggle = document.createElement('button');
          captionToggle.type = 'button';
          captionToggle.className = 'mp-post-caption-toggle';
          captionToggle.textContent = '<>';
          captionToggle.setAttribute('aria-expanded', 'false');
          captionToggle.setAttribute('aria-label', 'Show full caption');
          captionToggle.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;margin:0 0 8px;padding:2px 7px;border:0;background:transparent;color:#7c3aed;font:900 14px/1.3 system-ui,sans-serif;cursor:pointer';
          captionToggle.addEventListener('click', () => {
            const expanded = captionToggle.getAttribute('aria-expanded') === 'true';
            captionToggle.setAttribute('aria-expanded', String(!expanded));
            body.style.display = expanded ? '-webkit-box' : 'block';
            body.style.webkitLineClamp = expanded ? '2' : 'unset';
            body.style.lineClamp = expanded ? '2' : 'unset';
            body.style.maxHeight = expanded ? '3.3em' : 'none';
            body.style.overflow = expanded ? 'hidden' : 'visible';
            body.style.height = 'auto';
            body.style.touchAction = 'pan-y';
            captionToggle.textContent = '<>';
            captionToggle.setAttribute('aria-label', expanded ? 'Show full caption' : 'Collapse caption');
          });
          card.append(captionToggle);
        }
      }
      appendPostLinkButtons(card, post.content || '', post.id);
      const postMediaNodes = [];
      parseMedia(post.media_urls).forEach(item => {
        const url = mediaUrl(item); if (!url) return;
        let media;
        if (isVideo(item, url)) { media = document.createElement('video'); media.controls = false; media.muted = false; media.defaultMuted = false; media.autoplay = true; media.loop = true; media.playsInline = true; media.preload = 'auto'; media.classList.add('joint-autoplay-video'); media.setAttribute('autoplay',''); media.setAttribute('playsinline',''); media.setAttribute('webkit-playsinline','true'); }
        else { media = document.createElement('img'); media.loading = 'lazy'; media.alt = 'Photo shared in this post'; }
        media.className = 'mp-media'; media.src = url;
        media.onerror = () => { const err = document.createElement('p'); err.className = 'mp-media-error'; err.textContent = 'This media could not be displayed. It may be private or unavailable.'; media.replaceWith(err); };
        postMediaNodes.push(media);
        card.append(media);
      });
      const actions = document.createElement('div'); actions.className = 'actions mp-post-actions';
      const makeAction = (icon, label, count = '0') => { const button = document.createElement('button'); button.type = 'button'; button.className = 'action'; button.dataset.action = ({'Like post':'like','Show comments':'comment','Share post':'share','Save post':'save','Unique views':'views'}[label] || ''); button.title = label; button.setAttribute('aria-label', label); const glyph = document.createElement('span'); glyph.className = 'action-icon'; glyph.setAttribute('aria-hidden', 'true'); const svgStart = '<svg xmlns="http://www.w3.org/2000/svg" width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;width:27px;height:27px;flex:0 0 27px;">'; if (icon === 'bookmark') { glyph.innerHTML = svgStart + '<path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.8L6 21z"/></svg>'; } else if (icon === 'views') { glyph.innerHTML = svgStart + '<path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>'; } else if (icon === 'share') { glyph.innerHTML = svgStart + '<path d="M14 9V5l7 7-7 7v-4C7 15 4 17 2 21c0-7 4-12 12-12Z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/></svg>'; } else if (icon === 'sparkle') { glyph.innerHTML = svgStart + '<path d="M12 2.8 14.6 9.4 21.2 12 14.6 14.6 12 21.2 9.4 14.6 2.8 12 9.4 9.4Z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'; } else { glyph.textContent = icon; } const badge = document.createElement('span'); badge.className = 'action-count'; badge.textContent = count; button.append(glyph, badge); actions.append(button); return button; };
      const likeBtn = makeAction('❤️', 'Like post', '…');
      const commentBtn = makeAction('💬', 'Show comments', '…');
      const shareBtn = makeAction('share', 'Share post', '0');
      const saveBtn = makeAction('bookmark', 'Save post', '0');
      const viewsBtn = makeAction('views', 'Unique views', '0'); viewsBtn.disabled = true;
      const followerCountForPosts = document.querySelector('#mp-stats [data-follow-list="followers"] strong')?.textContent || '0';
      const followBtn = makeAction('sparkle', 'Creator followers count (not clickable)', followerCountForPosts); followBtn.dataset.action = 'followers-count'; followBtn.disabled = true; followBtn.removeAttribute('aria-pressed');
      actions.append();
      const hasPostMedia = postMediaNodes.length > 0;
      let mediaStageForLoading = null;
      if (hasPostMedia) {
        // Match the personal-profile media stage for both photos and videos, with identity,
        // caption toggle and transparent engagement controls layered over the media.
        const mediaStage = document.createElement('div');
        mediaStageForLoading = mediaStage;
        mediaStage.className = 'mp-own-media-stage';
        mediaStage.setAttribute('data-post-media-stage', post.id);

        const topOverlay = document.createElement('div');
        topOverlay.className = 'mp-own-media-top';
        const captionToggle = document.createElement('button');
        captionToggle.type = 'button';
        captionToggle.className = 'mp-own-media-caption-toggle';
        captionToggle.textContent = '<>';
        captionToggle.setAttribute('aria-label', 'Show post caption');
        captionToggle.setAttribute('aria-expanded', 'false');
        captionToggle.style.cssText = 'appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;border:0!important;outline:0!important;background:transparent!important;background-color:transparent!important;box-shadow:none!important;filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border-radius:0!important;padding:0;margin:0;text-shadow:none;cursor:pointer';

        const caption = document.createElement('div');
        caption.className = 'mp-own-media-caption';
        caption.hidden = false;
        caption.classList.add('is-collapsed');
        caption.textContent = post.content || 'No caption';
        const postLinks = card.querySelector('.post-link-buttons');
        if (postLinks) caption.appendChild(postLinks);
        captionToggle.addEventListener('click', () => {
          const expanded = caption.classList.contains('is-expanded');
          caption.classList.toggle('is-expanded', !expanded);
          caption.classList.toggle('is-collapsed', expanded);
          caption.hidden = false;
          // Keep the collapsed caption at two lines, but fully release all
          // clamp/height/overflow limits when expanded so the page can scroll.
          caption.style.setProperty('display', 'block', 'important');
          caption.style.setProperty('box-sizing', 'border-box', 'important');
          caption.style.setProperty('min-width', '0', 'important');
          caption.style.setProperty('width', 'auto', 'important');
          caption.style.setProperty('height', expanded ? 'auto' : '2.9em', 'important');
          caption.style.setProperty('max-height', expanded ? 'none' : '2.9em', 'important');
          caption.style.setProperty('overflow', expanded ? 'visible' : 'hidden', 'important');
          caption.style.setProperty('overflow-y', expanded ? 'visible' : 'hidden', 'important');
          caption.style.setProperty('overflow-x', expanded ? 'visible' : 'hidden', 'important');
          caption.style.setProperty('clip-path', expanded ? 'none' : 'inset(0)', 'important');
          caption.style.setProperty('white-space', 'pre-wrap', 'important');
          caption.style.setProperty('overflow-wrap', 'anywhere', 'important');
          caption.style.setProperty('word-break', 'break-word', 'important');
          caption.style.setProperty('-webkit-line-clamp', expanded ? 'unset' : '2', 'important');
          caption.style.setProperty('line-clamp', expanded ? 'unset' : '2', 'important');
          caption.style.setProperty('color', '#fff', 'important');
          caption.style.setProperty('touch-action', 'pan-y', 'important');
          captionToggle.textContent = '<>';
          captionToggle.setAttribute('aria-expanded', String(!expanded));
          captionToggle.setAttribute('aria-label', expanded ? 'Show full post caption' : 'Collapse post caption');
        });

        // Remove the normal card-flow copies before moving their nodes into the
        // media stage. The existing handlers stay attached to the same nodes.
        head.remove();
        const postText = card.querySelector('.mp-post-text');
        if (postText) postText.remove();
        if (postLinks && postLinks.parentNode === card) postLinks.remove();
        postMediaNodes.forEach(node => node.remove());

        // Personal-profile order: avatar, username, caption toggle, then options.
        // Keep the existing report/options handler intact while moving it to the far right.
        const postOptions = head.querySelector('.mp-post-report-wrap');
        if (postOptions) postOptions.remove();
        const postTime = head.querySelector('time');
        if (postTime) postTime.remove();
        head.style.setProperty('display','contents','important');
        identity.style.setProperty('display','contents','important');
        avatar.style.setProperty('flex','0 0 34px','important');
        avatar.style.setProperty('width','34px','important');
        avatar.style.setProperty('height','34px','important');
        authorLink.style.setProperty('display','inline-flex','important');
        authorLink.style.setProperty('flex','0 0 auto','important');
        authorLink.style.setProperty('width','max-content','important');
        authorLink.style.setProperty('max-width','none','important');
        authorLink.style.setProperty('white-space','nowrap','important');
        authorLink.style.setProperty('overflow-wrap','normal','important');
        topOverlay.style.setProperty('display','flex','important');
        topOverlay.style.setProperty('flex-direction','row','important');
        topOverlay.style.setProperty('align-items','center','important');
        topOverlay.style.setProperty('flex-wrap','nowrap','important');
        topOverlay.append(head, captionToggle);
        if (postOptions) topOverlay.appendChild(postOptions);
        mediaStage.append(...postMediaNodes, topOverlay, caption);
        const bottomOverlay = document.createElement('div');
        bottomOverlay.className = 'mp-own-media-bottom';
        bottomOverlay.style.setProperty('position','absolute','important');
        bottomOverlay.style.setProperty('left','auto','important');
        bottomOverlay.style.setProperty('right','20px','important');
        bottomOverlay.style.setProperty('bottom','76px','important');
        bottomOverlay.style.setProperty('width','auto','important');
        bottomOverlay.style.setProperty('max-width','calc(100% - 40px)','important');
        bottomOverlay.style.setProperty('z-index','35','important');
        bottomOverlay.style.setProperty('display','block','important');
        bottomOverlay.style.setProperty('visibility','visible','important');
        bottomOverlay.style.setProperty('opacity','1','important');
        bottomOverlay.style.setProperty('pointer-events','none','important');
        actions.style.setProperty('display','flex','important');
        actions.style.setProperty('flex-direction','column','important');
        actions.style.setProperty('align-items','center','important');
        actions.style.setProperty('justify-content','flex-end','important');
        actions.style.setProperty('gap','8px','important');
        actions.style.setProperty('width','auto','important');
        actions.style.setProperty('margin','0','important');
        actions.style.setProperty('padding','0','important');
        actions.style.setProperty('visibility','visible','important');
        actions.style.setProperty('opacity','1','important');
        actions.querySelectorAll('.action').forEach(button => {
          button.style.setProperty('display','flex','important');
          button.style.setProperty('visibility','visible','important');
          button.style.setProperty('opacity','1','important');
          button.style.setProperty('pointer-events','auto','important');
          button.style.setProperty('color','#fff','important');
          button.style.setProperty('flex-direction','column','important');
          button.style.setProperty('align-items','center','important');
          button.style.setProperty('justify-content','center','important');
          button.style.setProperty('width','34px','important');
          button.style.setProperty('min-width','34px','important');
          button.style.setProperty('height','38px','important');
          button.style.setProperty('min-height','38px','important');
          button.style.setProperty('padding','0','important');
          button.style.setProperty('margin','0','important');
          button.style.setProperty('background','transparent','important');
          button.style.setProperty('border','0','important');
          button.style.setProperty('border-radius','0','important');
          button.style.setProperty('box-shadow','none','important');
        });
        bottomOverlay.appendChild(actions);
        mediaStage.appendChild(bottomOverlay);
        card.appendChild(mediaStage);
      } else {
        card.append(actions);
      }
      const commentPanel = document.createElement('section'); commentPanel.className = 'mp-comment-panel'; commentPanel.hidden = true; commentPanel.style.cssText='display:none;flex-direction:column;max-height:none;min-height:0;overflow:visible;width:100%;box-sizing:border-box';
      const commentList = document.createElement('div'); commentList.style.cssText='display:flex;flex:1 1 auto;flex-direction:column;align-items:stretch;gap:5px;min-height:0;max-height:none;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:6px 1px 5px;scroll-padding-top:10px;width:100%;box-sizing:border-box'; commentList.className = 'mp-comment-list';
      // Use the same fixed bottom comment sheet as the personal profile.
      const sheetHandle=document.createElement('div');sheetHandle.className='mp-comment-sheet-handle';sheetHandle.setAttribute('aria-hidden','true');
      const sheetTitle=document.createElement('div');sheetTitle.className='mp-comment-sheet-title';sheetTitle.textContent='Comments';
      const commentForm = document.createElement('form'); commentForm.className = 'mp-comment-form'; commentForm.style.cssText = 'position:relative;bottom:auto;z-index:1;display:flex;flex-wrap:nowrap;align-items:center;gap:8px;width:100%;max-width:100%;min-width:0;box-sizing:border-box;flex:0 0 auto;background:#fff;padding:9px 0 calc(9px + env(safe-area-inset-bottom));border-top:1px solid #eee7f5';
      const composerAvatar=document.createElement('span');composerAvatar.className='mp-comment-composer-avatar';composerAvatar.textContent='U';composerAvatar.style.cssText='display:flex;align-items:center;justify-content:center;flex:0 0 40px;width:40px;height:40px;border:2px solid #6738d1;border-radius:50%;overflow:hidden;background:#f1e8ff;color:#6738d1;font-weight:900';
      const loadComposerAvatar=async()=>{try{const {data}=await client.auth.getUser();const uid=data?.user?.id;if(!uid)return;const {data:profile}=await client.from('joint_profiles').select('avatar_url').eq('id',uid).maybeSingle();if(profile?.avatar_url){const im=document.createElement('img');im.src=profile.avatar_url;im.alt='Your profile picture';im.style.cssText='width:100%;height:100%;object-fit:cover;border-radius:50%';im.onerror=()=>im.remove();composerAvatar.textContent='';composerAvatar.append(im)}}catch(e){console.warn('Comment composer avatar unavailable:',e.message)}};
      const input = document.createElement('textarea'); commentForm.addEventListener('input',()=>{const mention=commentForm.dataset.replyMention;if(commentForm.dataset.replyParent&&mention&&!input.value.includes(mention)){delete commentForm.dataset.replyParent;delete commentForm.dataset.replyMention;input.placeholder='Write a comment…';}}); input.rows = 1; input.maxLength = 1000; input.placeholder = 'Write a comment…'; input.setAttribute('aria-label', 'Write a comment'); input.required = false; input.style.cssText = 'display:block;width:100%;min-width:0;min-height:30px;max-height:58px;box-sizing:border-box;padding:4px 4px;border:0;outline:0;resize:none;overflow-y:auto;background:transparent;font:inherit;color:inherit';
      const send = document.createElement('button'); send.type = 'submit'; send.className = 'mp-comment-send-button'; send.innerHTML = '<svg class="mp-comment-send-glyph" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M2.2 21.2 23 12 2.2 2.8 2 10l14.4 2L2 14z" fill="#fff"/></svg>'; send.setAttribute('aria-label','Post comment'); send.style.cssText='display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;gap:0!important;flex:0 0 40px!important;width:40px!important;min-width:40px!important;max-width:40px!important;height:40px!important;min-height:40px!important;max-height:40px!important;box-sizing:border-box!important;border:0!important;border-radius:50%!important;outline:0!important;background:#6738d1!important;background-color:#6738d1!important;color:#fff!important;font-size:0!important;line-height:1!important;cursor:pointer!important;padding:0!important;box-shadow:none!important;opacity:1!important;visibility:visible!important;overflow:hidden!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important'; const sendFixStyle=document.createElement('style');sendFixStyle.textContent='.mp-comment-panel .mp-comment-form button.mp-comment-send-button,.mp-comment-panel form.mp-comment-form button.mp-comment-send-button{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;flex:0 0 40px!important;width:40px!important;min-width:40px!important;max-width:40px!important;height:40px!important;min-height:40px!important;max-height:40px!important;padding:0!important;border:0!important;outline:0!important;border-radius:50%!important;background:#6738d1!important;background-color:#6738d1!important;color:#fff!important;box-shadow:none!important;opacity:1!important;visibility:visible!important;overflow:hidden!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}.mp-comment-panel .mp-comment-form button.mp-comment-send-button svg.mp-comment-send-glyph{display:block!important;flex:0 0 24px!important;width:24px!important;height:24px!important;min-width:24px!important;max-width:24px!important;min-height:24px!important;max-height:24px!important;margin:0!important;padding:0!important;background:transparent!important;fill:#fff!important;stroke:none!important;opacity:1!important;visibility:visible!important}.mp-comment-panel .mp-comment-form button.mp-comment-send-button svg.mp-comment-send-glyph path{fill:#fff!important;stroke:none!important}';document.head.appendChild(sendFixStyle);commentForm.append(composerAvatar,input,send);void loadComposerAvatar(); commentPanel.append(sheetTitle,sheetHandle,commentList,commentForm); card.append(commentPanel); root.append(card);
      let commentBackdrop=null,commentPanelPlaceholder=null;
      const closeMemberCommentSheet=()=>{commentPanel.hidden=true;commentPanel.style.display='none';commentPanel.classList.remove('mp-comment-sheet-open');commentBackdrop?.remove();commentBackdrop=null;document.body.classList.remove('mp-comment-sheet-lock');document.documentElement.classList.remove('mp-comment-sheet-lock');if(commentPanelPlaceholder?.parentNode){commentPanelPlaceholder.parentNode.insertBefore(commentPanel,commentPanelPlaceholder);commentPanelPlaceholder.remove();commentPanelPlaceholder=null;}};
      const openMemberCommentSheet=async()=>{if(!commentPanelPlaceholder){commentPanelPlaceholder=document.createComment('member profile comment sheet position');commentPanel.parentNode.insertBefore(commentPanelPlaceholder,commentPanel);}commentPanel.hidden=false;commentPanel.style.display='flex';commentPanel.classList.add('mp-comment-sheet-open');document.body.appendChild(commentPanel);if(!commentBackdrop){commentBackdrop=document.createElement('div');commentBackdrop.className='mp-comment-sheet-backdrop';commentBackdrop.addEventListener('click',closeMemberCommentSheet);document.body.appendChild(commentBackdrop);}document.body.classList.add('mp-comment-sheet-lock');document.documentElement.classList.add('mp-comment-sheet-lock');await loadComments();};
      let sheetTouchStartY=0;sheetHandle.addEventListener('touchstart',e=>{sheetTouchStartY=e.touches[0]?.clientY||0},{passive:true});sheetHandle.addEventListener('touchend',e=>{const endY=e.changedTouches[0]?.clientY||0;if(endY-sheetTouchStartY>65)closeMemberCommentSheet()},{passive:true});
      // Profile pages previously recorded ordinary post views but never sent paid boost events.
      // Track a qualified visible impression and a separate 50%-visible view for non-owners.
      observeProfileBoostCard(card, post.id);
      async function refreshCounts() {
        const [likes, comments, mine, saves, mySave, follows, myFollow, postViews, postShares] = await Promise.all([
          client.from('joint_likes').select('id', { count: 'exact', head: true }).eq('post_id', post.id),
          client.from('joint_comments').select('id', { count: 'exact', head: true }).eq('post_id', post.id).is('parent_comment_id', null),
          client.from('joint_likes').select('id').eq('post_id', post.id).eq('user_id', me.id).maybeSingle(),
          client.from('joint_saves').select('id', { count: 'exact', head: true }).eq('post_id', post.id),
          client.from('joint_saves').select('id').eq('post_id', post.id).eq('user_id', me.id).maybeSingle(),
          client.from('joint_follows').select('follower_id', { count: 'exact', head: true }).eq('followed_user_id', profile.id),
          client.from('joint_follows').select('follower_id').eq('follower_id', me.id).eq('followed_user_id', profile.id).maybeSingle(),
          client.from('joint_post_views').select('user_id',{count:'exact',head:true}).eq('post_id',post.id),
          client.from('joint_post_shares').select('user_id',{count:'exact',head:true}).eq('post_id',post.id)
        ]);
        likeBtn.querySelector('.action-icon').textContent = '❤️'; likeBtn.querySelector('.action-count').textContent = compact(likes.count || 0); likeBtn.title = mine.data ? 'Unlike post' : 'Like post'; likeBtn.setAttribute('aria-label', likeBtn.title);
        likeBtn.classList.toggle('selected', !!mine.data); commentBtn.querySelector('.action-count').textContent = compact(comments.count || 0); commentBtn.title = 'Show comments';
        saveBtn.querySelector('.action-count').textContent = compact(saves.count || 0); saveBtn.classList.toggle('selected', !!mySave.data); saveBtn.title = mySave.data ? 'Remove saved post' : 'Save post';
        followBtn.querySelector('.action-count').textContent = profile.id === me.id ? 'On' : (myFollow.data ? 'On' : 'Follow'); followBtn.classList.toggle('selected', !!myFollow.data); followBtn.title = myFollow.data ? 'Unfollow creator' : 'Follow creator';
        viewsBtn.querySelector('.action-count').textContent=compact(postViews.count||0);
        shareBtn.querySelector('.action-count').textContent=compact(postShares.count||0);
      }
      likeBtn.addEventListener('click', async () => {
        if(likeBtn.dataset.pending==='1')return;likeBtn.dataset.pending='1';
        try {
          const { data: existing, error } = await client.from('joint_likes').select('id').eq('post_id', post.id).eq('user_id', me.id).maybeSingle();
          if (error) throw error;
          let duplicateInsert=false;
          if(existing){
            const result=await client.from('joint_likes').delete().eq('id',existing.id);
            if(result.error)throw result.error;
          }else{
            const result=await client.from('joint_likes').insert({post_id:post.id,user_id:me.id});
            if(result.error?.code==='23505')duplicateInsert=true;
            else if(result.error)throw result.error;
            if(!result.error)void trackProfileBoostEvent(post.id,'click','member_profile_reaction');
          }
          const [mine,total]=await Promise.all([
            client.from('joint_likes').select('id').eq('post_id',post.id).eq('user_id',me.id).maybeSingle(),
            client.from('joint_likes').select('id',{count:'exact',head:true}).eq('post_id',post.id)
          ]);
          if(mine.error)throw mine.error;if(total.error)throw total.error;
          likeBtn.querySelector('.action-count').textContent=compact(total.count||0);
          likeBtn.classList.toggle('selected',!!mine.data);likeBtn.title=mine.data?'Unlike post':'Like post';likeBtn.setAttribute('aria-label',likeBtn.title);
        } catch (e) { window.jointAlert('Could not update your like: ' + e.message); } finally { delete likeBtn.dataset.pending; }
      });
      saveBtn.addEventListener('click', async () => {
        if(saveBtn.dataset.pending==='1')return;saveBtn.dataset.pending='1';saveBtn.disabled=true;
        try {
          const { data: existing, error } = await client.from('joint_saves').select('id').eq('post_id', post.id).eq('user_id', me.id).limit(1).maybeSingle();
          if (error) throw error;
          if (existing) {
            const removed = await client.from('joint_saves').delete().eq('post_id', post.id).eq('user_id', me.id);
            if (removed.error) throw removed.error;
          } else {
            // The unique (post_id,user_id) constraint makes this safe if another
            // tab/device saves the same post at the same time.
            const added = await client.from('joint_saves').upsert({post_id:post.id,user_id:me.id},{onConflict:'post_id,user_id',ignoreDuplicates:true});
            if (added.error && added.error.code !== '23505') throw added.error;
          }
          const [mine,total] = await Promise.all([
            client.from('joint_saves').select('id').eq('post_id',post.id).eq('user_id',me.id).limit(1).maybeSingle(),
            client.from('joint_saves').select('id',{count:'exact',head:true}).eq('post_id',post.id)
          ]);
          if(mine.error)throw mine.error;if(total.error)throw total.error;
          const isSaved=!!mine.data;saveBtn.querySelector('.action-count').textContent=compact(total.count||0);saveBtn.classList.toggle('selected',isSaved);saveBtn.title=isSaved?'Remove saved post':'Save post';saveBtn.setAttribute('aria-label',saveBtn.title);
        } catch (e) { window.jointAlert('Could not update saved post: ' + e.message); }
        finally { saveBtn.disabled=false;delete saveBtn.dataset.pending; }
      });
      followBtn.addEventListener('click', async () => {
        if (profile.id === me.id) return;
        if (followBtn.dataset.pending === '1') return;

        // Reflect the intended state immediately, then persist it. If the
        // database rejects the change, restore the previous UI state.
        const wasFollowing = followBtn.classList.contains('selected');
        const setFollowUI = (isFollowing, adjustCount) => {
          document.querySelectorAll('.mp-post-actions .action[data-action="follow"]').forEach(button => {
            button.classList.toggle('selected', isFollowing);
            button.querySelector('.action-count').textContent = isFollowing ? 'On' : 'Follow';
            button.title = isFollowing ? 'Unfollow creator' : 'Follow creator';
            button.setAttribute('aria-label', button.title);
          });
          const followerCount = document.querySelector('#mp-stats [data-follow-list="followers"] strong');
          if (followerCount && adjustCount) {
            const current = Number(String(followerCount.textContent).replace(/[^0-9]/g, '')) || 0;
            followerCount.textContent = compactJointCount(Math.max(0, current + (isFollowing ? 1 : -1)));
          }
        };

        const followButtons = [...document.querySelectorAll('.mp-post-actions .action[data-action="follow"]')];
        followButtons.forEach(button => { button.dataset.pending = '1'; });
        setFollowUI(!wasFollowing, true);
        try {
          if (wasFollowing) {
            const result = await client.from('joint_follows').delete()
              .eq('follower_id', me.id).eq('followed_user_id', profile.id);
            if (result.error) throw result.error;
          } else {
            const result = await client.from('joint_follows').insert({
              follower_id: me.id, followed_user_id: profile.id
            });
            if (result.error && result.error.code !== '23505') throw result.error;
          }
        } catch (e) {
          setFollowUI(wasFollowing, true);
          window.jointAlert('Could not update follow: ' + e.message);
        } finally {
          followButtons.forEach(button => { delete button.dataset.pending; });
        }
      });
      let mpCommentLoadSequence=0;
      async function loadComments(focusCommentId=null) {
        const loadSequence=++mpCommentLoadSequence;
        try {
          let data=null,error=null;
          // A just-inserted row can take a moment to become visible to a fresh read.
          for(let attempt=0;attempt<(focusCommentId?4:1);attempt++){
            const result=await client.from('joint_comments').select('id,user_id,content,created_at,parent_comment_id').eq('post_id',post.id).order('created_at',{ascending:true}).order('id',{ascending:true});data=result.data;error=result.error;if(error)throw error;
            if(!focusCommentId||(data||[]).some(c=>String(c.id)===String(focusCommentId)))break;
            if(attempt<3)await new Promise(resolve=>setTimeout(resolve,250));
          }
          if(loadSequence!==mpCommentLoadSequence)return;
          commentList.replaceChildren();
          if (!data?.length) { const empty = document.createElement('p'); empty.className = 'mp-muted'; empty.textContent = 'No comments yet. Start the conversation.'; commentList.append(empty); return; }
          const ids = [...new Set((data||[]).map(c => c.user_id).filter(Boolean))]; let names = {};
          if (ids.length) { const res = await client.from('joint_profiles').select('id,display_name,username,avatar_url').in('id', ids); if (!res.error) (res.data || []).forEach(p => names[p.id] = p); }
          const byParent = new Map(); (data||[]).forEach(c => { const key = c.parent_comment_id || null; if (!byParent.has(key)) byParent.set(key, []); byParent.get(key).push(c); }); const rankComments = list => list.sort((a,b) => ((Date.parse(a.created_at||0)||0)-(Date.parse(b.created_at||0)||0)) || String(a.id).localeCompare(String(b.id)));  for (const list of byParent.values()) rankComments(list);
          if(focusCommentId){const target=(data||[]).find(c=>String(c.id)===String(focusCommentId));if(target){let root=target;while(root.parent_comment_id){const parent=(data||[]).find(c=>String(c.id)===String(root.parent_comment_id));if(!parent)break;root=parent;}if(root&&root.id) (window.__jointOpenReplyThreads||(window.__jointOpenReplyThreads=new Set())).add('profile:'+String(post.id)+':'+String(root.id));}}
          const renderComment = (c, depth = 0, container = commentList, threadRootId = null) => { const person = names[c.user_id] || {}; const display = person.display_name || 'JOINT member'; const item = document.createElement('div'); item.className = depth===0?'mp-comment':'mp-comment mp-comment-reply'; item.dataset.commentId=String(c.id); item.id='mp-comment-'+String(c.id); item.style.cssText = `box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin:0;background:${depth===0?'#d9c9f2':'#f2eafa'};border:${depth===0?'1px solid #bda5e5':'1px solid #e4d7f3'};border-radius:${depth===0?'12px':'8px'};padding:10px;overflow-wrap:anywhere;word-break:break-word;overflow:visible`; const head = document.createElement('div'); head.style.cssText = 'display:flex;align-items:center;gap:9px;width:100%;min-width:0;flex-wrap:wrap;overflow:visible'; const avatar = document.createElement('a'); avatar.href = profileUrl(c.user_id); avatar.style.cssText = 'width:40px;height:40px;min-width:40px;min-height:40px;flex:0 0 40px;box-sizing:border-box;border:2px solid #6738d1;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#eee5ff;color:#5424b5;text-decoration:none;font-size:.78rem;font-weight:800;box-shadow:0 0 0 2px #eee4ff'; avatar.textContent = initials(display); if (person.avatar_url) { const img = document.createElement('img'); img.src = person.avatar_url; img.alt = display + ' profile picture'; img.style.cssText = 'display:block;width:100%;height:100%;min-width:100%;min-height:100%;max-width:none;max-height:none;object-fit:cover;object-position:center;border:0;border-radius:50%;margin:0;padding:0;box-sizing:border-box'; img.onerror = () => { img.remove(); avatar.textContent = initials(display); }; avatar.textContent = ''; avatar.append(img); } const who = document.createElement('a'); who.href = profileUrl(c.user_id); who.textContent = display; who.style.cssText = 'font-weight:800;color:inherit;text-decoration:none;display:block;flex:1 1 120px;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere;word-break:break-word;line-height:1.35'; head.append(avatar, who);
              const commentMore=document.createElement('button');commentMore.type='button';commentMore.className='mp-comment-more';commentMore.textContent='•••';commentMore.setAttribute('aria-label','Comment reactions and options');commentMore.style.cssText='display:inline-flex;align-items:center;justify-content:center;flex:0 0 32px;width:32px;height:32px;margin-left:auto;border:0;background:transparent;color:#24153f;font-size:20px;font-weight:900;letter-spacing:1px;line-height:1;cursor:pointer;padding:0';head.appendChild(commentMore);
              const giftPrefix='JOINT_GIFT_CARD::';const rawComment=String(c.content||'');let text;if(rawComment.startsWith(giftPrefix)){let gift=null;try{gift=JSON.parse(rawComment.slice(giftPrefix.length))}catch(e){}const giftWrap=document.createElement('div');giftWrap.className='joint-gift-comment-card';giftWrap.style.cssText='display:flex;flex-direction:column;align-items:flex-start;gap:5px;width:100%;max-width:100%;min-width:0;margin:6px 0;box-sizing:border-box;background:transparent;border:0;padding:0;overflow:visible';if(gift?.caption){const caption=document.createElement('p');caption.textContent=gift.caption;caption.style.cssText='margin:0;width:100%;white-space:pre-wrap;overflow-wrap:anywhere;color:inherit;font-size:1rem;line-height:1.5';giftWrap.append(caption)}if(gift?.emoji){const sticker=document.createElement('span');sticker.textContent=gift.emoji;if(gift.kind==='animated')sticker.className='joint-comment-animated-emoji joint-animated-sticker';sticker.style.cssText='display:block;width:100px;height:100px;line-height:100px;text-align:center;font-size:68px;flex:0 0 100px;cursor:zoom-in;touch-action:manipulation';giftWrap.append(sticker)}const giftDiamondValue=Number(gift?.diamonds??gift?.diamond_value??gift?.diamondValue??gift?.gift_diamonds??gift?.diamond_amount??gift?.amount_diamonds??gift?.amount??gift?.value??0);if(giftDiamondValue>0){const price=document.createElement('small');price.className='joint-comment-gift-diamond-value';price.textContent=giftDiamondValue.toLocaleString()+' 💎';price.style.cssText='display:block!important;position:static!important;margin:0 0 2px!important;padding:0!important;font-size:13px!important;line-height:1.4!important;font-weight:900!important;color:#6938d1!important;visibility:visible!important;opacity:1!important';giftWrap.append(price)}if(gift?.media_url){
 const stickerUrl=String(gift.media_url||'');
 const stickerMime=String(gift.media_type||'').toLowerCase();
 const stickerIsVideo=stickerMime.startsWith('video/')||/\.(mp4|webm|mov|m4v|ogv|mpeg|mpg)(?:[?#]|$)/i.test(stickerUrl);
 const media=document.createElement(stickerIsVideo?'video':'img');
 media.className='jconv-sticker-message room-sticker-message comment-sticker joint-comment-sticker-media';
 media.dataset.jointCommentSticker='1';
 if(stickerIsVideo){
   media.muted=true;media.defaultMuted=true;media.loop=true;media.autoplay=true;media.playsInline=true;media.controls=false;
   media.preload='auto';media.disablePictureInPicture=true;media.disableRemotePlayback=true;
   media.setAttribute('muted','');media.setAttribute('autoplay','');media.setAttribute('loop','');
   media.setAttribute('playsinline','');media.setAttribute('webkit-playsinline','');
   media.setAttribute('controlslist','nodownload noplaybackrate nofullscreen');
 }else{
   media.alt=gift.name||'Comment sticker';
   media.loading='lazy';
   media.decoding='async';
 }
 media.style.cssText='display:block!important;width:100px!important;height:100px!important;min-width:100px!important;min-height:100px!important;max-width:100px!important;max-height:100px!important;aspect-ratio:1/1!important;box-sizing:border-box!important;object-fit:contain!important;object-position:center center!important;border:0!important;border-radius:8px!important;padding:0!important;margin:2px 0!important;flex:0 0 100px!important;background:transparent!important;transform:none!important;cursor:zoom-in;touch-action:manipulation';
 if(stickerIsVideo){
   // Mobile browsers can miss autoplay when the source is assigned before the
   // media node is attached. Register readiness handlers first, then load and
   // retry muted inline playback after insertion and whenever data is ready.
   const tryPlayCommentSticker=()=>{
     if(!media.isConnected)return;
     media.muted=true;media.defaultMuted=true;media.playsInline=true;media.loop=true;
     if(media.readyState>=2||!media.paused)media.play().catch(()=>{});
     else media.play().catch(()=>{});
   };
   media.addEventListener('loadedmetadata',tryPlayCommentSticker);
   media.addEventListener('loadeddata',tryPlayCommentSticker);
   media.addEventListener('canplay',tryPlayCommentSticker);
   media.addEventListener('playing',()=>{media.dataset.jointStickerPlaying='1'});
   media.addEventListener('pause',()=>{if(media.isConnected&&!media.ended)tryPlayCommentSticker()});
   media.addEventListener('error',()=>{media.dataset.jointStickerPlaybackError='1'});
 }
 media.src=stickerUrl;
 giftWrap.appendChild(media);
 if(stickerIsVideo){
   // Match the working social.js sticker behavior: prevent shared video controls
   // from wrapping comment stickers in a landscape player and keep inline playback.
   const normalizeMemberCommentSticker=()=>{
     if(!media.isConnected)return;
     const player=media.closest('.joint-video-player');
     if(player&&player.parentNode){player.parentNode.insertBefore(media,player);player.remove();}
     media.controls=false;media.removeAttribute('controls');
     media.muted=true;media.defaultMuted=true;media.loop=true;media.playsInline=true;
     media.setAttribute('muted','');media.setAttribute('autoplay','');media.setAttribute('loop','');
     media.setAttribute('playsinline','');media.setAttribute('webkit-playsinline','');
     media.style.setProperty('display','block','important');
     media.style.setProperty('position','static','important');
     media.style.setProperty('width','100px','important');media.style.setProperty('height','100px','important');
     media.style.setProperty('min-width','100px','important');media.style.setProperty('min-height','100px','important');
     media.style.setProperty('max-width','100px','important');media.style.setProperty('max-height','100px','important');
     media.style.setProperty('aspect-ratio','1 / 1','important');
     media.style.setProperty('object-fit','cover','important');media.style.setProperty('object-position','center','important');
     media.style.setProperty('background','transparent','important');media.style.setProperty('border','0','important');
     media.style.setProperty('border-radius','8px','important');media.style.setProperty('margin','2px 0','important');
     media.style.setProperty('padding','0','important');media.style.setProperty('flex','0 0 100px','important');
     media.style.setProperty('transform','none','important');
   };
   normalizeMemberCommentSticker();
   // The shared video controls script may initialize after this comment is rendered.
   // Watch this sticker's wrapper only, undo the wrapper if added, and retry autoplay.
   const stickerObserver=new MutationObserver(()=>{
     if(!media.isConnected){stickerObserver.disconnect();return;}
     normalizeMemberCommentSticker();
   });
   stickerObserver.observe(giftWrap,{childList:true,subtree:true});
   const retryMemberStickerPlayback=()=>{
     normalizeMemberCommentSticker();
     if(media.isConnected&&media.paused)media.play().catch(()=>{});
   };
   media.addEventListener('loadedmetadata',retryMemberStickerPlayback);
   media.addEventListener('loadeddata',retryMemberStickerPlayback);
   media.addEventListener('canplay',retryMemberStickerPlayback);
   media.addEventListener('playing',normalizeMemberCommentSticker);
   media.addEventListener('emptied',normalizeMemberCommentSticker);
   try{media.load();media.play().catch(()=>{});}catch(e){}
 }
}text=giftWrap}else{text=document.createElement('p');text.textContent=rawComment;text.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0'} item.append(head, text); const reactionWrap=document.createElement('div');reactionWrap.className='joint-comment-reaction-row';reactionWrap.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:7px 0';
              const addReact=document.createElement('button');addReact.type='button';addReact.textContent='+';addReact.setAttribute('aria-label','React to comment');addReact.style.cssText='border:0;background:#f0e8ff;color:#5424b5;border-radius:50%;width:38px;height:38px;font-weight:900;font-size:1.25rem;cursor:pointer';
              const picker=document.createElement('div');picker.className='joint-comment-reaction-picker';picker.hidden=true;picker.style.cssText='display:none;flex-wrap:nowrap;align-items:center;justify-content:center;gap:4px;width:max-content;max-width:calc(100vw - 20px);padding:4px 6px;margin:2px 0;background:#fff;border:1px solid #e4d8f5;border-radius:999px;box-shadow:0 3px 12px rgba(48,28,82,.12)';
              const emojis=['❤️','👍','😂','😡'];
              // Keep reaction counts in their own area so they can be painted immediately
              // without waiting for a database read or moving the + button/picker.
              const reactionCounts=new Map();const reactionBadges=new Map();const pendingReactionEmojis=new Set();let reactionReadVersion=0;
              const reactionCountArea=document.createElement('div');reactionCountArea.className='mp-comment-reaction-counts';reactionCountArea.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:8px';
              const paintReaction=(emoji)=>{const count=Number(reactionCounts.get(emoji)||0);let badge=reactionBadges.get(emoji);if(count<=0){if(badge)badge.remove();reactionBadges.delete(emoji);return}if(!badge){badge=document.createElement('span');badge.className='mp-comment-reaction-count';badge.style.cssText='display:inline-flex;align-items:center;font-size:1.1rem;font-weight:700;line-height:1.4';reactionBadges.set(emoji,badge);reactionCountArea.appendChild(badge)}badge.textContent=emoji+' '+count;badge.setAttribute('aria-label',emoji+' '+count+' reactions')};
              const applyReactionRows=(rows)=>{const allowed=new Set(emojis),seen=new Set(),counts=new Map();(rows||[]).forEach(r=>{if(!allowed.has(r.emoji))return;const key=String(r.user_id||'')+'|'+r.emoji;if(seen.has(key))return;seen.add(key);counts.set(r.emoji,(counts.get(r.emoji)||0)+1)});reactionCounts.clear();counts.forEach((count,emoji)=>reactionCounts.set(emoji,count));for(const emoji of new Set([...reactionBadges.keys(),...emojis]))paintReaction(emoji)};
              const drawReactions=async()=>{const version=++reactionReadVersion;try{const {data,error}=await client.from('joint_comment_reactions').select('emoji,user_id').eq('context_type','post').eq('context_id',String(post.id)).eq('comment_id',String(c.id));if(error)throw error;if(version!==reactionReadVersion)return;applyReactionRows(data)}catch(e){console.warn('Member profile comment reactions unavailable:',e.message)}};
              emojis.forEach(emoji=>{const b=document.createElement('button');b.type='button';b.textContent=emoji;b.setAttribute('aria-label','React '+emoji);b.style.cssText='display:inline-flex;align-items:center;justify-content:center;border:0;background:#f5efff;border-radius:50%;width:28px;height:28px;min-width:28px;padding:0;font-size:17px;line-height:1;cursor:pointer;touch-action:manipulation';b.onclick=async()=>{if(pendingReactionEmojis.has(emoji))return;pendingReactionEmojis.add(emoji);const previousCount=Number(reactionCounts.get(emoji)||0);reactionCounts.set(emoji,previousCount+1);++reactionReadVersion;paintReaction(emoji);hideReactionPicker();try{const {data:authData,error:authError}=await client.auth.getUser();if(authError)throw authError;const user=authData?.user;if(!user)throw new Error('Please sign in to react.');const {error}=await client.from('joint_comment_reactions').insert({context_type:'post',context_id:String(post.id),comment_id:String(c.id),user_id:user.id,emoji});if(error&&error.code==='23505'){// Existing unique reaction: retain instant UI and reconcile with persisted rows.
                  const version=++reactionReadVersion;let rows=null;for(let attempt=0;attempt<3;attempt++){const result=await client.from('joint_comment_reactions').select('emoji,user_id').eq('context_type','post').eq('context_id',String(post.id)).eq('comment_id',String(c.id));if(result.error)throw result.error;rows=result.data||[];if(rows.some(r=>r.emoji===emoji))break;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250))}if(version===reactionReadVersion)applyReactionRows(rows);return}if(error)throw error;// Do not refetch after a successful insert: reads can briefly lag the write.
                }catch(e){reactionCounts.set(emoji,previousCount);paintReaction(emoji);window.jointAlert('Could not save reaction: '+(e?.message||String(e)))}finally{pendingReactionEmojis.delete(emoji)}};picker.appendChild(b)});
              let jointPressTimer=null,jointPressFired=false,jointPressStartX=0,jointPressStartY=0;
              const hideReactionPicker=()=>{picker.hidden=true;picker.style.setProperty('display','none','important');picker.style.position='';picker.style.left='';picker.style.top='';picker.style.zIndex='';if(picker.parentNode===document.body)reactionWrap.appendChild(picker)};
              const showReactionPicker=()=>{document.querySelectorAll('.joint-comment-reaction-picker').forEach(other=>{if(other!==picker){other.hidden=true;other.style.setProperty('display','none','important')}});if(picker.parentNode!==document.body)document.body.appendChild(picker);picker.hidden=false;picker.style.setProperty('display','flex','important');picker.style.cssText+=';position:fixed!important;z-index:2147483500!important;visibility:visible!important;pointer-events:auto!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:center!important;gap:5px!important;width:max-content!important;max-width:calc(100vw - 20px)!important;padding:6px 8px!important;margin:0!important;background:#fff!important;border:1px solid #d9c9f0!important;border-radius:999px!important;box-shadow:0 6px 24px rgba(25,12,45,.24)!important';const rect=item.getBoundingClientRect();const width=Math.min(picker.offsetWidth||164,window.innerWidth-20);const left=Math.max(10,Math.min(window.innerWidth-width-10,rect.left+(rect.width-width)/2));const h=46;const top=rect.top>=h+12?rect.top-h-8:Math.min(window.innerHeight-h-12,rect.bottom+8);picker.style.left=left+'px';picker.style.top=Math.max(8,top)+'px'};
              addReact.onclick=()=>{if(picker.hidden||picker.style.display==='none')showReactionPicker();else hideReactionPicker()};addReact.style.display='none';
              commentMore.onclick=ev=>{ev.stopPropagation();if(picker.hidden||picker.style.display==='none')showReactionPicker();else hideReactionPicker();};
              item.addEventListener('click',ev=>{if(jointPressFired){jointPressFired=false;return}const exact=ev.target.closest('[data-comment-id]');const open=!picker.hidden&&picker.style.display!=='none';if(open&&exact===item&&!ev.target.closest('.joint-comment-reaction-picker,.joint-comment-reaction-row')){hideReactionPicker();ev.stopPropagation()}},true);
              item.addEventListener('contextmenu',ev=>{if(ev.target.closest('[data-comment-id]')===item)ev.preventDefault()});
              item.addEventListener('pointerdown',ev=>{if(ev.target.closest('[data-comment-id]')===item&&jointPressTimer){clearTimeout(jointPressTimer);jointPressTimer=null}},{passive:true});
              item.addEventListener('pointermove',()=>{},{passive:true});
              ['pointerup','pointercancel','pointerleave'].forEach(evt=>item.addEventListener(evt,()=>{if(jointPressTimer)clearTimeout(jointPressTimer);jointPressTimer=null},{passive:true}));reactionWrap.append(addReact,reactionCountArea,picker);item.append(reactionWrap);void drawReactions(); const reply = document.createElement('button'); reply.type = 'button'; reply.innerHTML = '<svg class="mp-comment-reply-icon" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M9 10 4 15l5 5M4 15h9a7 7 0 0 0 7-7V5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Reply</span>';  reply.style.cssText = 'display:inline-flex;align-items:center;gap:7px;border:0;background:transparent;color:#6738d1;font-weight:900;font-size:15px;padding:8px 2px;cursor:pointer;touch-action:manipulation'; reply.onclick=()=>{commentForm.dataset.replyParent=String(c.id);if(giftTab){giftTab.disabled=false;giftTab.style.opacity='1';}const handle=String(person.username||c.username||display||'member').trim();const mention='@'+handle.replace(/\\s+/g,'');commentForm.dataset.replyMention=mention;input.value=mention+' ';input.placeholder='Reply to '+handle+'…';input?.focus?.();};reply.style.display='inline-flex';reply.setAttribute('aria-label','Reply to this comment');item.append(reply); container.append(item); if(depth>0)return; const descendants=[]; const collect=parentId=>(byParent.get(parentId)||[]).forEach(child=>{descendants.push(child);collect(child.id)}); collect(c.id); if(!descendants.length)return; const replyArea=document.createElement('div');replyArea.className='mp-comment-replies';replyArea.style.cssText='display:flex;flex-direction:column;gap:0;margin:7px 0 0;padding:0;background:transparent;border:0;border-radius:0;width:100%;max-width:100%;min-width:0;max-height:none;height:auto;overflow:visible;box-sizing:border-box';const replyList=document.createElement('div');replyList.className='mp-comment-reply-list';replyList.style.cssText='display:none;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior-y:auto;touch-action:pan-y;-webkit-overflow-scrolling:touch;padding:8px';const replyFooter=document.createElement('div');replyFooter.className='mp-comment-reply-footer';replyFooter.style.cssText='position:relative;z-index:2;flex:0 0 auto;padding:2px 0;background:transparent;border:0;touch-action:pan-y;overscroll-behavior-y:auto;pointer-events:auto';replyArea.append(replyList,replyFooter);item.append(replyArea);const threadKey='profile:'+String(post.id)+':'+String(c.id);const openThreads=window.__jointOpenReplyThreads||(window.__jointOpenReplyThreads=new Set());const batches=[];let openedBatches=0;const revealReply=(targetId)=>{const targetIndex=descendants.findIndex(reply=>String(reply.id)===String(targetId));if(targetIndex<0)return false;const needed=Math.floor(targetIndex/5)+1;if(!openedBatches)mainMore.click();while(openedBatches<needed){const last=batches[openedBatches-1];const next=last&&last.querySelector('.mp-comment-reply-batch>button');if(next)next.click();else break;}requestAnimationFrame(()=>{const target=replyList.querySelector('[data-comment-id=\"'+CSS.escape(String(targetId))+'\"]');if(target)target.focus?.({preventScroll:true})});return true};(window.__jointProfileReplyReveal||(window.__jointProfileReplyReveal=new Map())).set(String(c.id),revealReply);descendants.forEach(reply=>window.__jointProfileReplyReveal.set(String(reply.id),revealReply));const setThreadOpen=()=>{if(openedBatches>0)openThreads.add(threadKey);else openThreads.delete(threadKey)};const mainMore=document.createElement('button');mainMore.type='button';mainMore.textContent='^';mainMore.setAttribute('aria-label','Open replies');mainMore.style.cssText='display:inline-flex;align-items:center;align-self:flex-start;border:0;border-radius:999px;background:transparent;color:#5424b5;padding:0 3px;margin:0;font-size:1rem;font-weight:800;cursor:pointer;touch-action:pan-y';const renderReplyBatch=index=>{const batch=document.createElement('div');batch.className='mp-comment-reply-batch';batch.style.cssText='display:flex;flex-direction:column;gap:3px;width:100%;min-width:0';descendants.slice(index*5,index*5+5).forEach(child=>renderComment(child,1,batch,c.id));if((index+1)*5<descendants.length){const next=document.createElement('button');next.type='button';next.textContent='^';next.setAttribute('aria-label','Open next 5 replies');next.style.cssText='display:inline-flex;align-items:center;align-self:flex-start;border:0;background:transparent;color:#5424b5;padding:0 3px;margin:0;font-size:1rem;font-weight:800;cursor:pointer;touch-action:pan-y';next.addEventListener('click',()=>{if(openedBatches>index+1){while(batches.length>index+1)batches.pop()?.remove();openedBatches=index+1}else{batches.push(renderReplyBatch(openedBatches));replyList.appendChild(batches[batches.length-1]);openedBatches++}setThreadOpen();mainMore.textContent=openedBatches?'⌃':'^';mainMore.setAttribute('aria-label',openedBatches?'Close all replies':'Open replies')});batch.appendChild(next)}return batch};mainMore.addEventListener('click',()=>{if(openedBatches){batches.forEach(batch=>batch.remove());batches.length=0;openedBatches=0;replyList.style.display='none';mainMore.textContent='^';mainMore.setAttribute('aria-label','Open replies')}else{batches.push(renderReplyBatch(0));replyList.appendChild(batches[0]);openedBatches=1;replyList.style.display='flex';replyList.style.flexDirection='column';replyList.style.gap='4px';mainMore.textContent='⌃';mainMore.setAttribute('aria-label','Close all replies')}setThreadOpen()});reactionWrap.appendChild(mainMore);if(openThreads.has(threadKey))mainMore.click(); }; 
          const rootComments=(byParent.get(null)||[]).slice();const knownCommentIds=new Set((data||[]).map(row=>String(row.id)));(data||[]).forEach(row=>{if(row.parent_comment_id&&!knownCommentIds.has(String(row.parent_comment_id))&&!rootComments.some(root=>String(root.id)===String(row.id)))rootComments.push(row)});rootComments.forEach(c => renderComment(c, 0, commentList));
          if(focusCommentId){const focus=()=>{const reveal=window.__jointProfileReplyReveal&&window.__jointProfileReplyReveal.get(String(focusCommentId));if(reveal)reveal(focusCommentId);requestAnimationFrame(()=>requestAnimationFrame(()=>{const target=Array.from(commentList.querySelectorAll('[data-comment-id]')).find(node=>node.dataset.commentId===String(focusCommentId));if(!target)return;target.scrollIntoView({behavior:'smooth',block:'center',inline:'nearest'});target.focus?.({preventScroll:true});}));};requestAnimationFrame(()=>requestAnimationFrame(focus));}
        } catch (e) { if(loadSequence!==mpCommentLoadSequence)return; commentList.innerHTML = ''; const msg = document.createElement('p'); msg.className = 'mp-muted'; msg.textContent = 'Comments could not be loaded: ' + e.message; commentList.append(msg); }
      }
      commentBtn.addEventListener('click', async () => { if(!commentPanel.hidden){closeMemberCommentSheet();return;} await openMemberCommentSheet(); input?.focus?.(); });
      const commentPlus=document.createElement('button');commentPlus.type='button';commentPlus.textContent='+';commentPlus.setAttribute('aria-label','Add sticker, upload or gift');commentPlus.style.cssText='flex:0 0 30px;width:30px;height:34px;border:0;border-radius:0;background:transparent;color:#5424b5;font-weight:900;font-size:25px;cursor:pointer;padding:0';
        const commentToolsPanel=document.createElement('div');commentToolsPanel.hidden=true;commentToolsPanel.className='mp-comment-tools-panel';commentToolsPanel.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:2147482990;height:50vh;max-height:50vh;overflow:hidden;box-sizing:border-box;padding:14px 14px calc(14px + env(safe-area-inset-bottom));border:0;border-top:1px solid #e5daf5;border-radius:18px 18px 0 0;background:#fff;display:none;gap:9px;box-shadow:0 -10px 35px #20133130;grid-template-rows:auto auto 1fr auto';
        const pickerHeader=document.createElement('div');pickerHeader.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:10px';const pickerTitle=document.createElement('strong');pickerTitle.textContent='Stickers & Gifts';pickerTitle.style.cssText='font-size:16px;color:#241735';const pickerClose=document.createElement('button');pickerClose.type='button';pickerClose.textContent='×';pickerClose.setAttribute('aria-label','Close sticker and gift picker');pickerClose.style.cssText='width:32px;height:32px;border:0;border-radius:50%;background:#f3eef9;color:#4b3268;font-size:24px;line-height:1;cursor:pointer';pickerClose.onclick=()=>{commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';giftPinPrompt.hidden=true;giftPinPrompt.style.display='none';selectedGift=null;giftPin.value=''};commentToolsPanel.appendChild(pickerHeader);pickerHeader.append(pickerTitle,pickerClose);
        const pickerTabs=document.createElement('div');pickerTabs.style.cssText='display:flex;gap:8px;overflow-x:auto;padding:2px 0;scrollbar-width:thin';
        const pickerBody=document.createElement('div');pickerBody.style.cssText='min-width:0;min-height:0;max-height:none;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y';
        const pickerPages=document.createElement('div');pickerPages.style.cssText='display:flex;width:300%;transform:translateX(0);transition:transform .22s ease';
        const pageNames=['Stickers','Gifts','Animated'];let activePage=0;let giftTab=null;
        pageNames.forEach((name,i)=>{const tab=document.createElement('button');tab.type='button';tab.textContent=name;if(name==='Gifts'){giftTab=tab;}tab.style.cssText='flex:0 0 auto;border:1px solid #e3d8f3;border-radius:999px;padding:8px 13px;background:'+(i===0?'#6938d1':'white')+';color:'+(i===0?'white':'#5424b5')+';font-weight:800';tab.onclick=()=>{activePage=i;[...pickerTabs.children].forEach((x,j)=>{x.style.background=j===i?'#6938d1':'white';x.style.color=j===i?'white':'#5424b5'});pickerPages.style.transform='translateX(-'+(i*33.333)+'%)';pickerBody.scrollTop=0};pickerTabs.appendChild(tab)});
        const stickerPage=document.createElement('div');stickerPage.style.cssText='width:33.333%;flex:0 0 33.333%;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-content:start;gap:6px;padding:3px';
        const stickerBase=['❤️','😂','🥰','🎉','👏','🔥','🌟','🤗','💯','😊','😍','😘','🥳','🤩','💖','💝','💞','💫','✨','🌈','🫶','🙌','😎','🥹','😻','💌','🍀','🎈','🧡','💜','💙','💚','💛','🤍','🖤','💋','🌸','🌻','🌺','🌷','🍓','🍒','🍉','🍕','☕','🎂','🎁','🎊','🪄','🦄','🐼','🐸','🐶','🐱','🐻','🐰','🐵','🦊','🐧','🦋','🐢','🐙','🦕','🌼','🌹','🍎','🍇','🍑','🍟','🍩','🍦','🥑','⚽','🏀','🎯','🎸','🎧','🎨','💐','💌','💘','💓','💗','💜','💙','💚','💛','🩷','🩵','🤎','🩶','🫂','🤝','🙏','✌️','🤟','🤘','💪','👏','🙈','🙉','🙊','🥹','🤯','🤔','🤭','🤫','😴','🥱','🤤','😮','😲','😵','🥴','🤠','🥸','🤓','🧐','😇','🤡','👻','💀','☠️','👽','🤖','🎃','😈','👿','💩','🤮','🤧','🤒','😷','🫡','🫠','🫣','🫢','🫤','😶','🫥','🫨','🫶','👐','🤲','🖐️','🫰','🤙','👋','🤞','🫳','🫴','🫵','✍️','🦾','🦿','🦻','👀','👁️','🧠','🫀','🫁','🦷','🦴','🐣','🐥','🐤','🦆','🦉','🦅','🦜','🦚','🦢','🦩','🦈','🐳','🐋','🦭','🦦','🦥','🦔','🦝','🦨','🦡','🦫','🦬','🐘','🦒','🦓','🦛','🦘','🦙','🦣','🐿️','🦃','🐓','🦤','🪿','🪼','🪻','🌵','🌴','🍁','🍄','🌞','🌙','☀️','🌤️','⛈️','❄️','☃️','🌊','🌀','⚡','💧','💦','🧊','🪺','🪹','🪴','🌱','🌿','🍃','🪴','🍄‍🟫','🍋','🍍','🥝','🥭','🥥','🫐','🥨','🧇','🍿','🍪','🍮','🧋','🥤','🍹','🧃','🧉','🍜','🍣','🍔','🌮','🥐','🧀','🫒','🥗','🍯','🧂','🎀','🪅','🎐','🪭','🧿','🪬','🪄','🧸','🪁','🪀','🧩','🎲','🪙','🪄','🎼','🎹','🎺','🥁','🪇','🎭','🎪','🎡','🎢','🎠','🛝','🏅','🥇','🥈','🥉','🎖️','📸','💌','💟','❣️','💌','💟','💢','💬','🗯️','💭','💤'];const stickers=[...new Set(stickerBase)].slice(0,100);
        stickers.forEach(st=>{const b=document.createElement('button');b.type='button';b.textContent=st;b.title='Free sticker '+st;b.style.cssText='aspect-ratio:1/1;border:1px solid #e8e0f2;border-radius:10px;background:white;padding:5px;font-size:23px';b.onclick=()=>{setCommentStickerDraft({kind:'sticker',emoji:st,name:'Sticker'});commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';input?.focus?.();};stickerPage.appendChild(b)});
        const giftPage=document.createElement('div');giftPage.style.cssText='width:33.333%;flex:0 0 33.333%;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-content:start;gap:6px;padding:3px';
        const giftCatalog=[['❤️','Heart',1],['🔥','Fire',2],['🌹','Rose',3],['👏','Applause',4],['🎉','Celebration',5],['🌟','Star',6],['🍀','Lucky',7],['🎈','Balloon',8],['💐','Bouquet',9],['🎁','Gift Box',10],['🧸','Teddy',12],['🍰','Cake',15],['🎂','Birthday Cake',18],['💝','Love Box',20],['🦋','Butterfly',25],['🌈','Rainbow',30],['🎵','Music',35],['🎤','Mic',40],['🥂','Cheers',45],['🏵️','Medal',50],['💎','Diamond',60],['🪙','Gold Coin',70],['🛍️','Shopping Bag',80],['🎮','Game',90],['🏆','Trophy',100],['👑','Crown',120],['🚀','Rocket',150],['🛸','UFO',180],['🐬','Dolphin',200],['🦄','Unicorn',250],['🐉','Dragon',300],['🏰','Castle',350],['✈️','Private Jet',400],['💍','Ring',450],['🌠','Shooting Star',500],['🚘','Luxury Car',600],['🛥️','Yacht',700],['🏝️','Island',800],['🌌','Galaxy',900],['🪐','Planet',1000]];
        const giftNames=['Heart','Fire','Rose','Applause','Celebration','Star','Lucky','Balloon','Bouquet','Gift Box','Teddy','Cake','Birthday Cake','Love Box','Butterfly','Rainbow','Music','Mic','Cheers','Medal','Diamond','Gold Coin','Shopping Bag','Game','Trophy','Crown','Rocket','UFO','Dolphin','Unicorn','Dragon','Castle','Private Jet','Ring','Shooting Star','Luxury Car','Yacht','Island','Galaxy','Planet'];
        const giftEmojis=['❤️','🔥','🌹','👏','🎉','🌟','🍀','🎈','💐','🎁','🧸','🍰','🎂','💝','🦋','🌈','🎵','🎤','🥂','🏵️','💎','🪙','🛍️','🎮','🏆','👑','🚀','🛸','🐬','🦄','🐉','🏰','✈️','💍','🌠','🚘','🛥️','🏝️','🌌','🪐'];
        const fixedGifts=Array.from({length:100},(_,i)=>{const catalog=[['❤️','Heart'],['🔥','Fire'],['🌹','Rose'],['👏','Applause'],['🎉','Celebration'],['🌟','Star'],['🍀','Lucky Charm'],['🎈','Balloon'],['💐','Bouquet'],['🎁','Mystery Box'],['🧸','Teddy'],['🍰','Cake'],['🎂','Birthday Cake'],['💝','Love Box'],['🦋','Butterfly'],['🌈','Rainbow'],['🎵','Music'],['🎤','Mic'],['🥂','Cheers'],['🏵️','Medal'],['💎','Diamond'],['🪙','Gold Coin'],['🛍️','Shopping Bag'],['🎮','Game'],['🏆','Trophy'],['👑','Crown'],['🚀','Rocket'],['🛸','UFO'],['🐬','Dolphin'],['🦄','Unicorn'],['🐉','Dragon'],['🏰','Castle'],['✈️','Private Jet'],['💍','Ring'],['🌠','Shooting Star'],['🚘','Luxury Car'],['🛥️','Yacht'],['🏝️','Private Island'],['🌌','Galaxy'],['🪐','Planet']];const extra=['🧚','🪽','🦚','🐳','🦁','🐯','🐻‍❄️','🦖','🧿','🪷','🪄','🎆','🎇','🧨','🪩','🎻','🎹','🎷','🛼','🏎️','🚁','🛩️','⛵','🌋','🏔️','🏯','🗽','🧜','🧞','🐲','🦜','🦩','🪸','🦪','🍭','🍫','🍾','🧁','🪄'];const names=['Phoenix','Fairy','Peacock','Whale','Lion','Tiger','Polar Bear','Dino','Mystic Eye','Lotus','Magic Wand','Fireworks','Sparkler','Confetti','Disco','Violin','Piano','Saxophone','Skates','Racing Car','Helicopter','Jet','Sailboat','Volcano','Mountain','Palace','Liberty','Mermaid','Genie','Dragon Spirit','Parrot','Flamingo','Coral','Pearl','Candy','Chocolate','Champagne','Cupcake','Enchanted Wand'];return i<40?[giftCatalog[i][0],giftCatalog[i][1],i+1]:[extra[(i-40)%extra.length],names[(i-40)%names.length]+' '+(i+1),i+1]});
        let selectedGift=null;
        const giftPinPrompt=document.createElement('div');giftPinPrompt.hidden=true;giftPinPrompt.style.cssText='position:sticky;bottom:0;background:#fff;border:1px solid #e5daf5;border-radius:12px;padding:10px;display:none;gap:8px;box-shadow:0 4px 18px #2b17451a';
        const selectedGiftLabel=document.createElement('strong');const giftPin=document.createElement('input');giftPin.type='password';giftPin.inputMode='numeric';giftPin.maxLength=6;giftPin.autocomplete='off';giftPin.placeholder='Six-digit wallet PIN';giftPin.style.cssText='padding:10px;border:1px solid #e7e0f1;border-radius:9px;width:100%;box-sizing:border-box';
        const giftSend=document.createElement('button');giftSend.type='button';giftSend.textContent='Confirm and send gift';giftSend.style.cssText='border:0;border-radius:9px;padding:10px;background:#6938d1;color:white;font-weight:800';const giftCancel=document.createElement('button');giftCancel.type='button';giftCancel.textContent='Cancel';giftCancel.style.cssText='border:1px solid #e5deef;border-radius:9px;padding:9px;background:white;color:#5424b5;font-weight:700';
        const chooseGift=(gift)=>{selectedGift=gift;selectedGiftLabel.textContent=gift[0]+' '+gift[1]+' · '+gift[2]+' Diamonds';giftPin.value='';giftPinPrompt.hidden=false;giftPinPrompt.style.display='grid';giftPin?.focus?.()};
        fixedGifts.forEach((g,i)=>{const tile=document.createElement('button');tile.type='button';tile.style.cssText='min-width:0;aspect-ratio:1/1;border:1px solid #e8e0f2;border-radius:12px;background:linear-gradient(145deg,#fff,#f7f1ff);padding:6px 3px;display:grid;align-content:center;gap:3px;justify-items:center;cursor:pointer;overflow:hidden';const emoji=document.createElement('span');emoji.textContent=g[0];emoji.style.fontSize='25px';const name=document.createElement('span');name.textContent=g[1];name.style.cssText='font-size:11px;font-weight:800;text-align:center;overflow-wrap:anywhere';const price=document.createElement('span');price.textContent=g[2]+' 💎';price.style.cssText='font-size:11px;color:#6938d1;font-weight:900';tile.append(emoji,name,price);tile.onclick=()=>chooseGift(g);giftPage.appendChild(tile)});
        const animationPage=document.createElement('div');animationPage.style.cssText='width:33.333%;flex:0 0 33.333%;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-content:start;gap:8px;padding:4px';const animationStyle=document.createElement('style');animationStyle.textContent='@keyframes jointStickerFloat{0%,100%{transform:translateY(0) rotate(-4deg) scale(1)}50%{transform:translateY(-5px) rotate(4deg) scale(1)}}.joint-animated-sticker{animation:jointStickerFloat 1.15s ease-in-out infinite;display:inline-block}';if(!document.querySelector('#joint-sticker-animation-style')){animationStyle.id='joint-sticker-animation-style';document.head.appendChild(animationStyle)}[...new Set(['✨','💫','🎆','🎇','🌠','🦋','💖','🌈','🔥','🎊','🎉','🪄','⭐','💥','🫧','🌟','💐','💎','🎵','🎈','💗','💓','💞','💕','💘','💝','🩷','🩵','🪷','🪽','🧚','🧜','🧞','🐉','🦄','🐬','🐳','🦚','🪩','🎇','🎆','🎇','🎁','🎀','🪄','🧨','🎯','🚀','🛸','🌌','🪐','🌙','☀️','🌈','⚡','🌊','❄️','🍀','🌸','🌺','🌻','🌷','🌹','🌼','🍁','🍄','🫧','💧','💦','🌀','🎶','🎼','🎹','🎸','🎻','🎷','🎺','🥁','🎤','🎧','🎭','🎪','🎡','🎢','🎠','🏆','🥇','🥈','🥉','👑','💎','🪙','🦁','🐯','🐻','🐼','🐨','🐸','🐵','🐧','🦊','🐰','🐱','🐶','🦖','🦕','🦜','🦩','🦈','🪼','🪸','🍓','🍒','🍉','🍍','🥝','🍭','🍫','🍰','🧁','🍹','🧋','🎂','🎈','🎀','🪅','🪁','🪀','🧩','🎲','🛼','🏎️','✈️','🚁','🛥️','🏝️','🏰','🌋','🏔️','🗽'])].forEach((a,i)=>{const b=document.createElement('button');b.type='button';b.title='Animated sticker';b.style.cssText='aspect-ratio:1/1;border:1px solid #e8e0f2;border-radius:10px;background:white;padding:5px;font-size:22px;display:grid;place-items:center';const animSpan=document.createElement('span');animSpan.textContent=a;animSpan.className='joint-animated-sticker';b.appendChild(animSpan);b.onclick=()=>{setCommentStickerDraft({kind:'animated',emoji:a,name:'Animated sticker'});commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';input?.focus?.();};animationPage.appendChild(b)});
        const uploadAnimation=document.createElement('button');uploadAnimation.type='button';uploadAnimation.textContent='＋ Upload';uploadAnimation.style.cssText='grid-column:1/-1;border:1px dashed #cbb8e8;border-radius:10px;padding:10px;text-align:center;background:#fff;color:#5424b5;font-weight:800;cursor:pointer';const uploadOptions=document.createElement('div');uploadOptions.style.cssText='display:none;grid-column:1/-1;grid-template-columns:1fr;gap:8px;padding:4px';const makeUploadOption=(label)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='width:100%;border:1px solid #e3d8f3;border-radius:10px;padding:11px;background:#fff;color:#5424b5;font-weight:800;text-align:left;cursor:pointer';uploadOptions.appendChild(b);return b};const editDeviceOption=makeUploadOption('Edit stickers from device');const editContentOption=makeUploadOption('Edit content');const savedStickersOption=makeUploadOption('Saved stickers');const animationInput=document.createElement('input');animationInput.type='file';animationInput.accept='image/*,video/*';animationInput.hidden=true;animationInput.style.display='none';editDeviceOption.onclick=()=>{uploadOptions.style.display='none';animationInput.click();};editContentOption.onclick=async()=>{uploadOptions.style.display='none';try{const sourcePost=post||{};const mediaItems=Array.isArray(sourcePost.media_urls)?sourcePost.media_urls:[];const videoItem=mediaItems.find(item=>{if(!item||typeof item!=='object')return false;const url=String(item.url||item.src||item.path||'');const type=String(item.type||item.mime_type||item.content_type||item.media_type||'').toLowerCase();return type.startsWith('video/')||type==='video'||/\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(url);});const directItems=[sourcePost.video_url,sourcePost.videoUrl,sourcePost.video?.url,sourcePost.media?.video_url,sourcePost.attachments?.find?.(item=>String(item?.type||item?.mime_type||'').toLowerCase().startsWith('video'))?.url].filter(x=>typeof x==='string'&&/^https?:\/\//i.test(x));const mediaUrl=videoItem&&(videoItem.url||videoItem.src||videoItem.path);const sourceUrl=(typeof mediaUrl==='string'&&/^https?:\/\//i.test(mediaUrl)?mediaUrl:null)||directItems.find(x=>/\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(x))||directItems[0];if(!sourceUrl)throw new Error(mediaItems.some(item=>item&&typeof item==='object'&&item.url)?'This post contains images, but no video.':'Could not find video media in this post.');editContentOption.disabled=true;editContentOption.textContent='Loading post video…';const response=await fetch(sourceUrl);if(!response.ok)throw new Error('Could not download the post video.');const blob=await response.blob();if(!blob.type.startsWith('video/'))throw new Error('The post media is not a video.');const ext=blob.type.includes('webm')?'webm':blob.type.includes('quicktime')?'mov':'mp4';const file=new File([blob],'joint-post-video.'+ext,{type:blob.type||'video/mp4'});const transfer=new DataTransfer();transfer.items.add(file);animationInput.files=transfer.files;animationInput.dispatchEvent(new Event('change',{bubbles:true}));mediaDraft.scrollIntoView({behavior:'smooth',block:'nearest'});}catch(err){window.jointAlert(err.message||'Could not open post video editor.')}finally{editContentOption.disabled=false;editContentOption.textContent='Edit content';}};savedStickersOption.onclick=async()=>{uploadOptions.style.display='none';try{const {data:authData,error:authError}=await client.auth.getUser();if(authError)throw authError;const authUid=authData?.user?.id;const pageUid=(typeof me!=='undefined'&&me?.id)||null;const stickerUserIds=[...new Set([authUid,pageUid].filter(Boolean))];if(!stickerUserIds.length)throw new Error('Please sign in to view saved stickers.');const bucket=client.storage.from('joint-saved-stickers');const gallery=animationPage.querySelector('.joint-saved-sticker-gallery');if(!gallery)throw new Error('Saved sticker gallery is unavailable.');const listAllStickerEntries=async(folder)=>{const all=[];for(let offset=0;offset<100000;offset+=1000){const {data,error}=await bucket.list(folder,{limit:1000,offset,sortBy:{column:'name',order:'desc'}});if(error)throw error;const page=data||[];all.push(...page);if(page.length<1000)break;}return all;};const rootFolders=await listAllStickerEntries('');const ownerIds=[...new Set([...stickerUserIds,...rootFolders.filter(x=>x?.name&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.name)&&(!x.id||x.metadata==null)).map(x=>x.name)])];const files=[];const listErrors=[];for(const ownerId of ownerIds){const folder=ownerId+'/saved-stickers';let ownerFiles;try{ownerFiles=await listAllStickerEntries(folder);}catch(error){listErrors.push(error.message||String(error));continue;}for(const item of ownerFiles||[])if(item?.name&&item.name!=='.emptyFolderPlaceholder'&&!item.name.startsWith('.'))files.push({...item,_jointPath:folder+'/'+item.name});}files.sort((a,b)=>b.name.localeCompare(a.name));gallery.replaceChildren();for(const item of files){const path=item._jointPath;const {data:pub}=bucket.getPublicUrl(path);const url=pub?.publicUrl;if(!url)continue;const ext=(item.name.split('.').pop()||'').toLowerCase();const type=String(item.metadata?.mimetype||({gif:'image/gif',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',ogv:'video/ogg',m4v:'video/mp4',mpeg:'video/mpeg',mpg:'video/mpeg'}[ext]||'application/octet-stream'));const b=document.createElement('button');b.type='button';b.style.cssText='width:70px;height:70px;min-width:70px;min-height:70px;max-width:70px;max-height:70px;box-sizing:border-box;border:0;border-radius:0;padding:0;background:transparent;overflow:hidden;box-shadow:none;outline:none';const v=document.createElement(type.startsWith('video/')?'video':'img');v.src=url;if(v.tagName==='VIDEO'){v.muted=true;v.defaultMuted=true;v.loop=true;v.autoplay=true;v.playsInline=true;v.controls=false;v.disablePictureInPicture=true;v.disableRemotePlayback=true;v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','');v.addEventListener('loadedmetadata',()=>{v.play().catch(()=>{})},{once:true})}else v.alt='Saved sticker';v.style.cssText='display:block;width:70px;height:70px;min-width:70px;min-height:70px;aspect-ratio:1/1;object-fit:contain;border:0;border-radius:0;padding:0;margin:0;pointer-events:none';b.append(v);b.onclick=()=>{selectedSavedStickerForComment={kind:'animated',name:item.name||'Saved sticker',media_url:url,media_type:type,media_path:path};const pv=document.createElement(type.startsWith('video/')?'video':'img');pv.src=url;if(pv.tagName==='VIDEO'){pv.loop=true;pv.muted=true;pv.defaultMuted=true;pv.autoplay=true;pv.playsInline=true;pv.controls=false;pv.disablePictureInPicture=true;pv.disableRemotePlayback=true;pv.setAttribute('playsinline','');pv.setAttribute('webkit-playsinline','');pv.addEventListener('loadedmetadata',()=>{pv.play().catch(()=>{})},{once:true})}else pv.alt='Selected saved sticker';pv.style.cssText='display:block;width:70px;height:70px;min-width:70px;max-width:70px;max-height:70px;aspect-ratio:1/1;object-fit:contain;border-radius:0;margin:0;transform:none;transform-origin:center;clip-path:polygon(0 0,100% 0,100% 100%,0 100%);-webkit-clip-path:polygon(0 0,100% 0,100% 100%,0 100%);mask:none;-webkit-mask:none';commentStickerInline.replaceChildren(pv);commentStickerInline.style.display='flex';addCommentStickerRemoveButton();mediaCaption.value='';mediaCaption.style.display='none';mediaDraft.style.display='none';trimPanel.style.display='none';mediaPostButton.style.display='none';uploadOptions.style.display='none';commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';input?.focus?.()};gallery.append(b)}if(!files.length){console.warn('JOINT saved stickers: no files found in joint-saved-stickers for user folders',stickerUserIds,listErrors);if(listErrors.length)throw new Error('Could not list joint-saved-stickers. Check Storage SELECT/list permission: '+listErrors.join('; '));window.jointAlert('No saved stickers found in joint-saved-stickers/'+stickerUserIds[0]+'/saved-stickers.')}}catch(e){window.jointAlert('Could not load saved stickers: '+(e.message||e))}};uploadAnimation.onclick=()=>{uploadOptions.style.display=uploadOptions.style.display==='grid'?'none':'grid';};const savedStickerGallery=document.createElement('div');savedStickerGallery.className='joint-saved-sticker-gallery';savedStickerGallery.style.cssText='grid-column:1/-1;display:grid;grid-template-columns:repeat(4,70px);grid-auto-rows:70px;gap:8px;padding:8px;justify-content:start;align-content:start';animationPage.appendChild(savedStickerGallery);const mediaDraft=document.createElement('div');mediaDraft.style.cssText='grid-column:1/-1;display:none;border:1px solid #e8e0f2;border-radius:14px;padding:10px;background:#fff;box-sizing:border-box;min-width:0';const mediaCaption=document.createElement('textarea');mediaCaption.placeholder='Write text for your sticker or comment before uploading…';mediaCaption.maxLength=2000;mediaCaption.rows=2;mediaCaption.style.cssText='width:100%;box-sizing:border-box;border:1px solid #e3d8f3;border-radius:10px;outline:0;resize:vertical;padding:9px;font:inherit;background:#fff;color:#241735';mediaCaption.style.display='none';const mediaPreview=document.createElement('div');mediaPreview.style.cssText='width:320px;height:320px;max-width:100%;aspect-ratio:1/1;box-sizing:border-box;overflow:hidden;border-radius:10px;background:#171323;display:grid;place-items:center;margin:8px auto';const trimPanel=document.createElement('div');trimPanel.style.cssText='display:none;width:100%;max-width:300px;box-sizing:border-box;border:1px solid #e3d8f3;border-radius:10px;padding:8px;margin:8px auto;background:#faf7ff;overflow:hidden';const trimTitle=document.createElement('strong');trimTitle.textContent='Trim video sticker';const trimHint=document.createElement('small');trimHint.textContent='Choose a clip up to 10 seconds.';trimHint.style.cssText='display:block;font-size:11px;color:#6b5b80;margin:4px 0';trimTitle.style.cssText='display:block;font-size:13px;margin-bottom:5px';const trimStartLabel=document.createElement('label');trimStartLabel.textContent='Start: 0.0s';const trimStart=document.createElement('input');trimStart.type='range';trimStart.min='0';trimStart.max='0';trimStart.step='0.1';trimStart.value='0';trimStart.className='joint-trim-range joint-trim-start';trimStart.style.cssText='position:absolute;inset:0;width:100%;height:30px;margin:0;background:transparent;pointer-events:auto;appearance:none;accent-color:#6034c8;z-index:3';const trimEndLabel=document.createElement('label');trimEndLabel.textContent='End: 0.0s';const trimEnd=document.createElement('input');trimEnd.type='range';trimEnd.min='0';trimEnd.max='0';trimEnd.step='0.1';trimEnd.value='0';trimEnd.className='joint-trim-range joint-trim-end';trimEnd.style.cssText='position:absolute;inset:0;width:100%;height:30px;margin:0;background:transparent;pointer-events:auto;appearance:none;accent-color:#6034c8;z-index:4';const trimApply=document.createElement('button');trimApply.type='button';trimApply.textContent='Save and post sticker';trimApply.style.cssText='width:100%;border:0;border-radius:9px;padding:10px;background:#6034c8;color:white;font-weight:800;margin-top:8px';const trimTrack=document.createElement('div');trimTrack.style.cssText='position:relative;height:30px;margin:8px 0 14px;border-radius:999px;background:#e8e3ef;border:1px solid #d8cce9;overflow:visible;touch-action:pan-y';trimStart.style.pointerEvents='auto';trimEnd.style.pointerEvents='auto';trimStart.style.background='transparent';trimEnd.style.background='transparent';trimTrack.append(trimStart,trimEnd);const trimCss=document.createElement('style');trimCss.textContent='.joint-trim-range{appearance:none;-webkit-appearance:none;background:transparent!important;outline:none}.joint-trim-range::-webkit-slider-runnable-track{height:30px;background:transparent;border:0}.joint-trim-range::-moz-range-track{height:30px;background:transparent;border:0}.joint-trim-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:20px;height:20px;border-radius:50%;background:#6034c8;border:3px solid #fff;box-shadow:0 1px 4px #39215c55;margin-top:5px}.joint-trim-range::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#6034c8;border:3px solid #fff;box-shadow:0 1px 4px #39215c55}';if(!document.querySelector('#joint-trim-range-css')){trimCss.id='joint-trim-range-css';document.head.appendChild(trimCss)};const trimCancel=document.createElement('button');trimCancel.type='button';trimCancel.textContent='×';trimCancel.setAttribute('aria-label','Cancel media editing');trimCancel.title='Cancel editing';trimCancel.style.cssText='position:absolute;top:6px;right:7px;width:30px;height:30px;border:0;border-radius:50%;background:#f1eafb;color:#5424b5;font-size:23px;line-height:1;cursor:pointer;z-index:5';trimPanel.style.position='relative';trimCancel.onclick=()=>{selectedMediaFile=null;animationInput.value='';if(mediaPreviewUrl){URL.revokeObjectURL(mediaPreviewUrl);mediaPreviewUrl=null}preview=null;mediaPreview.replaceChildren();mediaDraft.style.display='none';trimPanel.style.display='none';mediaPostButton.style.display='none';trimStart.value='0';trimEnd.value='0';};trimPanel.append(trimCancel,trimTitle,trimHint,trimStartLabel,trimTrack,trimEndLabel,trimApply);const paintTrimTrack=()=>{const d=Number(trimStart.max)||0,a=d?Math.max(0,Math.min(100,Number(trimStart.value)/d*100)):0,b=d?Math.max(a,Math.min(100,Number(trimEnd.value)/d*100)):100;trimTrack.style.background='linear-gradient(to right,#e8e3ef 0%,#e8e3ef '+a+'%,#6034c8 '+a+'%,#6034c8 '+b+'%,#e8e3ef '+b+'%,#e8e3ef 100%)'};const installTrimHandleDrag=()=>{trimStart.style.pointerEvents='none';trimEnd.style.pointerEvents='none';let activeHandle=null;const valueAt=(event)=>{const rect=trimTrack.getBoundingClientRect(),duration=Number(trimStart.max)||0;return Math.max(0,Math.min(duration,((event.clientX-rect.left)/Math.max(1,rect.width))*duration))};const chooseHandle=(event)=>{const duration=Number(trimStart.max)||0,a=Number(trimStart.value)||0,b=Number(trimEnd.value)||duration,rect=trimTrack.getBoundingClientRect(),x=Math.max(0,Math.min(1,(event.clientX-rect.left)/Math.max(1,rect.width)))*duration;return Math.abs(x-a)<=Math.abs(x-b)?trimStart:trimEnd};const update=(event)=>{if(!activeHandle)return;const duration=Number(trimStart.max)||0,v=valueAt(event);if(activeHandle===trimStart)trimStart.value=String(Math.min(v,Math.max(0,Number(trimEnd.value)-0.1)));else trimEnd.value=String(Math.max(v,Math.min(duration,Number(trimStart.value)+0.1)));activeHandle.dispatchEvent(new Event('input',{bubbles:true}));};trimTrack.addEventListener('pointerdown',event=>{if(!preview||preview.tagName!=='VIDEO'||!Number(trimStart.max))return;event.preventDefault();activeHandle=chooseHandle(event);trimTrack.setPointerCapture?.(event.pointerId);update(event)});trimTrack.addEventListener('pointermove',event=>{if(activeHandle)update(event)});const stop=()=>{activeHandle=null};trimTrack.addEventListener('pointerup',stop);trimTrack.addEventListener('pointercancel',stop);};installTrimHandleDrag();const mediaPostButton=document.createElement('button');mediaPostButton.type='button';mediaPostButton.textContent='Save and post sticker';mediaPostButton.style.cssText='width:100%;border:0;border-radius:10px;padding:11px;background:#6034c8;color:#fff;font-weight:800';mediaPostButton.style.display='none';mediaDraft.append(mediaPreview,trimPanel,mediaPostButton);animationPage.append(uploadAnimation,uploadOptions,mediaDraft,animationInput);animationPage.insertBefore(uploadAnimation,animationPage.firstChild);animationPage.insertBefore(mediaDraft,uploadAnimation);animationPage.insertBefore(uploadOptions,uploadAnimation.nextSibling);let selectedMediaFile=null,mediaPreviewUrl=null,preview=null,trimmedVideo=false;const clampTrim=()=>{if(!preview||preview.tagName!=='VIDEO')return;const duration=Math.max(0,Number(preview.duration)||0),a=Math.max(0,Math.min(duration,Number(trimStart.value)||0)),b=Math.max(a+0.1,Math.min(duration,Number(trimEnd.value)||duration));trimStart.value=String(Math.min(a,Math.max(0,duration-0.1)));trimEnd.value=String(Math.max(Number(trimStart.value)+0.1,b));trimStartLabel.textContent='Start: '+Number(trimStart.value).toFixed(1)+'s';trimEndLabel.textContent='End: '+Number(trimEnd.value).toFixed(1)+'s';};const seekPreviewToSelection=()=>{if(!preview||preview.tagName!=='VIDEO')return;const a=Number(trimStart.value)||0,b=Number(trimEnd.value)||preview.duration||0;if(preview.currentTime<a||preview.currentTime>=b)preview.currentTime=a;preview.play().catch(()=>{});};animationInput.onchange=()=>{const f=animationInput.files?.[0];if(!f)return;if(f.size>50*1024*1024){window.jointAlert('Choose a file under 50 MB.');animationInput.value='';return}selectedMediaFile=f;trimmedVideo=false;if(mediaPreviewUrl)URL.revokeObjectURL(mediaPreviewUrl);mediaPreviewUrl=URL.createObjectURL(f);mediaPreview.replaceChildren();if(f.type.startsWith('video/')){preview=document.createElement('video');preview.muted=true;preview.controls=true;preview.playsInline=true;preview.loop=false;preview.preload='metadata';}else{preview=document.createElement('img');preview.alt=f.name}preview.src=mediaPreviewUrl;preview.style.cssText='display:block;width:320px;height:320px;max-width:100%;max-height:100%;aspect-ratio:1/1;object-fit:contain;object-position:center;background:transparent;border:0';mediaPreview.appendChild(preview);mediaDraft.style.display='block';if(preview.tagName==='VIDEO'){trimPanel.style.display='block';preview.onloadedmetadata=()=>{const d=Math.max(0,Number(preview.duration)||0),end=Math.min(d,10);trimStart.max=trimEnd.max=String(d);trimStart.value='0';trimEnd.value=String(end);trimStartLabel.textContent='Start: 0.0s';trimStartLabel.style.cssText='display:block;font-size:12px;margin:4px 0';trimEndLabel.textContent='End: '+end.toFixed(1)+'s';preview.currentTime=0;preview.play().catch(()=>{});};preview.ontimeupdate=()=>{if(preview&&preview.tagName==='VIDEO'&&preview.currentTime>=Number(trimEnd.value)){preview.currentTime=Number(trimStart.value)||0;preview.play().catch(()=>{});}};}else{trimPanel.style.display='none';preview.style.objectFit='contain';}};trimStart.oninput=()=>{if(!preview||preview.tagName!=='VIDEO')return;let a=Number(trimStart.value)||0,b=Number(trimEnd.value)||0;if(a>=b-0.1){b=Math.min(Number(trimEnd.max),a+0.1);trimEnd.value=String(b)}clampTrim();preview.currentTime=Number(trimStart.value);preview.play().catch(()=>{});};trimEnd.oninput=()=>{if(!preview||preview.tagName!=='VIDEO')return;let b=Number(trimEnd.value)||0,a=Number(trimStart.value)||0;if(b<=a+0.1){a=Math.max(0,b-0.1);trimStart.value=String(a)}clampTrim();preview.currentTime=Math.min(Math.max(preview.currentTime,Number(trimStart.value)),Math.max(Number(trimStart.value),Number(trimEnd.value)-0.05));preview.play().catch(()=>{});};trimApply.onclick=async()=>{const original=selectedMediaFile;if(!original||!original.type.startsWith('video/'))return;const start=Number(trimStart.value),end=Number(trimEnd.value);if(end<=start||end-start>10){window.jointAlert('Choose a clip up to 10 seconds long.');return}if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){window.jointAlert('Video trimming is not supported by this browser. You can still upload the original video.');return}let sourceUrl=mediaPreviewUrl;try{trimApply.disabled=true;trimApply.textContent='Preparing small sticker…';const v=document.createElement('video');v.src=sourceUrl;v.muted=true;v.playsInline=true;v.preload='auto';await new Promise((resolve,reject)=>{if(v.readyState>=1)resolve();else{v.onloadedmetadata=resolve;v.onerror=()=>reject(new Error('Could not read video metadata.'))}});const vw=v.videoWidth||320,vh=v.videoHeight||320,scale=Math.min(1,320/vw,320/vh),cw=Math.max(1,Math.round(vw*scale)),ch=Math.max(1,Math.round(vh*scale));const canvas=document.createElement('canvas');canvas.width=cw;canvas.height=ch;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Video canvas is unavailable.');const stream=canvas.captureStream(15);const mime=['video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'';const recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:260000});const chunks=[];recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};const finished=new Promise((resolve,reject)=>{recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||'video/webm'}));recorder.onerror=()=>reject(new Error('Could not record the trimmed clip.'))});await new Promise((resolve,reject)=>{v.onseeked=resolve;v.onerror=()=>reject(new Error('Could not seek to the selected clip.'));v.currentTime=start});await v.play();recorder.start();let raf=0;const draw=()=>{if(recorder.state!=='recording')return;try{ctx.drawImage(v,0,0,canvas.width,canvas.height)}catch(e){}if(v.currentTime>=end){v.pause();recorder.stop();return}raf=requestAnimationFrame(draw)};draw();const blob=await finished;if(raf)cancelAnimationFrame(raf);if(!blob.size)throw new Error('The trimmed clip is empty.');selectedMediaFile=new File([blob],'joint-sticker-trim.webm',{type:blob.type||'video/webm'});trimmedVideo=true;try{const {data:saveAuthData,error:saveAuthError}=await client.auth.getUser();if(saveAuthError)throw saveAuthError;const uid=saveAuthData?.user?.id||me?.id;if(!uid)throw new Error('Please sign in to save stickers.');const bucket=client.storage.from('joint-saved-stickers');const ext='webm';const path=uid+'/saved-stickers/'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;const {data:up,error:upErr}=await bucket.upload(path,selectedMediaFile,{cacheControl:'3600',upsert:false,contentType:selectedMediaFile.type||'video/webm'});if(upErr)throw upErr;const {data:pub}=bucket.getPublicUrl(up.path);if(!pub?.publicUrl)throw new Error('Saved sticker URL unavailable.');mediaPostButton.dataset.savedUrl=pub.publicUrl;mediaPostButton.dataset.savedPath=up.path;mediaPostButton.style.display='block';mediaPostButton.textContent='Post comment with sticker';trimHint.textContent='Saved to sticker library. Add text and post.';savedStickersOption.click();mediaDraft.style.display='none';mediaCaption.style.display='none';}catch(saveErr){window.jointAlert('Could not save sticker: '+(saveErr.message||saveErr));throw saveErr;}if(mediaPreviewUrl)URL.revokeObjectURL(mediaPreviewUrl);mediaPreviewUrl=URL.createObjectURL(blob);preview.src=mediaPreviewUrl;preview.controls=true;preview.loop=true;preview.ontimeupdate=null;trimPanel.style.display='none';preview.currentTime=0;preview.play().catch(()=>{});trimApply.textContent='Saved ✓';trimHint.textContent='Saved to your sticker gallery.';}catch(err){window.jointAlert(err.message||String(err));trimApply.textContent='Save and post sticker'}finally{trimApply.disabled=false}};mediaPostButton.onclick=async()=>{const text=mediaCaption.value.trim();if(!text&&!mediaPostButton.dataset.savedUrl){window.jointAlert('Write a comment first.');return;}if(!post?.id){window.jointAlert('This post is unavailable.');return;}const uid=(me?.id);if(!uid){window.jointAlert('Please sign in.');return;}mediaPostButton.disabled=true;mediaPostButton.textContent='Posting…';try{let mediaUrl=mediaPostButton.dataset.savedUrl||'',mediaPath=mediaPostButton.dataset.savedPath||'',mediaType=mediaPostButton.dataset.savedType||'video/webm',name=mediaPostButton.dataset.savedName||'saved-sticker.webm';if(!mediaUrl){const f=selectedMediaFile;if(!f)throw new Error('Choose or save a sticker first.');const ext=(f.name.split('.').pop()||'webm').replace(/[^a-z0-9]/gi,'');mediaPath=uid+'/comment-animations/'+Date.now()+'.'+ext;const {data:up,error}=await client.storage.from('joint-post-media').upload(mediaPath,f,{upsert:false,contentType:f.type||'video/webm'});if(error)throw error;mediaPath=up.path;mediaUrl=client.storage.from('joint-post-media').getPublicUrl(mediaPath).data.publicUrl;mediaType=f.type||'video/webm';name=f.name;}const payload={kind:'animated',name,media_url:mediaUrl,media_path:mediaPath,media_type:mediaType,caption:text};const {error}=await client.from('joint_comments').insert({post_id:post.id,user_id:uid,content:'JOINT_GIFT_CARD::'+JSON.stringify(payload),parent_comment_id:null});if(error)throw error;mediaCaption.value='';mediaCaption.style.display='none';delete mediaPostButton.dataset.savedUrl;delete mediaPostButton.dataset.savedPath;delete mediaPostButton.dataset.savedType;delete mediaPostButton.dataset.savedName;mediaDraft.style.display='none';await loadComments();}catch(e){window.jointAlert('Could not post sticker: '+(e.message||e));}finally{mediaPostButton.disabled=false;mediaPostButton.textContent='Post comment with sticker';}};
        pickerPages.append(stickerPage,giftPage,animationPage);pickerBody.appendChild(pickerPages);let swipeX=0;pickerBody.addEventListener('touchstart',e=>{swipeX=e.changedTouches[0].clientX},{passive:true});pickerBody.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-swipeX;if(Math.abs(dx)>55){const next=Math.max(0,Math.min(2,activePage+(dx<0?1:-1)));pickerTabs.children[next]?.click()}},{passive:true});commentToolsPanel.append(pickerTabs,pickerBody,giftPinPrompt);
        giftCancel.onclick=()=>{giftPinPrompt.hidden=true;giftPinPrompt.style.display='none';selectedGift=null};giftSend.onclick=async()=>{const pin=giftPin.value.trim();if(!selectedGift)return;if(!/^[0-9]{6}$/.test(pin)){window.jointAlert('Enter your six-digit wallet PIN.');return}if(!post.author_id||post.author_id===me.id){window.jointAlert('You cannot send a gift to yourself.');return}giftSend.disabled=true;try{const c=client;const key=crypto.randomUUID?crypto.randomUUID():('commentgift-'+Date.now());const r=await c.rpc('joint_diamond_send_comment_gift',{p_post_id:post.id,p_recipient_user_id:post.author_id,p_diamond_amount:selectedGift[2],p_pin:pin,p_idempotency_key:key});if(r.error)throw r.error;if(!r.data?.ok)throw new Error(r.data?.message||'Gift could not be sent.');const sentGift=selectedGift;setCommentStickerDraft({kind:'gift',name:sentGift[1],emoji:sentGift[0],diamonds:sentGift[2]});giftPin.value='';giftPinPrompt.hidden=true;giftPinPrompt.style.display='none';commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';selectedGift=null;input?.focus?.();}catch(e){window.jointAlert('Could not send gift: '+(e.message||'Unknown error'))}finally{giftSend.disabled=false}};
        giftPinPrompt.append(selectedGiftLabel,giftPin,giftSend,giftCancel);commentPlus.onclick=()=>{commentToolsPanel.hidden=!commentToolsPanel.hidden;commentToolsPanel.style.display=commentToolsPanel.hidden?'none':'grid';if(!commentToolsPanel.hidden){giftPinPrompt.hidden=true;pickerBody.scrollTop=0}};
        
        let selectedSavedStickerForComment=null;const addCommentStickerRemoveButton=()=>{commentStickerInline.style.position='relative';const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove selected sticker');remove.style.cssText='position:absolute;top:1px;right:1px;z-index:5;width:20px;height:20px;min-width:20px;padding:0;border:0;border-radius:50%;background:rgba(35,24,48,.82);color:#fff;font-size:18px;font-weight:800;line-height:18px;text-align:center;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.25)';remove.onclick=(event)=>{event.preventDefault();event.stopPropagation();const media=commentStickerInline.querySelector('video');if(media)media.pause();selectedSavedStickerForComment=null;commentStickerInline.replaceChildren();commentStickerInline.style.display='none';commentComposer.classList.remove('has-sticker-draft');selectedMediaFile=null;};commentStickerInline.appendChild(remove);};const setCommentStickerDraft=(payload)=>{selectedSavedStickerForComment=payload;commentStickerInline.replaceChildren();if(payload?.emoji){const preview=document.createElement('span');preview.textContent=payload.emoji;preview.style.cssText='display:inline-flex;align-items:center;justify-content:center;width:auto;height:auto;min-width:0;max-width:88px;box-sizing:border-box;font-size:48px;line-height:1;overflow:visible';commentStickerInline.appendChild(preview);if(Number(payload.diamonds)>0){const price=document.createElement('small');price.textContent=payload.diamonds+' 💎';price.style.cssText='font-size:11px;font-weight:800;color:#6938d1';commentStickerInline.appendChild(price)}}else if(payload?.media_url){const media=document.createElement(String(payload.media_type||'').startsWith('video/')?'video':'img');media.src=payload.media_url;if(media.tagName==='VIDEO'){media.muted=true;media.defaultMuted=true;media.loop=true;media.autoplay=true;media.playsInline=true;media.controls=false;media.setAttribute('playsinline','');media.addEventListener('loadedmetadata',()=>media.play().catch(()=>{}),{once:true})}else media.alt=payload.name||'Selected sticker';media.style.cssText='display:block;width:auto;height:auto;min-width:0;max-width:88px;max-height:88px;aspect-ratio:auto;object-fit:contain;border-radius:0';commentStickerInline.appendChild(media)}commentStickerInline.style.display='inline-flex';commentComposer.classList.add('has-sticker-draft');addCommentStickerRemoveButton();};const commentStickerInline=document.createElement('span');commentStickerInline.className='joint-comment-sticker-draft';commentStickerInline.style.cssText='display:none;width:max-content;height:auto;min-width:0;max-width:100%;flex:0 0 auto;align-items:center;justify-content:flex-start;overflow:visible;border-radius:12px;margin:2px 0;background:#f7f2ff;border:1px solid #e4d8f5;padding:6px;box-sizing:border-box';const commentComposer=document.createElement('div');commentComposer.className='mp-comment-composer';commentComposer.style.cssText='display:flex;flex:1 1 100%;flex-direction:row;align-items:center;gap:6px;min-width:0;width:100%;box-sizing:border-box;padding:7px 12px;border:1px solid #ded9e6;border-radius:999px;background:#fff';input.rows=1;input.style.cssText='display:block;flex:1 1 auto;width:0;min-width:0;min-height:38px;max-height:76px;box-sizing:border-box;padding:7px 2px;border:0;outline:0;resize:none;overflow-y:auto;background:transparent;font:inherit;color:inherit';commentStickerInline.style.cssText+=';flex:0 0 70px';commentComposer.append(input,commentStickerInline,commentPlus,send);commentForm.style.cssText='display:flex;flex:0 0 auto;flex-wrap:nowrap;align-items:center;width:100%;min-width:0;max-width:100%;margin:10px 0 0;padding:10px 0 calc(10px + env(safe-area-inset-bottom));border-top:1px solid #eee7f5;background:#fff;box-sizing:border-box';commentForm.append(commentComposer,commentToolsPanel);document.body.appendChild(commentToolsPanel);
        commentForm.addEventListener('submit', async event => { event.preventDefault(); const text = input.value.trim(); if (!text && !selectedSavedStickerForComment) return; send.disabled = true;
        try { const content = selectedSavedStickerForComment ? 'JOINT_GIFT_CARD::' + JSON.stringify({...selectedSavedStickerForComment, caption:text}) : text; const replyParent=commentForm.dataset.replyParent||null; const { data: inserted, error } = await client.from('joint_comments').insert({ post_id: post.id, user_id: me.id, content, parent_comment_id: replyParent }).select('id').single(); if (error) throw error; input.value = ''; delete commentForm.dataset.replyParent; delete commentForm.dataset.replyMention; input.placeholder='Write a comment…'; selectedSavedStickerForComment = null; commentStickerInline.replaceChildren(); commentStickerInline.style.display = 'none'; commentComposer.classList.remove('has-sticker-draft'); await loadComments(inserted?.id||null); await refreshCounts(); }
        catch (e) { window.jointAlert('Could not publish your comment: ' + e.message); } finally { send.disabled = false; }
      });
      shareBtn.addEventListener('click', async () => { const url = new URL(profileUrl(profile.id), location.href); url.searchParams.set('post', post.id); try { if (navigator.share) await navigator.share({ title: 'JOINT post', text: (profile.display_name || 'JOINT member') + ' on JOINT', url: url.href }); else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url.href); window.jointAlert('Post link copied.'); } else prompt('Copy this post link:', url.href); const {error}=await client.from('joint_post_shares').insert({post_id:post.id,user_id:me.id,share_method:'profile'});if(error&&error.code!=='23505')console.warn('Profile share count was not recorded:',error.message);await refreshCounts(); } catch (e) { if (e.name !== 'AbortError') window.jointAlert('Could not share this post.'); } });
      await refreshCounts().catch(e => console.warn('Post interactions unavailable:', e));
      if (mediaStageForLoading) jointHoldVideoStageUntilReady(mediaStageForLoading, postMediaNodes.filter(node => node.tagName === 'VIDEO'));
    }
  }
  load();
})();
