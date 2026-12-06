/* JOINT post video controller v4.
   Uses a measurable placeholder frame for autoplay visibility, then the video's real ratio. */
(()=>{'use strict';
 if(window.__jointVideoControllerV4)return;window.__jointVideoControllerV4=true;
 const style=document.createElement('style');style.textContent=`
 .joint-video-player{position:relative;display:block;width:100%;max-width:100%;aspect-ratio:16/9;min-height:1px;overflow:hidden;border-radius:14px;background:#111;margin:10px 0;isolation:isolate;line-height:0}
 .joint-video-player>video{display:block!important;width:100%!important;height:100%!important;max-width:100%!important;max-height:70vh!important;object-fit:contain!important;object-position:center center;border:0!important;border-radius:14px!important;margin:0!important;background:#111;cursor:pointer}
 .joint-video-controls{position:absolute;left:0;right:0;bottom:0;z-index:8;display:flex;align-items:center;gap:8px;padding:10px 12px;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.84));font:12px/1.2 system-ui,sans-serif;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .16s ease,visibility .16s ease}
 .joint-video-player.joint-controls-visible .joint-video-controls{opacity:1;visibility:visible;pointer-events:auto}
 .joint-video-controls button{appearance:none;-webkit-appearance:none;border:0;border-radius:9px;background:rgba(255,255,255,.2);color:#fff;min-width:36px;height:34px;padding:0 9px;font:700 14px system-ui,sans-serif;cursor:pointer}
 .joint-video-controls input[type=range]{min-width:0;flex:1;accent-color:#a982ff;height:20px;margin:0}
 .joint-video-time{white-space:nowrap;font-variant-numeric:tabular-nums}
 @media(hover:hover){.joint-video-player:hover .joint-video-controls{opacity:1;visibility:visible;pointer-events:auto}}
 @media(prefers-reduced-motion:reduce){.joint-video-controls{transition:none}}
 `;document.head.appendChild(style);
 const fmt=t=>{if(!Number.isFinite(t)||t<0)t=0;return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
 function setup(v){
  if(!(v instanceof HTMLVideoElement)||v.dataset.jointVideoUi==='v4'||v.closest('.joint-gift-comment-card'))return;
  v.dataset.jointVideoUi='v4';v.controls=false;v.loop=true;v.autoplay=true;v.muted=true;v.defaultMuted=true;v.playsInline=true;v.preload='auto';
  ['autoplay','muted','playsinline'].forEach(a=>v.setAttribute(a,''));v.setAttribute('webkit-playsinline','true');v.setAttribute('controlslist','nodownload noplaybackrate noremoteplayback');v.setAttribute('disablepictureinpicture','');
  let player=v.closest('.joint-video-player');if(!player){player=document.createElement('div');player.className='joint-video-player';v.parentNode?.insertBefore(player,v);player.appendChild(v)}
  if(!player.style.aspectRatio)player.style.aspectRatio='16 / 9';
  const syncAspect=()=>{if(v.videoWidth>0&&v.videoHeight>0){const ratio=v.videoWidth+' / '+v.videoHeight;player.style.aspectRatio=ratio;player.dataset.jointVideoRatio=ratio}};
  v.addEventListener('loadedmetadata',syncAspect);v.addEventListener('loadeddata',syncAspect);v.addEventListener('resize',syncAspect);syncAspect();
  let bar=player.querySelector('.joint-video-controls');
  if(!bar){bar=document.createElement('div');bar.className='joint-video-controls';
   const play=document.createElement('button');play.type='button';play.textContent='▶';play.setAttribute('aria-label','Play video');
   const seek=document.createElement('input');seek.type='range';seek.min='0';seek.max='1000';seek.value='0';seek.setAttribute('aria-label','Seek video');
   const time=document.createElement('span');time.className='joint-video-time';time.textContent='0:00 / 0:00';
   const mute=document.createElement('button');mute.type='button';mute.textContent='🔇';mute.setAttribute('aria-label','Unmute video');bar.append(play,seek,time,mute);player.appendChild(bar);
   const syncPlay=()=>{play.textContent=v.paused?'▶':'Ⅱ';play.setAttribute('aria-label',v.paused?'Play video':'Pause video')};
   const syncMute=()=>{mute.textContent=v.muted?'🔇':'🔊';mute.setAttribute('aria-label',v.muted?'Unmute video':'Mute video')};
   play.addEventListener('click',e=>{e.stopPropagation();if(v.paused)v.play().catch(()=>{});else v.pause();showControls(player)});
   mute.addEventListener('click',e=>{e.stopPropagation();v.muted=!v.muted;v.defaultMuted=v.muted;syncMute();showControls(player)});
   seek.addEventListener('input',()=>{if(Number.isFinite(v.duration)&&v.duration>0)v.currentTime=Number(seek.value)/1000*v.duration;showControls(player)});
   const update=()=>{if(!seek.matches(':active')&&Number.isFinite(v.duration)&&v.duration>0)seek.value=String(Math.round(v.currentTime/v.duration*1000));time.textContent=fmt(v.currentTime)+' / '+fmt(v.duration)};
   v.addEventListener('timeupdate',update);v.addEventListener('loadedmetadata',update);v.addEventListener('durationchange',update);v.addEventListener('play',()=>{syncPlay();syncMute()});v.addEventListener('pause',syncPlay);v.addEventListener('volumechange',syncMute);
  }
  let timer;function showControls(target){target.classList.add('joint-controls-visible');clearTimeout(timer);timer=setTimeout(()=>target.classList.remove('joint-controls-visible'),3500)}
  v.addEventListener('click',e=>{if(e.target.closest('.joint-video-controls'))return;showControls(player);if(v.paused)v.play().catch(()=>{})});v.addEventListener('contextmenu',e=>e.preventDefault());
  // Try muted playback immediately; visibility observer retries when the measurable frame enters view.
  v.play().catch(()=>{});
 }
 const selector='video.joint-autoplay-video,video.mp-media,video.joint-post-media,video.media.video';
 function scan(root=document){if(root instanceof HTMLVideoElement)setup(root);root.querySelectorAll?.(selector).forEach(setup)}
 function start(){scan();new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)scan(n)}))).observe(document.documentElement,{childList:true,subtree:true});
  if('IntersectionObserver'in window){const io=new IntersectionObserver(entries=>entries.forEach(e=>{const frame=e.target;const v=frame instanceof HTMLVideoElement?frame:frame.querySelector('video');if(!v)return;if(e.isIntersecting&&e.intersectionRatio>=.15){document.querySelectorAll('.joint-video-player video').forEach(other=>{if(other!==v)other.pause()});v.muted=true;v.defaultMuted=true;v.play().catch(()=>{})}else if(v.isConnected)v.pause()}),{threshold:[0,.15,.35,.6]});const observe=()=>document.querySelectorAll(selector).forEach(v=>{if(v.dataset.jointVideoObserved!=='v4'){v.dataset.jointVideoObserved='v4';io.observe(v.closest('.joint-video-player')||v)}});observe();new MutationObserver(observe).observe(document.body,{childList:true,subtree:true})}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
