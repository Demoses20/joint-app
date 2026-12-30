/* JOINT shared video controls: home feed, personal profile, and member-profile posts. */
(()=>{'use strict';
 if(window.__jointVideoControllerV3)return;window.__jointVideoControllerV3=true;
 const style=document.createElement('style');style.textContent=`
 .joint-video-player{position:relative;display:block;width:100%;max-width:100%;aspect-ratio:16/9;overflow:hidden;border-radius:14px;background:#171421;margin:12px 0;isolation:isolate}
 .joint-video-player>video{display:block!important;width:100%!important;height:100%!important;max-width:100%;object-fit:contain!important;object-position:center center;border:0!important;border-radius:0!important;margin:0!important;background:#171421;cursor:pointer}
 .joint-video-controls{position:absolute;left:0;right:0;bottom:0;z-index:8;display:grid;grid-template-columns:minmax(0,1fr) auto auto;grid-template-rows:auto auto;align-items:center;gap:7px 9px;padding:22px 12px 10px;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.86));font:12px/1.2 system-ui,sans-serif;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .16s ease,visibility .16s ease}
 .joint-video-player.joint-controls-visible .joint-video-controls{opacity:1;visibility:visible;pointer-events:auto}
 .joint-video-controls button:first-child{grid-column:2;grid-row:2}.joint-video-controls button:last-child{grid-column:3;grid-row:2}
 .joint-video-controls button{appearance:none;-webkit-appearance:none;border:0;border-radius:9px;background:rgba(255,255,255,.18);color:#fff;min-width:34px;height:32px;padding:0 8px;font:700 14px system-ui,sans-serif;cursor:pointer}
 .joint-video-controls input[type=range]{grid-column:1/-1;grid-row:1;display:block!important;width:100%;min-width:0;accent-color:#a982ff;height:20px;margin:0;cursor:pointer;touch-action:pan-y}
 .joint-video-time{grid-column:1;grid-row:2;white-space:nowrap;font-variant-numeric:tabular-nums;opacity:.9}
 .joint-video-controls button:focus-visible,.joint-video-controls input:focus-visible{outline:2px solid #d8c6ff;outline-offset:2px}
 .joint-video-player video::-webkit-media-controls{display:none!important}
 .joint-video-player video::-webkit-media-controls-enclosure{display:none!important}
 @media(prefers-reduced-motion:reduce){.joint-video-controls{transition:none}}
 `;
 if(document.body?.classList.contains('joint-personal-profile-page')){
  style.textContent += `
  body.joint-personal-profile-page .joint-video-player{display:flex!important;flex-direction:column!important;overflow:visible!important;border-radius:0!important;background:transparent!important;margin:10px 0 2px!important;aspect-ratio:auto!important;height:auto!important}
  body.joint-personal-profile-page .joint-video-player>video{display:block!important;width:100%!important;height:auto!important;max-height:78vh!important;aspect-ratio:auto!important;object-fit:contain!important;border-radius:16px!important;background:#171421}
  body.joint-personal-profile-page .joint-video-controls{position:absolute!important;left:0!important;right:0!important;bottom:0!important;order:2!important;display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:flex-start!important;gap:7px!important;width:100%!important;box-sizing:border-box!important;padding:5px 8px 7px!important;margin:0!important;background:linear-gradient(transparent,rgba(0,0,0,.45))!important;opacity:0!important;visibility:hidden!important;pointer-events:none!important;color:#fff!important;font:10px/1.1 system-ui,sans-serif!important}
  body.joint-personal-profile-page .joint-video-controls button{display:inline-flex!important;align-items:center!important;justify-content:center!important;flex:0 0 24px!important;width:24px!important;min-width:24px!important;height:24px!important;padding:0!important;border:0!important;border-radius:50%!important;background:#8b5cf61c!important;color:#6d28d9!important;font-size:10px!important;box-shadow:none!important}
  body.joint-personal-profile-page .joint-video-controls input[type=range]{display:block!important;flex:1 1 auto!important;width:auto!important;min-width:30px!important;height:12px!important;margin:0!important;accent-color:#8b5cf6!important}
  body.joint-personal-profile-page .joint-video-time{flex:0 0 auto!important;grid-column:auto!important;grid-row:auto!important;font-size:9px!important;color:#7c6892!important;opacity:.85!important;white-space:nowrap!important}
  body.joint-personal-profile-page .joint-video-controls button:focus-visible,body.joint-personal-profile-page .joint-video-controls input:focus-visible{outline:2px solid #c4b5fd!important;outline-offset:2px!important}
  `;
  const setGlyph=(button,kind)=>{
   const paths={play:'<path d="M7 4.5 19 12 7 19.5Z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/>',pause:'<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/>',mute:'<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 4 6m0-6-4 6"/>',sound:'<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>'};
   button.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" style="display:block;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round">'+paths[kind]+'</svg>';
  };
  const refreshGlyphs=()=>document.querySelectorAll('.joint-video-player .joint-video-controls').forEach(bar=>{
   const buttons=bar.querySelectorAll('button'),video=bar.closest('.joint-video-player')?.querySelector('video');
   if(buttons[0]&&video)setGlyph(buttons[0],video.paused?'play':'pause');
   if(buttons[1]&&video)setGlyph(buttons[1],video.muted?'mute':'sound');
  });
  document.addEventListener('play',refreshGlyphs,true);document.addEventListener('pause',refreshGlyphs,true);document.addEventListener('volumechange',refreshGlyphs,true);
  new MutationObserver(refreshGlyphs).observe(document.body,{childList:true,subtree:true});
 }

 // Enforce idle-hide specifically inside the personal profile post list,
 // without changing the player's sizing or surrounding post-card layout.
 if(document.getElementById('joint-own-posts')){
  style.textContent += `
  #joint-own-posts .joint-video-player .joint-video-controls{opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:opacity .16s ease,visibility .16s ease!important}
  #joint-own-posts .joint-video-player.joint-controls-visible .joint-video-controls{opacity:1!important;visibility:visible!important;pointer-events:auto!important}
  #joint-own-posts video[controls]::-webkit-media-controls,#joint-own-posts video[controls]::-webkit-media-controls-enclosure{display:none!important}
  `;
 }
 document.head.appendChild(style);
 const fmt=t=>{if(!Number.isFinite(t)||t<0)t=0;return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
 let activeMedia=null;
 function pauseMedia(media){try{media.pause();}catch(_){}}
 function stopAllMedia(){document.querySelectorAll('video,audio').forEach(pauseMedia);activeMedia=null}
 // Playback is owned by the observer for the one post currently in view.
 function setup(v){
  if(!(v instanceof HTMLVideoElement)||v.dataset.jointVideoUi==='ready')return;
  v.dataset.jointVideoUi='ready';v.controls=false;v.removeAttribute('controls');v.autoplay=false;v.removeAttribute('autoplay');v.loop=true;v.playsInline=true;v.defaultMuted=false;v.removeAttribute('autoplay');v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','true');v.setAttribute('controlslist','nodownload noplaybackrate noremoteplayback');v.setAttribute('disablepictureinpicture','');
  // Prefer audible autoplay. Browsers may block sound until the first user gesture;
  // in that case autoplay continues muted, then sound is enabled after normal interaction.
  v.muted=false;v.removeAttribute('muted');
  let player=v.closest('.joint-video-player');if(!player){player=document.createElement('div');player.className='joint-video-player';v.parentNode?.insertBefore(player,v);player.appendChild(v)}
  const fitUploadedAspect=()=>{if(v.videoWidth>0&&v.videoHeight>0){const ratio=v.videoWidth+'/'+v.videoHeight;if(player.style.aspectRatio!==ratio)player.style.aspectRatio=ratio;player.dataset.jointVideoRatio=ratio;}};
  v.addEventListener('loadedmetadata',fitUploadedAspect);v.addEventListener('resize',fitUploadedAspect);fitUploadedAspect();
  let bar=player.querySelector('.joint-video-controls');if(!bar){
   bar=document.createElement('div');bar.className='joint-video-controls';
   const play=document.createElement('button');play.type='button';play.textContent=v.paused?'▶':'Ⅱ';play.setAttribute('aria-label',v.paused?'Play video':'Pause video');
   const seek=document.createElement('input');seek.type='range';seek.min='0';seek.max='1000';seek.value='0';seek.setAttribute('aria-label','Seek video');
   const time=document.createElement('span');time.className='joint-video-time';time.textContent='0:00 / 0:00';
   const mute=document.createElement('button');mute.type='button';mute.textContent=v.muted?'🔇':'🔊';mute.setAttribute('aria-label',v.muted?'Unmute video':'Mute video');
   bar.append(play,seek,time,mute);player.appendChild(bar);
   const syncPlay=()=>{play.textContent=v.paused?'▶':'Ⅱ';play.setAttribute('aria-label',v.paused?'Play video':'Pause video')};
   const syncMute=()=>{mute.textContent=v.muted?'🔇':'🔊';mute.setAttribute('aria-label',v.muted?'Unmute video':'Mute video')};
   play.addEventListener('click',e=>{e.stopPropagation();if(v.paused){v.muted=false;v.play().catch(()=>{v.muted=true;syncMute();v.play().catch(()=>{})})}else v.pause();showControls(player)});
   mute.addEventListener('click',e=>{e.stopPropagation();v.muted=!v.muted;v.dataset.jointUserMuted=v.muted?'1':'0';if(!v.muted){try{sessionStorage.setItem('jointVideoAudioUnlocked','1')}catch(_){};audioUnlockHandled=true;if(v.paused)v.play().catch(()=>{})}syncMute();showControls(player)});
   seek.addEventListener('input',()=>{if(Number.isFinite(v.duration)&&v.duration>0)v.currentTime=Number(seek.value)/1000*v.duration;showControls(player)});
   const update=()=>{if(!seek.matches(':active')&&Number.isFinite(v.duration)&&v.duration>0)seek.value=String(Math.round(v.currentTime/v.duration*1000));time.textContent=fmt(v.currentTime)+' / '+fmt(v.duration)};
   ['pointerdown','touchstart','input','change'].forEach(type=>seek.addEventListener(type,()=>showControls(player),{passive:true}));
   v.addEventListener('timeupdate',update);v.addEventListener('loadedmetadata',update);v.addEventListener('durationchange',update);v.addEventListener('play',()=>{syncPlay();syncMute()});v.addEventListener('pause',syncPlay);v.addEventListener('volumechange',syncMute);
  }
  let timer;function hideControls(target){target.classList.remove('joint-controls-visible')}function showControls(target){target.classList.add('joint-controls-visible');clearTimeout(timer);timer=setTimeout(()=>hideControls(target),3000)}
  // Every direct control interaction restarts the idle-hide countdown. Video taps reveal the controls; untouched controls disappear after 3s.
  // Reveal on a completed click/tap only. pointerdown/touchstart also fire
  // when a user begins scrolling over a video, which incorrectly exposed controls.
  // A scroll gesture normally cancels click, so scrolling leaves controls hidden.
  player.addEventListener('click',e=>{if(e.target===v||e.target.closest('.joint-video-controls'))showControls(player)},{passive:true});
  // Capture first so legacy page handlers cannot re-enable native Download/Playback speed controls.
  v.addEventListener('click',e=>{e.stopImmediatePropagation();showControls(player);if(v.paused){if(v.dataset.jointUserMuted!=='1')v.muted=false;v.play().catch(()=>{v.muted=true;v.play().catch(()=>{})})}else if(v.muted&&v.dataset.jointUserMuted!=='1'){/* A tap is a user gesture: restore sound unless explicitly muted. */v.muted=false;try{sessionStorage.setItem('jointVideoAudioUnlocked','1')}catch(_){};audioUnlockHandled=true}},true);
  v.addEventListener('contextmenu',e=>e.preventDefault());
  v.controls=false;v.removeAttribute('controls');
  // Guard against a renderer re-adding native controls after player setup.
  const nativeControlsGuard=new MutationObserver(()=>{if(v.controls||v.hasAttribute('controls')){v.controls=false;v.removeAttribute('controls')}});
  nativeControlsGuard.observe(v,{attributes:true,attributeFilter:['controls']});
 }
 function scan(root=document){if(root instanceof HTMLVideoElement)setup(root);root.querySelectorAll?.('video').forEach(setup)}
 function start(){
  scan();
  new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)scan(n)}))).observe(document.documentElement,{childList:true,subtree:true});
  // One visibility arbiter: choose the single most-visible Home feed video,
  // pause every other media element, and only then start the selected video.
  const homeVideos=()=>Array.from(document.querySelectorAll('#feed video.joint-autoplay-video, #feed video.home-feed-video, #feed .joint-video-player video'))
   .filter(v=>v.dataset.jointCommentSticker!=='1'&&!v.classList.contains('comment-sticker')&&!v.classList.contains('joint-comment-sticker-media')&&!v.closest('.joint-comment-sticker-wrap,.joint-gift-comment-card'));
  const visibleRatio=media=>{
   const r=media.getBoundingClientRect(),w=Math.max(0,Math.min(window.innerWidth,r.right)-Math.max(0,r.left)),
    h=Math.max(0,Math.min(window.innerHeight,r.bottom)-Math.max(0,r.top));
   return r.width&&r.height?(w*h)/(r.width*r.height):0;
  };
  let choosing=false;
  function chooseVisibleHomeVideo(){
   if(choosing||document.hidden)return;choosing=true;
   try{
    const list=homeVideos().map(media=>({media,ratio:visibleRatio(media)})).filter(x=>x.ratio>=.35);
    list.sort((a,b)=>b.ratio-a.ratio);
    const selected=list[0]?.media||null;
    document.querySelectorAll('video,audio').forEach(media=>{if(media!==selected)pauseMedia(media)});
    activeMedia=selected;
    if(selected&&!selected.ended&&selected.paused)selected.play().catch(()=>{});
    homeVideos().forEach(media=>{if(media!==selected){const player=media.closest('.joint-video-player');if(player)player.classList.remove('joint-controls-visible')}});
   }finally{choosing=false}
  }
  if('IntersectionObserver'in window){
   const io=new IntersectionObserver(()=>chooseVisibleHomeVideo(),{threshold:[0,.1,.35,.6,.85,1]});
   const observe=()=>homeVideos().forEach(media=>{if(media.dataset.jointMediaObserved!=='1'){media.dataset.jointMediaObserved='1';io.observe(media)}});
   observe();new MutationObserver(observe).observe(document.body,{childList:true,subtree:true});
  }
  window.addEventListener('scroll',chooseVisibleHomeVideo,{passive:true});
  window.addEventListener('resize',chooseVisibleHomeVideo,{passive:true});
  document.addEventListener('play',e=>{
   const media=e.target;
   if(!(media instanceof HTMLMediaElement))return;
   if(media instanceof HTMLVideoElement&&homeVideos().includes(media)){
    if(media!==activeMedia||visibleRatio(media)<.35){pauseMedia(media);chooseVisibleHomeVideo();return}
    document.querySelectorAll('video,audio').forEach(other=>{if(other!==media)pauseMedia(other)});
   }else if(activeMedia&&media!==activeMedia)pauseMedia(media);
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAllMedia();else requestAnimationFrame(chooseVisibleHomeVideo)});
  window.addEventListener('pagehide',stopAllMedia);
  window.addEventListener('pageshow',()=>requestAnimationFrame(chooseVisibleHomeVideo));
  window.addEventListener('focus',()=>requestAnimationFrame(chooseVisibleHomeVideo));
  window.addEventListener('beforeunload',stopAllMedia);
  window.addEventListener('popstate',()=>{stopAllMedia();requestAnimationFrame(chooseVisibleHomeVideo)});
  requestAnimationFrame(()=>{if(typeof chooseVisibleHomeVideo==='function')chooseVisibleHomeVideo()});
  document.addEventListener('click',e=>{
   const link=e.target instanceof Element?e.target.closest('a[href]'):null;
   if(link&&link.href&&link.origin===location.origin&&link.pathname!==location.pathname)stopAllMedia();
  },true);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
