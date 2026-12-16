/* JOINT shared video controls: home feed, personal profile, and member-profile posts. */
(()=>{'use strict';
 if(window.__jointVideoControllerV2)return;window.__jointVideoControllerV2=true;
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
 `;document.head.appendChild(style);
 const fmt=t=>{if(!Number.isFinite(t)||t<0)t=0;return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
 const audioUnlocked=()=>{try{return sessionStorage.getItem('jointVideoAudioUnlocked')==='1'}catch(_){return false}};
 let audioUnlockHandled=false;
 function unlockAudiblePlayback(event){
  if(audioUnlockHandled||!event||!event.isTrusted)return;
  const target=event.target;
  if(target instanceof Element && target.closest('.joint-video-controls button'))return;
  audioUnlockHandled=true;
  try{sessionStorage.setItem('jointVideoAudioUnlocked','1')}catch(_){}
  const videos=[...document.querySelectorAll('.joint-video-player video')];
  const active=videos.filter(v=>{const r=v.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight&&r.width>0&&r.height>0});
  // Browsers block audible autoplay before a user gesture. Once the user interacts
  // anywhere in JOINT, enable sound for the currently visible video and later videos.
  active.forEach(v=>{if(v.dataset.jointUserMuted==='1')return;v.muted=false;v.volume=1;if(v.paused)v.play().catch(()=>{})});
 }
 ['pointerdown','touchstart','keydown'].forEach(type=>document.addEventListener(type,unlockAudiblePlayback,{capture:true,passive:true}));
 function setup(v){
  if(!(v instanceof HTMLVideoElement)||v.dataset.jointVideoUi==='ready')return;
  v.dataset.jointVideoUi='ready';v.controls=false;v.autoplay=true;v.loop=true;v.playsInline=true;v.defaultMuted=false;v.setAttribute('autoplay','');v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','true');v.setAttribute('controlslist','nodownload noplaybackrate noremoteplayback');v.setAttribute('disablepictureinpicture','');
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
  // Capture first so legacy page handlers cannot re-enable native Download/Playback speed controls.
  v.addEventListener('click',e=>{e.stopImmediatePropagation();showControls(player);if(v.paused){if(v.dataset.jointUserMuted!=='1')v.muted=false;v.play().catch(()=>{v.muted=true;v.play().catch(()=>{})})}else if(v.muted&&v.dataset.jointUserMuted!=='1'){/* A tap is a user gesture: restore sound unless explicitly muted. */v.muted=false;try{sessionStorage.setItem('jointVideoAudioUnlocked','1')}catch(_){};audioUnlockHandled=true}},true);
  v.addEventListener('contextmenu',e=>e.preventDefault());
  v.controls=false;
 }
 function scan(root=document){if(root instanceof HTMLVideoElement)setup(root);root.querySelectorAll?.('video').forEach(setup)}
 function start(){scan();new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)scan(n)}))).observe(document.documentElement,{childList:true,subtree:true});
  if('IntersectionObserver'in window){const io=new IntersectionObserver(entries=>entries.forEach(e=>{const v=e.target;if(e.isIntersecting&&e.intersectionRatio>=.6){document.querySelectorAll('video').forEach(other=>{if(other!==v)other.pause()});if(v.dataset.jointUserMuted!=='1'&&audioUnlocked())v.muted=false;v.play().catch(()=>{if(!v.isConnected)return;if(v.dataset.jointUserMuted!=='1'){v.muted=true;const muteButton=v.closest('.joint-video-player')?.querySelector('.joint-video-controls button:last-child');if(muteButton){muteButton.textContent='🔇';muteButton.setAttribute('aria-label','Unmute video')}}v.play().catch(()=>{})})}else if(v.isConnected){v.pause();const player=v.closest('.joint-video-player');if(player)player.classList.remove('joint-controls-visible')}}),{threshold:[0,.6,1]});const observe=()=>document.querySelectorAll('video').forEach(v=>{if(v.dataset.jointVideoObserved!=='1'){v.dataset.jointVideoObserved='1';io.observe(v)}});observe();new MutationObserver(observe).observe(document.body,{childList:true,subtree:true})}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
