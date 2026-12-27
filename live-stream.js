/* JOINT Live only. Independent of the JOINT Meetings implementation. */
(() => {
  'use strict';
  const jointCompactCount=value=>{const n=Math.max(0,Number(value)||0);if(n>=1e9)return (n/1e9).toFixed(n>=1e10?0:1).replace(/\.0$/,'')+'b';if(n>=1e6)return (n/1e6).toFixed(n>=1e7?0:1).replace(/\.0$/,'')+'m';if(n>=1e3)return (n/1e3).toFixed(n>=1e4?0:1).replace(/\.0$/,'')+'k';return String(Math.floor(n))};
  const $ = (id) => document.getElementById(id);
  const state = { db:null, user:null, session:null, participant:null, channel:null, pc:null, localStream:null, remoteStream:null, role:null, makingOffer:false, activityCount:0, reactionCount:0, giftCount:0, giftDiamondTotal:0, presenceChannel:null, giftAnimationUntil:0, selectedGift:null, callRequests:[], sfuSessionId:null, sfuPeer:null, sfuRole:null, targetSessionId:null, sfuSubscribedPublishers:new Set(), sfuSubscribePending:new Set(), sfuSubscribeQueue:Promise.resolve(), sfuOperationQueue:Promise.resolve(), remotePublisherInProgress:null, guestPresenceTimer:null, awayTimer:null, eventCache:[], giftQueue:[], giftDisplayActive:false, gifterCards:[], publisherPollTimer:null, commentProfileCache:new Map(), activityCommentQueue:[], activityCommentActive:false, activityCommentDispatchTimer:null, localVideoSender:null, guestWasPresent:false, lastGuestUserId:null, rotatingInviteCode:false, restoreAttempted:false, initPromise:null, foregroundRecoveryPromise:null, wasDocumentHidden:false, lastForegroundRecoveryAt:0, mediaStartPromise:null, hostTabOwner:false, hostSessionInOtherTab:null, hostTabHeartbeat:null, isRestoringHost:false, followPromptTimer:null, pausedByMe:false, pausedParticipants:new Map() };
  // Cloudflare Calls has one SDP offer/answer state machine per SFU session.
  // Serialize complete publish/subscribe/renegotiate transactions, not merely
  // individual HTTP requests, so a second tracks/new cannot race an unanswered offer.
  function enqueueSfuMutation(operation){
    const task=state.sfuOperationQueue.then(operation,operation);
    state.sfuOperationQueue=task.catch(()=>{});
    return task;
  }
  function closeSfuConnection(){return enqueueSfuMutation(async()=>{if(state.sfuSessionId&&state.session)await sfuCall('close');});}
  function waitForSignalingStable(pc,timeout=8000){
    if(!pc||pc.signalingState==='closed')return Promise.reject(new Error('The live connection is closed. Rejoin the live room.'));
    if(pc.signalingState==='stable')return Promise.resolve();
    return new Promise((resolve,reject)=>{
      let done=false;
      const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);pc.removeEventListener('signalingstatechange',check);error?reject(error):resolve();};
      const check=()=>{if(pc.signalingState==='stable')finish();else if(pc.signalingState==='closed')finish(new Error('The live connection closed during WebRTC negotiation.'))};
      const timer=setTimeout(()=>finish(new Error('WebRTC negotiation did not return to a stable state. Please retry joining the live.')),timeout);
      pc.addEventListener('signalingstatechange',check);check();
    });
  }
  // A host broadcast must have exactly one browser-tab owner. The previous
  // navigation flow intentionally opens JOINT sections in another tab; without
  // this lease, the new tab also restored the host session and opened a second
  // camera/microphone + Cloudflare publisher.
  const hostTabToken = (()=>{
    try{
      let token=sessionStorage.getItem('joint_live_host_tab_token');
      if(!token){token=(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));sessionStorage.setItem('joint_live_host_tab_token',token);}
      return token;
    }catch(_){return crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random();}
  })();
  const hostTabLeaseMs=180000;
  function hostTabLockKey(){return 'joint_live_host_tab_lock_'+String(state.user?.id||'');}
  function readHostTabLock(){
    try{const raw=localStorage.getItem(hostTabLockKey());return raw?JSON.parse(raw):null;}catch(_){return null;}
  }
  function writeHostTabLock(sessionId){
    try{localStorage.setItem(hostTabLockKey(),JSON.stringify({owner:hostTabToken,session_id:sessionId||null,updated_at:Date.now()}));return true;}catch(_){return false;}
  }
  function startHostTabHeartbeat(){
    if(state.hostTabHeartbeat)clearInterval(state.hostTabHeartbeat);
    state.hostTabHeartbeat=setInterval(()=>{
      if(!state.hostTabOwner)return;
      const lock=readHostTabLock();
      if(lock?.owner&&lock.owner!==hostTabToken){
        state.hostTabOwner=false;clearInterval(state.hostTabHeartbeat);state.hostTabHeartbeat=null;
        console.warn('This JOINT Live tab no longer owns the host media session.');return;
      }
      writeHostTabLock(state.session?.id||lock?.session_id||null);
    },15000);
  }
  function claimHostTabLock(sessionId,allowSameSessionTakeover=false){
    const now=Date.now(),lock=readHostTabLock();
    const anotherTabOwnsLive=!!(lock?.owner&&lock.owner!==hostTabToken&&now-Number(lock.updated_at||0)<hostTabLeaseMs);
    // Returning to the exact same live session is a handover, not a second
    // broadcast. The previous owner receives the storage event below and
    // immediately relinquishes its camera/SFU publisher before this tab restores.
    if(anotherTabOwnsLive&&!(allowSameSessionTakeover&&String(lock.session_id||'')===String(sessionId||'')))return false;
    if(!writeHostTabLock(sessionId))return false;
    state.hostTabOwner=true;state.hostSessionInOtherTab=null;startHostTabHeartbeat();return true;
  }
  window.addEventListener('storage',async event=>{
    if(!state.hostTabOwner||event.key!==hostTabLockKey()||!event.newValue)return;
    let next=null;try{next=JSON.parse(event.newValue);}catch(_){return;}
    if(!next?.owner||next.owner===hostTabToken)return;
    // Another JOINT tab has taken over this same host session. Stop this tab's
    // local media and publisher so only the returning tab can broadcast.
    state.hostTabOwner=false;
    if(state.hostTabHeartbeat){clearInterval(state.hostTabHeartbeat);state.hostTabHeartbeat=null;}
    if(state.localStream){state.localStream.getTracks().forEach(track=>track.stop());state.localStream=null;}
    try{await closeSfuConnection();}catch(error){console.warn('Previous JOINT Live tab could not close its SFU publisher cleanly',error);}
    state.session=null;state.role=null;state.participant=null;
    if(state.channel){try{state.channel.unsubscribe();}catch(_){}state.channel=null;}
    setStatus('Your live session has been restored in another JOINT tab. This tab has released its camera and microphone.');
  });
  function releaseHostTabLock(){
    if(state.hostTabHeartbeat){clearInterval(state.hostTabHeartbeat);state.hostTabHeartbeat=null;}
    try{const lock=readHostTabLock();if(!lock?.owner||lock.owner===hostTabToken)localStorage.removeItem(hostTabLockKey());}catch(_){}
    state.hostTabOwner=false;
  }
  function ensureLocalPreview(stream){
    const grid=$('live-video-grid');if(!grid||!stream)return;
    let tile=grid.querySelector('.live-video-tile.local');
    let video=tile?.querySelector('video');
    if(!video){video=addVideo('live-video-grid','You',stream,true);}
    else if(video.srcObject!==stream)video.srcObject=stream;
    attachPauseControl(tile,true);
    video.muted=true;video.playsInline=true;
    video.play().catch(()=>{});
  }
  // Report the real failure category instead of exposing Supabase's generic
  // fetch/Edge Function transport wording to members.
  function explainLiveError(error, fallback='Something went wrong. Please try again.'){
    if(window.jointExplainError)return window.jointExplainError(error,fallback);
    const message=String(error?.message||error?.details||error?.hint||error||'').trim();
    if(!navigator.onLine||/failed to fetch|fetch failed|networkerror|network request failed|load failed/i.test(message))return 'Network error. Check your internet connection and try again.';
    if(/pgrst116|no data|no rows|not found|does not exist/i.test(message))return 'No data found for this request.';
    if(/jwt|not authenticated|unauthorized|\b401\b/i.test(message))return 'Your sign-in session has expired. Sign in again and retry.';
    if(/permission denied|not allowed|forbidden|\b403\b/i.test(message))return 'You do not have permission to complete this action.';
    if(/edge function|functionsfetcherror|\b(500|502|503|504)\b/i.test(message))return 'The JOINT service is temporarily unavailable. Please try again shortly.';
    return message||fallback;
  }
  const show = (id, message, error=false) => { const el=$(id); if(!el) return; el.textContent=message; el.classList.add('show'); el.style.background=error?'#fff0f0':''; el.style.color=error?'#a52834':''; };
  const setStatus = (message, error=false) => { const el=$('live-call-status'); if(el){el.textContent=message;el.style.color=error?'#a52834':'';} };
  function installLiveEnhancementStyles(){
    if(document.getElementById('joint-live-enhancements-css'))return;
    const style=document.createElement('style');style.id='joint-live-enhancements-css';
    style.textContent=`
      #live-call-panel .live-video-label.joint-live-role-label.joint-live-role-clickable{cursor:pointer!important;pointer-events:auto!important;user-select:none!important;touch-action:manipulation!important;z-index:20!important}
      .live-video-label.joint-live-role-label.joint-live-role-clickable:focus-visible{outline:2px solid #fff;outline-offset:3px}
      .joint-live-paused-overlay{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;padding:18px;box-sizing:border-box;text-align:center;background:radial-gradient(ellipse at 50% 18%,#fff9 0%,#f7efffbf 34%,#e6d5ffed 76%),linear-gradient(135deg,#dfcaff,#f9f2ff 50%,#d4baf7);color:#4c1aa6;font-weight:950;font-size:clamp(1.05rem,3.2vw,1.55rem);line-height:1.3;letter-spacing:-.02em;text-shadow:0 1px #fff;overflow:hidden;pointer-events:none}.joint-live-paused-overlay:before,.joint-live-paused-overlay:after{content:'';position:absolute;left:-14%;width:128%;height:36%;border-radius:50%;background:linear-gradient(90deg,#9b62e62b,#c18aff52,#8255d52a);pointer-events:none}.joint-live-paused-overlay:before{top:-9%;transform:rotate(-8deg);box-shadow:0 18px 0 #ffffff38,0 36px 0 #a16be815}.joint-live-paused-overlay:after{bottom:-11%;transform:rotate(8deg);background:linear-gradient(90deg,#c7a5ff35,#fff9,#9d6de433);box-shadow:0 -18px 0 #ffffff38,0 -36px 0 #9c69db12}.joint-live-paused-overlay:before,.joint-live-paused-overlay:after{z-index:0}.joint-live-paused-overlay{isolation:isolate}.joint-live-paused-overlay>*{position:relative;z-index:1}
      .joint-live-paused-overlay[hidden]{display:none!important}
      .joint-live-follow-float{position:absolute;z-index:6;left:8px;right:8px;top:22%;display:flex;justify-content:center;pointer-events:none;opacity:0;transform:translateX(-110%) rotate(-2deg);transition:opacity .35s}
      .joint-live-follow-float.is-visible{opacity:1;animation:jointLiveFollowFlight 20s ease-in-out both}
      .joint-live-follow-float button{pointer-events:auto;display:flex;align-items:center;gap:8px;max-width:100%;padding:7px 12px 7px 7px;border:1px solid #ffffff70;border-radius:999px;background:rgba(48,29,75,.58);color:#fff;backdrop-filter:blur(12px);box-shadow:0 5px 22px #160b2b55;font:inherit;font-size:12px;font-weight:700;line-height:1.2;cursor:pointer}
      .joint-live-follow-float img{width:30px;height:30px;flex:0 0 30px;border-radius:50%;object-fit:cover;border:1.5px solid #fff}
      .joint-live-follow-float button:disabled{opacity:.85;cursor:default}
      @keyframes jointLiveFollowFlight{0%{transform:translateX(-110%) translateY(0) rotate(-2deg)}18%{transform:translateX(0) translateY(-5px) rotate(1deg)}45%{transform:translateX(0) translateY(8px) rotate(-1deg)}75%{transform:translateX(0) translateY(-4px) rotate(1deg)}100%{transform:translateX(115%) translateY(0) rotate(2deg)}}
      @media(prefers-reduced-motion:reduce){.joint-live-follow-float.is-visible{animation:none;transform:none}}
    `;
    document.head.append(style);
  }
  function setPausedOverlay(tile,paused,role='host'){
    if(!tile)return;
    let overlay=tile.querySelector('.joint-live-paused-overlay');
    if(paused){
      if(!overlay){overlay=document.createElement('div');overlay.className='joint-live-paused-overlay';tile.append(overlay);}
      overlay.textContent=String(role||tile.dataset.liveRole||'host').toLowerCase()+' will be back soon';overlay.hidden=false;tile.classList.add('is-paused');
    }else{overlay?.remove();tile.classList.remove('is-paused');}
  }
  async function toggleMyLivePause(){
    if(!state.session||!state.user||!['host','guest'].includes(state.role)||!state.channel)return;
    const next=!state.pausedByMe;
    const tracks=state.localStream?.getTracks?.()||[];
    if(!tracks.some(track=>track.kind==='video'&&track.readyState==='live')||!tracks.some(track=>track.kind==='audio'&&track.readyState==='live')){
      show('live-engagement-notice','Your camera and microphone are not ready yet.',true);return;
    }
    const localTile=$('live-video-grid')?.querySelector('.live-video-tile.local');
    state.pausedByMe=next;
    if(localTile){localTile.classList.toggle('is-paused',next);localTile.setAttribute('data-paused-state',String(next));}
    tracks.forEach(track=>{track.enabled=!next;});
    state.pausedParticipants.set(state.user.id,{paused:next,role:state.role});
    setPausedOverlay(localTile,next,state.role);
    const label=localTile?.querySelector('.joint-live-role-label');
    if(label){label.setAttribute('aria-pressed',String(next));label.title=next?'Tap to resume your live screen':'Tap to pause your live screen';}
    try{
      const status=await state.channel.send({type:'broadcast',event:'live-participant-paused',payload:{from:state.user.id,role:state.role,paused:next}});
      if(status&&status!=='ok')throw new Error('Live pause update was not delivered ('+status+').');
      try{await state.channel.track({user_id:state.user.id,role:state.role,joined_at:new Date().toISOString(),paused:next});}catch(presenceError){console.debug('Live pause presence refresh unavailable; broadcast was still sent.',presenceError);}
      show('live-engagement-notice',next?'Your camera and microphone are paused.':'Your live camera and microphone are back.');
    }catch(error){
      state.pausedByMe=!next;state.pausedParticipants.set(state.user.id,{paused:!next,role:state.role});
      tracks.forEach(track=>{track.enabled=next;});setPausedOverlay(localTile,!next,state.role);
      if(label)label.setAttribute('aria-pressed',String(!next));
      show('live-engagement-notice','Could not update your live pause status. Please try again.',true);
      console.warn('JOINT Live pause broadcast failed',error);
    }
  }
  function attachPauseControl(tile,isLocal=false){
    const tag=tile?.querySelector('.joint-live-role-label');
    if(!tag||!isLocal||!['host','guest'].includes(state.role))return;
    tile.dataset.liveRole=state.role;
    tag.classList.add('joint-live-role-clickable');tag.setAttribute('role','button');tag.tabIndex=0;
    tag.setAttribute('aria-label','Pause or resume your live camera and microphone');
    if(tag.dataset.jointPauseBound==='1')return;
    tag.dataset.jointPauseBound='1';
    tag.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();toggleMyLivePause();});
    tag.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();toggleMyLivePause();}});
  }
  async function addFollowPrompt(tile){
    if(!tile||tile.dataset.followPromptReady==='1')return;
    const ownerId=String(tile.dataset.userId||'');if(!ownerId)return;
    tile.dataset.followPromptReady='1';
    let profile=null;
    try{const result=await state.db.from('joint_profiles').select('*').eq('id',ownerId).maybeSingle();if(!result.error)profile=result.data;}catch(error){console.debug('Live follow prompt profile unavailable',error);}
    const authUser=ownerId===state.user?.id?state.user:null;
    const combined={...(authUser||{}),...(profile||{}),user_metadata:authUser?.user_metadata||profile?.user_metadata||{}};
    const username=String(profile?.username||profile?.display_name||profile?.full_name||profile?.name||authUser?.user_metadata?.username||authUser?.email?.split('@')[0]||'JOINT member').replace(/^@/,'').trim();
    const avatarUrl=commentAvatarFromProfile(profile,authUser);
    const wrap=document.createElement('div');wrap.className='joint-live-follow-float';wrap.dataset.ownerId=ownerId;
    const button=document.createElement('button');button.type='button';button.setAttribute('aria-label','Follow '+username);
    const avatar=document.createElement('img');avatar.alt='';avatar.src=avatarUrl||'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#7541b8"/><text x="20" y="26" text-anchor="middle" font-size="19" fill="white">'+username.charAt(0).replace(/[<>&]/g,'')+'</text></svg>');
    const text=document.createElement('span');text.textContent='Follow @'+username;
    button.append(avatar,text);wrap.append(button);tile.append(wrap);
    if(ownerId===state.user?.id){button.disabled=true;text.textContent='@'+username;return;}
    button.addEventListener('click',async()=>{
      button.disabled=true;
      try{
        const result=await state.db.from('joint_follows').insert({follower_id:state.user.id,followed_user_id:ownerId});
        if(result.error&&result.error.code!=='23505')throw result.error;
        text.textContent='Following @'+username;
        show('live-engagement-notice','You are now following @'+username+'.');
      }catch(error){button.disabled=false;show('live-engagement-notice','Could not follow this streamer. Please try again.',true);console.warn('Live follow action failed',error);}
    });
  }
  function showLiveFollowPrompts(){
    const tiles=[...($('live-video-grid')?.querySelectorAll('.live-video-tile')||[])];
    tiles.forEach(tile=>{
      const prompt=tile.querySelector('.joint-live-follow-float');
      if(!prompt||tile.dataset.userId===state.user?.id)return;
      prompt.classList.remove('is-visible');void prompt.offsetWidth;prompt.classList.add('is-visible');
      setTimeout(()=>prompt.classList.remove('is-visible'),20000);
    });
  }
  function startLiveFollowPromptCycle(){
    if(state.followPromptTimer)clearInterval(state.followPromptTimer);
    state.followPromptTimer=setInterval(showLiveFollowPrompts,120000);
  }

  const randomCode = () => { const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const bytes=new Uint8Array(8); crypto.getRandomValues(bytes); return Array.from(bytes,b=>chars[b%chars.length]).join(''); };
  async function getDb(){
    if (window.jointSupabaseConnection) return await window.jointSupabaseConnection;
    await new Promise((resolve,reject)=>{ const script=document.createElement('script'); script.src='./supabase.js'; script.onload=()=>window.jointSupabaseConnection?resolve():reject(new Error('JOINT Supabase did not initialize.')); script.onerror=()=>reject(new Error('Could not load supabase.js.')); document.head.appendChild(script); });
    return await window.jointSupabaseConnection;
  }
  async function init(){
    installLiveEnhancementStyles();
    if(state.initPromise)return state.initPromise;
    state.initPromise=(async()=>{
      state.db=await getDb();
      const {data,error}=await state.db.auth.getUser();
      if(error || !data?.user) throw new Error('Please sign in to JOINT before hosting or joining a live stream.');
      state.user=data.user;
      // Session restoration is best-effort and must never block unrelated Live
      // features such as public discovery, search, join requests, or recaps.
      try{await restoreHostSessionOnReturn(); if(!state.session) await restoreGuestSessionOnReturn();}
      catch(recoveryError){
        console.warn('JOINT Live session recovery could not complete; continuing normal initialization:',recoveryError);
        state.restoreAttempted=false;
      }
    })();
    try{return await state.initPromise;}
    catch(error){state.initPromise=null;throw error;}
  }
  function syncRemoveGuestVisibility(){const button=$('live-remove-guest');if(button)button.hidden=state.role!=='host';}
  function openRemoveGuestPicker(){
    const grid=$('live-video-grid');if(!grid)return;
    let modal=$('live-remove-guest-picker');
    if(!modal){modal=document.createElement('div');modal.id='live-remove-guest-picker';modal.className='live-guest-picker';modal.innerHTML='<div class="live-guest-picker-card" role="dialog" aria-modal="true" aria-label="Remove guest"><button type="button" class="live-guest-picker-close" aria-label="Close">×</button><strong>Remove a guest</strong><div class="live-guest-picker-list"></div></div>';document.body.append(modal);modal.querySelector('.live-guest-picker-close').addEventListener('click',()=>modal.remove());}
    const list=modal.querySelector('.live-guest-picker-list');list.replaceChildren();
    const guests=[...grid.querySelectorAll('.live-video-tile.remote')].filter(tile=>tile.dataset.userId);
    if(!guests.length){const empty=document.createElement('p');empty.textContent='No guests are currently on screen.';list.append(empty);}
    guests.forEach(async(tile,index)=>{
      const row=document.createElement('button');row.type='button';row.className='live-guest-picker-row';
      let name=tile.querySelector('.live-video-label')?.textContent||('Guest '+(index+1)),avatarUrl=tile.dataset.avatarUrl||tile.dataset.profilePicture||'';
      try{if(state.db&&tile.dataset.userId){const profile=await state.db.from('joint_profiles').select('username,display_name,avatar_url').eq('id',tile.dataset.userId).maybeSingle();if(profile.data){name=profile.data.display_name||profile.data.username||name;avatarUrl=profile.data.avatar_url||avatarUrl;}}}catch(_){}
      const avatar=document.createElement('img');avatar.alt='';avatar.src=avatarUrl;avatar.onerror=()=>{avatar.style.display='none';};
      const label=document.createElement('span');label.innerHTML='<small>Guest '+(index+1)+'</small><strong>'+escapeHtml(name.replace(/^@/,''))+'</strong>';
      row.append(avatar,label);row.addEventListener('click',async()=>{row.disabled=true;try{await removeLiveGuest(tile.dataset.userId);modal.remove();}catch(error){show('live-engagement-notice',explainLiveError(error,'Could not remove guest.'),true);row.disabled=false;}});list.append(row);
    });modal.hidden=false;
  }
  function openCall(){ syncRemoveGuestVisibility();document.body.classList.add('joint-live-room-active');$('live-call-panel').hidden=false; }
  function setAwayOverlay(show,message){
    const overlay=$('live-away-overlay');if(!overlay)return;
    const grid=$('live-video-grid');
    // In a split host/guest stage, the away state belongs to one participant tile,
    // never to the shared stage overlay covering both live streams.
    if(grid&&grid.querySelectorAll('.live-video-tile').length>1){overlay.hidden=true;return;}
    $('live-away-message').textContent=message|| (state.role==='guest'?'The host will be back soon':'The guest will be back soon');
    overlay.hidden=!show;
  }
  function setParticipantAway(userId, away, role='guest'){
    const tile=[...($('live-video-grid')?.querySelectorAll('.live-video-tile')||[])].find(node=>node.dataset.userId===userId);
    if(!tile)return;
    let overlay=tile.querySelector('.joint-participant-away');
    if(away){
      if(!overlay){overlay=document.createElement('div');overlay.className='joint-participant-away';overlay.innerHTML='<span class="joint-away-orbit" aria-hidden="true"></span><strong>We’ll be right back…</strong><small>Waiting for '+(role==='host'?'the host':'the guest')+' to return</small>';tile.append(overlay);}
      tile.classList.add('is-away');
    }else{overlay?.remove();tile.classList.remove('is-away');}
  }
  async function announceAway(away){
    if(!state.channel||!state.role||state.role==='viewer')return;
    try{
      await state.channel.track({user_id:state.user.id,role:state.role,joined_at:new Date().toISOString(),away:!!away});
      await state.channel.send({type:'broadcast',event:'live-away',payload:{from:state.user.id,role:state.role,away:!!away}});
    }catch(error){console.warn('JOINT Live connection status update failed',error);}
  }

  function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function updateHostEngagementStats(){
    const wrap=$('live-host-engagement-stats'); if(!wrap)return;
    const reactions=wrap.querySelector('[data-host-reactions]');
    const gifts=wrap.querySelector('[data-host-gifts]');
    const diamonds=wrap.querySelector('[data-host-diamonds]');
    if(reactions)reactions.textContent=String(state.reactionCount);
    if(gifts)gifts.textContent=String(state.giftCount);
    if(diamonds)diamonds.textContent=jointCompactCount(state.giftDiamondTotal);
  }
  function updateStageLayout(){
    const grid=$('live-video-grid');if(!grid)return;
    let tiles=[...grid.querySelectorAll('.live-video-tile')];
    const hostId=String(state.session?.host_user_id||'');
    const hostTile=tiles.find(tile=>String(tile.dataset.userId||'')===hostId);
    if(hostTile&&grid.firstElementChild!==hostTile){grid.insertBefore(hostTile,grid.firstElementChild);tiles=[...grid.querySelectorAll('.live-video-tile')];}
    const two=tiles.length>1;
    // Keep the same split-stage classes and layout on host, guest and viewer devices.
    grid.classList.toggle('viewer-two-streams',two);
    grid.classList.toggle('live-two-participants',two);
    grid.classList.toggle('live-stage-three',tiles.length===3);
    grid.classList.toggle('live-stage-four',tiles.length>=4);
  }
  function updateStreamerOverlays(){
    const grid=$('live-video-grid');if(!grid)return;
    const viewers=Number((($('live-viewer-count')?.textContent||'').match(/\d+/)||['0'])[0]);
    for(const tile of grid.querySelectorAll('.live-video-tile')){
      let overlay=tile.querySelector('.live-streamer-support-overlay');
      if(!overlay){overlay=document.createElement('div');overlay.className='live-streamer-support-overlay';tile.append(overlay);}
      const ownerId=tile.dataset.userId||'';
      const events=state.eventCache||[];
      const received=events.filter(e=>e.kind==='gift'&&(e.recipient_user_id===ownerId||( !e.recipient_user_id && ownerId===state.session?.host_user_id)));
      const diamonds=received.reduce((n,e)=>n+Number(e.diamond_value||0),0);
      const reactions=events.filter(e=>e.kind==='reaction').length;
      overlay.textContent='🎁 '+received.length+'  ·  💎 '+jointCompactCount(diamonds)+'  ·  ✨ '+reactions+'  ·  👁 '+viewers;
    }
    updateStageLayout();
  }
  async function loadHostEngagementStats(){
    if(!state.db||!state.session)return;
    try{
      const {data,error}=await state.db.rpc('joint_live_get_engagement_totals',{p_session_id:state.session.id});
      if(error)throw error;
      state.eventCache=Array.isArray(data?.events)?data.events:[];
      state.reactionCount=state.eventCache.filter(e=>e.kind==='reaction').length;
      const gifts=state.eventCache.filter(e=>e.kind==='gift'&&(e.recipient_user_id===state.user.id||(!e.recipient_user_id&&state.user.id===state.session.host_user_id)));
      state.giftCount=gifts.length;state.giftDiamondTotal=gifts.reduce((n,e)=>n+Number(e.diamond_value||0),0);
      updateHostEngagementStats();updateStreamerOverlays();
    }catch(e){console.warn('Live engagement totals could not be loaded',e);}
  }
  function giftStyle(name){
    const n=String(name||'').toLowerCase();
    if(/christmas|winter|snow/.test(n))return 'snow';
    if(/valentine|rose|love/.test(n))return 'love';
    if(/easter|spring/.test(n))return 'spring';
    if(/birthday|cake/.test(n))return 'birthday';
    if(/confetti|party|dance/.test(n))return 'party';
    if(/firework|champagne|victory|trophy/.test(n))return 'fireworks';
    if(/dragon|phoenix|royal|throne/.test(n))return 'legendary';
    return 'cosmic';
  }
  function liveParticipantBadge(ownerId, isLocal=false, fallbackLabel=''){
    if(isLocal)return state.role==='guest'?'GUEST':'HOST';
    const hostId=String(state.session?.host_user_id||'');
    if(ownerId&&hostId)return String(ownerId)===hostId?'HOST':'GUEST';
    if(state.role==='guest')return 'HOST';
    if(state.role==='host')return 'GUEST';
    return /partner|guest/i.test(String(fallbackLabel))?'GUEST':'HOST';
  }
  function liveProfileName(profile, fallback){
    const meta=profile?.user_metadata||{};
    const value=profile?.display_name||profile?.full_name||profile?.username||profile?.name||
      meta.full_name||meta.name||meta.username||profile?.email?.split('@')[0]||fallback;
    return String(value||fallback||'JOINT member').trim();
  }
  async function resolveLiveIdentity(userId, role){
    const fallback=role==='host'?'JOINT Host':'JOINT Guest';
    if(!userId)return {id:'',role,name:fallback,avatar_url:''};

    // Always read the public JOINT profile, including for the signed-in host.
    // Supabase auth.user contains metadata but not necessarily the profile photo
    // saved in joint_profiles; using auth.user alone caused the host mirror to
    // fall back to a stale/default avatar while guest profile lookups worked.
    const authUser=String(userId)===String(state.user?.id)?state.user:null;
    let publicProfile=null;
    if(state.db){
      try{
        const {data,error}=await state.db.from('joint_profiles').select('*').eq('id',userId).maybeSingle();
        if(!error&&data)publicProfile=data;
      }catch(error){console.debug('Live idle identity profile unavailable',error);}
    }

    // Prefer the persisted JOINT profile fields, while retaining auth metadata
    // as a fallback for names and photos when a public-profile field is absent.
    const profile={
      ...(authUser||{}),
      ...(publicProfile||{}),
      user_metadata:authUser?.user_metadata||publicProfile?.user_metadata||{}
    };
    return {
      id:userId,role,
      name:liveProfileName(profile,fallback),
      avatar_url:commentAvatarFromProfile(profile,authUser)
    };
  }
  async function renderLiveIdleState(){
    const feed=$('live-activity-feed');
    if(!feed||feed.querySelector('.joint-live-activity-item'))return;
    let idle=feed.querySelector('.joint-live-idle');
    if(!idle){idle=document.createElement('div');idle.className='joint-live-idle';idle.setAttribute('aria-label','Live participants are live now');feed.append(idle);}
    feed.dataset.empty='true';
    if(idle.dataset.loading==='true')return;
    idle.dataset.loading='true';
    const hostId=String(state.session?.host_user_id||'');
    const tileIds=[...($('live-video-grid')?.querySelectorAll('.live-video-tile')||[])]
      .map(tile=>String(tile.dataset.userId||'')).filter(Boolean);
    let guestId=tileIds.find(id=>id!==hostId)||'';
    if(!guestId&&state.role==='guest'&&String(state.user?.id||'')!==hostId)guestId=String(state.user?.id||'');
    const identities=[];
    if(hostId)identities.push(await resolveLiveIdentity(hostId,'host'));
    else if(state.role==='host'&&state.user?.id)identities.push(await resolveLiveIdentity(state.user.id,'host'));
    const refreshedTileIds=[...($('live-video-grid')?.querySelectorAll('.live-video-tile')||[])]
      .map(tile=>String(tile.dataset.userId||'')).filter(Boolean);
    guestId=refreshedTileIds.find(id=>id!==hostId)||guestId;
    if(!guestId&&state.role==='guest'&&String(state.user?.id||'')!==hostId)guestId=String(state.user?.id||'');
    if(guestId)identities.push(await resolveLiveIdentity(guestId,'guest'));
    if(!identities.length&&state.user?.id&&state.role!=='viewer'){
      identities.push(await resolveLiveIdentity(state.user.id,state.role==='guest'?'guest':'host'));
    }
    if(!idle.isConnected||feed.querySelector('.joint-live-activity-item'))return;
    idle.replaceChildren();
    for(const person of identities){
      const row=document.createElement('div');row.className='joint-live-idle-person';
      const avatar=makeCommentAvatar({sender:person.name,avatar_url:person.avatar_url});
      avatar.classList.add('joint-live-idle-avatar');
      const copy=document.createElement('span');copy.className='joint-live-idle-copy';
      const name=document.createElement('strong');name.textContent=person.name+' is live now';
      const roleLabel=document.createElement('small');roleLabel.textContent=person.role;
      copy.append(name,roleLabel);row.append(avatar,copy);idle.append(row);
    }
    if(!identities.length){
      const text=document.createElement('strong');text.textContent='JOINT Live is now streaming';idle.append(text);
    }
    idle.dataset.loading='false';
  }
  function enqueueGiftShowcase(item){
    state.giftQueue=state.giftQueue||[];
    state.giftQueue.push(item);
    if(state.giftDisplayActive)return;
    const feed=$('live-activity-feed');if(!feed)return;
    const showNext=()=>{
      const next=state.giftQueue.shift();
      if(!next){state.giftDisplayActive=false;return;}
      state.giftDisplayActive=true;
      const card=document.createElement('div');card.className='joint-live-gift-showcase';card.setAttribute('role','status');
      const burst=document.createElement('div');burst.className='joint-live-gift-burst';burst.textContent=next.emoji||'🎁';
      const details=document.createElement('div');details.className='joint-live-gift-details';
      const title=document.createElement('strong');title.textContent=(next.sender||'A JOINT member')+' sent '+(next.gift_name||'a gift');
      const meta=document.createElement('small');meta.textContent=(Number(next.diamond_value||0)>0?jointCompactCount(next.diamond_value)+' Diamonds':'A gift for the live');
      details.append(title,meta);card.append(burst,details);feed.append(card);
      window.setTimeout(()=>{
        card.classList.add('is-leaving');
        window.setTimeout(()=>{card.remove();state.giftDisplayActive=false;showNext();},420);
      },4300);
    };
    showNext();
  }
  function renderGifterStrip(){
    const grid=$('live-video-grid');if(!grid)return;
    let strip=$('live-gifter-strip');
    if(!strip){strip=document.createElement('div');strip.id='live-gifter-strip';strip.className='live-gifter-strip';grid.append(strip);}
    strip.replaceChildren();
    const recent=(state.gifterCards||[]).slice(-2);
    if(!recent.length){strip.hidden=true;return;}
    strip.hidden=false;
    recent.forEach(item=>{
      const card=document.createElement('div');card.className='live-gifter-chip';
      const avatar=makeCommentAvatar({sender:item.sender,avatar_url:item.avatar_url});avatar.classList.add('live-gifter-avatar');
      const copy=document.createElement('span');copy.className='live-gifter-copy';
      const name=document.createElement('strong');name.textContent=item.sender||'JOINT member';
      const gift=document.createElement('small');gift.textContent=(item.emoji||'🎁')+' '+(item.gift_name||'Gift');
      copy.append(name,gift);card.append(avatar,copy);strip.append(card);
    });
  }
  function renderStageActivity(item){
    const feed=$('live-activity-feed');
    if(!feed)return;
    const row=document.createElement('div');
    row.className='joint-live-activity-item '+(item.kind==='comment'?'live-overlay-comment':'live-overlay-reaction');
    row.setAttribute('role','listitem');
    if(item.kind==='comment'){
      const avatar=makeCommentAvatar({sender:item.sender,avatar_url:item.avatar_url});
      avatar.classList.add('live-overlay-comment-avatar');
      const copy=document.createElement('span');
      copy.className='joint-live-stage-copy live-feed-copy';
      const name=document.createElement('strong');
      name.className='joint-live-stage-name live-comment-name';
      name.textContent=(item.sender||'JOINT member');
      const message=document.createElement('span');
      message.className='live-comment-text';
      message.textContent=String(item.text||'').slice(0,300);
      copy.append(name,message);
      row.append(avatar,copy);
    }else{
      const emoji=document.createElement('span');
      emoji.className='joint-live-stage-emoji live-feed-emoji';
      emoji.textContent=item.reaction||item.emoji||'✨';
      row.append(emoji);
    }
    feed.classList.add('has-live-activity');
    feed.querySelector('.joint-live-idle')?.remove();
    feed.append(row);

    const duration=7500,now=Date.now();
    let nextAt=Number(feed.dataset.nextFlowAt||0);
    if(!Number.isFinite(nextAt)||nextAt<now)nextAt=now;
    const delay=Math.max(0,nextAt-now);
    let travel=Math.max(0,feed.clientHeight-row.offsetHeight-8);
    // In the host's solo-stream view, shorten the activity's vertical path by 60px.
    const videoGrid=$('live-video-grid');
    const isSoloHost=!!(state.session&&state.user&&state.session.host_user_id===state.user.id&&videoGrid&&videoGrid.querySelectorAll('.live-video-tile').length===1);
    if(isSoloHost)travel=Math.max(0,travel-60);
    // Reaction lanes are assigned by arrival order: left, right, middle, then repeat.
    // Comments and gifts retain their straight upward path.
    if(item.kind==='reaction'){
      const reactionIndex=Number(feed.dataset.jointReactionArrivalIndex||0);
      const reactionLanes=[-90,90,0];
      row.style.setProperty('--joint-reaction-drift',reactionLanes[reactionIndex%reactionLanes.length]+'px');
      feed.dataset.jointReactionArrivalIndex=String(reactionIndex+1);
    }
    // Keep floating comments in a real arrival queue. The old 850–1500ms
    // cadence was much faster than the vertical travel time, so comments
    // entered the same lane before the previous one had cleared it.
    const interval=item.kind==='comment'
      ?Math.max(2600,Math.min(4200,Math.round((row.offsetHeight+38)*duration/Math.max(1,feed.clientHeight)+900)))
      :Math.max(1100,Math.min(1800,Math.round((row.offsetHeight+24)*duration/Math.max(1,feed.clientHeight)+220)));
    feed.dataset.nextFlowAt=String(now+delay+interval);
    row.style.setProperty('--joint-flow-distance',travel+'px');
    row.style.animationDelay=delay+'ms';
    row.style.animationDuration=duration+'ms';
    let finished=false;
    const finish=()=>{
      if(finished)return;finished=true;
      if(row.isConnected)row.remove();
      // Comment flow is dispatched by the queue timer; do not block later comments
      // until this one finishes, allowing several evenly spaced comments to float together.
      if(!feed.querySelector('.joint-live-activity-item')){
        feed.classList.remove('has-live-activity');
        delete feed.dataset.nextFlowAt;
        renderLiveIdleState();
      }
    };
    row.addEventListener('animationend',finish,{once:true});
    window.setTimeout(finish,delay+duration+600);
  }
  // FIFO conveyor: start comments at a steady interval while earlier comments
  // are still moving upward. Equal animation paths plus staggered starts preserve gaps.
  function showNextQueuedLiveComment(){
    if(state.activityCommentDispatchTimer)return;
    const next=state.activityCommentQueue?.shift();
    if(!next)return;
    renderStageActivity(next);
    state.activityCommentDispatchTimer=window.setTimeout(()=>{
      state.activityCommentDispatchTimer=null;
      showNextQueuedLiveComment();
    },1400);
  }
  function appendStageActivity(item){
    if(item?.kind==='comment'){
      state.activityCommentQueue=state.activityCommentQueue||[];
      state.activityCommentQueue.push(item);
      showNextQueuedLiveComment();
      return;
    }
    renderStageActivity(item);
  }
  function appendActivity(item, animate=true){
    const feed=$('live-activity-feed');if(!feed)return;
    if(item?.id&&state.eventCache.some(e=>e.id===item.id))return;
    const normalized={...item,kind:item?.kind||'reaction'};
    if(normalized.kind==='gift'){
      if(!normalized.animation_url){
        state.gifterCards=state.gifterCards||[];state.gifterCards.push(normalized);
        if(state.gifterCards.length>30)state.gifterCards=state.gifterCards.slice(-30);
        renderGifterStrip();enqueueGiftShowcase(normalized);
      }
      state.giftAnimationUntil=Date.now()+5200;
    }else{
      appendStageActivity(normalized);
    }
    if(normalized.kind==='gift'&&(normalized.recipient_user_id===state.user?.id||(!normalized.recipient_user_id&&state.user?.id===state.session?.host_user_id))){state.giftCount++;state.giftDiamondTotal+=Number(normalized.diamond_value||0);}
    else if(normalized.kind==='reaction')state.reactionCount++;
    if(normalized.id){if(!state.eventCache.some(e=>e.id===normalized.id))state.eventCache.push(normalized);}
    else state.eventCache.push({...normalized,_liveLocalKey:[normalized.kind,normalized.user_id,normalized.recipient_user_id,normalized.gift_name,normalized.diamond_value,Date.now()].join(':')});
    if(state.eventCache.length>500)state.eventCache=state.eventCache.slice(-500);
    updateHostEngagementStats();updateStreamerOverlays();state.activityCount++;
  }
  async function recordActivity(item){
    if(!state.db||!state.session||!state.user)throw new Error('Join a live room before reacting or sending a gift.');
    const profileName=state.user.user_metadata?.full_name||state.user.user_metadata?.name||state.user.email?.split('@')[0]||'JOINT member';
    let data;
    if(item.kind==='reaction'){
      const {data: saved,error}=await state.db.rpc('joint_live_record_reaction',{p_session_id:state.session.id,p_reaction:item.reaction||item.emoji||'✨'});
      if(error)throw new Error('Reaction could not be saved. Apply the JOINT Live reactions SQL migration. '+error.message);
      data=(saved&&saved.event)||saved;if(data?.ok===false)throw new Error(data.error||'Reaction was not saved.');
    }else{
      const payload={session_id:state.session.id,user_id:state.user.id,kind:item.kind,reaction:item.reaction||null,gift_name:item.gift_name||null,gift_emoji:item.emoji||null,diamond_value:item.diamond_value||0,recipient_user_id:item.recipient_user_id||null};
      const {data:saved,error}=await state.db.from('joint_live_events').insert(payload).select('id,kind,reaction,gift_name,gift_emoji,diamond_value,recipient_user_id,created_at').single();
      if(error)throw new Error('Could not save live activity. '+error.message);data=saved;
    }
    const identity=await hydrateCommentProfile({from:state.user.id,sender:profileName});
    const event={...(data||{}),kind:item.kind,emoji:item.emoji||data?.gift_emoji||item.reaction,sender:profileName,user_id:state.user.id,avatar_url:identity.avatar_url||commentAvatarFromProfile(null,state.user)};
    appendActivity(event);
    if(state.channel)await state.channel.send({type:'broadcast',event:'live-activity',payload:{...event,from:state.user.id}});
    show('live-engagement-notice',item.kind==='gift'?'Gift recorded in this live session.':'Reaction recorded in this live session.');
  }
  async function loadRecaps(){
    const list=$('live-recap-list');if(!list)return;
    try{
      await init();
      const {data: sessions,error}=await state.db.from('joint_live_sessions').select('id,title,description,status,started_at,ended_at,host_user_id,room_code').eq('status','ended').order('ended_at',{ascending:false}).limit(30);
      if(error)throw error;
      const own=(sessions||[]).filter(s=>s.host_user_id===state.user.id);
      if(!own.length){list.innerHTML='<div class="live-summary-empty"><div class="live-icon" aria-hidden="true">▤</div><div><strong>No completed live recaps yet</strong><p>After you end a live session, its recap and engagement totals will appear here.</p></div></div>';return;}
      list.replaceChildren();
      for(const session of own){
        const {data: events}=await state.db.from('joint_live_events').select('kind,diamond_value').eq('session_id',session.id);
        const all=events||[], gifts=all.filter(e=>e.kind==='gift'), reactions=all.filter(e=>e.kind==='reaction');
        const duration=session.started_at&&session.ended_at?Math.max(0,Math.round((new Date(session.ended_at)-new Date(session.started_at))/60000)):0;
        const card=document.createElement('article');card.className='live-recap-item';
        const title=document.createElement('strong');title.textContent=session.title||'JOINT Live session';
        const desc=document.createElement('p');desc.textContent=(session.ended_at?new Date(session.ended_at).toLocaleString():'Completed session')+' · '+duration+' min';
        const stats=document.createElement('div');stats.className='live-recap-stats';
        [['🎁 '+gifts.length+' gifts'],['✨ '+reactions.length+' reactions'],['🎁 '+gifts.reduce((n,e)=>n+Number(e.diamond_value||0),0)+' gift-value points']].forEach(([t])=>{const span=document.createElement('span');span.textContent=t;stats.append(span);});
        card.append(title,desc,stats);list.append(card);
      }
    }catch(err){console.warn('JOINT Live recaps unavailable',err);list.innerHTML='<div class="live-summary-empty"><div class="live-icon" aria-hidden="true">▤</div><div><strong>Live recaps need database setup</strong><p>Apply the updated JOINT Live SQL migration to store session activity and summaries.</p></div></div>';}
  }
  function addVideo(id,label,stream,muted=false){
    const wrap=document.createElement('div'); wrap.className='live-video-tile'+(label==='You'?' local':'');if(label==='You'&&state.user)wrap.dataset.userId=state.user.id;
    const video=document.createElement('video'); video.autoplay=true; video.playsInline=true; video.muted=muted; video.srcObject=stream;
    const tag=document.createElement('span'); tag.className='live-video-label joint-live-role-label'; tag.textContent=liveParticipantBadge(state.user?.id,true,label);
    if(label==='You'&&state.role)wrap.dataset.liveRole=state.role;
    wrap.append(video,tag); $(id).appendChild(wrap); attachPauseControl(wrap,label==='You'); if(label==='You'&&state.pausedByMe)setPausedOverlay(wrap,true,state.role); addFollowPrompt(wrap); renderLiveIdleState(); return video;
  }
  async function startMediaOnce(options={}){
    if(!navigator.mediaDevices?.getUserMedia) throw new Error('Camera and microphone access requires HTTPS and a supported browser.');
    const existing=state.localStream;
    const existingTracks=existing?.getTracks?.()||[];
    const existingHealthy=existingTracks.some(t=>t.kind==='video'&&t.readyState==='live')&&existingTracks.some(t=>t.kind==='audio'&&t.readyState==='live');
    if(!options.replaceExisting&&existingHealthy){ensureLocalPreview(existing);return existing;}
    const previous=state.localStream;
    // Stop the old capture before opening another one. This avoids overlapping
    // Android camera/microphone capture sessions during a foreground recovery.
    if(previous){previous.getTracks().forEach(track=>{try{track.stop();}catch(_){}});state.localStream=null;}
    const facing=state.cameraFacing||'user';
    const freshStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:720}},audio:true});
    state.localStream=freshStream;
    if(state.pausedByMe)freshStream.getTracks().forEach(track=>{track.enabled=false;});
    const grid=$('live-video-grid');
    if(grid){
      grid.querySelectorAll('audio[data-live-remote-audio]').forEach(audio=>{audio.pause();audio.srcObject=null;audio.remove();});
      grid.querySelectorAll('.live-video-tile.remote').forEach(tile=>tile.remove());
      grid.querySelectorAll('.live-video-tile.local').forEach(tile=>tile.remove());
      const preview=addVideo('live-video-grid','You',state.localStream,true);
      try{await preview.play();}catch(playError){console.warn('Live camera preview needs a user gesture to play',playError);}
    }
    return freshStream;
  }
  async function startMedia(options={}){
    if(state.mediaStartPromise)return state.mediaStartPromise;
    state.mediaStartPromise=startMediaOnce(options).finally(()=>{state.mediaStartPromise=null;});
    return state.mediaStartPromise;
  }

  async function resumeHostMediaAfterReturn(){
    if(state.role!=='host'||!state.session||!state.user||state.isRestoringHost||!state.hostTabOwner)return;
    if(state.foregroundRecoveryPromise)return state.foregroundRecoveryPromise;
    const now=Date.now();
    if(now-state.lastForegroundRecoveryAt<2500)return;
    state.lastForegroundRecoveryAt=now;
    state.foregroundRecoveryPromise=(async()=>{
      const stream=state.localStream;
      const videoTrack=stream?.getVideoTracks?.()[0];
      const audioTrack=stream?.getAudioTracks?.()[0];
      const peer=state.sfuPeer;
      const tracksHealthy=!!videoTrack&&videoTrack.readyState==='live'&&(state.pausedByMe||videoTrack.enabled)&&
        !!audioTrack&&audioTrack.readyState==='live'&&(state.pausedByMe||audioTrack.enabled);
      const peerHealthy=!!peer&&peer.connectionState==='connected'&&peer.iceConnectionState!=='failed';
      if(peerHealthy&&tracksHealthy){ensureLocalPreview(stream);return;}
      setStatus('Welcome back. Restoring your existing live connection…');
      // Close the previous Cloudflare publication before replacing the peer.
      // The Edge Function resolves the user's stored SFU connection, so this
      // also cleans up a publisher left behind by a suspended Android tab.
      try{if(state.sfuSessionId)await closeSfuConnection();}catch(closeError){console.warn('Could not close the previous JOINT Live SFU connection before recovery',closeError);}
      try{peer?.close();}catch(_){}
      state.sfuPeer=null;state.sfuSessionId=null;state.localVideoSender=null;
      state.sfuSubscribedPublishers.clear();state.sfuSubscribePending.clear();
      // Reuse healthy camera/microphone tracks. Only ask Android for a new
      // capture when the existing tracks have actually ended or been disabled.
      if(tracksHealthy)ensureLocalPreview(stream);
      else await startMedia({replaceExisting:true});
      await publishToSfu();
      await subscribeToSfuPublishers();
      if(state.channel)await state.channel.send({type:'broadcast',event:'live-publisher-ready',payload:{user_id:state.user.id,from:state.user.id,media_restarted_at:Date.now()}});
      setStatus('Your existing live is restored. Continue streaming or end it when finished.');
    })().catch(error=>{
      console.warn('JOINT Live camera/video resume failed',error);
      setStatus('Your live session is still active, but video could not resume: '+(error?.message||'Check camera permission and network, then return to Live.'),true);
    }).finally(()=>{state.foregroundRecoveryPromise=null;});
    return state.foregroundRecoveryPromise;
  }

  async function switchLiveCamera(){
    if(!state.localStream||!['host','guest'].includes(state.role))return;
    const current=state.localStream.getVideoTracks()[0];
    if(!current){show('live-engagement-notice','No active camera track is available.',true);return;}
    const button=$('live-viewer-count');
    if(button)button.disabled=true;
    let replacementStream=null;
    try{
      const devices=await navigator.mediaDevices.enumerateDevices();
      const cameras=devices.filter(device=>device.kind==='videoinput');
      const currentId=current.getSettings?.().deviceId||'';
      const currentDevice=cameras.find(device=>device.deviceId===currentId);
      const currentLabel=(currentDevice?.label||'').toLowerCase();
      const wantsRear=state.cameraFacing!=='environment';
      const rear=cameras.find(device=>/back|rear|environment|world/.test((device.label||'').toLowerCase()));
      const front=cameras.find(device=>/front|user|facetime|selfie/.test((device.label||'').toLowerCase()));
      let target=null;
      if(wantsRear)target=rear&&rear.deviceId!==currentId?rear:null;
      else target=front&&front.deviceId!==currentId?front:null;
      if(!target)target=cameras.find(device=>device.deviceId&&device.deviceId!==currentId)||null;

      if(target?.deviceId){
        replacementStream=await navigator.mediaDevices.getUserMedia({
          video:{deviceId:{exact:target.deviceId},width:{ideal:1280},height:{ideal:720}},
          audio:false
        });
      }else{
        const nextFacing=wantsRear?'environment':'user';
        try{
          replacementStream=await navigator.mediaDevices.getUserMedia({
            video:{facingMode:{exact:nextFacing},width:{ideal:1280},height:{ideal:720}},
            audio:false
          });
        }catch(exactError){
          replacementStream=await navigator.mediaDevices.getUserMedia({
            video:{facingMode:{ideal:nextFacing},width:{ideal:1280},height:{ideal:720}},
            audio:false
          });
        }
      }
      const replacement=replacementStream?.getVideoTracks()[0];
      if(!replacement)throw new Error('The selected camera is unavailable. Check camera permission and try again.');

      const sender=state.localVideoSender||state.sfuPeer?.getSenders().find(item=>item.track?.kind==='video');
      if(!sender)throw new Error('The live video publishing connection is not ready. Please try again in a moment.');
      await sender.replaceTrack(replacement);

      state.localStream.removeTrack(current);
      state.localStream.addTrack(replacement);
      const localVideo=$('live-video-grid')?.querySelector('.live-video-tile.local video');
      if(localVideo){
        localVideo.srcObject=state.localStream;
        try{await localVideo.play();}catch(playError){console.warn('Local preview autoplay was blocked',playError);}
      }
      current.stop();
      const newLabel=(replacement.getSettings?.().facingMode||target?.label||'').toLowerCase();
      state.cameraFacing=/environment|back|rear|world/.test(newLabel)?'environment':
        /user|front|facetime|selfie/.test(newLabel)?'user':(wantsRear?'environment':'user');
      if(button){
        button.title=state.cameraFacing==='environment'?'Using back camera · tap to switch to front':'Using front camera · tap to switch to back';
        button.setAttribute('aria-label',button.title);
      }
      show('live-engagement-notice',state.cameraFacing==='environment'?'Back camera enabled.':'Front camera enabled.');
    }catch(error){
      replacementStream?.getTracks().forEach(track=>track.stop());
      console.warn('JOINT Live camera switch failed',error);
      show('live-engagement-notice',error?.message||'Could not switch camera. Check camera permissions and try again.',true);
    }finally{if(button)button.disabled=!(state.role==='host'||state.role==='guest');}
  }
  async function sfuCall(action, extra={}){
    const {data:{session}}=await state.db.auth.getSession();
    if(!session?.access_token)throw new Error('Your JOINT sign-in expired. Please sign in again.');
    const {data,error}=await state.db.functions.invoke('joint-live-sfu',{body:{action,live_session_id:state.session?.id,room_code:state.session?.room_code,...extra}});
    if(error){
      // Supabase's generic "non-2xx" message hides the actual Edge Function
      // response. Surface the server's safe JSON error so a guest knows whether
      // the failure is authorization, TURN, participant state, or Cloudflare.
      let detail=error.message||'JOINT Live SFU request failed.';
      try{
        const response=error.context?.clone?error.context.clone():error.context;
        const payload=response?.json?await response.json():null;
        if(payload?.error||payload?.message)detail=payload.error||payload.message;
        if(response?.status)detail+=' (HTTP '+response.status+')';
      }catch(_){ }
      throw new Error(detail);
    }
    if(!data||data.ok===false)throw new Error(data?.error||data?.errorDescription||'JOINT Live SFU request failed.');
    return data;
  }
  function waitForIce(pc, timeout=10000){
    if(pc.iceGatheringState==='complete')return Promise.resolve();
    return new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();};const check=()=>{if(pc.iceGatheringState==='complete')finish();};const timer=setTimeout(finish,timeout);pc.addEventListener('icegatheringstatechange',check);});
  }
  function waitForPeerConnected(pc,timeout=18000){
    if(pc.connectionState==='connected'||pc.iceConnectionState==='connected'||pc.iceConnectionState==='completed')return Promise.resolve();
    if(pc.connectionState==='failed'||pc.iceConnectionState==='failed')return Promise.reject(new Error('WebRTC could not establish a media route. Check your internet connection and Cloudflare TURN configuration.'));
    return new Promise((resolve,reject)=>{
      let done=false;
      const cleanup=()=>{clearTimeout(timer);pc.removeEventListener('connectionstatechange',check);pc.removeEventListener('iceconnectionstatechange',check);};
      const finish=(error)=>{if(done)return;done=true;cleanup();error?reject(error):resolve();};
      const check=()=>{
        if(pc.connectionState==='connected'||pc.iceConnectionState==='connected'||pc.iceConnectionState==='completed')finish();
        else if(pc.connectionState==='failed'||pc.iceConnectionState==='failed')finish(new Error('WebRTC connection failed (connection: '+pc.connectionState+', ICE: '+pc.iceConnectionState+'). Check mobile data/Wi-Fi and TURN connectivity.'));
      };
      const timer=setTimeout(()=>finish(new Error('The camera and microphone are enabled, but Cloudflare media transport did not connect within 18 seconds (connection: '+pc.connectionState+', ICE: '+pc.iceConnectionState+'). Configure Cloudflare TURN credentials and try again.')),timeout);
      pc.addEventListener('connectionstatechange',check);
      pc.addEventListener('iceconnectionstatechange',check);
      check();
    });
  }
  async function resumeLivePlaybackFromGesture(){
    const grid=$('live-video-grid');
    if(!grid)return;
    const media=[...grid.querySelectorAll('video,audio[data-live-remote-audio]')];
    for(const element of media){
      if(element instanceof HTMLVideoElement&&element.muted)continue;
      try{await element.play();}catch(error){console.debug('Live playback still waiting for browser permission',error?.message||error);}
    }
  }
  $('live-video-grid')?.addEventListener('click',()=>{resumeLivePlaybackFromGesture();});
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)resumeLivePlaybackFromGesture();
  });

  function attachRemoteTrack(event, label='Live host', publisherId=null){
    const grid=$('live-video-grid');
    if(!grid||!event.track)return;
    const pendingPublishers=[...(state.sfuSubscribePending||[])];
    const ownerId=publisherId||state.remotePublisherInProgress||(pendingPublishers.length===1?pendingPublishers[0]:'');
    // Reuse one hidden audio element per publisher. A replacement audio track
    // must replace the old source, never create another media element.
    if(event.track.kind==='audio'){
      let audio=[...grid.querySelectorAll('audio[data-live-remote-audio]')].find(a=>(ownerId&&a.dataset.userId===ownerId)||a.dataset.trackId===event.track.id);
      if(!audio){audio=document.createElement('audio');audio.autoplay=true;audio.playsInline=true;audio.dataset.liveRemoteAudio='1';audio.style.display='none';grid.append(audio);}
      audio.dataset.trackId=event.track.id;if(ownerId)audio.dataset.userId=ownerId;
      audio.srcObject=new MediaStream([event.track]);audio.play().catch(()=>{});return;
    }
    if(event.track.kind!=='video')return;
    const stream=event.streams?.[0] || new MediaStream([event.track]);
    const streamKey=stream.id || event.track.id;
    // Track IDs and MediaStream IDs change after reconnects. The publisher's
    // JOINT user ID is the stable identity, so it takes precedence for dedupe.
    const remoteTiles=[...grid.querySelectorAll('.live-video-tile.remote')];
    // Never let a shared/reused MediaStream ID cause one publisher's video
    // to overwrite another publisher's tile. A known JOINT user ID wins.
    let tile=ownerId
      ?remoteTiles.find(node=>String(node.dataset.userId||'')===String(ownerId))
      :remoteTiles.find(node=>node.dataset.trackId===event.track.id);
    if(!tile){
      tile=document.createElement('div');tile.className='live-video-tile remote';
      const v=document.createElement('video');v.autoplay=true;v.playsInline=true;v.controls=false;v.muted=false;
      const tag=document.createElement('span');tag.className='live-video-label joint-live-role-label';tag.textContent=liveParticipantBadge(ownerId,false,label);
      tile.append(v,tag);grid.append(tile);
    }
    tile.dataset.streamKey=streamKey;tile.dataset.trackId=event.track.id;if(ownerId)tile.dataset.userId=ownerId;
    const roleTag=tile.querySelector('.live-video-label');if(roleTag){roleTag.classList.add('joint-live-role-label');roleTag.textContent=liveParticipantBadge(ownerId,false,label);} addFollowPrompt(tile);
    const pausedState=ownerId?state.pausedParticipants.get(ownerId):null;
    if(pausedState){tile.dataset.liveRole=pausedState.role||'host';setPausedOverlay(tile,!!pausedState.paused,pausedState.role||'host');}
    const video=tile.querySelector('video');
    if(video.srcObject!==stream)video.srcObject=stream;
    const panel=$('live-call-panel');
    if(state.role==='viewer')panel?.classList.add('viewer-mode');else panel?.classList.remove('viewer-mode');
    const viewerReactionRow=$('live-reaction-options');if(viewerReactionRow)viewerReactionRow.hidden=state.role!=='viewer';
    updateStageLayout();updateStreamerOverlays();renderLiveIdleState();
    video.play().catch(()=>setStatus('Live is connected. Tap the video to start playback if your browser blocks autoplay.'));
  }
  async function createSfuConnection(role){
    state.sfuRole=role;
    const created=await sfuCall('create-session');state.sfuSessionId=created.session_id;
    const iceServers=Array.isArray(created.iceServers)&&created.iceServers.length
      ?created.iceServers:[{urls:'stun:stun.cloudflare.com:3478'}];
    if(!iceServers.some(server=>(Array.isArray(server.urls)?server.urls:[server.urls]).some(url=>String(url||'').startsWith('turn')))){
      console.warn('JOINT Live is using STUN only. Configure Cloudflare TURN secrets for reliable mobile-network connectivity.');
    }
    const pc=new RTCPeerConnection({iceServers});
    state.sfuPeer=pc;
    pc.ontrack=e=>attachRemoteTrack(e,role==='viewer'?'Live stream':'Live partner',state.remotePublisherInProgress);
    pc.onconnectionstatechange=()=>{
      const status=({connected:'Connected — live video is running.',connecting:'Connecting live video…',disconnected:'Video connection interrupted. Waiting to reconnect…',failed:'Connection failed. Check mobile data/Wi-Fi and retry the live stream.',closed:'Live connection ended.'})[pc.connectionState]||'Setting up live connection…';
      setStatus(status,pc.connectionState==='failed');
    };
    return pc;
  }
  async function publishToSfuNow(){
    if(!state.localStream||!state.localStream.getTracks().some(track=>track.readyState==='live')){
      await startMedia({replaceExisting:true});
    }
    const liveTracks=state.localStream.getTracks().filter(track=>track.readyState==='live');
    if(!liveTracks.some(track=>track.kind==='video'))throw new Error('Your camera is not producing a live video track. Allow camera access and try again.');
    if(!liveTracks.some(track=>track.kind==='audio'))throw new Error('Your microphone is not producing a live audio track. Allow microphone access and try again.');
    const pc=await createSfuConnection(state.role==='host'?'host':'guest');
    const tracks=[];
    for(const track of liveTracks){
      const transceiver=pc.addTransceiver(track,{direction:'sendonly',streams:[state.localStream]});
      if(track.kind==='video')state.localVideoSender=transceiver.sender;
      tracks.push({location:'local',mid:transceiver.mid,trackName:track.kind==='audio'?'microphone':'camera'});
    }
    const offer=await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIce(pc);
    // RTCSessionDescription is a browser object; explicitly copy its fields
    // into a plain JSON object before sending through Supabase Functions.
    // This prevents browsers/WebViews from serializing it as an empty object.
    const localDescription=pc.localDescription;
    if(!localDescription||localDescription.type!=='offer'||typeof localDescription.sdp!=='string'||!localDescription.sdp.trim()){
      throw new Error('Your browser did not create a valid WebRTC offer. Close the join screen and try again.');
    }
    const localTracks=pc.getTransceivers()
      .filter(t=>t.sender?.track&&t.sender.track.readyState==='live')
      .map(t=>({location:'local',mid:t.mid==null?'':String(t.mid),trackName:t.sender.track.kind==='audio'?'microphone':t.sender.track.kind==='video'?'camera':'screen'}));
    if(!localTracks.length||localTracks.length>4||localTracks.some(t=>!/^\d{1,3}$/.test(t.mid))){
      throw new Error('Your camera/microphone tracks are not ready for the live connection. Please allow both permissions and retry.');
    }
    const published=await sfuCall('publish',{session_description:{type:localDescription.type,sdp:localDescription.sdp},tracks:localTracks});
    if(!published.sessionDescription)throw new Error('Cloudflare did not return a publishing answer.');
    const failed=(published.tracks||[]).filter(track=>track.errorCode||track.error);
    if(failed.length)throw new Error('Cloudflare could not publish '+failed.map(track=>track.trackName||'a media track').join(' and ')+'. Please retry the camera and microphone connection.');
    await pc.setRemoteDescription(published.sessionDescription);
    await waitForPeerConnected(pc);
    return pc;
  }
  function publishToSfu(){return enqueueSfuMutation(publishToSfuNow);}
  async function subscribeToSfuPublishersNow(requestedIds=null){
    const run=async()=>{
      let pc=state.sfuPeer;
      if(!pc)pc=await createSfuConnection(state.role==='viewer'?'viewer':state.role);
      let ids=requestedIds;
      if(!ids){
        const participants=await state.db.from('joint_live_participants').select('user_id,role,status').eq('session_id',state.session.id).eq('status','connected').in('role',['host','guest']);
        if(participants.error)throw participants.error;
        ids=[...new Set([state.session.host_user_id,...(participants.data||[]).map(p=>p.user_id)])];
      }
      const publishers=ids.filter(id=>id&&id!==state.user.id&&!state.sfuSubscribedPublishers.has(id)&&!state.sfuSubscribePending.has(id));
      let subscribed=false;
      for(const publisher_user_id of publishers){
        state.sfuSubscribePending.add(publisher_user_id);
        state.remotePublisherInProgress=publisher_user_id;
        try{
          await waitForSignalingStable(pc);
          let result;
          try{result=await sfuCall('subscribe',{publisher_user_id});}
          catch(err){if(/not published|has not published|preparing|Create your Cloudflare/i.test(err.message))continue;throw err;}
          const needsRenegotiation=result.requiresImmediateRenegotiation===true||result.sessionDescription?.type==='offer';
          if(!needsRenegotiation)continue;
          if(!result.sessionDescription||result.sessionDescription.type!=='offer')throw new Error('Cloudflare requested WebRTC renegotiation but did not return a valid offer.');
          await waitForSignalingStable(pc);
          await pc.setRemoteDescription(result.sessionDescription);
          const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await waitForIce(pc);
          if(!pc.localDescription||pc.localDescription.type!=='answer'||!pc.localDescription.sdp)throw new Error('The browser did not produce a valid answer for the live guest connection.');
          // The next SFU mutation must not start until Cloudflare accepts this answer.
          await sfuCall('renegotiate',{session_description:{type:'answer',sdp:pc.localDescription.sdp}});
          await waitForSignalingStable(pc);
          await waitForPeerConnected(pc);
          state.sfuSubscribedPublishers.add(publisher_user_id);subscribed=true;
        }finally{state.sfuSubscribePending.delete(publisher_user_id);}
      }
      state.remotePublisherInProgress=null;
      if(!subscribed&&state.role==='viewer'&&!state.sfuSubscribedPublishers.size)throw new Error('The host is preparing the stream. Please try joining again in a few seconds.');
    };
    return run();
  }
  function subscribeToSfuPublishers(requestedIds=null){return enqueueSfuMutation(()=>subscribeToSfuPublishersNow(requestedIds));}
  function startPublisherDiscovery(){
    if(state.publisherPollTimer)clearInterval(state.publisherPollTimer);
    // Broadcast notifications are fast, while this small poll covers mobile reconnects
    // and a guest who publishes just before a viewer's channel finishes subscribing.
    state.publisherPollTimer=setInterval(()=>{
      if(!state.session||!state.sfuPeer)return;
      subscribeToSfuPublishers().catch(err=>console.debug('Waiting for live publisher',err?.message||err));
    },3000);
  }
  function renderCallRequests(){
    const panel=$('live-callers-panel'),list=$('live-callers-list'),count=$('live-callers-count');
    if(count)count.textContent=String(state.callRequests.length);
    if(!panel||!list)return;
    list.replaceChildren();
    if(!state.callRequests.length){const empty=document.createElement('p');empty.textContent='No callers waiting.';list.append(empty);return;}
    state.callRequests.forEach(request=>{
      const row=document.createElement('div');row.className='live-caller-row';
      const avatar=makeCommentAvatar({sender:request.username,avatar_url:request.avatar_url});avatar.classList.add('live-caller-avatar');
      const label=document.createElement('span');label.className='live-caller-name';label.textContent='@'+String(request.username||'JOINT member').replace(/^@/,'');
      const accept=document.createElement('button');accept.type='button';accept.textContent='Accept';
      accept.addEventListener('click',async()=>{
        if(!state.channel||state.role!=='host')return;
        accept.disabled=true;
        try{await state.channel.send({type:'broadcast',event:'live-call-accepted',payload:{to:request.user_id,from:state.user.id}});state.callRequests=state.callRequests.filter(x=>x.user_id!==request.user_id);renderCallRequests();panel.hidden=true;}
        catch(error){show('live-engagement-notice','Could not accept this caller. Try again.',true);}
        finally{accept.disabled=false;}
      });
      row.append(avatar,label,accept);list.append(row);
    });
  }
  async function setupEngagementChannel(){
    if(!state.session||!state.db)return;
    try{if(state.channel)await state.db.removeChannel(state.channel);}catch(_){}
    state.channel=state.db.channel('joint-live-engagement-'+state.session.id,{config:{broadcast:{self:false},presence:{key:state.user.id}}});
    startLiveFollowPromptCycle();
    renderLiveIdleState();
    state.channel.on('broadcast',{event:'live-activity'},async({payload})=>{if(payload&&payload.from!==state.user.id){const enriched=await hydrateCommentProfile(payload);appendActivity(enriched);}});
    state.channel.on('broadcast',{event:'live-comment'},async({payload})=>{if(payload&&payload.from!==state.user.id){const enriched=await hydrateCommentProfile({...payload,kind:'comment'});appendActivity(enriched);}});
    state.channel.on('broadcast',{event:'live-paid-animation'},({payload})=>{if(payload?.animation_url)playLivePaidAnimation(payload)});
    state.channel.on('broadcast',{event:'live-call-request'},async({payload})=>{if(state.role!=='host'||!payload?.from||payload.from===state.user.id)return;const enriched=await hydrateCommentProfile({from:payload.from,sender:payload.username||'JOINT member',avatar_url:payload.avatar_url||''});const request={user_id:payload.from,username:payload.username||'JOINT member',avatar_url:enriched.avatar_url||''};if(!state.callRequests.some(x=>x.user_id===request.user_id))state.callRequests.push(request);renderCallRequests();});
    state.channel.on('broadcast',{event:'live-call-accepted'},async({payload})=>{if(!payload||payload.to!==state.user.id||state.role!=='viewer')return;const sessionId=state.session?.id;if(!sessionId)return;try{await cleanup(false);state.targetSessionId=sessionId;await join('guest');show('live-engagement-notice','The host accepted your call. You are joining the live screen.');}catch(error){show('live-engagement-notice',explainLiveError(error,'Could not join the live screen.'),true);}});
    state.channel.on('broadcast',{event:'live-guest-removed'},({payload})=>{
      if(payload?.from===state.user.id)return;
      const removedId=payload?.user_id;
      if(removedId){
        const grid=$('live-video-grid');
        grid?.querySelectorAll('.live-video-tile.remote').forEach(tile=>{if(tile.dataset.userId===removedId)tile.remove();});
        grid?.querySelectorAll('audio[data-live-remote-audio]').forEach(audio=>{if(audio.dataset.userId===removedId){audio.pause();audio.srcObject=null;audio.remove();}});
        state.sfuSubscribedPublishers?.delete(removedId);state.sfuSubscribePending?.delete(removedId);
        updateStreamerOverlays();
        renderLiveIdleState();
      }
      if(state.role==='guest'){
        setAwayOverlay(true,'The host has removed you from this live');
        setTimeout(()=>cleanup(false),900);
      }
    });
    state.channel.on('broadcast',{event:'live-participant-left'},({payload})=>{
      const id=payload?.user_id;if(!id||id===state.user.id)return;
      const grid=$('live-video-grid');if(!grid)return;
      grid.querySelectorAll('.live-video-tile.remote').forEach(tile=>{if(tile.dataset.userId===id)tile.remove();});
      grid.querySelectorAll('audio[data-live-remote-audio]').forEach(audio=>{if(audio.dataset.userId===id){audio.pause();audio.srcObject=null;audio.remove();}});
      state.sfuSubscribedPublishers?.delete(id);state.sfuSubscribePending?.delete(id);
      updateStreamerOverlays();renderLiveIdleState();
    });
    state.channel.on('broadcast',{event:'live-away'},({payload})=>{
      if(!payload||payload.from===state.user.id)return;
      setParticipantAway(payload.from,!!payload.away,payload.role||'guest');
      setAwayOverlay(false);
    });
    state.channel.on('broadcast',{event:'live-participant-paused'},({payload})=>{
      if(!payload?.from)return;
      state.pausedParticipants.set(String(payload.from),{paused:!!payload.paused,role:payload.role||'host'});
      if(payload.from===state.user.id)return;
      const tile=[...($('live-video-grid')?.querySelectorAll('.live-video-tile')||[])].find(node=>node.dataset.userId===payload.from);
      if(tile){tile.dataset.liveRole=payload.role||'host';setPausedOverlay(tile,!!payload.paused,payload.role||'host');}
    });
    state.channel.on('broadcast',{event:'live-publisher-ready'},({payload})=>{
      if(payload?.from===state.user.id||!payload?.user_id)return;
      const publisherId=payload.user_id;
      setParticipantAway(publisherId,false);
      if(!state.sfuSubscribedPublishers.has(publisherId)&&!state.sfuSubscribePending.has(publisherId)) subscribeToSfuPublishers([publisherId]).catch(e=>console.warn('Could not add/reconnect live partner video',e));
    });
    state.channel.on('postgres_changes',{event:'UPDATE',schema:'public',table:'joint_live_participants',filter:'session_id=eq.'+state.session.id},payload=>{
      const row=payload.new;
      if(row?.user_id===state.user.id&&row.status!=='connected'&&state.role!=='host'){
        setAwayOverlay(true,'The host has removed you from this live');
        setStatus('You have been removed from this live session.',true);
        setTimeout(()=>cleanup(false),900);
      }
    });
    state.channel.on('presence',{event:'leave'},({key,leftPresences})=>{
      const departed=(leftPresences||[]).map(entry=>entry?.user_id).filter(Boolean);
      departed.forEach(id=>{
        if(id===state.user.id)return;
        const grid=$('live-video-grid');if(!grid)return;
        grid.querySelectorAll('.live-video-tile.remote').forEach(tile=>{if(tile.dataset.userId===id)tile.remove();});
        grid.querySelectorAll('audio[data-live-remote-audio]').forEach(audio=>{if(audio.dataset.userId===id){audio.pause();audio.srcObject=null;audio.remove();}});
        state.sfuSubscribedPublishers?.delete(id);
        state.sfuSubscribePending?.delete(id);
        updateStreamerOverlays();renderLiveIdleState();
      });
    });
    state.channel.on('presence',{event:'sync'},()=>{
      const presence=state.channel.presenceState();
      const presenceEntries=Object.values(presence).flat().filter(Boolean);
      presenceEntries.forEach(entry=>{
        if(!entry?.user_id||!['host','guest'].includes(entry.role))return;
        const paused=!!entry.paused;state.pausedParticipants.set(String(entry.user_id),{paused,role:entry.role});
        if(entry.user_id!==state.user.id){const tile=[...($('live-video-grid')?.querySelectorAll('.live-video-tile')||[])].find(node=>node.dataset.userId===entry.user_id);if(tile){tile.dataset.liveRole=entry.role;setPausedOverlay(tile,paused,entry.role);}}
      });
      // A member may briefly have more than one presence meta while returning
      // from another tab/device. Count unique JOINT accounts, not tab instances.
      const uniquePresence=new Map();
      presenceEntries.forEach(entry=>{
        const key=String(entry.user_id||entry.presence_ref||'');
        if(key)uniquePresence.set(key,entry);
      });
      const count=uniquePresence.size;
      const other=presenceEntries.find(entry=>entry.user_id!==state.user.id&&entry.role!=='viewer');
      if(other?.user_id)setParticipantAway(other.user_id,!!other.away,other.role||'guest');
      setAwayOverlay(false);
      if(state.role==='host'){
        const guestEntry=presenceEntries.find(entry=>entry.role==='guest'&&entry.user_id!==state.user.id);
        const guestPresent=!!guestEntry;
        if(guestEntry){state.lastGuestUserId=guestEntry.user_id;setParticipantAway(guestEntry.user_id,!!guestEntry.away,'guest');}
        if(guestPresent){
          state.guestWasPresent=true;
          if(state.guestPresenceTimer){clearTimeout(state.guestPresenceTimer);state.guestPresenceTimer=null;}
        }else if(state.guestWasPresent){
          // Presence can briefly disappear while Android suspends/resumes the
          // guest PWA. Give it a grace period before removing the remote tile.
          if(!state.guestPresenceTimer)state.guestPresenceTimer=setTimeout(()=>{
            state.guestPresenceTimer=null;
            const latest=state.channel?.presenceState?.()||{};
            const stillPresent=Object.values(latest).flat().some(entry=>entry?.role==='guest'&&entry.user_id!==state.user.id);
            if(!stillPresent){
              // Missing realtime presence can mean navigation, background suspension,
              // or a network interruption. Preserve the guest tile and invitation.
              if(state.lastGuestUserId)setParticipantAway(state.lastGuestUserId,true,'guest');
              show('live-engagement-notice','Your guest is temporarily away or reconnecting. Their place is being held; use Remove guest only when you want to end their place and invite someone else.');
            }
          },12000);
        }else restoreHostSingleScreen();
      }
      const label=$('live-viewer-count');
      if(label){
        label.textContent='● LIVE · '+Math.max(0,count)+' viewers';
        const canSwitch=state.role==='host'||state.role==='guest';
        label.disabled=!canSwitch;
        label.title=canSwitch?(state.cameraFacing==='environment'?'Using back camera · tap to switch to front':'Using front camera · tap to switch to back'):'Viewer count';
        label.setAttribute('aria-label',canSwitch?'Live stream. '+Math.max(0,count)+' viewers. Switch between front and back camera.': 'Live stream. '+Math.max(0,count)+' viewers');
      }
      updateStreamerOverlays();
    });
    const status=await state.channel.subscribe(async (status)=>{if(status==='SUBSCRIBED'){try{await state.channel.track({user_id:state.user.id,role:state.role||'viewer',joined_at:new Date().toISOString(),paused:!!state.pausedByMe});}catch(e){console.warn('Live presence tracking unavailable',e);}startPublisherDiscovery();}});
  }
  function commentAvatarFromProfile(profile,user){
    const metadata=user?.user_metadata||{};
    return profile?.avatar_url||profile?.photo_url||profile?.profile_picture_url||
      profile?.profile_image_url||profile?.avatar||profile?.photo||profile?.profile_image||
      profile?.profile_picture||profile?.image_url||metadata.avatar_url||metadata.picture||
      metadata.profile_photo_url||metadata.photo_url||metadata.profile_picture_url||'';
  }
  async function hydrateCommentProfile(item){
    const enriched={...item};
    const userId=String(item?.from||item?.user_id||'');
    if(enriched.avatar_url)return enriched;
    if(!userId)return enriched;
    const cached=state.commentProfileCache.get(userId);
    if(cached!==undefined){enriched.avatar_url=cached;return enriched;}
    let avatar='';
    try{
      if(state.db){
        const {data,error}=await state.db.from('joint_profiles').select('*').eq('id',userId).maybeSingle();
        if(!error&&data)avatar=commentAvatarFromProfile(data,userId===state.user?.id?state.user:null);
      }
    }catch(error){console.warn('Could not load live commenter profile photo',error);}
    if(!avatar&&userId===state.user?.id)avatar=commentAvatarFromProfile(null,state.user);
    state.commentProfileCache.set(userId,avatar||'');
    enriched.avatar_url=avatar||'';
    return enriched;
  }
  function makeCommentAvatar(item){
    const avatar=document.createElement('img');
    avatar.className='live-comment-avatar';avatar.alt=(item.sender||'Commenter')+' profile photo';avatar.loading='lazy';
    const fallback=()=>{
      avatar.removeAttribute('src');
      avatar.classList.add('live-comment-avatar-fallback');
      avatar.alt=(item.sender||'Commenter')+' profile placeholder';
      avatar.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#7541b8"/><text x="20" y="26" text-anchor="middle" font-size="19" fill="white">'+String(item.sender||'J').trim().charAt(0).replace(/[<>&]/g,'')+'</text></svg>');
    };
    const url=String(item.avatar_url||'').trim();
    if(url && (/^https:\/\//i.test(url)||url.startsWith('/'))){
      avatar.src=url;avatar.referrerPolicy='no-referrer';avatar.onerror=fallback;
    }else fallback();
    return avatar;
  }
  function appendComment(item){
    const enriched={...item,kind:'comment'};
    appendActivity(enriched);
  }


  // Reuse the user's existing participation row when the database enforces one
  // participation row per user. This avoids duplicate-key failures on re-entry.
  async function claimLiveParticipant(sessionId, role){
    const existingResult=await state.db.from('joint_live_participants')
      .select('id,session_id,role,status')
      .eq('user_id',state.user.id)
      .limit(1)
      .maybeSingle();
    if(existingResult.error)throw existingResult.error;
    const existing=existingResult.data;
    if(!existing){
      const inserted=await state.db.from('joint_live_participants')
        .insert({session_id:sessionId,user_id:state.user.id,role,status:'connected',left_at:null})
        .select().single();
      if(inserted.error)throw inserted.error;
      return inserted.data;
    }
    if(existing.status==='connected'&&existing.session_id!==sessionId){
      const previous=await state.db.from('joint_live_sessions')
        .select('status').eq('id',existing.session_id).maybeSingle();
      if(previous.error)throw previous.error;
      if(previous.data?.status==='live'){
        throw new Error('You are already connected to another live session. Leave that live before joining this one.');
      }
    }
    const updated=await state.db.from('joint_live_participants')
      .update({session_id:sessionId,role,status:'connected',left_at:null})
      .eq('id',existing.id)
      .select().single();
    if(updated.error)throw updated.error;
    return updated.data;
  }
  async function restoreGuestSessionOnReturn(){
    if(!state.db||!state.user||state.session)return;
    // The participant row remains connected while a guest navigates away. This
    // is intentional: a page transition is not an explicit Leave or Remove.
    const own=await state.db.from('joint_live_participants')
      .select('id,session_id,user_id,role,status')
      .eq('user_id',state.user.id).eq('role','guest').eq('status','connected')
      .limit(1).maybeSingle();
    if(own.error)throw own.error;
    if(!own.data?.session_id)return;
    const found=await state.db.from('joint_live_sessions').select('*')
      .eq('id',own.data.session_id).eq('status','live').maybeSingle();
    if(found.error)throw found.error;
    if(!found.data)return;
    state.session=found.data;state.role='guest';state.lastGuestUserId=state.user.id;
    state.sfuSubscribedPublishers.clear();state.sfuSubscribePending.clear();state.eventCache=[];
    state.participant=await claimLiveParticipant(found.data.id,'guest');
    if($('live-viewer-count'))$('live-viewer-count').disabled=false;$('live-host-engagement-stats').hidden=false;
    $('live-engagement-panel').hidden=true;$('live-call-panel').classList.remove('viewer-mode');
    $('live-room-code-display').textContent=found.data.room_code||'';
    $('live-room-share').hidden=true;$('live-end-button').hidden=false;$('live-end-button').textContent='End live (guest)';$('live-remove-guest').hidden=true;
    openCall();setStatus('Restoring your place in the live session. Reconnecting camera and microphone…');
    try{
      await setupEngagementChannel();await startMedia();await publishToSfu();
      await subscribeToSfuPublishers([found.data.host_user_id]);
      await state.channel.send({type:'broadcast',event:'live-publisher-ready',payload:{user_id:state.user.id,from:state.user.id}});
      setStatus('You are back in the same live session. No new invitation code is needed.');
    }catch(error){
      console.warn('JOINT Live guest recovery could not reconnect media',error);
      setStatus('Your place in the live session was restored, but video could not reconnect. Check your connection and camera permission, then retry.',true);
    }
  }

  async function restoreHostSessionOnReturn(){
    if(state.restoreAttempted||!state.db||!state.user)return;
    state.restoreAttempted=true;
    // Only recover a live session owned by this signed-in host. Do not silently
    // rejoin a viewer/guest session or create a new live session.
    const active=await state.db.from('joint_live_sessions')
      .select('*').eq('host_user_id',state.user.id).eq('status','live')
      .order('started_at',{ascending:false}).limit(1).maybeSingle();
    if(active.error)throw active.error;
    if(!active.data)return;

    const session=active.data;
    if(!claimHostTabLock(session.id,true)){
      state.hostSessionInOtherTab=session;
      show('host-notice','Your live session could not be restored because another JOINT tab owns a different live session. Return to that session before starting another broadcast.',true);
      return;
    }
    state.session=session;
    state.role='host';
    state.guestWasPresent=false;
    state.sfuSubscribedPublishers.clear();state.sfuSubscribePending.clear();
    state.eventCache=[];
    state.reactionCount=0;state.giftCount=0;state.giftDiamondTotal=0;

    // Reactivate the existing host participation row (or create it if it is
    // genuinely missing) instead of inserting a duplicate participation.
    try{
      state.participant=await claimLiveParticipant(session.id,'host');
    }catch(error){
      state.session=null;state.role=null;releaseHostTabLock();
      throw new Error('Your previous JOINT Live session was found, but its host participation could not be restored: '+error.message);
    }

    if($('live-viewer-count'))$('live-viewer-count').disabled=false;
    $('live-host-engagement-stats').hidden=false;
    $('live-engagement-panel').hidden=true;
    $('live-call-panel').classList.remove('viewer-mode');
    $('live-room-code-display').textContent=session.room_code||'';
    $('live-room-share').hidden=false;
    $('live-room-code-wrap').hidden=true;
    $('live-add-guest').hidden=false;
    $('live-end-button').hidden=false;
    $('live-remove-guest').hidden=false;
    $('host-live').hidden=true;
    $('open-host-live').setAttribute('aria-expanded','false');
    openCall();
    setStatus('Restoring your existing live session. Reconnecting camera and microphone…');

    state.isRestoringHost=true;
    try{
      await setupEngagementChannel();
      await startMedia();
      await publishToSfu();
      await loadHostEngagementStats();
      if(state.channel)await state.channel.send({
        type:'broadcast',event:'live-publisher-ready',
        payload:{user_id:state.user.id,from:state.user.id,media_restarted_at:Date.now()}
      });
      await subscribeToSfuPublishers();
      setStatus('Your previous live session is back. You can continue streaming or end it here.');
    }catch(error){
      console.error('JOINT Live host recovery could not reconnect media',error);
      // Keep the existing session and its End Live controls visible even when
      // camera permission/network recovery fails. Never create a replacement session.
      setStatus('Your live session was restored, but video could not reconnect: '+(error?.message||'Check camera permission and network, then reload this page.'),true);
    }finally{state.isRestoringHost=false;}
  }

  function restoreHostSingleScreen(){
    const grid=$('live-video-grid');
    if(!grid)return;
    grid.querySelectorAll('.live-video-tile.remote').forEach(tile=>{
      tile.querySelector('video')?.srcObject?.getTracks?.().forEach(track=>track.stop());
      tile.remove();
    });
    grid.querySelectorAll('audio[data-live-remote-audio]').forEach(audio=>{
      audio.pause();audio.srcObject?.getTracks?.().forEach(track=>track.stop());audio.remove();
    });
    if(state.sfuSubscribedPublishers){
      state.sfuSubscribedPublishers.clear();state.sfuSubscribePending.clear();
    }
    updateStageLayout();
    updateStreamerOverlays();
  }

  async function refreshHostInviteCode(){
    if(state.role!=='host'||!state.session||state.rotatingInviteCode)return;
    state.rotatingInviteCode=true;
    try{
      const nextCode=randomCode();
      const result=await state.db.from('joint_live_sessions').update({room_code:nextCode})
        .eq('id',state.session.id).eq('host_user_id',state.user.id).eq('status','live')
        .select('room_code').single();
      if(result.error)throw result.error;
      state.session.room_code=result.data.room_code||nextCode;
      $('live-room-code-display').textContent=state.session.room_code;
      show('live-engagement-notice','Your guest has left. The invitation code has been refreshed; tap ＋ to reveal and share the new code.');
    }catch(error){
      console.warn('Could not refresh JOINT Live invitation code',error);
      show('live-engagement-notice','Your guest has left and the host screen is restored. The current invitation code remains active.',true);
    }finally{state.rotatingInviteCode=false;}
  }
  async function host(){
    await init();
    if(state.hostSessionInOtherTab){show('host-notice','Your existing live is still running in another JOINT tab. Switch back to that tab to continue or end it; do not start a second broadcast.',true);return;}
    if(state.session&&state.role==='host'){
      openCall();
      const peer=state.sfuPeer;
      const tracks=state.localStream?.getTracks?.()||[];
      const mediaReady=tracks.some(track=>track.kind==='video'&&track.readyState==='live')&&tracks.some(track=>track.kind==='audio'&&track.readyState==='live');
      if(!mediaReady||!peer||peer.connectionState==='failed'||peer.connectionState==='closed'){
        await resumeHostMediaAfterReturn();
      }else{
        setStatus('Your existing live session is active. Continue streaming here or use End live when finished.');
      }
      return;
    }
    const title=$('live-title').value.trim(); if(!title)throw new Error('Enter a live session title.');
    if(!claimHostTabLock('pending'))throw new Error('A JOINT Live session is already owned by another browser tab. Return to that tab to continue or end it before starting another live.');
    await startMedia();
    let code=randomCode(), created;
    for(let attempt=0;attempt<4;attempt++){
      created=await state.db.from('joint_live_sessions').insert({host_user_id:state.user.id,title,description:$('live-description').value.trim(),audience:'public',room_code:code,status:'live',started_at:new Date().toISOString()}).select().single();
      if(!created.error)break; if(!/duplicate|unique/i.test(created.error.message||''))throw created.error; code=randomCode();
    }
    if(created.error)throw created.error;
    let hostParticipant;
    try{hostParticipant=await claimLiveParticipant(created.data.id,'host');}
    catch(error){
      await state.db.from('joint_live_sessions').update({status:'ended',ended_at:new Date().toISOString()}).eq('id',created.data.id);
      if(state.localStream){state.localStream.getTracks().forEach(track=>track.stop());state.localStream=null;}
      throw error;
    }
    state.session=created.data;writeHostTabLock(state.session.id);state.participant=hostParticipant;state.guestWasPresent=false;state.sfuSubscribedPublishers.clear();state.sfuSubscribePending.clear();state.eventCache=[];state.role='host';if($('live-viewer-count'))$('live-viewer-count').disabled=false;$('live-host-engagement-stats').hidden=false;state.reactionCount=0;state.giftCount=0;state.giftDiamondTotal=0;updateHostEngagementStats();$('live-engagement-panel').hidden=true;
    await setupEngagementChannel();
    await publishToSfu();
    await loadHostEngagementStats();
    if(state.channel)await state.channel.send({type:'broadcast',event:'live-publisher-ready',payload:{user_id:state.user.id,from:state.user.id}});
    $('live-room-code-display').textContent=code;$('live-room-share').hidden=false;$('live-room-code-wrap').hidden=true;$('live-add-guest').hidden=false;$('live-end-button').hidden=false;$('live-end-button').textContent='End live (host)';$('live-remove-guest').hidden=false;$('host-live').hidden=true;$('open-host-live').setAttribute('aria-expanded','false');openCall();setStatus(state.session.audience==='invite'?'You are live. Share the private room code with authorized people.':'You are live publicly. You can stay on screen alone; use ＋ to invite one guest.');

  }
  function parseCode(raw){const val=raw.trim();try{const u=new URL(val);return (u.searchParams.get('room')||u.searchParams.get('code')||u.pathname.split('/').filter(Boolean).pop()||val).toUpperCase().replace(/[^A-Z0-9]/g,'');}catch(_){return val.toUpperCase().replace(/[^A-Z0-9]/g,'');}}
  async function joinOnce(requestedRole='guest'){
    await init();
    if(state.session){
      openCall();
      setStatus(state.role==='host'?'Your existing live session has been restored. Continue streaming or end it here.':'You are already in a live room. Leave it before opening another live.');
      return;
    }
    const code=parseCode($('live-room-code').value);let found; if(state.targetSessionId){found=await state.db.from('joint_live_sessions').select('*').eq('id',state.targetSessionId).eq('status','live').maybeSingle();state.targetSessionId=null;}else{if(!code)throw new Error('Choose a public live card or enter a room code or invitation link.');found=await state.db.from('joint_live_sessions').select('*').eq('room_code',code).eq('status','live').maybeSingle();}if(found.error)throw found.error;if(!found.data)throw new Error('No active live stream was found for that room code.');
    const session=found.data;if(session.host_user_id===state.user.id)throw new Error('You are already the host of this live stream.');
    state.session=session;state.sfuSubscribedPublishers.clear();state.sfuSubscribePending.clear();state.eventCache=[]; state.role=requestedRole==='viewer'?'viewer':'guest'; if($('live-viewer-count'))$('live-viewer-count').disabled=state.role==='viewer'; $('live-host-engagement-stats').hidden=!['host','guest'].includes(state.role); $('live-engagement-panel').hidden=state.role!=='viewer';
    $('live-call-panel').classList.toggle('viewer-mode',state.role==='viewer');
    if(state.role==='viewer'){await setupEngagementChannel();await subscribeToSfuPublishers();openCall();await loadHostEngagementStats();updateStreamerOverlays();$('live-room-share').hidden=true;$('live-end-button').hidden=true;$('live-remove-guest').hidden=true;setStatus('Watching live.');return;}
    const existing=await state.db.from('joint_live_participants').select('id,user_id,role,status').eq('session_id',session.id).eq('status','connected');if(existing.error)throw existing.error;
    const connectedGuests=(existing.data||[]).filter(p=>p.role==='guest'&&p.user_id!==state.user.id);
    if(connectedGuests.length>=3)throw new Error('This live stream already has three guests on screen (four people total).');
    state.participant=await claimLiveParticipant(session.id,'guest');state.lastGuestUserId=state.user.id;await setupEngagementChannel();await startMedia();await publishToSfu();await subscribeToSfuPublishers([session.host_user_id]);await state.channel.send({type:'broadcast',event:'live-publisher-ready',payload:{user_id:state.user.id,from:state.user.id}});await loadHostEngagementStats();openCall();$('live-room-code-display').textContent=session.room_code;$('live-room-share').hidden=true;$('live-end-button').hidden=false;$('live-end-button').textContent='End live (guest)';$('live-remove-guest').hidden=true;setStatus('Joined on screen. Live video is connected.');
  }
  // Prevent rapid/double taps from creating multiple viewer sessions or duplicate tiles.
  let joinInFlight = null;
  async function join(requestedRole='guest'){
    if (state.session) {
      openCall();
      setStatus('You are already in a live room. Leave it before opening another live.');
      return;
    }
    if (joinInFlight) return joinInFlight;
    joinInFlight = joinOnce(requestedRole);
    try { return await joinInFlight; }
    catch(error){
      // A failed guest setup must not leave a connected participant row, camera,
      // or half-created SFU session behind. Release the partial attempt so the
      // next tap is a clean retry rather than a duplicate publisher.
      if(state.session&&state.role!=='host'){
        try{await cleanup(false);}catch(cleanupError){console.warn('Could not fully roll back failed JOINT Live join',cleanupError);}
      }
      throw error;
    }
    finally { joinInFlight = null; }
  }
  async function removeLiveGuest(targetGuestId=null){
    if(state.role!=='host'||!state.session||!state.user||state.session.host_user_id!==state.user.id)return;
    const guest=state.channel?.presenceState?.()||{};
    const guestEntry=Object.values(guest).flat().find(entry=>entry?.role==='guest'&&entry.user_id!==state.user.id&&(!targetGuestId||entry.user_id===targetGuestId));
    const removedUserId=targetGuestId||guestEntry?.user_id||state.lastGuestUserId||null;
    const result=await state.db.functions.invoke('joint-live-sfu',{body:{action:'remove-guest',live_session_id:state.session.id,guest_user_id:removedUserId}});
    if(result.error)throw new Error(result.data?.error||result.error.message||'Could not remove the guest.');
    if(result.data?.room_code){state.session.room_code=result.data.room_code;$('live-room-code-display').textContent=result.data.room_code;}
    if(state.channel)await state.channel.send({type:'broadcast',event:'live-guest-removed',payload:{from:state.user.id,user_id:removedUserId}});
    state.guestWasPresent=false;state.lastGuestUserId=null;
    const grid=$('live-video-grid');grid?.querySelectorAll('.live-video-tile.remote').forEach(tile=>{if(tile.dataset.userId===removedUserId){tile.querySelector('video')?.srcObject?.getTracks?.().forEach(track=>track.stop());tile.remove();}});
    grid?.querySelectorAll('audio[data-live-remote-audio]').forEach(audio=>{if(audio.dataset.userId===removedUserId){audio.pause();audio.srcObject?.getTracks?.().forEach(track=>track.stop());audio.remove();}});
    state.sfuSubscribedPublishers?.delete(removedUserId);state.sfuSubscribePending?.delete(removedUserId);updateStageLayout();$('live-room-code-wrap').hidden=false;
    show('live-engagement-notice','Guest removed. The previous invitation code is no longer valid. Share the new code to invite someone else.');
}
  async function leaveLivePageAndHoldPlace(){
    if(!state.session||!state.user||!['host','guest'].includes(state.role))return;
    const role=state.role;
    try{localStorage.setItem('joint_live_return_'+state.user.id,JSON.stringify({session_id:state.session.id,role,at:Date.now()}));}catch(_){}
    // Remove this member's on-screen tile immediately for everyone else, while retaining the session for return.
    try{if(state.channel)await state.channel.send({type:'broadcast',event:'live-participant-left',payload:{user_id:state.user.id,role}});}catch(error){console.warn('JOINT Live participant departure notice failed',error);}
    await announceAway(true);
    if(state.publisherPollTimer){clearInterval(state.publisherPollTimer);state.publisherPollTimer=null;}
    if(state.followPromptTimer){clearInterval(state.followPromptTimer);state.followPromptTimer=null;}state.pausedByMe=false;state.pausedParticipants.clear();
    try{if(state.channel)await state.db.removeChannel(state.channel);}catch(_){}
    state.channel=null;
    try{if(state.sfuSessionId)await closeSfuConnection();}catch(error){console.warn('JOINT Live publisher pause did not close cleanly',error);}
    state.sfuSessionId=null;
    if(state.sfuPeer){state.sfuPeer.close();state.sfuPeer=null;}
    if(state.pc){state.pc.close();state.pc=null;}
    if(state.localStream){state.localStream.getTracks().forEach(track=>track.stop());state.localStream=null;}
    if(role==='host')releaseHostTabLock();
    // Do not mark the participant row left and do not end the live session.
    // The same session/participant is reactivated automatically on return.
    location.href='./index.html';
  }

  async function cleanup(endSession=false){
    const leavingRole=state.role;
    if(state.publisherPollTimer){clearInterval(state.publisherPollTimer);state.publisherPollTimer=null;}
    if(state.followPromptTimer){clearInterval(state.followPromptTimer);state.followPromptTimer=null;}state.pausedByMe=false;state.pausedParticipants.clear();
    try{if(state.channel)await state.db.removeChannel(state.channel);}catch(_){}state.channel=null;
    if(state.sfuSessionId&&state.session){try{await closeSfuConnection();}catch(e){console.warn('Could not close Cloudflare Live session cleanly',e);}}state.sfuSessionId=null;if(state.sfuPeer){state.sfuPeer.close();state.sfuPeer=null;}if(state.pc){state.pc.close();state.pc=null;}if(state.localStream){state.localStream.getTracks().forEach(t=>t.stop());state.localStream=null;}
    if(state.participant&&state.db){await state.db.from('joint_live_participants').update({status:'left',left_at:new Date().toISOString()}).eq('id',state.participant.id);}
    if(endSession&&state.session&&state.role==='host'){await state.db.from('joint_live_sessions').update({status:'ended',ended_at:new Date().toISOString()}).eq('id',state.session.id).eq('host_user_id',state.user.id);}
    if(leavingRole==='host')releaseHostTabLock();
    if(state.user&&leavingRole)try{localStorage.removeItem('joint_live_return_'+state.user.id);}catch(_){}
    state.session=null;state.participant=null;state.role=null;joinInFlight=null;state.sfuSubscribedPublishers.clear();state.sfuSubscribePending.clear();if(state.guestPresenceTimer){clearTimeout(state.guestPresenceTimer);state.guestPresenceTimer=null;}state.eventCache=[];state.giftQueue=[];state.giftDisplayActive=false;state.gifterCards=[];renderGifterStrip();state.callRequests=[];renderCallRequests();$('live-host-engagement-stats').hidden=true;$('live-call-panel').classList.remove('viewer-mode');if($('live-viewer-count'))$('live-viewer-count').disabled=true;$('live-video-grid').replaceChildren();$('live-room-share').hidden=true;$('live-end-button').hidden=true;$('live-remove-guest').hidden=true;setAwayOverlay(false);$('live-comment-form').hidden=true;$('live-call-panel').hidden=true;document.body.classList.remove('joint-live-room-active');setStatus('Live session ended.');loadRecaps();
  }
  const wrapError=(id,fn)=>async e=>{e.preventDefault();show(id,'Connecting…');try{await fn();}catch(err){console.error(err);show(id,explainLiveError(err,'Live action failed. Please try again.'),true);if(state.localStream&&!state.session){state.localStream.getTracks().forEach(track=>track.stop());state.localStream=null;}if(state.hostTabOwner&&!state.session)releaseHostTabLock();}};
  $('live-host-form').addEventListener('submit',wrapError('host-notice',host));
  $('live-join-form').addEventListener('submit',wrapError('join-notice',join));
  $('live-end-button').addEventListener('click',async()=>{
    if(state.role==='host'){
      if(!(await window.jointConfirm('End this live stream for everyone?')))return;
      await cleanup(true);
    }else if(state.role==='guest'){
      if(!(await window.jointConfirm('End your guest session and return the host to the full screen?')))return;
      await cleanup(false);
    }
  });
  $('live-remove-guest')?.addEventListener('click',()=>{if(state.role!=='host')return;openRemoveGuestPicker();});
  $('live-leave-button').addEventListener('click',()=>{if(state.role==='host'||state.role==='guest')leaveLivePageAndHoldPlace();else if(state.role==='viewer')cleanup(false);});
  // Double-tap live video to toggle front/rear camera for host or on-screen guest.
  const liveStage=$('live-video-grid')||document.querySelector('.live-stage-shell');
  if(liveStage){
    let lastVideoTap=0;
    liveStage.addEventListener('touchend',event=>{
      if(event.target.closest('button,a,input,textarea,[role=\"dialog\"]'))return;
      const now=Date.now();
      if(now-lastVideoTap<330){lastVideoTap=0;event.preventDefault();if(state.role==='host'||state.role==='guest')switchLiveCamera();}
      else lastVideoTap=now;
    },{passive:false});
    liveStage.addEventListener('dblclick',event=>{
      if(event.target.closest('button,a,input,textarea,[role=\"dialog\"]'))return;
      if(state.role==='host'||state.role==='guest')switchLiveCamera();
    });
  }
  $('live-add-guest')?.addEventListener('click',()=>{const codeWrap=$('live-room-code-wrap');if(!codeWrap)return;codeWrap.hidden=!codeWrap.hidden;const button=$('live-add-guest');button.setAttribute('aria-expanded',String(!codeWrap.hidden));setStatus(codeWrap.hidden?'You are live alone. Tap ＋ whenever you want to invite one guest.':'Share this guest code only with the one person you want to join on screen. Public viewers can watch without a code.');});
  $('live-copy-code').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('live-room-code-display').textContent);setStatus('Room code copied.');}catch(_){setStatus('Room code: '+$('live-room-code-display').textContent);}});
  document.querySelectorAll('[data-live-reaction]').forEach(button=>button.addEventListener('click',async()=>{try{await recordActivity({kind:'reaction',reaction:button.dataset.liveReaction,emoji:button.dataset.liveReaction});}catch(err){show('live-engagement-notice',err.message,true);}}));
  function normalizeLiveSearch(value){
    return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  }
  function filterPublicLiveCards(){
    const input=$('live-public-search-input');const list=$('live-public-list');if(!input||!list)return;
    const query=normalizeLiveSearch(input.value);const terms=query.split(/\s+/).filter(Boolean);let visible=0;
    list.querySelectorAll('.live-public-card').forEach(card=>{
      const haystack=normalizeLiveSearch([card.dataset.search,card.dataset.hostName,card.dataset.liveTitle,card.dataset.description,card.textContent].join(' '));
      const match=!terms.length||terms.every(term=>haystack.includes(term));
      card.hidden=!match;
      card.style.display=match?'':'none';
      if(match)visible++;
    });
    let empty=list.querySelector('.live-public-search-empty');
    if(terms.length&&visible===0){
      if(!empty){empty=document.createElement('div');empty.className='live-summary-empty live-public-search-empty';empty.setAttribute('role','status');list.append(empty);}
      empty.textContent='No active live matches that search.';
      empty.hidden=false;
    }else if(empty)empty.remove();
  }

  // Supabase table rows can remain marked connected after a browser closes
  // unexpectedly. Realtime presence is the authoritative signal that a host
  // is currently online in this live room, so stale sessions are not shown.
  async function isHostPresentNow(session){
    if(!state.db||!session?.id||!session?.host_user_id)return false;
    const channel=state.db.channel('joint-live-engagement-'+session.id,{config:{presence:{key:'public-live-discovery-'+state.user.id}}});
    let subscribed=false;
    try{
      const result=await new Promise(resolve=>{
        let settled=false;
        const finish=value=>{if(settled)return;settled=true;resolve(value);};
        channel.on('presence',{event:'sync'},()=>{
          const presence=channel.presenceState();
          const entries=Object.values(presence).flat();
          finish(entries.some(entry=>entry?.user_id===session.host_user_id&&entry?.role==='host'));
        });
        channel.subscribe(status=>{
          if(status==='SUBSCRIBED'){
            subscribed=true;
            // Allow the initial presence sync to arrive before reading state.
            setTimeout(()=>{
              const entries=Object.values(channel.presenceState()).flat();
              finish(entries.some(entry=>entry?.user_id===session.host_user_id&&entry?.role==='host'));
            },350);
          }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED')finish(false);
        });
        setTimeout(()=>finish(false),2200);
      });
      return result;
    }catch(_){return false;}
    finally{try{await state.db.removeChannel(channel);}catch(_){}}
  }
  async function loadPublicLives(){
    const list=$('live-public-list');if(!list)return;
    list.innerHTML='<div class="live-summary-empty"><strong>Loading active public lives…</strong></div>';
    try{
      await init();
      // Only rows still marked live are candidates. A DB participant row may
      // remain connected after a mobile browser is closed, so confirm each host
      // against the room's live Realtime presence before rendering its card.
      const result=await state.db.from('joint_live_sessions').select('id,title,description,host_user_id,room_code,started_at,audience,status').eq('status','live').eq('audience','public').order('started_at',{ascending:false}).limit(40);
      if(result.error)throw result.error;
      const candidates=(result.data||[]).filter(s=>s.host_user_id!==state.user.id);
      if(!candidates.length){list.innerHTML='<div class="live-summary-empty"><strong>No public live sessions right now</strong><p>When a member starts a public live, it can appear here.</p></div>';return;}
      const presenceResults=[];
      for(let i=0;i<candidates.length;i+=8){
        const batch=candidates.slice(i,i+8);
        presenceResults.push(...await Promise.all(batch.map(async session=>({session,online:await isHostPresentNow(session)}))));
      }
      const sessions=presenceResults.filter(item=>item.online).map(item=>item.session);
      if(!sessions.length){list.innerHTML='<div class="live-summary-empty"><strong>No public live sessions right now</strong><p>Only hosts who are currently connected appear here.</p></div>';return;}
      const hostIds=[...new Set(sessions.map(s=>s.host_user_id).filter(Boolean))];
      const [profileResult,followResult]=await Promise.all([
        state.db.from('joint_profiles').select('*').in('id',hostIds),
        state.db.from('joint_follows').select('followed_user_id').eq('follower_id',state.user.id).in('followed_user_id',hostIds)
      ]);
      const profiles=new Map((profileResult.data||[]).map(p=>[p.id,p]));
      const followed=new Set((followResult.data||[]).map(f=>f.followed_user_id));
      sessions.sort((a,b)=>Number(followed.has(b.host_user_id))-Number(followed.has(a.host_user_id))||new Date(b.started_at||0)-new Date(a.started_at||0));
      list.replaceChildren();
      sessions.forEach(session=>{
        const card=document.createElement('article');card.className='live-public-card';card.setAttribute('aria-label','Live stream card for '+(session.title||'Live now'));
        const profile=profiles.get(session.host_user_id)||{};
        const hostName=profile.display_name||profile.username||'JOINT member';
        card.dataset.hostName=hostName;card.dataset.liveTitle=session.title||'Live now';card.dataset.description=session.description||'';card.dataset.search=normalizeLiveSearch([hostName,profile.username,session.title,session.description].join(' '));
        const avatar=profile.avatar_url||profile.photo_url||profile.profile_picture_url||profile.profile_image_url||profile.avatar||profile.photo||'';
        const avatarEl=avatar?document.createElement('img'):document.createElement('div');avatarEl.className='live-public-avatar';
        if(avatar){avatarEl.src=avatar;avatarEl.alt=hostName+' profile picture';avatarEl.loading='lazy';avatarEl.onerror=()=>{const fallback=document.createElement('div');fallback.className='live-public-avatar';fallback.textContent=hostName.trim().slice(0,1).toUpperCase();avatarEl.replaceWith(fallback);};}
        else avatarEl.textContent=hostName.trim().slice(0,1).toUpperCase();
        avatarEl.setAttribute('aria-label','Open live host profile');
        const profileLink=document.createElement('a');profileLink.className='live-public-profile-link';profileLink.href='member-profile.html?id='+encodeURIComponent(session.host_user_id);profileLink.setAttribute('aria-label','Open '+hostName+' profile');profileLink.append(avatarEl);
        const badge=document.createElement('span');badge.className='live-badge';badge.textContent='● LIVE';
        const title=document.createElement('h3');title.textContent=hostName;const username=document.createElement('p');username.className='live-public-username';username.textContent=profile.username?'@'+String(profile.username).replace(/^@/,''):'JOINT member';
        const titleLink=document.createElement('a');titleLink.className='live-public-title-link';titleLink.href='member-profile.html?id='+encodeURIComponent(session.host_user_id);titleLink.append(title);
        const liveTitle=document.createElement('p');liveTitle.className='live-public-title';liveTitle.textContent=session.title||'Live now';
        if(followed.has(session.host_user_id)){const following=document.createElement('span');following.className='live-following-badge';following.textContent='Following';card.append(following);}
        const desc=document.createElement('p');desc.textContent=session.description||'Tap to watch live';
        const time=document.createElement('p');time.className='live-public-time';time.textContent='Started '+(session.started_at?new Date(session.started_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'recently');
        const button=document.createElement('button');button.className='live-btn live-full';button.type='button';button.textContent='Watch live';
        const openPublicLive=async()=>{
          if(state.session){openCall();setStatus('You are already watching a live. Leave it before opening another stream.');return;}
          if(joinInFlight)return;
          button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Opening live…';
          state.targetSessionId=session.id;$('live-room-code').value='';
          try{await join('viewer');}
          catch(err){show('join-notice',err?.message||'Could not open this public live.',true);}
          finally{button.disabled=false;button.removeAttribute('aria-busy');button.textContent='Watch live';}
        };
        button.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();openPublicLive();},{passive:false});
        card.removeAttribute('role');card.removeAttribute('tabindex');card.setAttribute('aria-label','Live stream hosted by '+hostName+'. Use Watch live to open.');
        profileLink.addEventListener('click',ev=>ev.stopPropagation());titleLink.addEventListener('click',ev=>ev.stopPropagation());
        card.append(profileLink,badge,titleLink,username,liveTitle,desc,time,button);list.append(card);
      });
      filterPublicLiveCards();
    }catch(err){console.warn('Public JOINT Live list unavailable',err);list.innerHTML='<div class="live-summary-empty"><strong>Public lives could not load</strong><p>Check the JOINT Live database policies and connection.</p></div>';}
  }
  const publicSearch=$('live-public-search-input');
  if(publicSearch){
    ['input','search','keyup','change'].forEach(type=>publicSearch.addEventListener(type,filterPublicLiveCards));
    publicSearch.addEventListener('compositionend',filterPublicLiveCards);
    publicSearch.form?.addEventListener('submit',event=>{event.preventDefault();filterPublicLiveCards();});
  }

  const reactionOptions=$('live-reaction-options');
  if(reactionOptions){
    reactionOptions.hidden=true;
    if(!reactionOptions.querySelector('.live-reaction-close')){
      const closeReactionOptions=document.createElement('button');
      closeReactionOptions.type='button';closeReactionOptions.className='live-reaction-close';
      closeReactionOptions.setAttribute('aria-label','Close reactions');closeReactionOptions.textContent='×';
      closeReactionOptions.addEventListener('click',()=>{reactionOptions.hidden=true;});
      reactionOptions.append(closeReactionOptions);
    }
  }
  $('live-reaction-control')?.addEventListener('click',()=>{const row=$('live-reaction-options');if(row)row.hidden=!row.hidden;});
  $('live-viewer-leave-control')?.addEventListener('click',()=>{if(state.role==='viewer')cleanup(false);});
  $('live-request-call')?.addEventListener('click',async()=>{if(!state.session||state.role!=='viewer'||!state.channel){show('live-engagement-notice','Open a public live before requesting to join.',true);return;}try{const username=state.user?.user_metadata?.username||state.user?.user_metadata?.full_name||state.user?.user_metadata?.name||state.user?.email?.split('@')[0]||'JOINT member';const profile=await hydrateCommentProfile({from:state.user.id,sender:username,avatar_url:commentAvatarFromProfile(null,state.user)});await state.channel.send({type:'broadcast',event:'live-call-request',payload:{from:state.user.id,username,avatar_url:profile.avatar_url||''}});show('live-engagement-notice','Call request sent to the host. Please wait for acceptance.');}catch(error){show('live-engagement-notice','Could not send your call request. Try again.',true);}});
  $('live-callers-control')?.addEventListener('click',()=>{const panel=$('live-callers-panel');if(panel){panel.hidden=!panel.hidden;renderCallRequests();}}); 
  const callerPopup=$('live-callers-panel');if(callerPopup&&callerPopup.parentElement!==document.body)document.body.append(callerPopup);
  $('close-live-callers')?.addEventListener('click',()=>{$('live-callers-panel').hidden=true;});
  async function renderGiftersList(){
    const list=$('live-gifters-list');if(!list)return;
    list.replaceChildren();
    const loading=document.createElement('p');loading.className='live-gifters-empty';loading.textContent='Loading gift history…';list.append(loading);

    // Start with live events already received in this browser, then refresh from
    // the current session so the list also includes gifts sent before opening it.
    const liveEvents=(state.eventCache||[]).filter(e=>e.kind==='gift').map(e=>({...e}));
    const persistedEvents=[];
    let historyLoaded=false;
    if(state.db&&state.session?.id){
      try{
        const {data,error}=await state.db.from('joint_live_events')
          .select('id,user_id,kind,gift_name,gift_emoji,diamond_value,recipient_user_id,created_at')
          .eq('session_id',state.session.id).eq('kind','gift')
          .order('created_at',{ascending:false}).limit(200);
        if(error)throw error;
        persistedEvents.push(...(data||[]));
        historyLoaded=true;
      }catch(error){console.warn('Could not refresh live gift history:',error);}
    }

    // Realtime/local event-cache entries can represent the same gift as a
    // persisted row. Prefer the database record and consume matches one-to-one,
    // rather than counting the local copy and DB copy as two gifts. One-to-one
    // matching preserves two genuinely separate gifts of the same type.
    const unmatchedLive=[...liveEvents];
    const gifts=[...persistedEvents];
    const giftSignature=e=>[
      e.user_id||e.from||e.username||e.sender||'unknown',
      String(e.gift_name||'Gift').trim(),
      String(e.emoji||e.gift_emoji||'🎁'),
      Number(e.diamond_value||0),
      e.recipient_user_id||''
    ].join('|');
    persistedEvents.forEach(saved=>{
      const savedTime=Date.parse(saved.created_at||'')||0;
      const matchIndex=unmatchedLive.findIndex(local=>{
        if(giftSignature(local)!==giftSignature(saved))return false;
        const localTime=Date.parse(local.created_at||'')||0;
        // If either timestamp is unavailable, signature matching is the
        // fallback; otherwise only match the same near-simultaneous event.
        return !savedTime||!localTime||Math.abs(savedTime-localTime)<=15000;
      });
      if(matchIndex>=0)unmatchedLive.splice(matchIndex,1);
    });
    // Keep live events not yet written to the database, but never append
    // local duplicates already represented by persisted history.
    gifts.push(...unmatchedLive.filter(local=>!historyLoaded||!persistedEvents.length));
    const giftsSorted=gifts.sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
    // Show one profile row per gifter/gift type, while preserving each saved event.
    const groupedGifts=new Map();
    gifts.forEach(item=>{
      const senderId=item.user_id||item.from||item.username||item.sender||'unknown';
      const giftName=String(item.gift_name||'Gift').trim();
      const emoji=String(item.emoji||item.gift_emoji||'🎁');
      const key=[senderId,giftName,emoji,Number(item.diamond_value||0),item.recipient_user_id||''].join('|');
      const group=groupedGifts.get(key);
      if(group)group.count++;
      else groupedGifts.set(key,{...item,count:1});
    });
    const displayGifts=[...groupedGifts.values()];
    const userIds=[...new Set(displayGifts.map(item=>item.user_id||item.from).filter(Boolean))];
    const profiles=new Map();
    if(state.db&&userIds.length){
      try{
        const {data,error}=await state.db.from('joint_profiles')
          .select('id,username,display_name,avatar_url').in('id',userIds);
        if(error)throw error;
        (data||[]).forEach(profile=>profiles.set(profile.id,profile));
      }catch(error){console.warn('Could not load live gifter profiles:',error);}
    }

    list.replaceChildren();
    if(!gifts.length){
      const empty=document.createElement('p');empty.className='live-gifters-empty';
      empty.textContent='No gifts received yet.';list.append(empty);return;
    }
    // Render the grouped records, not the raw event list. The raw list can
    // contain repeated entries for the same gifter/gift type; groupedGifts
    // already preserves the true number of matching saved events in count.
    displayGifts.forEach(item=>{
      const profile=profiles.get(item.user_id||item.from)||{};
      const username=String(profile.username||item.username||'').trim();
      const displayName=String(profile.display_name||item.sender||'JOINT member').trim();
      const avatarUrl=profile.avatar_url||item.avatar_url||'';
      const row=document.createElement('div');row.className='live-gifter-history-row';
      const avatar=makeCommentAvatar({sender:username||displayName,avatar_url:avatarUrl});
      avatar.classList.add('live-gifter-history-avatar');
      const copy=document.createElement('span');copy.className='live-gifter-history-copy';
      const name=document.createElement('strong');
      name.textContent=username?'@'+username:displayName;
      if(username&&displayName&&displayName.toLowerCase()!==username.toLowerCase()){
        const display=document.createElement('small');display.className='live-gifter-display-name';
        display.textContent=displayName;copy.append(name,display);
      }else copy.append(name);
      const gift=document.createElement('small');
      gift.textContent=(item.emoji||item.gift_emoji||'🎁')+' '+(item.gift_name||'Gift')+(item.count>1?' × '+item.count:'');
      copy.append(gift);row.append(avatar,copy);list.append(row);
    });
  }
  $('live-gifters-control')?.addEventListener('click',async()=>{
    const modal=$('live-gifters-modal');if(modal)modal.hidden=false;
    await renderGiftersList();
  });

  $('close-live-gifters')?.addEventListener('click',()=>{const modal=$('live-gifters-modal');if(modal)modal.hidden=true;});
  $('live-gifters-modal')?.addEventListener('click',event=>{if(event.target?.id==='live-gifters-modal')event.currentTarget.hidden=true;});
  $('live-comment-control')?.addEventListener('click',()=>{const form=$('live-comment-form');if(!form)return;form.hidden=!form.hidden;if(!form.hidden)$('live-comment-input')?.focus();});
  $('live-comment-cancel')?.addEventListener('click',()=>{
    const form=$('live-comment-form'),input=$('live-comment-input');
    if(input)input.value='';
    if(form)form.hidden=true;
  });

  $('live-comment-form')?.addEventListener('submit',async ev=>{
    ev.preventDefault();const input=$('live-comment-input'),text=(input?.value||'').trim();
    if(!text)return;if(!state.session||!state.channel){show('live-engagement-notice','Join a live session before commenting.',true);return;}
    const sender=state.user?.user_metadata?.full_name||state.user?.user_metadata?.name||state.user?.email?.split('@')[0]||'JOINT member';
    const payload=await hydrateCommentProfile({text:text.slice(0,300),sender,from:state.user.id});
    appendActivity({...payload,kind:'comment'});
    try{await state.channel.send({type:'broadcast',event:'live-comment',payload});if(input)input.value='';$('live-comment-form').hidden=true;}catch(err){show('live-engagement-notice','Comment could not be sent. Please try again.',true);}
  });
  $('live-share-control')?.addEventListener('click',async()=>{
    if(!state.session){show('live-engagement-notice','Join a live before sharing.',true);return;}
    const url=new URL(location.href);url.searchParams.set('room',state.session.room_code||'');
    try{if(navigator.share)await navigator.share({title:state.session.title||'JOINT Live',text:'Watch this JOINT Live session',url:url.toString()});else if(navigator.clipboard){await navigator.clipboard.writeText(url.toString());show('live-engagement-notice','Live link copied.');}else show('live-engagement-notice','Share this room code: '+(state.session.room_code||''));}catch(err){if(err?.name!=='AbortError')show('live-engagement-notice','Could not share this live link.',true);}
  });
  const giftModal=$('live-gift-modal'),giftCheckout=$('live-gift-checkout-modal'),giftGrid=$('live-gift-modal-grid'),giftForm=$('live-gift-payment-form'),giftSelected=$('live-gift-selected'),giftConfirm=$('confirm-live-gift'),giftRecipient=$('live-gift-recipient');
  // Move viewer gift/PIN overlays out of transformed live containers so they
  // always layer over the video and controls instead of appearing behind them.
  if($('live-call-panel')?.classList.contains('viewer-mode')){
    [giftModal,giftCheckout,$('live-member-animation-modal')].forEach(modal=>{
      if(modal){modal.classList.add('viewer-live-overlay');if(modal.parentElement!==document.body)document.body.appendChild(modal);}
    });
  }

  let giftRecipients=[],liveGiftCatalog=[];
  // Freeze the live page behind any gift-related modal while preserving
  // scrolling inside the gift list or modal content itself.
  let liveGiftScrollSnapshot=null;
  function liveGiftModalIsOpen(){return [giftModal,giftCheckout,$('live-member-animation-modal')].some(modal=>modal&&!modal.hidden);}
  function syncLiveGiftScrollLock(){
    const html=document.documentElement,body=document.body,open=liveGiftModalIsOpen();
    if(open&&!liveGiftScrollSnapshot){
      liveGiftScrollSnapshot={htmlOverflow:html.style.overflow,bodyOverflow:body.style.overflow,htmlOverscroll:html.style.overscrollBehavior,bodyOverscroll:body.style.overscrollBehavior};
      html.style.overflow='hidden';body.style.overflow='hidden';
      html.style.overscrollBehavior='none';body.style.overscrollBehavior='none';
    }else if(!open&&liveGiftScrollSnapshot){
      html.style.overflow=liveGiftScrollSnapshot.htmlOverflow;body.style.overflow=liveGiftScrollSnapshot.bodyOverflow;
      html.style.overscrollBehavior=liveGiftScrollSnapshot.htmlOverscroll;body.style.overscrollBehavior=liveGiftScrollSnapshot.bodyOverscroll;
      liveGiftScrollSnapshot=null;
    }
  }
  function allowGiftModalScroll(target,modal){
    let node=target;
    while(node&&node!==modal){
      const style=getComputedStyle(node),scrollable=/(auto|scroll)/.test(style.overflowY||'')&&node.scrollHeight>node.clientHeight+1;
      if(scrollable)return true;
      node=node.parentElement;
    }
    return false;
  }
  document.addEventListener('touchmove',event=>{
    if(!liveGiftModalIsOpen())return;
    const modal=event.target.closest?.('#live-gift-modal,#live-gift-checkout-modal,#live-member-animation-modal');
    if(!modal||!allowGiftModalScroll(event.target,modal))event.preventDefault();
  },{passive:false});
  document.addEventListener('wheel',event=>{
    if(!liveGiftModalIsOpen())return;
    const modal=event.target.closest?.('#live-gift-modal,#live-gift-checkout-modal,#live-member-animation-modal');
    if(!modal||!allowGiftModalScroll(event.target,modal))event.preventDefault();
  },{passive:false});
  function giftKey(){return 'livegift_'+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'_'+Math.random().toString(36).slice(2));}
  function giftAsset(path){if(!path)return '';return state.db.storage.from('joint-live-animations').getPublicUrl(path).data.publicUrl;}
  async function loadLiveGiftCatalog(){
    if(!giftGrid||!state.db)return;giftGrid.textContent='Loading animated gifts…';
    try{const {data,error}=await state.db.from('joint_live_gift_catalog').select('id,gift_name,diamond_price,animation_path,thumbnail_path').eq('active',true).order('diamond_price',{ascending:true});if(error)throw error;liveGiftCatalog=data||[];giftGrid.replaceChildren();
      if(!liveGiftCatalog.length){const empty=document.createElement('p');empty.textContent='No animated gifts are available yet.';giftGrid.append(empty);return;}
      liveGiftCatalog.forEach(gift=>{const button=document.createElement('button');button.type='button';button.className='live-gift';button.dataset.catalogGift=gift.id;const img=document.createElement('img');img.src=giftAsset(gift.thumbnail_path);img.alt='';img.style.cssText='width:38px;height:38px;object-fit:cover;border-radius:9px;flex:0 0 38px';const label=document.createElement('span');label.textContent=gift.gift_name;const price=document.createElement('small');price.textContent=jointCompactCount(gift.diamond_price)+' Diamonds';label.append(price);button.append(img,label);giftGrid.append(button);});
    }catch(error){giftGrid.textContent='Animated gifts could not load. Apply the live gift catalog SQL migration and refresh.';console.warn('Live gift catalog unavailable',error);}
  }
  async function loadGiftRecipients(){
    if(!giftRecipient||!state.session)return;const sessionId=state.session.id,hostId=state.session.host_user_id;giftRecipients=[{id:hostId,label:'Host streamer'}];
    try{const {data,error}=await state.db.from('joint_live_participants').select('user_id,role,status').eq('session_id',sessionId).eq('status','connected');if(error)throw error;const guests=(data||[]).filter(p=>p.user_id!==hostId&&p.role==='guest');guests.forEach((guest,index)=>giftRecipients.push({id:guest.user_id,label:'Guest '+(index+1)}));}catch(err){console.warn('Could not load live gift recipients',err);}
    giftRecipient.replaceChildren();giftRecipients.forEach(person=>{const option=document.createElement('option');option.value=person.id;option.textContent=person.label;giftRecipient.append(option);});if(giftRecipients.length>1){const both=document.createElement('option');both.value='both';both.textContent='All streamers (split this gift)';giftRecipient.append(both);}
  }
  document.getElementById('open-live-gifts')?.addEventListener('click',async()=>{if(!state.session){show('live-engagement-notice','Join a live session before sending gifts.',true);return;}await loadLiveGiftCatalog();giftModal.hidden=false;syncLiveGiftScrollLock();});
  document.getElementById('close-live-gifts')?.addEventListener('click',()=>{giftModal.hidden=true;syncLiveGiftScrollLock();});
  document.getElementById('close-live-gift-checkout')?.addEventListener('click',()=>{giftCheckout.hidden=true;$('live-gift-pin').value='';syncLiveGiftScrollLock();});
  giftGrid?.addEventListener('click',async event=>{const button=event.target.closest('[data-catalog-gift]');if(!button)return;const gift=liveGiftCatalog.find(x=>x.id===button.dataset.catalogGift);if(!gift)return;const value=Number(gift.diamond_price);if(!Number.isSafeInteger(value)||value<=0){show('live-engagement-notice','This gift has an invalid Diamond price.',true);return;}
    state.selectedGift={id:gift.id,name:gift.gift_name,emoji:'🎁',value,animation_url:giftAsset(gift.animation_path)};
    $('live-gift-preview').replaceChildren();const img=document.createElement('img');img.src=giftAsset(gift.thumbnail_path);img.alt='';img.style.cssText='width:44px;height:44px;object-fit:cover;border-radius:9px';const label=document.createElement('span');label.textContent=gift.gift_name+' · '+jointCompactCount(value)+' Diamonds';$('live-gift-preview').append(img,label);
    giftSelected.textContent=gift.name+' · '+jointCompactCount(value)+' Diamonds. Choose a streamer and enter your wallet PIN.';giftSelected.style.color='';giftConfirm.disabled=false;await loadGiftRecipients();giftModal.hidden=true;giftCheckout.hidden=false;syncLiveGiftScrollLock();
  });
  const memberAnimationModal=$('live-member-animation-modal');let memberAnimationKind='advertisement';
  function openMemberAnimation(kind){if(!state.session){show('live-engagement-notice','Join a live session before sending an animation.',true);return;}memberAnimationKind=kind;$('live-member-animation-title').textContent=kind==='advertisement'?'Advertisement':'Expression';$('live-member-animation-name-label').textContent=kind==='advertisement'?'Brand / advertisement name':'Expression name';$('live-member-animation-name').placeholder=kind==='advertisement'?'Enter your brand name':'Name your expression';$('live-member-animation-file').value='';$('live-member-animation-info').textContent='Choose a video between 5 and 30 seconds. It must fit the live animation display width.';memberAnimationModal.hidden=false;syncLiveGiftScrollLock();}
  $('open-live-advertisement')?.addEventListener('click',()=>openMemberAnimation('advertisement'));
  $('open-live-expression')?.addEventListener('click',()=>openMemberAnimation('expression'));
  $('close-live-member-animation')?.addEventListener('click',()=>{memberAnimationModal.hidden=true;syncLiveGiftScrollLock();});
  $('proceed-live-member-animation')?.addEventListener('click',async()=>{const button=$('proceed-live-member-animation'),file=$('live-member-animation-file').files[0],name=$('live-member-animation-name').value.trim();if(!file||!name){$('live-member-animation-info').textContent='Enter a name and select an animated video.';return;}if(!['video/mp4','video/webm'].includes(file.type)){ $('live-member-animation-info').textContent='Choose an MP4 or WebM video.';return;}button.disabled=true;$('live-member-animation-info').textContent='Checking video duration and dimensions…';let objectUrl='';try{objectUrl=URL.createObjectURL(file);const meta=await new Promise((resolve,reject)=>{const v=document.createElement('video');v.preload='metadata';v.onloadedmetadata=()=>resolve({duration:v.duration,width:v.videoWidth,height:v.videoHeight});v.onerror=()=>reject(Error('Could not read this video.'));v.src=objectUrl;});URL.revokeObjectURL(objectUrl);objectUrl='';if(meta.duration<5||meta.duration>30)throw Error('Video duration must be at least 5 seconds and no more than 30 seconds.');const targetWidth=Math.max(1,$('live-video-grid')?.clientWidth||document.documentElement.clientWidth);if(meta.width>targetWidth)throw Error('Video width ('+meta.width+'px) is wider than the live animation display ('+targetWidth+'px). Choose a narrower video.');if(file.size>50*1024*1024)throw Error('Video must not exceed 50 MB.');const {data:settings,error}=await state.db.from('joint_live_gift_settings').select('advertisement_diamonds_per_second,expression_diamonds_per_second').eq('id','global').single();if(error)throw error;const rate=Number(memberAnimationKind==='advertisement'?settings.advertisement_diamonds_per_second:settings.expression_diamonds_per_second);if(!Number.isSafeInteger(rate)||rate<1)throw Error('Admin has not configured a valid price per second.');const seconds=Math.ceil(meta.duration),cost=seconds*rate;if(!Number.isSafeInteger(cost)||cost<1)throw Error('Calculated Diamond price is invalid.');$('live-member-animation-info').textContent='Uploading temporary animation…';const ext=file.type==='video/webm'?'webm':'mp4',path=state.user.id+'/'+crypto.randomUUID()+'.'+ext;const {error:uploadError}=await state.db.storage.from('joint-live-temporary').upload(path,file,{upsert:false,contentType:file.type});if(uploadError)throw uploadError;const url=state.db.storage.from('joint-live-temporary').getPublicUrl(path).data.publicUrl;state.selectedGift={name:(memberAnimationKind==='advertisement'?'Advertisement: ':'Expression: ')+name,emoji:memberAnimationKind==='advertisement'?'📣':'✨',value:cost,animation_url:url,duration:meta.duration,temporary_path:path,member_animation:true};giftSelected.textContent=state.selectedGift.name+' · '+seconds+' seconds × '+rate+' Diamonds = '+jointCompactCount(cost)+' Diamonds.';giftSelected.style.color='';$('live-gift-preview').replaceChildren();const preview=document.createElement('span');preview.textContent=state.selectedGift.emoji;const label=document.createElement('span');label.textContent=state.selectedGift.name+' · '+jointCompactCount(cost)+' Diamonds';$('live-gift-preview').append(preview,label);giftConfirm.disabled=false;await loadGiftRecipients();memberAnimationModal.hidden=true;giftCheckout.hidden=false;syncLiveGiftScrollLock();}catch(error){$('live-member-animation-info').textContent=error.message||'Could not prepare this animation.';if(objectUrl)URL.revokeObjectURL(objectUrl);}finally{button.disabled=false;}});
  giftForm?.addEventListener('submit',async ev=>{
    ev.preventDefault();if(!state.selectedGift||!state.session)return;const gift={...state.selectedGift},pin=$('live-gift-pin').value;
    if(!/^\d{6}$/.test(pin)){giftSelected.textContent='Enter your six-digit Diamond Wallet PIN.';return;}
    const recipientValue=giftRecipient?.value||state.session.host_user_id;let targets;
    if(recipientValue==='both'){const people=giftRecipients.filter(p=>p.id!==state.user?.id);if(people.length<2){giftSelected.textContent='At least two streamers are not available to receive this gift.';return;}const baseAmount=Math.floor(gift.value/people.length),remainder=gift.value%people.length;targets=people.map((person,index)=>({...person,amount:baseAmount+(index<remainder?1:0)})).filter(p=>p.amount>0);}
    else{const person=giftRecipients.find(p=>p.id===recipientValue);if(!person){giftSelected.textContent='Please choose a valid streamer.';return;}if(person.id===state.user?.id){giftSelected.textContent='You cannot send a gift to yourself.';return;}targets=[{...person,amount:gift.value}];}
    giftConfirm.disabled=true;giftSelected.textContent='Verifying your PIN and processing gift securely…';let completed=[];
    try{
      for(const target of targets){
        const payment=gift.member_animation
          ?await state.db.rpc('joint_live_send_paid_animation',{p_session_id:state.session.id,p_kind:memberAnimationKind,p_display_name:$('live-member-animation-name').value.trim(),p_duration_seconds:Math.ceil(gift.duration),p_diamond_amount:target.amount,p_is_split:recipientValue==='both',p_pin:pin,p_recipient_user_id:target.id,p_idempotency_key:giftKey()})
          :await state.db.rpc('joint_live_send_catalog_gift',{p_session_id:state.session.id,p_gift_id:gift.id,p_diamond_amount:target.amount,p_is_split:recipientValue==='both',p_pin:pin,p_recipient_user_id:target.id,p_idempotency_key:giftKey()});
        if(payment.error)throw new Error(payment.error.message||'Secure gift payment is not configured.');
        if(!payment.data||payment.data.ok!==true)throw new Error(payment.data?.message||payment.data?.error||'Gift payment was not confirmed.');
        // From this point the wallet transaction is confirmed. UI/broadcast errors
        // must never be reported as a failed or partly completed payment.
        completed.push(target);
        const event={kind:'gift',gift_name:gift.name,emoji:'🎁',animation_url:gift.animation_url,diamond_value:target.amount,recipient_user_id:target.id,user_id:state.user.id,sender:state.user?.user_metadata?.full_name||state.user?.user_metadata?.name||state.user?.email?.split('@')[0]||'JOINT member',avatar_url:commentAvatarFromProfile(null,state.user)};
        try{appendActivity(event);}catch(uiError){console.warn('Gift activity display failed after confirmed payment:',uiError);}
        if(state.channel){try{await state.channel.send({type:'broadcast',event:'live-activity',payload:{...event,from:state.user.id}});}catch(broadcastError){console.warn('Gift activity broadcast failed after confirmed payment:',broadcastError);}}
      }
      // Use a recipient from the actual target list; `target` is block-scoped
      // inside the loop and must not be referenced here.
      const playback={animation_url:gift.animation_url,duration:gift.duration||30,gift_name:gift.name,sender:state.user?.user_metadata?.username||state.user?.user_metadata?.full_name||state.user?.user_metadata?.name||state.user?.email?.split('@')[0]||'JOINT member',avatar_url:commentAvatarFromProfile(null,state.user),recipient_user_id:targets[0]?.id||'',from:state.user.id,gifter_user_id:state.user.id};
      try{playLivePaidAnimation(playback);}catch(displayError){console.warn('Paid gift animation display failed after confirmed payment:',displayError);}
      if(state.channel){try{await state.channel.send({type:'broadcast',event:'live-paid-animation',payload:playback});}catch(broadcastError){console.warn('Paid gift animation broadcast failed after confirmed payment:',broadcastError);}}
      if(gift.temporary_path){const path=gift.temporary_path;setTimeout(()=>{state.db.storage.from('joint-live-temporary').remove([path]).catch(()=>{});},Math.ceil((gift.duration||30)*1000)+5000);}
      giftSelected.textContent='Gift sent successfully to '+(recipientValue==='both'?'both streamers':targets[0].label)+'.';giftSelected.style.color='#287447';
      setTimeout(()=>{giftCheckout.hidden=true;giftModal.hidden=true;syncLiveGiftScrollLock();giftForm.reset();state.selectedGift=null;giftSelected.textContent='Select a gift above.';giftSelected.style.color='';},650);
    }catch(err){
      const prefix=completed.length?'The gift payment was only partly completed. Do not retry until you check your Diamond Wallet history. ':'Gift not sent: ';
      giftSelected.textContent=prefix+err.message;giftSelected.style.color='#a52834';
    }finally{giftConfirm.disabled=!state.selectedGift;}
  });
  async function playLivePaidAnimation(payload){
    const feed=$('live-activity-feed'),grid=$('live-video-grid');
    const display=$('live-call-panel')?.querySelector('.live-bottom-activity')||feed;
    if(!display||!grid||!payload?.animation_url)return;
    // The animation occupies the full available width below the live video.
    // "cover" removes side bars; slight cropping is preferable to black gutters.
    let stage=$('joint-paid-animation-stage');
    if(!stage){
      stage=document.createElement('div');stage.id='joint-paid-animation-stage';
      stage.dataset.previousHeight=display.style.height||'';
      stage.dataset.previousMinHeight=display.style.minHeight||'';
      stage.dataset.previousPosition=display.style.position||'';
      stage.style.cssText='position:absolute;inset:0;z-index:30;width:100%;height:100%;min-height:100%;display:block;overflow:hidden;pointer-events:none;background:transparent;box-sizing:border-box;margin:0;padding:0';
      display.style.position='relative';
      // Keep the existing live display dimensions unchanged. The absolute
      // stage fills only the space already allocated by the live page.
      display.append(stage);
    }else if(stage.parentElement!==display){display.append(stage);}
    if(state.paidAnimationTimer){clearTimeout(state.paidAnimationTimer);state.paidAnimationTimer=null;}
    stage.replaceChildren();
    grid.querySelectorAll('.joint-paid-gifter-badge').forEach(node=>node.remove());
    const video=document.createElement('video');video.src=payload.animation_url;video.autoplay=true;video.playsInline=true;
    video.muted=false;video.defaultMuted=false;video.volume=0.5;video.controls=false;video.preload='auto';
    video.setAttribute('playsinline','');video.setAttribute('webkit-playsinline','');
    video.style.cssText='position:absolute;inset:0;display:block;width:100%;height:100%;min-width:100%;min-height:100%;max-width:none;max-height:none;object-fit:cover;object-position:center;background:transparent';
    stage.append(video);

    // Resolve the sender's actual profile photo on every receiving device.
    const gifterId=payload.gifter_user_id||payload.from||payload.user_id||'';
    let identity={...payload};
    if(!identity.avatar_url&&gifterId){
      try{identity=await hydrateCommentProfile({...identity,from:gifterId});}catch(error){console.warn('Could not resolve gifter profile photo:',error);}
    }
    const targetId=payload.recipient_user_id||payload.to_user_id||'';
    const tile=(targetId&&[...grid.querySelectorAll('.live-video-tile')].find(node=>node.dataset.userId===targetId))
      ||grid.querySelector('.live-video-tile');
    let badge=null;
    if(tile){
      badge=document.createElement('div');badge.className='joint-paid-gifter-badge';
      badge.style.cssText='position:absolute;left:68px;bottom:8px;z-index:25;display:flex;align-items:center;gap:7px;max-width:calc(100% - 78px);min-width:0;padding:3px 8px 3px 4px;border-radius:999px;background:rgba(20,12,30,.22);border:1px solid rgba(255,255,255,.48);color:#fff;font:900 13px/1.2 system-ui,sans-serif;text-shadow:0 1px 4px #000,0 0 2px #000;box-shadow:0 1px 7px #0003;backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);pointer-events:none;box-sizing:border-box';
      const avatar=document.createElement('img');avatar.alt='';avatar.style.cssText='display:block;width:29px;height:29px;min-width:29px;border-radius:50%;object-fit:cover;border:1.5px solid #fff;box-shadow:0 1px 4px #0008';
      const fallback=()=>{const initial=String(identity.sender||identity.username||'J').trim().charAt(0).toUpperCase()||'J';const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#7541b8"/><text x="20" y="27" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" font-weight="700" fill="#fff">'+initial.replace(/[<>&"']/g,'')+'</text></svg>';avatar.src='data:image/svg+xml,'+encodeURIComponent(svg);};
      avatar.onerror=fallback;
      const avatarUrl=String(identity.avatar_url||'').trim();
      if(avatarUrl&&(/^https:\/\//i.test(avatarUrl)||avatarUrl.startsWith('/')))avatar.src=avatarUrl;else fallback();
      const caption=document.createElement('span');caption.textContent=(identity.username||identity.sender||'JOINT member')+' · '+(payload.gift_name||'Gift');
      caption.style.cssText='display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:900;letter-spacing:.1px';
      badge.append(avatar,caption);tile.append(badge);
    }
    const duration=Math.max(5,Math.min(30,Number(payload.duration)||30));
    const finish=()=>{video.pause();video.removeAttribute('src');video.load();stage.replaceChildren();badge?.remove();stage.remove();if(stage.dataset.previousHeight)display.style.setProperty('height',stage.dataset.previousHeight);else display.style.removeProperty('height');if(stage.dataset.previousMinHeight)display.style.setProperty('min-height',stage.dataset.previousMinHeight);else display.style.removeProperty('min-height');display.style.position=stage.dataset.previousPosition||'';if(state.paidAnimationTimer){clearTimeout(state.paidAnimationTimer);state.paidAnimationTimer=null;}};
    video.addEventListener('ended',finish,{once:true});
    video.play().catch(()=>{video.muted=true;video.play().catch(()=>{});});
    state.paidAnimationTimer=setTimeout(finish,duration*1000);
  }
  $('refresh-live-list')?.addEventListener('click',()=>{const list=$('live-public-list');if(list){const expanded=list.classList.toggle('expanded');$('refresh-live-list').textContent=expanded?'Show less':'View more';if(!expanded)list.scrollTo({left:0,behavior:'smooth'});}});
  loadPublicLives();
  loadRecaps();
  // Persist the current live identity before a document is suspended or navigated
  // away. Do not mark the participant as left: return should resume this exact room.
  window.addEventListener('pagehide',()=>{
    if(!state.session||!state.user||!['host','guest'].includes(state.role))return;
    try{localStorage.setItem('joint_live_return_'+state.user.id,JSON.stringify({session_id:state.session.id,role:state.role,at:Date.now()}));}catch(_){}
  });
  // Recover an already-running host or guest session on page return/reload.
  // The host and guest are restored from their existing live session.
  init().catch(error=>console.warn('JOINT Live session recovery was not completed:',error));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      state.wasDocumentHidden=true;
      if(state.session&&state.role!=='viewer'){setAwayOverlay(true,state.role==='host'?'The host will be back soon':'The guest will be back soon');announceAway(true);}
      return;
    }
    if(state.wasDocumentHidden){
      state.wasDocumentHidden=false;setAwayOverlay(false);announceAway(false);
      if(state.role==='host'&&state.session)resumeHostMediaAfterReturn();
    }
  });
  window.addEventListener('pageshow',()=>{
    if(state.role==='host'&&state.session)resumeHostMediaAfterReturn();
  });
  window.addEventListener('focus',()=>{
    if(state.role==='host'&&state.session&&state.wasDocumentHidden){
      state.wasDocumentHidden=false;
      resumeHostMediaAfterReturn();
    }
  });

  // Keep the publisher document alive during in-app navigation.
  // In an installed Chrome PWA, window.open() can create a separate Chrome
  // context rather than another view inside the installed app. Navigating the
  // current document would destroy its MediaStream. Render the destination in
  // a same-origin overlay iframe instead, leaving this live document mounted.
  function openJointPageOverLive(url){
    let shell=document.getElementById('joint-live-navigation-shell');
    if(!shell){
      shell=document.createElement('section');
      shell.id='joint-live-navigation-shell';
      shell.setAttribute('aria-label','JOINT app navigation while live is running');
      shell.style.cssText='position:fixed;inset:0;z-index:2147483000;display:none;flex-direction:column;background:#fff;';
      const bar=document.createElement('div');
      bar.style.cssText='height:54px;min-height:54px;display:flex;align-items:center;gap:12px;padding:0 14px;background:#5426b8;color:#fff;font:600 14px Arial,sans-serif;box-shadow:0 2px 8px #0002;';
      const back=document.createElement('button');
      back.type='button';back.textContent='← Return to Live';
      back.style.cssText='border:0;border-radius:10px;padding:10px 13px;background:#fff;color:#5426b8;font-weight:800;font-size:14px;';
      back.addEventListener('click',()=>{shell.style.display='none';});
      const label=document.createElement('span');
      label.textContent='Your live session remains active';
      label.style.cssText='overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      bar.append(back,label);
      const frame=document.createElement('iframe');
      frame.id='joint-live-navigation-frame';
      frame.title='JOINT app page';
      frame.style.cssText='border:0;display:block;flex:1 1 auto;width:100%;min-height:0;background:#fff;';
      frame.setAttribute('allow','autoplay; clipboard-read; clipboard-write');
      frame.addEventListener('load',()=>{
        try{
          const doc=frame.contentDocument;
          if(!doc||doc.documentElement.dataset.jointLiveReturnBound==='1')return;
          doc.documentElement.dataset.jointLiveReturnBound='1';
          doc.addEventListener('click',ev=>{
            const a=ev.target.closest('a[href]');if(!a)return;
            let target;try{target=new URL(a.href,frame.contentWindow.location.href);}catch(_){return;}
            if(target.origin!==location.origin)return;
            const page=target.pathname.split('/').pop();
            if(page==='live.html'){
              ev.preventDefault();ev.stopPropagation();shell.style.display='none';
            }else if(page==='auth.html'){
              ev.preventDefault();ev.stopPropagation();location.href=target.href;
            }
          },true);
        }catch(err){console.debug('JOINT live navigation frame hook unavailable',err);}
      });
      shell.append(bar,frame);document.body.appendChild(shell);
    }
    const frame=document.getElementById('joint-live-navigation-frame');
    const next=new URL(url,location.href);
    if(next.origin!==location.origin)return false;
    shell.style.display='flex';
    if(frame.src!==next.href)frame.src=next.href;
    return true;
  }

  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link||!state.session||!['host','guest'].includes(state.role))return;
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    if(link.target==='_blank'||link.hasAttribute('download'))return;
    const destination=new URL(link.href,location.href);
    if(destination.origin!==location.origin)return;
    if(destination.pathname===location.pathname&&destination.hash)return;
    if(destination.pathname.split('/').pop()==='auth.html')return;
    if(/\.(pdf|png|jpe?g|gif|webp|zip|mp4|mp3)$/i.test(destination.pathname))return;
    event.preventDefault();
    const installedPwa=window.matchMedia?.('(display-mode: standalone)').matches||window.matchMedia?.('(display-mode: minimal-ui)').matches||navigator.standalone===true;
    if(installedPwa){
      if(!openJointPageOverLive(destination.href))location.href=destination.href;
      return;
    }
    // In a normal browser, preserve the original behavior: the live owner stays
    // in its tab and the requested JOINT section opens in another tab.
    const opened=window.open(destination.href,'_blank','noopener,noreferrer');
    if(!opened)openJointPageOverLive(destination.href);
    show('live-engagement-notice','Your live remains active. Use the Return to Live bar to come back without creating another broadcast.');
  });


  // JOINT live crown overlay: MediaPipe FaceMesh tracks the host and guest video
  // independently on browsers and mobile WebViews. Crown is hidden unless face
  // landmarks are valid and the face is in a suitable frontal/visible position.
  function initJointLiveCrown(){
    const grid=$('live-video-grid');if(!grid||grid.dataset.jointCrownInit==='1')return;
    grid.dataset.jointCrownInit='1';
    const crownUrl='./joint-crown-overlay.png';
    const cycleMs=270000,visibleMs=30000;
    let faceMeshReady=null;
    function loadFaceMesh(){
      if(faceMeshReady)return faceMeshReady;
      faceMeshReady=new Promise((resolve,reject)=>{
        if(window.FaceMesh){resolve();return;}
        const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/face_mesh.js';
        script.crossOrigin='anonymous';script.onload=()=>window.FaceMesh?resolve():reject(new Error('FaceMesh runtime unavailable'));
        script.onerror=()=>reject(new Error('FaceMesh runtime failed to load'));document.head.appendChild(script);
      });
      return faceMeshReady;
    }
    function ensureOverlay(tile){
      let img=tile.querySelector('.joint-live-crown-overlay');
      if(!img){img=document.createElement('img');img.className='joint-live-crown-overlay';img.src=crownUrl;img.alt='Joint crown';img.draggable=false;
        img.style.cssText='position:absolute;z-index:30;pointer-events:none;display:block;visibility:hidden;object-fit:contain;max-width:none;width:34%;height:auto;left:33%;top:5%;transform-origin:center bottom;filter:drop-shadow(0 2px 3px rgba(0,0,0,.28));';
        if(getComputedStyle(tile).position==='static')tile.style.position='relative';tile.style.overflow='hidden';tile.appendChild(img);
        img.onerror=()=>{img.style.display='none';console.warn('[Joint crown] image failed to load',crownUrl);};
      }return img;
    }
    const trackers=new WeakMap();
    async function getTracker(video,tile,img){
      let tracker=trackers.get(video);if(tracker)return tracker;
      try{await loadFaceMesh();const mesh=new FaceMesh({locateFile:file=>'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/'+file});
        mesh.setOptions({maxNumFaces:1,refineLandmarks:false,minDetectionConfidence:.65,minTrackingConfidence:.65});
        mesh.onResults(results=>{
          const phase=(Date.now()-(tile.dataset.jointCrownOffset?Number(tile.dataset.jointCrownOffset):0))%cycleMs;
          if(phase>=visibleMs){img.style.visibility='hidden';return;}
          const pts=results.multiFaceLandmarks&&results.multiFaceLandmarks[0];if(!pts||!video.videoWidth||!video.videoHeight){img.style.visibility='hidden';return;}
          // FaceMesh landmark 10 is upper forehead; 127/356 approximate temple width.
          const top=pts[10],left=pts[127],right=pts[356],chin=pts[152],nose=pts[1];
          // Hide on weak/partial/turned-away face detections instead of leaving a badly placed crown.
          const faceWidth=Math.abs(right.x-left.x),faceHeight=Math.abs(chin.y-top.y);
          if(faceWidth<.10||faceWidth>.85||faceHeight<.12||faceHeight>1.0||!top||!left||!right||!chin||!nose){img.style.visibility='hidden';return;}
          const eyeLine=Math.abs(pts[33].y-pts[263].y);
          if(eyeLine>.22||Math.abs(nose.x-(left.x+right.x)/2)>faceWidth*.30){img.style.visibility='hidden';return;}
          const rect=video.getBoundingClientRect(),tileRect=tile.getBoundingClientRect();
          const sx=rect.width/video.videoWidth,sy=rect.height/video.videoHeight;
          const faceW=Math.abs(right.x-left.x)*video.videoWidth*sx;
          let w=Math.max(65,Math.min(tile.clientWidth*.62,faceW*1.85)),h=w*1024/1536;
          const cx=rect.left-tileRect.left+((left.x+right.x)/2)*video.videoWidth*sx;
          const foreheadY=rect.top-tileRect.top+top.y*video.videoHeight*sy;
          let x=cx-w/2,y=foreheadY-h*.78;
          if(x<0||x+w>tile.clientWidth||y<0||y+h>tile.clientHeight){img.style.visibility='hidden';return;}
          img.style.width=w+'px';img.style.height=h+'px';img.style.left=x+'px';img.style.top=y+'px';img.style.visibility='visible';
        });tracker={mesh,last:0,busy:false};trackers.set(video,tracker);return tracker;
      }catch(e){console.warn('[Joint crown] FaceMesh unavailable; fallback positioning used',e);return null;}
    }
    async function scan(tile){
      const video=tile.querySelector('video');if(!video)return;const img=ensureOverlay(tile);
      const phase=(Date.now()-(tile.dataset.jointCrownOffset?Number(tile.dataset.jointCrownOffset):0))%cycleMs;
      if(phase>=visibleMs){img.style.visibility='hidden';return;}
      img.style.visibility='hidden';
      if(video.readyState<2||!video.videoWidth||!video.videoHeight)return;
      const tracker=await getTracker(video,tile,img);if(!tracker||tracker.busy||Date.now()-tracker.last<45)return;
      tracker.busy=true;tracker.last=Date.now();try{await tracker.mesh.send({image:video});}catch(e){console.debug('[Joint crown] tracking frame skipped',e);}finally{tracker.busy=false;}
    }
    let busy=false;function loop(){if(busy)return;busy=true;Promise.all([...grid.querySelectorAll('.live-video-tile')].map(scan)).finally(()=>busy=false);}
    loop();setInterval(loop,50);const observer=new MutationObserver(loop);observer.observe(grid,{childList:true,subtree:true});
    window.addEventListener('resize',loop,{passive:true});
  }
  const crownInitTimer=setInterval(()=>{if($('live-video-grid')?.querySelector('.live-video-tile')){clearInterval(crownInitTimer);initJointLiveCrown();}},700);

  // Viewer layout fix: move existing action nodes into a single grid while
  // retaining their bound click handlers and functionality.
  function arrangeViewerLiveControls(){
    const panel=$('live-engagement-panel');
    if(!panel||panel.querySelector('.live-viewer-actions-grid'))return;
    const reactions=[...($('live-reaction-options')?.querySelectorAll('[data-live-reaction]')||[])];
    const ordered=[
      $('live-viewer-leave-control'),$('live-comment-control'),
      reactions.find(button=>button.dataset.liveReaction==='❤️'),
      reactions.find(button=>button.dataset.liveReaction==='😂'),
      reactions.find(button=>button.dataset.liveReaction==='🔥'),
      $('open-live-gifts'),$('live-share-control'),$('live-request-call')
    ].filter(Boolean);
    const grid=document.createElement('div');
    grid.className='live-viewer-actions-grid';
    grid.setAttribute('aria-label','Live viewer controls');
    ordered.forEach(button=>grid.appendChild(button));
    const heading=panel.querySelector('.live-engagement-heading');
    if(heading)heading.insertAdjacentElement('afterend',grid);
    else panel.insertBefore(grid,panel.firstChild);
    panel.classList.add('viewer-controls-rearranged');
  }
  arrangeViewerLiveControls();

})();