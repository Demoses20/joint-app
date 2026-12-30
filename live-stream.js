/* Joint Live UI / backend integration layer
   The screen is a front-end prototype. Replace LiveBackend methods with your API,
   WebRTC/LiveKit/Agora/RTMP signaling, Supabase queries, and realtime events.
*/
(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 const state={isLive:false,joined:false,host:null,guests:[],title:"",viewers:0,diamonds:0,likes:0,startAt:0,seconds:0,followed:false,activeTab:"chat",chat:[],activeLiveId:null};
 const liveBackend=window.LiveBackend||window.JointLiveBackend;
 // This page requires the app's real live backend. No demo data or mock success responses.
 if(!liveBackend){
   console.warn("Joint Live backend is not connected yet.");
 }
 const LiveBackend=liveBackend;

 function fmt(n){return n.toLocaleString("en-US");}
 function renderLives(items=[]){
  $("liveGrid").innerHTML=items.length?items.map(l=>`<article class="live-card" data-live="${esc(l.id)}"><div class="thumb">${l.thumbnail_url?`<img src="${esc(l.thumbnail_url)}" alt="">`:""}<span class="live-badge">● LIVE</span><span class="viewers">♟ ${esc(l.viewers??"")}</span></div><div class="card-info"><strong>${esc(l.title||"Live stream")}</strong><p>${esc(l.description||"")}</p><div class="host-row">${esc(l.host_name||"Host")} · ${Number(l.co_host_count||0)+1} on screen</div></div></article>`).join(""):`<div class="empty">No public live streams are currently available.</div>`;
  $("liveGrid").querySelectorAll("[data-live]").forEach(el=>el.addEventListener("click",()=>joinLive(el.dataset.live)));
 }
 function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
 async function loadLives(){if(!LiveBackend||typeof LiveBackend.listActiveLives!=="function"){renderLives([]);return;}try{renderLives(await LiveBackend.listActiveLives());}catch(e){renderLives([]);toast("Unable to load live streams.");}}
 function tile(person,index,total){
  const role=index===0?"👑 Host":"🎙 Co-Host";
  return `<div class="tile"><div class="person">${esc(person.avatar||"👩🏽")}</div><span class="role">${role}</span><span class="name">🎙 ${esc(person.name)} 💎</span><button class="more" data-remove="${index}" aria-label="Guest options">•••</button></div>`;
 }
 function renderTiles(){
  const people=[state.host,...state.guests].filter(Boolean).slice(0,4),layout=$("videoLayout");
  layout.className="video-layout "+(["one","two","three","four"][people.length-1]);
  layout.innerHTML=people.map((p,i)=>tile(p,i,people.length)).join("");
  layout.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{const i=Number(b.dataset.remove);if(i>0){state.guests.splice(i-1,1);renderTiles();toast("Co-host removed.");}}));
  $("streamTitle").textContent=state.title;$("streamHost").textContent=state.host?.handle||"";$("hostAvatar").textContent=state.host?.avatar||"";
 }
 function renderChat(){
  $("chatArea").innerHTML=state.chat.slice(-6).map(m=>`<div class="chat-line ${m.gift?"gift-line":""}"><span class="avatar">${esc(m.avatar||"👤")}</span><span class="message"><b>${esc(m.user)}</b> ${m.diamonds?`<span style="color:#d7a5ff">💎 ${m.diamonds}</span>`:""}<br>${esc(m.gift||m.text||"")}</span></div>`).join("");
 }
 function openStage(){ $("lobby").classList.add("hidden");$("stage").classList.remove("hidden");state.isLive=true;state.startAt=Date.now();renderTiles();renderChat();}
 async function createLive(){
  if(!LiveBackend||typeof LiveBackend.createPublicLive!=="function"){toast("Live backend is not connected.");return;}
  const title=prompt("Name your public live stream","");
  if(title===null||!title.trim())return;
  try{
   const result=await LiveBackend.createPublicLive({title:title.trim(),visibility:"public"});
   if(!result||!result.id){toast("The backend did not return a live stream ID.");return;}
   state.activeLiveId=result.id;state.title=title.trim();state.host=result.host||null;state.guests=[];state.chat=[];
   openStage();
  }catch(e){toast("Unable to create a public live stream.");}
 }
 async function joinLive(id){
  if(!LiveBackend||typeof LiveBackend.joinLive!=="function"){toast("Live backend is not connected.");return;}
  try{
   const result=await LiveBackend.joinLive(id);
   if(!result||result.success===false){toast("Unable to join this stream.");return;}
   state.activeLiveId=result.id||id;state.joined=true;state.host=result.host||null;state.guests=result.guests||[];state.title=result.title||"";state.chat=result.chat||[];
   openStage();
  }catch(e){toast("Unable to join this stream.");}
 }
 function toast(msg){const t=$("toast");t.textContent=msg;t.classList.remove("hidden");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.add("hidden"),2200);}
 function showModal(title,html,confirm){
  $("modalTitle").textContent=title;$("modalContent").innerHTML=html;$("modal").classList.remove("hidden");
  $("modalConfirm").onclick=async()=>{const result=await confirm();$("modal").classList.add("hidden");if(result!==false)toast("Updated live stream.");};
 }
 $("createLive").onclick=createLive;$("joinRandom").onclick=()=>{const first=$("liveGrid").querySelector("[data-live]");if(first)joinLive(first.dataset.live);else toast("No active public streams to join.");};$("refreshLives").onclick=loadLives;
 $("closeStage").onclick=async()=>{try{await LiveBackend.leaveLive(state.activeLiveId);}catch{}state.isLive=false;$("stage").classList.add("hidden");$("lobby").classList.remove("hidden");loadLives();};
 $("followBtn").onclick=async()=>{if(!LiveBackend||typeof LiveBackend.followHost!=="function"){toast("Live backend is not connected.");return;}try{await LiveBackend.followHost(state.host);state.followed=!state.followed;$("followBtn").textContent=state.followed?"✓ Following":"＋ Follow";}catch{toast("Unable to follow host.");}};
 $("addGems").onclick=()=>toast("Connect your wallet / diamond purchase flow here.");
 $("likeBtn").onclick=async()=>{if(!LiveBackend||typeof LiveBackend.toggleLike!=="function"){toast("Live backend is not connected.");return;}try{const result=await LiveBackend.toggleLike(state.activeLiveId);if(result&&typeof result.count==="number"){$("likeCount").textContent=fmt(result.count);}}catch{toast("Unable to send like.");}};
 $("shareBtn").onclick=()=>{if(navigator.share)navigator.share({title:state.title,url:location.href}).catch(()=>{});else toast("Copy and share your live link: "+location.href);};
 $("messageInput").addEventListener("keydown",async e=>{if(e.key==="Enter"&&e.target.value.trim()){const text=e.target.value.trim();e.target.value="";if(!LiveBackend||typeof LiveBackend.sendChat!=="function"){toast("Live backend is not connected.");return;}try{const item=await LiveBackend.sendChat(state.activeLiveId,text);if(item){state.chat.push(item);renderChat();}}catch{toast("Unable to send message.");}}});
 async function gift(g){if(!LiveBackend||typeof LiveBackend.sendGift!=="function"){toast("Live backend is not connected.");return;}try{await LiveBackend.sendGift(state.activeLiveId,g);}catch{toast("Unable to send gift.");}}
 $("roseBtn").onclick=()=>gift("Rose 🌹");$("giftBtn").onclick=()=>gift("Gift 🎁");$("diamondBtn").onclick=()=>gift("Diamond 💎");$("sparkBtn").onclick=()=>toast("Effects panel — connect your stream effects.");$("extraBtn").onclick=()=>showModal("More live options",'<p style="color:#d5c2e4">Stream controls</p><button class="pill" id="muteToggle">🎙 Toggle microphone</button><button class="pill" id="cameraToggle" style="margin-left:6px">📷 Toggle camera</button>',()=>true);
 $("inviteBtn").onclick=()=>showModal("Invite a co-host",'<label>Co-host username or user ID</label><input id="guestName" placeholder="@creatorname"><label>Choose layout</label><p style="color:#c9b4d8;font-size:12px">The layout automatically changes to 2, 3, or 4 tiles as guests join.</p>',async()=>{const name=$("guestName").value.trim();if(!name)return false;if(state.guests.length>=3){toast("Maximum 3 co-hosts in this layout.");return false;}if(!LiveBackend||typeof LiveBackend.inviteCoHost!=="function"){toast("Live backend is not connected.");return false;}try{const guest=await LiveBackend.inviteCoHost(state.activeLiveId,name);if(!guest||guest.success===false)return false;state.guests.push(guest.coHost||guest.user||guest);renderTiles();return true;}catch{toast("Unable to invite co-host.");return false;}});
 $("goalsBtn").onclick=()=>showModal("Live goal",'<label>Goal title</label><input id="goalName" placeholder="Reach 100 roses"><label>Target</label><input id="goalTarget" type="number" placeholder="100">',async()=>{try{await LiveBackend.updateStreamMeta({goal:$("goalName").value,target:$("goalTarget").value});}catch{}return true;});
 $("eventsBtn").onclick=()=>toast("Live events panel — connect scheduled events.");$("moreBtn").onclick=()=>toast("More stream tools are ready to connect.");
 $("modalCancel").onclick=()=>$("modal").classList.add("hidden");
 $("streamTabs").querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{state.activeTab=b.dataset.tab;$("streamTabs").querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));toast(b.textContent+" panel selected.");});
 setInterval(()=>{if(state.isLive){state.seconds=Math.floor((Date.now()-state.startAt)/1000);const h=String(Math.floor(state.seconds/3600)).padStart(2,"0"),m=String(Math.floor(state.seconds%3600/60)).padStart(2,"0"),s=String(state.seconds%60).padStart(2,"0");$("timer").textContent=`${h}:${m}:${s}`;}},1000);
 loadLives();
})();