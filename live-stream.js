/* JOINT Live: public stream creation, camera publishing and SFU playback. */
(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 const state={isLive:false,joined:false,host:null,guests:[],title:"",description:"",viewers:0,diamonds:0,likes:0,startAt:0,seconds:0,followed:false,activeTab:"chat",chat:[],activeLiveId:null};
 let db=null,currentUser=null,hostProfile={},localStream=null,sfuPeer=null,sfuRole="viewer",mediaVideo=null,remoteVideos=new Map();
 const LIVE_RECOVERY_KEY="joint-live-active-v1";
 const saveLiveRecovery=()=>{try{localStorage.setItem(LIVE_RECOVERY_KEY,JSON.stringify({id:state.activeLiveId,title:state.title,description:state.description,host:state.host,startedAt:state.startedAt||Date.now()}));}catch(e){console.warn("Live recovery state could not be saved",e);}};
 const clearLiveRecovery=()=>{try{localStorage.removeItem(LIVE_RECOVERY_KEY);}catch(_){}};
 const makeRoomCode = () => { const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const bytes=new Uint8Array(8); crypto.getRandomValues(bytes); return Array.from(bytes,b=>chars[b%chars.length]).join(''); };
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const fmt=n=>Number(n||0).toLocaleString("en-US");
 function toast(msg){const t=$("toast");if(!t)return;t.textContent=msg;t.classList.remove("hidden");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.add("hidden"),2600);}
 async function initAuth(){
   db=await window.jointSupabaseConnection;
   if(!db)throw new Error("Supabase connection is unavailable.");
   const {data,error}=await db.auth.getUser();if(error)throw error;
   currentUser=data?.user;if(!currentUser)throw new Error("Please sign in before creating a live stream.");
   try{const r=await db.from("joint_profiles").select("*").eq("id",currentUser.id).maybeSingle();if(!r.error&&r.data)hostProfile=r.data;}catch(_){}
   const name=hostProfile.full_name||hostProfile.name||hostProfile.username||hostProfile.handle||currentUser.user_metadata?.full_name||currentUser.email?.split("@")[0]||"JOINT member";
   const handle="@"+(hostProfile.username||hostProfile.handle||currentUser.user_metadata?.username||currentUser.id.slice(0,8));
   state.host={id:currentUser.id,name,handle,avatar:hostProfile.avatar_url||hostProfile.profile_picture||hostProfile.photo_url||"👤"};
 }
 function renderLives(items=[]){
  $("liveGrid").innerHTML=items.length?items.map(l=>`<article class="live-card" data-live="${esc(l.id)}"><div class="thumb">${l.thumbnail_url?`<img src="${esc(l.thumbnail_url)}" alt="">`:""}<span class="live-badge">● LIVE</span><span class="viewers">♟ ${esc(l.viewer_count??0)}</span></div><div class="card-info"><strong>${esc(l.title||"Live stream")}</strong><p>${esc(l.description||"")}</p><div class="host-row">${esc(l.host_name||"Host")}</div></div></article>`).join(""):`<div class="empty">No public live streams are currently available.</div>`;
  $("liveGrid").querySelectorAll("[data-live]").forEach(el=>el.addEventListener("click",()=>joinLive(el.dataset.live)));
 }
 async function loadLives(){
  try{
   if(window.LiveBackend&&typeof window.LiveBackend.listActiveLives==="function"){renderLives(await window.LiveBackend.listActiveLives());return;}
   if(!db){db=await window.jointSupabaseConnection;}
   const {data,error}=await db.from("joint_live_sessions").select("id,title,description,host_name,thumbnail_url,viewer_count,created_at").eq("audience","public").eq("status","live").order("created_at",{ascending:false}).limit(30);
   if(error)throw error;renderLives(data||[]);
  }catch(e){console.warn("Active JOINT Live streams could not be loaded.",e);renderLives([]);}
 }
 function tile(person,index){
  const role=index===0?"👑 Host":"🎙 Co-Host";
  const avatar=person.avatar_url||person.avatar||"👤";
  const avatarMarkup=/^https?:\/\//i.test(String(avatar))?`<img src="${esc(avatar)}" alt="">`:esc(avatar);
  return `<div class="tile" data-user="${esc(person.id||"")}"><div class="person">${avatarMarkup}</div><video class="live-person-video" autoplay playsinline ${index===0?'muted':''}></video><span class="role">${role}</span><span class="name">🎙 ${esc(person.name||"JOINT member")}</span>${index>0?`<button class="more" data-remove="${index}" aria-label="Guest options">•••</button>`:""}</div>`;
 }
 function renderTiles(){
  const people=[state.host,...state.guests].filter(Boolean).slice(0,4),layout=$("videoLayout");
  layout.className="video-layout "+(["one","two","three","four"][Math.max(0,people.length-1)]);
  layout.innerHTML=people.map(tile).join("");
  if(localStream){const hostTile=layout.querySelector(".tile"),v=hostTile?.querySelector("video");if(hostTile)hostTile.classList.add("camera-active");if(v){v.autoplay=true;v.playsInline=true;v.muted=true;v.setAttribute("muted","");v.srcObject=localStream;v.style.display="block";v.style.opacity="1";v.play().catch(err=>console.warn("Camera preview autoplay was blocked:",err));}}
  layout.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{const i=Number(b.dataset.remove);if(i>0){state.guests.splice(i-1,1);renderTiles();}}));
  $("streamTitle").textContent=state.title;$("streamHost").textContent=(state.host?.handle||"")+" · Host";const av=$("hostAvatar"),avatar=String(state.host?.avatar||"👤");if(/^https?:\/\//i.test(avatar)){av.innerHTML=`<img src="${esc(avatar)}" alt="Host avatar">`;av.style.padding="0";av.style.overflow="hidden";}else{av.textContent=avatar;av.style.padding="";av.style.overflow="";}
 }
 function renderChat(){ $("chatArea").innerHTML=state.chat.slice(-6).map(m=>`<div class="chat-line"><span class="avatar">${esc(m.avatar||"👤")}</span><span class="message"><b>${esc(m.user||"")}</b><br>${esc(m.text||"")}</span></div>`).join("");}
 function openStage(){ $("lobby").classList.add("hidden");$("stage").classList.remove("hidden");state.isLive=true;state.startAt=state.startedAt||Date.now();renderTiles();renderChat(); }
 function openCreateForm(){ $("createLiveModal").classList.remove("hidden");$("createLiveStatus").textContent="";$("newLiveTitle").focus(); }
 function closeCreateForm(){ $("createLiveModal").classList.add("hidden"); }
 async function sfuCall(action,extra={}){
   const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error("Your sign-in expired. Please sign in again.");
   const {data,error}=await db.functions.invoke("joint-live-sfu",{body:{action,live_session_id:state.activeLiveId,...extra}});
   if(error){let detail=error.message||"Live media server request failed.";try{const r=error.context?.clone?error.context.clone():error.context;const p=r?.json?await r.json():null;if(p?.error||p?.message)detail=p.error||p.message;if(r?.status)detail+=" (HTTP "+r.status+")";}catch(_){}throw new Error(detail);}
   if(!data||data.ok===false)throw new Error(data?.error||"Live media server request failed.");return data;
 }
 function waitIce(pc){if(pc.iceGatheringState==="complete")return Promise.resolve();return new Promise(resolve=>{const t=setTimeout(resolve,10000);pc.addEventListener("icegatheringstatechange",()=>{if(pc.iceGatheringState==="complete"){clearTimeout(t);resolve();}},{once:true});});}
 async function startCamera(){
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error("Camera and microphone access requires HTTPS and a supported browser. Open JOINT over https:// and try again.");
   const healthy=localStream?.getTracks?.()||[];
   if(healthy.some(t=>t.kind==="video"&&t.readyState==="live")&&healthy.some(t=>t.kind==="audio"&&t.readyState==="live"))return localStream;
   if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}
   try{localStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"user"},width:{ideal:1280},height:{ideal:720}},audio:{echoCancellation:true,noiseSuppression:true}});}
   catch(e){const name=e?.name||"";if(name==="NotAllowedError"||name==="PermissionDeniedError")throw new Error("Camera or microphone permission was denied. Allow both permissions in your browser/site settings, then tap Go Live again.");if(name==="NotFoundError"||name==="DevicesNotFoundError")throw new Error("This device could not find a camera or microphone.");if(name==="NotReadableError"||name==="TrackStartError")throw new Error("Your camera or microphone is already being used by another app. Close it and try again.");throw new Error("Could not start camera and microphone: "+(e?.message||name||"unknown media error"));}
   const videoTrack=localStream.getVideoTracks()[0],audioTrack=localStream.getAudioTracks()[0];
   if(!videoTrack||!audioTrack||videoTrack.readyState!=="live"||audioTrack.readyState!=="live"){localStream.getTracks().forEach(t=>t.stop());localStream=null;throw new Error("Camera and microphone did not both start. Check device permissions and retry.");}
   renderTiles();const hostTile=$("videoLayout").querySelector(".tile"),preview=hostTile?.querySelector("video");if(hostTile)hostTile.classList.add("camera-active");if(preview){preview.srcObject=localStream;preview.muted=true;preview.setAttribute("muted","");preview.autoplay=true;preview.playsInline=true;preview.style.display="block";preview.style.opacity="1";try{await preview.play();}catch(e){console.warn("Local camera preview play failed",e);}}
   return localStream;
 }
 async function publishCamera(){
   await startCamera();const created=await sfuCall("create-session");
   const pc=new RTCPeerConnection({iceServers:created.iceServers?.length?created.iceServers:[{urls:"stun:stun.cloudflare.com:3478"}]});sfuPeer=pc;
   localStream.getTracks().filter(t=>t.readyState==="live").forEach(track=>pc.addTransceiver(track,{direction:"sendonly",streams:[localStream]}));
   const offer=await pc.createOffer();await pc.setLocalDescription(offer);await waitIce(pc);
   const desc=pc.localDescription;if(!desc||desc.type!=="offer"||!desc.sdp)throw new Error("Browser did not create a valid live video/audio offer.");
   const tracks=pc.getTransceivers().filter(t=>t.sender.track&&t.sender.track.readyState==="live").map(t=>({location:"local",mid:String(t.mid),trackName:t.sender.track.kind==="audio"?"microphone":"camera"}));
   if(tracks.length<2)throw new Error("Camera and microphone tracks are not ready to publish.");
   const answer=await sfuCall("publish",{session_description:{type:desc.type,sdp:desc.sdp},tracks});
   if(!answer.sessionDescription)throw new Error("Live server did not return a media answer.");await pc.setRemoteDescription(answer.sessionDescription);
   if(pc.connectionState==="failed"||pc.iceConnectionState==="failed")throw new Error("Live media connection failed. Check your network and SFU/TURN configuration.");
 }
 async function watchCamera(){
   const created=await sfuCall("create-session");const pc=new RTCPeerConnection({iceServers:created.iceServers?.length?created.iceServers:[{urls:"stun:stun.cloudflare.com:3478"}]});sfuPeer=pc;
   pc.ontrack=e=>{const hostTile=$("videoLayout").querySelector(".tile");let v=hostTile?.querySelector("video");if(!v&&hostTile){v=document.createElement("video");v.className="live-person-video";hostTile.appendChild(v);}if(hostTile)hostTile.classList.add("camera-active");if(v){v.autoplay=true;v.playsInline=true;v.srcObject=e.streams[0];v.muted=false;v.style.display="block";v.style.opacity="1";v.play().catch(()=>{});}};
   const sub=await sfuCall("subscribe",{publisher_user_id:state.host?.id});if(!sub.sessionDescription)throw new Error("Host is not publishing yet. Try joining again shortly.");
   await pc.setRemoteDescription(sub.sessionDescription);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await waitIce(pc);
   await sfuCall("renegotiate",{session_description:{type:"answer",sdp:pc.localDescription.sdp}});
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
   state.activeLiveId=result.id;state.joined=false;sfuRole="host";state.title=result.title||title;state.description=result.description||description;state.host=result.host||state.host;state.guests=[];state.chat=[];state.joined=false;state.startedAt=Date.now();saveLiveRecovery();
   button.textContent="Publishing camera and microphone…";status.textContent="Publishing your live camera and microphone…";
   status.textContent="Requesting camera/microphone and connecting to live media server…";
   await publishCamera();closeCreateForm();openStage();saveLiveRecovery();toast("You are live — camera and microphone are broadcasting.");
  }catch(e){console.error("Create public live failed:",e);if(sfuPeer){try{sfuPeer.close();}catch(_){}sfuPeer=null;}if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}if(state.activeLiveId&&currentUser){try{await db.from("joint_live_sessions").update({status:"ended",ended_at:new Date().toISOString()}).eq("id",state.activeLiveId).eq("host_user_id",currentUser.id);}catch(_){}}state.activeLiveId=null;status.textContent=e?.message||"Unable to start live stream. Check camera, microphone, permissions and live media server settings.";toast(status.textContent);}
  finally{button.disabled=false;button.textContent="Go Live";}
 }

 async function restoreHostLive(){
  let saved=null;try{saved=JSON.parse(localStorage.getItem(LIVE_RECOVERY_KEY)||"null");}catch(_){}
  if(!saved?.id)return false;
  try{await initAuth();
   // Verify that the stored session still exists and is live, but never end it on a reload failure.
   let row=null;try{const q=await db.from("joint_live_sessions").select("id,title,description,host_user_id,status,started_at").eq("id",saved.id).maybeSingle();if(!q.error)row=q.data;}catch(_){}
   if(row&&(row.status!=="live"||row.host_user_id!==currentUser.id)){clearLiveRecovery();return false;}
   state.activeLiveId=saved.id;state.title=row?.title||saved.title||"Live stream";state.description=row?.description||saved.description||"";state.host=saved.host||state.host;state.guests=[];state.chat=[];state.joined=false;state.startedAt=saved.startedAt||Date.now();
   toast("Restoring your live stream and reconnecting camera/microphone…");await publishCamera();openStage();saveLiveRecovery();toast("Your live stream has been restored with camera and microphone.");return true;
  }catch(e){console.error("Live restore failed; session is left active for retry:",e);if(sfuPeer){try{sfuPeer.close();}catch(_){}sfuPeer=null;}if(localStream){localStream.getTracks().forEach(t=>{try{t.stop();}catch(_){}});localStream=null;}toast("Your live session is still saved, but camera/media reconnect failed. Allow camera and microphone, then refresh to retry.");return false;}
 }
 async function joinLive(id){
  try{
   let result;
   if(window.LiveBackend&&typeof window.LiveBackend.joinLive==="function")result=await window.LiveBackend.joinLive(id);
   else{const {data,error}=await db.from("joint_live_sessions").select("*").eq("id",id).eq("status","live").single();if(error)throw error;result=data;}
   if(!result||result.success===false)throw new Error("Unable to join this stream.");
   state.activeLiveId=result.id||id;state.joined=true;sfuRole="viewer";state.host=result.host||{id:result.host_user_id,name:result.host_name||"Host",handle:result.host_handle||"",avatar:result.host_avatar_url||"👤"};state.guests=result.guests||[];state.title=result.title||"";state.chat=result.chat||[];openStage();await watchCamera();
  }catch(e){toast(e?.message||"Unable to join this stream.");}
 }
 $("createLive").onclick=openCreateForm;
 $("createLiveForm").addEventListener("submit",createLive);
 $("cancelCreateLive").onclick=closeCreateForm;
 $("createLiveModal").addEventListener("click",e=>{if(e.target===$("createLiveModal"))closeCreateForm();});
 $("joinRandom").onclick=()=>{const first=$("liveGrid").querySelector("[data-live]");if(first)joinLive(first.dataset.live);else toast("No active public streams to join.");};
 $("refreshLives").onclick=loadLives;
 $("followBtn").onclick=async()=>{if(!window.LiveBackend?.followHost){toast("Follow integration will be connected next.");return;}try{await window.LiveBackend.followHost(state.host);state.followed=!state.followed;$("followBtn").textContent=state.followed?"✓ Following":"＋ Follow";}catch{toast("Unable to follow host.");}};
 $("addGems").onclick=()=>toast("Diamond wallet integration will be connected next.");
 $("likeBtn").onclick=async()=>{if(!window.LiveBackend?.toggleLike){toast("Like integration will be connected next.");return;}try{const result=await window.LiveBackend.toggleLike(state.activeLiveId);if(result&&typeof result.count==="number")$("likeCount").textContent=fmt(result.count);}catch{toast("Unable to send like.");}};
 $("shareBtn").onclick=()=>{if(navigator.share)navigator.share({title:state.title,url:location.href}).catch(()=>{});else toast("Share this live: "+location.href);};
 async function sendMessage(){const input=$("messageInput"),text=input.value.trim();if(!text)return;input.value="";if(!window.LiveBackend?.sendChat){toast("Live chat integration will be connected next.");return;}try{const item=await window.LiveBackend.sendChat(state.activeLiveId,text);if(item){state.chat.push(item);renderChat();}}catch{toast("Unable to send message.");}}
 $("messageInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();sendMessage();}});
 $("sendMessageBtn").onclick=sendMessage;
 $("sparkBtn").onclick=()=>toast("Stream effects will be connected next.");$("giftBtn").onclick=()=>toast("Live gifts will be connected next.");
 async function leaveLiveNow(){ $("leavePopover").classList.add("hidden"); try{if(window.LiveBackend?.leaveLive)await window.LiveBackend.leaveLive(state.activeLiveId);else if(db&&state.activeLiveId&&state.host?.id===currentUser?.id)await db.from("joint_live_sessions").update({status:"ended",ended_at:new Date().toISOString()}).eq("id",state.activeLiveId).eq("host_user_id",currentUser.id);}catch(e){console.warn("Could not end/leave live:",e);}state.isLive=false;clearLiveRecovery();if(sfuPeer){sfuPeer.close();sfuPeer=null;}if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null;}$("stage").classList.add("hidden");$("lobby").classList.remove("hidden");loadLives();}
 $("inviteCoHost").onclick=async()=>{const code=state.activeLiveId?String(state.activeLiveId):"";const link=location.origin+location.pathname+"?live="+encodeURIComponent(code);try{if(navigator.share)await navigator.share({title:"Join my JOINT Live",text:"Join as co-host using this live link",url:link});else{await navigator.clipboard.writeText(link);toast("Co-host invite link copied.");}}catch(_){toast("Share the live link to invite a co-host.");}};
 $("extraBtn").onclick=e=>{e.stopPropagation();$("leavePopover").classList.toggle("hidden");};
 $("leaveLiveBtn").onclick=leaveLiveNow;
 document.addEventListener("click",e=>{if(!$("leavePopover").contains(e.target)&&e.target!==$("extraBtn"))$("leavePopover").classList.add("hidden");});
 $("modalCancel").onclick=()=>$("modal").classList.add("hidden");
 setInterval(()=>{if(state.isLive){state.seconds=Math.floor((Date.now()-state.startAt)/1000);const h=String(Math.floor(state.seconds/3600)).padStart(2,"0"),m=String(Math.floor(state.seconds%3600/60)).padStart(2,"0"),s=String(state.seconds%60).padStart(2,"0");$("timer").textContent=`${h}:${m}:${s}`;}},1000);
 (async()=>{try{db=await window.jointSupabaseConnection;}catch(e){console.warn("Supabase not ready",e);}const restored=await restoreHostLive();if(!restored)loadLives();})();
})();