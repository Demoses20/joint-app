/* JOINT live meeting tools: Supabase-backed room chat/media, presence, moderation and WebRTC mesh. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const params = new URLSearchParams(location.search), meetingId = params.get('meeting');
  let db, user, meeting, host = false, profile = {}, channel, pollTimer, realtimeConnected = false, localStream, recorder, voiceChunks = [], voicePreviewBlob=null, voicePreviewUrl='', voiceRecordingStream=null, replyRecorder=null, replyChunks=[], replyTarget=null, activeRoomReplyId=null, activeRoomReplyMessage=null, joined = false, chatLocked = false, pendingRoomAttachment=null, pendingRoomPreviewUrl='';
  const peers = new Map(), remoteStreams = new Map(), raisedHands = new Set(), pendingCandidates = new Map(), profileCache = new Map(), micStates = new Map();
  // Keep public STUN servers as a fallback; use short-lived Cloudflare TURN credentials when available.
  let meetingTurnAvailable = false;
  let meetingIceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  async function loadTurnIceServers(){
    try {
      const result = await db.functions.invoke('joint-turn-credentials', { body: {} });
      if (result.error) throw result.error;
      const servers = result.data?.iceServers;
      if (!Array.isArray(servers) || !servers.length) throw new Error('TURN response did not include ICE servers');
      meetingIceServers = servers;
      meetingTurnAvailable = true;
      console.info('Cloudflare TURN credentials loaded for this meeting.');
      return true;
    } catch (e) {
      meetingTurnAvailable = false;
      console.warn('Cloudflare TURN credentials unavailable; using STUN fallback.', e);
      return false;
    }
  }
  const setStatus = (id, text, bad=false) => { const el=$(id); if(el){el.textContent=text;el.style.color=bad?'#a52834':'';} };
  const say = (text,bad=false) => setStatus('room-message',text,bad);
  const friendly = e => window.jointExplainError ? window.jointExplainError(e,'Something went wrong. Please try again.') : (e?.message||'Something went wrong. Please try again.');
  async function waitClient(){
    for(let i=0;i<100;i++){ if(window.jointSupabaseConnection) return await window.jointSupabaseConnection; await new Promise(r=>setTimeout(r,100)); }
    throw new Error('Supabase connection did not initialize.');
  }

  function ensureRoomStickerViewer(){
    let overlay=document.getElementById('room-sticker-focus');
    if(overlay)return overlay;
    overlay=document.createElement('div');overlay.id='room-sticker-focus';overlay.className='room-sticker-viewer';overlay.hidden=true;
    overlay.innerHTML='<button type="button" class="room-sticker-viewer-close" data-room-sticker-close aria-label="Close enlarged sticker">×</button><div class="room-sticker-viewer-content"><div class="room-sticker-viewer-media room-sticker-focus-media"></div></div>';
    document.body.appendChild(overlay);return overlay;
  }
  function closeRoomStickerViewer(){const overlay=document.getElementById('room-sticker-focus');if(!overlay)return;const media=overlay.querySelector('.room-sticker-focus-media');media?.querySelectorAll('video').forEach(video=>{try{video.pause();video.removeAttribute('src');video.load();}catch(_){}});if(media)media.replaceChildren();overlay.hidden=true;document.body.classList.remove('room-sticker-viewer-open');}
  function openRoomStickerViewer(sticker){const overlay=ensureRoomStickerViewer(),media=overlay.querySelector('.room-sticker-focus-media');if(!media)return;media.replaceChildren();const clone=sticker.cloneNode(true);clone.classList.remove('room-sticker-message');clone.classList.add('room-sticker-viewer-media');clone.removeAttribute('loading');clone.style.cssText='display:block;max-width:min(88vw,760px);max-height:78vh;width:auto;height:auto;object-fit:contain;border-radius:14px';if(clone.tagName==='VIDEO'){clone.controls=false;clone.autoplay=true;clone.loop=true;clone.muted=true;clone.playsInline=true;clone.setAttribute('playsinline','');clone.play().catch(()=>{});}media.appendChild(clone);overlay.hidden=false;document.body.classList.add('room-sticker-viewer-open');}
  async function boot(){
    if(!meetingId) return;
    try {
      db=await waitClient(); const auth=await db.auth.getUser(); user=auth.data?.user;
      if(!user) return;
      await loadTurnIceServers();
      const enteredPrivateCode=sessionStorage.getItem('joint-private-meeting-code:'+meetingId)||'';
      const access=await db.rpc('joint_enter_meeting',{p_meeting_id:meetingId,p_invite_code:enteredPrivateCode||new URLSearchParams(location.search).get('code')||''});
      if(access.error || !access.data) throw access.error || new Error('Meeting not found, or the private invitation code is missing or incorrect.');
      // The access RPC can return either the meeting row itself or a wrapper
      // containing the row. Normalize both shapes so guests and hosts use the
      // same meeting metadata (including banner_url).
      let accessData=access.data;
      if(typeof accessData==='string'){try{accessData=JSON.parse(accessData);}catch(_){}}
      meeting=accessData?.meeting||accessData?.data?.meeting||accessData?.data||accessData;


      if(!meeting||typeof meeting!=='object') throw new Error('Meeting details could not be read.');
      host=meeting.host_id===user.id; chatLocked=!!meeting.chat_locked;
      if(['ended','cancelled'].includes(meeting.status)){say('This meeting has ended.');return;}
      const p=await db.from('joint_profiles').select('*').eq('id',user.id).maybeSingle(); profile=p.data||{};
      if(meeting.visibility==='private' && !host){
        const code=enteredPrivateCode||params.get('code')||'';
        const inv=await db.from('joint_meeting_invitations').select('id,status').eq('meeting_id',meetingId).eq('invitee_id',user.id).in('status',['pending','accepted']).maybeSingle();
        if(!inv.data && meeting.invite_code!==code){say('You need the host invitation to join this private room.',true);return;}
      }
      // Some guest access responses omit banner_url even though the meeting
      // card can read it. Fetch that single field as a fallback, then sign the
      // storage path using the same bucket used by the meeting cards.
      const banner=$('meeting-banner-view');
      if(banner){
        let bannerPath=meeting.banner_url||meeting.banner_path||meeting.banner_image_url||'';
        if(!bannerPath){
          try{
            const bannerRow=await db.from('joint_meetings').select('banner_url').eq('id',meetingId).maybeSingle();
            if(!bannerRow.error) bannerPath=bannerRow.data?.banner_url||'';
            else console.warn('Could not read meeting banner metadata for this participant:',bannerRow.error);
          }catch(error){console.warn('Meeting banner metadata fallback failed:',error);}
        }
        if(bannerPath){
          let bannerSrc='';
          if(/^https?:\/\//i.test(String(bannerPath))) bannerSrc=String(bannerPath);
          else {
            try{
              const signed=await db.storage.from('joint-meeting-media').createSignedUrl(bannerPath,3600);
              bannerSrc=signed.data?.signedUrl||'';
              if(signed.error) console.warn('Could not sign meeting banner URL:',signed.error);
            }catch(error){console.warn('Meeting banner URL signing failed:',error);}
          }
          if(bannerSrc){banner.src=bannerSrc;banner.hidden=false;banner.style.display='block';}
        }
      }
      if(host && $('host-live-controls')) $('host-live-controls').hidden=false;
      if(meeting.visibility==='private'&&!host) sessionStorage.removeItem('joint-private-meeting-code:'+meetingId);
      applyChatLockUI();
      if($('switch-room-format')) $('switch-room-format').value=meeting.room_type||'Video meeting';
      /* JOINT_MEETING_MESSAGE_CACHE_V1: show this user's last authorized room snapshot
         immediately after the server confirms room access; live data refreshes afterwards. */
      const roomCacheKey='joint_room_messages_v1:'+user.id+':'+meetingId;
      try {
        const cachedRoom=localStorage.getItem(roomCacheKey);
        const roomLog=$('room-chat-log');
        if(cachedRoom&&roomLog&&!roomLog.childElementCount){
          const parsed=JSON.parse(cachedRoom);
          if(parsed&&typeof parsed.html==='string'&&parsed.html.length<1500000){
            roomLog.innerHTML=parsed.html;
            roomLog.dataset.jointCachedRoom='1';
            roomLog.scrollTop=Number(parsed.scrollTop)||roomLog.scrollHeight;
          }
        }
      } catch(cacheError) { console.warn('JOINT room cache could not be restored.',cacheError); }
      bindActions(); await joinPresence(); await loadMessages(); await loadParticipants(); await loadMaterials();
      await connectRealtime();
      // Keep room updates working if Supabase Realtime is not enabled or its channel is blocked.
      pollTimer=setInterval(()=>{loadParticipants();if(!realtimeConnected)loadMessages();},realtimeConnected?12000:5000);
      joined=true;
      const fmt=meeting.room_type||'Video meeting';
      const desc=$('stage-description'); if(desc) desc.textContent=fmt+' · Live room connected. Start camera/microphone if this format uses audio/video.';
      const title=$('stage-title'); if(title) title.textContent=meeting.title||'Meeting stage';
    } catch(e){console.error('Meeting live tools failed',e);say('Live tools could not start: '+friendly(e),true);}
  }
  function bindActions(){
    $('room-chat-form')?.addEventListener('submit',sendText);
    $('room-chat-input')?.addEventListener('input',()=>{
      if(!activeRoomReplyId)return;
      const m=activeRoomReplyMessage||{},p=profileCache.get?.(m.user_id)||{};
      const handle=String(p.username||p.display_name||m.display_name||'member').trim().replace(/\\s+/g,'');
      if(!$('room-chat-input').value.trimStart().startsWith('@'+handle)){
        activeRoomReplyId=null;activeRoomReplyMessage=null;updateRoomReplyContext();
      }
    });
    $('room-reply-cancel')?.addEventListener('click',()=>{clearRoomReplyContext();});
    $('room-file')?.addEventListener('change',e=>{const f=e.target.files?.[0];if(f)sendFile(f);e.target.value='';});
    $('record-voice')?.addEventListener('click',startVoice);
    $('room-sticker-open')?.addEventListener('click',openMeetingStickers);
    $('room-sticker-close')?.addEventListener('click',()=>{const panel=$('room-sticker-panel');if(panel)panel.hidden=true;});
    $('start-live-media')?.addEventListener('click',()=>localStream?stopMedia(false):startMedia());
    $('stop-live-media')?.addEventListener('click',()=>stopMedia(true));
    $('apply-room-format')?.addEventListener('click',switchFormat);$('add-material')?.addEventListener('click',addMaterial);
    $('toggle-chat-lock')?.addEventListener('click',toggleChatLock);
    document.querySelectorAll('[data-toggle]').forEach(b=>b.addEventListener('click',()=>b.dataset.toggle==='hand'?toggleRaisedHand(b):toggleOwnTrack(b.dataset.toggle,b)));
    $('live-media-grid')?.addEventListener('click',e=>{const tile=e.target.closest('[data-focus-user]');if(tile&&!e.target.closest('button,a'))focusMedia(tile.dataset.focusUser);});
    $('live-media-grid')?.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-focus-user]')){e.preventDefault();focusMedia(e.target.dataset.focusUser);}});
    $('focus-close')?.addEventListener('click',closeFocus);
    $('live-media-focus')?.addEventListener('click',e=>{if(e.target.id==='live-media-focus')closeFocus();});
    document.addEventListener('click',async e=>{
      const expand=e.target.closest('[data-room-video-expand]');
      if(expand){openRoomVideoFocus(expand.closest('.room-video-frame')?.querySelector('video'));return;}
      if(e.target.closest('[data-room-video-focus-close]')||e.target.id==='room-video-focus'){closeRoomVideoFocus();return;}
      const sticker=e.target.closest('.room-sticker-message');
      if(sticker){openRoomStickerViewer(sticker);return;}
      if(e.target.closest('[data-room-sticker-close]')){closeRoomStickerViewer();}
    });
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeRoomVideoFocus();closeRoomStickerViewer();}});
    window.addEventListener('beforeunload',()=>{clearPendingRoomAttachment();cleanup();});
  }
  function applyChatLockUI(){
    chatLocked=!!meeting?.chat_locked;
    const controls=$('chat-lock-controls'),toggle=$('toggle-chat-lock'),notice=$('chat-locked-notice');
    if(controls)controls.hidden=!host;
    if(toggle){toggle.textContent=chatLocked?'🔓 Unlock chat':'🔒 Lock chat';toggle.setAttribute('aria-pressed',String(chatLocked));}
    if(notice){notice.hidden=!chatLocked;notice.textContent=chatLocked?'The host has locked the chat. Only the host can write or upload until the chat is unlocked.':'The chat is open.';}
    const disabled=chatLocked&&!host;
    ['room-chat-input','room-file','record-voice','room-sticker-open','room-material-title','room-material','add-material'].forEach(id=>{const el=$(id);if(el)el.disabled=disabled;});
    const form=$('room-chat-form');if(form)form.querySelectorAll('button[type="submit"]').forEach(b=>b.disabled=disabled);
    
    const status=$('chat-lock-status');if(status)status.textContent=chatLocked?'Chat locked':'Chat unlocked';
  }
  async function toggleChatLock(){
    if(!host||!meeting)return;
    const next=!chatLocked,button=$('toggle-chat-lock');if(button)button.disabled=true;
    try{
      const result=await db.from('joint_meetings').update({chat_locked:next}).eq('id',meetingId).eq('host_id',user.id).select('chat_locked').maybeSingle();
      if(result.error)throw result.error;
      if(!result.data)throw new Error('Only the meeting host can change the chat lock.');
      meeting.chat_locked=!!result.data.chat_locked;chatLocked=meeting.chat_locked;applyChatLockUI();
      channel?.send({type:'broadcast',event:'chat-lock',payload:{locked:chatLocked}});
    }catch(e){setStatus('chat-lock-status','Could not '+(next?'lock':'unlock')+' chat: '+friendly(e),true);}
    finally{if(button)button.disabled=false;}
  }
  async function chatWriteBlocked(){
    if(host)return false;
    if(chatLocked)return true;
    // Refresh the lock state before an upload/insert; the database trigger remains authoritative.
    const r=await db.from('joint_meetings').select('chat_locked').eq('id',meetingId).maybeSingle();
    if(!r.error&&r.data){chatLocked=!!r.data.chat_locked;meeting.chat_locked=chatLocked;applyChatLockUI();}
    return chatLocked;
  }
  async function joinPresence() {
    const displayName =
        profile.display_name ||
        user.user_metadata?.display_name ||
        user.email?.split('@')[0] ||
        'JOINT member';

    const avatarUrl =
        profile.avatar_url ||
        profile.photo_url ||
        null;

    const inviteCode =
        meeting.visibility === 'private'
            ? sessionStorage.getItem(
                'joint-private-meeting-code:' + meetingId
              ) || ''
            : '';

    const { data, error } = await db.rpc(
        'joint_register_meeting_live_participant',
        {
            p_meeting_id: meetingId,
            p_display_name: displayName,
            p_avatar_url: avatarUrl,
            p_invite_code: inviteCode
        }
    );

    if (error) {
        throw error;
    }

    if (!data?.ok) {
        throw new Error('Unable to register meeting presence.');
    }
  }
  async function connectRealtime(){
    channel=db.channel('joint-live-'+meetingId,{config:{broadcast:{self:false}}});
    channel.on('postgres_changes',{event:'*',schema:'public',table:'joint_meeting_room_messages',filter:'meeting_id=eq.'+meetingId},()=>loadMessages());
    channel.on('postgres_changes',{event:'*',schema:'public',table:'joint_meeting_live_participants',filter:'meeting_id=eq.'+meetingId},payload=>{loadParticipants();const r=payload.new;if(r?.user_id===user.id&&r.is_kicked){say('The host removed you from this meeting.',true);stopMedia();setTimeout(()=>location.href='meetings.html',1000);} if(r?.user_id===user.id&&r.is_muted){localStream?.getAudioTracks().forEach(t=>t.enabled=false);document.querySelectorAll('[data-toggle="mic"],[data-own-mic]').forEach(b=>b.textContent=b.hasAttribute('data-toggle')?'🔇':'Unmute mic');say('The host muted your microphone.');}});
    channel.on('postgres_changes',{event:'UPDATE',schema:'public',table:'joint_meetings',filter:'id=eq.'+meetingId},payload=>{if(payload.new){meeting={...meeting,...payload.new};if(payload.new.room_type)renderFormat();if(typeof payload.new.chat_locked==='boolean'){chatLocked=payload.new.chat_locked;applyChatLockUI();}}});
    channel.on('broadcast',{event:'participant-left'},({payload})=>{if(payload?.user_id&&payload.user_id!==user.id)removeRemoteMeetingParticipant(payload.user_id);});
    channel.on('broadcast',{event:'host-stop-all-media'},({payload})=>{if(host||payload?.from===user.id)return;stopMedia(false);say('The host stopped cameras and microphones for this meeting.');});
    channel.on('broadcast',{event:'signal'},async ({payload})=>handleSignal(payload));
    channel.on('broadcast',{event:'mic-state'},({payload})=>{if(!payload?.user_id)return;micStates.set(payload.user_id,!!payload.enabled);const tile=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(payload.user_id)}"]`);const stream=payload.user_id===user.id?localStream:remoteStreams.get(payload.user_id);updateLiveAudioActivity(tile,payload.user_id,stream);});
    channel.on('broadcast',{event:'hand-state'},({payload})=>{if(!payload?.user_id)return;if(payload.raised)raisedHands.add(payload.user_id);else raisedHands.delete(payload.user_id);updateHandBadges();});
    channel.on('broadcast',{event:'room-format'},({payload})=>{if(payload?.room_type){meeting.room_type=payload.room_type;renderFormat();}});
    channel.on('broadcast',{event:'chat-lock'},({payload})=>{if(typeof payload?.locked==='boolean'){chatLocked=payload.locked;meeting.chat_locked=chatLocked;applyChatLockUI();}});
    channel.on('broadcast',{event:'participant-hello'},async ({payload})=>{if(payload?.user_id&&payload.user_id!==user.id&&localStream&&user.id.localeCompare(payload.user_id)<0) await makeOffer(payload.user_id);});
    channel.on('postgres_changes',{event:'UPDATE',schema:'public',table:'joint_meeting_live_participants',filter:'meeting_id=eq.'+meetingId},payload=>{
      const row=payload.new;if(row?.user_id){if(row.is_muted===true){micStates.set(row.user_id,false);const tile=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(row.user_id)}"]`);updateLiveAudioActivity(tile,row.user_id,remoteStreams.get(row.user_id));}if(row.user_id!==user.id&&(row.left_at||row.is_kicked))removeRemoteMeetingParticipant(row.user_id);}
    });
    channel.on('postgres_changes',{event:'DELETE',schema:'public',table:'joint_meeting_live_participants',filter:'meeting_id=eq.'+meetingId},payload=>{
      const row=payload.old;if(row?.user_id&&row.user_id!==user.id)removeRemoteMeetingParticipant(row.user_id);
    });
    const status=await new Promise(resolve=>{channel.subscribe(s=>{if(s==='SUBSCRIBED')resolve(s); if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')resolve(s);});setTimeout(()=>resolve('TIMEOUT'),10000);});
    if(status!=='SUBSCRIBED'){
      console.warn('JOINT meeting Realtime unavailable; using database polling fallback.',status);
      if(channel){try{await db.removeChannel(channel);}catch(_){}}
      channel=null;realtimeConnected=false;
      return false;
    }
    realtimeConnected=true;
    channel.send({type:'broadcast',event:'participant-hello',payload:{user_id:user.id}});
    channel.send({type:'broadcast',event:'hand-state',payload:{user_id:user.id,raised:raisedHands.has(user.id)}});
    if(localStream){const members=await db.from('joint_meeting_live_participants').select('user_id').eq('meeting_id',meetingId).is('left_at',null).eq('is_kicked',false);for(const member of (members.data||[])){if(member.user_id!==user.id&&user.id.localeCompare(member.user_id)<0)await makeOffer(member.user_id);}}
    return true;
  }
  function removeRemoteMeetingParticipant(id){
    if(!id)return;
    const peer=peers.get(id);if(peer){try{peer.close();}catch(_){}peers.delete(id);}
    const stream=remoteStreams.get(id);if(stream)stream.getTracks().forEach(track=>{try{track.stop();}catch(_){}});
    remoteStreams.delete(id);pendingCandidates.delete(id);
    document.querySelectorAll(`[data-video-user="${CSS.escape(id)}"]`).forEach(tile=>tile.remove());
    document.querySelectorAll(`audio[data-audio-user="${CSS.escape(id)}"]`).forEach(audio=>{audio.pause();audio.srcObject=null;audio.remove();});
    raisedHands.delete(id);updateHandBadges();loadParticipants();
  }
  async function loadParticipants(){
    const target=$('live-participants'); if(!target||!db)return;
    const r=await db.from('joint_meeting_live_participants').select('*').eq('meeting_id',meetingId).is('left_at',null).eq('is_kicked',false).order('joined_at');
    if(r.error){target.textContent='Participants unavailable: '+friendly(r.error);return;}
    const rows=r.data||[]; const ids=rows.map(x=>x.user_id).filter(Boolean);
    let profiles={}; if(ids.length){const pr=await db.from('joint_profiles').select('id,display_name,avatar_url,photo_url,username').in('id',ids);(pr.data||[]).forEach(p=>{profiles[p.id]=p;profileCache.set(p.id,p);});}
    target.innerHTML=rows.map(row=>{const p=profiles[row.user_id]||{},name=p.display_name||p.username||row.display_name||'JOINT member',avatar=p.avatar_url||p.photo_url||row.avatar_url,href='member-profile.html?id='+encodeURIComponent(row.user_id);return `<article class="participant" data-member="${esc(row.user_id)}"><a class="participant-profile-link" href="${href}" aria-label="Open ${esc(name)} profile">${avatar?`<img src="${esc(avatar)}" alt="${esc(name)} profile picture">`:'<span style="font-size:28px">👤</span>'}</a><a class="participant-name-link" href="${href}"><strong>${esc(name)}${row.user_id===meeting.host_id?' · Host':''}</strong></a><div class="muted">${row.is_muted?'🔇 Muted':'🟢 Joined'}${row.user_id===user.id?' · You':''}</div>${host&&row.user_id!==user.id?`<div class="post-tools"><button type="button" class="secondary" data-mute="${esc(row.user_id)}">${row.is_muted?'Unmute':'Mute'}</button><button type="button" class="danger" data-kick="${esc(row.user_id)}">Remove</button></div>`:''}</article>`;}).join('')||'<p>No participants yet.</p>';
    target.querySelectorAll('[data-mute]').forEach(b=>b.onclick=()=>moderate(b.dataset.mute,'mute',b));target.querySelectorAll('[data-kick]').forEach(b=>b.onclick=()=>moderate(b.dataset.kick,'kick',b));
    const grid=$('live-media-grid'); if(grid){ensureLocalTile();const existing=new Set([...grid.querySelectorAll('[data-video-user]')].map(x=>x.dataset.videoUser)); for(const row of rows){if(row.user_id===user.id||existing.has(row.user_id))continue; const stream=remoteStreams.get(row.user_id);if(stream)addRemoteVideo(row.user_id,stream,profiles[row.user_id]?.display_name||row.display_name||'Participant');} rows.forEach(row=>{if(!micStates.has(row.user_id))micStates.set(row.user_id,!row.is_muted);const tile=grid.querySelector(`[data-video-user="${CSS.escape(row.user_id)}"]`);if(tile){participantIdentity(tile,row.user_id,profiles[row.user_id]?.username||profiles[row.user_id]?.display_name||row.display_name||'Participant');const tools=tile.querySelector('.tile-admin-tools');if(tools)tools.remove();if(host&&row.user_id!==user.id){const actions=document.createElement('div');actions.className='tile-admin-tools';actions.innerHTML=`<button type="button" class="danger" data-tile-kick="${esc(row.user_id)}">Remove</button>`;tile.append(actions);actions.querySelector('[data-tile-kick]').onclick=()=>moderate(row.user_id,'kick',actions.querySelector('[data-tile-kick]'));}}});}
  }
  async function moderate(id,action,button){
    if(!host)return; const label=action==='kick'?'Remove this member from the meeting?':'Change this member’s microphone mute status?';if(!(await window.jointConfirm(label)))return;button.disabled=true;
    const current=(await db.from('joint_meeting_live_participants').select('is_muted').eq('meeting_id',meetingId).eq('user_id',id).maybeSingle()).data;
    const changes=action==='kick'?{is_kicked:true,left_at:new Date().toISOString()}:{is_muted:!current?.is_muted};
    const r=await db.from('joint_meeting_live_participants').update(changes).eq('meeting_id',meetingId).eq('user_id',id);
    if(r.error){window.jointAlert('Moderation failed: '+friendly(r.error));button.disabled=false;return;}setStatus('moderation-status',action==='kick'?'Member removed.':'Mute status updated.');await loadParticipants();
  }
  const formatRoomAudioTime=value=>{const n=Math.max(0,Math.floor(Number(value)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');};
  function bindRoomAudioControls(target){
    target.querySelectorAll('[data-room-audio-play]').forEach(button=>{const wrap=button.closest('.room-audio-wrap'),audio=wrap?.querySelector('audio');if(!audio)return;const sync=()=>{button.textContent=audio.paused?'▶':'Ⅱ';const clock=wrap.querySelector('.room-audio-clock');if(clock)clock.textContent=formatRoomAudioTime(audio.currentTime)+' / '+(Number.isFinite(audio.duration)?formatRoomAudioTime(audio.duration):'0:00');const progress=wrap.querySelector('[data-room-audio-progress]');if(progress&&Number.isFinite(audio.duration)&&audio.duration>0)progress.value=String(audio.currentTime/audio.duration*100);};button.onclick=()=>audio.paused?audio.play().catch(()=>setStatus('upload-status','Could not play this voice note.',true)):audio.pause();['play','pause','ended','timeupdate','loadedmetadata'].forEach(ev=>audio.addEventListener(ev,sync));sync();});
    target.querySelectorAll('[data-room-audio-progress]').forEach(range=>{const audio=range.closest('.room-audio-wrap')?.querySelector('audio');if(audio)range.addEventListener('input',()=>{if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=audio.duration*Number(range.value)/100;});});
    target.querySelectorAll('[data-room-audio-menu-toggle]').forEach(button=>button.onclick=()=>{const wrap=button.closest('.room-audio-wrap'),menu=wrap?.querySelector('.room-audio-menu');target.querySelectorAll('.room-audio-menu').forEach(x=>{if(x!==menu)x.hidden=true;});if(!menu)return;const opening=menu.hidden;menu.hidden=!opening;if(!opening)return;menu.style.visibility='hidden';menu.style.left='12px';menu.style.top='12px';requestAnimationFrame(()=>{const rect=button.getBoundingClientRect(),width=menu.getBoundingClientRect().width||205,height=menu.getBoundingClientRect().height||190,gap=8,pad=12;let left=rect.right+gap;if(left+width>innerWidth-pad)left=rect.left-width-gap;if(left<pad)left=Math.min(Math.max(pad,rect.right-width),innerWidth-width-pad);let top=rect.bottom+gap;if(top+height>innerHeight-pad)top=Math.max(pad,rect.top-height-gap);menu.style.left=Math.round(left)+'px';menu.style.top=Math.round(top)+'px';menu.style.visibility='visible';});});
    target.querySelectorAll('[data-room-audio-speed]').forEach(button=>button.onclick=()=>{const audio=button.closest('.room-audio-wrap')?.querySelector('audio');if(audio)audio.playbackRate=Number(button.dataset.roomAudioSpeed)||1;button.closest('.room-audio-menu')?.querySelectorAll('[data-room-audio-speed]').forEach(x=>x.style.outline=x===button?'2px solid #6335c7':'none');});
    target.querySelectorAll('[data-room-audio-seek]').forEach(range=>{const wrap=range.closest('.room-audio-wrap'),audio=wrap?.querySelector('audio'),time=wrap?.querySelector('[data-room-audio-time]');const update=()=>{if(!audio||!Number.isFinite(audio.duration))return;range.max=String(audio.duration);range.value=String(audio.currentTime);if(time)time.textContent=formatRoomAudioTime(audio.currentTime)+' / '+formatRoomAudioTime(audio.duration);};audio?.addEventListener('loadedmetadata',update);audio?.addEventListener('timeupdate',update);update();range.addEventListener('input',()=>{if(audio&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,Math.max(0,Number(range.value)));update();});});
    target.querySelectorAll('[data-room-audio-download]').forEach(button=>button.onclick=async()=>{const audio=button.closest('.room-audio-wrap')?.querySelector('audio');if(!audio?.src)return;try{const response=await fetch(audio.src);if(!response.ok)throw new Error('Download unavailable');const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='joint-meeting-voice-note.'+(blob.type.includes('mp4')?'m4a':'webm');document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){window.open(audio.src,'_blank','noopener');setStatus('upload-status','If download did not start, save the audio from the opened page.',true);}});
  }
  function updateRoomReplyContext(){
    const box=$('room-reply-context'),label=$('room-reply-context-label'),preview=$('room-reply-context-preview');
    if(!box)return;
    if(!activeRoomReplyId){box.hidden=true;return;}
    const m=activeRoomReplyMessage||{}, prof=profileCache.get?.(m.user_id)||{};
    const name=prof.display_name||prof.username||m.display_name||'Meeting member';
    if(label)label.textContent='Replying to '+name;
    if(preview)preview.textContent=String(m.body||({image:'Photo',video:'Video',audio:'Voice note'}[m.message_type]||'Message')).slice(0,140);
    box.hidden=false;
  }
  function clearRoomReplyContext(){
    activeRoomReplyId=null;activeRoomReplyMessage=null;updateRoomReplyContext();
    const input=$('room-chat-input');if(input){input.value=input.value.replace(/^@[^\\s]+\\s*/,'');input.placeholder='Write a message…';}
  }
  async function loadMessages(){
    const target=$('room-chat-log');if(!target||!db)return;
    const r=await db.from('joint_meeting_room_messages').select('*').eq('meeting_id',meetingId).eq('is_deleted',false).order('created_at',{ascending:true}).limit(500);
    if(r.error){target.textContent='Room messages unavailable: '+friendly(r.error);return;}
    const rows=r.data||[],ids=[...new Set(rows.map(x=>x.user_id).filter(Boolean))];let profiles={};
    if(ids.length){const p=await db.from('joint_profiles').select('*').in('id',ids);(p.data||[]).forEach(x=>profiles[x.id]=x);}
    const messageIds=rows.map(x=>x.id);let reactions=[];
    if(messageIds.length){const rr=await db.from('joint_meeting_message_reactions').select('message_id,user_id,reaction').in('message_id',messageIds);if(!rr.error)reactions=rr.data||[];}
    const chatRows=rows.filter(m=>m.message_type!=='link');const roots=chatRows.filter(m=>!m.reply_to_message_id), replies=chatRows.filter(m=>m.reply_to_message_id);
    const reactionChoices=[['👍','Up like'],['👎','Down like'],['❤️','Love'],['🗳️','Vote'],['😡','Angry'],['😊','Happy'],['😂','Laugh'],['😢','Cry'],['🫂','Care']];
    const reactionsFor=m=>{const list=reactions.filter(x=>String(x.message_id)===String(m.id));const counts=reactionChoices.map(([emoji,label])=>{const matching=list.filter(x=>x.reaction===emoji);return matching.length?`<button type="button" class="room-reaction-count ${matching.some(x=>x.user_id===user.id)?'is-mine':''}" data-react="${esc(m.id)}" data-emoji="${emoji}" title="${label}">${emoji} <span>${matching.length}</span></button>`:''}).join('');return `<div class="room-reactions"><button type="button" class="room-reaction-open secondary" data-reaction-open="${esc(m.id)}" aria-label="React to message" title="Add reaction">＋</button><div class="room-reaction-picker" data-reaction-picker="${esc(m.id)}" hidden>${reactionChoices.map(([emoji,label])=>`<button type="button" data-react="${esc(m.id)}" data-emoji="${emoji}" title="${label}" aria-label="${label}">${emoji}</button>`).join('')}</div>${counts}</div>`;};
    const contentFor=async m=>{
      const prof=profiles[m.user_id]||{},name=prof.display_name||prof.username||m.display_name||'JOINT member';let content='';
      if(m.message_type==='text'&&String(m.body||'').startsWith('JOINT_CHAT_STICKER::')){try{const sticker=JSON.parse(String(m.body).slice('JOINT_CHAT_STICKER::'.length)),stickerUrl=String(sticker.media_url||''),isVideo=String(sticker.media_type||'').startsWith('video/')||/\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(stickerUrl);content=stickerUrl?`${isVideo?`<video class="room-sticker-message" src="${esc(stickerUrl)}" autoplay muted loop playsinline></video>`:`<img class="room-sticker-message" src="${esc(stickerUrl)}" alt="Sticker" loading="lazy">`}${sticker.caption?`<p class="room-post-body">${esc(sticker.caption)}</p>`:''}`:'<p>Sticker unavailable.</p>';}catch(_){content='<p>Sticker unavailable.</p>';}}else if(m.message_type==='text')content=`<p class="room-post-body">${esc(m.body||'')}</p>`;
      else if(['image','video','audio'].includes(m.message_type)){
        let url='',mediaError='';if(m.media_path){try{const signed=await db.storage.from('joint-meeting-media').createSignedUrl(m.media_path,3600);if(signed.error){mediaError=signed.error.message||String(signed.error);console.error('Meeting media signed URL failed',m.id,m.media_path,signed.error);}else url=signed.data?.signedUrl||'';}catch(e){mediaError=e?.message||String(e);console.error('Meeting media signed URL exception',m.id,m.media_path,e);}}if(!url&&m.media_url)url=m.media_url;
        let posterUrl='',visibleBody=String(m.body||'');
        if(m.message_type==='video'){
          const marker='JOINT_MEETING_THUMBNAIL::';
          const markerLine=visibleBody.split(/\r?\n/).find(line=>line.trim().startsWith(marker));
          const thumbnailPath=markerLine?markerLine.slice(marker.length).trim():'';
          // Never block message rendering on a thumbnail/video download. The
          // cached message list appears first; poster retrieval continues after paint.
          visibleBody=visibleBody.split(/\r?\n/).filter(line=>!line.trim().startsWith(marker)).join('\n');
        }
        if(m.message_type==='image')content=url?`<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="Image shared by ${esc(name)}" loading="lazy"></a>`:`<p class="muted">Image unavailable${mediaError?': '+esc(mediaError):'. Check meeting media Storage permissions.'}</p>`;
        else if(m.message_type==='video')content=url?`<div class="room-video-frame"><video class="joint-video-preview" src="${esc(url)}" ${posterUrl?`poster="${esc(posterUrl)}"`:''} ${(()=>{const marker='JOINT_MEETING_THUMBNAIL::';const line=String(m.body||'').split(/\r?\n/).find(x=>x.trim().startsWith(marker));const path=line?line.slice(marker.length).trim():'';return path?`data-poster-path="${esc(path)}"`:''})()} data-media-path="${esc(m.media_path||'')}" controls playsinline preload="metadata" controlslist="nofullscreen nodownload noplaybackrate noremoteplayback"></video><button type="button" class="room-video-expand" data-room-video-expand aria-label="Open video full screen" title="Open full screen">⛶</button></div>`:`<p class="muted">Video unavailable${mediaError?': '+esc(mediaError):'. Check meeting media Storage permissions.'}</p>`;
        else content=url?`<div class="room-audio-wrap"><button type="button" class="room-audio-play" data-room-audio-play="${esc(m.id)}" aria-label="Play voice note">▶</button><input class="room-audio-progress" type="range" min="0" max="100" value="0" step="0.1" data-room-audio-progress="${esc(m.id)}" aria-label="Voice note progress"><span class="room-audio-clock">0:00 / 0:00</span><audio class="room-audio-source" src="${esc(url)}" preload="metadata"></audio><button type="button" class="room-audio-menu-button" data-room-audio-menu-toggle="${esc(m.id)}" aria-label="Voice note options">⋮</button><div class="room-audio-menu" data-room-audio-menu="${esc(m.id)}" hidden><button type="button" data-room-audio-download>Download voice note</button><label>Playback speed</label><div class="room-speed-options"><button type="button" data-room-audio-speed="1">1×</button><button type="button" data-room-audio-speed="1.25">1.25×</button><button type="button" data-room-audio-speed="1.5">1.5×</button><button type="button" data-room-audio-speed="2">2×</button></div><label>Start playback position</label><input class="room-audio-seek" type="range" min="0" max="100" value="0" step="0.1" data-room-audio-seek><small data-room-audio-time>0:00</small></div></div>`:`<p class="muted room-media-error">Voice note unavailable${mediaError?': '+esc(mediaError):'. Signed URL was not returned.'}</p>`;
        if(visibleBody&&visibleBody!=='Voice note')content+=`<p class="muted">${esc(visibleBody)}</p>`;
      } else if(m.message_type==='link')content=`<p><a href="${esc(m.body||m.media_url||'#')}" target="_blank" rel="noopener">${esc(m.body||m.media_url||'Open link')}</a></p>`;
      else content=`<p>${esc(m.body||'Attachment')}</p>`;
      return content;
    };
    const renderOne=async(m,isReply=false)=>{
      const prof=profiles[m.user_id]||{},name=prof.display_name||prof.username||m.display_name||'JOINT member';
      const href='member-profile.html?id='+encodeURIComponent(m.user_id||'');
      const avatar=prof.avatar_url||prof.photo_url||prof.profile_image_url||prof.profile_picture_url||prof.image_url||prof.picture_url||'';
      const content=await contentFor(m),time=new Date(m.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
      const childReplies=isReply?[]:replies.filter(x=>String(x.reply_to_message_id)===String(m.id));
      const nestedParts=await Promise.all(childReplies.map(child=>renderOne(child,true)));const nested=nestedParts.join('');
      return `<article class="room-post ${isReply?'room-post-reply':''}" data-message-id="${esc(m.id)}"><div class="room-post-author"><a class="room-post-avatar" href="${href}" aria-label="Open ${esc(name)} profile">${avatar?`<img src="${esc(avatar)}" alt="${esc(name)} profile picture">`:'<span>👤</span>'}</a><div><a class="room-post-name" href="${href}">${esc(name)}</a><span class="muted"> · ${esc(time)}</span></div></div>${content}${reactionsFor(m)}<div class="room-post-actions"><button type="button" class="room-reply-btn secondary" data-reply="${esc(m.id)}">Reply</button>${host?`<button type="button" class="secondary" data-delete-message="${esc(m.id)}">Delete message</button>`:''}</div>${!isReply?`<div class="room-inline-replies">${nested}</div>`:''}</article>`;
    };
    const rendered=await Promise.all(roots.map(m=>renderOne(m)));
    const wasNearBottom=target.scrollHeight-target.scrollTop-target.clientHeight<80;
    target.innerHTML=rendered.join('')||'<p class="muted">No messages yet. Start the conversation.</p>';
    // Resolve video posters after the chat is visible; never download full videos just to paint a thumbnail.
    target.querySelectorAll('video.joint-video-preview[data-poster-path]').forEach(video=>{
      const path=video.dataset.posterPath;
      if(!path||video.poster)return;
      getMeetingPosterObjectUrl(path).then(poster=>{
        if(poster&&video.isConnected&&!video.poster)video.poster=poster;
      }).catch(error=>console.warn('Meeting thumbnail will load later.',error));
    });
    wireJointVideoFrames(target);
    bindRoomAudioControls(target);
    updateRoomReplyContext();
    if(wasNearBottom)target.scrollTop=target.scrollHeight;
    applyChatLockUI();
    target.querySelectorAll('[data-reply]').forEach(b=>b.onclick=()=>{
      const selected=rows.find(m=>String(m.id)===String(b.dataset.reply));if(!selected)return;
      activeRoomReplyId=selected.id;activeRoomReplyMessage=selected;updateRoomReplyContext();
      const prof=profiles[selected.user_id]||{},handle=String(prof.username||prof.display_name||selected.display_name||'member').trim().replace(/\\s+/g,'');
      const input=$('room-chat-input');if(input){const mention='@'+handle;input.value=input.value.trim()?mention+' '+input.value:mention+' ';input.focus();}
      $('room-chat-form')?.scrollIntoView({behavior:'smooth',block:'nearest'});
    });
    target.querySelectorAll('[data-reaction-open]').forEach(b=>b.onclick=()=>{const box=target.querySelector(`[data-reaction-picker="${CSS.escape(b.dataset.reactionOpen)}"]`);if(box)box.hidden=!box.hidden;});
    target.querySelectorAll('[data-react]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const messageId=b.dataset.react,emoji=b.dataset.emoji;const existing=reactions.find(x=>String(x.message_id)===String(messageId)&&x.user_id===user.id&&x.reaction===emoji);let res;if(existing)res=await db.from('joint_meeting_message_reactions').delete().eq('message_id',messageId).eq('user_id',user.id).eq('reaction',emoji);else res=await db.from('joint_meeting_message_reactions').insert({meeting_id:meetingId,message_id:messageId,user_id:user.id,reaction:emoji});if(res?.error)throw res.error;await loadMessages();}catch(e){console.warn('JOINT meeting reaction was not saved. It may already exist or the connection may have failed.',e);b.disabled=false;}});
    target.querySelectorAll('[data-delete-message]').forEach(b=>b.onclick=async()=>{if(!(await window.jointConfirm('Delete this message for everyone?')))return;const d=await db.from('joint_meeting_room_messages').update({is_deleted:true,body:'',media_path:null,media_url:null}).eq('id',b.dataset.deleteMessage).eq('meeting_id',meetingId);if(d.error)window.jointAlert('Could not delete message: '+friendly(d.error));else await loadMessages();});
    try {
      localStorage.setItem('joint_room_messages_v1:'+user.id+':'+meetingId,
        JSON.stringify({html:target.innerHTML,scrollTop:target.scrollTop,updatedAt:Date.now()}));
    } catch(cacheError) { console.warn('JOINT room messages could not be cached.',cacheError); }

  }
  function clearPendingRoomAttachment(){
    if(pendingRoomPreviewUrl){URL.revokeObjectURL(pendingRoomPreviewUrl);pendingRoomPreviewUrl='';}
    pendingRoomAttachment=null;
    const preview=$('room-pending-preview');if(preview){preview.replaceChildren();preview.hidden=true;}
    const input=$('room-file');if(input)input.value='';
  }
  function renderPendingRoomAttachment(){
    const target=$('room-pending-preview');if(!target||!pendingRoomAttachment)return;
    target.replaceChildren();target.hidden=false;
    const item=pendingRoomAttachment,thumb=document.createElement('div');thumb.className='room-pending-thumb';
    if(item.kind==='audio'){
      thumb.classList.add('room-pending-audio');
      const play=document.createElement('button');play.type='button';play.className='room-voice-play';play.setAttribute('aria-label','Play voice note preview');play.title='Play voice note';play.textContent='▶';
      const preview=$('room-voice-preview');
      if(preview&&item.file){
        if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);
        voicePreviewUrl=URL.createObjectURL(item.file);preview.src=voicePreviewUrl;preview.preload='auto';preview.hidden=true;preview.load();
        const sync=()=>{play.textContent=preview.paused?'▶':'Ⅱ';play.setAttribute('aria-label',preview.paused?'Play voice note preview':'Pause voice note preview');play.title=preview.paused?'Play voice note':'Pause voice note';};
        play.addEventListener('click',async()=>{try{if(preview.paused){preview.load();await preview.play();}else preview.pause();sync();}catch(e){console.warn('Inline voice preview playback failed; retrying with a dedicated JOINT audio player.',e);try{if(!play._fallback){play._fallback=new Audio(voicePreviewUrl);play._fallback.preload='auto';play._fallback.addEventListener('ended',sync);}await play._fallback.play();play.textContent='Ⅱ';}catch(err){console.warn('Voice preview could not be played by this device.',err);setStatus('upload-status','Preview playback is unavailable on this device. The voice note is still ready to send.');}}});
        preview.addEventListener('play',sync);preview.addEventListener('pause',sync);preview.addEventListener('ended',sync);sync();
      }
      thumb.append(play);
    }
    else if(item.kind==='sticker'&&item.mediaType.startsWith('video/')){const v=document.createElement('video');v.src=item.url;v.muted=true;v.loop=true;v.autoplay=true;v.playsInline=true;v.className='room-pending-thumb';thumb.replaceWith(v);}
    else if(item.kind==='sticker'||item.kind==='image'){const img=document.createElement('img');img.src=item.url;img.alt=item.kind==='sticker'?'Sticker preview':'Image preview';img.className='room-pending-thumb';thumb.replaceWith(img);}
    else if(item.kind==='video'&&item.posterUrl){const img=document.createElement('img');img.src=item.posterUrl;img.alt='Video thumbnail';img.className='room-pending-thumb';thumb.replaceWith(img);}
    else if(item.kind==='video'){thumb.textContent='▶';thumb.classList.add('room-pending-audio');}
    else {thumb.textContent='♫';thumb.classList.add('room-pending-audio');}
    const meta=document.createElement('div');meta.className='room-pending-meta';
    const title=document.createElement('strong');title.textContent=item.kind==='audio'?'JOINT voice note':item.kind==='sticker'?'Animated sticker':item.file?.name||'Attachment';
    const sub=document.createElement('span');sub.textContent='Ready to share · Add a message above';
    meta.append(title,sub);
    const remove=document.createElement('button');remove.type='button';remove.className='room-pending-remove';remove.setAttribute('aria-label','Remove attachment');remove.textContent='×';remove.addEventListener('click',()=>{clearPendingRoomAttachment();setStatus('upload-status','Attachment removed.');});
    target.append(thumb,meta,remove);
  }
  function queueRoomAttachment(item){
    clearPendingRoomAttachment();pendingRoomAttachment=item;renderPendingRoomAttachment();
    setStatus('upload-status','Attachment ready. Add a message above, then tap Send message.');
  }
  async function sendQueuedRoomAttachment(caption){
    const item=pendingRoomAttachment;if(!item)return false;
    if(await isMuted()){setStatus('upload-status','You are muted by the host and cannot send messages.',true);return false;}
    if(await chatWriteBlocked()){setStatus('upload-status','The host has locked the chat. Only the host can write or upload.',true);return false;}
    let path=null,thumbnailPath=null;
    try{
      const common={meeting_id:meetingId,user_id:user.id,display_name:profile.display_name||user.email?.split('@')[0]||'JOINT member',body:caption||''};
      if(item.kind==='sticker'){
        common.message_type='text';common.body='JOINT_CHAT_STICKER::'+JSON.stringify({name:item.name,media_url:item.url,media_type:item.mediaType,caption:caption||''});
      }else{
        const file=item.file,ext=(file.name.split('.').pop()||'bin').replace(/[^a-z0-9]/gi,'').toLowerCase()||'bin';
        path=`room/${meetingId}/${user.id}/${crypto.randomUUID()}.${ext}`;
        const up=await db.storage.from('joint-meeting-media').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false,cacheControl:'3600'});
        if(up.error)throw up.error;
        common.message_type=item.kind==='audio'?'audio':item.kind;
        common.media_path=path;
        if(item.kind==='video'&&item.posterBlob){
          thumbnailPath=path.replace(/(\.[^./]+)?$/,'-thumbnail.jpg');
          const tu=await db.storage.from('joint-meeting-media').upload(thumbnailPath,item.posterBlob,{contentType:'image/jpeg',upsert:false,cacheControl:'3600'});
          if(tu.error){console.warn('Meeting video thumbnail upload failed',tu.error);thumbnailPath=null;}
        }
        if(item.kind==='video'&&thumbnailPath)common.body=(caption?caption+'\n':'')+'JOINT_MEETING_THUMBNAIL::'+thumbnailPath;
        if(item.kind==='audio'&&!caption)common.body='Voice note';
      }
      if(activeRoomReplyId)common.reply_to_message_id=activeRoomReplyId;
      const ins=await db.from('joint_meeting_room_messages').insert(common);if(ins.error)throw ins.error;
      clearPendingRoomAttachment();resetMeetingVoice();const input=$('room-chat-input');if(input)input.value='';
      clearRoomReplyContext();setStatus('upload-status','Message shared.');await loadMessages();return true;
    }catch(error){
      const paths=[path,thumbnailPath].filter(Boolean);if(paths.length)try{await db.storage.from('joint-meeting-media').remove(paths);}catch(_){}
      console.error('JOINT meeting attachment share failed',error);setStatus('upload-status','Could not share attachment: '+friendly(error),true);return false;
    }
  }
  async function sendText(e){e.preventDefault();const input=$('room-chat-input'),body=input?.value.trim()||'';if(pendingRoomAttachment){await sendQueuedRoomAttachment(body);return;}if(!body)return;if(await isMuted())return setStatus('upload-status','You are muted by the host and cannot send messages.',true);if(await chatWriteBlocked())return setStatus('upload-status','The host has locked the chat. Only the host can write or upload.',true);const payload={meeting_id:meetingId,user_id:user.id,display_name:profile.display_name||user.email?.split('@')[0]||'JOINT member',message_type:'text',body};if(activeRoomReplyId)payload.reply_to_message_id=activeRoomReplyId;const result=await db.from('joint_meeting_room_messages').insert(payload);if(result.error){setStatus('upload-status','Message was not sent: '+friendly(result.error),true);return;}input.value='';clearRoomReplyContext();setStatus('upload-status','');await loadMessages();}
  async function isMuted(){const r=await db.from('joint_meeting_live_participants').select('is_muted,is_kicked').eq('meeting_id',meetingId).eq('user_id',user.id).maybeSingle();if(r.data?.is_kicked){location.href='meetings.html';return true;}return !!r.data?.is_muted;}

  // Meeting-room video poster support. Downloading through Supabase Storage avoids
  // cross-origin canvas restrictions that can leave Android-uploaded videos black.
  const meetingPosterObjectUrls=new Map();
  async function createMeetingVideoThumbnail(file){
    let objectUrl='';
    try{
      objectUrl=URL.createObjectURL(file);
      return await new Promise(resolve=>{
        const video=document.createElement('video');let settled=false,capturing=false;
        const timer=setTimeout(()=>finish(null),18000);
        const finish=value=>{
          if(settled)return;settled=true;clearTimeout(timer);
          try{video.pause();video.removeAttribute('src');video.load();}catch(_){}
          resolve(value);
        };
        const capture=()=>{
          if(settled||capturing||!video.videoWidth||!video.videoHeight||video.readyState<2)return;
          capturing=true;
          try{
            const scale=Math.min(1,640/video.videoWidth,360/video.videoHeight);
            const canvas=document.createElement('canvas');
            canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
            canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
            const context=canvas.getContext('2d');
            if(!context){capturing=false;return;}
            context.drawImage(video,0,0,canvas.width,canvas.height);
            canvas.toBlob(blob=>{
              if(blob&&blob.size>1000)finish(blob);
              else{capturing=false;}
            },'image/jpeg',0.84);
          }catch(error){capturing=false;console.warn('JOINT meeting video frame capture failed.',error);}
        };
        video.muted=true;video.defaultMuted=true;video.playsInline=true;
        video.setAttribute('playsinline','');video.setAttribute('webkit-playsinline','');
        video.preload='auto';
        ['loadeddata','canplay','seeked','timeupdate'].forEach(type=>video.addEventListener(type,capture));
        video.addEventListener('error',()=>finish(null),{once:true});
        video.addEventListener('loadedmetadata',()=>{
          try{
            if(Number.isFinite(video.duration)&&video.duration>0)
              video.currentTime=Math.min(0.8,Math.max(0.15,video.duration*0.08));
          }catch(_){}
          const playback=video.play();if(playback?.catch)playback.catch(()=>{});
          if(typeof video.requestVideoFrameCallback==='function')video.requestVideoFrameCallback(capture);
          setTimeout(capture,700);
        },{once:true});
        video.src=objectUrl;video.load();
      });
    }catch(error){console.warn('JOINT meeting video thumbnail generation failed.',error);return null;}
    finally{if(objectUrl)URL.revokeObjectURL(objectUrl);}
  }
  async function getMeetingPosterObjectUrl(path){
    if(!path||!db?.storage)return '';
    if(meetingPosterObjectUrls.has(path))return meetingPosterObjectUrls.get(path);
    try{
      const result=await db.storage.from('joint-meeting-media').download(path);
      if(result.error||!result.data){console.warn('JOINT meeting poster download failed.',path,result.error);return '';}
      const objectUrl=URL.createObjectURL(result.data);
      meetingPosterObjectUrls.set(path,objectUrl);
      return objectUrl;
    }catch(error){console.warn('JOINT meeting poster download failed.',path,error);return '';}
  }
  async function generateMeetingPosterFromStoredVideo(path){
    if(!path||!db?.storage)return '';
    const cacheKey='generated:'+path;
    if(meetingPosterObjectUrls.has(cacheKey))return meetingPosterObjectUrls.get(cacheKey);
    try{
      const result=await db.storage.from('joint-meeting-media').download(path);
      if(result.error||!result.data){console.warn('JOINT meeting video download for poster failed.',path,result.error);return '';}
      const thumbnail=await createMeetingVideoThumbnail(result.data);
      if(!thumbnail)return '';
      const objectUrl=URL.createObjectURL(thumbnail);
      meetingPosterObjectUrls.set(cacheKey,objectUrl);
      return objectUrl;
    }catch(error){console.warn('JOINT meeting video poster generation failed.',path,error);return '';}
  }

  window.addEventListener('pagehide',()=>{for(const value of meetingPosterObjectUrls.values()){try{URL.revokeObjectURL(value);}catch(_){}}meetingPosterObjectUrls.clear();},{once:true});
  async function sendFile(file,replyToId=null){
    if(!file)return;
    if(file.size>100*1024*1024){setStatus('upload-status','Files must be smaller than 100 MB. Try a shorter/smaller video.',true);return;}
    if(!file.type.startsWith('image/')&&!file.type.startsWith('video/')){setStatus('upload-status','Choose an image or video file.',true);return;}
    if(await isMuted())return setStatus('upload-status','You are muted by the host.',true);
    if(await chatWriteBlocked())return setStatus('upload-status','The host has locked the chat. Only the host can write or upload.',true);
    const kind=file.type.startsWith('video/')?'video':'image';
    let posterBlob=null,posterUrl='';
    let imageUrl='';
    if(kind==='video'){
      posterBlob=await createMeetingVideoThumbnail(file);
      if(posterBlob)posterUrl=URL.createObjectURL(posterBlob);
    }else imageUrl=URL.createObjectURL(file);
    queueRoomAttachment({kind,file,posterBlob,posterUrl,url:imageUrl});
    const previewUrl=posterUrl||imageUrl;
    if(previewUrl){pendingRoomPreviewUrl=previewUrl;renderPendingRoomAttachment();}
  }
  async function startVoice(){
    if(recorder&&recorder.state!=='inactive'){
      setStatus('upload-status','Finishing recording…');
      try{recorder.requestData?.();}catch(_){}
      recorder.stop();return;
    }
    if(voicePreviewBlob)return;
    if(await chatWriteBlocked())return setStatus('upload-status','The host has locked the chat. Only the host can write or upload.',true);
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return setStatus('upload-status','Voice recording is not supported by this browser.',true);
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});voiceRecordingStream=stream;
      const preferred=['audio/webm;codecs=opus','audio/webm','audio/mp4'];
      const mime=preferred.find(t=>window.MediaRecorder.isTypeSupported?.(t))||'';
      const activeRecorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
      const chunks=[];recorder=activeRecorder;voiceChunks=chunks;
      activeRecorder.ondataavailable=e=>{if(e.data&&e.data.size>0)chunks.push(e.data);};
      activeRecorder.onerror=e=>{console.error('Meeting voice recorder error',e);setStatus('upload-status','Recording failed. Please try again.',true);};
      activeRecorder.onstop=()=>{
        voiceRecordingStream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;
        if(recorder===activeRecorder)recorder=null;
        const type=activeRecorder.mimeType||chunks.find(c=>c.type)?.type||'audio/webm';
        const blob=new Blob(chunks,{type});
        if(!blob.size){resetMeetingVoice();setStatus('upload-status','No audio was captured. Allow microphone access and record again.',true);return;}
        voicePreviewBlob=blob;
        const voiceMime=blob.type||'audio/webm',ext=voiceMime.includes('mp4')?'m4a':'webm';
        const voiceFile=new File([blob],`voice-note.${ext}`,{type:voiceMime});
        queueRoomAttachment({kind:'audio',file:voiceFile});
        const preview=$('room-voice-preview');if(preview){preview.pause();preview.removeAttribute('src');preview.hidden=true;}
        const button=$('record-voice');if(button){button.textContent='🎙️ Voice note';button.disabled=false;}
        voicePreviewBlob=null;
        setStatus('upload-status','Voice note ready. Add a message above, then tap Send message.');
      };
      activeRecorder.start(250);
      const button=$('record-voice');if(button){button.hidden=false;button.disabled=false;button.textContent='Recording…';}
      setStatus('upload-status','Recording… tap Recording to finish.');
    }catch(e){stream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;recorder=null;setStatus('upload-status','Microphone permission failed: '+friendly(e),true);}
  }
  function resetMeetingVoice(){
    if(recorder&&recorder.state!=='inactive'){recorder.onstop=null;try{recorder.stop();}catch(_){}}
    voiceRecordingStream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;recorder=null;voiceChunks=[];voicePreviewBlob=null;
    if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl='';
    const preview=$('room-voice-preview');if(preview){preview.pause();preview.removeAttribute('src');preview.hidden=true;}
    const button=$('record-voice');if(button){button.hidden=false;button.disabled=false;button.textContent='🎙️ Voice note';}
  }
  async function sendRecordedVoice(){
    if(!voicePreviewBlob)return;
    const type=voicePreviewBlob.type||'audio/webm',ext=type.includes('mp4')?'m4a':'webm';
    const file=new File([voicePreviewBlob],`voice-note.${ext}`,{type});
    queueRoomAttachment({kind:'audio',file});
    resetMeetingVoice();
  }
  function cancelRecordedVoice(){if(pendingRoomAttachment?.kind==='audio')clearPendingRoomAttachment();resetMeetingVoice();setStatus('upload-status','Voice note cancelled.');}
  async function insertMeetingSticker(item){
    if(await isMuted())return setStatus('upload-status','You are muted by the host and cannot send stickers.',true),false;
    if(await chatWriteBlocked())return setStatus('upload-status','The host has locked the chat. Only the host can write or upload.',true),false;
    queueRoomAttachment({kind:'sticker',name:item.name,url:item.url,mediaType:item.type});
    return true;
  }
  async function openMeetingStickers(){
    const panel=$('room-sticker-panel'),gallery=$('room-sticker-gallery');if(!panel||!gallery)return;panel.hidden=false;gallery.textContent='Loading saved stickers…';
    try{
      const bucket=db.storage.from('joint-saved-stickers'),auth=await db.auth.getUser();if(auth.error)throw auth.error;
      const owners=new Set([auth.data?.user?.id,user?.id].filter(Boolean));
      const listAll=async folder=>{const all=[];for(let offset=0;offset<100000;offset+=1000){const r=await bucket.list(folder,{limit:1000,offset,sortBy:{column:'name',order:'desc'}});if(r.error)throw r.error;const page=r.data||[];all.push(...page);if(page.length<1000)break;}return all;};
      const roots=await listAll('');for(const x of roots)if(x?.name&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.name)&&(!x.id||x.metadata==null))owners.add(x.name);
      const entries=[];for(const owner of owners){const folder=owner+'/saved-stickers';for(const item of await listAll(folder)){if(!item?.name||item.name.startsWith('.'))continue;const ext=(item.name.split('.').pop()||'').toLowerCase(),type=String(item.metadata?.mimetype||({gif:'image/gif',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',ogv:'video/ogg',m4v:'video/mp4'}[ext]||'')),url=bucket.getPublicUrl(folder+'/'+item.name).data?.publicUrl;if(url)entries.push({name:item.name,url,type:type||(/^(mp4|webm|mov|ogv|m4v)$/.test(ext)?'video/'+(ext==='ogv'?'ogg':ext):'image/'+(ext==='jpg'?'jpeg':ext))});}}
      gallery.replaceChildren();if(!entries.length){gallery.textContent='No edited saved stickers are available yet.';return;}
      entries.sort((a,b)=>a.name.localeCompare(b.name));for(const item of entries){const button=document.createElement('button');button.type='button';button.className='room-sticker-choice';button.title=item.name;const media=document.createElement(item.type.startsWith('video/')?'video':'img');media.src=item.url;if(media.tagName==='VIDEO'){media.muted=true;media.loop=true;media.autoplay=true;media.playsInline=true;media.addEventListener('loadedmetadata',()=>media.play().catch(()=>{}),{once:true});}else media.alt=item.name;button.append(media);button.onclick=async()=>{button.disabled=true;try{if(await insertMeetingSticker(item))panel.hidden=true;}finally{button.disabled=false;}};gallery.append(button);}
    }catch(e){console.error('JOINT meeting sticker gallery failed',e);gallery.textContent='Saved stickers could not be loaded. Check joint-saved-stickers Storage list permissions.';}
  }
  async function uploadAudio(file,replyToId=null){
    replyToId=replyToId||activeRoomReplyId;let path=null;
    try{
      if(!file||!file.size)throw new Error('The recording is empty. Please record again.');
      if(await isMuted())return;
      if(await chatWriteBlocked())return setStatus('upload-status','The host has locked the chat. Only the host can write or upload.',true);
      setStatus('upload-status',replyToId?'Uploading voice reply…':'Uploading voice note…');
      const ext=file.name.split('.').pop()||'webm';path=`room/${meetingId}/${user.id}/${crypto.randomUUID()}.${ext}`;
      const up=await db.storage.from('joint-meeting-media').upload(path,file,{contentType:file.type||'audio/webm',upsert:false});
      if(up.error)throw up.error;
      const payload={meeting_id:meetingId,user_id:user.id,display_name:profile.display_name||user.email?.split('@')[0]||'JOINT member',message_type:'audio',media_path:path,body:replyToId?'Voice reply':'Voice note'};
      if(replyToId)payload.reply_to_message_id=replyToId;
      const ins=await db.from('joint_meeting_room_messages').insert(payload);
      if(ins.error){try{await db.storage.from('joint-meeting-media').remove([path]);}catch(_){}throw ins.error;}
      clearRoomReplyContext();setStatus('upload-status',replyToId?'Voice reply shared.':'Voice note shared.');await loadMessages();return true;
    }catch(e){console.error('JOINT meeting voice note save failed',e);setStatus('upload-status','Voice note failed: '+friendly(e),true);return false;}
  }
  async function startReplyVoice(messageId){
    const selected=activeRoomReplyMessage;
    if(messageId&&!activeRoomReplyId){activeRoomReplyId=messageId;activeRoomReplyMessage=selected;updateRoomReplyContext();}
    await startVoice();
    setStatus('upload-status','Recording voice reply… use Stop & send voice note when finished.');
  }
  function stopReplyVoice(){if(recorder&&recorder.state!=='inactive'){try{recorder.requestData?.();}catch(_){}recorder.stop();}}
  function parseMaterial(body){
    try{const x=JSON.parse(body);if(x&&typeof x==='object'&&x.url)return {title:String(x.title||x.url),url:String(x.url)};}catch(_){}
    return {title:String(body||'Shared link'),url:String(body||'')};
  }
  async function addMaterial(){
    if(await chatWriteBlocked()){setStatus('material-status','The host has locked the chat. Only the host can write or upload.',true);return;}
    const titleInput=$('room-material-title'),urlInput=$('room-material'),button=$('add-material'),status=$('material-status');
    const title=(titleInput?.value||'').trim(),raw=(urlInput?.value||'').trim();
    if(!title){if(status)status.textContent='Enter a name for this link.';titleInput?.focus();return;}
    let url;try{url=new URL(raw);if(!['http:','https:'].includes(url.protocol))throw new Error();}catch(_){if(status)status.textContent='Enter a valid website URL beginning with https:// or http://.';urlInput?.focus();return;}
    if(button){button.disabled=true;button.textContent='Saving…';}
    if(status)status.textContent='';
    try{
      const body=JSON.stringify({joint_material:1,title,url:url.href});
      const r=await db.from('joint_meeting_room_messages').insert({meeting_id:meetingId,user_id:user.id,display_name:profile.display_name||user.email?.split('@')[0]||'JOINT member',message_type:'link',body});
      if(r.error)throw r.error;
      if(titleInput)titleInput.value='';if(urlInput)urlInput.value='';
      if(status)status.textContent='Link saved. Everyone in this meeting can see it.';
      await loadMaterials();await loadMessages();
    }catch(e){if(status)status.textContent='Could not save link: '+friendly(e);}
    finally{if(button){button.disabled=false;button.textContent='Save shared link';}}
  }
  async function loadMaterials(){
    const target=$('materials-list');if(!target)return;
    const r=await db.from('joint_meeting_room_messages').select('id,body,created_at,user_id').eq('meeting_id',meetingId).eq('message_type','link').eq('is_deleted',false).order('created_at',{ascending:false}).limit(100);
    if(r.error){target.textContent='Resources unavailable: '+friendly(r.error);return;}
    const rows=(r.data||[]).map(x=>({...x,material:parseMaterial(x.body)})).filter(x=>{try{const u=new URL(x.material.url);return ['http:','https:'].includes(u.protocol);}catch(_){return false;}});
    target.innerHTML=rows.map(x=>`<div class="material-link-card"><a class="material-link-button" href="${esc(x.material.url)}" target="_blank" rel="noopener noreferrer" title="${esc(x.material.title)}">${esc(x.material.title)}</a>${host?` <button type="button" class="secondary" data-delete-resource="${esc(x.id)}" aria-label="Delete ${esc(x.material.title)}">Delete</button>`:''}</div>`).join('')||'<p class="muted">No resources shared yet.</p>';
    target.querySelectorAll('[data-delete-resource]').forEach(b=>b.onclick=async()=>{if((await window.jointConfirm('Delete this shared link?'))){const d=await db.from('joint_meeting_room_messages').update({is_deleted:true}).eq('id',b.dataset.deleteResource);if(d.error)window.jointAlert(friendly(d.error));else{await loadMaterials();await loadMessages();}}});
  }
  async function switchFormat(){if(!host)return;const type=$('switch-room-format')?.value;if(!type)return;const r=await db.from('joint_meetings').update({room_type:type}).eq('id',meetingId).eq('host_id',user.id);if(r.error){setStatus('moderation-status','Could not switch format: '+friendly(r.error),true);return;}meeting.room_type=type;renderFormat();channel?.send({type:'broadcast',event:'room-format',payload:{room_type:type}});setStatus('moderation-status','Room format switched to '+type+'.');if(type==='Audio room'&&localStream){localStream.getVideoTracks().forEach(t=>t.enabled=false);}else if(type==='Video meeting'&&localStream){localStream.getVideoTracks().forEach(t=>t.enabled=true);}}
  function renderFormat(){const d=$('stage-description');if(d)d.textContent=(meeting.room_type||'Meeting')+' · Format changed by host. Use the room tools below.';if($('switch-room-format'))$('switch-room-format').value=meeting.room_type||'Video meeting';}
  async function startMedia(){if(!navigator.mediaDevices?.getUserMedia)return say('Camera/microphone access requires HTTPS and a supported browser.',true);try{if(localStream){say('Camera and microphone are already active.');return;}const muted=await isMuted();if(muted)return say('The host has muted you. Ask the host to unmute you first.',true);const roomType=(meeting.room_type||'').toLowerCase();const video=!roomType.includes('audio room')&&!roomType.includes('audio-only')&&!roomType.includes('audio only');localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:video?{facingMode:'user',width:{ideal:640},height:{ideal:480}}:false});const preview=$('local-preview');if(preview){preview.srcObject=localStream;preview.hidden=true;}ensureLocalTile();const initialMicOn=localStream.getAudioTracks().some(t=>t.enabled&&t.readyState==='live');micStates.set(user.id,initialMicOn);channel?.send({type:'broadcast',event:'mic-state',payload:{user_id:user.id,enabled:initialMicOn}});updateLiveAudioActivity($('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(user.id)}"]`),user.id,localStream);const localVideo=$('local-tile-video');if(localVideo){localVideo.srcObject=localStream;localVideo.muted=true;localVideo.play().catch(()=>{});}setMediaControlState(true);for(const [id,pc] of peers){for(const track of localStream.getTracks()){if(!pc.getSenders().some(sender=>sender.track===track))pc.addTrack(track,localStream);}if(user.id.localeCompare(id)<0)await makeOffer(id);}const members=await db.from('joint_meeting_live_participants').select('user_id,display_name').eq('meeting_id',meetingId).is('left_at',null).eq('is_kicked',false);for(const member of (members.data||[])){if(member.user_id!==user.id){peerFor(member.user_id);if(user.id.localeCompare(member.user_id)<0)await makeOffer(member.user_id);}}channel?.send({type:'broadcast',event:'participant-hello',payload:{user_id:user.id}});say('Camera and microphone started. Waiting for other participants to connect…');}catch(e){console.error('Could not start meeting media',e);if(localStream){localStream.getTracks().forEach(track=>{try{track.stop()}catch(_){}});localStream=null;}const start=$('start-live-media'),stop=$('stop-live-media');if(start)start.hidden=false;if(stop)stop.hidden=true;setMediaControlState(false);const reason=e?.name==='NotAllowedError'?'Allow camera and microphone permissions for JOINT, then try again.':e?.name==='NotFoundError'?'No camera or microphone was found on this device.':e?.name==='NotReadableError'?'The camera or microphone is being used by another app. Close it and try again.':friendly(e);say('Could not start camera/microphone: '+reason,true);}}
  function setMediaControlState(active){const b=$('start-live-media');if(!b)return;b.classList.toggle('is-active',!!active);b.setAttribute('aria-pressed',String(!!active));b.title=active?'Stop camera and microphone':'Start camera and microphone';b.setAttribute('aria-label',b.title);b.innerHTML=active?'<svg class="room-control-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/><path d="M9 9h6v6H9z" fill="#fecdd3"/></svg>':'<svg class="room-control-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h7A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2h-7A2.5 2.5 0 0 1 4 16.5zM16 9l4-2v10l-4-2z" fill="currentColor"/><circle cx="10" cy="12" r="2.5" fill="#c4b5fd"/></svg>';}
  function stopMedia(stopEveryone=false){
    // Only the host can issue a room-wide stop. Guests stop their own tracks and
    // detach those tracks from existing peer connections without closing peers.
    if(stopEveryone&&host&&channel)channel.send({type:'broadcast',event:'host-stop-all-media',payload:{from:user.id,meeting_id:meetingId}});
    const ownTracks=localStream?[...localStream.getTracks()]:[];
    for(const pc of peers.values())for(const sender of pc.getSenders())if(sender.track&&ownTracks.some(track=>track.id===sender.track.id)){try{sender.replaceTrack(null).catch(()=>{});}catch(_){}}
    ownTracks.forEach(track=>track.stop());localStream=null;
    const p=$('local-preview');if(p){p.srcObject=null;p.hidden=true;}
    const ownTile=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(user.id)}"]`);ownTile?.remove();
    const ownAudio=document.querySelector(`audio[data-audio-user="${CSS.escape(user.id)}"]`);if(ownAudio){ownAudio.pause();ownAudio.srcObject=null;ownAudio.remove();}
    closeFocus();if($('start-live-media'))$('start-live-media').hidden=false;if($('stop-live-media'))$('stop-live-media').hidden=true;setMediaControlState(false);
  }
  function peerFor(id){if(peers.has(id))return peers.get(id);const pc=new RTCPeerConnection({iceServers:meetingIceServers});peers.set(id,pc);if(localStream)localStream.getTracks().forEach(track=>{if(!pc.getSenders().some(sender=>sender.track===track))pc.addTrack(track,localStream);});pc.onicecandidate=e=>{if(e.candidate&&channel)channel.send({type:'broadcast',event:'signal',payload:{from:user.id,to:id,kind:'candidate',candidate:e.candidate}});};pc.ontrack=e=>{let stream=e.streams&&e.streams[0];if(!stream){stream=remoteStreams.get(id)||new MediaStream();if(!stream.getTracks().some(t=>t.id===e.track.id))stream.addTrack(e.track);}remoteStreams.set(id,stream);const known=profileCache.get(id)?.display_name||profileCache.get(id)?.username||'Participant';addRemoteVideo(id,stream,known);attachRemoteAudio(id,stream);const tile=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(id)}"]`);if(tile){const note=tile.querySelector('.media-waiting');if(note)note.remove();}loadParticipants();};pc.onconnectionstatechange=()=>{const state=pc.connectionState;if(state==='connected'){say('Live audio/video connected.');}else if(state==='disconnected'){say('Connection interrupted. Waiting for the network to recover…');}else if(state==='failed'){const message=meetingTurnAvailable?'Connection to this participant failed even though TURN credentials loaded. Check the network and TURN relay service.':'Connection to this participant failed. This Meetings page could not load TURN credentials and is currently falling back to STUN. Check that the joint-turn-credentials Edge Function is deployed and configured.';say(message,true);} };pc.oniceconnectionstatechange=()=>{if(pc.iceConnectionState==='failed')console.warn('ICE failed for participant',id,'TURN credentials loaded:',meetingTurnAvailable);};return pc;}
  async function makeOffer(id){try{const pc=peerFor(id);if(pc.signalingState!=='stable')return;const offer=await pc.createOffer();await pc.setLocalDescription(offer);channel?.send({type:'broadcast',event:'signal',payload:{from:user.id,to:id,kind:'offer',sdp:pc.localDescription}});}catch(e){console.warn('WebRTC offer failed',e);}}
  async function handleSignal(msg){if(!msg||msg.to!==user.id||!msg.from)return;try{const pc=peerFor(msg.from);if(msg.kind==='offer'){if(user.id.localeCompare(msg.from)>0&&pc.signalingState!=='stable')return;await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));const queued=pendingCandidates.get(msg.from)||[];pendingCandidates.delete(msg.from);for(const c of queued){try{await pc.addIceCandidate(new RTCIceCandidate(c));}catch(err){console.warn('Queued ICE candidate rejected',err);}}const answer=await pc.createAnswer();await pc.setLocalDescription(answer);channel?.send({type:'broadcast',event:'signal',payload:{from:user.id,to:msg.from,kind:'answer',sdp:pc.localDescription}});}else if(msg.kind==='answer'){if(pc.signalingState==='have-local-offer'){await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));const queued=pendingCandidates.get(msg.from)||[];pendingCandidates.delete(msg.from);for(const c of queued){try{await pc.addIceCandidate(new RTCIceCandidate(c));}catch(err){console.warn('Queued ICE candidate rejected',err);}}}}else if(msg.kind==='candidate'&&msg.candidate){if(pc.remoteDescription&&pc.remoteDescription.type){await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));}else{const queue=pendingCandidates.get(msg.from)||[];queue.push(msg.candidate);pendingCandidates.set(msg.from,queue);}}}catch(e){console.warn('WebRTC signaling issue',e);}}
  function attachRemoteAudio(id,stream){let audio=document.querySelector(`audio[data-audio-user="${CSS.escape(id)}"]`);if(!audio){audio=document.createElement('audio');audio.dataset.audioUser=id;audio.autoplay=true;audio.playsInline=true;audio.controls=false;audio.style.display='none';document.body.appendChild(audio);}if(audio.srcObject!==stream)audio.srcObject=stream;audio.muted=false;const attempt=audio.play();if(attempt&&typeof attempt.catch==='function')attempt.catch(()=>showAudioEnable(id,stream));}
  function showAudioEnable(id,stream){const tile=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(id)}"]`);if(!tile||tile.querySelector('[data-enable-audio]'))return;const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.dataset.enableAudio='1';btn.textContent='🔊 Enable audio';btn.addEventListener('click',async e=>{e.stopPropagation();try{let audio=document.querySelector(`audio[data-audio-user="${CSS.escape(id)}"]`);if(!audio){attachRemoteAudio(id,stream);audio=document.querySelector(`audio[data-audio-user="${CSS.escape(id)}"]`);}audio.muted=false;await audio.play();btn.remove();}catch(err){say('Audio playback is blocked by your browser. Tap the browser audio/playback control or check device volume.',true);}});tile.appendChild(btn);}
  function updateLiveAudioActivity(tile,id,stream){
    if(!tile)return;
    const tracks=stream?.getAudioTracks?.()||[];
    // For the local participant, the live MediaStream track is authoritative.
    // For remote participants, use the latest mic-state broadcast.
    const micOn=id===user?.id
      ? tracks.some(t=>t.readyState==='live'&&t.enabled)
      : (micStates.has(id)?micStates.get(id):tracks.some(t=>t.readyState==='live'&&t.enabled));
    const videoTracks=stream?.getVideoTracks?.()||[];
    const hasVideo=videoTracks.some(t=>t.readyState==='live'&&t.enabled);
    tile.dataset.audioOnly=String(!hasVideo);
    const indicator=tile.querySelector('.live-audio-activity');
    if(indicator){
      // Fully remove the dots while muted; do not leave dim/inactive dots visible.
      indicator.hidden=!micOn;
      indicator.classList.toggle('is-active',!!micOn);
      indicator.setAttribute('aria-label',micOn?'Microphone active':'Microphone muted');
      indicator.title=micOn?'Microphone active':'Microphone muted';
    }
  }
  function participantIdentity(tile,id,name){
    const cached=profileCache.get(id)||(id===user?.id?profile:{});
    const fullName=cached.username||cached.display_name||name||(id===user?.id?'You':'JOINT member');
    const avatar=cached.avatar_url||cached.photo_url||'';
    let identity=tile.querySelector('.live-tile-identity');
    if(!identity){identity=document.createElement('div');identity.className='live-tile-identity';tile.append(identity);}
    identity.innerHTML='';
    const photo=document.createElement('span');photo.className='live-tile-avatar';
    if(avatar){const img=document.createElement('img');img.src=avatar;img.alt=fullName+' profile picture';img.loading='lazy';img.onerror=()=>{photo.textContent=(fullName.trim().charAt(0)||'J').toUpperCase();};photo.append(img);}
    else photo.textContent=(fullName.trim().charAt(0)||'J').toUpperCase();
    const label=document.createElement('strong');label.className='live-tile-username';label.textContent=fullName+(id===user?.id?' · You':'');
    identity.append(photo,label);
    let activity=tile.querySelector('.live-audio-activity');
    if(!activity){activity=document.createElement('span');activity.className='live-audio-activity';activity.innerHTML='<i></i><i></i><i></i>';activity.setAttribute('role','img');}
    if(activity.parentElement!==tile)tile.append(activity);
    updateLiveAudioActivity(tile,id,id===user?.id?localStream:(remoteStreams.get(id)||tile.querySelector('video')?.srcObject));
    tile.setAttribute('aria-label','Open '+fullName+' live video larger');
  }
  function ensureLocalTile(){
    const grid=$('live-media-grid');if(!grid||!localStream||grid.querySelector('[data-video-user="'+user.id+'"]'))return;
    const wrap=document.createElement('article');wrap.className='participant live-tile';wrap.dataset.videoUser=user.id;wrap.dataset.focusUser=user.id;wrap.tabIndex=0;wrap.setAttribute('role','button');
    const video=document.createElement('video');video.className='live-media';video.id='local-tile-video';video.autoplay=true;video.playsInline=true;video.muted=true;video.srcObject=localStream;
    const hand=document.createElement('span');hand.className='hand-raised-badge';hand.textContent='✋ HAND RAISED';hand.hidden=!raisedHands.has(user.id);
    participantIdentity(wrap,user.id,profile.username||profile.display_name||user.email?.split('@')[0]||'You');
    wrap.append(video,hand);grid.prepend(wrap);
  }
  function addRemoteVideo(id,stream,name){
    const grid=$('live-media-grid');if(!grid)return;
    let wrap=grid.querySelector(`[data-video-user="${CSS.escape(id)}"]`);
    if(!wrap){
      wrap=document.createElement('article');wrap.className='participant live-tile';wrap.id='remote-'+id;wrap.dataset.videoUser=id;wrap.dataset.focusUser=id;wrap.tabIndex=0;wrap.setAttribute('role','button');
      const video=document.createElement('video');video.className='live-media';video.autoplay=true;video.playsInline=true;video.muted=true;video.setAttribute('aria-label',name+' video');
      const hand=document.createElement('span');hand.className='hand-raised-badge';hand.textContent='✋ HAND RAISED';hand.hidden=!raisedHands.has(id);
      participantIdentity(wrap,id,name);wrap.append(video,hand);grid.append(wrap);
    } else participantIdentity(wrap,id,name);
    const video=wrap.querySelector('video');if(video&&video.srcObject!==stream){video.srcObject=stream;video.play().catch(()=>{});}
    const note=wrap.querySelector('.media-waiting');const hasVideo=stream.getVideoTracks().some(t=>t.readyState==='live'&&t.enabled);
    if(note){note.hidden=hasVideo;note.textContent=hasVideo?'':name+' is connected. Waiting for camera video…';}
    attachRemoteAudio(id,stream);
    updateLiveAudioActivity(wrap,id,stream);
  }
  function updateHandBadges(){document.querySelectorAll('#live-media-grid [data-video-user]').forEach(tile=>{let badge=tile.querySelector('.hand-raised-badge');if(!badge){badge=document.createElement('span');badge.className='hand-raised-badge';badge.textContent='✋ HAND RAISED';tile.prepend(badge);}badge.hidden=!raisedHands.has(tile.dataset.videoUser);});}
  function toggleRaisedHand(button){const raised=!raisedHands.has(user.id);if(raised)raisedHands.add(user.id);else raisedHands.delete(user.id);if(button){button.dataset.on=String(raised);button.textContent=raised?'✋ Hand raised':'✋ Raise hand';}updateHandBadges();channel?.send({type:'broadcast',event:'hand-state',payload:{user_id:user.id,raised}});}
  async function toggleOwnTrack(kind,button){if(!localStream)return;const tracks=kind==='mic'?localStream.getAudioTracks():localStream.getVideoTracks();if(!tracks.length)return say(kind==='mic'?'No microphone track is active.':'No camera track is active.',true);const enable=!tracks.some(t=>t.enabled);if(kind==='mic'&&enable&&await isMuted())return say('The host has muted your microphone. Ask the host to unmute you first.',true);tracks.forEach(t=>t.enabled=enable);if(kind==='mic'){micStates.set(user.id,enable);channel?.send({type:'broadcast',event:'mic-state',payload:{user_id:user.id,enabled:enable}});const ownTile=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(user.id)}"]`);updateLiveAudioActivity(ownTile,user.id,localStream);}if(button)button.textContent=kind==='mic'?(enable?'Mute mic':'Unmute mic'):(enable?'Turn camera off':'Turn camera on');const tile=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(user.id)}"]`);const other=tile?.querySelector(kind==='mic'?'[data-own-mic]':'[data-own-camera]');if(other&&other!==button)other.textContent=kind==='mic'?(enable?'Mute mic':'Unmute mic'):(enable?'Turn camera off':'Turn camera on');const main=document.querySelector(`[data-toggle="${kind}"]`);if(main){main.textContent=kind==='mic'?(enable?'🎙️':'🔇'):(enable?'📷':'🚫');main.title=kind==='mic'?(enable?'Microphone on — tap to mute':'Microphone muted — tap to unmute'):(enable?'Camera on — tap to turn off':'Camera off — tap to turn on');main.setAttribute('aria-label',main.title);}}
  function jointVideoClock(seconds){
    const value=Number.isFinite(seconds)?Math.max(0,seconds):0;
    const mins=Math.floor(value/60),secs=Math.floor(value%60);
    return mins+':'+String(secs).padStart(2,'0');
  }
  function setJointVideoFrameSize(frame,video){
    if(!frame||!video)return;
    const ratio=(video.videoWidth>0&&video.videoHeight>0)?video.videoWidth/video.videoHeight:(9/16);
    const parentWidth=Math.max(160,frame.parentElement?.clientWidth||window.innerWidth||360);
    const maxHeight=Math.max(180,(window.innerHeight||640)*.66);
    const width=Math.max(120,Math.min(parentWidth,420,maxHeight*ratio));
    frame.style.width=width+'px';
    frame.style.maxWidth='100%';
    frame.style.aspectRatio=String(ratio);
    frame.style.setProperty('--joint-video-ratio',String(ratio));
  }
  function positionRoomVideoExpandButton(frame,video){
    const button=frame?.querySelector('[data-room-video-expand]');
    if(!frame||!video||!button)return;
    const frameRect=frame.getBoundingClientRect();
    const videoRect=video.getBoundingClientRect();
    if(!videoRect.width||!videoRect.height)return;
    // Anchor to the rendered video bounds, not the potentially wider/taller wrapper.
    button.style.left=Math.max(0,videoRect.right-frameRect.left-button.offsetWidth-8)+'px';
    button.style.right='auto';
    button.style.top=Math.max(0,videoRect.top-frameRect.top+8)+'px';
  }
  function wireJointVideoFrames(root){
    (root||document).querySelectorAll('.room-video-frame').forEach(frame=>{
      const video=frame.querySelector('video');if(!video||video.dataset.jointWired==='1')return;
      video.dataset.jointWired='1';video.controls=true;video.setAttribute('controls','');
      video.setAttribute('playsinline','');video.setAttribute('webkit-playsinline','');
      video.setAttribute('controlslist','nodownload noplaybackrate noremoteplayback');
      video.disablePictureInPicture=true;video.disableRemotePlayback=true;
      video.addEventListener('contextmenu',event=>event.preventDefault());
      const position=()=>positionRoomVideoExpandButton(frame,video);
      const size=()=>{
        setJointVideoFrameSize(frame,video);
        requestAnimationFrame(position);
      };
      video.addEventListener('loadedmetadata',size);
      video.addEventListener('loadeddata',size);
      video.addEventListener('resize',size);
      window.addEventListener('resize',size,{passive:true});
      if(typeof ResizeObserver!=='undefined'){
        const observer=new ResizeObserver(()=>requestAnimationFrame(position));
        observer.observe(frame);observer.observe(video);
        frame._roomVideoExpandObserver=observer;
      }
      size();
      requestAnimationFrame(position);
    });
  }
  function attachJointFullscreenControls(player,media){
    player.controls=false;player.removeAttribute('controls');player.setAttribute('playsinline','');
    player.setAttribute('webkit-playsinline','');player.setAttribute('controlslist','nodownload noplaybackrate noremoteplayback');
    player.disablePictureInPicture=true;player.disableRemotePlayback=true;
    player.addEventListener('contextmenu',event=>event.preventDefault());
    const bar=document.createElement('div');bar.className='joint-room-video-controls';
    const toggle=document.createElement('button');toggle.type='button';toggle.className='joint-room-video-toggle';toggle.textContent='Ⅱ';toggle.setAttribute('aria-label','Pause video');
    const seek=document.createElement('input');seek.type='range';seek.min='0';seek.max='1000';seek.step='1';seek.value='0';seek.className='joint-room-video-seek';seek.setAttribute('aria-label','Video progress');
    const clock=document.createElement('span');clock.className='joint-room-video-clock';clock.textContent='0:00 / 0:00';
    bar.append(toggle,seek,clock);media.append(bar);
    const update=()=>{const duration=Number.isFinite(player.duration)?player.duration:0,current=Number.isFinite(player.currentTime)?player.currentTime:0;seek.value=duration?String(Math.round(current/duration*1000)):'0';clock.textContent=jointVideoClock(current)+' / '+jointVideoClock(duration);toggle.textContent=player.paused||player.ended?'▶':'Ⅱ';toggle.setAttribute('aria-label',player.paused||player.ended?'Play video':'Pause video');};
    toggle.addEventListener('click',()=>{if(player.paused||player.ended)player.play().catch(()=>{});else player.pause();});
    seek.addEventListener('input',()=>{if(Number.isFinite(player.duration)&&player.duration>0)player.currentTime=(Number(seek.value)/1000)*player.duration;});
    player.addEventListener('timeupdate',update);player.addEventListener('loadedmetadata',update);player.addEventListener('durationchange',update);player.addEventListener('play',update);player.addEventListener('pause',update);player.addEventListener('ended',update);
    player.addEventListener('click',()=>{if(player.paused)player.play().catch(()=>{});else player.pause();});
    update();
  }
  function ensureRoomVideoFocus(){
    let overlay=document.getElementById('room-video-focus');
    if(overlay)return overlay;
    overlay=document.createElement('div');
    overlay.id='room-video-focus';
    overlay.className='room-video-focus';
    overlay.hidden=true;
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-modal','true');
    overlay.setAttribute('aria-label','Expanded meeting chat video');
    overlay.innerHTML='<button type="button" class="room-video-focus-close" data-room-video-focus-close aria-label="Close full-screen video">×</button><div class="room-video-focus-media"></div>';
    document.body.appendChild(overlay);
    return overlay;
  }
  function openRoomVideoFocus(source){
    if(!source)return;
    const overlay=ensureRoomVideoFocus(),media=overlay.querySelector('.room-video-focus-media');
    if(!media)return;
    media.replaceChildren();
    const video=document.createElement('video');
    video.className='room-video-focus-player';
    video.src=source.currentSrc||source.src;
    video.controls=true;
    video.autoplay=true;
    video.playsInline=true;
    video.preload='auto';
    video.controlsList='nodownload noplaybackrate noremoteplayback';
    video.disablePictureInPicture=true;
    video.disableRemotePlayback=true;
    video.addEventListener('contextmenu',event=>event.preventDefault());
    const resumeAt=Number(source.currentTime)||0;
    video.addEventListener('loadedmetadata',()=>{
      if(resumeAt>0&&Number.isFinite(video.duration))video.currentTime=Math.min(resumeAt,Math.max(0,video.duration-0.25));
      video.play().catch(()=>{});
    },{once:true});
    media.appendChild(video);
    overlay.hidden=false;
    document.body.classList.add('room-video-focus-open');
    if(video.readyState>=1)video.play().catch(()=>{});
  }
  function closeRoomVideoFocus(){
    const overlay=document.getElementById('room-video-focus'),media=overlay?.querySelector('.room-video-focus-media');
    if(media){media.querySelectorAll('video').forEach(video=>{try{video.pause();video.removeAttribute('src');video.load();}catch(_){}});media.replaceChildren();}
    if(overlay)overlay.hidden=true;
    document.body.classList.remove('room-video-focus-open');
  }
  function focusMedia(id){const modal=$('live-media-focus'),body=$('focus-media-body'),name=$('focus-media-name');if(!modal||!body)return;body.innerHTML='';let source,stream;if(id===user.id){stream=localStream;source=$('local-tile-video');}else{stream=remoteStreams.get(id);source=$('live-media-grid')?.querySelector(`[data-video-user="${CSS.escape(id)}"] video`);}if(!stream||!source)return;const clone=document.createElement('video');clone.autoplay=true;clone.playsInline=true;clone.controls=true;clone.className='focus-video';clone.muted=true;clone.srcObject=stream;body.append(clone);if(name)name.textContent=id===user.id?'You · Live media':(source.closest('.live-tile')?.querySelector('strong')?.textContent||'Live participant');modal.hidden=false;document.body.classList.add('media-focus-open');clone.play().catch(()=>{});}
  function closeFocus(){const modal=$('live-media-focus'),body=$('focus-media-body');if(body){body.querySelectorAll('video').forEach(v=>{v.pause();v.srcObject=null;});body.innerHTML='';}if(modal)modal.hidden=true;document.body.classList.remove('media-focus-open');}

  async function cleanup(){if(channel&&user){try{await channel.send({type:'broadcast',event:'participant-left',payload:{user_id:user.id,meeting_id:meetingId}});}catch(error){console.warn('Meeting departure broadcast failed',error);}}if(db&&user&&meetingId){try{await db.from('joint_meeting_live_participants').update({left_at:new Date().toISOString()}).eq('meeting_id',meetingId).eq('user_id',user.id);}catch(_){}}if(pollTimer)clearInterval(pollTimer);stopMedia(false);for(const pc of peers.values())pc.close();peers.clear();remoteStreams.clear();pendingCandidates.clear();if(channel)db.removeChannel(channel);}
  document.addEventListener('DOMContentLoaded',boot);
})();
