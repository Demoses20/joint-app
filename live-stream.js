/* JOINT Live: public stream creation and stage navigation.
   Creates a persisted public stream through the authenticated JOINT Supabase client.
   Live video transport/co-host realtime will be integrated in subsequent steps. */
(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 const state={isLive:false,joined:false,host:null,guests:[],title:"",description:"",viewers:0,diamonds:0,likes:0,startAt:0,seconds:0,followed:false,activeTab:"chat",chat:[],activeLiveId:null};
 let db=null,currentUser=null,hostProfile={};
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
  return `<div class="tile"><div class="person">${avatarMarkup}</div><span class="role">${role}</span><span class="name">🎙 ${esc(person.name||"JOINT member")}</span>${index>0?`<button class="more" data-remove="${index}" aria-label="Guest options">•••</button>`:""}</div>`;
 }
 function renderTiles(){
  const people=[state.host,...state.guests].filter(Boolean).slice(0,4),layout=$("videoLayout");
  layout.className="video-layout "+(["one","two","three","four"][Math.max(0,people.length-1)]);
  layout.innerHTML=people.map(tile).join("");
  layout.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{const i=Number(b.dataset.remove);if(i>0){state.guests.splice(i-1,1);renderTiles();}}));
  $("streamTitle").textContent=state.title;$("streamHost").textContent=(state.host?.handle||"")+" · Host";const av=$("hostAvatar"),avatar=String(state.host?.avatar||"👤");if(/^https?:\/\//i.test(avatar)){av.innerHTML=`<img src="${esc(avatar)}" alt="Host avatar">`;av.style.padding="0";av.style.overflow="hidden";}else{av.textContent=avatar;av.style.padding="";av.style.overflow="";}
 }
 function renderChat(){ $("chatArea").innerHTML=state.chat.slice(-6).map(m=>`<div class="chat-line"><span class="avatar">${esc(m.avatar||"👤")}</span><span class="message"><b>${esc(m.user||"")}</b><br>${esc(m.text||"")}</span></div>`).join("");}
 function openStage(){ $("lobby").classList.add("hidden");$("stage").classList.remove("hidden");state.isLive=true;state.startAt=Date.now();renderTiles();renderChat(); }
 function openCreateForm(){ $("createLiveModal").classList.remove("hidden");$("createLiveStatus").textContent="";$("newLiveTitle").focus(); }
 function closeCreateForm(){ $("createLiveModal").classList.add("hidden"); }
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
   state.activeLiveId=result.id;state.title=result.title||title;state.description=result.description||description;state.host=result.host||state.host;state.guests=[];state.chat=[];state.joined=false;
   closeCreateForm();openStage();
  }catch(e){console.error("Create public live failed:",e);status.textContent=e?.message||"Unable to create live stream. Check your connection and live-stream table permissions.";toast(status.textContent);}
  finally{button.disabled=false;button.textContent="Go Live";}
 }
 async function joinLive(id){
  try{
   let result;
   if(window.LiveBackend&&typeof window.LiveBackend.joinLive==="function")result=await window.LiveBackend.joinLive(id);
   else{const {data,error}=await db.from("joint_live_sessions").select("*").eq("id",id).eq("status","live").single();if(error)throw error;result=data;}
   if(!result||result.success===false)throw new Error("Unable to join this stream.");
   state.activeLiveId=result.id||id;state.joined=true;state.host=result.host||{id:result.host_user_id,name:result.host_name||"Host",handle:result.host_handle||"",avatar:result.host_avatar_url||"👤"};state.guests=result.guests||[];state.title=result.title||"";state.chat=result.chat||[];openStage();
  }catch(e){toast(e?.message||"Unable to join this stream.");}
 }
 $("createLive").onclick=openCreateForm;
 $("createLiveForm").addEventListener("submit",createLive);
 $("cancelCreateLive").onclick=closeCreateForm;
 $("createLiveModal").addEventListener("click",e=>{if(e.target===$("createLiveModal"))closeCreateForm();});
 $("joinRandom").onclick=()=>{const first=$("liveGrid").querySelector("[data-live]");if(first)joinLive(first.dataset.live);else toast("No active public streams to join.");};
 $("refreshLives").onclick=loadLives;
 $("closeStage").onclick=async()=>{try{if(window.LiveBackend?.leaveLive)await window.LiveBackend.leaveLive(state.activeLiveId);else if(db&&state.activeLiveId&&state.host?.id===currentUser?.id)await db.from("joint_live_sessions").update({status:"ended",ended_at:new Date().toISOString()}).eq("id",state.activeLiveId).eq("host_user_id",currentUser.id);}catch(e){console.warn("Could not end/leave live:",e);}state.isLive=false;$("stage").classList.add("hidden");$("lobby").classList.remove("hidden");loadLives();};
 $("followBtn").onclick=async()=>{if(!window.LiveBackend?.followHost){toast("Follow integration will be connected next.");return;}try{await window.LiveBackend.followHost(state.host);state.followed=!state.followed;$("followBtn").textContent=state.followed?"✓ Following":"＋ Follow";}catch{toast("Unable to follow host.");}};
 $("addGems").onclick=()=>toast("Diamond wallet integration will be connected next.");
 $("likeBtn").onclick=async()=>{if(!window.LiveBackend?.toggleLike){toast("Like integration will be connected next.");return;}try{const result=await window.LiveBackend.toggleLike(state.activeLiveId);if(result&&typeof result.count==="number")$("likeCount").textContent=fmt(result.count);}catch{toast("Unable to send like.");}};
 $("shareBtn").onclick=()=>{if(navigator.share)navigator.share({title:state.title,url:location.href}).catch(()=>{});else toast("Share this live: "+location.href);};
 $("messageInput").addEventListener("keydown",async e=>{if(e.key==="Enter"&&e.target.value.trim()){const text=e.target.value.trim();e.target.value="";if(!window.LiveBackend?.sendChat){toast("Live chat integration will be connected next.");return;}try{const item=await window.LiveBackend.sendChat(state.activeLiveId,text);if(item){state.chat.push(item);renderChat();}}catch{toast("Unable to send message.");}}});
 $("inviteBtn").onclick=()=>toast("Co-host invitations will be connected next.");
 $("goalsBtn").onclick=()=>toast("Live goals will be connected next.");$("eventsBtn").onclick=()=>toast("Live events will be connected next.");$("moreBtn").onclick=()=>toast("Stream controls will be connected next.");
 $("sparkBtn").onclick=()=>toast("Stream effects will be connected next.");$("roseBtn").onclick=()=>toast("Live gifts will be connected next.");$("giftBtn").onclick=()=>toast("Live gifts will be connected next.");$("diamondBtn").onclick=()=>toast("Diamond wallet integration will be connected next.");$("extraBtn").onclick=()=>toast("Stream controls will be connected next.");
 $("modalCancel").onclick=()=>$("modal").classList.add("hidden");
 $("streamTabs").querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{state.activeTab=b.dataset.tab;$("streamTabs").querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));});
 setInterval(()=>{if(state.isLive){state.seconds=Math.floor((Date.now()-state.startAt)/1000);const h=String(Math.floor(state.seconds/3600)).padStart(2,"0"),m=String(Math.floor(state.seconds%3600/60)).padStart(2,"0"),s=String(state.seconds%60).padStart(2,"0");$("timer").textContent=`${h}:${m}:${s}`;}},1000);
 (async()=>{try{db=await window.jointSupabaseConnection;}catch(e){console.warn("Supabase not ready",e);}loadLives();})();
})();