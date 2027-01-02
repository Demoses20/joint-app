/* JOINT Live: public stream creation, camera publishing and SFU playback. */
(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 const state={isLive:false,joined:false,host:null,guests:[],title:"",description:"",viewers:0,diamonds:0,giftTotals:{},likes:0,startAt:0,seconds:0,followed:false,activeTab:"chat",chat:[],activeLiveId:null};
 let db=null,currentUser=null,hostProfile={},localStream=null,sfuPeer=null,publisherPeer=null,sfuRole="viewer",liveHostUserId=null,liveChannelReady=null,mediaVideo=null,remoteVideos=new Map();
 let crownFilterEnabled=false,crownRenderer=null,crownLandmarkerPromise=null;
 let viewerHeartbeat=null,cohostPoll=null,requestPoll=null,currentCohostRequest=null,liveChannel=null,hostSessionHeartbeat=null,publisherPoll=null,participantPoll=null,liveGiftPoll=null;
 const liveCallRequests=new Map();
 const MAX_LIVE_PARTICIPANTS=4; // maximum 4 participants total, including the host
 const publisherPeers=new Map(),publisherSubscribed=new Set(),remoteTrackOwners=new Map();
 let subscriberQueue=Promise.resolve(),subscriberPeerPromise=null,commentPoll=null,commentSyncBusy=false;
 const commentKeys=new Set();
 const LIVE_RECOVERY_KEY="joint-live-active-v1";
 const saveLiveRecovery=()=>{try{localStorage.setItem(LIVE_RECOVERY_KEY,JSON.stringify({id:state.activeLiveId,title:state.title,description:state.description,host:state.host,startedAt:state.startedAt||Date.now()}));}catch(e){console.warn("Live recovery state could not be saved",e);}};
 const clearLiveRecovery=()=>{try{localStorage.removeItem(LIVE_RECOVERY_KEY);}catch(_){}};
 const makeRoomCode = () => { const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const bytes=new Uint8Array(8); crypto.getRandomValues(bytes); return Array.from(bytes,b=>chars[b%chars.length]).join(''); };
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const fmt=n=>Number(n||0).toLocaleString("en-US");
 function toast(msg){const t=$("toast");if(!t)return;t.textContent=msg;t.classList.remove("hidden");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.add("hidden"),2600);}
 function publicDisplayName(profile={},user=null,fallback="JOINT member"){
   const meta=user?.user_metadata||profile?.user_metadata||{};
   const candidates=[profile.display_name,profile.public_name,profile.nickname,profile.username,profile.handle,meta.display_name,meta.public_name,meta.nickname,meta.username];
   const value=candidates.find(v=>typeof v==="string"&&v.trim()&&!/^@/.test(v.trim()));
   return String(value||fallback).trim();
 }
  async function initAuth(){
   db=await window.jointSupabaseConnection;
   if(!db)throw new Error("Supabase connection is unavailable.");
   const {data,error}=await db.auth.getUser();if(error)throw error;
   currentUser=data?.user;if(!currentUser)throw new Error("Please sign in before creating a live stream.");
   try{const r=await db.from("joint_profiles").select("*").eq("id",currentUser.id).maybeSingle();if(!r.error&&r.data)hostProfile=r.data;}catch(_){}
   const name=publicDisplayName(hostProfile,currentUser,"JOINT member");
   const handle="@"+(hostProfile.username||hostProfile.handle||currentUser.user_metadata?.username||currentUser.id.slice(0,8));
   // Only initialize the display host while outside a live session or when creating/hosting.
   // A viewer's auth refresh must never overwrite the real session host identity.
   if(!state.activeLiveId||sfuRole==="host"){
    state.host={id:currentUser.id,name,handle,avatar:hostProfile.avatar_url||hostProfile.profile_picture||hostProfile.photo_url||"👤"};
   }
 }
 function isCurrentUserLiveHost(){
  return !!(currentUser?.id&&liveHostUserId&&String(currentUser.id)===String(liveHostUserId));
 }
 function setSharedViewerCount(value){
  const count=Math.max(0,Number(value)||0);
  state.viewers=count;
  const node=$("viewerCount");
  if(node)node.textContent=fmt(count);
  return count;
 }
 async function refreshSharedViewerCount(){
  if(!db||!state.activeLiveId)return;
  try{
   const q=await db.from("joint_live_sessions").select("viewer_count").eq("id",state.activeLiveId).maybeSingle();
   if(!q.error&&q.data&&q.data.viewer_count!==null&&q.data.viewer_count!==undefined)setSharedViewerCount(q.data.viewer_count);
  }catch(error){console.debug("Shared live viewer count refresh unavailable:",error);}
 }
 function renderLives(items=[]){
  const grid=$("liveGrid");
  grid.innerHTML=items.length?items.map(l=>{
   const avatar=l.host_avatar_url||l.host_avatar||l.avatar_url||"";
   const host=l.host_name||l.host_username||l.host_handle||"Host";
   const username=l.host_username||l.host_handle||"";
   const verified=!!(l.host_verified||l.is_verified||l.verified);
   const viewers=Math.max(0,Number(l.viewer_count||l.viewers||0));
   return `<article class="live-card" data-live-card="${esc(l.id)}"><span class="host-card-avatar">${avatar&&/^https?:\/\//i.test(String(avatar))?`<img src="${esc(avatar)}" alt="${esc(host)} profile picture">`:`<span aria-label="Host profile placeholder">👤</span>`}</span><div class="card-info"><div class="live-card-title"><strong>${esc(l.title||"Live stream")}</strong><span class="live-badge">● LIVE</span></div><p>${esc(l.description||"Live now — join the conversation.")}</p><div class="host-row"><span class="host-name">${esc(host)}</span>${verified?`<span class="verified-badge" title="Verified host" aria-label="Verified host">✓</span>`:""}${username?`<span class="host-username">${esc(username.startsWith("@")?username:"@"+username)}</span>`:""}<span class="viewer-count">◉ ${fmt(viewers)} watching</span></div></div><button class="watch-live" type="button" data-watch="${esc(l.id)}">▶ Watch</button></article>`;
  }).join(""):`<div class="empty">No public live streams are currently available.</div>`;
  grid.querySelectorAll("[data-watch]").forEach(el=>el.addEventListener("click",()=>joinLive(el.dataset.watch)));
 }
 const LIVE_STALE_AFTER_MS=4*60*1000;
 function sessionIsFresh(row){
  if(!row||! ["live","active"].includes(String(row.status||"").toLowerCase()))return false;
  if(row.ended_at||row.closed_at||row.finished_at||row.deleted_at)return false;
  // A session must have a recent heartbeat/update. If no heartbeat column exists,
  // fall back to its start/create timestamp so abandoned `live` rows disappear.
  const stamp=row.last_heartbeat_at||row.heartbeat_at||row.last_seen_at||row.updated_at||row.started_at||row.created_at;
  const time=stamp?Date.parse(stamp):NaN;
  return Number.isFinite(time)&&Date.now()-time<LIVE_STALE_AFTER_MS&&time<=Date.now()+30000;
 }
 async function startHostSessionHeartbeat(){
  clearInterval(hostSessionHeartbeat);if(!state.activeLiveId||sfuRole!=="host"||!currentUser)return;
  const beat=async()=>{try{const q=await db.from("joint_live_sessions").update({updated_at:new Date().toISOString()}).eq("id",state.activeLiveId).eq("host_user_id",currentUser.id).eq("status","live");if(q.error)console.debug("Live session heartbeat could not update updated_at; stale-session filtering may use start time.",q.error.message);}catch(e){console.debug("Live session heartbeat failed",e);}};
  await beat();hostSessionHeartbeat=setInterval(beat,25000);
 }
 async function ensureHostParticipant(sessionId){
  if(!db||!currentUser||!sessionId)return;
  const payload={session_id:sessionId,user_id:currentUser.id,role:"host",status:"connected",left_at:null};
  try{const up=await db.from("joint_live_participants").upsert(payload,{onConflict:"session_id,user_id"});if(!up.error)return;console.debug("Host participant upsert unavailable; trying update/insert",up.error.message);}catch(e){console.debug("Host participant upsert fallback",e);}
  try{const found=await db.from("joint_live_participants").select("id").eq("session_id",sessionId).eq("user_id",currentUser.id).maybeSingle();if(found.data){const u=await db.from("joint_live_participants").update({role:"host",status:"connected",left_at:null}).eq("id",found.data.id);if(!u.error)return;}else{const ins=await db.from("joint_live_participants").insert(payload);if(!ins.error)return;console.warn("Host participant row could not be created",ins.error.message);}}catch(e){console.warn("Host participant registration failed",e);}
 }
 // RLS normally permits a signed-in user to create/update their OWN participant
 // row, but not for the host to insert a row on behalf of another user. The
 // accepted caller therefore claims their row after receiving the acceptance.
 // This mirrors the old live backend's claimLiveParticipant() ownership model.
 async function ensureCurrentUserParticipant(sessionId,role="guest"){
  if(!db||!currentUser||!sessionId)throw new Error("Your live session is not ready. Please try the co-host request again.");
  const own=await db.from("joint_live_participants").select("id,session_id,status")
    .eq("user_id",currentUser.id).limit(1).maybeSingle();
  if(own.error)throw own.error;
  const existing=own.data;
  if(existing?.status==="connected"&&String(existing.session_id)!==String(sessionId)){
    const previous=await db.from("joint_live_sessions").select("status").eq("id",existing.session_id).maybeSingle();
    if(previous.error)throw previous.error;
    if(String(previous.data?.status||"").toLowerCase()==="live")
      throw new Error("You are already connected to another live session. Leave that live before joining this one.");
  }
  if(existing){
    const updated=await db.from("joint_live_participants").update({session_id:sessionId,role,status:"connected",left_at:null})
      .eq("id",existing.id).select("id,session_id,user_id,role,status").single();
    if(updated.error)throw updated.error;
    return updated.data;
  }
  const inserted=await db.from("joint_live_participants").insert({session_id:sessionId,user_id:currentUser.id,role,status:"connected",left_at:null})
    .select("id,session_id,user_id,role,status").single();
  if(inserted.error)throw inserted.error;
  return inserted.data;
 }
 async function loadLives(){
  try{
   if(!db){db=await window.jointSupabaseConnection;}
   // Only trust the session table. Backend adapter caches can contain ended sessions.
   let data=null;
   const liveQuery=await db.from("joint_live_sessions").select("*").in("status",["live","active"]).order("created_at",{ascending:false}).limit(100);
   if(liveQuery.error){
     const fallback=await db.from("joint_live_sessions").select("*").order("created_at",{ascending:false}).limit(100);
     if(fallback.error)throw fallback.error;
     data=(fallback.data||[]).filter(sessionIsFresh);
   }else data=(liveQuery.data||[]).filter(sessionIsFresh);
   data=(data||[]).filter(x=>!x.audience||String(x.audience).toLowerCase()==="public");
   const rows=data||[],ids=[...new Set(rows.map(x=>x.host_user_id||x.user_id).filter(Boolean))];
   if(ids.length){try{const prof=await db.from("joint_profiles").select("*").in("id",ids);const map=new Map((prof.data||[]).map(p=>[String(p.id),p]));rows.forEach(l=>{const p=map.get(String(l.host_user_id||l.user_id));if(p){l.host_name=publicDisplayName(p,null,l.host_username||l.host_name||"Live host");l.host_username=p.username||p.handle||l.host_username;l.host_avatar_url=p.avatar_url||p.profile_picture||p.photo_url||p.avatar||p.image_url||l.host_avatar_url;l.host_verified=!!(p.is_verified||p.verified||p.verification_status==="verified");}});}catch(_){}}
   renderLives(rows);
  }catch(e){console.warn("Active JOINT Live streams could not be loaded.",e);renderLives([]);}
 }
 function tile(person,index){
  const isSelf=String(person.id||"")===String(currentUser?.id||"");
  const role=index===0?"👑 Host":"🎙 Co-Host";
  const viewerPlaceholder=sfuRole==="viewer";
  const placeholder=viewerPlaceholder
    ?'<span class="viewer-live-placeholder">Waiting for real live video…</span>'
    :'<span class="viewer-live-placeholder">Camera is connecting…</span>';
  const recipientId=String(person.id||person.user_id||"");
  const received=Number(state.giftTotals?.[recipientId]||0);
  return `<div class="tile ${viewerPlaceholder?'viewer-placeholder':''} ${isSelf?'self-tile':''}" data-user="${esc(recipientId)}"><div class="person">${placeholder}</div><video class="live-person-video" autoplay playsinline ${isSelf?'muted':''}></video><span class="media-waiting">Waiting for live video…</span><span class="role"><span class="role-label">${role}</span><button type="button" class="participant-diamond-count" data-gift-recipient="${esc(recipientId)}" aria-label="View gifts received by ${esc(person.name||'participant')}"><span aria-hidden="true">💎</span><span class="participant-diamond-value">${fmt(received)}</span></button></span><span class="name">🎙 ${esc(person.name||"JOINT member")}</span>${index>0&&sfuRole==="host"?`<button class="more" data-cohost-menu="${esc(recipientId)}" aria-label="Co-host options" aria-expanded="false">•••</button><div class="cohost-action-menu hidden" data-cohost-action-menu="${esc(recipientId)}"><button type="button" class="remove-cohost-action" data-remove-cohost="${esc(recipientId)}">Remove co-host</button></div>`:""}</div>`;
 }
 function attachLocalCameraToOwnTile(){
  if(!localStream||!currentUser)return;
  const layout=$("videoLayout");
  const ownTile=layout?.querySelector(`.tile[data-user="${CSS.escape(String(currentUser.id))}"]`);
  if(!ownTile)return;
  const video=ownTile.querySelector("video.live-person-video");
  if(!video)return;
  ownTile.classList.add("camera-active","local-connected");
  ownTile.classList.remove("viewer-placeholder");
  video.autoplay=true;video.playsInline=true;video.muted=true;video.setAttribute("muted","");
  const previewStream=ownCameraPreviewStream();if(video.srcObject!==previewStream)video.srcObject=previewStream;
  video.style.display="block";video.style.opacity="1";
  video.play().catch(err=>console.warn("Local camera preview autoplay was blocked:",err));
 }
 function attachRemoteStreamsToTiles(){
  const layout=$("videoLayout");if(!layout)return;
  for(const [publisherId,stream] of remoteVideos){
   const tile=layout.querySelector(`.tile[data-user="${CSS.escape(String(publisherId))}"]`);if(!tile)continue;
   let video=tile.querySelector("video.live-person-video");
   if(!video){video=document.createElement("video");video.className="live-person-video";tile.appendChild(video);}
   video.autoplay=true;video.playsInline=true;video.muted=false;video.removeAttribute("muted");video.srcObject=stream;
   const hasVideo=stream.getVideoTracks().some(track=>track.readyState==="live");
   if(hasVideo){tile.classList.add("camera-active","remote-connected");tile.classList.remove("viewer-placeholder");const person=tile.querySelector(".person");if(person)person.style.display="none";}
   video.play().catch(()=>{});
  }
 }
 function renderTiles(){
  const people=[state.host,...state.guests].filter(Boolean).slice(0,MAX_LIVE_PARTICIPANTS),layout=$("videoLayout");
  layout.className="video-layout "+(["one","two","three","four","five"][Math.max(0,people.length-1)]);
  $("stage").classList.toggle("multi-live",people.length>1);
  layout.innerHTML=people.map(tile).join("");
  attachLocalCameraToOwnTile();attachRemoteStreamsToTiles();
  layout.querySelectorAll("[data-gift-recipient]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();openParticipantGiftHistory(String(b.dataset.giftRecipient||""));}));
  layout.querySelectorAll("[data-cohost-menu]").forEach(b=>b.addEventListener("click",e=>{
    e.stopPropagation();
    const id=String(b.dataset.cohostMenu||""),menu=layout.querySelector(`[data-cohost-action-menu="${CSS.escape(id)}"]`);
    layout.querySelectorAll(".cohost-action-menu").forEach(m=>{if(m!==menu)m.classList.add("hidden");});
    const open=menu?.classList.toggle("hidden")===false;b.setAttribute("aria-expanded",String(open));
  }));
  layout.querySelectorAll("[data-remove-cohost]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();removeLiveCohost(String(b.dataset.removeCohost||""));}));
  layout.querySelectorAll("[data-cohost-action-menu]").forEach(menu=>menu.addEventListener("click",e=>e.stopPropagation()));
  $("streamTitle").textContent=state.host?.name||state.title;$("streamHost").textContent="";$("streamHost").hidden=true;const av=$("hostAvatar"),avatar=String(state.host?.avatar||"👤");if(/^https?:\/\//i.test(avatar)){av.innerHTML=`<img src="${esc(avatar)}" alt="Host avatar" style="display:block!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;min-width:100%!important;min-height:100%!important;object-fit:cover!important;object-position:center!important;aspect-ratio:1/1!important;border-radius:50%!important;margin:0!important;padding:0!important">`;av.style.padding="0";av.style.overflow="hidden";av.style.borderRadius="50%";av.style.width="42px";av.style.height="42px";av.style.flex="0 0 42px";}else{av.textContent=avatar;av.style.padding="";av.style.overflow="";}
 }
 function renderChat(){ $("chatArea").innerHTML=state.chat.slice(-6).map(m=>{const avatar=m.avatar_url||m.avatar||"👤",avatarMarkup=/^https?:\/\//i.test(String(avatar))?`<img src="${esc(avatar)}" alt="">`:esc(avatar);return `<div class="chat-line"><span class="avatar">${avatarMarkup}</span><span class="message"><b>${esc(m.user||m.sender||m.username||"Viewer")}</b><span class="chat-text">${esc(m.text||m.message||"")}</span></span></div>`;}).join("");}
 function isCurrentUserLiveStreamer(){
  const userId=String(currentUser?.id||"");
  if(!userId)return false;
  return sfuRole==="host"||sfuRole==="cohost"||String(liveHostUserId||state.host?.id||"")===userId||(state.guests||[]).some(g=>String(g?.id||g?.user_id||"")===userId);
 }
 function syncLiveGiftButtonAccess(){
  const button=$("giftBtn");
  const blocked=isCurrentUserLiveStreamer();
  if(button){
   // Only viewers should be able to access gifting. Use an important inline
   // display override because the bottom-bar stylesheet sets display:flex!important.
   button.disabled=blocked;
   button.hidden=blocked;
   if(blocked)button.style.setProperty("display","none","important");
   else button.style.removeProperty("display");
   button.setAttribute("aria-disabled",blocked?"true":"false");
   button.title=blocked?"Gifting is available to viewers only":"Send a gift to the host or co-host";
  }
  const panel=$("jointGiftPanel");
  if(blocked&&panel){
   panel.classList.add("hidden");
   panel.setAttribute("aria-hidden","true");
  }
 }
 function openStage(){ $("lobby").classList.add("hidden");$("stage").classList.remove("hidden");state.isLive=true;state.startAt=state.startedAt||Date.now();syncLiveGiftButtonAccess();syncCrownFilterAccess();renderTiles();renderChat();startLiveCommentSync();loadEngagementTotals(); }
 function openCreateForm(){ $("createLiveModal").classList.remove("hidden");$("createLiveStatus").textContent="";$("newLiveTitle").focus(); }
 function closeCreateForm(){ $("createLiveModal").classList.add("hidden"); }
 async function sfuCall(action,extra={}){
   const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error("Your sign-in expired. Please sign in again.");
   const {data,error}=await db.functions.invoke("joint-live-sfu",{body:{action,live_session_id:state.activeLiveId,...extra}});
   if(error){let detail=error.message||"Live media server request failed.";try{const r=error.context?.clone?error.context.clone():error.context;const p=r?.json?await r.json():null;if(p?.error||p?.message)detail=p.error||p.message;if(r?.status)detail+=" (HTTP "+r.status+")";}catch(_){}throw new Error(detail);}
   if(!data||data.ok===false)throw new Error(data?.error||"Live media server request failed.");return data;
 }
 function waitIce(pc){if(pc.iceGatheringState==="complete")return Promise.resolve();return new Promise(resolve=>{const t=setTimeout(resolve,10000);pc.addEventListener("icegatheringstatechange",()=>{if(pc.iceGatheringState==="complete"){clearTimeout(t);resolve();}},{once:true});});}
 function syncCrownFilterAccess(){
  const button=$("sparkBtn"),allowed=!!(state.isLive&&localStream&&currentUser&&(sfuRole==="host"||sfuRole==="cohost")&&publisherPeer);
  if(!button)return;
  button.hidden=!allowed;button.style.setProperty("display",allowed?"flex":"none","important");
  button.disabled=!allowed;button.setAttribute("aria-hidden",allowed?"false":"true");
  button.setAttribute("aria-pressed",crownFilterEnabled?"true":"false");
  button.title=crownFilterEnabled?"Remove crown filter":"Apply crown filter";
 }
 async function loadCrownLandmarker(){
  if(!crownLandmarkerPromise)crownLandmarkerPromise=(async()=>{
   const vision=await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm");
   const fileset=await vision.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
   const options={baseOptions:{modelAssetPath:"https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"},runningMode:"VIDEO",numFaces:1};
   try{return await vision.FaceLandmarker.createFromOptions(fileset,{...options,baseOptions:{...options.baseOptions,delegate:"GPU"}});}
   catch(gpuError){console.debug("GPU face tracking unavailable; using CPU",gpuError);return vision.FaceLandmarker.createFromOptions(fileset,options);}
  })().catch(error=>{crownLandmarkerPromise=null;throw error;});
  return crownLandmarkerPromise;
 }
 async function ensureCrownRenderer(){
  if(crownRenderer)return crownRenderer;
  const source=localStream?.getVideoTracks?.()[0];if(!source||source.readyState!=="live")throw new Error("Your live camera is not ready.");
  const video=document.createElement("video");video.muted=true;video.playsInline=true;video.autoplay=true;video.srcObject=new MediaStream([source]);await video.play();
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{alpha:false,desynchronized:true});
  const crown=new Image();crown.src=new URL("joint-crown-overlay.png",document.baseURI).href;await crown.decode();
  const landmarker=await loadCrownLandmarker();
  canvas.width=1280;canvas.height=720;
  const output=canvas.captureStream(24),track=output.getVideoTracks()[0];
  let raf=0,lastDetect=0,lastResult=null,stopped=false;
  const draw=now=>{
   if(stopped)return;
   const w=video.videoWidth||1280,h=video.videoHeight||720;
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   if(video.readyState>=2){ctx.drawImage(video,0,0,w,h);
    if(crownFilterEnabled){
     if(now-lastDetect>45){try{lastResult=landmarker.detectForVideo(video,now);lastDetect=now;}catch(e){console.debug("Crown face tracking frame skipped",e);}}
     const face=lastResult?.faceLandmarks?.[0];
     if(face&&face[10]&&face[127]&&face[356]){
      const top=face[10],left=face[127],right=face[356];
      const faceWidth=Math.hypot((right.x-left.x)*w,(right.y-left.y)*h);
      const crownWidth=faceWidth*2.18,crownHeight=crownWidth*(crown.naturalHeight/crown.naturalWidth);
      const centerX=((left.x+right.x)/2)*w;
      const topY=top.y*h-crownHeight*.57;
      ctx.drawImage(crown,centerX-crownWidth/2,topY,crownWidth,crownHeight);
     }
    }
   }
   raf=requestAnimationFrame(draw);
  };
  raf=requestAnimationFrame(draw);
  crownRenderer={video,canvas,output,track,stop(){stopped=true;cancelAnimationFrame(raf);try{track.stop();}catch(_){}try{video.pause();video.srcObject=null;}catch(_){}}};
  return crownRenderer;
 }
 function currentPublishedStream(){
  if(crownFilterEnabled&&crownRenderer?.track?.readyState==="live")return new MediaStream([crownRenderer.track,...localStream.getAudioTracks()]);
  return localStream;
 }
 async function toggleCrownFilter(){
  if(!(sfuRole==="host"||sfuRole==="cohost")||!publisherPeer||!localStream)return;
  const button=$("sparkBtn");if(button)button.disabled=true;
  try{
   if(!crownFilterEnabled){toast("Preparing crown face tracking…");await ensureCrownRenderer();crownFilterEnabled=true;}
   else crownFilterEnabled=false;
   const videoTrack=currentPublishedStream().getVideoTracks()[0];
   const sender=publisherPeer.getSenders().find(item=>item.track?.kind==="video");
   if(!sender)throw new Error("The live camera publisher is not ready.");
   await sender.replaceTrack(videoTrack);
   const preview=ownCameraPreviewStream();const tile=$("videoLayout")?.querySelector(`.tile[data-user="${CSS.escape(String(currentUser.id))}"]`),video=tile?.querySelector("video.live-person-video");
   if(video&&preview){video.srcObject=preview;video.play().catch(()=>{});}
   if(!crownFilterEnabled&&crownRenderer){crownRenderer.stop();crownRenderer=null;}
   syncCrownFilterAccess();toast(crownFilterEnabled?"Crown filter is on. Viewers can see it on your live video.":"Crown filter removed.");
  }catch(error){crownFilterEnabled=false;console.error("Crown filter could not be applied:",error);toast("Crown filter unavailable: "+(error.message||"Check your connection and try again."));}
  finally{if(button)button.disabled=false;syncCrownFilterAccess();}
 }
 function ownCameraPreviewStream(){return crownFilterEnabled&&crownRenderer?.track?.readyState==="live"?new MediaStream([crownRenderer.track,...(localStream?.getAudioTracks?.()||[])]):localStream;}
 async function startCamera(){
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error("Camera and microphone access requires HTTPS and a supported browser. Open JOINT over https:// and try again.");
   const healthy=localStream?.getTracks?.()||[];
   if(healthy.some(t=>t.kind==="video"&&t.readyState==="live")&&healthy.some(t=>t.kind==="audio"&&t.readyState==="live"))return localStream;
   if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}
   try{localStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"user"},width:{ideal:1280},height:{ideal:720}},audio:{echoCancellation:true,noiseSuppression:true}});}
   catch(e){const name=e?.name||"";if(name==="NotAllowedError"||name==="PermissionDeniedError")throw new Error("Camera or microphone permission was denied. Allow both permissions in your browser/site settings, then tap Go Live again.");if(name==="NotFoundError"||name==="DevicesNotFoundError")throw new Error("This device could not find a camera or microphone.");if(name==="NotReadableError"||name==="TrackStartError")throw new Error("Your camera or microphone is already being used by another app. Close it and try again.");throw new Error("Could not start camera and microphone: "+(e?.message||name||"unknown media error"));}
   const videoTrack=localStream.getVideoTracks()[0],audioTrack=localStream.getAudioTracks()[0];
   if(!videoTrack||!audioTrack||videoTrack.readyState!=="live"||audioTrack.readyState!=="live"){localStream.getTracks().forEach(t=>t.stop());localStream=null;throw new Error("Camera and microphone did not both start. Check device permissions and retry.");}
   renderTiles();const hostTile=$("videoLayout").querySelector(".tile"),preview=hostTile?.querySelector("video");if(hostTile)hostTile.classList.add("camera-active");if(preview){preview.srcObject=ownCameraPreviewStream();preview.muted=true;preview.setAttribute("muted","");preview.autoplay=true;preview.playsInline=true;preview.style.display="block";preview.style.opacity="1";try{await preview.play();}catch(e){console.warn("Local camera preview play failed",e);}}
   return localStream;
 }
 async function publishCamera(){
   await startCamera();const created=await sfuCall("create-session");
   const pc=new RTCPeerConnection({iceServers:created.iceServers?.length?created.iceServers:[{urls:"stun:stun.cloudflare.com:3478"}]});publisherPeer=pc;
   const publishStream=currentPublishedStream();publishStream.getTracks().filter(t=>t.readyState==="live").forEach(track=>pc.addTransceiver(track,{direction:"sendonly",streams:[publishStream]}));
   const offer=await pc.createOffer();await pc.setLocalDescription(offer);await waitIce(pc);
   const desc=pc.localDescription;if(!desc||desc.type!=="offer"||!desc.sdp)throw new Error("Browser did not create a valid live video/audio offer.");
   const tracks=pc.getTransceivers().filter(t=>t.sender.track&&t.sender.track.readyState==="live").map(t=>({location:"local",mid:String(t.mid),trackName:t.sender.track.kind==="audio"?"microphone":"camera"}));
   if(tracks.length<2)throw new Error("Camera and microphone tracks are not ready to publish.");
   const answer=await sfuCall("publish",{session_description:{type:desc.type,sdp:desc.sdp},tracks});
   if(!answer.sessionDescription)throw new Error("Live server did not return a media answer.");
   const published=Array.isArray(answer.tracks)?answer.tracks:[];
   const accepted=published.filter(t=>!t.errorCode&&!t.error);
   if(!published.length||!accepted.length)throw new Error("The live server did not confirm any published camera or microphone tracks.");
   await pc.setRemoteDescription(answer.sessionDescription);
   await waitForPeerConnected(pc);
   const acceptedNames=accepted.map(t=>String(t.trackName||"")).filter(Boolean);
   if(acceptedNames.length&& !acceptedNames.includes("camera"))throw new Error("The live server connected, but did not accept the camera track.");
   if(published.length>accepted.length)console.warn("Some JOINT Live media tracks were rejected by the SFU",published.filter(t=>t.errorCode||t.error));
   attachLocalCameraToOwnTile();syncCrownFilterAccess();
 }
 async function waitForSignalingStable(pc,timeout=12000){
   if(pc.signalingState==='stable')return;
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pc.removeEventListener('signalingstatechange',check);reject(new Error('Live media negotiation timed out.'));},timeout);function check(){if(pc.signalingState==='stable'){clearTimeout(timer);pc.removeEventListener('signalingstatechange',check);resolve();}}pc.addEventListener('signalingstatechange',check);});
 }
 async function waitForPeerConnected(pc,timeout=18000){
   if(pc.connectionState==='connected'||pc.iceConnectionState==='connected'||pc.iceConnectionState==='completed')return;
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pc.removeEventListener('connectionstatechange',check);pc.removeEventListener('iceconnectionstatechange',check);reject(new Error('The host media connection is taking too long. Check network/SFU TURN configuration.'));},timeout);function check(){if(pc.connectionState==='connected'||pc.iceConnectionState==='connected'||pc.iceConnectionState==='completed'){clearTimeout(timer);pc.removeEventListener('connectionstatechange',check);pc.removeEventListener('iceconnectionstatechange',check);resolve();}else if(pc.connectionState==='failed'||pc.iceConnectionState==='failed'){clearTimeout(timer);pc.removeEventListener('connectionstatechange',check);pc.removeEventListener('iceconnectionstatechange',check);reject(new Error('The live video connection failed.'));}}pc.addEventListener('connectionstatechange',check);pc.addEventListener('iceconnectionstatechange',check);check();});
 }
 function queueSubscriberOperation(task){
   const next=subscriberQueue.then(task,task);subscriberQueue=next.catch(()=>{});return next;
 }
 function attachSubscriberTrackHandler(pc){
  pc.ontrack=e=>{
    const mid=String(e.transceiver?.mid??""),publisherId=remoteTrackOwners.get(mid)||"";
    if(!publisherId){console.warn("Received live media without a mapped publisher MID",mid,e.track?.kind);return;}
    let stream=remoteVideos.get(publisherId);
    if(!stream){stream=new MediaStream();remoteVideos.set(publisherId,stream);}
    if(!stream.getTracks().some(track=>track.id===e.track.id))stream.addTrack(e.track);
    const layout=$("videoLayout"),tile=layout?.querySelector(`.tile[data-user="${CSS.escape(String(publisherId))}"]`);
    if(!tile){console.debug("Received live media before its participant tile was rendered",{publisherId,mid});return;}
    let video=tile.querySelector("video.live-person-video");
    if(!video){video=document.createElement("video");video.className="live-person-video";tile.appendChild(video);}
    video.autoplay=true;video.playsInline=true;video.controls=false;video.muted=false;video.removeAttribute("muted");video.srcObject=stream;
    video.style.display="block";video.style.opacity="1";video.style.zIndex="1";
    if(e.track.kind==="video"){
      tile.classList.add("camera-active","remote-connected");tile.classList.remove("viewer-placeholder");
      const person=tile.querySelector(".person");if(person)person.style.display="none";
    }
    const play=()=>video.play().catch(()=>toast("Live media is connected. Tap the video once to enable playback and sound."));
    if(e.track.readyState==="live")play();
    e.track.addEventListener("unmute",play,{once:true});
    e.track.addEventListener("ended",()=>{
      if(!stream.getTracks().some(track=>track.readyState==="live")){remoteVideos.delete(publisherId);tile.classList.remove("camera-active","remote-connected");}
    },{once:true});
  };
  pc.onconnectionstatechange=()=>{if(pc.connectionState==="failed")toast("Live video connection failed. Check your network or SFU/TURN settings.");};
  return pc;
}
async function ensureSubscriberPeer(){
   // A host/co-host must publish and subscribe through the SAME Cloudflare
   // session. Creating a second session here overwrites their publisher row
   // (joint_live_sfu_connections is keyed by live_session_id + user_id),
   // which makes the other participant unable to subscribe back to them.
   if((sfuRole==="host"||sfuRole==="cohost")&&publisherPeer){
     attachSubscriberTrackHandler(publisherPeer);
     return publisherPeer;
   }
   if(sfuPeer)return sfuPeer;if(subscriberPeerPromise)return subscriberPeerPromise;
   subscriberPeerPromise=(async()=>{
     const created=await sfuCall("create-session");
     const pc=new RTCPeerConnection({iceServers:Array.isArray(created.iceServers)&&created.iceServers.length?created.iceServers:[{urls:"stun:stun.cloudflare.com:3478"}]});sfuPeer=pc;
     attachSubscriberTrackHandler(pc);
     return pc;
   })();
   try{return await subscriberPeerPromise;}finally{subscriberPeerPromise=null;}
 }
 async function subscribePublisher(publisherId,person){
   if(!publisherId||String(publisherId)===String(currentUser?.id))return;
   return queueSubscriberOperation(async()=>{
     const id=String(publisherId);if(publisherSubscribed.has(id)||publisherPeers.has(id))return;publisherPeers.set(id,true);
     try{
       const pc=await ensureSubscriberPeer();await waitForSignalingStable(pc);
       const sub=await sfuCall("subscribe",{publisher_user_id:id});
       if(!sub.sessionDescription)throw new Error(sub.error||"The publisher has not published camera/microphone tracks yet.");
       if(sub.sessionDescription.type!=='offer')throw new Error('The live server did not return a subscriber offer.');
       const tracks=Array.isArray(sub.tracks)?sub.tracks:[],successful=tracks.filter(t=>!t.errorCode&&!t.error&&t.mid!==undefined&&t.mid!==null);
       if(!tracks.length||!successful.length){const detail=tracks.map(t=>t.errorDescription||t.error||t.errorCode).filter(Boolean).join('; ');throw new Error(detail||'The SFU did not allocate any receiving tracks for this publisher.');}
       successful.forEach(t=>remoteTrackOwners.set(String(t.mid),id));
       await pc.setRemoteDescription(sub.sessionDescription);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await waitIce(pc);
       if(!pc.localDescription?.sdp)throw new Error('Viewer answer SDP is missing.');
       await sfuCall("renegotiate",{session_description:{type:"answer",sdp:pc.localDescription.sdp}});await waitForSignalingStable(pc);
       await waitForPeerConnected(pc);
       publisherSubscribed.add(id);
     }catch(e){
       publisherPeers.delete(id);
       const failed=sfuPeer&&(sfuPeer.connectionState==='failed'||sfuPeer.iceConnectionState==='failed'||sfuPeer.signalingState==='closed');
       if(failed){try{sfuPeer.close();}catch(_){}sfuPeer=null;subscriberPeerPromise=null;publisherPeers.clear();publisherSubscribed.clear();remoteTrackOwners.clear();}
       console.debug("Publisher subscription will retry",publisherId,e.message);throw e;
     }
   });
 }
 async function syncLiveParticipants(){
  if(!db||!state.activeLiveId||!currentUser||!state.isLive)return;
  try{
   const q=await db.from("joint_live_participants").select("user_id,role,status")
    .eq("session_id",state.activeLiveId).eq("status","connected")
    .in("role",["host","guest","cohost","co-host"]);
   if(q.error)throw q.error;
   const rows=q.data||[];
   const hostId=String(liveHostUserId||state.host?.id||"");
   const cohostIds=[...new Set(rows.map(r=>String(r.user_id||"")).filter(id=>id&&id!==hostId))].slice(0,MAX_LIVE_PARTICIPANTS-1);
   // The participant roster is authoritative for the signed-in user's role.
   // This closes the short window where a newly accepted co-host still has
   // the viewer UI (including the gift panel) while the local role catches up.
   const selfId=String(currentUser?.id||"");
   if(selfId&&selfId!==hostId&&cohostIds.includes(selfId)&&sfuRole!=="cohost")sfuRole="cohost";
   const existing=new Map(state.guests.map(p=>[String(p.id),p]));
   const missing=cohostIds.filter(id=>!existing.has(id));
   let profiles=[];
   if(missing.length){
    const result=await db.from("joint_profiles").select("*").in("id",missing);
    if(!result.error)profiles=result.data||[];
   }
   const profileMap=new Map(profiles.map(p=>[String(p.id),p]));
   const next=cohostIds.map(id=>{
    const old=existing.get(id),p=profileMap.get(id)||{};
    return old||{id,name:publicDisplayName(p,null,p.username||p.handle||"Co-host"),
     handle:"@"+String(p.username||p.handle||id.slice(0,8)).replace(/^@/,""),
     avatar:p.avatar_url||p.profile_picture_url||p.profile_picture||p.photo_url||p.avatar||"👤"};
   });
   const before=state.guests.map(p=>String(p.id)).join("|");
   const after=next.map(p=>String(p.id)).join("|");
   if(before!==after){
    const removed=state.guests.map(p=>String(p.id)).filter(id=>!cohostIds.includes(id));
    removed.forEach(id=>{publisherSubscribed.delete(id);publisherPeers.delete(id);for(const [mid,owner] of remoteTrackOwners)if(owner===id)remoteTrackOwners.delete(mid);const stream=remoteVideos.get(id);if(stream)stream.getTracks().forEach(track=>{try{track.stop();}catch(_){}});remoteVideos.delete(id);});
    state.guests=next;renderTiles();
   }
   // Re-apply role-gated controls on every roster refresh, not only when the
   // visible participant list changes. This also hides any already-open panel.
   syncLiveGiftButtonAccess();
  }catch(e){console.debug("Live participant roster refresh failed",e);}
 }
 function startParticipantRosterSync(){
  if(participantPoll)clearInterval(participantPoll);
  syncLiveParticipants();
  participantPoll=setInterval(()=>{syncLiveParticipants();discoverPublishers();},2500);
 }
 async function discoverPublishers(){
   if(!state.activeLiveId||!db||!currentUser||!state.isLive)return;
   // Always include the canonical session owner. Participant-table RLS/schema
   // failures must not prevent a viewer from subscribing to the host publisher.
   const ids=new Set([state.host?.id,state.host?.user_id,state.host?.host_user_id].map(id=>String(id||"")).filter(Boolean));
   try{
     const q=await db.from("joint_live_participants").select("user_id,role,status").eq("session_id",state.activeLiveId).eq("status","connected").in("role",["host","guest","cohost","co-host"]);
     if(q.error)console.warn("Live participant lookup unavailable; using session host ID for media subscribe",q.error);
     (q.data||[]).forEach(row=>{if(row.user_id)ids.add(String(row.user_id));});
   }catch(e){console.warn("Live participant lookup unavailable; using session host ID for media subscribe",e);}
   for(const id of ids){
     if(id===String(currentUser.id)||publisherSubscribed.has(id))continue;
     let person=[state.host,...state.guests].filter(Boolean).find(p=>String(p.id)===String(id));
     if(!person&&id){try{const p=await db.from("joint_profiles").select("id,full_name,name,display_name,username,handle,avatar_url,profile_picture,photo_url").eq("id",id).maybeSingle();if(p.data){person={id:p.data.id,name:p.data.full_name||p.data.name||p.data.display_name||p.data.username||"Live host",handle:"@"+(p.data.username||p.data.handle||p.data.id.slice(0,8)),avatar:p.data.avatar_url||p.data.profile_picture||p.data.photo_url};state.guests.push(person);renderTiles();}}catch(_){}}
     try{await subscribePublisher(id,person);}catch(e){console.debug('Waiting for publisher media',id,e.message);}
   }
 }
 async function watchCamera(){
   await discoverPublishers();
   if(!publisherPoll)publisherPoll=setInterval(()=>{if(state.isLive)discoverPublishers();},3000);
 }
 const jointSeenGiftEventKeys=new Set();
 async function syncLiveGiftEvents(){
  if(!db||!state.activeLiveId||!state.joined&&!state.isLive)return;
  try{
   const q=await db.from("joint_live_events").select("id,user_id,gift_name,gift_emoji,diamond_value,created_at,recipient_user_id").eq("session_id",state.activeLiveId).eq("kind","gift").order("created_at",{ascending:false}).limit(20);
   if(q.error)throw q.error;
   const rows=(q.data||[]).reverse();
   const now=Date.now();
   const fresh=rows.filter(r=>{
    const key=String(r.id||[r.user_id,r.created_at,r.gift_name,r.recipient_user_id].join("|"));
    if(jointSeenGiftEventKeys.has(key))return false;
    jointSeenGiftEventKeys.add(key);
    const ts=Date.parse(r.created_at||"");
    return !Number.isFinite(ts)||now-ts<30000;
   });
   if(!fresh.length)return;
   const senderIds=[...new Set(fresh.map(r=>String(r.user_id||"")).filter(Boolean))];
   const giftNames=[...new Set(fresh.map(r=>String(r.gift_name||"")).filter(Boolean))];
   const [profilesResult,catalogResult]=await Promise.all([
    senderIds.length?db.from("joint_profiles").select("id,full_name,name,display_name,username,handle,avatar_url,profile_picture,photo_url").in("id",senderIds):Promise.resolve({data:[]}),
    giftNames.length?db.from("joint_live_gift_catalog").select("id,gift_name,animation_path,thumbnail_path").in("gift_name",giftNames):Promise.resolve({data:[]})
   ]);
   const profiles=new Map((profilesResult.data||[]).map(x=>[String(x.id),x]));
   const catalog=new Map((catalogResult.data||[]).map(x=>[String(x.gift_name),x]));
   for(const row of fresh){
    const gift=catalog.get(String(row.gift_name||""));
    if(!gift?.animation_path)continue;
    const profile=profiles.get(String(row.user_id||""))||{};
    const stableId=String(row.id||[row.user_id,row.created_at,row.gift_name,row.recipient_user_id].join("|"));
    const payload={kind:"gift",event_id:"db-gift-"+stableId,animation_url:liveGiftAsset(gift.animation_path),duration:8,gift_name:row.gift_name||gift.gift_name||"Gift",emoji:row.gift_emoji||"",gift_icon_url:liveGiftAsset(gift.thumbnail_path||gift.icon_path||gift.image_path),from:row.user_id||"",user_id:row.user_id||"",recipient_user_id:row.recipient_user_id||"",sender:publicDisplayName(profile,null,profile.username||profile.handle||"JOINT member"),sender_username:profile.username||profile.handle||"",avatar_url:profile.avatar_url||profile.profile_picture||profile.photo_url||"",diamond_value:row.diamond_value};
    playJointPaidAnimation(payload);
   }
   if(jointSeenGiftEventKeys.size>300){const keep=new Set([...jointSeenGiftEventKeys].slice(-150));jointSeenGiftEventKeys.clear();keep.forEach(k=>jointSeenGiftEventKeys.add(k));}
  }catch(e){console.debug("Durable live gift sync unavailable; Realtime broadcast remains active",e.message||e);}
 }
 function startLiveGiftSync(){if(liveGiftPoll)clearInterval(liveGiftPoll);jointSeenGiftEventKeys.clear();syncLiveGiftEvents();liveGiftPoll=setInterval(syncLiveGiftEvents,1400);}
 function stopLiveGiftSync(){if(liveGiftPoll)clearInterval(liveGiftPoll);liveGiftPoll=null;jointSeenGiftEventKeys.clear();}
 async function setupOldLiveBackendChannel(){
  if(!db||!state.activeLiveId||!currentUser)return;
  if(liveChannel){try{await db.removeChannel(liveChannel);}catch(_){}liveChannel=null;}
  liveChannel=db.channel("joint-live-engagement-"+state.activeLiveId,{config:{broadcast:{self:false},presence:{key:currentUser.id}}});
  // The session row is the shared source of truth. Every connected device
  // listens for the host's persisted total so host, co-hosts and viewers render
  // the same number, even if their local Presence sync arrives at a different time.
  liveChannel.on("postgres_changes",{event:"UPDATE",schema:"public",table:"joint_live_sessions",filter:"id=eq."+state.activeLiveId},payload=>{
   const row=payload?.new;
   if(row&&String(row.id)===String(state.activeLiveId)&&row.viewer_count!==null&&row.viewer_count!==undefined)
    setSharedViewerCount(row.viewer_count);
  });
  liveChannel.on("broadcast",{event:"live-comment"},({payload})=>{
   if(!payload||String(payload.from||"")===String(currentUser.id))return;
   addLiveComment(payload);
  });
  liveChannel.on("broadcast",{event:"live-reaction"},({payload})=>{
   if(!payload?.emoji)return;floatLiveReaction(payload.emoji);
  });
  liveChannel.on("broadcast",{event:"live-paid-animation"},async({payload})=>{
   if(!payload?.animation_url)return;
   const senderId=payload.from||payload.gifter_user_id||payload.user_id;
   if(senderId&&String(senderId)===String(currentUser.id))return;
   // The host relays each paid animation once. This provides a second delivery
   // path to viewers/co-hosts on clients that miss the original sender broadcast.
   // A shared event ID makes the original and relayed copies idempotent.
   playJointPaidAnimation(payload);
   if(isCurrentUserLiveHost()&&!payload.__joint_host_relay&&liveChannel){
    try{
     const relayed=await liveChannel.send({type:"broadcast",event:"live-paid-animation",payload:{...payload,__joint_host_relay:true}});
     if(relayed!=="ok")console.warn("Host gift-animation relay was not acknowledged:",relayed);
    }catch(relayError){console.warn("Host gift-animation relay failed:",relayError);}
   }
  });
  liveChannel.on("broadcast",{event:"live-call-request"},async({payload})=>{
   if(!isCurrentUserLiveHost()||!payload?.from||payload.from===currentUser.id)return;
   liveCallRequests.set(payload.from,{id:payload.from,requester_user_id:payload.from,requester_name:payload.display_name||payload.username||"JOINT member",requester_username:payload.username||"viewer",requester_avatar_url:payload.avatar_url||null,requester_verified:!!payload.verified});
   await loadCohostRequests();
  });
  liveChannel.on("broadcast",{event:"live-cohost-removed"},async({payload})=>{
   const removedId=String(payload?.user_id||"");
   if(!removedId||removedId!==String(currentUser?.id||""))return;
   if(crownRenderer){crownRenderer.stop();crownRenderer=null;}crownFilterEnabled=false;syncCrownFilterAccess();
  try{if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}}catch(_){}
   try{if(publisherPeer){publisherPeer.close();publisherPeer=null;}}catch(_){}
   try{await sfuCall("close");}catch(e){console.debug("Removed co-host SFU cleanup already completed:",e.message);}
   sfuRole="viewer";crownFilterEnabled=false;syncCrownFilterAccess();state.guests=state.guests.filter(g=>String(g.id)!==removedId);syncLiveGiftButtonAccess();
   publisherSubscribed.clear();publisherPeers.clear();remoteTrackOwners.clear();remoteVideos.clear();sfuPeer=null;subscriberPeerPromise=null;
   renderTiles();toast("The host removed you as co-host. You can request to join again.");
   await discoverPublishers();
  });
  liveChannel.on("broadcast",{event:"live-call-accepted"},async({payload})=>{
   if(payload?.to!==currentUser.id||!state.activeLiveId)return;
   clearInterval(requestPoll);requestPoll=null;currentCohostRequest=null;$("inviteCoHost").textContent="＋ Co-host";$("inviteCoHost").disabled=false;
   const p=hostProfile||{},name=publicDisplayName(p,currentUser,"Co-host");
   try{
    // The host only signals acceptance. The caller creates/updates its own row
    // so joint_live_participants RLS sees auth.uid() = user_id.
    await ensureCurrentUserParticipant(state.activeLiveId,"guest");
    sfuRole="cohost";state.joined=false;syncLiveGiftButtonAccess();syncCrownFilterAccess();
    if(!state.guests.some(g=>String(g.id)===String(currentUser.id)))state.guests.push({id:currentUser.id,name,handle:"@"+(p.username||p.handle||currentUser.id.slice(0,8)),avatar:p.avatar_url||p.profile_picture||p.photo_url});
    renderTiles();await publishCamera();renderTiles();await discoverPublishers();startParticipantRosterSync();toast("Host accepted. You joined as co-host.");
   }catch(e){sfuRole="viewer";syncLiveGiftButtonAccess();toast(e.message||"Host accepted, but joining the live screen failed.");console.error("Co-host participant claim/publish failed:",e);}
  });
  // Use the original JOINT Live backend's Realtime Presence viewer counting.
  // One account is counted once even when it has multiple tabs/devices.
  liveChannel.on("presence",{event:"sync"},()=>{
   try{
    const presence=liveChannel.presenceState();
    const entries=Object.values(presence||{}).flat().filter(Boolean);
    const uniqueUsers=new Set();
    entries.forEach(entry=>{
     const id=String(entry.user_id||entry.presence_ref||"");
     if(id)uniqueUsers.add(id);
    });
    const presenceCount=uniqueUsers.size;
    setSharedViewerCount(presenceCount);
    // Only the canonical host writes the public session total, matching the
    // old backend's session ownership model and avoiding viewer-side RLS writes.
    if(isCurrentUserLiveHost()){
     db.from("joint_live_sessions").update({viewer_count:state.viewers})
      .eq("id",state.activeLiveId).eq("host_user_id",currentUser.id)
      .eq("status","live").then(({error})=>{if(error)console.debug("Live viewer total could not be persisted:",error.message);})
      .catch(error=>console.debug("Live viewer total update failed:",error));
    }
   }catch(error){console.warn("Live Presence viewer count refresh failed:",error);}
  });
  liveChannelReady=new Promise((resolve,reject)=>{
   let settled=false;
   const timer=setTimeout(()=>{if(!settled){settled=true;reject(new Error("Live connection is taking too long. Please try the co-host request again."));}},10000);
   liveChannel.subscribe(async status=>{
    if(status==="SUBSCRIBED"){
     try{
      await liveChannel.track({user_id:currentUser.id,role:sfuRole==="host"?"host":sfuRole==="cohost"?"guest":"viewer",joined_at:new Date().toISOString()});
     }catch(error){console.warn("Live Presence tracking unavailable:",error);}
     if(!settled){settled=true;clearTimeout(timer);resolve(true);}
    }else if(!settled&&(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")){
     settled=true;clearTimeout(timer);reject(new Error("Live connection is not ready ("+status+"). Please try again."));
    }
   });
  });
  await liveChannelReady;
  // Read the canonical value after joining; the subsequent database change
  // subscription keeps it synchronized on every participant device.
  await refreshSharedViewerCount();
 }
 async function createLive(event){
  event?.preventDefault();
  const title=$("newLiveTitle").value.trim(),description=$("newLiveDescription").value.trim(),category=$("newLiveCategory").value;
  const status=$("createLiveStatus"),button=$("submitCreateLive");
  if(!title){status.textContent="Enter a title for your live stream.";return;}
  button.disabled=true;button.textContent="Creating live…";status.textContent="Creating your public live stream…";
  try{
   await initAuth();
   let result;
   if(window.LiveBackend&&typeof window.LiveBackend.createPublicLive==="function"){
    result=await window.LiveBackend.createPublicLive({title,description,category,visibility:"public",status:"live"});
   }else{
    const payload={host_user_id:currentUser.id,title,description,audience:"public",room_code:makeRoomCode(),status:"live",started_at:new Date().toISOString()};
    const {data,error}=await db.from("joint_live_sessions").insert(payload).select("id,title,description,host_user_id,room_code,audience,status,started_at").single();
    if(error)throw error;result=data;
   }
   if(!result||!result.id)throw new Error("Live stream was created without a stream ID.");
   state.activeLiveId=result.id;liveHostUserId=String(currentUser.id);setSharedViewerCount(0);state.joined=false;sfuRole="host";state.title=result.title||title;state.description=result.description||description;state.host=result.host||state.host;state.guests=[];state.chat=[];state.joined=false;state.startedAt=Date.now();updateLeaveButtonLabel();saveLiveRecovery();await setupOldLiveBackendChannel();startLiveGiftSync();
   button.textContent="Publishing camera and microphone…";status.textContent="Publishing your live camera and microphone…";
   status.textContent="Requesting camera/microphone and connecting to live media server…";
   await ensureHostParticipant(state.activeLiveId);await publishCamera();await startHostSessionHeartbeat();closeCreateForm();openStage();saveLiveRecovery();await discoverPublishers();watchCamera();startParticipantRosterSync();toast("You are live — camera and microphone are broadcasting.");
  }catch(e){console.error("Create public live failed:",e);if(sfuPeer){try{sfuPeer.close();}catch(_){}sfuPeer=null;}if(publisherPeer){try{publisherPeer.close();}catch(_){}publisherPeer=null;}if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}// A camera/SFU reconnect or UI setup failure must not terminate an already-created live session. Keep its recovery record so refresh/retry can restore it. Only the explicit Leave Live action ends a host session.
   if(!state.activeLiveId)clearLiveRecovery();
   status.textContent=e?.message||"Unable to start live stream. Check camera, microphone, permissions and live media server settings.";toast(status.textContent);}
  finally{button.disabled=false;button.textContent="Go Live";}
 }

 async function restoreHostLive(){
  let saved=null;try{saved=JSON.parse(localStorage.getItem(LIVE_RECOVERY_KEY)||"null");}catch(_){}
  if(!saved?.id)return false;
  try{await initAuth();
   // Verify that the stored session still exists and is live, but never end it on a reload failure.
   let row=null;try{const q=await db.from("joint_live_sessions").select("id,title,description,host_user_id,status,started_at").eq("id",saved.id).maybeSingle();if(!q.error)row=q.data;}catch(_){}
   if(row&&(!sessionIsFresh(row)||row.host_user_id!==currentUser.id)){clearLiveRecovery();return false;}
   state.activeLiveId=saved.id;liveHostUserId=String(row?.host_user_id||saved.host?.id||currentUser.id);sfuRole="host";state.title=row?.title||saved.title||"Live stream";state.description=row?.description||saved.description||"";state.host=saved.host||state.host;state.guests=[];state.chat=[];state.joined=false;state.startedAt=saved.startedAt||Date.now();updateLeaveButtonLabel();await setupOldLiveBackendChannel();startLiveGiftSync();
   toast("Restoring your live stream and reconnecting camera/microphone…");await ensureHostParticipant(state.activeLiveId);await publishCamera();await startHostSessionHeartbeat();openStage();saveLiveRecovery();toast("Your live stream has been restored with camera and microphone.");return true;
  }catch(e){console.error("Live restore failed; session is left active for retry:",e);if(sfuPeer){try{sfuPeer.close();}catch(_){}sfuPeer=null;}if(publisherPeer){try{publisherPeer.close();}catch(_){}publisherPeer=null;}if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}toast("Your live session is still saved, but camera/media reconnect failed. Allow camera and microphone, then refresh to retry.");return false;}
 }
 async function joinLive(id){
  try{
   await initAuth();
   const clean=String(id||"").trim().replace(/[,()]/g,"");
   if(!clean)throw new Error("Paste a live share URL or room code first.");
   // Resolve UUID and room code in separate queries. Combining them in a PostgREST
   // .or() can fail when one side is a UUID and the other is a text room_code.
   let session=null,lookupError=null;
   const isUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean);
   if(isUuid){
    const byId=await db.from("joint_live_sessions").select("*").eq("id",clean).maybeSingle();
    if(byId.error)lookupError=byId.error;else session=byId.data;
   }
   if(!session){
    const byRoom=await db.from("joint_live_sessions").select("*").eq("room_code",clean.toUpperCase()).maybeSingle();
    if(byRoom.error)lookupError=byRoom.error;else session=byRoom.data;
   }
   if(!session&&lookupError)throw lookupError;
   if(!session||!sessionIsFresh(session))throw new Error("No active live stream matches this link. Confirm the host is still live and copy the latest share link. If the stream appears in Discover Live, tap its Watch button to verify it is still joinable.");
   const hostId=String(session.host_user_id||session.user_id||session.owner_id||"");
   if(!hostId)throw new Error("This live session has no host account ID. The host must restart the live stream.");
   if(hostId===String(currentUser.id))throw new Error("You are already hosting this live. Open your host live screen instead.");
   // Do not trust LiveBackend.joinLive()'s cached/derived host identity. The live
   // session row is the canonical owner; load the real profile for display only.
   state.activeLiveId=String(session.id);liveHostUserId=hostId;state.joined=true;sfuRole="viewer";
   state.title=String(session.title||"Live stream");state.description=String(session.description||"");
   state.chat=[];state.guests=[];state.host={id:hostId,name:"Live host",handle:"",avatar:"👤",role:"host"};
   try{
    const profile=await db.from("joint_profiles").select("*").eq("id",hostId).maybeSingle();
    if(profile.error)console.warn("Host profile lookup failed; keeping session host ID",profile.error);
    if(profile.data){
     const p=profile.data;
     state.host={...state.host,name:publicDisplayName(p,null,p.username||p.handle||"Live host"),
       handle:"@"+String(p.username||p.handle||hostId.slice(0,8)).replace(/^@/,""),
       avatar:p.avatar_url||p.profile_picture_url||p.profile_picture||p.photo_url||p.avatar||p.image_url||"👤"};
    }
   }catch(profileError){console.warn("Host profile could not be loaded",profileError);}
   // Discover co-hosts from the same participant records used by the old live
   // backend. Their profile IDs are also the SFU publisher IDs.
   state.guests=[];
   try{
    const participants=await db.from("joint_live_participants").select("user_id,role,status")
      .eq("session_id",state.activeLiveId).eq("status","connected")
      .in("role",["guest","cohost","co-host"]);
    if(participants.error)throw participants.error;
    const guestIds=[...new Set((participants.data||[]).map(p=>String(p.user_id||"")).filter(id=>id&&id!==hostId&&id!==String(currentUser.id)))];
    if(guestIds.length){
     const profiles=await db.from("joint_profiles").select("*").in("id",guestIds);
     const byId=new Map((profiles.data||[]).map(p=>[String(p.id),p]));
     state.guests=guestIds.map(uid=>{
      const p=byId.get(uid)||{};
      return {id:uid,name:publicDisplayName(p,null,p.username||p.handle||"Co-host"),
       handle:"@"+String(p.username||p.handle||uid.slice(0,8)).replace(/^@/,""),
       avatar:p.avatar_url||p.profile_picture_url||p.profile_picture||p.photo_url||p.avatar||"👤"};
     });
    }
   }catch(participantError){console.warn("Live co-host lookup unavailable; subscribing to the host only",participantError);}
   publisherPeers.clear();publisherSubscribed.clear();remoteTrackOwners.clear();
   updateLeaveButtonLabel();
   await setupOldLiveBackendChannel();
   startLiveGiftSync();
   openStage();
   // Match the original backend: viewer creates a subscriber session and
   // negotiates subscribe -> setRemoteDescription -> answer -> renegotiate.
   await discoverPublishers();
   if(!publisherPoll)publisherPoll=setInterval(()=>{if(state.isLive&&sfuRole==="viewer")discoverPublishers();},3000);
   startParticipantRosterSync();
   await followLivePeople();await loadEngagementTotals();
   toast("Joining "+state.host.name+"'s live video and audio…");
  }catch(e){console.error("Viewer could not join active JOINT Live",e);toast(e?.message||"Unable to join this stream.");}
 }

 async function loadEngagementTotals(){
  if(!db||!state.activeLiveId)return;
  try{
   const q=await db.from("joint_live_events").select("kind,diamond_value,recipient_user_id").eq("session_id",state.activeLiveId);
   if(q.error)throw q.error;
   const events=q.data||[],giftEvents=events.filter(e=>e.kind==="gift");
   $("likeCount").textContent=fmt(events.filter(e=>e.kind==="reaction").length);
   // The header is the stream-wide total. Tile totals are grouped strictly by recipient.
   state.diamonds=giftEvents.reduce((n,e)=>n+Math.max(0,Number(e.diamond_value)||0),0);
   const totals={};
   giftEvents.forEach(e=>{const id=String(e.recipient_user_id||"");if(id)totals[id]=(totals[id]||0)+Math.max(0,Number(e.diamond_value)||0);});
   state.giftTotals=totals;
   $("diamondCount").textContent=fmt(state.diamonds);
   const layout=$("videoLayout");
   if(layout&&!$("stage").classList.contains("hidden")){
    layout.querySelectorAll("[data-gift-recipient]").forEach(node=>{const id=String(node.dataset.giftRecipient||"");const value=node.querySelector(".participant-diamond-value");if(value)value.textContent=fmt(totals[id]||0);});
   }
  }catch(e){console.warn("Live engagement totals unavailable",e);}
 }
 async function openParticipantGiftHistory(recipientId){
  if(!db||!state.activeLiveId||!recipientId)return;
  const person=[state.host,...state.guests].filter(Boolean).find(p=>String(p.id||p.user_id||"")===recipientId);
  const modal=$("participantGiftHistoryModal"),title=$("participantGiftHistoryTitle"),list=$("participantGiftHistoryList");
  if(!modal||!list)return;
  title.textContent="Gifts received by "+(person?.name||"participant");
  list.innerHTML='<p class="empty">Loading gift history…</p>';
  modal.classList.remove("hidden");modal.setAttribute("aria-hidden","false");
  try{
   const q=await db.from("joint_live_events").select("id,user_id,gift_name,gift_emoji,diamond_value,created_at,recipient_user_id").eq("session_id",state.activeLiveId).eq("kind","gift").eq("recipient_user_id",recipientId).order("created_at",{ascending:false}).limit(500);
   if(q.error)throw q.error;
   const rows=q.data||[],ids=[...new Set(rows.map(r=>String(r.user_id||"")).filter(Boolean))];
   let profiles=new Map(),catalog=new Map();
   // Select * deliberately: some JOINT profile deployments do not have a `handle` column.
   if(ids.length){
    const p=await db.from("joint_profiles").select("*").in("id",ids);
    if(p.error)throw p.error;
    profiles=new Map((p.data||[]).map(x=>[String(x.id),x]));
   }
   const giftNames=[...new Set(rows.map(r=>String(r.gift_name||"")).filter(Boolean))];
   if(giftNames.length){
    try{
     const c=await db.from("joint_live_gift_catalog").select("*").in("gift_name",giftNames);
     if(!c.error)catalog=new Map((c.data||[]).map(x=>[String(x.gift_name||""),x]));
    }catch(_){}
   }
   list.replaceChildren();
   if(!rows.length){list.innerHTML='<p class="empty">No gifts have been received by this participant yet.</p>';return;}
   rows.forEach(r=>{
    const profile=profiles.get(String(r.user_id||""))||{},giftInfo=catalog.get(String(r.gift_name||""))||{};
    const row=document.createElement("div");row.className="participant-gift-row";
    const avatar=document.createElement("span");avatar.className="participant-gift-avatar";
    const url=profile.avatar_url||profile.profile_picture_url||profile.profile_picture||profile.photo_url||profile.avatar||profile.image_url||"";
    if(url&&/^https?:\/\//i.test(String(url))){const img=document.createElement("img");img.src=url;img.alt="";img.loading="lazy";avatar.append(img);}else avatar.textContent="👤";
    const details=document.createElement("span");details.className="participant-gift-details";
    const rawName=profile.username||profile.user_name||profile.display_name||profile.full_name||profile.name||profile.first_name||"JOINT member";
    const username=String(rawName).trim()||"JOINT member";
    const who=document.createElement("strong");who.textContent=username.startsWith("@")?username:"@"+username;
    const gift=document.createElement("span");gift.className="participant-gift-name";
    const giftIcon=r.gift_emoji||giftInfo.gift_emoji||giftInfo.emoji||giftInfo.icon||"🎁";
    const iconUrl=giftInfo.icon_url||giftInfo.image_url||giftInfo.thumbnail_url||giftInfo.thumbnail_path||"";
    if(iconUrl&&/^https?:\/\//i.test(String(iconUrl))){const img=document.createElement("img");img.className="participant-gift-icon";img.src=iconUrl;img.alt="";img.loading="lazy";gift.append(img);}
    else gift.textContent=String(giftIcon)+" ";
    const giftLabel=document.createElement("span");giftLabel.textContent=r.gift_name||"Gift";gift.append(giftLabel);
    const value=document.createElement("small");value.textContent=fmt(r.diamond_value)+" diamonds";
    details.append(who,gift,value);row.append(avatar,details);list.append(row);
   });
  }catch(e){list.textContent="Gift history unavailable: "+(e.message||"Please try again.");}
}
async function getLiveFollowTargetIds(){
  // Follow records use the same joint_follows(follower_id, followed_user_id)
  // relationship as profile pages. Resolve the host and every connected co-host.
  const ids=[];if(!db||!state.activeLiveId)return ids;
  const session=await db.from("joint_live_sessions").select("id,host_user_id,status").eq("id",state.activeLiveId).maybeSingle();if(session.error)throw session.error;
  if(session.data?.host_user_id)ids.push(session.data.host_user_id);
  // The live participant table may be unavailable on older live deployments;
  // state.host/state.guests still provide usable profile IDs in that case.
  try{
    const participants=await db.from("joint_live_participants").select("user_id,role,status").eq("session_id",state.activeLiveId).eq("status","connected");
    if(!participants.error)(participants.data||[]).filter(p=>["guest","cohost","co-host","host"].includes(String(p.role||"").toLowerCase())).forEach(p=>{if(p.user_id)ids.push(p.user_id);});
    else console.warn("Live follow participant lookup unavailable; using live profile data:",participants.error);
  }catch(e){console.warn("Live follow participant lookup unavailable; using live profile data:",e);}
  [state.host?.id,state.host?.user_id,state.host?.host_user_id,...state.guests.flatMap(g=>[g.id,g.user_id,g.profile_id])].forEach(id=>{if(id)ids.push(id);});
  return [...new Set(ids.map(String).filter(id=>id&&id!==String(currentUser?.id)))];
}
async function followLivePeople(){
  if(!db||!currentUser||!state.activeLiveId)return;
  try{const ids=await getLiveFollowTargetIds();if(!ids.length){$("followBtn").textContent="＋ Follow";return;}
   const q=await db.from("joint_follows").select("followed_user_id").eq("follower_id",currentUser.id).in("followed_user_id",ids);if(q.error)throw q.error;
   state.followed=ids.every(id=>(q.data||[]).some(row=>String(row.followed_user_id)===id));$("followBtn").textContent=state.followed?"✓ Following":"＋ Follow";
  }catch(e){console.error("Live follow state lookup failed:",e);toast("Follow status lookup failed: "+(e.message||e.code||"database error"));}
}
async function toggleFollowLive(){
  const button=$("followBtn");if(button.dataset.busy==="1")return;button.dataset.busy="1";button.disabled=true;
  try{
   await initAuth();
   if(!currentUser)throw Error("Sign in to follow the live host or co-host.");
   // Check the raw live account IDs before the resolver removes the signed-in
   // user's own ID. This lets the host/co-host get a clear self-follow message.
   const ownIds=[state.host?.id,state.host?.user_id,state.host?.host_user_id,...state.guests.flatMap(g=>[g.id,g.user_id,g.profile_id])].filter(Boolean).map(String);
   if(state.activeLiveId){
    try{const owner=await db.from("joint_live_sessions").select("host_user_id").eq("id",state.activeLiveId).maybeSingle();if(owner.error)throw owner.error;if(owner.data?.host_user_id)ownIds.push(String(owner.data.host_user_id));}
    catch(e){console.warn("Live self-follow check session lookup unavailable:",e);}
   }
   if(ownIds.includes(String(currentUser.id))){toast("You cannot follow yourself.");return;}
   const ids=await getLiveFollowTargetIds();if(!ids.length)throw Error("Could not resolve live host/co-host profile IDs.");
   if(state.followed){const r=await db.from("joint_follows").delete().eq("follower_id",currentUser.id).in("followed_user_id",ids);if(r.error)throw r.error;state.followed=false;}
   else{for(const id of ids){const r=await db.from("joint_follows").insert({follower_id:currentUser.id,followed_user_id:id});if(r.error&&r.error.code!=="23505")throw r.error;}state.followed=true;}
   button.textContent=state.followed?"✓ Following":"＋ Follow";toast(state.followed?"Following live host/co-host.":"Unfollowed live host/co-host.");
  }catch(e){console.error("Live follow action failed:",e);toast("Follow failed"+(e.code?" ["+e.code+"]":"")+": "+(e.message||e.details||"unknown database error"));}
  finally{button.dataset.busy="0";button.disabled=false;}
}
function floatLiveReaction(emoji){
  const layer=$("reactionFloats");if(!layer)return;
  const item=document.createElement("span");item.className="floating-reaction";item.textContent=emoji;
  item.style.setProperty("--drift",`${Math.round(Math.random()*30-15)}px`);
  item.style.right=`${Math.round(Math.random()*22)}px`;
  item.style.animationDuration=`${(1.75+Math.random()*.65).toFixed(2)}s`;
  layer.appendChild(item);item.addEventListener("animationend",()=>item.remove(),{once:true});
  while(layer.childElementCount>12)layer.firstElementChild?.remove();
}
async function sendLiveReaction(reaction){
  try{await initAuth();if(!state.activeLiveId)throw Error("Join a live stream first.");
   const option=reactionOptions.find(x=>x[1]===reaction);const emoji=option?.[0]||reaction;
   const {data,error}=await db.rpc("joint_live_record_reaction",{p_session_id:state.activeLiveId,p_reaction:emoji});
   if(error)throw new Error("joint_live_record_reaction RPC failed"+(error.code?" ["+error.code+"]":"")+": "+(error.message||error.details||error.hint||"unknown database error"));
   if(data?.ok===false)throw new Error(data.error||data.message||"Reaction RPC returned unsuccessful result.");
   try{if(liveChannel)await liveChannel.send({type:"broadcast",event:"live-reaction",payload:{emoji}});}catch(broadcastError){console.warn("Reaction animation broadcast failed:",broadcastError);}
   toast("Sent "+reaction+" reaction.");await loadEngagementTotals();
  }catch(e){console.error("Live reaction save failed:",e);toast("Reaction could not be saved"+(e.code?" ["+e.code+"]":"")+": "+(e.message||e.details||"unknown error"));}
}
const reactionOptions=[["❤️","love"],["😂","laugh"],["🔥","fire"],["😡","angry"]];
 let reactionPicker=null,longPressTimer=null,longPressTriggered=false;
 function showReactionPicker(){
  if(reactionPicker)reactionPicker.remove();reactionPicker=document.createElement("div");reactionPicker.style.cssText="position:fixed;right:12px;bottom:95px;z-index:1000;display:flex;gap:8px;background:#210c35;border:1px solid #8a48b7;border-radius:28px;padding:10px;box-shadow:0 8px 30px #0008";
  reactionOptions.forEach(([emoji,name])=>{const b=document.createElement("button");b.type="button";b.textContent=emoji;b.title=name;b.style.cssText="font-size:25px;background:transparent;border:0;padding:4px";b.onclick=()=>{reactionPicker?.remove();reactionPicker=null;selectedReaction=name; $("likeBtn").textContent=emoji; $("likeBtn").style.fontSize="27px";};reactionPicker.appendChild(b);});document.body.appendChild(reactionPicker);
 }
 let selectedReaction="love";
 function setupReactionButton(){
  const btn=$("likeBtn");btn.addEventListener("pointerdown",()=>{longPressTriggered=false;longPressTimer=setTimeout(()=>{longPressTriggered=true;showReactionPicker();},550);});
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>btn.addEventListener(ev,()=>clearTimeout(longPressTimer)));
 }
 function openJoinLinkForm(){
  let modal=$("joinLinkModal");
  if(!modal){modal=document.createElement("div");modal.id="joinLinkModal";modal.className="modal";
   modal.innerHTML='<form class="modal-box join-link-box" style="max-width:440px"><h2>Join a live by link</h2><p>Paste the live stream URL or room code to watch and chat. This does not request co-host access.</p><input id="joinLiveUrlInput" placeholder="Paste live URL or room code" required style="width:100%;padding:13px;border-radius:12px;margin:12px 0"><p id="joinLinkStatus" role="status"></p><div class="modal-actions"><button type="button" class="btn-secondary" id="cancelJoinLink">Cancel</button><button type="submit" class="btn-primary join-open-btn">▶ Open live</button></div></form>';
   document.body.appendChild(modal);
   modal.querySelector("form").onsubmit=async e=>{e.preventDefault();const raw=$("joinLiveUrlInput").value.trim();let code=raw;try{const u=new URL(raw);code=u.searchParams.get("live")||u.searchParams.get("room")||u.searchParams.get("id")||u.searchParams.get("session")||u.searchParams.get("live_id")||u.hash.replace(/^#(?:live=)?/i,"")||"";if(!code){const parts=u.pathname.split("/").filter(Boolean);const last=parts[parts.length-1]||"";code=/^(live|live\.html|index\.html)$/i.test(last)?(u.searchParams.get("code")||""):last;}if(!code)throw new Error("This share URL does not contain a live session ID or room code.");}catch(parseError){if(parseError instanceof TypeError){code=raw;}else throw parseError;}$("joinLinkStatus").textContent="Looking up active live stream…";const open=modal.querySelector(".join-open-btn");open.disabled=true;try{await joinLive(code);if(state.activeLiveId){modal.classList.add("hidden");$("joinLinkStatus").textContent="";}}catch(err){$("joinLinkStatus").textContent=(err.message||"Could not open live.")+" If the live has ended or the link is invalid, try another live URL or room code."; }finally{open.disabled=false;}};
   $("cancelJoinLink").onclick=()=>modal.classList.add("hidden");
  }
  modal.classList.remove("hidden");$("joinLiveUrlInput").focus();
 }

 $("createLive").onclick=openCreateForm;
 $("createLiveForm").addEventListener("submit",createLive);
 $("cancelCreateLive").onclick=closeCreateForm;
 $("createLiveModal").addEventListener("click",e=>{if(e.target===$("createLiveModal"))closeCreateForm();});
 $("joinRandom").onclick=openJoinLinkForm;
 $("refreshLives").onclick=async()=>{const b=$("refreshLives");b.disabled=true;b.textContent="↻ Refreshing…";try{await loadLives();}finally{b.disabled=false;b.textContent="↻ Refresh";}};
 $("followBtn").onclick=toggleFollowLive;
 $("addGems").onclick=()=>{
  // On the host's single-screen live, the top-right diamond/+ control opens
  // the received-gift history. Keep its informational behavior everywhere else.
  const hostId=String(liveHostUserId||state.host?.id||state.host?.user_id||"");
  const userId=String(currentUser?.id||"");
  const layout=$("videoLayout");
  const isSingleScreenHost=!!hostId&&hostId===userId&&!!layout&&layout.classList.contains("one");
  if(isSingleScreenHost){
   openParticipantGiftHistory(hostId);
   return;
  }
  toast("Diamonds gifted to the host/co-host are recorded in live activity.");
};
 $("likeBtn").onclick=()=>{if(longPressTriggered){longPressTriggered=false;return;}const picked=reactionOptions.find(x=>x[1]===selectedReaction)?.[0]||"❤️";floatLiveReaction(picked);sendLiveReaction(selectedReaction);};setupReactionButton();
 $("shareBtn").onclick=async()=>{try{
   // Resolve the canonical active session before sharing; never share the bare site URL.
   let liveId=String(state.activeLiveId||"").trim(),roomCode="";
   if(db&&liveId){try{const q=await db.from("joint_live_sessions").select("id,room_code,status").eq("id",liveId).in("status",["live","active"]).maybeSingle();if(!q.error&&q.data){liveId=String(q.data.id||liveId);roomCode=String(q.data.room_code||"");}}catch(_){}}
   if(!liveId&&db&&currentUser){try{const q=await db.from("joint_live_sessions").select("id,room_code,status,created_at").eq("host_user_id",currentUser.id).in("status",["live","active"]).order("created_at",{ascending:false}).limit(1).maybeSingle();if(!q.error&&q.data){liveId=String(q.data.id||"");roomCode=String(q.data.room_code||"");state.activeLiveId=liveId;}}catch(_){}}
   if(!liveId){toast("Could not find the active live session ID. Make sure your live is running, then try sharing again.");return;}
   const shareUrl=new URL("/live.html",location.origin);shareUrl.searchParams.set("live",liveId);if(roomCode)shareUrl.searchParams.set("room",roomCode);const url=shareUrl.toString();
   if(navigator.share){try{await navigator.share({url});}catch(e){if(e?.name!=="AbortError")console.warn("Native live share failed",e);}}
   else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);toast("Viewer share link copied: "+url);}else toast("Share this live: "+url);
  }catch(e){console.error("Live share link generation failed",e);toast("Could not generate the live share link. Please try again.");}};
 function addLiveComment(payload){
   if(!payload?.text)return;
   const key=String(payload.event_key||[payload.from||payload.user_id||"",payload.created_at||"",payload.text].join("|"));if(commentKeys.has(key))return;
   commentKeys.add(key);state.chat.push(payload);state.chat=state.chat.slice(-30);renderChat();
   if(commentKeys.size>300){const keep=state.chat.map(m=>String(m.event_key||[m.from||m.user_id||"",m.created_at||"",m.text].join("|")));commentKeys.clear();keep.forEach(k=>commentKeys.add(k));}
 }
 async function syncLiveComments(){
   if(commentSyncBusy||!db||!state.activeLiveId||!state.isLive)return;commentSyncBusy=true;
   try{
     const q=await db.from("joint_live_events").select("user_id,kind,reaction,created_at").eq("session_id",state.activeLiveId).eq("kind","comment").order("created_at",{ascending:false}).limit(100);
     if(q.error)throw q.error;const rows=(q.data||[]).reverse(),ids=[...new Set(rows.map(r=>String(r.user_id||"")).filter(Boolean))];let profiles=[];
     if(ids.length){const p=await db.from("joint_profiles").select("*").in("id",ids);if(!p.error)profiles=p.data||[];}
     const byId=new Map(profiles.map(p=>[String(p.id),p]));rows.forEach(r=>{const id=String(r.user_id||""),p=byId.get(id)||{},text=String(r.reaction||"");if(!text)return;
       const name=publicDisplayName(p,null,p.username||p.handle||"JOINT member"),avatar=p.avatar_url||p.profile_picture||p.photo_url||"";
       addLiveComment({text,user:name,sender:name,from:id,user_id:id,avatar_url:avatar,avatar,created_at:r.created_at,event_key:[id,r.created_at,text].join("|")});
     });
   }catch(e){console.debug("Durable live comment sync unavailable; Realtime Broadcast remains active",e.message||e);}finally{commentSyncBusy=false;}
 }
 function startLiveCommentSync(){if(commentPoll)clearInterval(commentPoll);syncLiveComments();commentPoll=setInterval(syncLiveComments,2200);}
 async function sendMessage(){
  const input=$("messageInput"),text=input.value.trim();if(!text)return;if(!db||!currentUser||!state.activeLiveId){toast("Join a live stream before commenting.");return;}
  const ownProfile=hostProfile||{},sender=publicDisplayName(ownProfile,currentUser,currentUser.user_metadata?.username||currentUser.email?.split("@")[0]||"JOINT member");
  const ownAvatar=ownProfile.avatar_url||ownProfile.profile_picture||ownProfile.photo_url||ownProfile.avatar||ownProfile.image_url||currentUser.user_metadata?.avatar_url||currentUser.user_metadata?.picture||"";
  const createdAt=new Date().toISOString();
  const payload={text:text.slice(0,300),sender,user:sender,username:ownProfile.username||ownProfile.handle||currentUser.user_metadata?.username||"",from:currentUser.id,avatar_url:ownAvatar,avatar:ownAvatar,created_at:createdAt,event_key:[currentUser.id,createdAt,text.slice(0,300)].join("|")};
  try{
    const saved=await db.from("joint_live_events").insert({session_id:state.activeLiveId,user_id:currentUser.id,kind:"comment",reaction:payload.text,created_at:createdAt,recipient_user_id:null,diamond_value:0});
    if(saved.error)console.warn("Live comment history could not be saved:",saved.error.message);
    if(liveChannel){const sent=await liveChannel.send({type:"broadcast",event:"live-comment",payload});if(sent!=="ok")console.warn("Live comment broadcast was not acknowledged:",sent);}
    addLiveComment(payload);input.value="";
    if(saved.error)toast("Comment sent live, but chat history could not be saved.");
  }catch(e){toast("Unable to send comment.");console.warn(e);}
 }
$("messageInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();sendMessage();}});
$("sendMessageBtn").onclick=sendMessage;
$("sparkBtn").onclick=e=>{e.preventDefault();e.stopPropagation();toggleCrownFilter();};
 
 const generalDiamondCounter=document.querySelector(".gems");
  if(generalDiamondCounter){
   generalDiamondCounter.setAttribute("role","button");
   generalDiamondCounter.setAttribute("tabindex","0");
   generalDiamondCounter.setAttribute("aria-label","Stream-wide diamonds. In single-host mode, open the host gift history.");
   const openSingleHostGiftHistory=()=>{
    if(!state.isLive||!state.host?.id||state.guests.filter(Boolean).length>0)return;
    openParticipantGiftHistory(String(state.host.id));
   };
   generalDiamondCounter.addEventListener("click",e=>{if(e.target.closest("#addGems"))return;openSingleHostGiftHistory();});
   generalDiamondCounter.addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&!e.target.closest("#addGems")){e.preventDefault();openSingleHostGiftHistory();}});
  }
  const participantGiftModal=$("participantGiftHistoryModal");
 $("closeParticipantGiftHistory").onclick=()=>{participantGiftModal.classList.add("hidden");participantGiftModal.setAttribute("aria-hidden","true");};
 participantGiftModal.addEventListener("click",e=>{if(e.target===participantGiftModal){participantGiftModal.classList.add("hidden");participantGiftModal.setAttribute("aria-hidden","true");}});
 const giftPanel=$("jointGiftPanel"),giftOptions=$("jointGiftOptions"),giftTarget=$("jointGiftTarget"),giftPin=$("jointGiftPin"),giftStatus=$("jointGiftStatus");
 const memberAnimationPanel=$("jointMemberAnimationModal");let liveGiftCatalog=[],selectedLiveGift=null,memberAnimationKind="advertisement";
 const closeGiftPanel=()=>{giftPanel.classList.add("hidden");giftPanel.setAttribute("aria-hidden","true");};
 $("jointGiftClose").onclick=closeGiftPanel;
 function liveGiftAsset(path){return path?db.storage.from("joint-live-animations").getPublicUrl(path).data.publicUrl:"";}
 function liveGiftPeople(){const people=[];const hostId=liveHostUserId||state.host?.id;if(hostId)people.push({id:String(hostId),label:"Host · "+(state.host?.name||"Host")});(state.guests||[]).forEach((g,i)=>{const id=g.id||g.user_id;if(id&&!people.some(p=>p.id===String(id)))people.push({id:String(id),label:"Co-host "+(i+1)+" · "+(g.name||g.username||"Streamer")});});return people.filter(p=>p.id!==String(currentUser?.id||""));}
 async function loadJointGiftCatalog(){
  if(!db||!state.activeLiveId){toast("Join a live stream first.");return;}
  selectedLiveGift=null;updateJointGiftSendState();giftOptions.textContent="Loading gifts…";
  try{const q=await db.from("joint_live_gift_catalog").select("id,gift_name,diamond_price,animation_path,thumbnail_path").eq("active",true).order("diamond_price",{ascending:true});if(q.error)throw q.error;liveGiftCatalog=q.data||[];giftOptions.replaceChildren();
   if(!liveGiftCatalog.length){giftOptions.textContent="No gifts are available yet.";return;}
   liveGiftCatalog.forEach(g=>{const b=document.createElement("button");b.type="button";b.className="joint-gift-item";b.dataset.giftId=g.id;b.setAttribute("aria-pressed","false");const img=document.createElement("img");img.src=liveGiftAsset(g.thumbnail_path);img.alt="";const label=document.createElement("span");label.textContent=g.gift_name;const price=document.createElement("small");price.textContent=fmt(g.diamond_price)+" 💎";label.append(price);b.append(img,label);b.addEventListener("click",()=>selectJointLiveGift(g,b));giftOptions.append(b);});
  }catch(e){giftOptions.textContent="Gift catalog unavailable: "+(e.message||"Please try again.");console.warn("Live gift catalog unavailable",e);}
 }
 async function openJointGiftPanel(){if(isCurrentUserLiveStreamer()){syncLiveGiftButtonAccess();return;}if(!db||!state.activeLiveId){toast("Join a live stream first.");return;}if(!currentUser){toast("Sign in to send a gift.");return;}
  giftPanel.classList.remove("hidden");giftPanel.setAttribute("aria-hidden","false");giftStatus.textContent="Select a gift above.";giftPin.value="";selectedLiveGift=null;updateJointGiftSendState();
  const isStreamer=String(liveHostUserId||state.host?.id||"")===String(currentUser.id)||(state.guests||[]).some(g=>String(g.id||g.user_id||"")===String(currentUser.id));
  if(isStreamer){giftTarget.hidden=true;giftPin.hidden=true;giftOptions.textContent="Loading gifts received by you…";giftStatus.textContent="Gifts received during this live session";
   try{const q=await db.from("joint_live_events").select("user_id,gift_name,gift_emoji,diamond_value,created_at,recipient_user_id").eq("session_id",state.activeLiveId).eq("kind","gift").eq("recipient_user_id",currentUser.id).order("created_at",{ascending:false}).limit(100);if(q.error)throw q.error;const rows=q.data||[],ids=[...new Set(rows.map(r=>r.user_id).filter(Boolean))];let profiles={};if(ids.length){const p=await db.from("joint_profiles").select("id,username,full_name,avatar_url").in("id",ids);(p.data||[]).forEach(x=>profiles[x.id]=x);}giftOptions.replaceChildren();if(!rows.length){giftOptions.textContent="No gifts received yet.";}else rows.forEach(r=>{const line=document.createElement("div");line.className="joint-gift-item";line.style.cursor="default";const profile=profiles[r.user_id]||{};const avatar=document.createElement("img");avatar.src=profile.avatar_url||"";avatar.alt="";const copy=document.createElement("span");copy.textContent=(profile.username||profile.full_name||"Member")+" · "+(r.gift_emoji||"🎁")+" "+(r.gift_name||"Gift");const price=document.createElement("small");price.textContent=fmt(r.diamond_value)+" Diamonds";copy.append(price);line.append(avatar,copy);giftOptions.append(line);});}catch(e){giftOptions.textContent="Gift history unavailable: "+(e.message||"Please try again.");}return;
  }
  giftTarget.hidden=false;giftPin.hidden=false;giftTarget.replaceChildren();liveGiftPeople().forEach(p=>{const o=document.createElement("option");o.value=p.id;o.textContent=p.label;giftTarget.append(o);});
  if(!giftTarget.options.length){giftOptions.textContent="There is no other streamer available to receive a gift.";return;}await loadJointGiftCatalog();
 }
 $("giftBtn").onclick=()=>{if(isCurrentUserLiveStreamer()){syncLiveGiftButtonAccess();return;}openJointGiftPanel();};
 syncLiveGiftButtonAccess();
 function updateJointGiftSendState(){
  const send=$("jointGiftSend"),pin=String(giftPin.value||"").replace(/\D/g,"").slice(0,6);
  if(giftPin.value!==pin)giftPin.value=pin;
  const ready=!!selectedLiveGift&&pin.length===6&&!!giftTarget.value;
  if(send){send.disabled=false;send.setAttribute("aria-disabled",ready?"false":"true");send.classList.toggle("is-ready",ready);}
 }
 function selectJointLiveGift(gift,button){
  const price=Number(gift?.diamond_price);
  if(!gift||!Number.isSafeInteger(price)||price<1){giftStatus.textContent="This gift has an invalid Diamond price.";return;}
  selectedLiveGift=gift;
  giftOptions.querySelectorAll(".joint-gift-item[data-gift-id]").forEach(item=>{
   const chosen=String(item.dataset.giftId)===String(gift.id);
   item.classList.toggle("is-selected",chosen);
   item.setAttribute("aria-pressed",chosen?"true":"false");
  });
  if(button){button.classList.add("is-selected");button.setAttribute("aria-pressed","true");}
  giftStatus.textContent=gift.gift_name+" selected · "+fmt(price)+" 💎. Enter your PIN and tap Send gift.";
  updateJointGiftSendState();
 }
 giftPin.addEventListener("input",updateJointGiftSendState);
 giftPin.addEventListener("keyup",updateJointGiftSendState);
 giftPin.addEventListener("change",updateJointGiftSendState);
 giftPin.addEventListener("blur",updateJointGiftSendState);
 giftTarget.addEventListener("change",updateJointGiftSendState);
 giftOptions.addEventListener("click",ev=>{
  const b=ev.target.closest("button[data-gift-id]");if(!b)return;
  const gift=liveGiftCatalog.find(g=>String(g.id)===String(b.dataset.giftId));if(gift)selectJointLiveGift(gift,b);
 });
 $("jointGiftSend").addEventListener("click",async()=>{
  const b=$("jointGiftSend"),gift=selectedLiveGift;
  if(!gift){giftStatus.textContent="Select a gift above first.";updateJointGiftSendState();return;}
  const price=Number(gift.diamond_price),pin=String(giftPin.value||"").replace(/\D/g,"").slice(0,6),recipient=giftTarget.value;
  if(!/^\d{6}$/.test(pin)){giftStatus.textContent="Enter your six-digit Diamond Wallet PIN first.";giftPin.focus();return;}
  if(!recipient){giftStatus.textContent="Choose a host or co-host.";return;}
  b.disabled=true;b.textContent="Sending…";giftStatus.textContent="Verifying PIN and processing gift securely…";
  try{
   const result=await db.rpc("joint_live_send_catalog_gift",{p_session_id:state.activeLiveId,p_gift_id:gift.id,p_diamond_amount:price,p_is_split:false,p_pin:pin,p_recipient_user_id:recipient,p_idempotency_key:crypto.randomUUID()});
   if(result.error||!result.data?.ok)throw Error(result.error?.message||result.data?.message||"Gift payment failed.");
   const target=liveGiftPeople().find(p=>p.id===recipient);
   const payload={kind:"gift",gift_name:gift.gift_name,emoji:"🎁",animation_url:liveGiftAsset(gift.animation_path),diamond_value:price,recipient_user_id:recipient,user_id:currentUser.id,from:currentUser.id,sender:publicDisplayName(hostProfile,currentUser,"JOINT member"),sender_username:hostProfile.username||hostProfile.handle||currentUser.user_metadata?.username||"",avatar_url:hostProfile.avatar_url||hostProfile.profile_picture||hostProfile.photo_url||currentUser.user_metadata?.avatar_url||"",gift_icon_url:liveGiftAsset(gift.thumbnail_path||gift.icon_path||gift.image_path)};
   const animationPayload={...payload,event_id:crypto.randomUUID(),duration:8};playJointPaidAnimation(animationPayload);if(liveChannel)try{const sent=await liveChannel.send({type:"broadcast",event:"live-paid-animation",payload:animationPayload});if(sent!=="ok")console.warn("Gift animation broadcast was not acknowledged:",sent);}catch(e){console.warn("Gift animation broadcast failed",e);}
   giftStatus.textContent="Gift sent successfully to "+(target?.label||"streamer")+".";
   toast("Gift sent successfully.");
   closeGiftPanel();
   selectedLiveGift=null;giftPin.value="";giftOptions.querySelectorAll("[data-gift-id]").forEach(item=>{item.classList.remove("is-selected");item.setAttribute("aria-pressed","false");});
  }catch(e){giftStatus.textContent="Gift not sent: "+(e.message||"Payment failed.");}
  finally{b.textContent="Send gift";updateJointGiftSendState();}
 });
 function openJointMemberAnimation(kind){if(!state.activeLiveId){toast("Join a live stream before sending an animation.");return;}memberAnimationKind=kind;$("jointMemberAnimationTitle").textContent=kind==="advertisement"?"Advertisement":"Expression";$("jointMemberAnimationNameLabel").textContent=kind==="advertisement"?"Brand / advertisement name":"Expression name";$("jointMemberAnimationName").placeholder=kind==="advertisement"?"Enter your brand name":"Name your expression";$("jointMemberAnimationFile").value="";$("jointMemberAnimationInfo").textContent="Choose an MP4 or WebM video between 5 and 30 seconds (maximum 50 MB).";memberAnimationPanel.classList.remove("hidden");}
 $("openJointAdvertisement").onclick=()=>openJointMemberAnimation("advertisement");$("openJointExpression").onclick=()=>openJointMemberAnimation("expression");$("closeJointMemberAnimation").onclick=()=>memberAnimationPanel.classList.add("hidden");
 $("proceedJointMemberAnimation").onclick=async()=>{const button=$("proceedJointMemberAnimation"),file=$("jointMemberAnimationFile").files[0],name=$("jointMemberAnimationName").value.trim();if(!file||!name){$("jointMemberAnimationInfo").textContent="Enter a name and select a video.";return;}if(!["video/mp4","video/webm"].includes(file.type)){$("jointMemberAnimationInfo").textContent="Choose an MP4 or WebM video.";return;}if(file.size>50*1024*1024){$("jointMemberAnimationInfo").textContent="Video must not exceed 50 MB.";return;}button.disabled=true;let objectUrl="";
  try{objectUrl=URL.createObjectURL(file);const meta=await new Promise((resolve,reject)=>{const v=document.createElement("video");v.preload="metadata";v.onloadedmetadata=()=>resolve({duration:v.duration,width:v.videoWidth});v.onerror=()=>reject(Error("Could not read this video."));v.src=objectUrl;});URL.revokeObjectURL(objectUrl);objectUrl="";if(meta.duration<5||meta.duration>30)throw Error("Video duration must be between 5 and 30 seconds.");const targetWidth=Math.max(1,$("videoLayout")?.clientWidth||document.documentElement.clientWidth);if(meta.width>targetWidth)throw Error("Video is wider than the live display. Choose a narrower video.");
   const settings=await db.from("joint_live_gift_settings").select("advertisement_diamonds_per_second,expression_diamonds_per_second").eq("id","global").single();if(settings.error)throw settings.error;const rate=Number(memberAnimationKind==="advertisement"?settings.data.advertisement_diamonds_per_second:settings.data.expression_diamonds_per_second);if(!Number.isSafeInteger(rate)||rate<1)throw Error("Admin has not configured a valid price per second.");const seconds=Math.ceil(meta.duration),cost=seconds*rate;const ext=file.type==="video/webm"?"webm":"mp4",path=currentUser.id+"/"+crypto.randomUUID()+"."+ext;$("jointMemberAnimationInfo").textContent="Uploading animation…";
   const upload=await db.storage.from("joint-live-temporary").upload(path,file,{upsert:false,contentType:file.type});if(upload.error)throw upload.error;const url=db.storage.from("joint-live-temporary").getPublicUrl(path).data.publicUrl;const recipients=liveGiftPeople();if(!recipients.length)throw Error("No host or co-host is available to receive this gift.");
   const recipient=recipients.find(p=>p.id===giftTarget.value)||recipients[0];const pin=giftPin.value;if(!/^\d{6}$/.test(pin))throw Error("Enter your six-digit Diamond Wallet PIN in the gift window first.");const payment=await db.rpc("joint_live_send_paid_animation",{p_session_id:state.activeLiveId,p_kind:memberAnimationKind,p_display_name:name,p_duration_seconds:seconds,p_diamond_amount:cost,p_is_split:false,p_pin:pin,p_recipient_user_id:recipient.id,p_idempotency_key:crypto.randomUUID()});if(payment.error||!payment.data?.ok)throw Error(payment.error?.message||payment.data?.message||"Animation payment failed.");
   const payload={event_id:crypto.randomUUID(),animation_url:url,duration:meta.duration,gift_name:(memberAnimationKind==="advertisement"?"Advertisement: ":"Expression: ")+name,sender:publicDisplayName(hostProfile,currentUser,"JOINT member"),sender_username:hostProfile.username||hostProfile.handle||currentUser.user_metadata?.username||"",avatar_url:hostProfile.avatar_url||hostProfile.profile_picture||hostProfile.photo_url||"",emoji:"🎁",recipient_user_id:recipient.id,from:currentUser.id,gifter_user_id:currentUser.id};playJointPaidAnimation(payload);if(liveChannel){const sent=await liveChannel.send({type:"broadcast",event:"live-paid-animation",payload});if(sent!=="ok")console.warn("Paid animation broadcast was not acknowledged:",sent);}toast("Your "+memberAnimationKind+" was sent to "+recipient.label+".");memberAnimationPanel.classList.add("hidden");closeGiftPanel();setTimeout(()=>db.storage.from("joint-live-temporary").remove([path]).catch(()=>{}),Math.ceil(meta.duration*1000)+10000);
  }catch(e){$("jointMemberAnimationInfo").textContent=e.message||"Could not send this animation.";if(objectUrl)URL.revokeObjectURL(objectUrl);}finally{button.disabled=false;}
 };
 let jointPaidAnimationTimer=null;
 const jointSeenPaidAnimationIds=new Set();const jointRecentGiftFingerprints=new Map();
 function playJointPaidAnimation(payload){
  if(!payload?.animation_url)return;const root=$("stage");if(!root||root.classList.contains("hidden"))return;
  const eventId=String(payload.event_id||"");
  const fingerprint=[payload.from||payload.user_id||payload.gifter_user_id||"",payload.recipient_user_id||"",payload.gift_name||"",payload.kind||""].join("|");
  const fingerprintAt=jointRecentGiftFingerprints.get(fingerprint)||0;
  if(fingerprint&&Date.now()-fingerprintAt<4500)return;
  if(fingerprint)jointRecentGiftFingerprints.set(fingerprint,Date.now());
  if(eventId&&jointSeenPaidAnimationIds.has(eventId))return;
  if(eventId){jointSeenPaidAnimationIds.add(eventId);if(jointSeenPaidAnimationIds.size>150){const oldest=jointSeenPaidAnimationIds.values().next().value;jointSeenPaidAnimationIds.delete(oldest);}}
  let overlay=$("jointPaidAnimationStage");if(!overlay){overlay=document.createElement("div");overlay.id="jointPaidAnimationStage";overlay.setAttribute("aria-hidden","true");root.append(overlay);}
  if(jointPaidAnimationTimer){clearTimeout(jointPaidAnimationTimer);jointPaidAnimationTimer=null;}
  root.querySelectorAll(".joint-gift-sender-card").forEach(card=>card.remove());
  overlay.replaceChildren();overlay.className=root.classList.contains("multi-live")?"multi-activity-gift-overlay":"single-activity-gift-overlay";overlay.style.display="grid";
  const video=document.createElement("video");video.src=payload.animation_url;video.autoplay=true;video.playsInline=true;video.controls=false;video.preload="auto";
  video.muted=false;video.defaultMuted=false;video.volume=1;video.setAttribute("playsinline","");video.setAttribute("autoplay","");video.style.cssText="display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;pointer-events:none";overlay.append(video);

  // The sender card is rendered locally on every participant/viewer device from
  // the same Realtime payload, so it does not depend on a viewer-side DB query.
  const multi=root.classList.contains("multi-live");
  const recipientId=String(payload.recipient_user_id||"");
  let cardTargets=[];
  if(multi){
   const tiles=[...root.querySelectorAll("#videoLayout .tile")];
   cardTargets=recipientId?tiles.filter(tile=>String(tile.dataset.user||"")===recipientId):tiles;
  }else{
   cardTargets=[root];
  }
  if(!cardTargets.length&&multi)cardTargets=[root.querySelector("#videoLayout")||root];
  const cards=[];
  cardTargets.forEach(target=>{
   const card=document.createElement("div");card.className="joint-gift-sender-card"+(multi?" is-multi":" is-single");
   const avatar=document.createElement("span");avatar.className="joint-gift-sender-avatar";
   const avatarUrl=String(payload.avatar_url||"");
   if(/^https?:\/\//i.test(avatarUrl)){const img=document.createElement("img");img.src=avatarUrl;img.alt="";img.referrerPolicy="no-referrer";avatar.append(img);}
   else avatar.textContent="👤";
   const identity=document.createElement("span");identity.className="joint-gift-sender-identity";
   const username=document.createElement("strong");username.textContent=String(payload.sender||payload.display_name||"JOINT member");
   const handle=String(payload.sender_username||payload.username||"").trim();
   if(handle){const small=document.createElement("small");small.textContent=handle.startsWith("@")?handle:"@"+handle;identity.append(username,small);}else identity.append(username);
   const gift=document.createElement("span");gift.className="joint-gift-sender-gift";
   const iconUrl=String(payload.gift_icon_url||"");
   if(/^https?:\/\//i.test(iconUrl)){const img=document.createElement("img");img.src=iconUrl;img.alt="";img.referrerPolicy="no-referrer";gift.append(img);}
   else if(payload.emoji&&payload.emoji!=="🎁")gift.textContent=String(payload.emoji);else gift.textContent="";
   const giftName=document.createElement("span");giftName.className="joint-gift-sender-name";giftName.textContent=String(payload.gift_name||"Gift");
   card.append(avatar,identity,gift,giftName);target.append(card);cards.push(card);
  });

  let finished=false;const finish=()=>{if(finished)return;finished=true;if(jointPaidAnimationTimer){clearTimeout(jointPaidAnimationTimer);jointPaidAnimationTimer=null;}video.pause();video.removeAttribute("src");video.load();overlay.replaceChildren();overlay.style.display="none";overlay.remove();cards.forEach(card=>card.remove());};
  video.addEventListener("ended",finish,{once:true});video.addEventListener("error",finish,{once:true});
  const duration=Math.max(1,Math.min(30,Number(payload.duration)||15));jointPaidAnimationTimer=setTimeout(finish,duration*1000);
  video.play().catch(error=>{
   console.debug("Gift animation audio autoplay was blocked; retrying muted:",error);
   video.muted=true;video.play().catch(finish);
  });
 }
 let leavingLive=false;
 function updateLeaveButtonLabel(){
   const button=$("leaveLiveBtn");if(!button)return;
   const hostId=state.host?.id||state.host?.user_id||state.host?.host_user_id;
   button.textContent=currentUser?.id&&hostId&&String(currentUser.id)===String(hostId)?"End live stream":"Leave live";
 }
 async function leaveLiveNow(){
  if(leavingLive)return;leavingLive=true;
  const leaveButton=$("leaveLiveBtn");leaveButton.disabled=true;
  const liveId=state.activeLiveId,viewerId=currentUser?.id;
  if(!liveId){
   leavingLive=false;leaveButton.disabled=false;
   state.isLive=false;$("stage").classList.add("hidden");$("lobby").classList.remove("hidden");await loadLives();return;
  }
  let ownerId=state.host?.id||state.host?.user_id||state.host?.host_user_id;
  let sessionStatus=null;
  try{
   const owner=await db.from("joint_live_sessions").select("host_user_id,status").eq("id",liveId).maybeSingle();
   if(owner.error)throw owner.error;
   if(!owner.data)throw new Error("Live session was not found. It may already have ended.");
   if(owner.data.host_user_id)ownerId=owner.data.host_user_id;sessionStatus=owner.data.status;
  }catch(e){
   console.error("Live owner lookup failed:",e);toast("Could not verify stream owner: "+(e.message||"unknown error"));
   leavingLive=false;leaveButton.disabled=false;updateLeaveButtonLabel();return;
  }
  const isHost=!!(viewerId&&ownerId&&String(viewerId)===String(ownerId));
  leaveButton.textContent=isHost?"Ending live…":"Leaving…";
  $("leavePopover").classList.add("hidden");
  try{
   if(isHost){
    // The old LiveBackend.leaveLive method is a participant-exit operation, not a guaranteed session-ending operation.
    // End the actual shared session directly and verify the host-owned live row was changed.
    if(sessionStatus!=="ended"){
     const ended=await db.from("joint_live_sessions").update({status:"ended",ended_at:new Date().toISOString()}).eq("id",liveId).eq("host_user_id",viewerId).eq("status","live").select("id,status").maybeSingle();
     if(ended.error)throw ended.error;
     if(!ended.data||ended.data.status!=="ended")throw new Error("The live session was not ended by the backend. Check host permissions or session status and try again.");
    }
    clearInterval(hostSessionHeartbeat);hostSessionHeartbeat=null;
    try{await db.from("joint_live_participants").update({status:"left",left_at:new Date().toISOString()}).eq("session_id",liveId).eq("user_id",viewerId);}catch(_){}
    try{if(liveChannel)await liveChannel.send({type:"broadcast",event:"live-ended",payload:{session_id:liveId,host_user_id:viewerId}});}catch(e){console.warn("Live-ended broadcast failed after ending session:",e);}
   }else if(db&&viewerId){
    const left=await db.from("joint_live_participants").update({status:"left",left_at:new Date().toISOString()}).eq("session_id",liveId).eq("user_id",viewerId);
    if(left.error)throw left.error;
   }
  }catch(e){
   console.error("Leave/end live backend update failed:",e);toast("Could not end/leave live: "+(e.code?"["+e.code+"] ":"")+(e.message||"unknown server error"));
   leavingLive=false;leaveButton.disabled=false;updateLeaveButtonLabel();
   // Keep the live screen and host camera running so the owner can retry.
   return;
  }
  // Backend action succeeded. Now release media and transition away.
  clearInterval(commentPoll);commentPoll=null;
  $("stage").classList.add("hidden");$("lobby").classList.remove("hidden");
  if(crownRenderer){crownRenderer.stop();crownRenderer=null;}crownFilterEnabled=false;syncCrownFilterAccess();
  try{if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}}catch(e){console.warn("Camera/mic shutdown failed:",e);}
  try{if(sfuPeer){sfuPeer.close();sfuPeer=null;}}catch(_){} try{if(publisherPeer){publisherPeer.close();publisherPeer=null;}}catch(_){}
  publisherPeers.forEach(pc=>{try{pc.close();}catch(_){}});publisherPeers.clear();publisherSubscribed.clear();remoteTrackOwners.clear();
  if(publisherPoll){clearInterval(publisherPoll);publisherPoll=null;}
  stopLiveGiftSync();state.isLive=false;state.joined=false;state.activeLiveId=null;liveHostUserId=null;liveChannelReady=null;state.host=null;state.guests=[];state.chat=[];state.followed=false;state.viewers=0;clearLiveRecovery();
  try{if(liveChannel){await db.removeChannel(liveChannel);liveChannel=null;}}catch(e){console.warn("Channel cleanup failed:",e);}
  try{if(sfuPeer){sfuPeer.close();sfuPeer=null;}}catch(_){} try{if(publisherPeer){publisherPeer.close();publisherPeer=null;}}catch(_){}
  publisherPeers.forEach(pc=>{try{pc.close();}catch(_){}});publisherPeers.clear();publisherSubscribed.clear();remoteTrackOwners.clear();
  if(publisherPoll){clearInterval(publisherPoll);publisherPoll=null;}
  if(participantPoll){clearInterval(participantPoll);participantPoll=null;}
  if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}
  $("stage").classList.add("hidden");$("lobby").classList.remove("hidden");$("leavePopover").classList.add("hidden");
  $("timer").textContent="00:00:00";$("viewerCount").textContent="0";$("diamondCount").textContent="0";$("likeCount").textContent="0";
  toast(isHost?"Live ended.":"You left the live.");
  try{await loadLives();}catch(e){console.warn("Live list refresh failed after leave:",e);}
  // Force a full document navigation after leaving, regardless of list refresh.
  setTimeout(()=>{try{window.location.reload();}catch(_){window.location.href=window.location.href;}},150);
}
async function requestCohost(){
  if(!state.activeLiveId||!currentUser||!liveChannel){toast("Join a live stream first.");return;}
  if(currentCohostRequest===state.activeLiveId){toast("Your co-host call request is already pending.");return;}
  if([state.host,...state.guests].filter(Boolean).length>=MAX_LIVE_PARTICIPANTS){toast("This live already has the maximum number of on-screen participants.");return;}
  try{
   if(!liveChannelReady)await setupOldLiveBackendChannel();
   await liveChannelReady;
   const profile=await db.from("joint_profiles").select("*").eq("id",currentUser.id).maybeSingle();
   const p=profile.data||{},name=p.full_name||p.name||p.display_name||p.username||currentUser.email?.split("@")[0]||"Viewer",username=p.username||p.handle||"viewer",avatar=p.avatar_url||p.profile_picture_url||p.profile_picture||p.photo_url||p.avatar_url||null;
   const sent=await liveChannel.send({type:"broadcast",event:"live-call-request",payload:{from:currentUser.id,display_name:name,username:username,handle:username,avatar_url:avatar,verified:!!(p.is_verified||p.verified||p.verification_status==="verified")}});
   if(sent!=="ok")throw new Error("Your request could not reach the host. Please try again.");
   currentCohostRequest=state.activeLiveId;$("inviteCoHost").textContent="Request sent";$("inviteCoHost").disabled=true;
   toast("Calling the host to join as co-host…");
   if(requestPoll)clearInterval(requestPoll);
   requestPoll=setInterval(async()=>{try{const q=await db.from("joint_live_participants").select("user_id,role,status").eq("session_id",state.activeLiveId).eq("user_id",currentUser.id).eq("status","connected").maybeSingle();if(q.data&&sfuRole!=="cohost"){clearInterval(requestPoll);requestPoll=null;currentCohostRequest=null;$("inviteCoHost").textContent="＋ Co-host";$("inviteCoHost").disabled=false;sfuRole="cohost";syncLiveGiftButtonAccess();syncCrownFilterAccess();if(!state.guests.some(g=>String(g.id)===String(currentUser.id)))state.guests.push({id:currentUser.id,name,handle:"@"+username,avatar:avatar});renderTiles();await publishCamera();await discoverPublishers();toast("You joined the live as a co-host.");}}catch(e){console.warn("Old live participant status check failed",e);}},2500);
  }catch(e){toast(e.message||"Unable to call the host.");}
 }
 function confirmLiveAction(message,confirmLabel="Confirm"){
  const modal=$("jointLiveConfirm"),messageNode=$("jointLiveConfirmMessage"),ok=$("jointLiveConfirmOk"),cancel=$("jointLiveConfirmCancel");
  if(!modal||!messageNode||!ok||!cancel)return Promise.resolve(false);
  messageNode.textContent=String(message||"Are you sure?");
  ok.textContent=confirmLabel;modal.hidden=false;modal.setAttribute("aria-hidden","false");
  return new Promise(resolve=>{
    let settled=false;
    const finish=value=>{
      if(settled)return;settled=true;modal.hidden=true;modal.setAttribute("aria-hidden","true");
      ok.removeEventListener("click",accept);cancel.removeEventListener("click",decline);modal.removeEventListener("click",outside);document.removeEventListener("keydown",escape);
      resolve(value);
    };
    const accept=()=>finish(true),decline=()=>finish(false),outside=e=>{if(e.target===modal)finish(false);},escape=e=>{if(e.key==="Escape")finish(false);};
    ok.addEventListener("click",accept);cancel.addEventListener("click",decline);modal.addEventListener("click",outside);document.addEventListener("keydown",escape);
    cancel.focus();
  });
}
async function removeLiveCohost(userId){
   if(!isCurrentUserLiveHost()||!userId||!state.activeLiveId)return;
   const person=state.guests.find(g=>String(g.id)===String(userId));
   if(!person){toast("That co-host is no longer connected.");return;}
   if(!await confirmLiveAction(`Remove ${person.name||"this co-host"} from your live stream?`,"Remove co-host"))return;
   const button=$("videoLayout").querySelector(`[data-remove-cohost="${CSS.escape(String(userId))}"]`);
   if(button){button.disabled=true;button.textContent="Removing…";}
   try{
    const result=await sfuCall("remove-guest",{guest_user_id:userId});
    if(!result?.ok)throw new Error(result?.error||"The co-host could not be removed.");
    state.guests=state.guests.filter(g=>String(g.id)!==String(userId));
    publisherSubscribed.delete(String(userId));publisherPeers.delete(String(userId));
    for(const [mid,owner] of remoteTrackOwners)if(owner===String(userId))remoteTrackOwners.delete(mid);
    const removedMedia=remoteVideos.get(String(userId));if(removedMedia)removedMedia.getTracks().forEach(track=>{try{track.stop();}catch(_){}});remoteVideos.delete(String(userId));
    renderTiles();
    if(liveChannel)await liveChannel.send({type:"broadcast",event:"live-cohost-removed",payload:{user_id:userId,by:currentUser.id}});
    toast((person.name||"Co-host")+" has been removed from the live.");
   }catch(e){
    console.error("Live co-host removal failed:",e);
    toast("Could not remove co-host: "+(e.message||"Please try again."));
    if(button){button.disabled=false;button.textContent="Remove co-host";}
   }
  }
 async function showCohostRequests(){
  $("cohostRequestsModal").classList.remove("hidden");await loadCohostRequests();
 }
 async function loadCohostRequests(){
  if(!db||!state.activeLiveId||!isCurrentUserLiveHost())return;
  const rows=[...liveCallRequests.values()];
  $("cohostRequestsList").innerHTML=rows.length?rows.map(r=>`<div class="cohost-request-row"><span class="cohost-request-avatar">${r.requester_avatar_url?`<img src="${esc(r.requester_avatar_url)}" alt="${esc(r.requester_name||"Viewer")} profile picture">`:"👤"}</span><span class="cohost-request-copy"><strong class="cohost-request-name">${esc(r.requester_name||"Viewer")}${r.requester_verified?` <span style="color:#36a9ff" title="Verified">✓</span>`:""}</strong><span class="cohost-request-handle">@${esc(r.requester_username||"viewer")} wants to join</span></span><button class="btn-primary cohost-request-accept" data-accept="${esc(r.requester_user_id)}">Accept</button></div>`).join(""):`<p class="empty">Waiting for viewers to call in…</p>`;
  $("cohostRequestsList").querySelectorAll("[data-accept]").forEach(b=>b.onclick=()=>acceptCohost(b.dataset.accept));
 }
 async function acceptCohost(userId){
  try{
   if(!isCurrentUserLiveHost()||!liveChannel||!state.activeLiveId)throw new Error("Only the live host can accept co-host requests.");
   const active=await db.from("joint_live_participants").select("user_id,role,status").eq("session_id",state.activeLiveId).eq("status","connected");
   if(active.error)throw active.error;
   const activeUsers=new Set((active.data||[]).map(p=>String(p.user_id)));
   if(!activeUsers.has(String(userId))&&activeUsers.size>=MAX_LIVE_PARTICIPANTS){toast("This live has reached the maximum of 4 participants total, including the host.");return;}
   // Do not insert/update the caller's row here: RLS correctly blocks the host
   // from writing another user's participant record. The caller claims it after
   // receiving this broadcast in the live-call-accepted handler above.
   const sent=await liveChannel.send({type:"broadcast",event:"live-call-accepted",payload:{to:userId,from:currentUser.id}});
   if(sent!=="ok")throw new Error("The acceptance could not reach the caller. Please try again.");
   liveCallRequests.delete(userId);toast("Co-host call accepted. They will join automatically.");await loadCohostRequests();
  }catch(e){toast(e.message||"Could not accept co-host request.");}
 }
 $("inviteCoHost").onclick=async()=>{if(isCurrentUserLiveHost())await showCohostRequests();else await requestCohost();};
 $("closeCohostRequests").onclick=()=>{$("cohostRequestsModal").classList.add("hidden");if(cohostPoll){clearInterval(cohostPoll);cohostPoll=null;}};

 $("extraBtn").onclick=e=>{e.stopPropagation();$("leavePopover").classList.toggle("hidden");};
 $("leaveLiveBtn").onclick=leaveLiveNow;
 document.addEventListener("click",e=>{
   if(!$("leavePopover").contains(e.target)&&e.target!==$("extraBtn"))$("leavePopover").classList.add("hidden");
   if(!e.target.closest(".tile .more,.cohost-action-menu"))$("videoLayout")?.querySelectorAll(".cohost-action-menu").forEach(m=>m.classList.add("hidden"));
  });
 document.addEventListener("contextmenu",e=>{if(!e.target.closest("input,textarea,[contenteditable=true]"))e.preventDefault();});
 document.addEventListener("selectstart",e=>{if(!e.target.closest("input,textarea,[contenteditable=true]"))e.preventDefault();});
 $("modalCancel").onclick=()=>$("modal").classList.add("hidden");
 setInterval(()=>{if(state.isLive){state.seconds=Math.floor((Date.now()-state.startAt)/1000);const h=String(Math.floor(state.seconds/3600)).padStart(2,"0"),m=String(Math.floor(state.seconds%3600/60)).padStart(2,"0"),s=String(state.seconds%60).padStart(2,"0");$("timer").textContent=`${h}:${m}:${s}`;}},1000);
 setInterval(()=>{if(!$("stage").classList.contains("hidden"))return;loadLives();},15000);setInterval(()=>{if(state.isLive)loadEngagementTotals();},2500);
 syncCrownFilterAccess();
 (async()=>{try{db=await window.jointSupabaseConnection;}catch(e){console.warn("Supabase not ready",e);}const restored=await restoreHostLive();if(!restored)loadLives();if(db&&typeof db.channel==="function"){try{db.channel("joint-live-discovery-feed").on("postgres_changes",{event:"*",schema:"public",table:"joint_live_sessions"},()=>{if($("stage").classList.contains("hidden"))loadLives();}).subscribe();}catch(e){console.debug("Live discovery realtime subscription unavailable; polling remains active.",e);}}})();
})();