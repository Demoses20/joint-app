/* JOINT profile integration. Profile, posts, follows and post interactions use Supabase. */
(() => {
  'use strict';
  const jointBannerVideoStyle=document.createElement('style');
  jointBannerVideoStyle.textContent=`#joint-profile-summary .joint-profile-cover video{position:absolute;inset:4px;width:calc(100% - 8px);height:calc(100% - 8px);object-fit:contain;object-position:center;border-radius:10px;background:#25143f}#profile-banner-video-preview{position:absolute;inset:4px;width:calc(100% - 8px);height:calc(100% - 8px);object-fit:contain;object-position:center;background:#25143f;border-radius:12px;z-index:1}#profile-banner-video-preview[hidden]{display:none!important}`;
  document.head.appendChild(jointBannerVideoStyle);

  const compactJointCount=value=>{const n=Math.max(0,Number(value)||0);if(n>=1e9)return (n/1e9).toFixed(n>=1e10?0:1).replace(/\.0$/,'')+'b';if(n>=1e6)return (n/1e6).toFixed(n>=1e7?0:1).replace(/\.0$/,'')+'m';if(n>=1e3)return (n/1e3).toFixed(n>=1e4?0:1).replace(/\.0$/,'')+'k';return String(Math.floor(n))};
  /* Profile post comments: hidden forms must stay hidden despite inline flex;
     keep nested reply lists independently scrollable on mobile. */
  const jointCommentUiStyle = document.createElement('style');
  jointCommentUiStyle.textContent = `
    @keyframes jointCommentStickerMotion{0%,100%{transform:translateY(0) rotate(-4deg) scale(1)}50%{transform:translateY(-5px) rotate(4deg) scale(1.12)}}.joint-comment-animated-emoji{display:inline-block;transform-origin:center;animation:jointCommentStickerMotion 1.15s ease-in-out infinite;will-change:transform;}
    @keyframes jointCommentPostedOnce{0%{opacity:.72;transform:translateY(5px)}100%{opacity:1;transform:translateY(0)}}
    .joint-comment-posted-once{animation:jointCommentPostedOnce .38s ease-out 1 both;}
    .comment-sticker,.joint-comment-sticker-media,.jconv-sticker-message,.room-sticker-message{display:block!important;width:100px!important;height:100px!important;min-width:100px!important;min-height:100px!important;max-width:100px!important;max-height:100px!important;aspect-ratio:1/1!important;object-fit:cover!important;object-position:center center!important;box-sizing:border-box!important;border:0!important;border-radius:8px!important;padding:0!important;margin:2px 0!important;flex:0 0 100px!important;}
    .joint-gift-comment-card .joint-comment-sticker-media,.joint-gift-comment-card .joint-comment-animated-emoji{cursor:zoom-in!important;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}
    .joint-gift-comment-card .joint-comment-sticker-media{width:100px!important;height:100px!important;min-width:100px!important;min-height:100px!important;max-width:100px!important;max-height:100px!important;aspect-ratio:1/1!important;object-fit:cover!important;object-position:center center!important;flex:0 0 100px!important;}
    
    
    
    #joint-own-posts form[hidden],
    #joint-own-posts .joint-comment-form[hidden],
    #joint-own-posts .joint-reply-form[hidden] { display:none !important; }
    #joint-own-posts .joint-comment-panel[hidden],
    #joint-own-posts form[hidden],
    #joint-own-posts .joint-comment-form[hidden],
    #joint-own-posts .joint-reply-form[hidden] { display:none !important; }
    #joint-own-posts .joint-comment-panel {
      max-height:58vh; min-height:0; overflow:hidden; width:100%; box-sizing:border-box;
    }
    #joint-own-posts .joint-own-comment-list {
      display:flex!important; flex-direction:column!important; flex:1 1 auto; min-height:50px!important; max-height:52vh !important;
      overflow-y:auto !important; overflow-x:hidden !important;
      overscroll-behavior:contain; -webkit-overflow-scrolling:touch; touch-action:pan-y;
      display:flex; flex-direction:column; align-items:stretch;
    }
    #joint-own-posts .joint-own-comment-list > div {
      flex:0 0 auto; align-self:stretch; height:auto; min-height:fit-content;
    }
    #joint-own-posts .joint-reply-area {
      display:flex; flex:0 0 auto; flex-direction:column; align-items:stretch;
      gap:7px; max-height:none; overflow:visible; width:100%; min-width:0;
    }
    #joint-own-posts .joint-comment-form {
      position:sticky; bottom:0; z-index:5; flex:0 0 auto;
      background:#fff; padding:10px 0 calc(10px + env(safe-area-inset-bottom));
      border-top:1px solid #eee7f5;
    }
  `;
  jointCommentUiStyle.textContent += `
    /* Personal profile posts only: compact comment/reply cards and reaction controls. */
    #joint-own-posts .joint-comment-panel { max-height:58vh!important; }
    #joint-own-posts .joint-own-comment-list { gap:4px!important; padding:6px 1px 4px!important; }
    #joint-own-posts .joint-own-comment-list [data-joint-comment-id] { padding:6px 8px!important; margin:0!important; border-radius:10px!important; }
    #joint-own-posts .joint-own-comment-list [data-joint-comment-id] > div:first-child { gap:6px!important; }
    #joint-own-posts .joint-own-comment-list [data-joint-comment-id] a[style*="width:34px"] { width:28px!important; height:28px!important; flex-basis:28px!important; }
    #joint-own-posts .joint-own-comment-list [data-joint-comment-id] p { margin:3px 0!important; font-size:13.5px!important; font-weight:600!important; line-height:1.22!important; }
    #joint-own-posts .joint-comment-reaction-row { gap:4px!important; margin:3px 0!important; min-height:0!important; }
    #joint-own-posts .joint-comment-reaction-row button { touch-action:manipulation; }
    #joint-own-posts .joint-own-comment-list [data-joint-comment-id] { font-weight:600!important; }
    #joint-own-posts .joint-comment-reaction-row .social-comment-reaction-count { font-size:13px!important;font-weight:600!important; }
    #joint-own-posts .joint-comment-reaction-row .joint-comment-reaction-picker:not([hidden]) { display:flex!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:center!important;gap:4px!important;width:max-content!important;max-width:100%!important;padding:4px 6px!important;margin:2px 0!important;border-radius:999px!important; }
    #joint-own-posts .joint-comment-reaction-row .joint-comment-reaction-picker[hidden] { display:none!important; }
    #joint-own-posts .joint-comment-reaction-row .joint-comment-reaction-picker button { width:28px!important;height:28px!important;min-width:28px!important;font-size:17px!important; }
    #joint-own-posts .joint-operation-progress { display:none!important;visibility:hidden!important;height:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important; }
    #joint-own-posts .joint-own-media-stage .joint-operation-progress { display:none!important; }
    #joint-own-posts .joint-reply-area { margin:3px 0 0!important; gap:2px!important; }
    #joint-own-posts .joint-reply-list { padding:3px 0 2px 5px!important; gap:3px!important; }
    #joint-own-posts .joint-reply-list [data-joint-comment-id] { padding:5px 7px!important; }
    #joint-own-posts .joint-comment-form { padding:5px 0 calc(5px + env(safe-area-inset-bottom))!important; }
    #joint-own-posts .joint-operation-progress { display:none!important; height:0!important; margin:0!important; padding:0!important; }
  `;
  document.head.appendChild(jointCommentUiStyle);
  // Permanently suppress injected operation bars inside personal-profile post cards only.
  const removeProfilePostLoadingBars = root => {
    if (!root) return;
    if (root.matches?.('#joint-own-posts .joint-operation-progress')) root.remove();
    root.querySelectorAll?.('#joint-own-posts .joint-operation-progress').forEach(node => node.remove());
  };
  const profilePostsRoot = document.getElementById('joint-own-posts');
  if (profilePostsRoot) {
    removeProfilePostLoadingBars(profilePostsRoot);
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => { if (node.nodeType === 1) removeProfilePostLoadingBars(node); }))).observe(profilePostsRoot, { childList:true, subtree:true });
  }
  jointCommentUiStyle.textContent += `
    /* Shared comment sizing across Home, member profiles and Social. */
    #joint-own-posts .joint-comment-panel{max-height:66vh!important;min-height:0!important;overflow:hidden!important;width:100%!important}
    #joint-own-posts .joint-own-comment-list{max-height:58vh!important;min-height:50px!important;width:100%!important;min-width:0!important;box-sizing:border-box!important}
    #joint-own-posts .joint-own-comment-list>div{flex:0 0 auto!important;align-self:stretch!important;min-width:0!important;width:auto!important;max-width:100%!important;height:auto!important;min-height:fit-content!important;box-sizing:border-box!important;overflow-wrap:anywhere;word-break:break-word}
    #joint-own-posts .joint-reply-area,#joint-own-posts .joint-reply-list{flex:0 0 auto!important;min-width:0!important;width:100%!important;max-width:100%!important;max-height:none!important;overflow:visible!important;box-sizing:border-box!important}
    
    #joint-own-posts .joint-reply-list>div{flex:0 0 auto!important;align-self:stretch!important;min-width:0!important;width:auto!important;max-width:100%!important;height:auto!important;min-height:fit-content!important;box-sizing:border-box!important;overflow-wrap:anywhere;word-break:break-word}
    #joint-own-posts .joint-comment-form{flex:0 0 auto!important;min-width:0!important;width:100%!important;box-sizing:border-box!important}
  `;


  // Compact profile presentation and accessible, card-based editor toggles.
  const jointProfileUiStyle = document.createElement('style');
  jointProfileUiStyle.id = 'joint-profile-compact-styles';
  jointProfileUiStyle.textContent = `
    #joint-profile-summary.joint-profile-card-cover-layout{display:grid;grid-template-columns:92px minmax(0,1fr);grid-template-rows:120px auto auto auto;align-items:center;column-gap:15px;row-gap:15px}
    #joint-profile-summary .joint-profile-cover{grid-column:1/-1;grid-row:1;position:relative;width:100%;height:120px;box-sizing:border-box;border:4px solid transparent;border-radius:17px;background:linear-gradient(135deg,#5422b8,#e5d5ff,#7541db,#fff) border-box;overflow:hidden;box-shadow:0 0 0 2px #fff,0 5px 16px #7541db30}
    #joint-profile-summary .joint-profile-cover:before{content:"";position:absolute;inset:4px;border-radius:10px;background:linear-gradient(125deg,#25143f,#5a2bb3 50%,#d8c5ff)}
    #joint-profile-summary .joint-profile-cover img{position:absolute;inset:4px;width:calc(100% - 8px);height:calc(100% - 8px);object-fit:contain;object-position:center;background:#25143f;border-radius:10px}
    #joint-profile-summary .joint-profile-cover span{position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-weight:900;letter-spacing:.12em;text-shadow:0 2px 8px #0008}
    #joint-profile-summary .joint-profile-photo{grid-row:2!important;margin-top:-50px!important;z-index:2}
    #joint-profile-summary .joint-profile-details{grid-row:2!important}
    #joint-profile-summary .joint-follow-stats{grid-row:3!important}
    #joint-profile-summary .joint-profile-interest-section{grid-row:4!important}
    @media(max-width:480px){#joint-profile-summary .joint-profile-cover{height:100px}#joint-profile-summary .joint-profile-photo{margin-top:-42px!important}}
    /* Profile summary layout: identity beside avatar, full-width stats and interests below. */
    #joint-profile-summary{display:grid;grid-template-columns:92px minmax(0,1fr);grid-template-rows:auto auto auto;align-items:center;column-gap:15px;row-gap:15px;padding:16px!important;border:1px solid #e7def4;border-radius:20px;background:linear-gradient(145deg,#fff 0%,#fcfaff 58%,#f8f3ff 100%);box-shadow:0 10px 28px rgba(57,31,94,.075),inset 0 1px 0 rgba(255,255,255,.95);box-sizing:border-box;width:100%;min-width:0}
    #joint-profile-summary .joint-profile-photo{position:relative!important;overflow:visible!important;appearance:none;-webkit-appearance:none;grid-column:1;grid-row:1;display:grid;place-items:center;width:92px;height:92px;min-width:92px;padding:4px;border:0;border-radius:50%;overflow:hidden;background:conic-gradient(from 210deg,#5422b8,#a879ff 24%,#e5d5ff 43%,#7541db 64%,#49209e 82%,#5422b8);color:#fff;font-family:inherit;font-size:25px;font-weight:800;line-height:1;cursor:pointer;box-shadow:0 0 0 3px #fff,0 0 0 5px rgba(128,83,218,.22),0 8px 20px rgba(75,40,145,.2);touch-action:manipulation;transition:box-shadow .2s ease,transform .2s ease}
    #joint-profile-summary .joint-profile-photo.joint-avatar-verified{overflow:visible!important}
    #joint-profile-summary .joint-profile-photo:focus-visible{outline:3px solid #9b75ed;outline-offset:5px}
    #joint-profile-summary .joint-profile-photo:active{transform:scale(.98)}
    #joint-profile-summary .joint-profile-photo img{position:absolute!important;inset:4px!important;display:block!important;width:calc(100% - 8px)!important;height:calc(100% - 8px)!important;min-width:calc(100% - 8px)!important;min-height:calc(100% - 8px)!important;max-width:none!important;max-height:none!important;aspect-ratio:1/1!important;object-fit:cover!important;object-position:center!important;overflow:hidden!important;clip-path:circle(50%)!important;border:2px solid #fff!important;border-radius:50%!important;box-sizing:border-box!important}
    #joint-profile-summary .joint-profile-details{grid-column:2;grid-row:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:5px}
    #joint-profile-summary .joint-profile-details h2{margin:0;color:#211a2b;font-size:1.18rem;line-height:1.2;overflow-wrap:anywhere}
    #joint-profile-summary .joint-profile-details>p{margin:0;line-height:1.4;overflow-wrap:anywhere}
    #joint-profile-summary .joint-profile-details>p.muted{color:#777486;font-size:.84rem}
    #joint-profile-summary .joint-follow-stats{grid-column:1/-1;grid-row:2;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:stretch;gap:8px;width:100%;min-width:0;margin:0}
    #joint-profile-summary .joint-follow-pill{display:flex;align-items:center;justify-content:center;gap:5px;min-width:0;width:100%;box-sizing:border-box;padding:9px 5px;border:1px solid #e6dcf7;border-radius:12px;background:linear-gradient(180deg,#fff 0%,#faf7ff 100%);color:#5424a9;font-size:clamp(10px,2.7vw,12px);font-weight:700;line-height:1.25;white-space:nowrap;box-shadow:0 2px 7px rgba(74,39,130,.045)}
    #joint-profile-summary .joint-follow-pill strong{color:#292238;font-size:inherit}
    #joint-profile-summary .joint-profile-interest-section{grid-column:1/-1;grid-row:3;min-width:0;width:100%;margin:0}
    #joint-profile-summary .joint-profile-interest-heading{margin:0 0 9px;color:#777486;font-size:.9rem;font-weight:600}
    #joint-profile-summary .joint-profile-interests{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;width:100%;min-width:0;margin:0}
    #joint-profile-summary .joint-profile-interest{display:inline-flex;align-items:center;justify-content:center;max-width:100%;min-width:0;box-sizing:border-box;padding:7px 12px;border:1px solid #e5d9fb;border-radius:999px;background:linear-gradient(135deg,#f4efff 0%,#ebe2ff 100%);color:#5424b5;font-size:11px;font-weight:700;line-height:1.25;overflow-wrap:anywhere;box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 2px 5px rgba(83,43,150,.045)}
    #profile-edit-panel[hidden],#create-post-panel[hidden]{display:none!important}
    @media(max-width:380px){#joint-profile-summary{grid-template-columns:80px minmax(0,1fr);column-gap:12px;row-gap:13px;padding:13px!important}#joint-profile-summary .joint-profile-photo{width:80px;height:80px;min-width:80px}#joint-profile-summary .joint-follow-stats{gap:5px}#joint-profile-summary .joint-follow-pill{gap:3px;padding:8px 3px;font-size:10px}#joint-profile-summary .joint-profile-interest{padding:7px 10px}}

    /* Updated personal profile card: avatar overlaps the cover edge; profile details use the full card width below it. */
    #joint-profile-summary.joint-profile-card-cover-layout{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:120px auto auto auto auto!important;align-items:start!important;row-gap:14px!important}
    #joint-profile-summary .joint-profile-cover{grid-column:1/-1!important;grid-row:1!important;width:100%!important;height:120px!important}
    #joint-profile-summary .joint-profile-photo{grid-column:1!important;grid-row:1!important;justify-self:start!important;align-self:end!important;width:92px!important;height:92px!important;min-width:92px!important;min-height:92px!important;margin:0 0 -46px 18px!important;z-index:3!important}
    #joint-profile-summary .joint-profile-details{grid-column:1/-1!important;grid-row:2!important;width:100%!important;box-sizing:border-box!important;padding-top:48px!important;align-items:flex-start!important}
    #joint-profile-summary .joint-follow-stats{grid-column:1/-1!important;grid-row:3!important}
    #joint-profile-summary .joint-profile-interest-section{grid-column:1/-1!important;grid-row:4!important}
    #joint-profile-summary .joint-profile-post-switch{grid-column:1/-1!important;grid-row:5!important}
    @media(max-width:480px){#joint-profile-summary.joint-profile-card-cover-layout{grid-template-rows:100px auto auto auto auto!important}#joint-profile-summary .joint-profile-cover{height:100px!important}#joint-profile-summary .joint-profile-photo{width:84px!important;height:84px!important;min-width:84px!important;min-height:84px!important;margin:0 0 -42px 14px!important}#joint-profile-summary .joint-profile-details{padding-top:44px!important}}
  `;
  document.head.appendChild(jointProfileUiStyle);

  const jointOwnMediaStyle=document.createElement('style');
  jointOwnMediaStyle.id='joint-own-profile-media-experience';
  jointOwnMediaStyle.textContent=`
    #joint-own-posts .joint-own-media-stage{position:relative;isolation:isolate;width:100%;margin:12px 0 0;background:#09070d;overflow:hidden;border-radius:16px;min-height:180px;}
    #joint-own-posts .joint-own-media-stage .joint-post-media{display:block;width:100%;height:auto;max-width:none;max-height:78vh;min-height:180px;object-fit:contain;margin:0;border-radius:0;background:#09070d;}
    @media(max-width:700px){#joint-own-posts .joint-own-media-stage{width:100vw;max-width:100vw;position:relative;left:50%;transform:translateX(-50%);border-radius:0;margin:12px 0 0;}#joint-own-posts .joint-own-media-stage .joint-post-media{width:100%;max-height:78vh;min-height:220px;object-fit:contain}}
    #joint-own-posts .joint-own-media-top{position:absolute;z-index:5;top:0;left:0;right:0;display:flex;align-items:center;gap:8px;padding:12px 10px;background:linear-gradient(180deg,rgba(0,0,0,.58),rgba(0,0,0,0));color:#fff;}
    #joint-own-posts .joint-own-media-top .joint-post-head{display:flex;align-items:center;gap:8px;min-width:0;flex:1;margin:0;color:#fff}
    #joint-own-posts .joint-own-media-top .joint-post-head a{color:#fff!important;text-shadow:0 1px 4px #0008}
    #joint-own-posts .joint-own-media-top .joint-own-post-avatar{width:38px!important;height:38px!important;flex-basis:38px!important;border:1.5px solid rgba(255,255,255,.75);box-shadow:0 2px 8px #0005}
    #joint-own-posts .joint-own-media-top .joint-post-head small{display:none}
    #joint-own-posts .joint-own-media-top .joint-post-menu-wrap{margin-left:auto;flex:0 0 auto}
    #joint-own-posts .joint-own-media-top .joint-post-menu{width:38px;height:38px;border:1px solid rgba(255,255,255,.25);border-radius:50%;background:rgba(255,255,255,.15);backdrop-filter:blur(12px);color:#fff;font-size:24px}
    #joint-own-posts .joint-own-media-caption-toggle{flex:0 0 auto;width:36px;height:36px;border:1px solid rgba(255,255,255,.25);border-radius:50%;background:rgba(255,255,255,.12);backdrop-filter:blur(12px);color:#fff;font-weight:900;border:0;box-shadow:none}
    #joint-own-posts .joint-own-media-caption{position:absolute;z-index:6;top:8px;left:10px;right:10px;max-height:34%;overflow:auto;padding:10px 12px;border-radius:12px;background:rgba(15,12,20,.48);backdrop-filter:blur(14px);color:#fff;white-space:pre-wrap;line-height:1.45;font-size:.93rem}
    #joint-own-posts .joint-own-media-bottom{position:absolute;z-index:5;left:0;right:0;bottom:0;padding:28px 6px 8px;background:linear-gradient(0deg,rgba(0,0,0,.58),rgba(0,0,0,0));}
    #joint-own-posts .joint-own-media-bottom .joint-profile-interactions{margin:0!important;padding:0!important;border:0!important}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action-row{display:flex;align-items:center;justify-content:space-around;gap:4px;width:100%;}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:0;min-height:42px;padding:3px 8px;border:0;border-radius:999px;background:rgba(255,255,255,.14);backdrop-filter:blur(12px);color:#fff;box-shadow:0 1px 6px #0003}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-count{color:#fff;font-size:11px;font-weight:800;text-shadow:0 1px 4px #000}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-icon svg{width:23px;height:23px;stroke:#fff}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action.selected{color:#ff5c82;background:rgba(255,255,255,.22)}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action.selected .jp-icon svg{stroke:#ff5c82}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action:disabled{opacity:1}
    #joint-own-posts .joint-own-media-stage~.joint-profile-interactions{margin-top:12px}
    #joint-own-posts .joint-own-media-stage~.joint-profile-interactions>.joint-profile-action-row{display:none}
    .joint-own-comment-sheet{position:fixed!important;z-index:2147482000!important;left:0!important;right:0!important;bottom:0!important;width:100vw!important;max-width:100vw!important;height:min(68vh,650px)!important;max-height:68vh!important;min-height:220px!important;margin:0!important;padding:14px 14px calc(12px + env(safe-area-inset-bottom))!important;box-sizing:border-box!important;border-radius:22px 22px 0 0!important;background:#fff!important;box-shadow:0 -12px 40px #0003!important;overflow:hidden!important;display:flex!important;flex-direction:column!important;}
    .joint-own-comment-sheet:before{content:'Comments';display:block;flex:0 0 auto;text-align:center;font-weight:850;font-size:1.05rem;padding:0 0 10px;border-bottom:1px solid #eee8f4;margin-bottom:8px;color:#211b2b}
    .joint-own-comment-sheet .joint-own-comment-list{flex:1 1 auto!important;min-height:0!important;max-height:none!important;overflow-y:auto!important}
    .joint-own-comment-sheet .joint-comment-form{flex:0 0 auto!important;background:#fff!important}
    .joint-own-comment-backdrop{position:fixed;inset:0;z-index:2147481999;background:rgba(12,8,20,.35);}
    @media(min-width:701px){.joint-own-comment-sheet{left:50%!important;right:auto!important;transform:translateX(-50%);width:min(680px,94vw)!important;border-radius:22px 22px 0 0!important}}

    /* Refined TikTok-style media treatment: no framing, bars, pills or dark footer. */
    #joint-own-posts .joint-own-media-stage{
      background:transparent!important;border:0!important;box-shadow:none!important;border-radius:0!important;
      overflow:hidden!important;min-height:0!important;margin:12px 0 0!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-post-media{
      display:block!important;width:100%!important;height:auto!important;max-width:100%!important;
      max-height:82vh!important;min-height:0!important;object-fit:contain!important;
      background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;
    }
    @media(max-width:700px){
      #joint-own-posts .joint-own-media-stage{width:100vw!important;max-width:100vw!important;left:50%!important;transform:translateX(-50%)!important;margin:10px 0 0!important;background:transparent!important}
      #joint-own-posts .joint-own-media-stage .joint-post-media{width:100vw!important;max-height:82vh!important;min-height:0!important;background:transparent!important;object-fit:contain!important}
    }
    #joint-own-posts .joint-own-media-top{
      display:flex!important;align-items:center!important;gap:10px!important;padding:12px 14px!important;
      background:transparent!important;color:#fff!important;pointer-events:none!important;
    }
    #joint-own-posts .joint-own-media-top .joint-post-head{display:contents!important}
    #joint-own-posts .joint-own-media-top .joint-own-post-avatar{
      order:1!important;display:block!important;position:relative!important;
      width:48px!important;height:48px!important;min-width:48px!important;min-height:48px!important;
      max-width:48px!important;max-height:48px!important;flex:0 0 48px!important;flex-shrink:0!important;
      aspect-ratio:1/1!important;box-sizing:border-box!important;overflow:hidden!important;
      border-radius:50%!important;clip-path:circle(50%)!important;
      border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;
    }
    #joint-own-posts .joint-own-media-top .joint-own-post-avatar img{
      display:block!important;position:absolute!important;inset:0!important;
      width:100%!important;height:100%!important;min-width:100%!important;min-height:100%!important;
      max-width:100%!important;max-height:100%!important;aspect-ratio:1/1!important;
      object-fit:cover!important;object-position:center center!important;
      box-sizing:border-box!important;border:0!important;border-radius:50%!important;
      overflow:hidden!important;clip-path:circle(50%)!important;flex:none!important;
    }
    #joint-own-posts .joint-own-media-top .joint-post-head>div:not(.joint-post-menu-wrap){order:2!important;flex:0 1 auto!important;min-width:0!important}
    #joint-own-posts .joint-own-media-top .joint-post-head a{
      color:#fff!important;font-size:1.08rem!important;font-weight:900!important;letter-spacing:.01em!important;
      text-shadow:0 2px 7px rgba(0,0,0,.8)!important;
    }
    #joint-own-posts .joint-own-media-top .joint-post-head small{display:none!important}
    #joint-own-posts .joint-own-media-caption-toggle{
      order:3!important;pointer-events:auto!important;width:auto!important;height:auto!important;min-width:0!important;
      padding:5px 2px!important;border:0!important;border-radius:0!important;background:transparent!important;
      box-shadow:none!important;backdrop-filter:none!important;color:#fff!important;font-size:1.05rem!important;
      font-weight:950!important;text-shadow:0 2px 7px rgba(0,0,0,.85)!important;
    }
    #joint-own-posts .joint-own-media-top .joint-post-menu-wrap{order:4!important;margin-left:auto!important;pointer-events:auto!important}
    #joint-own-posts .joint-own-media-top .joint-post-menu{
      width:auto!important;height:auto!important;min-width:0!important;padding:4px 2px!important;
      border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;
      backdrop-filter:none!important;color:#fff!important;font-size:2rem!important;font-weight:950!important;
      line-height:1!important;text-shadow:0 2px 7px rgba(0,0,0,.85)!important;
    }
    #joint-own-posts .joint-own-media-caption{
      top:68px!important;left:14px!important;right:14px!important;max-height:42%!important;
      padding:5px 0!important;border:0!important;border-radius:0!important;background:transparent!important;
      box-shadow:none!important;backdrop-filter:none!important;color:#fff!important;font-weight:700!important;
      text-shadow:0 2px 7px rgba(0,0,0,.9)!important;pointer-events:auto!important;
    }
    #joint-own-posts .joint-own-media-bottom{
      left:0!important;right:0!important;bottom:0!important;padding:8px 8px max(12px,env(safe-area-inset-bottom))!important;
      background:transparent!important;box-shadow:none!important;pointer-events:none!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-interactions{background:transparent!important;border:0!important;box-shadow:none!important}
    #joint-own-posts .joint-own-media-bottom .joint-profile-action-row{
      display:flex!important;align-items:center!important;justify-content:space-around!important;gap:4px!important;
      width:100%!important;background:transparent!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action{
      pointer-events:auto!important;display:flex!important;flex-direction:column!important;align-items:center!important;
      justify-content:center!important;gap:2px!important;min-width:0!important;min-height:0!important;
      padding:2px 5px!important;border:0!important;border-radius:0!important;outline:0!important;
      background:transparent!important;box-shadow:none!important;backdrop-filter:none!important;color:#fff!important;
      font-weight:950!important;text-shadow:0 2px 7px rgba(0,0,0,.95)!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-icon{
      font-size:clamp(27px,7vw,36px)!important;font-weight:950!important;line-height:1.05!important;
      filter:drop-shadow(0 2px 4px rgba(0,0,0,.8))!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-icon svg{
      width:clamp(27px,7vw,36px)!important;height:clamp(27px,7vw,36px)!important;
      stroke:#fff!important;stroke-width:2.5!important;filter:drop-shadow(0 2px 4px rgba(0,0,0,.8))!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-count{
      color:#fff!important;font-size:clamp(12px,3.2vw,15px)!important;font-weight:950!important;
      text-shadow:0 2px 7px rgba(0,0,0,.95)!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action.selected,
    #joint-own-posts .joint-own-media-bottom .joint-profile-action.selected .jp-icon svg{
      color:#ff416d!important;stroke:#ff416d!important;background:transparent!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action:disabled{opacity:1!important}
    #joint-own-posts .joint-own-media-stage~.joint-profile-interactions{margin-top:0!important;padding:0!important;border:0!important;background:transparent!important}

    /* V3: remove the final video footer/letterbox and keep native-style controls subtle. */
    #joint-own-posts .joint-own-media-stage{background:transparent!important;border:0!important;box-shadow:none!important;overflow:hidden!important}
    /* Personal profile: full-size shared player with the seek bar and time display enabled. */
    #joint-own-posts .joint-own-media-stage .joint-video-player{position:absolute!important;inset:0!important;display:block!important;width:100%!important;max-width:100%!important;height:100%!important;min-height:0!important;aspect-ratio:auto!important;margin:0!important;padding:0!important;overflow:hidden!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important}
    #joint-own-posts .joint-own-media-stage .joint-video-player>video{display:block!important;width:100%!important;height:100%!important;max-height:100%!important;min-height:0!important;aspect-ratio:auto!important;object-fit:contain!important;object-position:center!important;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important}
    #joint-own-posts .joint-own-media-stage .joint-video-controls{position:absolute!important;left:0!important;right:0!important;bottom:62px!important;z-index:8!important;display:grid!important;grid-template-columns:minmax(0,1fr) auto auto!important;grid-template-rows:auto auto!important;align-items:center!important;gap:7px 9px!important;padding:22px 12px 10px!important;background:linear-gradient(transparent,rgba(0,0,0,.86))!important;opacity:0!important;visibility:hidden!important;pointer-events:none!important;box-shadow:none!important}
    #joint-own-posts .joint-own-media-stage .joint-video-player.joint-controls-visible .joint-video-controls{display:grid!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}
    #joint-own-posts .joint-own-media-stage .joint-video-controls input[type=range]{display:block!important;grid-column:1/-1!important;grid-row:1!important;width:100%!important;min-width:0!important;height:20px!important;}
    #joint-own-posts .joint-own-media-stage .joint-video-controls .joint-video-time{display:block!important;grid-column:1!important;grid-row:2!important;}
    #joint-own-posts .joint-own-media-stage .joint-video-controls button{min-width:38px!important;width:38px!important;height:38px!important;padding:0!important;border:0!important;border-radius:50%!important;background:rgba(0,0,0,.32)!important;color:#fff!important;font-size:17px!important;box-shadow:none!important}
    #joint-own-posts .joint-own-media-bottom{bottom:0!important;padding:6px 8px 9px!important;background:transparent!important}
    #joint-own-posts .joint-own-media-caption{top:64px!important;bottom:76px!important;left:12px!important;right:12px!important;max-height:none!important;overflow-y:auto!important;overscroll-behavior:contain!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;word-break:break-word!important;padding:9px 10px!important;border-radius:10px!important;background:rgba(0,0,0,.42)!important;text-shadow:0 1px 4px #000!important}
    #joint-own-posts .joint-post-menu-wrap{position:relative!important;z-index:20!important}
    #joint-own-posts .joint-post-menu-popover{position:absolute!important;top:calc(100% + 5px)!important;right:0!important;left:auto!important;z-index:2147481000!important;min-width:156px!important;max-width:min(220px,70vw)!important;padding:7px!important;border:1px solid #eee8f4!important;border-radius:13px!important;background:#fff!important;color:#241b30!important;box-shadow:0 8px 28px rgba(20,10,35,.22)!important}
    #joint-own-posts .joint-post-menu-popover[hidden]{display:none!important}
    #joint-own-posts .joint-post-menu-popover button{display:block!important;width:100%!important;padding:11px 12px!important;border:0!important;border-radius:8px!important;background:transparent!important;color:#241b30!important;text-align:left!important;font:600 14px system-ui,sans-serif!important}
    #joint-own-posts .joint-post-menu-popover button:active{background:#f4effb!important}
    .joint-own-comment-sheet{touch-action:pan-y!important;overscroll-behavior:contain!important}
    .joint-own-comment-sheet .joint-comment-sheet-handle{display:flex!important;align-items:center!important;justify-content:center!important;flex:0 0 20px!important;width:100%!important;min-height:20px!important;margin:-3px 0 6px!important;touch-action:none!important;cursor:grab!important}
    .joint-own-comment-sheet .joint-comment-sheet-handle:after{content:"";display:block;width:42px;height:5px;border-radius:999px;background:#d8d2df}
    html.joint-comment-sheet-open,body.joint-comment-sheet-open{overflow:hidden!important;overscroll-behavior:none!important}

    #joint-own-posts .joint-own-media-top .joint-own-post-avatar{
      width:40px!important;height:40px!important;min-width:40px!important;min-height:40px!important;
      max-width:40px!important;max-height:40px!important;flex:0 0 40px!important;
      padding:1px!important;box-sizing:border-box!important;border:1.5px solid #a98be0!important;
      border-radius:50%!important;clip-path:circle(50%)!important;background:#eee5ff!important;
      overflow:hidden!important;box-shadow:0 1px 4px rgba(75,40,145,.12)!important;
    }
    #joint-own-posts .joint-own-media-top .joint-own-post-avatar img{
      inset:1px!important;width:calc(100% - 2px)!important;height:calc(100% - 2px)!important;
      min-width:calc(100% - 2px)!important;min-height:calc(100% - 2px)!important;
      max-width:calc(100% - 2px)!important;max-height:calc(100% - 2px)!important;
      border:0!important;border-radius:50%!important;clip-path:circle(50%)!important;object-fit:cover!important;
    }
    @media(max-width:700px){
      #joint-own-posts{width:100vw!important;max-width:100vw!important;margin-left:calc(50% - 50vw)!important;margin-right:calc(50% - 50vw)!important;padding:0!important;box-sizing:border-box!important;background:transparent!important;border:0!important;box-shadow:none!important;}
      #joint-own-posts>.joint-user-post{display:block!important;width:100vw!important;max-width:100vw!important;margin:0 0 12px!important;padding:0!important;
        border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;box-sizing:border-box!important;overflow:visible!important;}
      #joint-own-posts .joint-own-media-stage{width:100vw!important;max-width:100vw!important;margin:0!important;
        left:0!important;transform:none!important;border-radius:0!important;background:transparent!important;}
      #joint-own-posts .joint-own-media-stage .joint-post-media{width:100vw!important;max-width:100vw!important;
        object-fit:contain!important;background:transparent!important;}
    }

    /* Own-profile video posts: vertical reaction rail and compact single-row controls.
       These selectors target the actual #joint-own-posts renderer, not member-profile.html. */
    #joint-own-posts .joint-own-media-bottom{
      position:absolute!important;inset:0!important;z-index:12!important;
      padding:0!important;background:transparent!important;pointer-events:none!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-interactions{
      position:absolute!important;right:8px!important;bottom:82px!important;left:auto!important;
      width:auto!important;max-width:calc(100% - 16px)!important;margin:0!important;padding:0!important;
      border:0!important;background:transparent!important;box-shadow:none!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action-row{
      display:flex!important;flex-direction:column!important;align-items:center!important;
      justify-content:flex-end!important;gap:9px!important;width:auto!important;
      transform:translate(132px,250px)!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action{
      display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;
      width:48px!important;min-width:48px!important;height:48px!important;min-height:48px!important;
      padding:2px!important;gap:2px!important;border:0!important;border-radius:0!important;
      background:transparent!important;box-shadow:none!important;backdrop-filter:none!important;
      color:#fff!important;font-weight:950!important;text-shadow:0 2px 7px #000!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-icon{
      display:flex!important;align-items:center!important;justify-content:center!important;
      font-size:clamp(27px,7vw,35px)!important;font-weight:950!important;line-height:1!important;
      filter:drop-shadow(0 2px 4px #000c)!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-icon svg{
      width:30px!important;height:30px!important;stroke:#fff!important;stroke-width:2.7!important;
      filter:drop-shadow(0 2px 4px #000c)!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action .jp-count{
      display:inline-flex!important;position:static!important;min-width:0!important;height:auto!important;
      padding:0!important;background:transparent!important;color:#fff!important;
      font-size:12px!important;font-weight:950!important;text-shadow:0 2px 7px #000!important;
    }
    #joint-own-posts .joint-own-media-bottom .joint-profile-action.selected,
    #joint-own-posts .joint-own-media-bottom .joint-profile-action.selected .jp-icon,
    #joint-own-posts .joint-own-media-bottom .joint-profile-action.selected .jp-icon svg{
      color:#ff416d!important;stroke:#ff416d!important;background:transparent!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls{
      position:absolute!important;left:0!important;right:0!important;bottom:0!important;z-index:15!important;
      display:grid!important;grid-template-columns:22px 22px minmax(0,1fr) auto!important;
      grid-template-rows:24px!important;align-items:center!important;gap:0 8px!important;
      padding:6px 10px 8px!important;margin:0!important;border:0!important;border-radius:0!important;
      outline:0!important;box-shadow:none!important;background:linear-gradient(transparent,rgba(0,0,0,.5))!important;
      opacity:1!important;visibility:visible!important;pointer-events:auto!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls button:first-child{grid-column:1!important;grid-row:1!important}
    #joint-own-posts .joint-own-media-stage .joint-video-controls button:last-child{grid-column:2!important;grid-row:1!important}
    #joint-own-posts .joint-own-media-stage .joint-video-controls input[type=range]{
      grid-column:3!important;grid-row:1!important;width:100%!important;min-width:30px!important;
      height:5px!important;min-height:5px!important;margin:0!important;padding:0!important;
      border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;
      accent-color:#a875f4!important;-webkit-appearance:none!important;appearance:none!important;touch-action:pan-y!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls input[type=range]::-webkit-slider-runnable-track{
      height:3px!important;background:rgba(235,230,245,.62)!important;border:0!important;border-radius:999px!important;box-shadow:none!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls input[type=range]::-moz-range-track{
      height:3px!important;background:rgba(235,230,245,.62)!important;border:0!important;border-radius:999px!important;box-shadow:none!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls input[type=range]::-webkit-slider-thumb{
      -webkit-appearance:none!important;width:13px!important;height:13px!important;margin-top:-5px!important;
      border:0!important;border-radius:50%!important;background:#a875f4!important;box-shadow:none!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls input[type=range]::-moz-range-thumb{
      width:13px!important;height:13px!important;border:0!important;border-radius:50%!important;background:#a875f4!important;box-shadow:none!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls .joint-video-time{
      grid-column:4!important;grid-row:1!important;display:block!important;color:#fff!important;
      font-size:10px!important;line-height:1!important;white-space:nowrap!important;text-shadow:0 1px 4px #000!important;
    }
    #joint-own-posts .joint-own-media-stage .joint-video-controls button{
      width:22px!important;min-width:22px!important;height:22px!important;padding:0!important;
      border:0!important;border-radius:0!important;background:transparent!important;color:#fff!important;
      font-size:12px!important;line-height:1!important;box-shadow:none!important;
    }
    @media(max-width:700px){
      #joint-own-posts .joint-own-media-bottom .joint-profile-interactions{right:7px!important;bottom:74px!important}
      #joint-own-posts .joint-own-media-bottom .joint-profile-action{width:43px!important;min-width:43px!important;height:46px!important;min-height:46px!important}
      #joint-own-posts .joint-own-media-bottom .joint-profile-action-row{gap:7px!important}
      #joint-own-posts .joint-own-media-stage .joint-video-controls{grid-template-columns:20px 20px minmax(0,1fr) auto!important;gap:0 7px!important;padding:5px 8px 7px!important}
      #joint-own-posts .joint-own-media-stage .joint-video-controls button{width:20px!important;min-width:20px!important;height:20px!important;font-size:11px!important}
    }
  `;
  document.head.appendChild(jointOwnMediaStyle);


  // Full-screen preview for animated stickers already posted in comments.
  // This is delegated so it also works for comments rendered after refreshes.
  function openJointStickerPreview(sticker) {
    if (!sticker || document.querySelector('.joint-sticker-preview-overlay')) return;

    const overlay = document.createElement('div');
    overlay.className = 'joint-sticker-preview-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Animated sticker preview');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:24px;background:rgba(10,8,16,.94);';

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'joint-sticker-preview-close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close animated sticker preview');
    close.style.cssText = 'position:absolute;top:calc(14px + env(safe-area-inset-top));right:16px;z-index:2;width:48px;height:48px;border:0;border-radius:50%;background:#fff;color:#241735;font-size:36px;font-weight:500;line-height:1;display:grid;place-items:center;cursor:pointer;box-shadow:0 3px 18px rgba(0,0,0,.35);';

    const stage = document.createElement('div');
    stage.style.cssText = 'display:flex;align-items:center;justify-content:center;width:100%;height:100%;min-width:0;min-height:0;';

    let preview;
    if (sticker.tagName === 'VIDEO') {
      preview = document.createElement('video');
      preview.src = sticker.currentSrc || sticker.src;
      preview.muted = true;
      preview.defaultMuted = true;
      preview.loop = true;
      preview.autoplay = true;
      preview.playsInline = true;
      preview.controls = false;
      preview.preload = 'auto';
      preview.setAttribute('muted', '');
      preview.setAttribute('autoplay', '');
      preview.setAttribute('loop', '');
      preview.setAttribute('playsinline', '');
      preview.setAttribute('webkit-playsinline', '');
      preview.addEventListener('loadeddata', () => preview.play().catch(() => {}), { once: true });
    } else if (sticker.tagName === 'IMG') {
      preview = document.createElement('img');
      preview.src = sticker.currentSrc || sticker.src;
      preview.alt = sticker.alt || 'Animated sticker';
      preview.decoding = 'async';
    } else {
      preview = document.createElement('div');
      preview.textContent = sticker.textContent || '';
      preview.setAttribute('aria-label', 'Animated sticker');
    }
    preview.style.cssText = 'display:block;width:auto;height:auto;max-width:min(88vw,900px);max-height:82vh;object-fit:contain;object-position:center;border:0;border-radius:12px;background:transparent;box-shadow:0 12px 50px rgba(0,0,0,.3);';
    if (preview.tagName === 'DIV') {
      preview.style.width = 'min(88vw, 900px)';
      preview.style.height = 'min(82vh, 900px)';
      preview.style.fontSize = 'min(58vw, 340px)';
      preview.style.lineHeight = '1';
      preview.style.textAlign = 'center';
      preview.style.display = 'grid';
      preview.style.placeItems = 'center';
      preview.style.boxShadow = 'none';
    }

    stage.appendChild(preview);
    overlay.append(stage, close);
    const previousOverflow = document.body.style.overflow;
    const closePreview = () => {
      if (preview.tagName === 'VIDEO') {
        preview.pause();
        preview.removeAttribute('src');
        preview.load();
      }
      overlay.remove();
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onPreviewKeydown);
    };
    const onPreviewKeydown = event => {
      if (event.key === 'Escape') closePreview();
    };
    close.addEventListener('click', closePreview);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closePreview();
    });
    stage.addEventListener('click', event => {
      if (event.target === stage) closePreview();
      else event.stopPropagation();
    });
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onPreviewKeydown);
    close?.focus?.();
    if (preview.tagName === 'VIDEO') preview.play().catch(() => {});
  }

  // Profile-only overlay stacking: keep dialogs and media previews above the
  // comments sheet, sticker picker, and any transformed card stacking contexts.
  const jointProfileOverlayGuard = document.createElement('style');
  jointProfileOverlayGuard.textContent = `
    body > .joint-sticker-preview-overlay {
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483647 !important;
      isolation: isolate !important;
    }
  `;
  document.head.appendChild(jointProfileOverlayGuard);

  // Use capture phase: other JOINT media handlers may stop bubbling clicks
  // before they reach document. Match both the explicit sticker classes and
  // media elements inside the dynamically-rendered comment/reply gift card.
  const findPostedCommentSticker = target => {
    const element = target instanceof Element ? target : target?.parentElement;
    return element?.closest?.(
      '.joint-comment-animated-emoji, .joint-comment-sticker-media, ' +
      '.joint-gift-comment-card img, .joint-gift-comment-card video'
    ) || null;
  };

  document.addEventListener('click', event => {
    const sticker = findPostedCommentSticker(event.target);
    if (!sticker) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openJointStickerPreview(sticker);
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const sticker = findPostedCommentSticker(event.target);
    if (!sticker) return;
    event.preventDefault();
    event.stopPropagation();
    openJointStickerPreview(sticker);
  }, true);


  const STORAGE = {
    profile: 'joint_profile_demo_v2',
    posts: 'joint_user_posts_demo_v2',
    follows: 'joint_social_follows_demo_v1'
  };
  let supabaseClient = null;
  let currentUser = null;
  let remoteProfile = null;
  let selectedAvatarFile = null;

  const readLocal = (key, fallback) => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      return value === null ? fallback : value;
    } catch (_) {
      return fallback;
    }
  };
  const writeLocal = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  };
  const localProfile = () => readLocal(STORAGE.profile, {
    name: 'JOINT Learner', bio: '', interests: '', age: '', avatar: ''
  });
  const posts = () => readLocal(STORAGE.posts, []);
  const follows = () => readLocal(STORAGE.follows, []);
  const safe = value => String(value || '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function localShareCount(postId) {
    try { const totals = JSON.parse(localStorage.getItem('joint_social_shares_demo_v1') || '{}'); return Number(totals[postId] || 0); } catch (_) { return 0; }
  }

  async function getClient() {
    if (supabaseClient) return supabaseClient;
    if (!window.jointSupabaseConnection) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './supabase.js';
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load JOINT Supabase.'));
        document.head.appendChild(script);
      });
    }
    supabaseClient = await window.jointSupabaseConnection;
    const { data, error } = await supabaseClient.auth.getUser();
    if (error) throw error;
    currentUser = data.user;
    if (!currentUser) throw new Error('Please sign in to manage your profile.');
    return supabaseClient;
  }

  function fallbackProfile() {
    const local = localProfile();
    return {
      id: currentUser?.id || '',
      username: remoteProfile?.username || (currentUser?.email || '').split('@')[0],
      display_name: remoteProfile?.display_name || local.name || currentUser?.user_metadata?.display_name || 'JOINT Learner',
      bio: remoteProfile?.bio ?? local.bio ?? '',
      interests: remoteProfile?.interests ?? local.interests ?? '',
      age: remoteProfile?.age ?? local.age ?? '',
      date_of_birth: remoteProfile?.date_of_birth || local.date_of_birth || '',
      country: remoteProfile?.country || '',
      state_region: remoteProfile?.state_region || '',
      gender: remoteProfile?.gender || '',
      avatar_url: remoteProfile?.avatar_url || local.avatar || '',
      // Include the saved cover URL in the profile object passed to profileCard().
      // Without this field, Supabase saves banner_url correctly but the UI falls
      // back to the JOINT placeholder every time the profile is rendered.
      banner_url: remoteProfile?.banner_url || '',
      account_type: remoteProfile?.account_type || 'student'
    };
  }

  async function loadProfile() {
    const client = await getClient();
    const { data, error } = await client
      .from('joint_profiles')
      .select('*')
      .eq('id', currentUser.id)
      .maybeSingle();
    if (error) throw error;
    remoteProfile = data || null;

    // If this user's profile row does not exist, create it with their auth identity.
    if (!remoteProfile) {
      const local = localProfile();
      const base = ((currentUser.email || 'joint-user').split('@')[0])
        .toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'joint-user';
      const candidate = `${base}_${currentUser.id.replace(/-/g, '').slice(0, 6)}`;
      const row = {
        id: currentUser.id,
        username: candidate,
        display_name: String(currentUser.user_metadata?.display_name || local.name || base).slice(0, 80),
        bio: String(local.bio || '').slice(0, 600),
        interests: String(local.interests || '').slice(0, 250),
        age: local.age ? Number(local.age) : null,
        date_of_birth: local.date_of_birth || null,
        avatar_url: null,
        account_type: 'student'
      };
      const { data: inserted, error: insertError } = await client
        .from('joint_profiles').insert(row).select('*').single();
      if (insertError) throw insertError;
      remoteProfile = inserted;
    }

    // Cache only as a convenience for the avatar/header; Supabase remains the source of truth.
    writeLocal(STORAGE.profile, {
      name: remoteProfile.display_name || 'JOINT Learner',
      bio: remoteProfile.bio || '',
      interests: remoteProfile.interests || '',
      age: remoteProfile.age || '',
      date_of_birth: remoteProfile.date_of_birth || '',
      avatar: remoteProfile.avatar_url || ''
    });
    return fallbackProfile();
  }

  function jointBannerIsVideo(url) { return /\\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(String(url||'')); }
  function jointSetBannerPreview(url, fileObjectUrl=null) {
    const image=document.getElementById('profile-banner-preview');
    if(!image)return;
    let video=image.parentElement.querySelector('#profile-banner-video-preview');
    const isVideo=jointBannerIsVideo(url) || !!fileObjectUrl;
    if(isVideo){
      if(!video){video=document.createElement('video');video.id='profile-banner-video-preview';video.muted=true;video.defaultMuted=true;video.loop=true;video.autoplay=true;video.playsInline=true;video.setAttribute('muted','');video.setAttribute('loop','');video.setAttribute('autoplay','');video.setAttribute('playsinline','');image.parentElement.insertBefore(video,image);}
      video.src=fileObjectUrl||url;video.hidden=false;image.hidden=true;video.play().catch(()=>{});
    }else{if(video){video.pause();video.hidden=true;}image.src=url;image.hidden=false;}
    image.nextElementSibling?.style.setProperty('display','none');
  }

  function profileCard(profile) {
    const root = document.getElementById('joint-profile-summary');
    if (!root) return;
    root.innerHTML = '';
    root.classList.add('joint-profile-card-cover-layout');
    const cover = document.createElement('div');
    cover.className = 'joint-profile-cover';
    if (profile.banner_url) {
      if (jointBannerIsVideo(profile.banner_url)) {
        const coverVideo=document.createElement('video');
        coverVideo.src=profile.banner_url;coverVideo.autoplay=true;coverVideo.muted=true;coverVideo.defaultMuted=true;coverVideo.loop=true;coverVideo.playsInline=true;
        coverVideo.setAttribute('autoplay','');coverVideo.setAttribute('muted','');coverVideo.setAttribute('loop','');coverVideo.setAttribute('playsinline','');
        coverVideo.setAttribute('aria-label','Profile cover animation');cover.appendChild(coverVideo);coverVideo.play().catch(()=>{});
      } else {
        const coverImage = document.createElement('img');
        coverImage.src = profile.banner_url;
        coverImage.alt = 'Profile cover photo';
        cover.appendChild(coverImage);
      }
    } else {
      const coverFallback = document.createElement('span');
      coverFallback.textContent = 'JOINT · YOUR COVER';
      cover.appendChild(coverFallback);
    }
    root.appendChild(cover);
    const photo = document.createElement('button');
    photo.type = 'button';
    photo.className = 'joint-profile-photo';
    photo.setAttribute('aria-label', 'Open profile editor');
    photo.setAttribute('aria-expanded', 'false');
    if (profile.avatar_url) {
      const image = document.createElement('img');
      image.src = profile.avatar_url;
      image.alt = 'Profile picture';
      photo.appendChild(image);
    } else {
      photo.textContent = (profile.display_name || 'J').trim()
        .split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase();
    }
    root.appendChild(photo);
    const details = document.createElement('div');
    details.className = 'joint-profile-details';
    const title = document.createElement('h2');
    title.textContent = profile.display_name || 'JOINT Learner';
    const username = document.createElement('p');
    username.className = 'muted';
    username.textContent = profile.username ? '@' + profile.username : '';
    const bio = document.createElement('p');
    bio.textContent = profile.bio || 'Add a short introduction to your profile.';
    details.append(title, username, bio);
    root.appendChild(details);

    // Keep the three account metrics together on one full-width row.
    const stats = document.createElement('div');
    stats.className = 'joint-follow-stats';
    stats.id = 'joint-follow-stats';
    stats.innerHTML = '<button type="button" class="joint-follow-pill" data-follow-list="followers" disabled>Followers <strong>…</strong></button><button type="button" class="joint-follow-pill" data-follow-list="following" disabled>Following <strong>…</strong></button><button type="button" class="joint-follow-pill joint-post-count-pill" data-open-create-post aria-label="Create a post" aria-expanded="false">Posts <strong>…</strong></button>';
    root.appendChild(stats);

    if (profile.interests) {
      let interestValues = profile.interests;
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
        const interestSection = document.createElement('section');
        interestSection.className = 'joint-profile-interest-section';
        const interestHeading = document.createElement('p');
        interestHeading.className = 'joint-profile-interest-heading';
        interestHeading.textContent = 'Interests';
        const interests = document.createElement('div');
        interests.className = 'joint-profile-interests';
        cleanInterests.forEach(value => {
          const chip = document.createElement('span');
          chip.className = 'joint-profile-interest';
          chip.textContent = value.replace(/[-_]+/g, ' ').replace(/\\b\\w/g, character => character.toUpperCase());
          interests.appendChild(chip);
        });
        interestSection.append(interestHeading, interests);
        root.appendChild(interestSection);
      }
    }
    const postSwitch = document.createElement('div');
    postSwitch.className = 'joint-profile-post-switch';
    postSwitch.style.cssText = 'grid-column:1/-1;grid-row:5;display:flex;align-items:center;justify-content:flex-start;gap:26px;margin-top:10px;padding:4px 0;flex-wrap:nowrap';
    const makePostSwitch = (kind, title, markup, aria) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'joint-profile-post-switch-button';
      button.dataset.postView = kind;
      button.title = title;
      button.setAttribute('aria-label', aria);
      button.innerHTML = markup;
      button.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;min-width:38px;padding:0;border:0;outline:0;background:transparent;box-shadow:none;color:#777486;cursor:pointer;border-radius:0;opacity:.9;-webkit-tap-highlight-color:transparent';
      button.addEventListener('click', async () => {
        postSwitch.querySelectorAll('button').forEach(item => {
          const active = item === button;
          item.classList.toggle('active', active);
          item.style.color = active ? '#5424b5' : '#777486';
        });
        const heading = document.querySelector('#joint-own-posts')?.parentElement?.querySelector('.section-title h2');
        if (heading) heading.textContent = kind === 'saved' ? 'Saved posts' : kind === 'tagged' ? 'Posts you are tagged in' : 'Your posts';
        await renderOwnPosts(document.getElementById('joint-own-posts'), profile, kind === 'saved', kind);
      });
      postSwitch.appendChild(button);
      return button;
    };
    makePostSwitch('own', 'Show your posts', '<svg viewBox="0 0 24 24" width="27" height="27" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 8h10M7 12h10M7 16h6"/></svg>', 'Show my posts');
    makePostSwitch('saved', 'Show saved posts', '<svg viewBox="0 0 24 24" width="27" height="27" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h12v17l-6-4-6 4z"/></svg>', 'Show saved posts');
    makePostSwitch('tagged', 'Show posts where users tagged you', '<span style="font-weight:950;font-size:28px;line-height:1">@</span>', 'Show posts I am tagged in');
    const iconStyle = document.createElement('style');
    iconStyle.textContent = '.joint-profile-post-switch-button.active,.joint-profile-post-switch-button:hover,.joint-profile-post-switch-button:focus,.joint-profile-post-switch-button:focus-visible,.joint-profile-post-switch-button:active{color:#5424b5!important;border:0!important;outline:0!important;background:transparent!important;box-shadow:none!important;border-radius:0!important}.joint-profile-post-switch-button:focus-visible{outline:0!important}';
    root.appendChild(iconStyle);
    postSwitch.querySelector('[data-post-view="own"]').classList.add('active');
    const profileInterestsSection = root.querySelector('.joint-profile-interest-section');
    if (profileInterestsSection) profileInterestsSection.appendChild(postSwitch);
    else root.appendChild(postSwitch);
    refreshFollowStats();
  }

  async function refreshFollowStats() {
    const stats = document.getElementById('joint-follow-stats');
    if (!stats) return;
    try {
      const client = await getClient();
      const [followers, following] = await Promise.all([
        client.from('joint_follows').select('follower_id', { count: 'exact', head: true }).eq('followed_user_id', currentUser.id),
        client.from('joint_follows').select('followed_user_id', { count: 'exact', head: true }).eq('follower_id', currentUser.id)
      ]);
      if (followers.error) throw followers.error;
      if (following.error) throw following.error;
      stats.querySelector('[data-follow-list="followers"] strong').textContent = compactJointCount(followers.count || 0);
      const profilePhoto=document.querySelector('#joint-profile-summary .joint-profile-photo');if(profilePhoto){profilePhoto.dataset.userId=String(currentUser.id);if(window.JointAvatar)window.JointAvatar.decorate(profilePhoto,currentUser.id,Number(followers.count||0));}
      stats.querySelector('[data-follow-list="following"] strong').textContent = compactJointCount(following.count || 0);
      stats.querySelectorAll('[data-follow-list]').forEach(button => {
        button.disabled = false;
        button.addEventListener('click', () => openFollowList(button.dataset.followList, currentUser.id));
      });
      ensureFollowListStyles();
    } catch (error) {
      console.error('JOINT follow counts could not load:', error);
      stats.querySelectorAll('button').forEach(button => { button.disabled = false; button.querySelector('strong').textContent = '—'; button.title = 'Could not load follow count'; });
      stats.querySelectorAll('[data-follow-list]').forEach(button => button.addEventListener('click', () => openFollowList(button.dataset.followList, currentUser.id)));
      ensureFollowListStyles();
    }
  }

  function ensureFollowListStyles() {
    if (document.getElementById('joint-follow-list-styles')) return;
    const style = document.createElement('style'); style.id = 'joint-follow-list-styles';
    style.textContent = `.joint-follow-stats{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0 16px}.joint-follow-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid #e6dcf7;border-radius:999px;background:#faf7ff;color:#5b2bb8;font-family:inherit;font-size:12px;font-weight:600;line-height:1.3;cursor:pointer}.joint-follow-pill strong{font-size:12px;color:#292238}.joint-follow-pill:disabled{opacity:.7;cursor:wait}.joint-follow-pill:focus-visible{outline:2px solid #8c62e8;outline-offset:2px}.joint-follow-overlay{position:fixed;inset:0;z-index:2147483600;background:#17112680;display:flex;align-items:center;justify-content:center;padding:16px}.joint-follow-dialog{width:min(100%,430px);max-height:min(78vh,680px);display:flex;flex-direction:column;background:#fff;border:1px solid #e9e1f4;border-radius:20px;box-shadow:0 20px 70px #17112640;overflow:hidden}.joint-follow-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px;border-bottom:1px solid #f0ebf6}.joint-follow-dialog-head h2{margin:0;font-size:1.1rem;color:#292238}.joint-follow-close{width:34px;height:34px;border:0;border-radius:50%;background:#f4effb;color:#51465f;font-size:22px;cursor:pointer}.joint-follow-list{overflow:auto;padding:8px 12px 14px}.joint-follow-row{display:flex;align-items:center;gap:12px;padding:10px;border-radius:12px;color:inherit;text-decoration:none}.joint-follow-row:hover{background:#f8f4ff}.joint-follow-avatar{width:44px;height:44px;flex:0 0 44px;border-radius:50%;object-fit:cover;display:grid;place-items:center;background:#eee5ff;color:#5424b5;font-weight:800}.joint-follow-person{min-width:0;display:flex;flex-direction:column;gap:3px}.joint-follow-person strong{overflow-wrap:anywhere;color:#292238}.joint-follow-person small{color:#777486;overflow-wrap:anywhere}.joint-follow-empty{padding:26px 16px;text-align:center;color:#777486}`;
    document.head.appendChild(style);
  }

  async function openFollowList(kind, profileId) {
    ensureFollowListStyles();
    document.querySelector('.joint-follow-overlay')?.remove();
    const overlay = document.createElement('div'); overlay.className = 'joint-follow-overlay'; overlay.setAttribute('role','presentation');
    const dialog = document.createElement('section'); dialog.className = 'joint-follow-dialog'; dialog.setAttribute('role','dialog'); dialog.setAttribute('aria-modal','true'); dialog.setAttribute('aria-label', kind === 'followers' ? 'Followers' : 'Following');
    const head = document.createElement('div'); head.className = 'joint-follow-dialog-head';
    const heading = document.createElement('h2'); heading.textContent = kind === 'followers' ? 'Followers' : 'Following';
    const close = document.createElement('button'); close.type = 'button'; close.className = 'joint-follow-close'; close.setAttribute('aria-label','Close'); close.textContent = '×';
    const list = document.createElement('div'); list.className = 'joint-follow-list'; list.innerHTML = '<p class="joint-follow-empty">Loading people…</p>';
    close.addEventListener('click', () => overlay.remove()); head.append(heading,close); dialog.append(head,list); overlay.append(dialog); document.body.append(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    const onKey = e => { if (e.key === 'Escape') { overlay.remove(); document.removeEventListener('keydown', onKey); } }; document.addEventListener('keydown', onKey);
    close?.focus?.();
    try {
      const client = await getClient();
      const query = kind === 'followers'
        ? client.from('joint_follows').select('follower_id').eq('followed_user_id', profileId)
        : client.from('joint_follows').select('followed_user_id').eq('follower_id', profileId);
      const { data: relations, error } = await query;
      if (error) throw error;
      const ids = [...new Set((relations || []).map(row => kind === 'followers' ? row.follower_id : row.followed_user_id).filter(Boolean))];
      if (!ids.length) { list.innerHTML = '<p class="joint-follow-empty">No ' + (kind === 'followers' ? 'followers' : 'following') + ' yet.</p>'; return; }
      const { data: people, error: peopleError } = await client.from('joint_profiles').select('id,username,display_name,avatar_url').in('id', ids);
      if (peopleError) throw peopleError;
      const byId = new Map((people || []).map(person => [person.id, person]));
      list.replaceChildren();
      ids.forEach(id => {
        const person = byId.get(id) || { id, display_name: 'JOINT member', username: '', avatar_url: '' };
        const link = document.createElement('a'); link.className = 'joint-follow-row'; link.href = 'member-profile.html?id=' + encodeURIComponent(id);
        if (person.avatar_url) { const avatar = document.createElement('img'); avatar.className = 'joint-follow-avatar'; avatar.src = person.avatar_url; avatar.alt = ''; avatar.loading = 'lazy'; avatar.onerror = () => { const fallback = document.createElement('span'); fallback.className = 'joint-follow-avatar'; fallback.textContent = (person.display_name || 'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase(); avatar.replaceWith(fallback); }; link.append(avatar); }
        else { const avatar = document.createElement('span'); avatar.className = 'joint-follow-avatar'; avatar.textContent = (person.display_name || 'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase(); link.append(avatar); }
        const text = document.createElement('span'); text.className = 'joint-follow-person'; const name = document.createElement('strong'); name.textContent = person.display_name || 'JOINT member'; text.append(name); if (person.username) { const username = document.createElement('small'); username.textContent = '@' + person.username; text.append(username); } link.append(text); list.append(link);
      });
    } catch (error) { console.error('Could not load JOINT follow list:', error); list.innerHTML = '<p class="joint-follow-empty">Could not load this list. Please try again.</p>'; }
  }

  function appendPostLinkButtons(container, text) {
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
      link.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;align-self:start;padding:4px 0;border-radius:0;border:0;background:transparent;backdrop-filter:none;color:#B879FF;font-weight:900;text-decoration:none;text-shadow:0 1px 3px rgba(0,0,0,.45)';
      box.appendChild(link);
    });
    container.appendChild(box);
  }

  function updateProfilePostCount(count) {
    const value = document.querySelector('#joint-profile-summary [data-open-create-post] strong');
    if (value) value.textContent = compactJointCount(count || 0);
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

async function renderOwnPosts(target, profile, showSaved = false, viewMode = 'own') {
    if (!target) return;
    const previousY = window.scrollY;
    const hadContent = target.children.length > 0;
    if (!hadContent) target.innerHTML = '<div class="card muted">Loading your posts…</div>';
    try {
      const client = await getClient();
      let items, error;
      if (viewMode === 'tagged') {
        // Include explicit tag-table records AND posts whose caption contains
        // this member's @username. The latter makes the @ profile tab reliable
        // for older posts or posts whose tag row was not persisted.
        const taggedResult = await client.from('joint_post_tags').select('post_id, created_at')
          .eq('user_id', currentUser.id).order('created_at', { ascending: false });
        if (taggedResult.error) throw taggedResult.error;
        const taggedPostIds = [...new Set((taggedResult.data || []).map(row => row.post_id).filter(Boolean))];
        const handles = [...new Set([
          profile?.username,
          profile?.display_name
        ].map(value => String(value || '').trim().replace(/^@/, '').replace(/\\s+/g, ''))
          .filter(value => value && /^[a-zA-Z0-9_.-]{1,40}$/.test(value)))];
        const mentionedPosts = [];
        for (const handle of handles) {
          const mentionResult = await client.from('joint_posts')
            .select('id, author_id, content, media_urls, created_at, updated_at')
            .ilike('content', `%@${handle}%`).order('created_at', { ascending: false });
          if (mentionResult.error) throw mentionResult.error;
          const escapedHandle = handle.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');
          const mentionPattern = new RegExp(`(^|[^a-zA-Z0-9_.-])@${escapedHandle}(?=$|[^a-zA-Z0-9_.-])`, 'i');
          mentionedPosts.push(...(mentionResult.data || []).filter(post => mentionPattern.test(String(post.content || ''))));
        }
        let taggedPosts = [];
        if (taggedPostIds.length) {
          const postsResult = await client.from('joint_posts')
            .select('id, author_id, content, media_urls, created_at, updated_at').in('id', taggedPostIds);
          if (postsResult.error) throw postsResult.error;
          taggedPosts = postsResult.data || [];
        }
        const byId = new Map();
        [...taggedPosts, ...mentionedPosts].forEach(post => {
          if (post?.id) byId.set(String(post.id), post);
        });
        items = [...byId.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      } else if (showSaved) {
        const savedResult = await client.from('joint_saves').select('post_id, created_at')
          .eq('user_id', currentUser.id).order('created_at', { ascending: false });
        if (savedResult.error) throw savedResult.error;
        const savedPostIds = [...new Set((savedResult.data || []).map(row => row.post_id).filter(Boolean))];
        if (savedPostIds.length) {
          const postsResult = await client.from('joint_posts')
            .select('id, author_id, content, media_urls, created_at, updated_at').in('id', savedPostIds);
          if (postsResult.error) throw postsResult.error;
          const byId = new Map((postsResult.data || []).map(post => [post.id, post]));
          items = savedPostIds.map(id => byId.get(id)).filter(Boolean);
        } else items = [];
      } else {
        const postsResult = await client.from('joint_posts')
          .select('id, author_id, content, media_urls, created_at, updated_at')
          .eq('author_id', currentUser.id).order('created_at', { ascending: false });
        items = postsResult.data; error = postsResult.error;
      }
      if (error) throw error;
      // Saved/tagged views contain posts authored by other members. Resolve each
      // post's real author so the card header never impersonates the profile viewer.
      const authorIds = [...new Set((items || []).map(item => item.author_id).filter(Boolean))];
      let authorProfiles = new Map();
      if (authorIds.length) {
        const authorResult = await client.from('joint_profiles')
          .select('id, username, display_name, avatar_url').in('id', authorIds);
        if (authorResult.error) console.warn('Could not load saved/tagged post authors:', authorResult.error.message);
        authorProfiles = new Map((authorResult.data || []).map(person => [String(person.id), person]));
      }
      updateProfilePostCount((items || []).length);
      const postIds = (items || []).map(item => item.id).filter(Boolean);
      const metrics = { likes: {}, comments: {}, saves: {}, views: {} };
      if (postIds.length) {
        const [likesResult, commentsResult, savesResult] = await Promise.all([
          client.from('joint_likes').select('post_id').in('post_id', postIds),
          client.from('joint_comments').select('post_id').is('parent_comment_id', null).in('post_id', postIds),
          client.from('joint_saves').select('post_id').in('post_id', postIds)
        ]);
        if (likesResult.error) console.warn('Could not load post like counts:', likesResult.error.message);
        else (likesResult.data || []).forEach(row => metrics.likes[row.post_id] = (metrics.likes[row.post_id] || 0) + 1);
        if (commentsResult.error) console.warn('Could not load post comment counts:', commentsResult.error.message);
        else (commentsResult.data || []).forEach(row => metrics.comments[row.post_id] = (metrics.comments[row.post_id] || 0) + 1);
        // joint_saves has an owner-only read policy, so this count may represent only saves visible to this user.
        if (savesResult.error) console.warn('Could not load post save counts:', savesResult.error.message);
        else (savesResult.data || []).forEach(row => metrics.saves[row.post_id] = (metrics.saves[row.post_id] || 0) + 1);

        // Use the shared JOINT post-view records (the same source used by the home feed
        // and member profiles), not browser-local demo counters.
        await Promise.all(postIds.map(async postId => {
          try {
            const existing = await client.from('joint_post_views')
              .select('user_id').eq('post_id', postId).eq('user_id', currentUser.id).maybeSingle();
            if (existing.error) throw existing.error;
            if (!existing.data) {
              const inserted = await client.from('joint_post_views')
                .insert({ post_id: postId, user_id: currentUser.id });
              if (inserted.error && inserted.error.code !== '23505') throw inserted.error;
            }
            const total = await client.from('joint_post_views')
              .select('user_id', { count: 'exact', head: true }).eq('post_id', postId);
            if (total.error) throw total.error;
            metrics.views[postId] = Number(total.count || 0);
          } catch (viewError) {
            console.warn('Could not load the total JOINT post-view count:', postId, viewError.message);
            metrics.views[postId] = 0;
          }
        }));
      }
      target.innerHTML = '';
      if (!items || !items.length) {
        target.innerHTML = '<div class="card muted">No shared posts yet. Publish an update to make it available to JOINT users.</div>';
        return;
      }
      items.forEach(post => {
        const card = document.createElement('article');
        card.className = 'card joint-user-post';
        const head = document.createElement('div');
        head.className = 'joint-post-head';
        const avatarLink = document.createElement('a');
        avatarLink.className = 'joint-own-post-avatar';
        avatarLink.href = 'profile.html';
        avatarLink.setAttribute('aria-label', 'Open your profile');
        avatarLink.style.cssText = 'display:block;position:relative;width:40px;height:40px;min-width:40px;min-height:40px;max-width:40px;max-height:40px;flex:0 0 40px;flex-shrink:0;aspect-ratio:1/1;box-sizing:border-box;border:1.5px solid #a98be0;padding:1px;border-radius:50%;overflow:hidden;clip-path:circle(50%);background:#eee5ff;color:#5424b5;font-weight:800;text-decoration:none';
        const isOwnPost = String(post.author_id || '') === String(currentUser.id || '');
        const postAuthor = isOwnPost ? profile : (authorProfiles.get(String(post.author_id)) || { display_name: 'JOINT member', username: '', avatar_url: '' });
        const ownName = postAuthor.display_name || (postAuthor.username ? '@' + postAuthor.username : 'JOINT member');
        const ownInitials = ownName.trim().split(/\s+/).slice(0,2).map(part => part.charAt(0)).join('').toUpperCase() || 'J';
        avatarLink.href = isOwnPost ? 'profile.html' : 'member-profile.html?id=' + encodeURIComponent(post.author_id || '');
        avatarLink.setAttribute('aria-label', 'Open ' + ownName + ' profile');
        if (postAuthor.avatar_url) {
          const avatarImg = document.createElement('img');
          avatarImg.src = postAuthor.avatar_url; avatarImg.alt = ownName + ' profile picture';
          avatarImg.style.cssText = 'display:block;position:absolute;inset:0;width:100%;height:100%;min-width:100%;min-height:100%;max-width:100%;max-height:100%;aspect-ratio:1/1;object-fit:cover;object-position:center center;box-sizing:border-box;flex:none;border:0;border-radius:50%;overflow:hidden;clip-path:circle(50%)';
          avatarImg.onerror = () => { avatarImg.remove(); avatarLink.textContent = ownInitials; };
          avatarLink.appendChild(avatarImg);
        } else avatarLink.textContent = ownInitials;
        const author = document.createElement('a');
        author.href = isOwnPost ? 'profile.html' : 'member-profile.html?id=' + encodeURIComponent(post.author_id || ''); author.textContent = ownName;
        author.style.cssText = 'font-weight:800;color:inherit;text-decoration:none';
        const identity = document.createElement('div'); identity.style.cssText = 'display:flex;flex-direction:column;gap:4px;min-width:0;flex:1';
        const username = document.createElement('a'); username.textContent = isOwnPost ? '' : (postAuthor.username ? '@' + postAuthor.username : '');
        username.href = isOwnPost ? 'profile.html' : 'member-profile.html?id=' + encodeURIComponent(post.author_id || '');
        username.style.cssText = 'color:#777486;text-decoration:none';
        const date = document.createElement('small');
        date.textContent = post.created_at ? new Date(post.created_at).toLocaleString() : '';
        date.style.cssText = 'color:#777486'; identity.style.cssText += ';position:relative;z-index:40;pointer-events:auto'; avatarLink.style.cssText += ';z-index:40;pointer-events:auto'; [avatarLink,author,username].forEach(link=>{link.style.pointerEvents='auto';link.style.position='relative';link.style.zIndex='41';link.addEventListener('click',event=>event.stopPropagation());}); identity.append(author); if(postAuthor.username)identity.append(username); identity.append(date); head.style.position='relative';head.style.zIndex='40';head.style.pointerEvents='auto'; head.append(avatarLink, identity);
        const body = document.createElement('p');
        body.textContent = post.content || '';
        card.append(body);
        appendPostLinkButtons(card, post.content || '');
        const mediaStage=document.createElement('div');mediaStage.className='joint-own-media-stage';
        (Array.isArray(post.media_urls) ? post.media_urls : []).forEach(media => {
          if (!media || !media.url) return;
          const mediaUrl = String(media.url || '');
          const mediaType = String(media.type || media.mime_type || media.content_type || '').toLowerCase();
          const isVideo = mediaType.startsWith('video') || /\.(mp4|webm|mov|m4v|ogv)(?:$|[?#])/i.test(mediaUrl);
          if (isVideo) {
            const video = document.createElement('video');
            video.className = 'joint-post-media joint-autoplay-video'; video.controls = false; video.muted = false; video.defaultMuted = false; video.autoplay = true; video.loop = true; video.playsInline = true;
            video.preload = 'auto'; video.src = mediaUrl; video.setAttribute('autoplay',''); video.setAttribute('playsinline',''); video.setAttribute('webkit-playsinline','true'); video.setAttribute('aria-label','Video post');
            video.addEventListener('click', () => { if (video.paused) video.play().catch(()=>{}); }, {passive:true});
            mediaStage.appendChild(video);
          } else {
            const image = document.createElement('img');
            image.className = 'joint-post-media'; image.loading = 'lazy'; image.alt = 'Image shared in this post';
            image.src = media.url; mediaStage.appendChild(image);
          }
        });
        const hasOwnMedia=mediaStage.children.length>0;
        if(hasOwnMedia && mediaStage.querySelector('video')){
          mediaStage.style.position='relative';
          if(!document.getElementById("joint-boost-cta-pulse-style")){const pulseStyle=document.createElement("style");pulseStyle.id="joint-boost-cta-pulse-style";pulseStyle.textContent="@keyframes jointBoostCtaPulse{0%,100%{border-color:#a84dff;box-shadow:0 0 8px 3px #a84dff,0 0 18px 7px rgba(183,107,255,.9),0 3px 12px rgba(40,15,80,.4)}50%{border-color:#fff;box-shadow:0 0 18px 6px #e6aaff,0 0 34px 12px rgba(160,70,255,1),0 0 45px 15px rgba(123,40,255,.7)}}";document.head.appendChild(pulseStyle)}
          const loadActivePromotionCta=async()=>{
            try{
              const c=await getClient();
              // Public-safe RPC bypasses owner-only promotion RLS while returning only
              // the active boost CTA label and destination (no campaign/payment details).
              const q=await c.rpc('joint_get_active_post_promotion_cta',{p_post_id:post.id});
              if(q.error||!Array.isArray(q.data))return;
              const campaign=q.data.find(x=>String(x.button_text||'').trim()&&/^https?:\/\//i.test(String(x.button_url||'').trim()));
              if(!campaign||!mediaStage.isConnected)return;
              // Profile-only boosted-post CTA sits at the bottom-left of the media.
              const cta=document.createElement('button');cta.type='button';cta.className='joint-active-promotion-cta';
              cta.textContent=String(campaign.button_text).trim().slice(0,40);
              cta.setAttribute('aria-label','Visit promotion destination');
              cta.style.cssText='position:absolute;left:10px;right:auto;bottom:48px;z-index:30;max-width:calc(100% - 20px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:0;border-radius:999px;padding:6px 11px;background:linear-gradient(135deg,#7650ec,#5124b5);box-shadow:0 3px 12px rgba(40,15,80,.28);animation:jointBoostCtaPulse .72s ease-in-out infinite;border:4px solid #e7c5ff;color:#fff;font:700 12px/1.25 system-ui,sans-serif;cursor:pointer';
              cta.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();const url=String(campaign.button_url||'').trim();if(/^https?:\/\//i.test(url))window.open(url,'_blank','noopener,noreferrer');});
              // Compact purple AD badge on the media's upper-right, just below the post header/menu.
              if(!mediaStage.querySelector('.joint-profile-promotion-ad-badge')){
                const adBadge=document.createElement('span');adBadge.className='joint-profile-promotion-ad-badge';adBadge.textContent='AD';
                adBadge.setAttribute('aria-label','Advertisement · boosted post');adBadge.title='Boosted post advertisement';
                adBadge.style.cssText='position:absolute;top:46px;right:10px;z-index:31;display:inline-flex;align-items:center;justify-content:center;padding:3px 7px;border:1px solid rgba(196,155,255,.95);border-radius:7px;background:rgba(103,42,180,.48);color:#fff;font:900 10px/1.15 system-ui,sans-serif;letter-spacing:.08em;box-shadow:0 2px 8px rgba(28,10,52,.28);pointer-events:none';
                mediaStage.appendChild(adBadge);
              }
              mediaStage.querySelector(".post-link-buttons")?.remove();
               mediaStage.appendChild(cta);
            }catch(err){console.warn('Active promotion CTA unavailable:',err?.message||err)}
          };
          loadActivePromotionCta();
        }
        if(hasOwnMedia){
          // Keep the post text/URL out of the card's top area; the existing <> caption
          // dropdown continues to show the caption and its link buttons inside the media post.
          body.hidden=true;
          const top=document.createElement('div');top.className='joint-own-media-top';
          const captionToggle=document.createElement('button');captionToggle.type='button';captionToggle.className='joint-own-media-caption-toggle';captionToggle.textContent='<> ';captionToggle.setAttribute('aria-label','Show post caption');captionToggle.setAttribute('aria-expanded','false');
          const caption=document.createElement('div');caption.className='joint-own-media-caption';caption.hidden=false;
          const captionRaw=String(post.content||'No caption');
          const captionEscaped=captionRaw.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
          const captionLinked=captionEscaped
            .replace(/(https?:\/\/[^\s<]+)/gi,'<a class="joint-caption-url" href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
            .replace(/(^|\s)(#[\p{L}\p{N}_]+)/gu,'$1<span class="joint-caption-hashtag">$2</span>')
            .replace(/(^|\s)(@[\p{L}\p{N}_.-]+)/gu,'$1<span class="joint-caption-mention">$2</span>');
          caption.innerHTML=captionLinked;
          const postLinks=card.querySelector('.post-link-buttons');if(postLinks){caption.appendChild(postLinks);if(postLinks.parentNode===card)postLinks.remove();}
          captionToggle.onclick=()=>{caption.classList.toggle('is-expanded');captionToggle.setAttribute('aria-expanded',String(caption.classList.contains('is-expanded')));captionToggle.setAttribute('aria-label',caption.classList.contains('is-expanded')?'Collapse post caption':'Expand post caption');};
          top.append(head,captionToggle);mediaStage.append(top,caption);card.appendChild(mediaStage);
          if(!document.getElementById('joint-caption-menu-refresh-style')){
            const captionStyle=document.createElement('style');captionStyle.id='joint-caption-menu-refresh-style';
            captionStyle.textContent=`
              #joint-own-posts .joint-own-media-caption{position:absolute!important;top:65px!important;left:14px!important;right:14px!important;bottom:auto!important;max-height:none!important;height:auto!important;overflow:hidden!important;padding:0!important;margin:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;backdrop-filter:none!important;color:#fff!important;white-space:pre-wrap!important;line-height:1.45!important;font-size:.93rem!important;text-shadow:0 2px 6px rgba(0,0,0,.85)!important;display:-webkit-box!important;-webkit-box-orient:vertical!important;-webkit-line-clamp:2!important;pointer-events:auto!important}
              #joint-own-posts .joint-own-media-caption[hidden]{display:none!important}
              #joint-own-posts .joint-own-media-caption.is-expanded{display:block!important;-webkit-line-clamp:unset!important;max-height:55%!important;overflow-y:auto!important;overscroll-behavior:contain!important}
              #joint-own-posts .joint-own-media-caption .joint-caption-url{color:#5bd6ff!important;text-decoration:none!important}
              #joint-own-posts .joint-own-media-caption .joint-caption-hashtag{color:#c9a4ff!important}
              #joint-own-posts .joint-own-media-caption .joint-caption-mention{color:#8bd4ff!important}
              #joint-own-posts .joint-own-media-top{position:relative!important;z-index:30!important}
              #joint-own-posts .joint-post-menu-wrap{position:relative!important;z-index:2147483000!important}
              #joint-own-posts .joint-post-menu-popover{z-index:2147483647!important;isolation:isolate!important}
              #joint-own-posts .joint-own-media-caption-toggle{position:relative!important;z-index:31!important}
            `;
            document.head.appendChild(captionStyle);
          }jointHoldVideoStageUntilReady(mediaStage,mediaStage.querySelectorAll("video"));
        } else {card.insertBefore(head,body);}
        const viewCount = Number(metrics.views[post.id] || 0);

        // Interactive controls for the owner's profile posts. All likes, comments and saves
        // use the existing Supabase tables; share totals remain local until a shared counter exists.
        const interactionBox = document.createElement('section');
        interactionBox.className = 'joint-profile-interactions';
        interactionBox.style.cssText = 'margin-top:12px;padding-top:12px;border-top:1px solid #eeeaf5';
        const actionRow = document.createElement('div');
        actionRow.className = 'joint-profile-action-row';
        const compact = value => { const n=Number(value)||0; if(n>=1000000)return (n/1000000).toFixed(n>=10000000?0:1).replace(/\.0$/,'')+'M+'; if(n>=1000)return (n/1000).toFixed(n>=10000?0:1).replace(/\.0$/,'')+'K+'; return String(n); };
        const iconSvg = name => {
          const paths={save:'<path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.8L6 21z"/>',view:'<path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/>',share:'<path d="M14 9V5l7 7-7 7v-4C7 15 4 17 2 21c0-7 4-12 12-12Z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/>'};
          return paths[name]||'';
        };
        const makeAction = (icon, value, handler, selected=false, title='') => {
          const b=document.createElement('button'); b.type='button'; b.className='joint-profile-action'+(selected?' selected':''); b.title=title; b.setAttribute('aria-label',title||icon);
          const ico=document.createElement('span');ico.className='jp-icon';ico.setAttribute('aria-hidden','true');
          const svg=iconSvg(icon);
          if(svg){ico.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+svg+'</svg>';}else{ico.textContent=icon;}
          const count=document.createElement('span');count.className='jp-count';count.textContent=compact(value);b.append(ico,count);
          b.addEventListener('click', handler); actionRow.appendChild(b); return b;
        };
        const loadCounts = async () => {
          const c=await getClient();
          const [lr,cr,sr]=await Promise.all([
            c.from('joint_likes').select('id',{count:'exact',head:true}).eq('post_id',post.id),
            c.from('joint_comments').select('id',{count:'exact',head:true}).eq('post_id',post.id).is('parent_comment_id', null),
            c.from('joint_saves').select('id',{count:'exact',head:true}).eq('post_id',post.id)
          ]);
          return {likes:lr.count??0,comments:cr.count??0,saves:sr.count??0,errors:[lr.error,cr.error,sr.error].filter(Boolean)};
        };
        const refreshCard = async () => { await renderOwnPosts(target, profile); };
        const postLikeButton=makeAction('❤️',metrics.likes[post.id]||0,async ev=>{},false,'Like post');
        postLikeButton.onclick = async (ev) => {
          const b=ev.currentTarget;if(b.dataset.busy==='1')return;b.dataset.busy='1';
          try { const c=await getClient();
            const {data:existing,error:findErr}=await c.from('joint_likes').select('id').eq('post_id',post.id).eq('user_id',currentUser.id).maybeSingle();
            if(findErr) throw findErr;
            let duplicateInsert=false;
            if(existing){
              const result=await c.from('joint_likes').delete().eq('id',existing.id);
              if(result.error)throw result.error;
            }else{
              const result=await c.from('joint_likes').insert({post_id:post.id,user_id:currentUser.id});
              if(result.error?.code==='23505')duplicateInsert=true;
              else if(result.error)throw result.error;
            }
            const desiredLiked=!existing;
            if(existing)metrics.likes[post.id]=Math.max(0,(Number(metrics.likes[post.id])||0)-1);
            else if(!duplicateInsert)metrics.likes[post.id]=Math.max(0,(Number(metrics.likes[post.id])||0)+1);
            if(duplicateInsert){
              const fresh=await c.from('joint_likes').select('id',{count:'exact',head:true}).eq('post_id',post.id);
              if(!fresh.error)metrics.likes[post.id]=fresh.count??metrics.likes[post.id];
            }
            const count=b.querySelector('.jp-count');if(count)count.textContent=compact(metrics.likes[post.id]);
            b.classList.toggle('selected',desiredLiked);b.title=desiredLiked?'Unlike post':'Like post';b.setAttribute('aria-label',b.title);
          } catch(err){console.error('JOINT post like failed:',err);const note=document.createElement('span');note.className='joint-like-error';note.textContent='Like could not be saved. Please try again.';note.style.cssText='display:block;color:#a21d3b;font-size:.78rem;margin-top:4px';b.parentNode?.appendChild(note);setTimeout(()=>note.remove(),3500);
          } finally {b.dataset.busy='0';}
        };
        makeAction('💬',metrics.comments[post.id]||0,()=>{},false,'Show comments');
        const shareBtn=makeAction('share',localShareCount(post.id),async()=>{},false,'Share post');
        shareBtn.onclick=async()=>{
          const link=new URL('index.html',location.href); link.searchParams.set('post',post.id);
          const payload={title:'JOINT post',text:(profile.display_name||'JOINT member')+' on JOINT: '+(post.content||''),url:link.href};
          try { if(navigator.share) await navigator.share(payload); else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(payload.url);window.jointAlert('Post link copied.')} else prompt('Copy this post link:',payload.url);
            const totals=JSON.parse(localStorage.getItem('joint_social_shares_demo_v1')||'{}');totals[post.id]=Number(totals[post.id]||0)+1;localStorage.setItem('joint_social_shares_demo_v1',JSON.stringify(totals));shareBtn.querySelector('.jp-count').textContent=compact(totals[post.id]);
          } catch(err){if(err.name!=='AbortError')window.jointAlert('Could not share this post.');}
        };
        const saveAction=makeAction('save',metrics.saves[post.id]||0,async ev=>{
          const b=ev.currentTarget;if(b.dataset.busy==='1')return;b.dataset.busy='1';
          try {
            const c=await getClient();
            // Delete by the unique owner/post pair first. This also handles a
            // saved row that a SELECT policy may not expose to the client.
            const {count:deletedCount,error:deleteErr}=await c.from('joint_saves').delete({count:'exact'})
              .eq('post_id',post.id).eq('user_id',currentUser.id);
            if(deleteErr)throw deleteErr;
            let isSaved=false,delta=0;
            if(Number(deletedCount)>0){isSaved=false;delta=-1;}
            else {
              const {error:insertErr}=await c.from('joint_saves').insert({post_id:post.id,user_id:currentUser.id});
              if(insertErr?.code==='23505'){
                // The row already exists (e.g. concurrent click or hidden by
                // SELECT policy). Treat it as saved, not as a user-facing error.
                isSaved=true;
              } else if(insertErr) throw insertErr;
              else {isSaved=true;delta=1;}
            }
            metrics.saves[post.id]=Math.max(0,(Number(metrics.saves[post.id])||0)+delta);
            const count=b.querySelector('.jp-count');if(count)count.textContent=compact(metrics.saves[post.id]);
            b.classList.toggle('selected',isSaved);b.title=isSaved?'Remove saved post':'Save post';b.setAttribute('aria-label',b.title);
          } catch(err){console.error('JOINT post save update failed:',err);window.jointAlert('Could not update saved post: '+(err?.message||'Please try again.'));}
          finally{delete b.dataset.busy;}
        });
        const viewsButton = makeAction('view', viewCount, () => {},false,'Views');
        viewsButton.disabled = true;
        viewsButton.style.opacity = '0.85';
        viewsButton.title = 'Total views recorded for this post across JOINT members.';
        interactionBox.appendChild(actionRow);
        if(hasOwnMedia){const bottom=document.createElement('div');bottom.className='joint-own-media-bottom';bottom.appendChild(actionRow);mediaStage.appendChild(bottom);}
        // Boost this post. A campaign is only queued for payment; this browser never charges money.
        const boostButton=document.createElement('button');boostButton.type='button';boostButton.innerHTML='<span aria-hidden="true" style="font-size:15px;line-height:1">◈</span><span>Promote</span>';boostButton.style.cssText='position:static!important;inset:auto!important;transform:none!important;float:none!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;align-self:flex-start!important;z-index:auto!important;margin:10px 0 0!important;border:0;border-radius:11px;padding:7px 11px;gap:6px;background:linear-gradient(135deg,#7042e6,#5424b5);box-shadow:0 3px 10px rgba(84,36,181,.22);color:#fff;font-weight:800;cursor:pointer';
        const boostPanel=document.createElement('section');boostPanel.hidden=true;boostPanel.style.cssText='margin-top:8px;padding:10px;border:1px solid #e8ddfb;border-radius:12px;background:linear-gradient(180deg,#fff,#faf7ff);box-shadow:0 5px 16px rgba(67,38,120,.07)';
        const boostMetrics=document.createElement('div');boostMetrics.style.cssText='display:flex;gap:8px;overflow-x:auto;margin:10px 0';
        const boostForm=document.createElement('form');boostForm.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:9px';
        const boostCountries=document.createElement('select');boostCountries.multiple=false;boostCountries.size=1;boostCountries.setAttribute('aria-label','Target country');boostCountries.style.cssText='grid-column:1/-1;width:100%;min-width:0;padding:9px 10px;border:0;border-radius:10px;background:#f2edfc;color:#30234b;outline:none;box-shadow:none';
        const boostGeo=window.JOINT_GEO_DATA||{countries:[],states:{},interests:[]};
        boostCountries.add(new Option('Select one country',''));
        (boostGeo.countries||[]).forEach(row=>{const name=Array.isArray(row)?row[1]:row.name;if(name)boostCountries.add(new Option(name,name))});
        const boostStates=document.createElement('select');boostStates.setAttribute('aria-label','Target state or region');boostStates.style.cssText='min-width:0;padding:9px 10px;border:0;border-radius:10px;background:#f2edfc;color:#30234b;outline:none;box-shadow:none';
        const fillBoostStates=()=>{const selectedName=boostCountries.value;const row=(boostGeo.countries||[]).find(x=>(Array.isArray(x)?x[1]:x.name)===selectedName);const code=Array.isArray(row)?row[0]:row?.code;const states=code?(boostGeo.states?.[code]||[]):[];boostStates.replaceChildren(new Option(states.length?'All states / regions':'State list unavailable for this country',''));states.forEach(name=>boostStates.add(new Option(name,name)))};
        fillBoostStates();boostCountries.addEventListener('change',async()=>{fillBoostStates();const row=(boostGeo.countries||[]).find(x=>(Array.isArray(x)?x[1]:x.name)===boostCountries.value);const code=Array.isArray(row)?row[0]:row?.code;if(code&&!boostGeo.states?.[code]?.length&&boostGeo.getStatesForCountry){try{const rows=await boostGeo.getStatesForCountry(code);if(boostCountries.value===(Array.isArray(row)?row[1]:row.name)&&rows.length){boostGeo.states[code]=rows;fillBoostStates()}}catch(_){}}updateBoostEstimate()});
        
        const boostAge=document.createElement('select');boostAge.innerHTML='<option value="all">All eligible ages</option><option value="13-17">13–17</option><option value="18-24">18–24</option><option value="25-34">25–34</option><option value="35-44">35–44</option><option value="45+">45+</option>';boostAge.style.cssText='min-width:0;padding:9px 10px;border:0;border-radius:10px;background:#f2edfc;color:#30234b;outline:none;box-shadow:none';
        const boostGender=document.createElement('select');boostGender.innerHTML='<option value="all">All genders</option><option value="female">Female</option><option value="male">Male</option><option value="nonbinary">Non-binary</option>';boostGender.style.cssText='min-width:0;padding:9px 10px;border:0;border-radius:10px;background:#f2edfc;color:#30234b;outline:none;box-shadow:none';
        const boostCtaWrap=document.createElement('div');boostCtaWrap.style.cssText='grid-column:1/-1;min-width:0';
        const boostCtaToggle=document.createElement('button');boostCtaToggle.type='button';boostCtaToggle.textContent='＋ Add a click button';boostCtaToggle.style.cssText='padding:7px 10px;border:0;border-radius:9px;background:#f2edfc;color:#5424b5;font-weight:700;font-size:13px';
        const boostCtaCard=document.createElement('div');boostCtaCard.hidden=true;boostCtaCard.style.cssText='display:grid;grid-template-columns:minmax(0,1fr);gap:7px;margin-top:6px;padding:9px;border-radius:10px;background:#fff;box-shadow:0 3px 12px rgba(60,35,100,.08)';
        const boostCtaText=document.createElement('input');boostCtaText.type='text';boostCtaText.maxLength=40;boostCtaText.placeholder='Button text (optional)';boostCtaText.setAttribute('aria-label','Promotion button text');boostCtaText.style.cssText='min-width:0;padding:8px 10px;border:0;border-radius:8px;background:#f2edfc;color:#30234b';
        const boostCtaUrl=document.createElement('input');boostCtaUrl.type='url';boostCtaUrl.placeholder='Visiting URL / link (optional)';boostCtaUrl.setAttribute('aria-label','Promotion button destination URL');boostCtaUrl.style.cssText=boostCtaText.style.cssText;
        boostCtaCard.append(boostCtaText,boostCtaUrl);boostCtaToggle.onclick=()=>{boostCtaCard.hidden=!boostCtaCard.hidden;boostCtaToggle.textContent=boostCtaCard.hidden?'＋ Add a click button':'− Hide click button'};boostCtaWrap.append(boostCtaToggle,boostCtaCard);
        const boostInterestWrap=document.createElement('div');boostInterestWrap.style.cssText='grid-column:1/-1;min-width:0';const boostInterests=document.createElement('input');boostInterests.type='hidden';boostInterests.value='';const boostInterestToggle=document.createElement('button');boostInterestToggle.type='button';boostInterestToggle.textContent='Choose interests ▾';boostInterestToggle.style.cssText='width:100%;text-align:left;padding:9px 10px;border:0;border-radius:10px;background:#f2edfc;color:#30234b;outline:none;box-shadow:none;color:#242033';const boostInterestPicker=document.createElement('div');boostInterestPicker.hidden=true;boostInterestPicker.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:7px;max-height:220px;overflow:auto;padding:8px;margin-top:5px;border:0;border-radius:10px;background:#fff;box-shadow:0 2px 8px rgba(60,35,100,.06)';const boostInterestOptions=(boostGeo.interests||[]).map(x=>typeof x==='string'?{value:x,label:x}:x).filter(x=>x&&x.value);boostInterestOptions.forEach(item=>{const label=document.createElement('label');label.style.cssText='display:flex;gap:7px;align-items:center;font-size:14px';const cb=document.createElement('input');cb.type='checkbox';cb.value=item.value;cb.addEventListener('change',()=>{boostInterests.value=[...boostInterestPicker.querySelectorAll('input:checked')].map(x=>x.value).join(',');const count=boostInterestPicker.querySelectorAll('input:checked').length;boostInterestToggle.textContent=boostInterestPicker.hidden?(count?count+' interests selected ▾':'Choose interests ▾'):(count?count+' interests selected · Hide interests ▴':'Hide interests ▴')});label.append(cb,document.createTextNode(item.label||item.value));boostInterestPicker.appendChild(label)});boostInterestToggle.onclick=()=>{boostInterestPicker.hidden=!boostInterestPicker.hidden;boostInterestToggle.textContent=(boostInterestPicker.hidden?'Choose interests ▾':'Hide interests ▴')};boostInterestWrap.append(boostInterestToggle,boostInterestPicker,boostInterests);
        const boostBudget=document.createElement('input');boostBudget.type='number';boostBudget.min='1';boostBudget.step='1';boostBudget.value='5000';boostBudget.placeholder='Promotion budget (NGN)';boostBudget.setAttribute('aria-label','Campaign budget in NGN');boostBudget.style.cssText='min-width:0;padding:9px 10px;border:0;border-radius:10px;background:#f2edfc;color:#30234b;outline:none;box-shadow:none';
        // Charge currency remains NGN; this read-only display follows saved JOINT Settings.
        const boostCurrency=document.createElement('div');boostCurrency.setAttribute('aria-label','Preferred display currency from JOINT Settings');boostCurrency.style.cssText='min-width:0;padding:10px;border:1px solid #ded7eb;border-radius:9px;background:#f1eaff;color:#5424b5;font-weight:700;display:flex;align-items:center;grid-column:1/-1';
        const boostCurrencyHint=document.createElement('div');boostCurrencyHint.textContent='The JOINT main administrator sets the pricing currency. The estimate is converted to your saved Settings currency and includes the 2% JOINT margin. Actual checkout currency is validated separately.';boostCurrencyHint.style.cssText='grid-column:1/-1;color:#6d6578;line-height:1.45';
        const boostMethod=document.createElement('div');boostMethod.textContent='Payment methods are selected securely at Paystack checkout.';boostMethod.style.cssText='grid-column:1/-1;color:#6d6578;line-height:1.45';
        const boostEst=document.createElement('div');boostEst.style.cssText='grid-column:1/-1;font-weight:800;color:#5424b5;line-height:1.5';
        const boostPin=document.createElement('input');boostPin.type='password';boostPin.inputMode='numeric';boostPin.autocomplete='off';boostPin.maxLength=6;boostPin.pattern='[0-9]{6}';boostPin.placeholder='Six-digit Diamond Wallet PIN';boostPin.setAttribute('aria-label','Six-digit Diamond Wallet PIN');boostPin.required=true;boostPin.style.cssText='grid-column:1/-1;min-width:0;padding:9px 10px;border:0;border-radius:10px;background:#f2edfc;color:#30234b;outline:none;box-shadow:none';const boostSubmit=document.createElement('button');boostSubmit.type='submit';boostSubmit.textContent='Pay with Diamonds';boostSubmit.style.cssText='border:0;border-radius:10px;padding:11px;background:#6938d1;color:#fff;font-weight:800';
        const boostCancel=document.createElement('button');boostCancel.type='button';boostCancel.textContent='Cancel';boostCancel.style.cssText='border:1px solid #e5deef;border-radius:10px;padding:11px;background:#fff;color:#5424b5;font-weight:800;min-height:44px;display:block';boostCurrencyHint.hidden=true;boostMethod.hidden=true;boostCurrency.style.cssText='min-width:0;padding:8px 10px;border:0;border-radius:10px;background:#f1eaff;color:#5424b5;font-weight:700;display:flex;align-items:center;grid-column:1/-1;font-size:13px';boostEst.style.cssText='grid-column:1/-1;font-weight:800;color:#5424b5;line-height:1.4;font-size:13px';boostSubmit.style.cssText='border:0;border-radius:9px;padding:8px 10px;background:linear-gradient(135deg,#7042e6,#5424b5);color:#fff;font-weight:800;font-size:14px';boostCancel.style.cssText='border:0;border-radius:9px;padding:8px 10px;background:#f2edfc;color:#5424b5;font-weight:800;font-size:14px;display:block';boostForm.append(boostCountries,boostStates,boostAge,boostGender,boostCtaWrap,boostInterestWrap,boostBudget,boostCurrency,boostEst,boostPin,boostSubmit,boostCancel);boostPanel.appendChild(boostForm);
        // Promotion editor lifecycle: this is the sole editor panel for this post.
        // Do not rely on the browser's hidden attribute alone because site styles
        // and card-level click handlers can override/intercept it.
        boostPanel.className='joint-post-promotion-editor';
        boostPanel.id='joint-post-promotion-editor-'+String(post.id).replace(/[^a-zA-Z0-9_-]/g,'');
        boostPanel.setAttribute('aria-label','Promote this post');
        boostPanel.setAttribute('data-promotion-editor-post',String(post.id));
        boostPanel.hidden=true;
        boostPanel.style.setProperty('display','none','important');
        boostButton.setAttribute('aria-controls',boostPanel.id);
        boostButton.setAttribute('aria-expanded','false');
        boostButton.style.setProperty('margin-left','18px','important');
        boostButton.style.setProperty('max-width','calc(100% - 18px)','important');
        boostButton.style.setProperty('box-sizing','border-box','important');
        const setBoostEditorOpen=(open)=>{
          if(open){
            boostPanel.hidden=false;
            boostPanel.removeAttribute('hidden');
            boostPanel.style.setProperty('display','grid','important');
            boostPanel.style.setProperty('visibility','visible','important');
            boostPanel.style.setProperty('height','auto','important');
            boostPanel.style.setProperty('max-height','none','important');
            boostPanel.style.setProperty('overflow','visible','important');
            boostButton.setAttribute('aria-expanded','true');
            updateBoostEstimate();
            setTimeout(()=>boostPanel.scrollIntoView({behavior:'smooth',block:'nearest'}),60);
          }else{
            boostPanel.hidden=true;
            boostPanel.setAttribute('hidden','');
            boostPanel.style.setProperty('display','none','important');
            boostPanel.style.setProperty('visibility','hidden','important');
            boostPanel.style.setProperty('height','0','important');
            boostPanel.style.setProperty('max-height','0','important');
            boostPanel.style.setProperty('overflow','hidden','important');
            boostButton.setAttribute('aria-expanded','false');
          }
        };
        setBoostEditorOpen(false);
        // Capture click before surrounding post/card handlers. Stop bubbling so
        // clicking Promote cannot trigger card navigation or a feed re-render.
        boostButton.addEventListener('click',ev=>{
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
          setBoostEditorOpen(boostPanel.hidden || boostPanel.style.display==='none');
        },true);
        boostCancel.addEventListener('click',ev=>{
          ev.preventDefault();
          ev.stopPropagation();
          setBoostEditorOpen(false);
        });

        let boostEstimateRun=0;let boostPreferredCurrency='NGN';let boostGlobalCurrency='NGN';
        const loadBoostPreferredCurrency=async()=>{try{const c=await getClient();const setting=await c.from('joint_global_settings').select('default_currency').eq('id','global').maybeSingle();const v=String(setting.data?.default_currency||'').toUpperCase();if(['NGN','USD'].includes(v))boostGlobalCurrency=v}catch(_){}let saved='';try{const c=await getClient();const pref=await c.from('joint_user_preferences').select('currency_preference').eq('user_id',currentUser.id).maybeSingle();saved=String(pref.data?.currency_preference||'').toUpperCase()}catch(_){}if(!['NGN','USD'].includes(saved)){try{const local=JSON.parse(localStorage.getItem('joint_user_preferences_v2')||'{}');saved=String(local.currency||'').toUpperCase()}catch(_){}}boostPreferredCurrency=['NGN','USD'].includes(saved)?saved:'NGN';const label=v=>v==='USD'?'USD — US Dollar':'NGN — Nigerian Naira';boostCurrency.textContent='JOINT pricing: '+label(boostGlobalCurrency)+' · Your Settings: '+label(boostPreferredCurrency);boostBudget.setAttribute('aria-label','Campaign budget in '+boostGlobalCurrency+' (JOINT admin pricing currency)');return boostPreferredCurrency};
        const updateBoostEstimate=async()=>{const run=++boostEstimateRun,b=Math.max(0,Number(boostBudget.value)||0);const targetCurrency=await loadBoostPreferredCurrency();const cur=boostGlobalCurrency;if(run!==boostEstimateRun)return;let rate=null;try{const c=await getClient();const country=boostCountries.value,state=boostStates.value;const q=await c.from('joint_promotion_rates').select('*').eq('is_active',true).eq('promotion_type','personal_post').eq('country',country).eq('currency',cur);if(!q.error){rate=(q.data||[]).find(x=>String(x.state_region||'*')===String(state||'*'))||(q.data||[]).find(x=>String(x.state_region||'*')==='*')||null}if(!rate){const d=await c.from('joint_promotion_rates').select('*').eq('is_active',true).eq('promotion_type','personal_post').eq('country','*').eq('currency',cur).eq('state_region','*').maybeSingle();if(d.data)rate=d.data}}catch(_){}if(!(b>0)){boostEst.textContent='Enter a campaign budget in '+cur+' to see estimated results.';return}if(!boostCountries.value){boostEst.textContent='Select one country to load the JOINT Admin rate card.';return}if(!rate){boostEst.textContent='No active JOINT Admin rate card for '+boostCountries.value+' in '+cur+'. Boosting is unavailable until JOINT Admin configures this country.';return}const impressionCost=Number(rate.cpm)/1000,clickCost=Number(rate.cpc),viewCost=Number(rate.cpv);const validCosts=[impressionCost,clickCost,viewCost].filter(x=>Number.isFinite(x)&&x>0);const estimatedTotalResults=validCosts.length?Math.floor(b/Math.max(...validCosts)):0;if(targetCurrency===cur){boostEst.textContent='JOINT pricing budget: '+cur+' '+compactJointCount(b)+'. Estimated total results: '+compactJointCount(estimatedTotalResults)+' (impressions, clicks and views combined; not three separate allowances). Display currency follows your JOINT Settings. Estimate only.';return}boostEst.textContent='JOINT pricing budget: '+cur+' '+compactJointCount(b)+'. Estimated total results: '+compactJointCount(estimatedTotalResults)+' (impressions, clicks and views combined; not three separate allowances). Converting to your preferred currency…';try{const c=await getClient();const q=await c.functions.invoke('joint-currency-convert',{body:{amount:b,sourceCurrency:cur,targetCurrency}});if(run!==boostEstimateRun)return;if(q.error||!q.data?.ok)throw new Error(q.data?.error||q.error?.message||'Conversion unavailable');const x=q.data,money=n=>new Intl.NumberFormat(undefined,{style:'currency',currency:targetCurrency}).format(n);boostEst.textContent='JOINT pricing budget: '+cur+' '+compactJointCount(b)+'. Estimated total results: '+compactJointCount(estimatedTotalResults)+' (impressions, clicks and views combined; not three separate allowances). Your Settings currency estimate: '+money(x.convertedAmount)+' + JOINT 2% margin '+money(x.conversionMargin)+' = '+money(x.estimatedTotal)+'. Rate updated '+new Date(x.rateTimestamp).toLocaleString()+'. Display estimate only; actual checkout currency is validated separately.'}catch(e){if(run===boostEstimateRun)boostEst.textContent='JOINT pricing budget: '+cur+' '+compactJointCount(b)+'. Preferred currency: '+targetCurrency+'. Currency conversion estimate unavailable: '+(e.message||'please retry')+'. No payment has been taken.'}};boostBudget.addEventListener('input',updateBoostEstimate);boostCountries.addEventListener('change',updateBoostEstimate);
        boostForm.onsubmit=async ev=>{ev.preventDefault();if(!boostCountries.value){window.jointAlert('Choose one country for this post boost. You can create another boost for a different country.');return}if(!(Number(boostBudget.value)>0)){window.jointAlert('Enter a budget greater than zero.');return}boostSubmit.disabled=true;try{const c=await getClient();const budget=Number(boostBudget.value),cur=boostGlobalCurrency,country=[boostCountries.value];let rate=null;const rr=await c.from('joint_promotion_rates').select('*').eq('is_active',true).eq('promotion_type','personal_post').eq('country',country[0]).eq('currency',cur);if(!rr.error)rate=(rr.data||[]).find(x=>String(x.state_region||'*')===String(boostStates.value||'*'))||(rr.data||[]).find(x=>String(x.state_region||'*')==='*')||null;if(!rate){const fallback=await c.from('joint_promotion_rates').select('*').eq('is_active',true).eq('promotion_type','personal_post').eq('country','*').eq('state_region','*').eq('currency',cur).maybeSingle();if(fallback.data)rate=fallback.data}if(!rate)throw new Error('JOINT Admin has not configured an active rate card for '+country[0]+'.');const payload={owner_id:currentUser.id,post_id:post.id,campaign_kind:'post',name:'Promoted post · '+(profile.display_name||'JOINT member'),targets:[{kind:'post',key:'post:'+post.id,label:(post.content||'Post').slice(0,120),post_id:post.id}],targeting:{countries:country,states:boostStates.value?[boostStates.value]:[],age_range:boostAge.value,gender:boostGender.value,interests:boostInterests.value.split(',').map(x=>x.trim()).filter(Boolean),promotion_button_text:boostCtaText.value.trim(),promotion_button_url:boostCtaUrl.value.trim()},budget,currency:'NGN',estimated_impressions:Math.floor(budget/Number(rate.cpm||Infinity)*1000),estimated_clicks:Math.floor(budget/Number(rate.cpc||Infinity)),estimated_views:Math.floor(budget/Number(rate.cpv||Infinity)),status:'pending_review',updated_at:new Date().toISOString()};const ctaUrl=boostCtaUrl.value.trim();if(ctaUrl&&!/^https?:\/\//i.test(ctaUrl))throw new Error('Promotion URL must start with http:// or https://.');const pin=boostPin.value.trim();if(!/^[0-9]{6}$/.test(pin))throw new Error('Enter your six-digit Diamond Wallet PIN.');const idempotencyKey=crypto.randomUUID?crypto.randomUUID():('boost-'+Date.now()+'-'+Math.random().toString(36).slice(2,12));const paid=await c.rpc('joint_diamond_pay_post_boost',{p_post_id:post.id,p_payload:payload,p_pin:pin,p_idempotency_key:idempotencyKey});if(paid.error)throw paid.error;if(!paid.data?.ok)throw new Error(paid.data?.message||'Diamond payment could not be completed.');boostPin.value='';window.jointAlert('Payment successful! Your post boost is now active. Paid '+compactJointCount(paid.data.diamonds||0)+' Diamonds. Reference: '+paid.data.reference);boostPanel.hidden=true;await renderOwnPosts(target,profile);}catch(err){const message=String(err?.message||'Payment could not be completed.').replace(/\s*[—-]\s*make sure the JOINT promotion migration is applied\.?/i,'').trim();window.jointAlert('Could not pay for post boost: '+message)}finally{boostSubmit.disabled=false}};
        if (viewMode !== 'saved' && viewMode !== 'tagged') interactionBox.append(boostButton,boostPanel);
        const postPromoBox=document.createElement('div');postPromoBox.hidden=true;postPromoBox.style.cssText='display:grid;grid-template-columns:minmax(0,1fr);gap:8px;overflow:visible;margin-top:10px;padding:10px;border:1px solid #e5deef;border-radius:12px;background:#fbf9ff';
        const loadPostPromos=async()=>{try{const c=await getClient();const r=await c.from('joint_promotions').select('id,name,status,budget,currency,estimated_impressions,estimated_clicks,estimated_views,impressions_count,clicks_count,views_count,spent_amount,targeting,created_at').eq('owner_id',currentUser.id).eq('post_id',post.id).order('created_at',{ascending:false}).limit(10);postPromoBox.replaceChildren();if(r.error)throw r.error;if(!r.data?.length){postPromoBox.hidden=true;return}postPromoBox.hidden=false;r.data.forEach(async promo=>{const tile=document.createElement('div');tile.style.cssText='box-sizing:border-box;width:100%;min-width:0;padding:10px;border-radius:9px;background:#fff;border:1px solid #eee5f8;display:grid;grid-template-columns:minmax(0,1fr);gap:4px';const totalEstimate=Math.max(0,Math.min(Number(promo.estimated_impressions||0),Number(promo.estimated_clicks||0),Number(promo.estimated_views||0)));tile.innerHTML='<strong>'+String(promo.status).replace(/[<>]/g,'')+'</strong><div style="font-size:12px;color:#6d6578">Budget '+String(promo.currency)+' '+compactJointCount(promo.budget||0)+'</div><div style="font-size:12px;font-weight:700">Estimated total results (impressions, clicks and views combined): '+compactJointCount(totalEstimate)+'</div>';const country=Array.isArray(promo.targeting?.countries)?promo.targeting.countries[0]:'Country';const live=document.createElement('div');live.style.cssText='font-size:12px;font-weight:800;color:#5424b5;margin-top:5px;line-height:1.5;overflow-wrap:anywhere';live.textContent=country+' · Actual: '+compactJointCount(promo.impressions_count||0)+' impressions · '+compactJointCount(promo.clicks_count||0)+' clicks · '+compactJointCount(promo.views_count||0)+' views';tile.appendChild(live);const spent=document.createElement('div');spent.style.cssText='font-size:12px;color:#6d6578;margin-top:4px';spent.textContent='Spent '+String(promo.currency)+' '+compactJointCount(promo.spent_amount||0);tile.appendChild(spent);postPromoBox.appendChild(tile)})}catch(err){postPromoBox.hidden=true;console.warn('Boost metrics unavailable:',err.message)}};
        card.appendChild(postPromoBox);loadPostPromos();
        const commentPanel=document.createElement('div'); commentPanel.className='joint-comment-panel'; commentPanel.hidden=true; commentPanel.style.cssText='display:none;flex-direction:column;max-height:58vh;min-height:0;overflow:hidden;width:100%;box-sizing:border-box;margin-top:10px';
        const commentList=document.createElement('div'); commentList.className='joint-own-comment-list'; commentList.style.cssText='display:flex;flex-direction:column;align-items:stretch;flex:1 1 auto;min-height:0;gap:8px;margin-bottom:10px;max-height:42vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;padding:14px 2px 8px;scroll-padding-top:14px;width:100%;box-sizing:border-box';
        const commentInput=document.createElement('textarea');commentInput.maxLength=500;commentInput.rows=1;commentInput.placeholder='Write a comment…';commentInput.setAttribute('aria-label','Write a comment');commentInput.style.cssText='display:block;flex:1 1 auto;min-width:0;width:0;min-height:38px;max-height:76px;box-sizing:border-box;padding:7px 2px;border:0;outline:0;resize:none;overflow-y:auto;background:transparent;font:inherit;color:inherit';
        const composerAvatar=document.createElement('span');composerAvatar.className='joint-comment-composer-avatar';composerAvatar.style.cssText='display:inline-flex;align-items:center;justify-content:center;flex:0 0 30px;width:30px;height:30px;border-radius:50%;overflow:hidden;border:2px solid #8b5cf6;background:#f1e8ff;color:#5b21b6;font-size:11px;font-weight:900;box-shadow:0 1px 5px #7138d333';const composerInitial=String(currentUser?.user_metadata?.name||currentUser?.user_metadata?.full_name||'J').trim().split(/\\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();composerAvatar.textContent=composerInitial||'J';const composerPhoto=currentUser?.user_metadata?.avatar_url||currentUser?.user_metadata?.picture;if(composerPhoto){const composerImg=document.createElement('img');composerImg.src=composerPhoto;composerImg.alt='Your profile picture';composerImg.style.cssText='width:100%;height:100%;object-fit:cover';composerAvatar.replaceChildren(composerImg)}else{getClient().then(async c=>{const result=await c.from('joint_profiles').select('avatar_url,display_name').eq('id',currentUser.id).maybeSingle();if(result.data?.avatar_url){const img=document.createElement('img');img.src=result.data.avatar_url;img.alt='Your profile picture';img.style.cssText='width:100%;height:100%;object-fit:cover';img.onerror=()=>img.remove();composerAvatar.replaceChildren(img)}if(result.data?.display_name){const initials=String(result.data.display_name).trim().split(/\\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();if(!composerAvatar.querySelector('img'))composerAvatar.textContent=initials||'J'}}).catch(()=>{})}const commentForm=document.createElement('form');commentForm.className='joint-comment-form';commentForm.hidden=false;commentForm.style.cssText='position:sticky;bottom:0;z-index:5;display:flex;gap:0;flex-wrap:nowrap;align-items:center;width:100%;max-width:100%;min-width:0;box-sizing:border-box;flex:0 0 auto;background:#fff;padding:10px 0 calc(10px + env(safe-area-inset-bottom));border-top:1px solid #eee7f5';
        const commentTools=document.createElement('div');commentTools.style.cssText='display:contents';
        const commentPlus=document.createElement('button');commentPlus.type='button';commentPlus.textContent='+';commentPlus.setAttribute('aria-label','Add sticker, upload or gift');commentPlus.style.cssText='flex:0 0 30px;width:30px;height:34px;border:0;border-radius:0;background:transparent;color:#5424b5;font-weight:900;font-size:25px;cursor:pointer;padding:0';
        const commentToolsPanel=document.createElement('div');commentToolsPanel.hidden=true;commentToolsPanel.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:2147483001;height:42vh;max-height:420px;min-height:260px;overflow:hidden;box-sizing:border-box;padding:10px 12px calc(10px + env(safe-area-inset-bottom));border:1px solid #e5daf5;border-bottom:0;border-radius:18px 18px 0 0;background:#fff;display:none;gap:7px;box-shadow:0 -10px 35px #20133130;grid-template-rows:auto auto 1fr auto';
        const pickerHeader=document.createElement('div');pickerHeader.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:10px';const pickerTitle=document.createElement('strong');pickerTitle.textContent='🎁 Stickers & Gifts';pickerTitle.style.cssText='font-size:15px;color:#241735';const pickerClose=document.createElement('button');pickerClose.type='button';pickerClose.textContent='×';pickerClose.setAttribute('aria-label','Close sticker and gift picker');pickerClose.style.cssText='width:29px;height:29px;border:0;border-radius:50%;background:#f3eef9;color:#4b3268;font-size:24px;line-height:1;cursor:pointer';pickerClose.onclick=()=>{commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';giftPinPrompt.hidden=true;giftPinPrompt.style.display='none';selectedGift=null;giftPin.value=''};commentToolsPanel.appendChild(pickerHeader);pickerHeader.append(pickerTitle,pickerClose);
        const pickerTabs=document.createElement('div');pickerTabs.style.cssText='display:flex;gap:6px;overflow-x:auto;padding:1px 0;scrollbar-width:thin';
        const pickerBody=document.createElement('div');pickerBody.style.cssText='min-width:0;min-height:0;max-height:none;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y';
        const pickerPages=document.createElement('div');pickerPages.style.cssText='display:flex;width:300%;transform:translateX(0);transition:transform .22s ease';
        const pageNames=['Stickers','Gifts','Animated'];let activePage=0;
        pageNames.forEach((name,i)=>{const tab=document.createElement('button');tab.type='button';tab.textContent=name;tab.style.cssText='flex:0 0 auto;border:1px solid #e3d8f3;border-radius:999px;padding:6px 11px;font-size:12px;background:'+(i===0?'#6938d1':'white')+';color:'+(i===0?'white':'#5424b5')+';font-weight:800';tab.onclick=()=>{activePage=i;[...pickerTabs.children].forEach((x,j)=>{x.style.background=j===i?'#6938d1':'white';x.style.color=j===i?'white':'#5424b5'});pickerPages.style.transform='translateX(-'+(i*33.333)+'%)';pickerBody.scrollTop=0};pickerTabs.appendChild(tab)});
        const stickerPage=document.createElement('div');stickerPage.style.cssText='width:33.333%;flex:0 0 33.333%;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-content:start;gap:6px;padding:3px';
        const stickerBase=['❤️','😂','🥰','🎉','👏','🔥','🌟','🤗','💯','😊','😍','😘','🥳','🤩','💖','💝','💞','💫','✨','🌈','🫶','🙌','😎','🥹','😻','💌','🍀','🎈','🧡','💜','💙','💚','💛','🤍','🖤','💋','🌸','🌻','🌺','🌷','🍓','🍒','🍉','🍕','☕','🎂','🎁','🎊','🪄','🦄','🐼','🐸','🐶','🐱','🐻','🐰','🐵','🦊','🐧','🦋','🐢','🐙','🦕','🌼','🌹','🍎','🍇','🍑','🍟','🍩','🍦','🥑','⚽','🏀','🎯','🎸','🎧','🎨','💐','💌','💘','💓','💗','💜','💙','💚','💛','🩷','🩵','🤎','🩶','🫂','🤝','🙏','✌️','🤟','🤘','💪','👏','🙈','🙉','🙊','🥹','🤯','🤔','🤭','🤫','😴','🥱','🤤','😮','😲','😵','🥴','🤠','🥸','🤓','🧐','😇','🤡','👻','💀','☠️','👽','🤖','🎃','😈','👿','💩','🤮','🤧','🤒','😷','🫡','🫠','🫣','🫢','🫤','😶','🫥','🫨','🫶','👐','🤲','🖐️','🫰','🤙','👋','🤞','🫳','🫴','🫵','✍️','🦾','🦿','🦻','👀','👁️','🧠','🫀','🫁','🦷','🦴','🐣','🐥','🐤','🦆','🦉','🦅','🦜','🦚','🦢','🦩','🦈','🐳','🐋','🦭','🦦','🦥','🦔','🦝','🦨','🦡','🦫','🦬','🐘','🦒','🦓','🦛','🦘','🦙','🦣','🐿️','🦃','🐓','🦤','🪿','🪼','🪻','🌵','🌴','🍁','🍄','🌞','🌙','☀️','🌤️','⛈️','❄️','☃️','🌊','🌀','⚡','💧','💦','🧊','🪺','🪹','🪴','🌱','🌿','🍃','🪴','🍄‍🟫','🍋','🍍','🥝','🥭','🥥','🫐','🥨','🧇','🍿','🍪','🍮','🧋','🥤','🍹','🧃','🧉','🍜','🍣','🍔','🌮','🥐','🧀','🫒','🥗','🍯','🧂','🎀','🪅','🎐','🪭','🧿','🪬','🪄','🧸','🪁','🪀','🧩','🎲','🪙','🪄','🎼','🎹','🎺','🥁','🪇','🎭','🎪','🎡','🎢','🎠','🛝','🏅','🥇','🥈','🥉','🎖️','📸','💌','💟','❣️','💌','💟','💢','💬','🗯️','💭','💤'];const stickers=[...new Set(stickerBase)].slice(0,100);
        stickers.forEach(st=>{const b=document.createElement('button');b.type='button';b.textContent=st;b.title='Free sticker '+st;b.style.cssText='aspect-ratio:1/1;border:1px solid #e8e0f2;border-radius:9px;background:white;padding:3px;font-size:20px';b.onclick=()=>{setCommentStickerDraft({kind:'sticker',emoji:st,name:'Sticker'});commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';};stickerPage.appendChild(b)});
        const giftPage=document.createElement('div');giftPage.style.cssText='width:33.333%;flex:0 0 33.333%;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-content:start;gap:6px;padding:3px';
        const giftCatalog=[['❤️','Heart',1],['🔥','Fire',2],['🌹','Rose',3],['👏','Applause',4],['🎉','Celebration',5],['🌟','Star',6],['🍀','Lucky',7],['🎈','Balloon',8],['💐','Bouquet',9],['🎁','Gift Box',10],['🧸','Teddy',12],['🍰','Cake',15],['🎂','Birthday Cake',18],['💝','Love Box',20],['🦋','Butterfly',25],['🌈','Rainbow',30],['🎵','Music',35],['🎤','Mic',40],['🥂','Cheers',45],['🏵️','Medal',50],['💎','Diamond',60],['🪙','Gold Coin',70],['🛍️','Shopping Bag',80],['🎮','Game',90],['🏆','Trophy',100],['👑','Crown',120],['🚀','Rocket',150],['🛸','UFO',180],['🐬','Dolphin',200],['🦄','Unicorn',250],['🐉','Dragon',300],['🏰','Castle',350],['✈️','Private Jet',400],['💍','Ring',450],['🌠','Shooting Star',500],['🚘','Luxury Car',600],['🛥️','Yacht',700],['🏝️','Island',800],['🌌','Galaxy',900],['🪐','Planet',1000]];
        const giftNames=['Heart','Fire','Rose','Applause','Celebration','Star','Lucky','Balloon','Bouquet','Gift Box','Teddy','Cake','Birthday Cake','Love Box','Butterfly','Rainbow','Music','Mic','Cheers','Medal','Diamond','Gold Coin','Shopping Bag','Game','Trophy','Crown','Rocket','UFO','Dolphin','Unicorn','Dragon','Castle','Private Jet','Ring','Shooting Star','Luxury Car','Yacht','Island','Galaxy','Planet'];
        const giftEmojis=['❤️','🔥','🌹','👏','🎉','🌟','🍀','🎈','💐','🎁','🧸','🍰','🎂','💝','🦋','🌈','🎵','🎤','🥂','🏵️','💎','🪙','🛍️','🎮','🏆','👑','🚀','🛸','🐬','🦄','🐉','🏰','✈️','💍','🌠','🚘','🛥️','🏝️','🌌','🪐'];
        const fixedGifts=Array.from({length:100},(_,i)=>{const catalog=[['❤️','Heart'],['🔥','Fire'],['🌹','Rose'],['👏','Applause'],['🎉','Celebration'],['🌟','Star'],['🍀','Lucky Charm'],['🎈','Balloon'],['💐','Bouquet'],['🎁','Mystery Box'],['🧸','Teddy'],['🍰','Cake'],['🎂','Birthday Cake'],['💝','Love Box'],['🦋','Butterfly'],['🌈','Rainbow'],['🎵','Music'],['🎤','Mic'],['🥂','Cheers'],['🏵️','Medal'],['💎','Diamond'],['🪙','Gold Coin'],['🛍️','Shopping Bag'],['🎮','Game'],['🏆','Trophy'],['👑','Crown'],['🚀','Rocket'],['🛸','UFO'],['🐬','Dolphin'],['🦄','Unicorn'],['🐉','Dragon'],['🏰','Castle'],['✈️','Private Jet'],['💍','Ring'],['🌠','Shooting Star'],['🚘','Luxury Car'],['🛥️','Yacht'],['🏝️','Private Island'],['🌌','Galaxy'],['🪐','Planet']];const extra=['🧚','🪽','🦚','🐳','🦁','🐯','🐻‍❄️','🦖','🧿','🪷','🪄','🎆','🎇','🧨','🪩','🎻','🎹','🎷','🛼','🏎️','🚁','🛩️','⛵','🌋','🏔️','🏯','🗽','🧜','🧞','🐲','🦜','🦩','🪸','🦪','🍭','🍫','🍾','🧁','🪄'];const names=['Phoenix','Fairy','Peacock','Whale','Lion','Tiger','Polar Bear','Dino','Mystic Eye','Lotus','Magic Wand','Fireworks','Sparkler','Confetti','Disco','Violin','Piano','Saxophone','Skates','Racing Car','Helicopter','Jet','Sailboat','Volcano','Mountain','Palace','Liberty','Mermaid','Genie','Dragon Spirit','Parrot','Flamingo','Coral','Pearl','Candy','Chocolate','Champagne','Cupcake','Enchanted Wand'];return i<40?[giftCatalog[i][0],giftCatalog[i][1],i+1]:[extra[(i-40)%extra.length],names[(i-40)%names.length]+' '+(i+1),i+1]});
        let selectedGift=null;
        const giftPinPrompt=document.createElement('div');giftPinPrompt.hidden=true;giftPinPrompt.style.cssText='position:sticky;bottom:0;background:#fff;border:1px solid #e5daf5;border-radius:10px;padding:7px;display:none;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:6px;box-shadow:0 4px 18px #2b17451a';
        const selectedGiftLabel=document.createElement('strong');selectedGiftLabel.style.cssText='grid-column:1/-1;min-width:0';const giftPin=document.createElement('input');giftPin.type='password';giftPin.inputMode='numeric';giftPin.maxLength=6;giftPin.autocomplete='off';giftPin.placeholder='Six-digit wallet PIN';giftPin.style.cssText='grid-column:1/-1;min-width:0;padding:7px 9px;border:1px solid #e7e0f1;border-radius:8px;width:100%;box-sizing:border-box;font-size:13px;height:38px';
        const giftSend=document.createElement('button');giftSend.type='button';giftSend.textContent='Confirm and send gift';giftSend.style.cssText='min-width:0;width:100%;border:0;border-radius:8px;padding:7px 8px;background:#6938d1;color:white;font-weight:800;font-size:12px;min-height:38px';const giftCancel=document.createElement('button');giftCancel.type='button';giftCancel.textContent='Cancel';giftCancel.style.cssText='min-width:0;width:100%;border:1px solid #e5deef;border-radius:8px;padding:7px 8px;background:white;color:#5424b5;font-weight:700;font-size:12px;min-height:38px';
        const chooseGift=(gift)=>{selectedGift=gift;selectedGiftLabel.textContent=gift[0]+' '+gift[1]+' · '+gift[2]+' Diamonds';giftPin.value='';giftPinPrompt.hidden=false;giftPinPrompt.style.display='grid';giftPin?.focus?.()};
        fixedGifts.forEach((g,i)=>{const tile=document.createElement('button');tile.type='button';tile.style.cssText='min-width:0;aspect-ratio:1/1;border:1px solid #e8e0f2;border-radius:10px;background:linear-gradient(145deg,#fff,#f7f1ff);padding:4px 2px;display:grid;align-content:center;gap:2px;justify-items:center;cursor:pointer;overflow:hidden';const emoji=document.createElement('span');emoji.textContent=g[0];emoji.style.fontSize='21px';const name=document.createElement('span');name.textContent=g[1];name.style.cssText='font-size:9px;font-weight:800;text-align:center;overflow-wrap:anywhere';const price=document.createElement('span');price.textContent=g[2]+' 💎';price.style.cssText='font-size:10px;color:#6938d1;font-weight:900';tile.append(emoji,name,price);tile.onclick=()=>chooseGift(g);giftPage.appendChild(tile)});
        const animationPage=document.createElement('div');animationPage.style.cssText='width:33.333%;flex:0 0 33.333%;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-content:start;gap:6px;padding:3px';const animationStyle=document.createElement('style');animationStyle.textContent='@keyframes jointStickerFloat{0%,100%{transform:translateY(0) rotate(-4deg) scale(1)}50%{transform:translateY(-5px) rotate(4deg) scale(1.12)}}.joint-animated-sticker{animation:jointStickerFloat 1.15s ease-in-out infinite;display:inline-block}';if(!document.querySelector('#joint-sticker-animation-style')){animationStyle.id='joint-sticker-animation-style';document.head.appendChild(animationStyle)}[...new Set(['✨','💫','🎆','🎇','🌠','🦋','💖','🌈','🔥','🎊','🎉','🪄','⭐','💥','🫧','🌟','💐','💎','🎵','🎈','💗','💓','💞','💕','💘','💝','🩷','🩵','🪷','🪽','🧚','🧜','🧞','🐉','🦄','🐬','🐳','🦚','🪩','🎇','🎆','🎇','🎁','🎀','🪄','🧨','🎯','🚀','🛸','🌌','🪐','🌙','☀️','🌈','⚡','🌊','❄️','🍀','🌸','🌺','🌻','🌷','🌹','🌼','🍁','🍄','🫧','💧','💦','🌀','🎶','🎼','🎹','🎸','🎻','🎷','🎺','🥁','🎤','🎧','🎭','🎪','🎡','🎢','🎠','🏆','🥇','🥈','🥉','👑','💎','🪙','🦁','🐯','🐻','🐼','🐨','🐸','🐵','🐧','🦊','🐰','🐱','🐶','🦖','🦕','🦜','🦩','🦈','🪼','🪸','🍓','🍒','🍉','🍍','🥝','🍭','🍫','🍰','🧁','🍹','🧋','🎂','🎈','🎀','🪅','🪁','🪀','🧩','🎲','🛼','🏎️','✈️','🚁','🛥️','🏝️','🏰','🌋','🏔️','🗽'])].forEach((a,i)=>{const b=document.createElement('button');b.type='button';b.title='Animated sticker';b.style.cssText='aspect-ratio:1/1;border:1px solid #e8e0f2;border-radius:10px;background:white;padding:5px;font-size:22px;display:grid;place-items:center';const animSpan=document.createElement('span');animSpan.textContent=a;animSpan.className='joint-animated-sticker';b.appendChild(animSpan);b.onclick=()=>{setCommentStickerDraft({kind:'animated',emoji:a,name:'Animated sticker'});commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';};animationPage.appendChild(b)});
        const uploadAnimation=document.createElement('button');uploadAnimation.type='button';uploadAnimation.textContent='＋ Upload';uploadAnimation.style.cssText='grid-column:1/-1;border:1px dashed #cbb8e8;border-radius:9px;padding:7px;text-align:center;background:#fff;color:#5424b5;font-weight:800;font-size:12px;cursor:pointer';const uploadOptions=document.createElement('div');uploadOptions.style.cssText='display:none;grid-column:1/-1;grid-template-columns:1fr;gap:8px;padding:4px';const makeUploadOption=(label)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='width:100%;border:1px solid #e3d8f3;border-radius:10px;padding:11px;background:#fff;color:#5424b5;font-weight:800;text-align:left;cursor:pointer';uploadOptions.appendChild(b);return b};const editDeviceOption=makeUploadOption('Edit stickers from device');const editContentOption=makeUploadOption('Edit content');const savedStickersOption=makeUploadOption('Saved stickers');const animationInput=document.createElement('input');animationInput.type='file';animationInput.accept='image/*,video/mp4';animationInput.hidden=true;animationInput.style.display='none';editDeviceOption.onclick=()=>{uploadOptions.style.display='none';animationInput.click();};editContentOption.onclick=async()=>{uploadOptions.style.display='none';try{const sourcePost=post||{};const mediaItems=Array.isArray(sourcePost.media_urls)?sourcePost.media_urls:[];const videoItem=mediaItems.find(item=>{if(!item||typeof item!=='object')return false;const url=String(item.url||item.src||item.path||'');const type=String(item.type||item.mime_type||item.content_type||item.media_type||'').toLowerCase();return type.startsWith('video/')||type==='video'||/\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(url);});const directItems=[sourcePost.video_url,sourcePost.videoUrl,sourcePost.video?.url,sourcePost.media?.video_url,sourcePost.attachments?.find?.(item=>String(item?.type||item?.mime_type||'').toLowerCase().startsWith('video'))?.url].filter(x=>typeof x==='string'&&/^https?:\/\//i.test(x));const mediaUrl=videoItem&&(videoItem.url||videoItem.src||videoItem.path);const sourceUrl=(typeof mediaUrl==='string'&&/^https?:\/\//i.test(mediaUrl)?mediaUrl:null)||directItems.find(x=>/\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(x))||directItems[0];if(!sourceUrl)throw new Error(mediaItems.some(item=>item&&typeof item==='object'&&item.url)?'This post contains images, but no video.':'Could not find video media in this post.');editContentOption.disabled=true;editContentOption.textContent='Loading post video…';const response=await fetch(sourceUrl);if(!response.ok)throw new Error('Could not download the post video.');const blob=await response.blob();if(!blob.type.startsWith('video/'))throw new Error('The post media is not a video.');const ext=blob.type.includes('webm')?'webm':blob.type.includes('quicktime')?'mov':'mp4';const file=new File([blob],'joint-post-video.'+ext,{type:blob.type||'video/mp4'});const transfer=new DataTransfer();transfer.items.add(file);animationInput.files=transfer.files;animationInput.dispatchEvent(new Event('change',{bubbles:true}));mediaDraft.scrollIntoView({behavior:'smooth',block:'nearest'});}catch(err){window.jointAlert(err.message||'Could not open post video editor.')}finally{editContentOption.disabled=false;editContentOption.textContent='Edit content';}};const openSavedStickers=async(selectPath='')=>{uploadOptions.style.display='none';try{const {data:authData,error:authError}=await client.auth.getUser();if(authError)throw authError;const authUid=authData?.user?.id;const pageUid=(typeof currentUser!=='undefined'&&currentUser?.id)||null;const stickerUserIds=[...new Set([authUid,pageUid].filter(Boolean))];if(!stickerUserIds.length)throw new Error('Please sign in to view saved stickers.');const bucket=client.storage.from('joint-saved-stickers');const listAllStickerEntries=async(folder)=>{const all=[];for(let offset=0;offset<100000;offset+=1000){const {data,error}=await bucket.list(folder,{limit:1000,offset,sortBy:{column:'name',order:'desc'}});if(error)throw error;const page=data||[];all.push(...page);if(page.length<1000)break;}return all;};const rootFolders=await listAllStickerEntries('');const ownerIds=[...new Set([...stickerUserIds,...rootFolders.filter(x=>x?.name&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.name)&&(!x.id||x.metadata==null)).map(x=>x.name)])];const files=[];const listErrors=[];for(const ownerId of ownerIds){const folder=ownerId+'/saved-stickers';let ownerFiles;try{ownerFiles=await listAllStickerEntries(folder);}catch(error){listErrors.push(error.message||String(error));continue;}for(const item of ownerFiles||[])if(item?.name&&item.name!=='.emptyFolderPlaceholder'&&!item.name.startsWith('.'))files.push({...item,_jointPath:folder+'/'+item.name});}files.sort((a,b)=>b.name.localeCompare(a.name));savedStickerGallery.replaceChildren();for(const item of files){const path=item._jointPath;const {data:pub}=bucket.getPublicUrl(path);const url=pub?.publicUrl;if(!url)continue;const ext=(item.name.split('.').pop()||'').toLowerCase();const type=String(item.metadata?.mimetype||({gif:'image/gif',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',ogv:'video/ogg',m4v:'video/mp4',mpeg:'video/mpeg',mpg:'video/mpeg'}[ext]||'application/octet-stream'));const b=document.createElement('button');b.type='button';b.style.cssText='width:70px;height:70px;min-width:70px;min-height:70px;max-width:70px;max-height:70px;box-sizing:border-box;border:0;border-radius:0;padding:0;background:transparent;overflow:hidden;box-shadow:none;outline:none';const v=document.createElement(type.startsWith('video/')?'video':'img');v.src=url;if(v.tagName==='VIDEO'){v.muted=true;v.defaultMuted=true;v.loop=true;v.autoplay=true;v.playsInline=true;v.controls=false;v.disablePictureInPicture=true;v.disableRemotePlayback=true;v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','');v.addEventListener('loadedmetadata',()=>{v.play().catch(()=>{})},{once:true})}else v.alt='Saved sticker';v.style.cssText='display:block;width:70px;height:70px;min-width:70px;min-height:70px;aspect-ratio:1/1;object-fit:contain;border:0;border-radius:0;padding:0;margin:0;pointer-events:none';b.append(v);b.onclick=()=>{selectedSavedStickerForComment={kind:'animated',name:item.name||'Saved sticker',media_url:url,media_type:type};mediaSavedUrl=url;mediaSavedType=type;selectedMediaFile=null;mediaCaption.value='';mediaPreview.replaceChildren();const selected=document.createElement(type.startsWith('video/')?'video':'img');selected.src=url;if(selected.tagName==='VIDEO'){selected.loop=true;selected.muted=true;selected.defaultMuted=true;selected.autoplay=true;selected.playsInline=true;selected.controls=false;selected.disablePictureInPicture=true;selected.disableRemotePlayback=true;selected.setAttribute('playsinline','');selected.setAttribute('webkit-playsinline','');selected.addEventListener('loadedmetadata',()=>{selected.play().catch(()=>{})},{once:true})}else selected.alt='Saved sticker';selected.style.cssText='display:block;width:auto;height:auto;min-width:0;min-height:0;max-width:88px;max-height:88px;aspect-ratio:auto;object-fit:contain;border-radius:0;margin:0;transform:none;transform-origin:center;clip-path:none;-webkit-clip-path:none;mask:none;-webkit-mask:none';const fitSavedPreview=()=>{const w=selected.tagName==='VIDEO'?selected.videoWidth:selected.naturalWidth;const h=selected.tagName==='VIDEO'?selected.videoHeight:selected.naturalHeight;if(w>0&&h>0){const scale=Math.min(1,88/w,88/h);selected.style.width=Math.round(w*scale)+'px';selected.style.height=Math.round(h*scale)+'px';}};selected.addEventListener(selected.tagName==='VIDEO'?'loadedmetadata':'load',fitSavedPreview,{once:true});commentStickerInline.replaceChildren(selected);commentStickerInline.style.display='flex';commentComposer.classList.add('has-sticker-draft');addCommentStickerRemoveButton();mediaDraft.style.display='none';trimPanel.style.display='none';mediaCaption.style.display='none';mediaPostButton.style.display='none';saveStickerButton.style.display='none';uploadOptions.style.display='none';commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';commentInput?.focus?.();};savedStickerGallery.append(b);if(path===selectPath){b.style.order='-1';}}if(!files.length){console.warn('JOINT saved stickers: no files found in joint-saved-stickers for user folders',stickerUserIds,listErrors);if(listErrors.length)throw new Error('Could not list joint-saved-stickers. Check Storage SELECT/list permission: '+listErrors.join('; '));window.jointAlert('No saved stickers found in joint-saved-stickers/'+stickerUserIds[0]+'/saved-stickers.')};}catch(e){window.jointAlert('Could not open saved stickers: '+(e.message||e));}};savedStickersOption.onclick=()=>openSavedStickers();;uploadAnimation.onclick=()=>{uploadOptions.style.display=uploadOptions.style.display==='grid'?'none':'grid';};const savedStickerGallery=document.createElement('div');savedStickerGallery.style.cssText='grid-column:1/-1;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));grid-auto-rows:52px;gap:6px;padding:4px;justify-content:start;align-content:start';animationPage.appendChild(savedStickerGallery);const mediaDraft=document.createElement('div');mediaDraft.style.cssText='grid-column:1/-1;display:none;border:1px solid #e8e0f2;border-radius:14px;padding:10px;background:#fff';const mediaCaption=document.createElement('input');mediaCaption.type='text';mediaCaption.maxLength=500;mediaCaption.style.display='none';mediaCaption.placeholder='Write text to post with this sticker…';mediaCaption.style.cssText='width:100%;box-sizing:border-box;padding:11px;border:1px solid #e3d8f3;border-radius:10px;margin:7px 0';mediaCaption.style.display='none';let mediaSavedUrl='',mediaSavedType='video/webm',newlySavedStickerName='';const mediaPreview=document.createElement('div');mediaPreview.style.cssText='width:320px;height:320px;max-width:100%;aspect-ratio:1/1;box-sizing:border-box;overflow:hidden;border-radius:12px;background:#f8f5fc;display:grid;place-items:center;margin:8px auto;border:1px solid #e3d8f3';const trimPanel=document.createElement('div');trimPanel.style.cssText='display:none;width:100%;max-width:320px;box-sizing:border-box;border:1px solid #e3d8f3;border-radius:10px;padding:8px;margin:8px auto;background:#faf7ff;overflow:hidden';const trimTitle=document.createElement('strong');trimTitle.textContent='Trim video sticker';const trimHint=document.createElement('small');trimHint.textContent='Choose a clip up to 10 seconds.';trimHint.style.cssText='display:block;font-size:11px;color:#6b5b80;margin:4px 0';const trimStartLabel=document.createElement('label');trimStartLabel.textContent='Start: 0.0s';const trimStart=document.createElement('input');trimStart.type='range';trimStart.min='0';trimStart.max='0';trimStart.step='0.1';trimStart.value='0';trimStart.className='joint-trim-range joint-trim-start';trimStart.style.cssText='position:absolute;inset:0;width:100%;height:30px;margin:0;background:transparent;pointer-events:auto;appearance:none;accent-color:#6034c8;z-index:3';const trimEndLabel=document.createElement('label');trimEndLabel.textContent='End: 0.0s';const trimEnd=document.createElement('input');trimEnd.type='range';trimEnd.min='0';trimEnd.max='0';trimEnd.step='0.1';trimEnd.value='0';trimEnd.className='joint-trim-range joint-trim-end';trimEnd.style.cssText='position:absolute;inset:0;width:100%;height:30px;margin:0;background:transparent;pointer-events:auto;appearance:none;accent-color:#6034c8;z-index:4';const trimApply=document.createElement('button');trimApply.type='button';trimApply.textContent='Save sticker';trimApply.style.cssText='width:100%;border:0;border-radius:9px;padding:10px;background:#6034c8;color:white;font-weight:800;margin-top:8px';const trimTrack=document.createElement('div');trimTrack.style.cssText='position:relative;height:30px;margin:8px 0 14px;border-radius:999px;background:#e8e3ef;border:1px solid #d8cce9;overflow:visible;touch-action:pan-y';trimStart.style.pointerEvents='auto';trimEnd.style.pointerEvents='auto';trimStart.style.background='transparent';trimEnd.style.background='transparent';trimTrack.append(trimStart,trimEnd);const trimCss=document.createElement('style');trimCss.textContent='.joint-trim-range{appearance:none;-webkit-appearance:none;background:transparent!important;outline:none}.joint-trim-range::-webkit-slider-runnable-track{height:30px;background:transparent;border:0}.joint-trim-range::-moz-range-track{height:30px;background:transparent;border:0}.joint-trim-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:20px;height:20px;border-radius:50%;background:#6034c8;border:3px solid #fff;box-shadow:0 1px 4px #39215c55;margin-top:5px}.joint-trim-range::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#6034c8;border:3px solid #fff;box-shadow:0 1px 4px #39215c55}';if(!document.querySelector('#joint-trim-range-css')){trimCss.id='joint-trim-range-css';document.head.appendChild(trimCss)};const trimCancel=document.createElement('button');trimCancel.type='button';trimCancel.textContent='×';trimCancel.setAttribute('aria-label','Cancel media editing');trimCancel.title='Cancel editing';trimCancel.style.cssText='position:absolute;top:6px;right:7px;width:30px;height:30px;border:0;border-radius:50%;background:#f1eafb;color:#5424b5;font-size:23px;line-height:1;cursor:pointer;z-index:5';trimPanel.style.position='relative';trimCancel.onclick=()=>{selectedMediaFile=null;animationInput.value='';if(mediaPreviewUrl){URL.revokeObjectURL(mediaPreviewUrl);mediaPreviewUrl=null}preview=null;mediaPreview.replaceChildren();mediaDraft.style.display='none';trimPanel.style.display='none';mediaPostButton.style.display='none';trimStart.value='0';trimEnd.value='0';};trimPanel.append(trimCancel,trimTitle,trimHint,trimStartLabel,trimTrack,trimEndLabel,trimApply);const paintTrimTrack=()=>{const d=Number(trimStart.max)||0,a=d?Math.max(0,Math.min(100,Number(trimStart.value)/d*100)):0,b=d?Math.max(a,Math.min(100,Number(trimEnd.value)/d*100)):100;trimTrack.style.background='linear-gradient(to right,#e8e3ef 0%,#e8e3ef '+a+'%,#6034c8 '+a+'%,#6034c8 '+b+'%,#e8e3ef '+b+'%,#e8e3ef 100%)'};const installTrimHandleDrag=()=>{trimStart.style.pointerEvents='none';trimEnd.style.pointerEvents='none';let activeHandle=null;const valueAt=(event)=>{const rect=trimTrack.getBoundingClientRect(),duration=Number(trimStart.max)||0;return Math.max(0,Math.min(duration,((event.clientX-rect.left)/Math.max(1,rect.width))*duration))};const chooseHandle=(event)=>{const duration=Number(trimStart.max)||0,a=Number(trimStart.value)||0,b=Number(trimEnd.value)||duration,rect=trimTrack.getBoundingClientRect(),x=Math.max(0,Math.min(1,(event.clientX-rect.left)/Math.max(1,rect.width)))*duration;return Math.abs(x-a)<=Math.abs(x-b)?trimStart:trimEnd};const update=(event)=>{if(!activeHandle)return;const duration=Number(trimStart.max)||0,v=valueAt(event);if(activeHandle===trimStart)trimStart.value=String(Math.min(v,Math.max(0,Number(trimEnd.value)-0.1)));else trimEnd.value=String(Math.max(v,Math.min(duration,Number(trimStart.value)+0.1)));activeHandle.dispatchEvent(new Event('input',{bubbles:true}));};trimTrack.addEventListener('pointerdown',event=>{if(!preview||preview.tagName!=='VIDEO'||!Number(trimStart.max))return;event.preventDefault();activeHandle=chooseHandle(event);trimTrack.setPointerCapture?.(event.pointerId);update(event)});trimTrack.addEventListener('pointermove',event=>{if(activeHandle)update(event)});const stop=()=>{activeHandle=null};trimTrack.addEventListener('pointerup',stop);trimTrack.addEventListener('pointercancel',stop);};installTrimHandleDrag();const mediaPostButton=document.createElement('button');mediaPostButton.type='button';mediaPostButton.textContent='Post comment';mediaPostButton.style.cssText='width:100%;border:0;border-radius:10px;padding:12px;background:#6034c8;color:#fff;font-weight:800';mediaPostButton.style.display='none';const savedCommentArea=document.createElement('div');savedCommentArea.style.cssText='grid-column:1/-1;display:none;gap:8px;padding:8px;border:1px solid #e3d8f3;border-radius:12px';animationPage.appendChild(savedCommentArea);mediaDraft.append(mediaPreview,trimPanel);mediaCaption.style.display='none';animationPage.append(uploadOptions,mediaDraft);let selectedMediaFile=null,mediaPreviewUrl=null,preview=null;
animationInput.onchange=()=>{
 const f=animationInput.files?.[0];if(!f)return;
 if(f.size>50*1024*1024){window.jointAlert('Choose a file under 50 MB.');animationInput.value='';return}
 selectedMediaFile=f;
 if(mediaPreviewUrl)URL.revokeObjectURL(mediaPreviewUrl);
 mediaPreviewUrl=URL.createObjectURL(f);
 mediaPreview.replaceChildren();
 if(f.type.startsWith('video/')){
  preview=document.createElement('video');preview.muted=true;preview.controls=false;preview.autoplay=true;preview.loop=true;preview.playsInline=true;preview.setAttribute('webkit-playsinline','');
 }else{preview=document.createElement('img');preview.alt=f.name}
 preview.src=mediaPreviewUrl;
 preview.style.cssText='display:block;width:320px;height:320px;max-width:100%;max-height:100%;aspect-ratio:1/1;object-fit:contain;object-position:center;background:transparent;border:0';
 mediaPreview.appendChild(preview);mediaDraft.style.display='block';if(preview.tagName==='VIDEO'){preview.addEventListener('loadeddata',()=>{preview.currentTime=0;preview.play().catch(()=>{})},{once:true});preview.addEventListener('timeupdate',()=>{if(preview.currentTime>=Number(trimEnd.value)&&!preview.paused){preview.pause();preview.currentTime=Number(trimStart.value)}})};
 if(f.type.startsWith('video/')){
  trimPanel.style.display='block';
  preview.addEventListener('loadedmetadata',()=>{
   const d=Math.max(0,preview.duration||0);
   trimStart.max=trimEnd.max=String(d);trimStart.value='0';trimEnd.value=String(Math.min(d,10));
   trimStart.max=trimEnd.max=String(d);trimEnd.min='0';preview.currentTime=0;
   trimStartLabel.textContent='Start: 0.0s';trimEndLabel.textContent='End: '+Math.min(d,10).toFixed(1)+'s';paintTrimTrack();preview.currentTime=0;preview.play().catch(()=>{});
  },{once:true});
 }else{trimPanel.style.display='none';saveStickerButton.style.display='block'}

};
trimStart.oninput=()=>{
 if(!preview||preview.tagName!=='VIDEO')return;
 let a=Number(trimStart.value),b=Number(trimEnd.value);
 if(a>=b){b=Math.min(Number(trimEnd.max),a+0.1);trimEnd.value=String(b)}
 trimStartLabel.textContent='Start: '+a.toFixed(1)+'s';trimEndLabel.textContent='End: '+Number(trimEnd.value).toFixed(1)+'s';
 paintTrimTrack();preview.currentTime=a;preview.play().catch(()=>{});
};
trimEnd.oninput=()=>{
 if(!preview||preview.tagName!=='VIDEO')return;
 let b=Number(trimEnd.value),a=Number(trimStart.value);
 if(b<=a){a=Math.max(0,b-0.1);trimStart.value=String(a)}
 trimStartLabel.textContent='Start: '+Number(trimStart.value).toFixed(1)+'s';trimEndLabel.textContent='End: '+b.toFixed(1)+'s';
 paintTrimTrack();preview.currentTime=Math.min(Math.max(preview.currentTime,a),Math.max(a,b-0.05));preview.play().catch(()=>{});
};
trimApply.onclick=async()=>{const original=selectedMediaFile;if(!original)return;if(!original.type.startsWith('video/')){await saveStickerButton.onclick();return}const start=Number(trimStart.value),end=Number(trimEnd.value);if(end<=start||end-start>10){window.jointAlert('Choose a clip up to 10 seconds long.');return}try{trimApply.disabled=true;trimApply.textContent='Preparing sticker…';const v=document.createElement('video');v.src=mediaPreviewUrl;v.muted=true;v.playsInline=true;await new Promise((resolve,reject)=>{v.onloadedmetadata=resolve;v.onerror=reject});const canvas=document.createElement('canvas');canvas.width=v.videoWidth||720;canvas.height=v.videoHeight||1280;const ctx=canvas.getContext('2d');const stream=canvas.captureStream(25);const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'';if(!window.MediaRecorder||!stream)throw new Error('Video trimming is not supported by this browser.');const recorder=new MediaRecorder(stream,mime?{mimeType:mime}:{}),chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};const done=new Promise((resolve,reject)=>{recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||'video/webm'}));recorder.onerror=()=>reject(new Error('Could not create trimmed video.'))});await new Promise((resolve,reject)=>{v.currentTime=start;v.onseeked=resolve;v.onerror=reject});recorder.start();const draw=()=>{if(recorder.state!=='recording')return;ctx.drawImage(v,0,0,canvas.width,canvas.height);if(v.currentTime>=end){v.pause();recorder.stop();return}requestAnimationFrame(draw)};await v.play();draw();const blob=await done;if(!blob.size)throw new Error('Trim produced an empty video.');selectedMediaFile=new File([blob],'joint-sticker-trim.webm',{type:blob.type});if(mediaPreviewUrl)URL.revokeObjectURL(mediaPreviewUrl);mediaPreviewUrl=URL.createObjectURL(blob);preview.src=mediaPreviewUrl;trimApply.textContent='Saving sticker…';await saveEditedSticker();}catch(err){window.jointAlert(err.message||String(err));trimApply.textContent='Save sticker'}finally{trimApply.disabled=false}};const saveStickerButton=document.createElement('button');saveStickerButton.type='button';saveStickerButton.textContent='Save sticker';saveStickerButton.style.cssText='width:100%;border:1px solid #6034c8;border-radius:10px;padding:11px;background:#fff;color:#6034c8;font-weight:800;margin-top:7px';saveStickerButton.style.display='none';const saveEditedSticker=async()=>{const f=selectedMediaFile;if(!f)return;const button=f.type.startsWith('video/')?trimApply:saveStickerButton;try{const {data:saveAuthData,error:saveAuthError}=await client.auth.getUser();if(saveAuthError)throw saveAuthError;const saveUserId=saveAuthData?.user?.id||currentUser?.id;if(!saveUserId)throw new Error('Please sign in to save stickers.');button.disabled=true;button.textContent='Saving…';const ext=(f.name.split('.').pop()||'webm').toLowerCase().replace(/[^a-z0-9]/g,'')||'webm';const path=saveUserId+'/saved-stickers/'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;const {data:uploaded,error}=await client.storage.from('joint-saved-stickers').upload(path,f,{cacheControl:'3600',upsert:false,contentType:f.type||'application/octet-stream'});if(error)throw error;mediaSavedType=f.type||'video/webm';const savedPath=uploaded?.path||path;const {data:publicData}=client.storage.from('joint-saved-stickers').getPublicUrl(savedPath);mediaSavedUrl=publicData?.publicUrl||'';if(!mediaSavedUrl)throw new Error('Could not create a saved sticker URL.');mediaDraft.style.display='none';selectedMediaFile=null;animationInput.value='';trimPanel.style.display='none';saveStickerButton.style.display='none';await openSavedStickers();}catch(e){window.jointAlert('Could not save sticker: '+(e.message||e));}finally{button.disabled=false;button.textContent='Save and post sticker';}};saveStickerButton.onclick=saveEditedSticker;mediaPostButton.onclick=async()=>{if(!mediaSavedUrl||mediaPostButton.disabled)return;const commentText=mediaCaption.value.trim();mediaPostButton.disabled=true;mediaPostButton.textContent='Posting…';try{if(!post?.id)throw new Error('This post is not available for media comments.');if(!currentUser?.id)throw new Error('Please sign in before posting.');const payload={kind:'animated',name:selectedMediaFile?.name||'Saved sticker',media_url:mediaSavedUrl,media_type:mediaSavedType,caption:commentText};const content='JOINT_GIFT_CARD::'+JSON.stringify(payload);const {error}=await client.from('joint_comments').insert({post_id:post.id,user_id:currentUser.id,content,parent_comment_id:null});if(error)throw error;commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';mediaDraft.style.display='none';savedCommentArea.style.display='none';mediaSavedUrl='';mediaSavedType='video/webm';selectedMediaFile=null;animationInput.value='';mediaCaption.value='';mediaCaption.style.display='none';saveStickerButton.textContent='Save sticker';await loadComments();}catch(err){window.jointAlert('Could not post sticker comment: '+(err?.message||String(err)))}finally{mediaPostButton.disabled=false;mediaPostButton.textContent='Post comment'}};animationPage.appendChild(uploadAnimation);animationPage.insertBefore(uploadAnimation,animationPage.firstChild);animationPage.insertBefore(mediaDraft,uploadAnimation);animationPage.insertBefore(uploadOptions,uploadAnimation.nextSibling);
        pickerPages.append(stickerPage,giftPage,animationPage);pickerBody.appendChild(pickerPages);let swipeX=0;pickerBody.addEventListener('touchstart',e=>{swipeX=e.changedTouches[0].clientX},{passive:true});pickerBody.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-swipeX;if(Math.abs(dx)>55){const next=Math.max(0,Math.min(2,activePage+(dx<0?1:-1)));pickerTabs.children[next]?.click()}},{passive:true});commentToolsPanel.append(pickerTabs,pickerBody,giftPinPrompt);
        giftCancel.onclick=()=>{giftPinPrompt.hidden=true;giftPinPrompt.style.display='none';selectedGift=null};giftSend.onclick=async()=>{const pin=giftPin.value.trim();if(!selectedGift)return;if(!/^[0-9]{6}$/.test(pin)){window.jointAlert('Enter your six-digit wallet PIN.');return}if(!post.author_id||post.author_id===currentUser.id){window.jointAlert('You cannot send a gift to yourself.');return}giftSend.disabled=true;try{const c=await getClient();const key=crypto.randomUUID?crypto.randomUUID():('commentgift-'+Date.now());const r=await c.rpc('joint_diamond_send_comment_gift',{p_post_id:post.id,p_recipient_user_id:post.author_id,p_diamond_amount:selectedGift[2],p_pin:pin,p_idempotency_key:key});if(r.error)throw r.error;if(!r.data?.ok)throw new Error(r.data?.message||'Gift could not be sent.');const sentGift=selectedGift;setCommentStickerDraft({kind:'gift',name:sentGift[1],emoji:sentGift[0],diamonds:sentGift[2]});giftPin.value='';giftPinPrompt.hidden=true;giftPinPrompt.style.display='none';commentToolsPanel.hidden=true;commentToolsPanel.style.display='none';selectedGift=null;}catch(e){window.jointAlert('Could not send gift: '+(e.message||'Unknown error'))}finally{giftSend.disabled=false}};
        giftPinPrompt.append(selectedGiftLabel,giftPin,giftSend,giftCancel);commentPlus.onclick=()=>{commentToolsPanel.hidden=!commentToolsPanel.hidden;commentToolsPanel.style.display=commentToolsPanel.hidden?'none':'grid';if(!commentToolsPanel.hidden){giftPinPrompt.hidden=true;pickerBody.scrollTop=0}};
        const sendComment=document.createElement('button');sendComment.type='submit';sendComment.setAttribute('aria-label','Post comment');sendComment.title='Send comment';sendComment.style.cssText='flex:0 0 40px;width:40px;height:40px;min-width:40px;border:0;border-radius:50%;padding:0;background:linear-gradient(145deg,#7544e8,#5424b5);color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 3px 9px rgba(84,36,181,.24);margin-left:10px';const sendPlane=document.createElementNS('http://www.w3.org/2000/svg','svg');sendPlane.setAttribute('viewBox','0 0 24 24');sendPlane.setAttribute('width','21');sendPlane.setAttribute('height','21');sendPlane.setAttribute('fill','none');sendPlane.setAttribute('aria-hidden','true');const sendPlanePath=document.createElementNS('http://www.w3.org/2000/svg','path');sendPlanePath.setAttribute('d','M3 11.5 21 3l-5.8 18-3.3-7.2L3 11.5Zm8.9 2.3L21 3');sendPlanePath.setAttribute('stroke','white');sendPlanePath.setAttribute('stroke-width','2.2');sendPlanePath.setAttribute('stroke-linecap','round');sendPlanePath.setAttribute('stroke-linejoin','round');sendPlane.appendChild(sendPlanePath);sendComment.appendChild(sendPlane);
        let selectedSavedStickerForComment=null;const addCommentStickerRemoveButton=()=>{commentStickerInline.style.position='relative';const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove selected sticker');remove.style.cssText='position:absolute;top:1px;right:1px;z-index:5;width:20px;height:20px;min-width:20px;padding:0;border:0;border-radius:50%;background:rgba(35,24,48,.82);color:#fff;font-size:18px;font-weight:800;line-height:18px;text-align:center;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.25)';remove.onclick=(event)=>{event.preventDefault();event.stopPropagation();const media=commentStickerInline.querySelector('video');if(media)media.pause();selectedSavedStickerForComment=null;commentStickerInline.replaceChildren();commentStickerInline.style.display='none';commentComposer.classList.remove('has-sticker-draft');commentComposer.style.display='flex';commentComposer.style.flexDirection='row';commentComposer.style.gridTemplateColumns='';commentComposer.style.gridTemplateRows='';commentComposer.style.borderRadius='999px';commentComposer.style.padding='7px 12px';commentComposer.style.flexWrap='nowrap';commentInput.style.flex='1 1 auto';commentInput.style.width='0';commentInput.style.minHeight='34px';commentInput.style.gridColumn='';commentInput.style.gridRow='';commentInputShell.style.gridColumn='';commentInputShell.style.gridRow='';commentPlus.style.marginRight='8px';commentStickerInline.style.width='58px';commentStickerInline.style.height='58px';commentStickerInline.style.minHeight='58px';commentStickerInline.style.gridColumn='';commentStickerInline.style.gridRow='';commentPlus.style.gridColumn='';commentPlus.style.gridRow='';sendComment.style.gridColumn='';sendComment.style.gridRow='';mediaSavedUrl='';mediaSavedType='video/webm';selectedMediaFile=null;};commentStickerInline.appendChild(remove);};const setCommentStickerDraft=(payload)=>{selectedSavedStickerForComment=payload;commentStickerInline.replaceChildren();if(payload?.emoji){const preview=document.createElement('span');preview.textContent=payload.emoji;preview.style.cssText='display:inline-flex;align-items:center;justify-content:center;width:auto;height:auto;min-width:0;max-width:88px;box-sizing:border-box;font-size:48px;line-height:1;overflow:visible';commentStickerInline.appendChild(preview);if(Number(payload.diamonds)>0){const price=document.createElement('small');price.textContent=payload.diamonds+' 💎';price.style.cssText='font-size:11px;font-weight:800;color:#6938d1';commentStickerInline.appendChild(price)}}else if(payload?.media_url){const media=document.createElement(String(payload.media_type||'').startsWith('video/')?'video':'img');media.src=payload.media_url;if(media.tagName==='VIDEO'){media.muted=true;media.defaultMuted=true;media.loop=true;media.autoplay=true;media.playsInline=true;media.controls=false;media.setAttribute('playsinline','');media.addEventListener('loadedmetadata',()=>media.play().catch(()=>{}),{once:true})}else media.alt=payload.name||'Selected sticker';const fitPreview=()=>{const naturalW=media.tagName==='VIDEO'?media.videoWidth:media.naturalWidth;const naturalH=media.tagName==='VIDEO'?media.videoHeight:media.naturalHeight;if(naturalW>0&&naturalH>0){const scale=Math.min(1,88/naturalW,88/naturalH);media.style.width=Math.max(1,Math.round(naturalW*scale))+'px';media.style.height=Math.max(1,Math.round(naturalH*scale))+'px';media.style.minWidth='0';media.style.minHeight='0';media.style.maxWidth='88px';media.style.maxHeight='88px';media.style.aspectRatio='auto';}};media.addEventListener(media.tagName==='VIDEO'?'loadedmetadata':'load',fitPreview,{once:true});media.style.cssText='display:block;width:auto;height:auto;min-width:0;min-height:0;max-width:88px;max-height:88px;object-fit:contain;object-position:center;border-radius:8px;flex:0 0 auto';if(media.tagName==='VIDEO')media.addEventListener('loadedmetadata',()=>media.play().catch(()=>{}),{once:true});commentStickerInline.appendChild(media)}commentStickerInline.style.display='inline-flex';commentComposer.classList.add('has-sticker-draft');commentStickerInline.style.width='max-content';commentStickerInline.style.minWidth='0';commentStickerInline.style.maxWidth='100%';commentStickerInline.style.height='auto';commentStickerInline.style.minHeight='0';commentStickerInline.style.maxHeight='none';commentStickerInline.style.flex='0 0 auto';commentStickerInline.style.boxSizing='border-box';commentStickerInline.style.padding='6px';commentStickerInline.style.gridColumn='1 / -1';commentStickerInline.style.gridRow='1';commentComposer.style.display='grid';commentComposer.style.flexDirection='';commentComposer.style.gridTemplateColumns='minmax(0,1fr) 30px 40px';commentComposer.style.gridTemplateRows='auto auto';commentComposer.style.borderRadius='16px';commentComposer.style.padding='8px 10px';commentComposer.style.gap='7px';commentComposer.style.alignItems='center';commentInput.style.flex='';commentInput.style.width='100%';commentInput.style.minWidth='0';commentInput.style.minHeight='42px';commentInput.style.boxSizing='border-box';commentInputShell.style.gridColumn='1';commentInputShell.style.gridRow='2';commentInput.style.width='100%';commentInput.style.flex='1 1 auto';commentPlus.style.gridColumn='2';commentPlus.style.gridRow='2';commentPlus.style.marginRight='8px';sendComment.style.gridColumn='3';sendComment.style.gridRow='2';addCommentStickerRemoveButton();};const commentStickerInline=document.createElement('span');commentStickerInline.className='joint-comment-sticker-draft';commentStickerInline.style.cssText='display:none;width:58px;height:58px;min-width:58px;max-width:58px;flex:0 0 58px;align-items:center;justify-content:center;overflow:visible;border-radius:12px;margin:2px 0;background:#f7f2ff;border:1px solid #e4d8f5;position:relative;clip-path:none';const commentComposer=document.createElement('div');commentComposer.className='joint-comment-composer';commentComposer.style.cssText='display:flex;flex:1 1 100%;flex-direction:row;align-items:center;gap:9px;min-width:0;width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid #d8d1e3;border-radius:999px;background:#fff';composerAvatar.style.cssText='display:inline-flex;align-items:center;justify-content:center;flex:0 0 34px;width:34px;height:34px;border-radius:50%;overflow:hidden;border:2px solid #8b5cf6;background:#f1e8ff;color:#5b21b6;font-size:11px;font-weight:900;box-shadow:0 1px 5px #7138d333';const commentInputShell=document.createElement('div');commentInputShell.className='joint-comment-input-shell';commentInputShell.style.cssText='display:flex;align-items:center;justify-content:flex-start;gap:8px;flex:1 1 auto;min-width:0;width:auto;margin:0;padding:0';commentInputShell.append(composerAvatar,commentInput);commentComposer.append(commentInputShell,commentStickerInline,commentPlus,sendComment);commentComposer.style.justifyContent='flex-start';commentComposer.style.paddingLeft='6px';commentComposer.style.paddingRight='8px';commentComposer.style.gap='6px';commentInputShell.style.justifyContent='flex-start';commentInputShell.style.alignItems='center';commentInputShell.style.width='auto';commentInputShell.style.flex='1 1 auto';commentInputShell.style.minWidth='0';commentInputShell.style.boxSizing='border-box';composerAvatar.style.order='0';composerAvatar.style.margin='0';composerAvatar.style.flex='0 0 34px';composerAvatar.style.alignSelf='center';commentInput.style.order='1';commentInput.style.flex='1 1 auto';commentInput.style.minWidth='0';commentInput.style.textAlign='left';commentPlus.style.marginRight='8px';commentForm.append(commentComposer);document.body.appendChild(commentToolsPanel);
        const commentHandle=document.createElement('div');commentHandle.className='joint-comment-sheet-handle';commentHandle.setAttribute('role','button');commentHandle.setAttribute('aria-label','Swipe down to close comments');commentHandle.tabIndex=0;
        commentPanel.append(commentHandle,commentList,commentForm);interactionBox.appendChild(commentPanel);if(hasOwnMedia){card.appendChild(interactionBox);}else{card.appendChild(interactionBox);}
        let commentDragStartY=null;
        commentHandle.addEventListener('touchstart',event=>{commentDragStartY=event.touches?.[0]?.clientY??null;},{passive:true});
        commentHandle.addEventListener('touchmove',event=>{if(commentDragStartY===null)return;const y=event.touches?.[0]?.clientY??commentDragStartY;if(y-commentDragStartY>12)event.preventDefault();},{passive:false});
        const closeOwnCommentSheet=()=>{commentPanel.hidden=true;commentPanel.style.display='none';commentPanel.classList.remove('joint-own-comment-sheet');mediaStage.classList.remove('joint-own-comments-open');document.querySelectorAll('.joint-own-comment-backdrop').forEach(x=>x.remove());document.body.classList.remove('joint-comment-sheet-open');document.documentElement.classList.remove('joint-comment-sheet-open');document.body.style.removeProperty('--joint-comment-scroll-lock');if(hasOwnMedia){const firstMedia=mediaStage.querySelector('video,img');if(firstMedia){firstMedia.style.maxHeight='';firstMedia.style.height='';firstMedia.style.minHeight='';}}};
        commentHandle.addEventListener('touchend',event=>{if(commentDragStartY===null)return;const y=event.changedTouches?.[0]?.clientY??commentDragStartY;if(y-commentDragStartY>65)closeOwnCommentSheet();commentDragStartY=null;},{passive:true});
        commentHandle.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();closeOwnCommentSheet();}});
        let replyTargetCommentId=null,replyMentionToken=null;commentInput.addEventListener("input",()=>{if(replyTargetCommentId&&replyMentionToken&&!commentInput.value.includes(replyMentionToken)){replyTargetCommentId=null;replyMentionToken=null;commentInput.placeholder="Write a comment…";}});
        const loadComments = async (renderOptions = {}) => {
          commentList.replaceChildren();
          try {
            const c=await getClient();
            const {data:fetchedRows,error}=await c.from('joint_comments').select('id,user_id,content,created_at,parent_comment_id').eq('post_id',post.id).order('created_at',{ascending:true}).order('id',{ascending:true});
            if(error)throw error;
            // Keep the inserted row visible even if the read replica/cache has not
            // returned it yet. The row comes from Supabase's successful INSERT response.
            const rows=[...(fetchedRows||[])];
            const postedRow=renderOptions.postedRow;
            if(postedRow?.id&&!rows.some(row=>String(row.id)===String(postedRow.id))){rows.push(postedRow);rows.sort((a,b)=>(new Date(a.created_at||0)-new Date(b.created_at||0))||String(a.id).localeCompare(String(b.id)));  } 

            const ids=[...new Set((rows||[]).map(x=>x.user_id).filter(Boolean))];let profiles=[];
            if(ids.length){const pr=await c.from('joint_profiles').select('id,display_name,username,avatar_url').in('id',ids);if(!pr.error)profiles=pr.data||[];}
            const profileMap=new Map(profiles.map(x=>[x.id,x]));
            const byParent=new Map();(rows||[]).forEach(row=>{const key=row.parent_comment_id||null;if(!byParent.has(key))byParent.set(key,[]);byParent.get(key).push(row)});for(const group of byParent.values())group.sort((a,b)=>(new Date(a.created_at||0)-new Date(b.created_at||0))||String(a.id).localeCompare(String(b.id))); 
            const renderRow=(row,depth=0,container=commentList,threadRootId=null)=>{
              const prof=profileMap.get(row.user_id)||{},nameText=prof.display_name||'JOINT member';
              const item=document.createElement('div');item.dataset.jointCommentId=String(row.id);if(String(renderOptions.animateId||'')===String(row.id))item.classList.add('joint-comment-posted-once');item.style.cssText=`box-sizing:border-box;width:100%;max-width:100%;min-width:0;background:${depth===0?'linear-gradient(145deg,#f3e8ff 0%,#e9ddff 100%)':'linear-gradient(145deg,#faf5ff 0%,#efe7ff 100%)'};border:${depth===0?'1px solid #c4a5fd':'1px solid #ddd0f7'};border-radius:14px;padding:10px;box-shadow:0 3px 10px rgba(70,35,120,.08);overflow-wrap:anywhere;word-break:normal;overflow:visible;flex:0 0 auto;align-self:stretch;height:auto;min-height:fit-content`;
              const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:9px;min-width:0;width:100%;flex-wrap:nowrap';
              const avatar=document.createElement('a');avatar.href='member-profile.html?id='+encodeURIComponent(row.user_id||'');avatar.style.cssText='width:40px;height:40px;min-width:40px;min-height:40px;flex:0 0 40px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:#eee5ff;color:#5424b5;font-size:12px;font-weight:800;text-decoration:none;border:2px solid transparent;background-image:linear-gradient(#eee5ff,#eee5ff),linear-gradient(135deg,#a855f7,#6d28d9,#c084fc);background-origin:border-box;background-clip:padding-box,border-box;box-shadow:0 2px 8px #7138d333';
              const initials=nameText.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'J';avatar.textContent=initials;
              if(prof.avatar_url){const img=document.createElement('img');img.src=prof.avatar_url;img.alt=nameText+' profile picture';img.style.cssText='width:100%;height:100%;object-fit:cover';img.onerror=()=>{img.remove();avatar.textContent=initials};avatar.textContent='';avatar.appendChild(img)}
              const name=document.createElement('a');name.textContent=nameText;name.href='member-profile.html?id='+encodeURIComponent(row.user_id||'');name.style.cssText='font-weight:800;color:inherit;text-decoration:none;min-width:0;white-space:normal;overflow-wrap:anywhere;flex:1 1 auto;line-height:1.35';const reactionMenu=document.createElement('button');reactionMenu.type='button';reactionMenu.textContent='⋯';reactionMenu.setAttribute('aria-label','Choose a reaction');reactionMenu.title='React';reactionMenu.style.cssText='flex:0 0 30px;width:30px;height:30px;border:0;border-radius:50%;background:rgba(91,45,160,.08);color:#5b2ca0;font-size:21px;font-weight:900;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center';head.append(avatar,name,reactionMenu);item.append(head);
              const giftPrefix='JOINT_GIFT_CARD::';const rawComment=String(row.content||'');if(rawComment.startsWith(giftPrefix)){let gift=null;try{gift=JSON.parse(rawComment.slice(giftPrefix.length))}catch(e){}const giftWrap=document.createElement('div');giftWrap.className='joint-gift-comment-card';giftWrap.style.cssText='display:flex;flex-direction:column;align-items:flex-start;gap:5px;width:100%;max-width:100%;min-width:0;margin:7px 0;box-sizing:border-box;background:transparent;border:0;padding:0;overflow:visible';if(gift?.caption){const caption=document.createElement('p');caption.textContent=gift.caption;caption.style.cssText='margin:0;width:100%;white-space:pre-wrap;overflow-wrap:anywhere;color:#17111f;font-size:1.05rem;font-weight:800;line-height:1.5';giftWrap.append(caption)}if(gift?.emoji){const sticker=document.createElement('span');sticker.textContent=gift.emoji;if(gift.kind==='animated'){sticker.className='joint-comment-animated-emoji joint-animated-sticker';sticker.tabIndex=0;sticker.setAttribute('role','button');sticker.setAttribute('aria-label','View animated sticker full screen');}sticker.style.cssText='display:block;width:70px;height:70px;line-height:70px;text-align:center;font-size:48px;flex:0 0 70px';giftWrap.append(sticker)}if(Number(gift?.diamonds)>0){const price=document.createElement('small');price.textContent=gift.diamonds+' 💎';price.style.cssText='font-size:12px;font-weight:800;color:#6938d1';giftWrap.append(price)}if(gift?.media_url){
 const stickerUrl=String(gift.media_url||'');
 const stickerMime=String(gift.media_type||'').toLowerCase();
 const stickerIsVideo=stickerMime.startsWith('video/')||/\.(mp4|webm|mov|m4v|ogv|mpeg|mpg)(?:[?#]|$)/i.test(stickerUrl);
 const media=document.createElement(stickerIsVideo?'video':'img');
 media.className='jconv-sticker-message room-sticker-message comment-sticker joint-comment-sticker-media';
 media.dataset.jointCommentSticker='1';
 media.tabIndex=0;
 media.setAttribute('role','button');
 media.setAttribute('aria-label',gift.name||'View animated sticker full screen');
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
 media.style.cssText='display:block;width:100px;height:100px;min-width:100px;min-height:100px;max-width:100px;max-height:100px;aspect-ratio:1/1;box-sizing:border-box;object-fit:contain;object-position:center center;border:0;border-radius:8px;padding:0;margin:2px 0;flex:0 0 100px;background:transparent';
 media.src=stickerUrl;
 giftWrap.appendChild(media);
 if(stickerIsVideo){
   // Social comments must render sticker clips as compact media, never through
   // the shared full-size post-video player (which adds a 16:9 dark wrapper).
   const normalizeSocialCommentSticker=()=>{
     if(!media.isConnected)return;
     const player=media.closest('.joint-video-player');
     if(player&&player.parentNode){
       player.parentNode.insertBefore(media,player);
       player.remove();
     }
     media.controls=false;
     media.removeAttribute('controls');
     media.setAttribute('muted','');
     media.setAttribute('playsinline','');
     media.setAttribute('webkit-playsinline','');
     media.style.setProperty('display','block','important');
     media.style.setProperty('position','static','important');
     media.style.setProperty('width','100px','important');
     media.style.setProperty('height','100px','important');
     media.style.setProperty('min-width','100px','important');
     media.style.setProperty('min-height','100px','important');
     media.style.setProperty('max-width','100px','important');
     media.style.setProperty('max-height','100px','important');
     media.style.setProperty('aspect-ratio','1 / 1','important');
     media.style.setProperty('object-fit','cover','important');
     media.style.setProperty('object-position','center','important');
     media.style.setProperty('background','transparent','important');
     media.style.setProperty('border','0','important');
     media.style.setProperty('border-radius','0','important');
     media.style.setProperty('clip-path','none','important');
     media.style.setProperty('-webkit-clip-path','none','important');
     media.style.setProperty('mask','none','important');
     media.style.setProperty('-webkit-mask','none','important');
     media.style.setProperty('margin','2px 0','important');
     media.style.setProperty('padding','0','important');
     media.style.setProperty('flex','0 0 100px','important');
     media.style.setProperty('transform','none','important');
   };
   normalizeSocialCommentSticker();
   // The shared video controller can initialize after the comment is painted.
   // Watch this sticker only and remove any late-added full-size player wrapper.
   const stickerObserver=new MutationObserver(()=>{
     if(!media.isConnected){stickerObserver.disconnect();return;}
     normalizeSocialCommentSticker();
   });
   stickerObserver.observe(giftWrap,{childList:true,subtree:true});
   media.addEventListener('loadedmetadata',()=>{normalizeSocialCommentSticker();media.play().catch(()=>{});},{once:true});
   media.addEventListener('canplay',()=>{normalizeSocialCommentSticker();if(media.paused)media.play().catch(()=>{});});
   media.addEventListener('emptied',normalizeSocialCommentSticker);
 }
}item.append(giftWrap)}else{const text=document.createElement('p');text.style.cssText='margin:7px 0;white-space:pre-wrap;overflow-wrap:anywhere;color:#17111f;font-size:1.08rem;font-weight:900;line-height:1.6;text-shadow:0 0 .01px currentColor';text.textContent=rawComment;item.append(text)}
              const reply=document.createElement('button');reply.type='button';reply.innerHTML='<span aria-hidden="true" style="font-size:17px;line-height:1">↶</span><span>Reply</span>';reply.style.cssText='display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;color:#6333c7;font-weight:850;font-size:13px;padding:5px 2px;cursor:pointer;touch-action:manipulation';
              const replyForm=document.createElement('form');replyForm.hidden=true;replyForm.className='joint-reply-form';replyForm.style.cssText='display:flex;flex-wrap:wrap;gap:7px;margin-top:8px;width:100%;max-width:100%;min-width:0;box-sizing:border-box';const replyInput=document.createElement('input');replyInput.type='text';replyInput.maxLength=500;replyInput.required=true;replyInput.placeholder='Reply to '+nameText+'…';if(depth>0){const replyUsername=String(prof.username||'').trim().replace(/^@/,'').replace(/\s+/g,'');replyInput.value=(replyUsername?'@'+replyUsername:'@'+String(nameText||'JOINT member').trim().replace(/\s+/g,''))+' ';}replyInput.style.cssText='flex:1 1 150px;min-width:0;max-width:100%;box-sizing:border-box;padding:9px;border:1px solid #e7e0f1;border-radius:9px';const replySend=document.createElement('button');replySend.type='submit';replySend.textContent='Send';replySend.style.cssText='border:0;border-radius:9px;padding:8px 12px;background:#6938d1;color:white;font-weight:700';replyForm.append(replyInput,replySend);
              reply.onclick=()=>{replyTargetCommentId=threadRootId||row.id;const targetUsername=String(prof.username||'').trim().replace(/^@/,'').replace(/\s+/g,'');replyMentionToken=targetUsername?'@'+targetUsername:'@'+String(nameText||'JOINT member').trim().replace(/\s+/g,'');commentInput.value=replyMentionToken+' ';commentInput.placeholder='Reply to '+nameText+'…';commentInput?.focus?.();commentInput.scrollIntoView({behavior:'smooth',block:'nearest'});};replyForm.hidden=true;replyForm.onsubmit=async ev=>{ev.preventDefault();const content=replyInput.value.trim();if(!content)return;const oldAnchor=commentList.style.overflowAnchor;commentList.style.overflowAnchor='none';replySend.disabled=true;try{const {data:postedReply,error}=await c.from('joint_comments').insert({post_id:post.id,user_id:currentUser.id,content,parent_comment_id:threadRootId||row.id}).select('id,user_id,content,created_at,parent_comment_id').single();if(error)throw error;replyInput.value='';replyInput.blur();(window.__jointOpenReplyThreads||(window.__jointOpenReplyThreads=new Set())).add('social:'+String(post.id)+':'+String(threadRootId||row.id));await refreshPostedComment(postedReply?.id,postedReply);requestAnimationFrame(()=>{commentList.style.overflowAnchor=oldAnchor;});}catch(err){commentList.style.overflowAnchor=oldAnchor;window.jointAlert('Could not post reply: '+err.message)}finally{replySend.disabled=false}};
              const reactionWrap=document.createElement('div');reactionWrap.className='joint-comment-reaction-row';reactionWrap.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:7px 0';
              const addReact=document.createElement('button');addReact.type='button';addReact.textContent='+';addReact.setAttribute('aria-label','React to comment');addReact.style.cssText='border:0;background:#f0e8ff;color:#5424b5;border-radius:50%;width:38px;height:38px;font-weight:900;font-size:1.25rem;cursor:pointer';
              const picker=document.createElement('div');picker.className='joint-comment-reaction-picker';picker.hidden=true;picker.style.cssText='display:none;flex-wrap:nowrap;align-items:center;justify-content:center;gap:4px;width:max-content;max-width:100%;padding:4px 6px;margin:2px 0;background:#fff;border:1px solid #e4d8f5;border-radius:999px;box-shadow:0 3px 12px rgba(48,28,82,.12)';
              // Local show/hide helpers ensure each card's three-dot button opens
              // its own existing reaction picker (and avoids undefined globals).
              const showReactionPicker=()=>{picker.hidden=false;picker.style.display='flex';picker.setAttribute('aria-hidden','false');};
              const hideReactionPicker=()=>{picker.hidden=true;picker.style.display='none';picker.setAttribute('aria-hidden','true');};
              const emojis=['❤️','👍','😂','😡'];
              // Keep comment reaction badges separate from the picker so a tap can
              // paint the new count synchronously, before any network request finishes.
              const reactionCounts=new Map();const reactionBadges=new Map();const pendingReactionEmojis=new Set();let reactionReadVersion=0;
              const reactionCountArea=document.createElement('div');reactionCountArea.className='social-comment-reaction-counts';reactionCountArea.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:8px';
              const paintReaction=(emoji)=>{const count=Number(reactionCounts.get(emoji)||0);let badge=reactionBadges.get(emoji);if(count<=0){if(badge)badge.remove();reactionBadges.delete(emoji);return}if(!badge){badge=document.createElement('span');badge.className='social-comment-reaction-count';badge.style.cssText='display:inline-flex;align-items:center;font-size:1.1rem;font-weight:700;line-height:1.4';reactionBadges.set(emoji,badge);reactionCountArea.appendChild(badge)}badge.textContent=emoji+' '+count;badge.setAttribute('aria-label',emoji+' '+count+' reactions')};
              const applyReactionRows=(data)=>{const allowed=new Set(emojis);const counts=new Map();const seen=new Set();(data||[]).forEach(r=>{if(!allowed.has(r.emoji))return;const key=String(r.user_id||'')+'|'+r.emoji;if(seen.has(key))return;seen.add(key);counts.set(r.emoji,(counts.get(r.emoji)||0)+1)});reactionCounts.clear();counts.forEach((count,emoji)=>reactionCounts.set(emoji,count));for(const emoji of new Set([...reactionBadges.keys(),...emojis]))paintReaction(emoji)};
              const drawReactions=async()=>{const version=++reactionReadVersion;try{const {data,error}=await c.from('joint_comment_reactions').select('emoji,user_id').eq('context_type','post').eq('context_id',String(post.id)).eq('comment_id',String(row.id));if(error)throw error;if(version!==reactionReadVersion)return;applyReactionRows(data)}catch(e){console.warn('Profile comment reactions unavailable:',e.message)}};
              emojis.forEach(emoji=>{const b=document.createElement('button');b.type='button';b.textContent=emoji;b.setAttribute('aria-label','React '+emoji);b.style.cssText='display:inline-flex;align-items:center;justify-content:center;border:0;background:#f5efff;border-radius:50%;width:28px;height:28px;min-width:28px;padding:0;font-size:1rem;line-height:1;cursor:pointer;touch-action:manipulation';b.onclick=async()=>{if(pendingReactionEmojis.has(emoji))return;pendingReactionEmojis.add(emoji);const previousCount=Number(reactionCounts.get(emoji)||0);reactionCounts.set(emoji,previousCount+1);++reactionReadVersion;paintReaction(emoji);hideReactionPicker();try{const {data:authData,error:authError}=await c.auth.getUser();if(authError)throw authError;const user=authData?.user;if(!user)throw new Error('Please sign in to react.');const {error}=await c.from('joint_comment_reactions').insert({context_type:'post',context_id:String(post.id),comment_id:String(row.id),user_id:user.id,emoji});if(error&&error.code==='23505'){// The unique row already exists; retain the instant badge and reconcile shortly.
                  const version=++reactionReadVersion;let rows=null;for(let attempt=0;attempt<3;attempt++){const result=await c.from('joint_comment_reactions').select('emoji,user_id').eq('context_type','post').eq('context_id',String(post.id)).eq('comment_id',String(row.id));if(result.error)throw result.error;rows=result.data||[];if(rows.some(r=>r.emoji===emoji))break;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250))}if(version===reactionReadVersion)applyReactionRows(rows);return}if(error)throw error;// Do not refetch after a successful insert: read replicas/caches can lag the write.
                }catch(e){reactionCounts.set(emoji,previousCount);paintReaction(emoji);window.jointAlert('Could not save reaction: '+(e?.message||String(e)))}finally{pendingReactionEmojis.delete(emoji)}};picker.appendChild(b)});
              addReact.onclick=()=>{const open=picker.hidden||picker.style.display==='none';if(open)showReactionPicker();else hideReactionPicker()};addReact.style.display='none';reactionMenu.onclick=()=>{const open=picker.hidden||picker.style.display==='none';if(open)showReactionPicker();else hideReactionPicker()};
              // Reactions are opened from the visible three-dot card menu; no long-press or swipe gestures required.
              reactionWrap.append(addReact,reactionCountArea,picker);item.append(reactionWrap);void drawReactions();
              reply.style.display='inline-flex';item.append(reply);container.appendChild(item);
              if(depth>0)return;const descendants=[];const collect=parentId=>(byParent.get(parentId)||[]).forEach(child=>{descendants.push(child);collect(child.id)});collect(row.id);if(!descendants.length)return;const replyArea=document.createElement('div');replyArea.className='joint-reply-area';replyArea.style.cssText='display:flex;flex-direction:column;align-items:stretch;flex:0 0 auto;gap:0;margin:7px 0 0;padding:0;background:transparent;border:0;border-radius:0;width:100%;max-width:100%;min-width:0;box-sizing:border-box;max-height:none;height:auto;overflow:visible';const replyList=document.createElement('div');replyList.className='joint-reply-list';replyList.style.cssText='display:none;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:8px';const replyFooter=document.createElement('div');replyFooter.className='joint-reply-footer';replyFooter.style.cssText='position:relative;z-index:2;flex:0 0 auto;padding:2px 0;background:transparent;border:0;touch-action:pan-y;overscroll-behavior-y:auto;pointer-events:auto';replyArea.append(replyList,replyFooter);item.appendChild(replyArea);const threadKey='social:'+String(post.id)+':'+String(row.id);const openThreads=window.__jointOpenReplyThreads||(window.__jointOpenReplyThreads=new Set());let visibleReplyCount=0;let batchButton=null;const makeBatchButton=(label,handler)=>{const b=document.createElement('button');b.type='button';b.textContent='^';b.setAttribute('aria-label',label);b.style.cssText='display:inline-flex;align-items:center;align-self:flex-start;border:0;border-radius:999px;background:transparent;color:#5424b5;padding:0 4px;margin:2px 0;font-size:15px;font-weight:700;line-height:18px;cursor:pointer;touch-action:pan-y';b.addEventListener('click',handler);return b};const collapseReplies=()=>{replyList.replaceChildren();replyList.style.display='none';visibleReplyCount=0;batchButton=null;openThreads.delete(threadKey);};const showNext=()=>{batchButton?.remove();batchButton=null;replyList.style.display='flex';replyList.style.flexDirection='column';replyList.style.gap='3px';replyArea.style.height='auto';openThreads.add(threadKey);const next=descendants.slice(visibleReplyCount,visibleReplyCount+5);next.forEach(child=>renderRow(child,1,replyList,row.id));visibleReplyCount+=next.length;if(visibleReplyCount<descendants.length){batchButton=makeBatchButton('Show the next 5 replies',showNext);replyList.appendChild(batchButton);}else{batchButton=makeBatchButton('Close replies',collapseReplies);batchButton.textContent='⌃';replyList.appendChild(batchButton);}};const more=makeBatchButton('Show or close replies',()=>visibleReplyCount?collapseReplies():showNext());reactionWrap.appendChild(more);if(openThreads.has(threadKey))showNext();
            };
            const socialRoots=(byParent.get(null)||[]).slice();const socialIds=new Set((rows||[]).map(row=>String(row.id)));(rows||[]).forEach(row=>{if(row.parent_comment_id&&!socialIds.has(String(row.parent_comment_id))&&!socialRoots.some(root=>String(root.id)===String(row.id)))socialRoots.push(row)});socialRoots.forEach(row=>renderRow(row,0,commentList));
            if(!rows?.length){const empty=document.createElement('p');empty.textContent='No comments yet. Start the conversation.';empty.style.color='#777486';commentList.appendChild(empty);}
            if(renderOptions.focusId){const focusId=String(renderOptions.focusId);const revealPosted=()=>{const target=commentList.querySelector(`[data-joint-comment-id="${focusId.replace(/"/g,'')}"]`);if(target&&target.isConnected)target.scrollIntoView({behavior:'smooth',block:'nearest',inline:'nearest'});};requestAnimationFrame(()=>requestAnimationFrame(revealPosted));}
          } catch(err){const msg=document.createElement('p');msg.textContent='Could not load comments: '+err.message;commentList.appendChild(msg);}
        };
        // Re-fetch the comment thread after a successful insert. If the backend's
        // read view is briefly behind the insert, retry without replaying the
        // one-time highlight animation, then keep the newly posted row in view.
        const refreshPostedComment=async(commentId,insertedRow=null)=>{
          if(!commentId){await loadComments({postedRow:insertedRow});return;}
          await loadComments({focusId:commentId,animateId:commentId,postedRow:insertedRow});
          const isVisible=()=>Array.from(commentList.querySelectorAll('[data-joint-comment-id]')).some(node=>String(node.dataset.jointCommentId)===String(commentId));
          // Re-fetch the server list after the optimistic display. Keep the exact
          // inserted row merged during retries so delayed reads cannot hide it.
          for(let attempt=0;attempt<3;attempt++){
            await new Promise(resolve=>setTimeout(resolve,200*(attempt+1)));
            await loadComments({focusId:commentId,postedRow:insertedRow});
            if(isVisible())break;
          }
          const visibleRow=Array.from(commentList.querySelectorAll('[data-joint-comment-id]')).find(node=>String(node.dataset.jointCommentId)===String(commentId));
          if(visibleRow?.isConnected)visibleRow.scrollIntoView({behavior:'smooth',block:'nearest',inline:'nearest'});
        };
        commentForm.onsubmit=async ev=>{ev.preventDefault();const text=commentInput.value.trim();if(!text&&!selectedSavedStickerForComment)return;sendComment.disabled=true;try{const c=await getClient();const content=selectedSavedStickerForComment?'JOINT_GIFT_CARD::'+JSON.stringify({...selectedSavedStickerForComment,caption:text}):text;const parentId=replyTargetCommentId;const {data:postedComment,error}=await c.from('joint_comments').insert({post_id:post.id,user_id:currentUser.id,content,parent_comment_id:parentId}).select('id,user_id,content,created_at,parent_comment_id').single();if(error)throw error;if(parentId){(window.__jointOpenReplyThreads||(window.__jointOpenReplyThreads=new Set())).add('social:'+String(post.id)+':'+String(parentId));}replyTargetCommentId=null;replyMentionToken=null;commentInput.value='';commentInput.placeholder='Write a comment…';selectedSavedStickerForComment=null;commentStickerInline.replaceChildren();commentStickerInline.style.display='none';commentComposer.classList.remove('has-sticker-draft');mediaSavedUrl='';await refreshPostedComment(postedComment?.id,postedComment);}catch(err){window.jointAlert('Could not post comment: '+err.message);}finally{sendComment.disabled=false;}};
        // Load comment threads on demand; replies are stored against their parent comment.
        const originalCommentClick=actionRow.children[1].onclick;
        actionRow.children[1].onclick=async()=>{const opening=commentPanel.hidden;if(!opening){closeOwnCommentSheet();return;}commentPanel.hidden=false;commentPanel.classList.add('joint-own-comment-sheet');commentPanel.style.display='flex';document.body.classList.add('joint-comment-sheet-open');document.documentElement.classList.add('joint-comment-sheet-open');const backdrop=document.createElement('div');backdrop.className='joint-own-comment-backdrop';backdrop.dataset.postId=String(post.id);backdrop.onclick=closeOwnCommentSheet;document.body.appendChild(backdrop);commentPanel.dataset.backdrop='1';if(hasOwnMedia){mediaStage.classList.add('joint-own-comments-open');const firstMedia=mediaStage.querySelector('video,img');if(firstMedia){firstMedia.style.maxHeight='28vh';firstMedia.style.height='28vh';firstMedia.style.minHeight='0';}}await loadComments();commentInput?.focus?.();};

        const menuWrap=document.createElement('div');menuWrap.className='joint-post-menu-wrap';
        const menuButton=document.createElement('button');menuButton.type='button';menuButton.className='joint-post-menu';menuButton.textContent='⋯';menuButton.setAttribute('aria-label','Post options');menuButton.setAttribute('aria-expanded','false');
        const menuPanel=document.createElement('div');menuPanel.className='joint-post-menu-popover';menuPanel.hidden=true;
        if (isOwnPost) {
          const edit=document.createElement('button');edit.type='button';edit.dataset.edit=post.id;edit.textContent='Edit post';
          const remove=document.createElement('button');remove.type='button';remove.dataset.delete=post.id;remove.textContent='Delete post';
          menuPanel.append(edit,remove);
        } else {
          // Keep only the reason choices here. The shared home-feed menu enhancer
          // creates the single Report control and its expanding reason panel.
          const reportReasons=document.createElement('div');reportReasons.className='joint-report-reasons';
          reportReasons.hidden=true;reportReasons.style.cssText='display:none!important;grid-template-columns:minmax(0,1fr);gap:3px;padding:5px 4px 7px;margin:3px 0;border-radius:9px;background:#f7f3fc';
          ['Sexual content','Violence','Scam','Misleading'].forEach(reasonLabel=>{
            const reasonOption=document.createElement('button');reasonOption.type='button';reasonOption.textContent=reasonLabel;
            reasonOption.style.cssText='display:block;width:100%;padding:9px 10px;border:0;border-radius:7px;background:transparent;color:#241b30;text-align:left;font:600 13px system-ui,sans-serif;cursor:pointer';
            reasonOption.addEventListener('click',async()=>{
              closePostMenu();
              try{const c=await getClient();const {data,error}=await c.rpc('joint_submit_report',{p_target_type:'post',p_reason:reasonLabel.toLowerCase(),p_post_id:String(post.id),p_target_user_id:null});if(error)throw error;window.jointAlert(data?.message||'Report submitted.');}
              catch(err){window.jointAlert('Could not report post: '+(err.message||err));}
            });
            reportReasons.appendChild(reasonOption);
          });
          const download=document.createElement('button');download.type='button';download.textContent='Download';
          download.addEventListener('click',async()=>{closePostMenu();try{const media=(Array.isArray(post.media_urls)?post.media_urls:[]).find(item=>item&&(item.url||item.src||item.path));const url=media?String(media.url||media.src||media.path):'';if(!url)throw new Error('This post has no downloadable media.');const response=await fetch(url);if(!response.ok)throw new Error('Download failed.');const blob=await response.blob();const objectUrl=URL.createObjectURL(blob);const link=document.createElement('a');link.href=objectUrl;link.download='joint-post-'+String(post.id)+((blob.type&&blob.type.includes('video'))?'.mp4':'.jpg');document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),1500);}catch(err){window.jointAlert('Could not download post media: '+(err.message||err));}});
          menuPanel.append(reportReasons,download);
        }
        menuButton.addEventListener('click',()=>{const open=menuPanel.hidden;menuPanel.hidden=!open;menuButton.setAttribute('aria-expanded',String(open));});
        const closePostMenu=()=>{menuPanel.hidden=true;menuButton.setAttribute('aria-expanded','false');};
        menuButton.addEventListener('click',event=>{event.stopPropagation();});
        menuPanel.addEventListener('click',event=>event.stopPropagation());
        document.addEventListener('click',event=>{if(!menuWrap.contains(event.target))closePostMenu();});
        menuWrap.addEventListener('keydown',event=>{if(event.key==='Escape')closePostMenu();});
        menuWrap.append(menuButton,menuPanel);head.append(menuWrap);
        target.appendChild(card);
      });
      // Shared JOINT video controller handles autoplay, sound, and tap-to-show controls.
      target.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', async () => {
        if (!(await window.jointConfirm('Delete this post from JOINT for everyone?'))) return;
        button.disabled = true;
        try {
          const client = await getClient();
          const { error } = await client.from('joint_posts').delete()
            .eq('id', button.dataset.delete).eq('author_id', currentUser.id);
          if (error) throw error;
          await renderOwnPosts(target, profile);
          document.dispatchEvent(new Event('joint-posts-updated'));
        } catch (error) {
          window.jointAlert('Could not delete post: ' + error.message);
          button.disabled = false;
        }
      }));

  // JOINT compact post editor (replaces the browser-native prompt dialog).
  // Returns edited text, or null when cancelled/closed.
  function showJointPostEditDialog(initialText) {
    return new Promise(resolve => {
      document.querySelector('.joint-post-edit-overlay')?.remove();
      const overlay = document.createElement('div');
      overlay.className = 'joint-post-edit-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;background:rgba(20,14,31,.58);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);';
      const dialog = document.createElement('section');
      dialog.setAttribute('role','dialog'); dialog.setAttribute('aria-modal','true'); dialog.setAttribute('aria-labelledby','joint-post-edit-title');
      dialog.style.cssText = 'width:min(100%,440px);max-height:calc(100dvh - 36px);overflow:auto;box-sizing:border-box;padding:20px;border:1px solid #e6dcf4;border-radius:20px;background:linear-gradient(145deg,#fff 0%,#fcfaff 100%);color:#241b30;box-shadow:0 22px 70px rgba(12,5,25,.32);font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;';
      const headingRow=document.createElement('div'); headingRow.style.cssText='display:flex;align-items:center;gap:12px;margin:0 0 7px;';
      const mark=document.createElement('span'); mark.textContent='J'; mark.style.cssText='display:grid;place-items:center;flex:0 0 34px;width:34px;height:34px;border-radius:11px;background:linear-gradient(135deg,#5422b8,#8b5be5);color:#fff;font-weight:850;font-size:18px;';
      const heading=document.createElement('h2'); heading.id='joint-post-edit-title'; heading.textContent='Edit post'; heading.style.cssText='margin:0;font-size:19px;line-height:1.25;font-weight:850;color:#241b30;';
      headingRow.append(mark,heading);
      const subtitle=document.createElement('p'); subtitle.textContent='Update the text shared with your community.'; subtitle.style.cssText='margin:0 0 14px;color:#777184;font-size:13px;line-height:1.45;';
      const label=document.createElement('label'); label.textContent='Post text'; label.style.cssText='display:block;margin:0 0 7px;font-size:13px;font-weight:750;color:#443653;';
      const textarea=document.createElement('textarea'); textarea.value=String(initialText||''); textarea.maxLength=3000; textarea.rows=5; textarea.setAttribute('aria-label','Post text');
      textarea.style.cssText='display:block;width:100%;min-height:120px;max-height:42vh;resize:vertical;box-sizing:border-box;padding:12px 13px;border:1px solid #dcd1eb;border-radius:13px;background:#fff;color:#241b30;font:15px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;outline:none;';
      textarea.addEventListener('focus',()=>{textarea.style.borderColor='#8b5be5';textarea.style.boxShadow='0 0 0 3px rgba(113,56,211,.13)';});
      textarea.addEventListener('blur',()=>{textarea.style.borderColor='#dcd1eb';textarea.style.boxShadow='none';});
      const count=document.createElement('div'); count.style.cssText='margin:6px 2px 0;text-align:right;color:#8a8295;font-size:11px;';
      const updateCount=()=>{count.textContent=`${textarea.value.length}/3000`;}; textarea.addEventListener('input',updateCount); updateCount();
      const actions=document.createElement('div'); actions.style.cssText='display:flex;justify-content:flex-end;gap:9px;margin-top:17px;';
      const makeButton=(text,primary)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.style.cssText=`min-width:88px;padding:10px 16px;border:1px solid ${primary?'#7138d3':'#e2d9ed'};border-radius:12px;background:${primary?'linear-gradient(135deg,#7138d3,#5422b8)':'#fff'};color:${primary?'#fff':'#5f536d'};font:750 14px system-ui,sans-serif;cursor:pointer;touch-action:manipulation;`;return b;};
      const cancel=makeButton('Cancel',false), save=makeButton('Save changes',true); save.style.minWidth='112px'; actions.append(cancel,save);
      label.appendChild(textarea); dialog.append(headingRow,subtitle,label,count,actions); overlay.appendChild(dialog); document.body.appendChild(overlay);
      const previousOverflow=document.body.style.overflow; document.body.style.overflow='hidden'; let finished=false;
      const finish=value=>{if(finished)return;finished=true;document.removeEventListener('keydown',onKeydown);overlay.remove();document.body.style.overflow=previousOverflow;resolve(value);};
      const onKeydown=event=>{if(event.key==='Escape'){event.preventDefault();finish(null);}if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();finish(textarea.value);}};
      cancel.addEventListener('click',()=>finish(null)); save.addEventListener('click',()=>finish(textarea.value));
      overlay.addEventListener('click',event=>{if(event.target===overlay)finish(null);}); document.addEventListener('keydown',onKeydown);
      requestAnimationFrame(()=>{textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);});
    });
  }

      target.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', async () => {
        const selectedPost = (items || []).find(item => String(item.id) === String(button.dataset.edit));
        if (!selectedPost) { window.jointAlert('Could not find this post. Refresh and try again.'); return; }
        const text = await showJointPostEditDialog(selectedPost.content || '');
        if (text === null) return;
        if (!text.trim()) { window.jointAlert('Post text cannot be empty.'); return; }
        button.disabled = true;
        try {
          const client = await getClient();
          const { error } = await client.from('joint_posts').update({
            content: text.trim(), updated_at: new Date().toISOString()
          }).eq('id', button.dataset.edit).eq('author_id', currentUser.id);
          if (error) throw error;
          await renderOwnPosts(target, profile);
          document.dispatchEvent(new Event('joint-posts-updated'));
        } catch (error) {
          window.jointAlert('Could not update post: ' + error.message);
          button.disabled = false;
        }
      }));
      requestAnimationFrame(() => window.scrollTo({ top: previousY, behavior: 'instant' }));
    } catch (error) {
      console.error('JOINT shared posts load failed:', error);
      target.innerHTML = '<div class="card muted">Could not load your posts: ' + safe(error.message) + '</div>';
    }
  }

  async function uploadAvatar(client, file) {
    if (!file) return remoteProfile?.avatar_url || null;
    if (!/^image\//.test(file.type) || file.size > 3 * 1024 * 1024) {
      throw new Error('Choose an image smaller than 3 MB.');
    }
    const extension = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${currentUser.id}/${Date.now()}.${extension}`;
    const { error } = await client.storage.from('joint-avatars').upload(path, file, {
      upsert: true, contentType: file.type, cacheControl: '3600'
    });
    if (error) throw error;
    const { data } = client.storage.from('joint-avatars').getPublicUrl(path);
    return data.publicUrl;
  }

  async function uploadProfileBanner(client, file) {
    if (!file) return remoteProfile?.banner_url || null;
    const isImage=/^image\//i.test(file.type);
    const isVideo=/^video\/(mp4|webm|quicktime|x-m4v)$/i.test(file.type) || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    if ((!isImage && !isVideo) || file.size > (isVideo ? 20 : 5) * 1024 * 1024) throw new Error('Choose a horizontal image under 5 MB, or a short MP4/WebM/MOV video under 20 MB.');
    if (isVideo) {
      const objectUrl=URL.createObjectURL(file);
      try {
        const duration=await new Promise((resolve,reject)=>{const probe=document.createElement('video');probe.preload='metadata';probe.onloadedmetadata=()=>resolve(probe.duration);probe.onerror=()=>reject(new Error('This banner video could not be read.'));probe.src=objectUrl;});
        if (!Number.isFinite(duration) || duration<=0 || duration>15) throw new Error('Banner videos must be 15 seconds or shorter.');
      } finally { URL.revokeObjectURL(objectUrl); }
    }
    const extension=(file.name.split('.').pop()|| (isVideo?'mp4':'jpg')).toLowerCase().replace(/[^a-z0-9]/g,'')||(isVideo?'mp4':'jpg');
    const path=`${currentUser.id}/${Date.now()}.${extension}`;
    const {error}=await client.storage.from('joint-avatars').upload(path,file,{upsert:true,contentType:file.type,cacheControl:'3600'});
    if(error)throw error;
    return client.storage.from('joint-avatars').getPublicUrl(path).data.publicUrl;
  }

  async function validateJointProfileVideo(file) {
    if (!file || !/^video\//i.test(file.type)) {
      throw new Error('Only video files are accepted for profile posts.');
    }
    if (file.size > 50 * 1024 * 1024) {
      throw new Error('Choose a video smaller than 50 MB.');
    }
    const objectUrl = URL.createObjectURL(file);
    try {
      const dimensions = await new Promise((resolve, reject) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.onloadedmetadata = () => resolve({ width: video.videoWidth, height: video.videoHeight });
        video.onerror = () => reject(new Error('This video could not be read. Please choose a valid video file.'));
        video.src = objectUrl;
      });
      if (!dimensions.width || !dimensions.height) {
        throw new Error('The video dimensions could not be detected.');
      }
      // JOINT profile uploads use a full-screen vertical 9:16 frame.
      // A small tolerance accommodates harmless encoder rounding.
      const actualRatio = dimensions.width / dimensions.height;
      const expectedRatio = 9 / 16;
      if (Math.abs(actualRatio - expectedRatio) > 0.01) {
        throw new Error('This video does not match JOINT full-screen size. Upload a vertical 9:16 video (for example, 576 × 1024).');
      }
      return dimensions;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function createJointVideoPoster(file) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.muted = true; video.playsInline = true; video.preload = 'metadata'; video.src = objectUrl;
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = () => reject(new Error('Could not read video metadata for its thumbnail.'));
      });
      const seekTo = Math.min(0.75, Math.max(0, (Number(video.duration) || 0) * 0.08));
      if (seekTo > 0) await new Promise(resolve => { video.onseeked = resolve; video.currentTime = seekTo; });
      const width = Number(video.videoWidth) || 640, height = Number(video.videoHeight) || 360;
      const scale = Math.min(1, 1280 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    } catch (error) {
      console.warn('JOINT could not generate a video notification thumbnail:', error);
      return null;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function uploadPostMedia(client, file) {
    if (!file) throw new Error('A video is required.');
    await validateJointProfileVideo(file);
    const stamp = Date.now();
    const extension = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
    const path = `${currentUser.id}/${stamp}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
    const { error } = await client.storage.from('joint-post-media').upload(path, file, {
      upsert: false, contentType: file.type, cacheControl: '3600'
    });
    if (error) throw error;
    const { data } = client.storage.from('joint-post-media').getPublicUrl(path);
    const mediaItem = { url: data.publicUrl, type: 'video', name: file.name };
    // Save a real frame from the uploaded video so push notifications can show
    // the video's own poster instead of the sender avatar or a blank preview.
    const poster = await createJointVideoPoster(file);
    if (poster) {
      const posterPath = `${currentUser.id}/${stamp}-${Math.random().toString(36).slice(2, 8)}-poster.jpg`;
      const posterUpload = await client.storage.from('joint-post-media').upload(posterPath, poster, {
        upsert: false, contentType: 'image/jpeg', cacheControl: '3600'
      });
      if (!posterUpload.error) {
        mediaItem.thumbnail_path = posterUpload.data.path;
        mediaItem.thumbnail_url = client.storage.from('joint-post-media').getPublicUrl(posterUpload.data.path).data.publicUrl;
      } else {
        console.warn('JOINT video uploaded, but its notification thumbnail could not be saved:', posterUpload.error.message);
      }
    }
    return [mediaItem];
  }


  // Profile-page-only caption @mention autocomplete and tag persistence.
  function setupProfilePostMentions(textInput, postForm) {
    if (!textInput || !postForm || textInput.dataset.jointMentionsReady === '1') return;
    textInput.dataset.jointMentionsReady = '1';
    const wrap = document.createElement('div');
    wrap.className = 'joint-profile-mention-wrap';
    wrap.style.cssText = 'position:relative;width:100%;';
    textInput.parentNode.insertBefore(wrap, textInput);
    wrap.appendChild(textInput);
    const suggestionBox = document.createElement('div');
    suggestionBox.className = 'joint-profile-mention-suggestions';
    suggestionBox.hidden = true;
    suggestionBox.style.cssText = 'position:absolute;left:0;right:0;bottom:calc(100% + 7px);z-index:1000;max-height:220px;overflow:auto;background:#fff;border:1px solid #ded2f1;border-radius:14px;box-shadow:0 8px 24px #2d17451f;padding:6px;';
    wrap.appendChild(suggestionBox);
    // A transparent textarea remains the real keyboard/editing control while a
    // synchronized visual layer colors selected @mentions inline, like links/hashtags.
    const mentionLayer = document.createElement('div');
    mentionLayer.className = 'joint-profile-mention-text-layer';
    mentionLayer.setAttribute('aria-hidden','true');
    mentionLayer.style.cssText = 'position:absolute;inset:0;box-sizing:border-box;padding:12px 13px;min-height:120px;max-height:42vh;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;border:1px solid transparent;border-radius:13px;background:transparent;color:#241b30;font:15px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;pointer-events:none;z-index:1;';
    textInput.style.position='relative'; textInput.style.zIndex='2';
    textInput.style.background='transparent'; textInput.style.color='transparent';
    textInput.style.caretColor='#241b30'; textInput.style.textShadow='none';
    textInput.style.borderColor='transparent'; textInput.style.boxShadow='none';
    wrap.insertBefore(mentionLayer,textInput);
    const selected = new Map();
    let activeQuery = null, requestToken = 0;
    const escapeHtml = value => String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    const renderSelected = () => {
      const people=[...selected.values()];
      let rendered=escapeHtml(textInput.value);
      people.forEach(person=>{
        const handle='@'+(person.username||person.display_name||'member');
        const safe=handle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        rendered=rendered.replace(new RegExp(safe,'g'),match=>'<span style="color:#7138d3;font-weight:750;">'+match+'</span>');
      });
      mentionLayer.innerHTML=rendered+'<span style="opacity:0">\u200b</span>';
      mentionLayer.scrollTop=textInput.scrollTop;
    };
    textInput.addEventListener('scroll',()=>{mentionLayer.scrollTop=textInput.scrollTop;mentionLayer.scrollLeft=textInput.scrollLeft;});
    const findMention = () => {
      const caret = textInput.selectionStart || 0;
      const before = textInput.value.slice(0, caret);
      const match = before.match(/(?:^|[\s([{])@([a-zA-Z0-9_.-]{0,40})$/);
      if (!match) return null;
      return { query: match[1], start: caret-match[1].length-1, end: caret };
    };
    const closeSuggestions = () => {suggestionBox.hidden=true;suggestionBox.replaceChildren();activeQuery=null;};
    const showSuggestions = async () => {
      const found = findMention();
      if (!found) {closeSuggestions();return;}
      activeQuery=found; const token=++requestToken;
      suggestionBox.hidden=false;
      suggestionBox.innerHTML='<div style="padding:10px;color:#766b87;font-size:.9rem">Searching members…</div>';
      try {
        const client=await getClient();
        let query=client.from('joint_profiles').select('id,username,display_name,avatar_url').neq('id',currentUser.id).limit(12);
        if (found.query) query=query.or(`username.ilike.%${found.query.replace(/[,()]/g,'')}%,display_name.ilike.%${found.query.replace(/[,()]/g,'')}%`);
        const {data,error}=await query;
        if(error) throw error;
        if(token!==requestToken || !activeQuery) return;
        const people=(data||[]).filter(p=>p.id && (p.username||p.display_name));
        suggestionBox.replaceChildren();
        if(!people.length){suggestionBox.innerHTML='<div style="padding:10px;color:#766b87">No matching members</div>';return;}
        people.forEach(person=>{
          const button=document.createElement('button');button.type='button';
          button.style.cssText='display:flex;align-items:center;gap:10px;width:100%;padding:8px;border:0;background:#fff;text-align:left;border-radius:10px;cursor:pointer;color:#282334;';
          const avatar=document.createElement('span');avatar.style.cssText='width:36px;height:36px;flex:0 0 36px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:linear-gradient(135deg,#7138d3,#a77be8);color:#fff;font-size:15px;font-weight:800;';avatar.textContent=String(person.username||person.display_name||'J').trim().charAt(0).toUpperCase()||'J';if(person.avatar_url){const avatarImg=document.createElement('img');avatarImg.src=person.avatar_url;avatarImg.alt='';avatarImg.style.cssText='width:100%;height:100%;object-fit:cover;border-radius:50%;';avatarImg.onerror=()=>avatarImg.remove();avatar.replaceChildren(avatarImg);}
          const details=document.createElement('span');details.style.cssText='display:flex;flex-direction:column;min-width:0;';
          const name=document.createElement('strong');name.textContent=person.display_name||person.username;name.style.cssText='overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
          const handle=document.createElement('small');handle.textContent='@'+(person.username||person.display_name||'');handle.style.cssText='color:#6d568d;';
          details.append(name,handle);button.append(avatar,details);
          button.addEventListener('click',()=>{
            const latest=activeQuery||found;const handleText='@'+(person.username||person.display_name||'');
            textInput.setRangeText(handleText+' ',latest.start,latest.end,'end');
            selected.set(person.id,person);renderSelected();closeSuggestions();textInput.focus();
          });
          suggestionBox.append(button);
        });
      } catch(error) {
        if(token===requestToken){suggestionBox.innerHTML='<div style="padding:10px;color:#a22">Member suggestions unavailable.</div>';console.warn('Profile mention search failed:',error);}
      }
    };
    textInput.addEventListener('input',()=>{renderSelected();showSuggestions();});
    textInput.addEventListener('click',showSuggestions);
    textInput.addEventListener('keyup',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key))showSuggestions();});
    textInput.addEventListener('keydown',event=>{if(event.key==='Escape')closeSuggestions();});
    document.addEventListener('click',event=>{if(!wrap.contains(event.target))closeSuggestions();});
    postForm.addEventListener('joint-profile-mentions-reset',()=>{selected.clear();renderSelected();closeSuggestions();});
    postForm.dataset.jointMentionIds = '';
    postForm.addEventListener('submit',()=>{postForm.dataset.jointMentionIds=JSON.stringify([...selected.keys()]);});
    renderSelected();
  }

  async function initProfilePage() {
    const form = document.getElementById('profile-form');
    const postForm = document.getElementById('joint-post-form');
    const postsTarget = document.getElementById('joint-own-posts');
    setupProfilePostMentions(document.getElementById('joint-post-text'), postForm);
    let profile;
    try {
      const client = await getClient();
      profile = await loadProfile();
      profileCard(profile);
      renderOwnPosts(postsTarget, profile);
    } catch (error) {
      console.error('JOINT profile load failed:', error);
      const status = document.getElementById('profile-success');
      if (status) {
        status.className = 'settings-status error';
        status.textContent = `Could not load your profile from Supabase: ${error.message}. Check the joint_profiles table columns and RLS policies.`;
        status.style.display = 'block';
      }
      return;
    }

    const editPanel = document.getElementById('profile-edit-panel');
    const createPanel = document.getElementById('create-post-panel');
    const editToggle = document.getElementById('toggle-profile-edit');
    const createToggle = document.getElementById('toggle-create-post');

    // Remove the previous large action buttons; compact profile controls replace them.
    editToggle?.remove();
    createToggle?.remove();

    const setPanelState = (panel, open) => {
      if (!panel) return;
      panel.hidden = !open;
      panel.setAttribute('aria-hidden', String(!open));
    };
    const openProfileEditor = () => {
      if (!editPanel) return;
      const opening = editPanel.hidden;
      setPanelState(editPanel, opening);
      if (opening) setPanelState(createPanel, false);
      document.querySelector('#joint-profile-summary .joint-profile-photo')?.setAttribute('aria-expanded', String(opening));
      if (opening) editPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const openCreatePost = () => {
      if (!createPanel) return;
      const opening = createPanel.hidden;
      setPanelState(createPanel, opening);
      document.querySelector('#joint-profile-summary [data-open-create-post]')?.setAttribute('aria-expanded', String(opening));
      if (opening) setPanelState(editPanel, false);
      document.querySelector('#joint-profile-summary .joint-profile-photo')?.setAttribute('aria-expanded', 'false');
      if (opening) createPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    if (editPanel) setPanelState(editPanel, false);
    if (createPanel) setPanelState(createPanel, false);
    const summaryRoot = document.getElementById('joint-profile-summary');
    summaryRoot?.addEventListener('click', event => {
      if (event.target.closest('.joint-profile-photo')) openProfileEditor();
      else if (event.target.closest('[data-open-create-post]')) openCreatePost();
    });

    // Remove only the visible + Add file control in the profile-picture area.
    // Preserve the file input and existing avatar upload/save behavior.
    const pictureInput = document.getElementById('profile-picture');
    if (form) {
      form.querySelectorAll('label,button').forEach(control => {
        const label = (control.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^[+＋]?\s*add\s*file$/i.test(label)) {
          if (pictureInput && control.contains(pictureInput)) {
            form.appendChild(pictureInput);
            pictureInput.style.display = 'none';
          }
          control.remove();
        }
      });
    }
    if (form) {
      ['profile-name', 'profile-bio'].forEach((id, index) => {
        const input = document.getElementById(id);
        if (input) input.value = [profile.display_name, profile.bio][index] || '';
      });
      const dobInput = document.getElementById('profile-dob');
      if (dobInput) dobInput.value = profile.date_of_birth || '';
      const countryInput = document.getElementById('profile-country');
      const regionInput = document.getElementById('profile-region');
      const genderInput = document.getElementById('profile-gender');
      const interestInput = document.getElementById('profile-interests');
      const interestChips = document.getElementById('profile-interest-chips');
      const interestPicker = document.getElementById('profile-interest-picker');
      const interestAdd = document.getElementById('profile-interest-add');
      const geo = window.JOINT_GEO_DATA || {countries:[],states:{},interests:[]};
      const interestOptions = geo.interests || [];
      const interestLabel = value => {
        const found = interestOptions.find(x => x.value === String(value).toLowerCase() || x.label.toLowerCase() === String(value).toLowerCase());
        return found ? found.value : String(value).toLowerCase();
      };
      const parseInterests = value => {
        if (Array.isArray(value)) return value.map(interestLabel).filter(Boolean);
        let text = String(value || '').trim();
        try { const parsed = JSON.parse(text); if (Array.isArray(parsed)) return parsed.map(interestLabel).filter(Boolean); } catch (_) {}
        return text.split(/[,;|]/).map(v => interestLabel(v.trim())).filter(Boolean);
      };
      let chosenInterests = [...new Set(parseInterests(profile.interests))];
      const prefKeys = ['joint_user_preferences_v2'];
      let settings = {};
      try { settings = JSON.parse(localStorage.getItem(prefKeys[0]) || '{}') || {}; } catch (_) {}
      const savedCountry = settings.country || settings.selectedCountry || settings.country_name || '';
      const profileCountry = profile.country || '';
      const countryCode = geo.countries.find(row => row[0] === savedCountry || row[1].toLowerCase() === String(savedCountry).toLowerCase() || row[1].toLowerCase() === String(profileCountry).toLowerCase())?.[0] || '';
      const settingsRegion = settings.state_region || settings.state || settings.region || settings.selectedState || profile.state_region || '';
      const fillProfileCountries = selected => {
        if (!countryInput) return;
        countryInput.replaceChildren(new Option('Select country',''));
        geo.countries.forEach(row => countryInput.add(new Option(row[1],row[0])));
        countryInput.value = selected || '';
      };
      const fillProfileStates = (code, selected) => {
        if (!regionInput) return;
        const rows = geo.states[code] || [];
        regionInput.replaceChildren(new Option(rows.length ? 'Select state / region' : 'State list unavailable for this country',''));
        rows.forEach(name => regionInput.add(new Option(name,name)));
        if (selected && !rows.includes(selected)) regionInput.add(new Option(selected + ' (saved)',selected));
        regionInput.value = selected || '';
      };
      fillProfileCountries(countryCode);
      fillProfileStates(countryCode, settingsRegion);
      const syncLocationToLocal = () => {
        const current = (() => { try { return JSON.parse(localStorage.getItem(prefKeys[0]) || '{}'); } catch (_) { return {}; } })();
        current.country = countryInput.value;
        current.state_region = regionInput.value;
        current.updatedAt = new Date().toISOString();
        try { localStorage.setItem(prefKeys[0], JSON.stringify(current)); } catch (_) {}
      };
      if (countryInput) countryInput.addEventListener('change', () => { fillProfileStates(countryInput.value, ''); syncLocationToLocal(); });
      if (regionInput) regionInput.addEventListener('change', syncLocationToLocal);
      if (genderInput) genderInput.value = profile.gender || '';
      const renderInterests = () => {
        if (interestInput) interestInput.value = JSON.stringify(chosenInterests);
        if (interestChips) interestChips.innerHTML = chosenInterests.map(v => { const item = interestOptions.find(x => x.value === v); return '<span class="choice">' + safe(item ? item.label : v) + '</span>'; }).join('') || '<span class="muted">No interests selected</span>';
        if (interestPicker) interestPicker.innerHTML = interestOptions.map(item => '<label class="choice"><input type="checkbox" value="' + safe(item.value) + '" ' + (chosenInterests.includes(item.value) ? 'checked' : '') + '> ' + safe(item.label) + '</label>').join('');
      };
      renderInterests();
      if (interestAdd && interestPicker) interestAdd.addEventListener('click', () => { interestPicker.hidden = !interestPicker.hidden; });
      if (interestPicker) interestPicker.addEventListener('change', event => {
        if (!event.target.matches('input[type="checkbox"]')) return;
        chosenInterests = Array.from(interestPicker.querySelectorAll('input:checked')).map(input => input.value);
        renderInterests();
      });
      const preview = document.getElementById('profile-picture-preview');
      if (preview && profile.avatar_url) {
        preview.src = profile.avatar_url;
        preview.style.display = 'block';
        const placeholder = document.getElementById('profile-avatar-placeholder');
        if (placeholder) placeholder.style.display = 'none';
      }
      const bannerInput=document.getElementById('profile-banner');
      const bannerPreview=document.getElementById('profile-banner-preview');
      if(bannerInput)bannerInput.accept='image/*,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v';
      if(bannerPreview&&profile.banner_url)jointSetBannerPreview(profile.banner_url);
      let selectedBannerFile=null;
      if(bannerInput)bannerInput.addEventListener('change',async()=>{selectedBannerFile=bannerInput.files?.[0]||null;if(!selectedBannerFile)return;const isImage=/^image\//i.test(selectedBannerFile.type);const isVideo=/^video\/(mp4|webm|quicktime|x-m4v)$/i.test(selectedBannerFile.type)||/\.(mp4|webm|mov|m4v)$/i.test(selectedBannerFile.name);if((!isImage&&!isVideo)||selectedBannerFile.size>(isVideo?20:5)*1024*1024){window.jointAlert('Choose a horizontal image under 5 MB, or a short MP4/WebM/MOV video under 20 MB.');bannerInput.value='';selectedBannerFile=null;return;}if(isVideo){const url=URL.createObjectURL(selectedBannerFile);try{const duration=await new Promise((resolve,reject)=>{const probe=document.createElement('video');probe.preload='metadata';probe.onloadedmetadata=()=>resolve(probe.duration);probe.onerror=()=>reject(new Error('Video could not be read'));probe.src=url;});if(!Number.isFinite(duration)||duration<=0||duration>15)throw new Error('Banner videos must be 15 seconds or shorter.');jointSetBannerPreview(url,url);}catch(error){window.jointAlert(error.message);bannerInput.value='';selectedBannerFile=null;}}else if(bannerPreview){jointSetBannerPreview(URL.createObjectURL(selectedBannerFile));}});
      const picture = document.getElementById('profile-picture');
      if (picture) picture.addEventListener('change', () => {
        selectedAvatarFile = picture.files?.[0] || null;
        if (!selectedAvatarFile) return;
        if (!/^image\//.test(selectedAvatarFile.type) || selectedAvatarFile.size > 3 * 1024 * 1024) {
          window.jointAlert('Choose an image smaller than 3 MB.');
          picture.value = '';
          selectedAvatarFile = null;
          return;
        }
        if (preview) {
          if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
          preview.dataset.objectUrl = URL.createObjectURL(selectedAvatarFile);
          preview.src = preview.dataset.objectUrl;
          preview.style.display = 'block';
          const placeholder = document.getElementById('profile-avatar-placeholder');
          if (placeholder) placeholder.style.display = 'none';
        }
      });

      form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        const status = document.getElementById('profile-success');
        if (button) { button.disabled = true; button.textContent = 'Saving…'; }
        const showSaveStage = message => {
          if (status) {
            status.className = 'settings-status';
            status.textContent = message;
            status.style.display = 'block';
          }
        };
        if (status) { status.className = 'success'; status.textContent = ''; status.style.display = ''; }
        try {
          // Validate the form before starting any file uploads. This avoids uploading
          // a banner/avatar and then failing on a profile-field validation error.
          const displayName = document.getElementById('profile-name').value.trim();
          const dob = document.getElementById('profile-dob')?.value || null;
          const gender = document.getElementById('profile-gender')?.value || null;
          const age = dob ? Math.floor((Date.now() - new Date(dob + 'T00:00:00').getTime()) / 31557600000) : null;
          if (!displayName) throw new Error('Please enter a display name.');
          if (!dob) throw new Error('Please select your date of birth.');
          if (Number.isNaN(new Date(dob).getTime()) || new Date(dob) >= new Date()) throw new Error('Please select a valid date of birth.');
          if (!age || age < 13 || age > 120) throw new Error('You must be between 13 and 120 years old.');
          if (!['male','female'].includes(gender)) throw new Error('Please select Male or Female.');
          if (!Array.isArray(chosenInterests) || chosenInterests.length < 1) throw new Error('Please select at least one interest.');

          showSaveStage('Connecting to JOINT…');
          const client = await getClient();
          showSaveStage(selectedAvatarFile ? 'Uploading profile photo…' : 'Preparing profile photo…');
          const avatarUrl = await uploadAvatar(client, selectedAvatarFile);
          showSaveStage(selectedBannerFile ? 'Uploading cover photo…' : 'Preparing cover photo…');
          const bannerUrl = await uploadProfileBanner(client, selectedBannerFile);
          showSaveStage('Saving profile details and cover photo…');
          const updates = {
            display_name: document.getElementById('profile-name').value.trim(),
            bio: document.getElementById('profile-bio').value.trim(),
            interests: chosenInterests,
            date_of_birth: document.getElementById('profile-dob')?.value || null,
            age: document.getElementById('profile-dob')?.value ? Math.floor((Date.now() - new Date(document.getElementById('profile-dob').value + 'T00:00:00').getTime()) / 31557600000) : null,
            country: geo.countries.find(row => row[0] === countryInput?.value)?.[1] || null,
            state_region: regionInput?.value.trim() || null,
            gender: document.getElementById('profile-gender')?.value || null,
            avatar_url: avatarUrl,
            banner_url: bannerUrl,
            updated_at: new Date().toISOString()
          };
          const { data, error } = await client.from('joint_profiles')
            .update(updates).eq('id', currentUser.id).select('*').single();
          if (error) throw error;
          if (!data?.banner_url && bannerUrl) {
            throw new Error('Profile update completed, but Supabase did not return the saved banner_url. Check that joint_profiles has a banner_url column and that the update is allowed by RLS.');
          }
          remoteProfile = data;
          syncLocationToLocal();
          profile = fallbackProfile();
          writeLocal(STORAGE.profile, {
            name: profile.display_name, bio: profile.bio,
            interests: profile.interests, age: profile.age, date_of_birth: profile.date_of_birth, avatar: profile.avatar_url
          });
          selectedAvatarFile = null;
          selectedBannerFile = null;
          if (picture) picture.value = '';
          if (bannerInput) bannerInput.value = '';
          profileCard(profile);
          if (preview) {
            if (profile.avatar_url) { preview.src = profile.avatar_url; preview.style.display = 'block'; }
            else { preview.removeAttribute('src'); preview.style.display = 'none'; }
          }
          if (status) {
            status.className = 'success';
            status.textContent = 'Profile saved successfully to your JOINT account, including your cover photo.';
            status.style.display = 'block';
          }
          document.dispatchEvent(new CustomEvent('joint-profile-updated', { detail: profile }));
          if (editPanel) setPanelState(editPanel, false);
          document.querySelector('#joint-profile-summary .joint-profile-photo')?.setAttribute('aria-expanded', 'false');
        } catch (error) {
          console.error('JOINT profile save failed:', error);
          if (status) {
            status.className = 'settings-status error';
            status.textContent = `Save failed: ${error?.message || error?.details || error?.hint || JSON.stringify(error) || 'Unknown error. Please try again.'}`;
            status.style.display = 'block';
          } else window.jointAlert(`Could not save your profile: ${error.message}`);
        } finally {
          if (button) { button.disabled = false; button.textContent = 'Save profile'; }
        }
      });
    }

    if (postForm) {
      const postFileInput = document.getElementById('joint-post-file');
      const previewPanel = document.getElementById('joint-post-preview');
      const previewContent = document.getElementById('joint-post-preview-content');
      const previewMeta = document.getElementById('joint-post-preview-meta');
      const removePreviewButton = document.getElementById('joint-post-preview-remove');
      let postPreviewObjectUrl = '';
      const clearPostPreview = (clearInput = false) => {
        if (postPreviewObjectUrl) { URL.revokeObjectURL(postPreviewObjectUrl); postPreviewObjectUrl = ''; }
        if (previewContent) previewContent.replaceChildren();
        if (previewMeta) previewMeta.textContent = '';
        if (previewPanel) previewPanel.hidden = true;
        if (clearInput && postFileInput) postFileInput.value = '';
      };
      if(postFileInput){postFileInput.required=true;postFileInput.setAttribute('aria-required','true');}
      if (postFileInput) postFileInput.addEventListener('change', async () => {
        clearPostPreview(false);
        const file = postFileInput.files && postFileInput.files[0];
        const message = document.getElementById('joint-post-message');
        if (!file) return;
        try {
          await validateJointProfileVideo(file);
          postPreviewObjectUrl = URL.createObjectURL(file);
          if (previewPanel) previewPanel.hidden = false;
          if (previewMeta) previewMeta.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(2)} MB · 9:16`;
          if (previewContent) {
            const video = document.createElement('video');
            video.className = 'joint-autoplay-video';
            video.src = postPreviewObjectUrl;
            video.preload = 'metadata';
            video.controls = true;
            video.muted = false;
            video.loop = false;
            video.playsInline = true;
            video.setAttribute('playsinline', '');
            video.setAttribute('webkit-playsinline', 'true');
            video.setAttribute('aria-label', 'Full-screen 9:16 video preview');
            previewContent.appendChild(video);
          }
          if (message) {
            message.className = 'muted';
            message.textContent = 'Your video matches JOINT full-screen format and is ready to publish.';
          }
        } catch (error) {
          if (message) {
            message.className = 'settings-status error';
            message.textContent = error.message;
          }
          clearPostPreview(true);
        }
      });
      if (removePreviewButton) removePreviewButton.addEventListener('click', () => clearPostPreview(true));
      postForm.addEventListener('submit', async event => {
        event.preventDefault();
        const textInput = document.getElementById('joint-post-text');
        const text = textInput?.value.trim() || '';
        const file = document.getElementById('joint-post-file')?.files?.[0];
        const message = document.getElementById('joint-post-message');
        const button = postForm.querySelector('button[type="submit"]');
        if (!file) {
          if (message) {message.className='settings-status error';message.textContent='Add a full-screen 9:16 video before publishing. Text-only and non-video posts are not allowed.';}
          postFileInput?.focus();return;
        }
        if(!/^video\//i.test(file.type)){if(message){message.className='settings-status error';message.textContent='Only video files are accepted for profile posts.';}return;}
        try { await validateJointProfileVideo(file); } catch (validationError) { if(message){message.className='settings-status error';message.textContent=validationError.message;} clearPostPreview(true); return; }
        if (button) { button.disabled = true; button.textContent = 'Publishing…'; }
        if (message) { message.textContent = ''; message.className = 'muted'; }
        try {
          const client = await getClient();
          if (message) message.textContent = file ? 'Uploading your media…' : 'Publishing your post…';
          const mediaUrls = await uploadPostMedia(client, file);
          const { data: createdPost, error } = await client.from('joint_posts').insert({
            author_id: currentUser.id,
            content: text,
            media_urls: mediaUrls,
            visibility: 'public'
          }).select('id').single();
          if (error) throw error;
          const mentionIds = [...new Set(JSON.parse(postForm.dataset.jointMentionIds || '[]').filter(id => id && id !== currentUser.id))];
          if (mentionIds.length && createdPost?.id) {
            const tagRows = mentionIds.map(user_id => ({ post_id: createdPost.id, user_id }));
            const tagResult = await client.from('joint_post_tags').insert(tagRows);
            if (tagResult.error) {
              console.warn('Post published but mention tags could not be saved:', tagResult.error.message);
              if (message) message.textContent = 'Post published, but tagged-member feed entries could not be saved. Check joint_post_tags permissions.';
            }
          }
          postForm.reset();
          postForm.dispatchEvent(new Event('joint-profile-mentions-reset'));
          clearPostPreview(false);
          await renderOwnPosts(postsTarget, profile);
          if (createPanel) setPanelState(createPanel, false);
          if (message) {
            message.className = 'success';
            message.textContent = 'Your post was published to JOINT and can be seen by other users allowed by the feed policies.';
          }
          document.dispatchEvent(new Event('joint-posts-updated'));
        } catch (error) {
          console.error('JOINT post publish failed:', error);
          if (message) {
            message.className = 'settings-status error';
            message.textContent = 'Could not publish your post: ' + error.message + '. Check the joint_posts columns and INSERT policy.';
          }
        } finally {
          if (button) { button.disabled = false; button.textContent = 'Publish post'; }
        }
      });
    }
  }

  function initOtherSocialControls() {
    document.querySelectorAll('[data-joint-follow]').forEach(element => {
      const id = element.dataset.jointFollow;
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'joint-star';
      button.textContent = follows().includes(id) ? '⭐ Following' : '⭐ Follow';
      button.addEventListener('click', () => {
        const list = follows();
        const index = list.indexOf(id);
        if (index < 0) list.push(id); else list.splice(index, 1);
        writeLocal(STORAGE.follows, list);
        button.textContent = list.includes(id) ? '⭐ Following' : '⭐ Follow';
        document.dispatchEvent(new Event('joint-social-change'));
      });
      element.replaceWith(button);
    });
  }

  async function init() {
    initOtherSocialControls();
    if (document.getElementById('profile-form') || document.getElementById('joint-profile-summary')) {
      await initProfilePage();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.JOINTSocial = {
    posts, follows, keys: STORAGE,
    getCurrentProfile: () => remoteProfile,
    reloadProfile: loadProfile
  };
})();
