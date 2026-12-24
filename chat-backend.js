/* JOINT_ANDROID_CHAT_VIDEO_VIEWER_V7 */
/* JOINT_ANDROID_COMPAT_PATCH_V10 */
/* JOINT private chat: text, media, voice notes, threaded replies, reactions and conversation actions. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const initials = name => String(name || 'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase() || 'J';
  const when = value => { const d=new Date(value); return Number.isNaN(d.getTime())?'':d.toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}); };
  if(!document.getElementById('joint-reaction-clean-style')){const st=document.createElement('style');st.id='joint-reaction-clean-style';st.textContent='.jconv-reaction-count,.jconv-reaction-count.mine,.room-reaction-count,.room-reaction-count.is-mine{border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;border-radius:0!important;padding:2px 3px!important;color:inherit!important}.jconv-reaction-count{font-size:16px!important}.jconv-reaction-plus{border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;border-radius:0!important}';document.head.appendChild(st)}
  const reactions=[['👍','Up like'],['👎','Down like'],['❤️','Love'],['🗳️','Vote'],['😡','Angry'],['😊','Happy'],['😂','Laugh'],['😢','Cry'],['😭','Cry'],['🤔','Thinking'],['🫂','Care']];
  let client,user,profiles=[],chatCacheKey='',chatNearbyIds=new Set(),chatLocation={country:'',state_region:''},activeChatPresenceChannel=null,activeChatUserIds=new Set(),activeConversationId=null,otherUserId=null,pollTimer=null,realtimeMessageChannel=null,loadingMessages=false,refreshMessagesAfterLoad=false,scrollMessagesToBottom=false,latestMessageId=null,optimisticMediaPreviewUrls=new Map(),recorder=null,voiceChunks=[],replyVoiceTarget=null,replyRecorder=null,replyChunks=[],lastRenderedSignature='',olderMessages=[],hasOlderMessages=false,loadingOlderMessages=false,activeReplyToId=null,signedMediaUrlCache=new Map(),voicePreviewBlob=null,voicePreviewUrl='',voiceRecordingStream=null;
  const withTimeout=(promise,ms=120000)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Upload timed out. Check your connection and try again.')),ms);Promise.resolve(promise).then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});});
  const say=(text,bad=false)=>{const el=$('jconv-status')||$('jchat-status');if(el){el.textContent=text||'';el.style.color=bad?'#a52834':'';}};
  window.addEventListener('pagehide',()=>{stopChatPresence();document.querySelectorAll('.jconv-audio-menu[data-portal-open="1"]').forEach(x=>x.remove());});
  async function init(){try{client=await window.jointSupabaseConnection;const {data,error}=await client.auth.getSession();if(error)throw error;user=data.session?.user;if(!user){location.replace('auth.html?next='+encodeURIComponent(location.pathname.split('/').pop()+location.search));return;}if($('jchat-members')){await initChatList();}if($('jconv-form'))await initConversation();}catch(e){console.error('JOINT chat init failed',e);say('Chat could not load. Please refresh and try again.',true);}}
  async function loadProfiles(){const {data,error}=await client.from('joint_profiles').select('id,display_name,avatar_url,account_type,country,state_region,username').neq('id',user.id).order('display_name').limit(500);if(error)throw error;profiles=data||[];return profiles;}
  function avatarMarkup(p,cls='jchat-avatar'){const verified=Number(p?.follower_count||0)>=100000;const image=p?.avatar_url?`<img class="${cls}" src="${esc(p.avatar_url)}" alt="">`:`<div class="${cls}">${esc(initials(p?.display_name))}</div>`;return verified?`<span class="jchat-avatar-wrap">${image}<span class="joint-verified-avatar-tick" title="Verified · 100k+ followers" aria-label="Verified account">✓</span></span>`:image;}
  function stopChatPresence(){if(activeChatPresenceChannel&&client){try{client.removeChannel(activeChatPresenceChannel);}catch(_){}}activeChatPresenceChannel=null;activeChatUserIds.clear();}
  function startChatPresence(){
    if(!client?.channel||!user?.id||activeChatPresenceChannel)return;
    const channel=client.channel('joint-active-chat-presence',{config:{presence:{key:user.id}}});
    activeChatPresenceChannel=channel;
    channel.on('presence',{event:'sync'},()=>{
      const state=channel.presenceState(),ids=new Set();
      Object.values(state||{}).forEach(entries=>(entries||[]).forEach(entry=>{const id=String(entry?.user_id||'');if(id&&id!==user.id)ids.add(id);}));
      activeChatUserIds=ids;renderMembers($('jchat-member-search')?.value||'');
    });
    channel.subscribe(async status=>{if(status==='SUBSCRIBED'){try{await channel.track({user_id:user.id,online_at:new Date().toISOString(),surface:'chat'});}catch(error){console.warn('JOINT chat presence tracking unavailable:',error);}}});
  }
  document.addEventListener('click',e=>{const b=e.target.closest('[data-focus-search]');if(b){const input=$(b.dataset.focusSearch);input?.focus();}});
  async function initChatList(){const memberTarget=$('jchat-members'),convoTarget=$('jchat-conversations'),search=$('jchat-member-search'),conversationSearch=$('jchat-conversation-search');chatCacheKey='joint_chat_list_cache_v2_'+user.id;let hasCache=false;try{const saved=JSON.parse(sessionStorage.getItem(chatCacheKey)||'null');if(saved&&Date.now()-saved.savedAt<86400000){profiles=Array.isArray(saved.profiles)?saved.profiles:[];chatLocation=saved.chatLocation||chatLocation;chatNearbyIds=new Set(saved.nearbyIds||[]);memberTarget.innerHTML='<p class="jchat-status">Checking who is active…</p>';convoTarget.innerHTML='<p class="jchat-status">Refreshing conversations…</p>';hasCache=!!saved.membersHtml;}}catch(cacheError){console.warn('JOINT chat list cache unavailable:',cacheError)}
try{
await loadProfiles();startChatPresence();
const [mine,fa,fb,convos]=await Promise.all([
client.from('joint_profiles').select('country,state_region').eq('id',user.id).maybeSingle(),
client.from('joint_follows').select('follower_id,followed_user_id').eq('follower_id',user.id),
client.from('joint_follows').select('follower_id,followed_user_id').eq('followed_user_id',user.id),
client.from('joint_conversations').select('user1_id,user2_id').or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`)
]);
if(mine.error)throw mine.error;if(fa.error)throw fa.error;if(fb.error)throw fb.error;if(convos.error)throw convos.error;
chatLocation=mine.data||{country:'',state_region:''};
(fa.data||[]).forEach(x=>chatNearbyIds.add(x.followed_user_id));
(fb.data||[]).forEach(x=>chatNearbyIds.add(x.follower_id));
(convos.data||[]).forEach(x=>chatNearbyIds.add(x.user1_id===user.id?x.user2_id:x.user1_id));
chatNearbyIds.delete(user.id);
renderMembers(search?.value||'');await renderConversations();persistChatList();search?.addEventListener('input',()=>renderMembers(search.value));conversationSearch?.addEventListener('input',()=>renderConversations().catch(e=>console.warn('Conversation search failed:',e)));
}catch(e){console.error(e);if(!hasCache){memberTarget.innerHTML='<p class="jchat-empty">Members could not be loaded.</p>';convoTarget.innerHTML='<p class="jchat-empty">Conversations could not be loaded.</p>';}else{say('Showing saved chats. Could not refresh right now.',true);}}}
function persistChatList(){if(!chatCacheKey)return;try{sessionStorage.setItem(chatCacheKey,JSON.stringify({savedAt:Date.now(),profiles,chatLocation,nearbyIds:[...chatNearbyIds],membersHtml:$('jchat-members')?.innerHTML||'',conversationsHtml:$('jchat-conversations')?.innerHTML||''}));}catch(e){console.warn('JOINT chat list cache save failed:',e);}}
  async function renderMembers(query){
    const q=String(query||'').trim().toLowerCase();
    const list=profiles.filter(p=>activeChatUserIds.has(p.id)&&(!q||[p.display_name,p.username].some(v=>String(v||'').toLowerCase().includes(q))));
    await Promise.all(list.map(async p=>{if(p.follower_count!==undefined)return;try{const r=await client.from('joint_follows').select('follower_id',{count:'exact',head:true}).eq('followed_user_id',p.id);if(!r.error)p.follower_count=Number(r.count||0)}catch(_){p.follower_count=0}}));
    const html=list.length?list.map(p=>`<a class="jchat-active-person" href="conversation.html?user=${encodeURIComponent(p.id)}" title="Message ${esc(p.display_name||'JOINT member')}">${avatarMarkup(p,'jchat-avatar')}<span>${esc(p.display_name||'Member')}</span><i aria-label="Active now"></i></a>`).join(''):`<p class="jchat-empty">${q?'No active members match your search.':'No members are active in chat right now.'}</p>`;
    for(const target of [$('jchat-members'),$('jconv-active-users')]){if(!target)continue;target.classList.add('jchat-active-rail');target.innerHTML=html;}
    persistChatList();
  }
  async function renderConversations(){const target=$('jchat-conversations');const conversationSearch=$('jchat-conversation-search');const query=String(conversationSearch?.value||'').trim().toLowerCase();const {data:convos,error}=await client.from('joint_conversations').select('id,user1_id,user2_id,updated_at').or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`).order('updated_at',{ascending:false}).limit(100);if(error)throw error;if(!convos?.length){target.innerHTML='<p class="jchat-empty">Your conversations will appear here when you message a member.</p>';persistChatList();return;}const ids=convos.map(c=>c.id),others=[...new Set(convos.map(c=>c.user1_id===user.id?c.user2_id:c.user1_id))];const [pr,mr,sr,rr]=await Promise.all([client.from('joint_profiles').select('id,display_name,avatar_url,account_type,username').in('id',others),client.from('joint_messages').select('id,conversation_id,body,message_type,created_at,sender_id').in('conversation_id',ids).order('created_at',{ascending:false}).limit(1000),client.from('joint_conversation_user_state').select('conversation_id,is_hidden,is_unread,last_read_at').eq('user_id',user.id).in('conversation_id',ids),client.from('joint_message_reads').select('conversation_id,last_read_at').eq('user_id',user.id).in('conversation_id',ids)]);if(pr.error)throw pr.error;if(mr.error)throw mr.error;const pmap=new Map((pr.data||[]).map(p=>[p.id,p]));await Promise.all(others.map(async id=>{try{const q=await client.from('joint_follows').select('follower_id',{count:'exact',head:true}).eq('followed_user_id',id);if(!q.error&&pmap.has(id))pmap.get(id).follower_count=Number(q.count||0)}catch(_){}}));const states=new Map((sr.data||[]).map(s=>[s.conversation_id,s])),reads=new Map((rr.data||[]).map(r=>[r.conversation_id,r.last_read_at]));const last=new Map();for(const m of mr.data||[])if(!last.has(m.conversation_id))last.set(m.conversation_id,m);const visible=convos.filter(c=>!states.get(c.id)?.is_hidden).filter(c=>{if(!query)return true;const oid=c.user1_id===user.id?c.user2_id:c.user1_id,p=pmap.get(oid)||{};const m=last.get(c.id);return [p.display_name,p.username,m?.body,m?.message_type].some(v=>String(v||'').toLowerCase().includes(query));}).sort((a,b)=>new Date(last.get(b.id)?.created_at||b.updated_at)-new Date(last.get(a.id)?.created_at||a.updated_at));if(!visible.length){target.innerHTML='<p class="jchat-empty">No visible conversations. Start a new conversation above.</p>';persistChatList();return;}target.innerHTML=visible.map(c=>{const oid=c.user1_id===user.id?c.user2_id:c.user1_id,p=pmap.get(oid)||{id:oid,display_name:'JOINT member'},m=last.get(c.id),preview=m?((m.sender_id===user.id?'You: ':'')+(String(m.body||'').startsWith('JOINT_CHAT_STICKER::')?'Sticker':(m.message_type&&m.message_type!=='text'?'📎 '+m.message_type:(m.body||'')))):'Start your conversation',state=states.get(c.id),unread=state?.is_unread||((mr.data||[]).filter(x=>x.conversation_id===c.id&&x.sender_id!==user.id&&new Date(x.created_at)>new Date(reads.get(c.id)||0)).length>0);const unreadCount=(mr.data||[]).filter(x=>x.conversation_id===c.id&&x.sender_id!==user.id&&new Date(x.created_at)>new Date(reads.get(c.id)||0)).length;return `<div class="jchat-person" data-conversation-card="${esc(c.id)}" data-chat-open="conversation.html?id=${encodeURIComponent(c.id)}"><div class="jchat-profile-link" role="presentation">${avatarMarkup(p)}<div class="jchat-person-main"><h3>${esc(p.display_name)} ${unread?`<span class="jchat-unread">${Math.max(1,unreadCount)}</span>`:''}</h3><p class="jchat-message-preview" title="${esc(preview)}" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;overflow-wrap:anywhere;word-break:break-word;">${esc(preview)}</p></div></div><div class="jchat-longpress-menu" data-long-menu="${esc(c.id)}" hidden><button type="button" data-chat-action="unread" data-id="${esc(c.id)}">Mark as unread</button><button type="button" data-chat-action="read" data-id="${esc(c.id)}">Mark as read</button><button type="button" data-chat-action="delete" data-id="${esc(c.id)}">Delete</button></div></div>`;}).join('');target.querySelectorAll('.jchat-person').forEach(card=>{let timer=null;const menu=card.querySelector('[data-long-menu]');const openMenu=()=>{target.querySelectorAll('[data-long-menu]').forEach(m=>m.hidden=true);if(menu)menu.hidden=false;};card.addEventListener('contextmenu',e=>{e.preventDefault();openMenu();});card.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;timer=setTimeout(openMenu,550);});['pointerup','pointercancel','pointerleave'].forEach(ev=>card.addEventListener(ev,()=>clearTimeout(timer)));card.addEventListener('click',e=>{if(e.target.closest('[data-chat-action]'))return;if(menu&&!menu.hidden){e.preventDefault();menu.hidden=true;return;}location.href=card.dataset.chatOpen;});});target.querySelectorAll('[data-chat-action]').forEach(b=>b.onclick=e=>{e.stopPropagation();const menu=b.closest('[data-long-menu]');if(menu)menu.hidden=true;chatAction(b.dataset.id,b.dataset.chatAction);});persistChatList();}
  function targetCardForConversation(id){return $('jchat-conversations')?.querySelector('[data-conversation-card="'+CSS.escape(String(id))+'"]')||null;}
  async function chatAction(id,action){
    try{
      if(action==='delete'){
        await removePrivateConversationForMe(id,{confirm:true,redirect:false});
        return;
      }
      if(action==='unread'){
        const r=await client.from('joint_conversation_user_state').upsert(
          {conversation_id:id,user_id:user.id,is_hidden:false,is_unread:true,updated_at:new Date().toISOString()},
          {onConflict:'conversation_id,user_id'}
        );
        if(r.error)throw r.error;
      }else{
        const now=new Date().toISOString();
        const r=await client.from('joint_conversation_user_state').upsert(
          {conversation_id:id,user_id:user.id,is_hidden:false,is_unread:false,last_read_at:now,updated_at:now},
          {onConflict:'conversation_id,user_id'}
        );
        if(r.error)throw r.error;
        const read=await client.from('joint_message_reads').upsert(
          {conversation_id:id,user_id:user.id,last_read_at:now},
          {onConflict:'conversation_id,user_id'}
        );
        if(read.error)throw read.error;
      }
      await renderConversations();
      if(window.jointRefreshMessageBadge)window.jointRefreshMessageBadge();
    }catch(e){
      console.error('JOINT private conversation action failed:',e);
      window.jointAlert?.('Could not update this chat: '+(e.message||e));
    }
  }
  async function getProfile(id){const {data,error}=await client.from('joint_profiles').select('id,display_name,avatar_url,account_type').eq('id',id).maybeSingle();if(error)throw error;return data;}
  async function getOrCreateConversation(otherId){if(!otherId||otherId===user.id)throw new Error('Choose another JOINT member to message.');const [a,b]=[user.id,otherId].sort();let r=await client.from('joint_conversations').select('id,user1_id,user2_id').eq('user1_id',a).eq('user2_id',b).maybeSingle();if(r.error)throw r.error;if(r.data)return r.data;r=await client.from('joint_conversations').insert({user1_id:a,user2_id:b}).select('id,user1_id,user2_id').single();if(r.error){const again=await client.from('joint_conversations').select('id,user1_id,user2_id').eq('user1_id',a).eq('user2_id',b).maybeSingle();if(again.data)return again.data;throw r.error;}return r.data;}
  function conversationSnapshotKey(){return 'joint_conversation_snapshot_v2_'+user.id+'_'+activeConversationId;}
  function restoreConversationSnapshot(){try{const saved=JSON.parse(sessionStorage.getItem(conversationSnapshotKey())||'null'),target=$('jconv-messages');if(saved&&Date.now()-saved.savedAt<86400000&&target&&saved.html){target.innerHTML=saved.html;target.scrollTop=Number(saved.scrollTop)||0;}}catch(e){console.warn('JOINT conversation snapshot unavailable:',e);}}
  function saveConversationSnapshot(){try{const target=$('jconv-messages');if(target&&activeConversationId){const clone=target.cloneNode(true),cards=[...clone.querySelectorAll('[data-message-id]')];while(cards.length>100)cards.shift().remove();sessionStorage.setItem(conversationSnapshotKey(),JSON.stringify({savedAt:Date.now(),html:clone.innerHTML,scrollTop:target.scrollTop}));}}catch(e){console.warn('JOINT conversation snapshot could not be saved:',e);}}
  async function initConversation(){const params=new URLSearchParams(location.search),targetId=params.get('user'),conversationId=params.get('id');try{let c;if(targetId){otherUserId=targetId;const p=await getProfile(targetId);if(!p)throw new Error('This member profile could not be found.');setConversationHeader(p);c=await getOrCreateConversation(targetId);activeConversationId=c.id;history.replaceState(null,'','conversation.html?id='+encodeURIComponent(c.id));}else if(conversationId){const r=await client.from('joint_conversations').select('id,user1_id,user2_id').eq('id',conversationId).maybeSingle();if(r.error)throw r.error;c=r.data;if(!c||(c.user1_id!==user.id&&c.user2_id!==user.id))throw new Error('This conversation is not available to your account.');activeConversationId=c.id;otherUserId=c.user1_id===user.id?c.user2_id:c.user1_id;const visibility=await client.from('joint_conversation_user_state').select('is_hidden').eq('conversation_id',c.id).eq('user_id',user.id).maybeSingle();if(visibility.error)throw visibility.error;if(visibility.data?.is_hidden){try{sessionStorage.removeItem('joint_conversation_snapshot_v2_'+user.id+'_'+c.id);}catch(_){}location.replace('chat.html');return;}const p=await getProfile(otherUserId);if(!p)throw new Error('This member profile could not be found.');setConversationHeader(p);}else{location.replace('chat.html');return;}olderMessages=[];hasOlderMessages=false;signedMediaUrlCache.clear();lastRenderedSignature='';try{await loadProfiles();startChatPresence();}catch(presenceError){console.warn('JOINT active members could not be initialized in this conversation:',presenceError);}restoreConversationSnapshot();await client.from('joint_conversation_user_state').upsert({conversation_id:activeConversationId,user_id:user.id,is_hidden:false,is_unread:false,updated_at:new Date().toISOString()},{onConflict:'conversation_id,user_id'});await markConversationRead();bindConversationActions();await loadMessages();subscribeToConversationMessages();pollTimer=setInterval(()=>{if(!document.hidden)pollLatestConversationMessage();},900);const refreshVisibleChat=()=>{if(!document.hidden&&activeConversationId)loadMessages(true);};document.addEventListener('visibilitychange',refreshVisibleChat);window.addEventListener('focus',refreshVisibleChat);window.addEventListener('online',()=>{signedMediaUrlCache.clear();androidMediaUrlCache.clear();lastRenderedSignature='';refreshVisibleChat();});window.addEventListener('pagehide',()=>{saveConversationSnapshot();clearInterval(pollTimer);document.removeEventListener('visibilitychange',refreshVisibleChat);window.removeEventListener('focus',refreshVisibleChat);window.removeEventListener('online',refreshVisibleChat);if(realtimeMessageChannel){try{client.removeChannel(realtimeMessageChannel);}catch(_){}realtimeMessageChannel=null;}if(recorder&&recorder.state!=='inactive')recorder.stop();if(replyRecorder&&replyRecorder.state!=='inactive')replyRecorder.stop();},{once:true});}catch(e){console.error(e);say(e.message||'This conversation could not be opened.',true);if($('jconv-send'))$('jconv-send').disabled=true;}}
  function setConversationHeader(p){$('jconv-title').textContent=p.display_name||'JOINT member';$('jconv-name').textContent=p.display_name||'JOINT member';$('jconv-subtitle').textContent='JOINT member';const old=$('jconv-avatar');if(p.avatar_url){const img=document.createElement('img');img.src=p.avatar_url;img.alt='Open '+(p.display_name||'member')+' profile';img.className='jconv-avatar';img.id='jconv-avatar';old.replaceWith(img);}else old.textContent=initials(p.display_name);const avatar=$('jconv-avatar');if(avatar){let link=avatar.closest('a.jconv-profile-avatar-link');if(!link){link=document.createElement('a');link.className='jconv-profile-avatar-link';avatar.parentNode.replaceChild(link,avatar);link.appendChild(avatar);}link.href='member-profile.html?id='+encodeURIComponent(otherUserId||p.id||'');link.title='View member profile';link.setAttribute('aria-label','Open '+(p.display_name||'member')+' profile');}}
  function bindConversationActions(){$('jconv-messages')?.addEventListener('contextmenu',e=>{if(e.target.closest('.jconv-bubble'))e.preventDefault();});$('jconv-form').addEventListener('submit',sendText);$('jconv-reply-cancel')?.addEventListener('click',clearActiveReplyTarget);$('jconv-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('jconv-form').requestSubmit();}});$('jconv-file')?.addEventListener('change',e=>{const f=e.target.files?.[0];if(f)uploadMedia(f);e.target.value='';});$('jconv-record-voice')?.addEventListener('click',()=>startVoice());$('jconv-send-voice')?.addEventListener('click',sendRecordedVoice);$('jconv-cancel-voice')?.addEventListener('click',cancelRecordedVoice);$('jconv-sticker-open')?.addEventListener('click',openChatStickers);$('jconv-tools-toggle')?.addEventListener('click',()=>{const pop=$('jconv-tools-pop');if(pop)pop.hidden=!pop.hidden;});document.querySelectorAll('[data-tool-choice]').forEach(b=>b.addEventListener('click',()=>{const pop=$('jconv-tools-pop');if(pop)pop.hidden=true;if(b.dataset.toolChoice==='file')$('jconv-file')?.click();if(b.dataset.toolChoice==='sticker')openChatStickers();if(b.dataset.toolChoice==='voice')startVoice();}));$('jconv-sticker-close')?.addEventListener('click',()=>{$('jconv-sticker-panel').hidden=true;});
    const optionsButton=$('jconv-options-toggle'),optionsMenu=$('jconv-options-menu');
    optionsButton?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(optionsMenu)optionsMenu.hidden=!optionsMenu.hidden;});
    document.addEventListener('click',event=>{if(optionsMenu&&!event.target.closest('.jconv-native-menu'))optionsMenu.hidden=true;});
    $('jconv-delete-conversation')?.addEventListener('click',async()=>{
      const button=$('jconv-delete-conversation');
      if(!activeConversationId||!user?.id||button?.disabled)return;
      if(button)button.disabled=true;
      try{
        const removed=await removePrivateConversationForMe(activeConversationId,{confirm:true,redirect:true});
        if(!removed&&button)button.disabled=false;
      }catch(error){
        console.error('JOINT private conversation removal failed:',error);
        say('Could not remove this conversation: '+String(error?.message||error),true);
        if(button)button.disabled=false;
      }
    });
  }
  async function pollLatestConversationMessage(){
    if(!activeConversationId||!client||document.hidden)return;
    try{
      const result=await client.from('joint_messages').select('id,sender_id,created_at')
        .eq('conversation_id',activeConversationId).order('created_at',{ascending:false}).limit(1).maybeSingle();
      if(result.error)throw result.error;
      const latest=result.data;
      if(!latest?.id)return;
      const id=String(latest.id);
      if(!latestMessageId){latestMessageId=id;return;}
      if(id!==latestMessageId){
        latestMessageId=id;
        if(String(latest.sender_id)!==String(user?.id))scrollMessagesToBottom=true;
        loadMessages(true).catch(error=>console.warn('JOINT latest-message polling refresh failed:',error));
      }
    }catch(error){console.warn('JOINT latest-message polling check failed:',error);}
  }
  function subscribeToConversationMessages(){
    if(!client||!activeConversationId||!client.channel)return;
    if(realtimeMessageChannel){try{client.removeChannel(realtimeMessageChannel);}catch(_){}}
    realtimeMessageChannel=client.channel('joint-private-chat-'+activeConversationId+'-'+user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'joint_messages',filter:'conversation_id=eq.'+activeConversationId},payload=>{
        // Refresh for BOTH incoming and outgoing inserts. The sender's optimistic
        // bubble is reconciled with the database row; the receiver gets it live.
        if(payload?.new?.conversation_id!==activeConversationId)return;
        if(payload?.new?.sender_id!==user.id)scrollMessagesToBottom=true;
        loadMessages(true).then(()=>{if(payload?.new?.sender_id!==user.id)markConversationRead();}).catch(err=>console.warn('Realtime chat refresh failed',err));
      })
      .on('postgres_changes',{event:'*',schema:'public',table:'joint_message_reactions',filter:'conversation_id=eq.'+activeConversationId},()=>loadMessages(true))
      .subscribe(status=>{if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')console.warn('JOINT private chat Realtime unavailable; polling remains active.');});
  }
  async function markConversationRead(){if(!activeConversationId||!user)return;const now=new Date().toISOString();const r=await client.from('joint_message_reads').upsert({conversation_id:activeConversationId,user_id:user.id,last_read_at:now},{onConflict:'conversation_id,user_id'});if(r.error)console.warn(r.error);const state=await client.from('joint_conversation_user_state').upsert({conversation_id:activeConversationId,user_id:user.id,is_hidden:false,is_unread:false,last_read_at:now,updated_at:now},{onConflict:'conversation_id,user_id'});if(state.error)console.warn(state.error);}
  const androidMediaUrlCache=new Map();
  function parseJointStorageUrl(value){
    try{
      const url=new URL(String(value||''),location.href);
      const match=url.pathname.match(/\/storage\/v1\/object\/(public|sign|authenticated)\/([^/]+)\/(.+)$/i);
      if(!match)return null;
      let objectPath=match[3].replace(/^\/+/, '');
      try{objectPath=decodeURIComponent(objectPath);}catch(_){}
      return {mode:match[1].toLowerCase(),bucket:decodeURIComponent(match[2]),path:objectPath};
    }catch(_){return null;}
  }
  async function signedStorageUrl(bucketName,path,cachePrefix){
    if(!bucketName||!path)return '';
    const key=cachePrefix+':'+bucketName+':'+path;
    const cached=androidMediaUrlCache.get(key);
    if(cached&&cached.expires>Date.now())return cached.url;
    const result=await client.storage.from(bucketName).createSignedUrl(path,3600);
    if(result.error)throw result.error;
    const signed=result.data?.signedUrl||'';
    if(signed)androidMediaUrlCache.set(key,{url:signed,expires:Date.now()+50*60*1000});
    return signed;
  }
  async function mediaUrl(m){
    const existing=String(m.media_url||'').trim();
    const path=String(m.media_path||'').trim();
    const optimisticPreview=path?optimisticMediaPreviewUrls.get(path):'';
    if(optimisticPreview){
      try{const signed=await signedStorageUrl('joint-chat-media',path,'joint-chat-media-url');if(signed)return signed;}
      catch(error){console.warn('JOINT voice-note preview is being used while its signed URL is unavailable:',error);}
      return optimisticPreview;
    }
    if(existing&&/^(data:|blob:)/i.test(existing))return existing;
    const parsed=existing?parseJointStorageUrl(existing):null;
    if(parsed){
      if(parsed.bucket==='joint-chat-media'){
        const batch=signedMediaUrlCache.get('joint-chat-media:'+parsed.path);
        if(batch&&batch.expires>Date.now())return batch.url;
      }
      try{return await signedStorageUrl(parsed.bucket,parsed.path,'joint-chat-media-url')||existing;}
      catch(error){console.warn('JOINT Android chat media URL refresh failed:',error);return parsed.mode==='public'?existing:'';}
    }
    if(existing&&/^https?:\/\//i.test(existing))return existing;
    if(!path)return existing;
    const batch=signedMediaUrlCache.get('joint-chat-media:'+path);
    if(batch&&batch.expires>Date.now())return batch.url;
    const pathParsed=parseJointStorageUrl(path);
    if(pathParsed){
      try{return await signedStorageUrl(pathParsed.bucket,pathParsed.path,'joint-chat-media-url')||path;}
      catch(error){console.warn('JOINT Android chat media URL refresh failed:',error);return pathParsed.mode==='public'?path:'';}
    }
    try{return await signedStorageUrl('joint-chat-media',path,'joint-chat-media-url')||existing;}
    catch(error){console.warn('JOINT Android chat media URL resolution failed:',error);return existing;}
  }
  async function privateChatThumbnailUrl(message){
    const marker='JOINT_CHAT_THUMBNAIL::';
    const line=String(message?.body||'').split(/\r?\n/).find(value=>value.trim().startsWith(marker));
    const path=line?line.trim().slice(marker.length).trim():'';
    if(!path)return '';
    if(/^(https?:|data:|blob:)/i.test(path))return path;
    const cacheKey='joint-chat-thumbnail:'+path;
    const cached=androidMediaUrlCache.get(cacheKey);
    if(cached&&cached.expires>Date.now())return cached.url;
    try{
      const result=await client.storage.from('joint-chat-media').createSignedUrl(path,3600);
      if(result.error)throw result.error;
      const signed=result.data?.signedUrl||'';
      if(signed)androidMediaUrlCache.set(cacheKey,{url:signed,expires:Date.now()+50*60*1000});
      return signed;
    }catch(error){
      console.warn('JOINT private-chat thumbnail unavailable; original video remains available.',error);
      return '';
    }
  }
  function androidConversationConfirm(message){
    if(typeof window.jointConfirm==='function')return window.jointConfirm(message);
    return Promise.resolve(window.confirm(String(message||'Continue?')));
  }
  async function removePrivateConversationForMe(conversationId,options={}){
    const id=String(conversationId||'').trim();
    if(!id||!user?.id)throw new Error('The conversation or signed-in account is unavailable.');
    if(options.confirm!==false){
      const ask=typeof window.jointConfirm==='function'?window.jointConfirm:window.confirm;
      if(!(await ask('Remove this conversation from your chat list? Messages will remain available to the other member.')))return false;
    }
    const result=await client.from('joint_conversation_user_state').upsert(
      {conversation_id:id,user_id:user.id,is_hidden:true,is_unread:false,updated_at:new Date().toISOString()},
      {onConflict:'conversation_id,user_id'}
    );
    if(result.error)throw result.error;
    try{
      targetCardForConversation(id)?.remove();
      sessionStorage.removeItem(chatCacheKey);
      sessionStorage.removeItem('joint_conversation_snapshot_v2_'+user.id+'_'+id);
    }catch(cacheError){console.warn('JOINT deleted-chat cache cleanup skipped:',cacheError);}
    const list=$('jchat-conversations');
    if(list&&!list.querySelector('[data-conversation-card]'))list.innerHTML='<p class="jchat-empty">No visible conversations. Start a new conversation above.</p>';
    if(list)persistChatList();
    if(window.jointRefreshMessageBadge)window.jointRefreshMessageBadge();
    if(options.redirect!==false)location.replace('chat.html');
    return true;
  }
  async function loadOlderMessages(){
    const target=$('jconv-messages');if(loadingOlderMessages||!hasOlderMessages||!target)return;
    const oldest=[...olderMessages,...(window.jointLatestChatRows||[])].filter(Boolean).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at))[0];
    if(!oldest)return;
    loadingOlderMessages=true;const priorHeight=target.scrollHeight,priorTop=target.scrollTop;
    try{
      const r=await client.from('joint_messages').select('*').eq('conversation_id',activeConversationId).lt('created_at',oldest.created_at).order('created_at',{ascending:false}).limit(100);
      if(r.error)throw r.error;const page=(r.data||[]).reverse();if(!page.length){hasOlderMessages=false;return;}
      olderMessages=[...page,...olderMessages];hasOlderMessages=page.length===100;lastRenderedSignature='';await loadMessages(true);
      requestAnimationFrame(()=>{target.scrollTop=target.scrollHeight-priorHeight+priorTop;});
    }catch(e){console.warn('Could not load older private-chat messages',e);say('Older messages could not be loaded. Please try again.',true);}
    finally{loadingOlderMessages=false;}
  }
  function bindAndroidPrivateMediaFallbacks(root){
    if(!root)return;
    root.querySelectorAll('[data-joint-media-fallback="1"]').forEach(media=>{
      if(media.dataset.jointFallbackBound==='1')return;
      media.dataset.jointFallbackBound='1';
      const showRetry=()=>{
        if(!media.isConnected||media.dataset.jointRetryShown==='1')return;
        media.dataset.jointRetryShown='1';
        const fallback=document.createElement('div');fallback.className='jconv-media-load-failed';fallback.setAttribute('role','status');
        const label=document.createElement('span');label.textContent=media.tagName==='VIDEO'?'Video could not be loaded.':'Media could not be loaded.';
        const retry=document.createElement('button');retry.type='button';retry.className='jconv-media-retry';retry.textContent='Retry';retry.addEventListener('click',()=>retryPrivateChatMedia());
        fallback.append(label,retry);media.replaceWith(fallback);
      };
      media.addEventListener('error',showRetry,{once:true});
      if(media.tagName==='VIDEO'||media.tagName==='AUDIO')media.addEventListener('stalled',showRetry,{once:true});
    });
  }
  async function retryPrivateChatMedia(){
    if(!navigator.onLine){say('You are offline. JOINT will retry when your connection returns.',true);return;}
    signedMediaUrlCache.clear();androidMediaUrlCache.clear();lastRenderedSignature='';
    say('Retrying chat media…');await loadMessages(true);
  }
  async function androidStickerMediaUrl(sticker){
    const raw=String(sticker?.media_url||'').trim();
    if(/^(data:|blob:)/i.test(raw))return raw;
    const parsed=raw?parseJointStorageUrl(raw):null;
    const bucketName=String(sticker?.media_bucket||parsed?.bucket||'joint-saved-stickers');
    const path=String(sticker?.media_path||parsed?.path||raw).replace(/^\/+/, '');
    if(!path)return '';
    try{
      if(parsed||sticker?.media_is_private===true){
        return await signedStorageUrl(bucketName,path,'joint-sticker-media')||raw;
      }
      if(/^https?:\/\//i.test(raw))return raw;
      const publicUrl=client.storage.from(bucketName).getPublicUrl(path).data?.publicUrl||'';
      if(publicUrl)return publicUrl;
      return await signedStorageUrl(bucketName,path,'joint-sticker-media');
    }catch(error){
      console.warn('JOINT Android sticker media URL could not be resolved:',error);
      if(parsed?.mode==='public')return raw;
      return '';
    }
  }
  async function androidStickerPosterUrl(sticker){
    const path=String(sticker?.thumbnail_path||'').trim();
    if(!path)return '';
    if(/^https?:\/\//i.test(path)||/^(data:|blob:)/i.test(path))return path;
    const bucketName=String(sticker?.thumbnail_bucket||'joint-chat-media');
    try{return await signedStorageUrl(bucketName,path,'joint-sticker-thumbnail');}
    catch(error){console.warn('JOINT Android sticker thumbnail could not be resolved.',error);return '';}
  }
  async function renderMessagesInChunks(items,renderer,chunkSize=6){
    const rendered=[];
    for(let index=0;index<items.length;index+=chunkSize){
      const chunk=items.slice(index,index+chunkSize);
      rendered.push(...await Promise.all(chunk.map(renderer)));
      // Yield to the browser between batches so Android can process taps,
      // navigation, media events and text input during long conversations.
      if(index+chunkSize<items.length)await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
    }
    return rendered.join('');
  }
  async function fetchJointRowsByIds(table,columns,idColumn,ids,filters=[]){
    const values=[...new Set((ids||[]).filter(value=>value!==null&&value!==undefined).map(String))];
    const rows=[];
    for(let offset=0;offset<values.length;offset+=60){
      let query=client.from(table).select(columns);
      for(const [field,value] of filters)query=query.eq(field,value);
      const result=await query.in(idColumn,values.slice(offset,offset+60));
      if(result.error)throw result.error;
      rows.push(...(result.data||[]));
    }
    return rows;
  }
async function loadMessages(force=false){if(!activeConversationId)return;if(loadingMessages){if(force)refreshMessagesAfterLoad=true;return;}loadingMessages=true;try{const r=await client.from('joint_messages').select('*').eq('conversation_id',activeConversationId).order('created_at',{ascending:false}).limit(100);if(r.error)throw r.error;const latestRows=(r.data||[]).reverse();window.jointLatestChatRows=latestRows;if(latestRows.length)latestMessageId=String(latestRows[latestRows.length-1].id);hasOlderMessages=latestRows.length===100;const allRows=[...olderMessages,...latestRows].filter((m,i,a)=>a.findIndex(x=>String(x.id)===String(m.id))===i).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)),ids=allRows.map(m=>m.id);let deletedForMe=new Set();if(ids.length){const dr=await client.from('joint_message_user_deletions').select('message_id').eq('user_id',user.id).in('message_id',ids);if(dr.error)throw dr.error;deletedForMe=new Set((dr.data||[]).map(x=>String(x.message_id)));}const rows=allRows.filter(m=>!deletedForMe.has(String(m.id))&&!deletedForMe.has(String(m.reply_to_message_id||'')));const visibleIds=rows.map(m=>m.id);
      const missingPaths=[...new Set(rows.map(m=>m.media_path).filter(path=>path&&!signedMediaUrlCache.has('joint-chat-media:'+path)))];
      if(missingPaths.length){try{const signed=await client.storage.from('joint-chat-media').createSignedUrls(missingPaths,3600);if(!signed.error)for(const item of (signed.data||[]))if(item.path&&item.signedUrl)signedMediaUrlCache.set('joint-chat-media:'+item.path,{url:item.signedUrl,expires:Date.now()+50*60*1000});}catch(e){console.warn('Batch media URL preparation failed; individual fallback will be used.',e);}}
      let reactionsData=[];if(visibleIds.length){let rr={data:[],error:null};try{rr.data=await fetchJointRowsByIds('joint_message_reactions','message_id,user_id,reaction','message_id',visibleIds);}catch(reactionError){rr.error=reactionError;console.warn('JOINT message reactions could not be loaded:',reactionError);};if(!rr.error)reactionsData=rr.data||[];}let readReceiptAt=null;if(otherUserId){const readResult=await client.from('joint_message_reads').select('last_read_at').eq('conversation_id',activeConversationId).eq('user_id',otherUserId).maybeSingle();if(!readResult.error)readReceiptAt=readResult.data?.last_read_at||null;}const target=$('jconv-messages'),near=target.scrollHeight-target.scrollTop-target.clientHeight<100,oldCount=target.querySelectorAll('[data-message-id]').length;const signature=JSON.stringify({rows:rows.map(m=>[m.id,m.body,m.message_type,m.media_path,m.media_url,m.reply_to_message_id,m.created_at,m.updated_at]),reactions:reactionsData.map(x=>[x.message_id,x.user_id,x.reaction]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||String(a[1]).localeCompare(String(b[1]))||String(a[2]).localeCompare(String(b[2]))),readReceiptAt,deletedForMe:[...deletedForMe].sort()});if(!force&&signature===lastRenderedSignature&&target.querySelector('[data-message-id]')){say('');await markConversationRead();if(window.jointRefreshMessageBadge)window.jointRefreshMessageBadge();return;}const replyDrafts=new Map([...target.querySelectorAll('[data-reply-box]')].filter(box=>!box.hidden).map(box=>[box.dataset.replyBox,box.querySelector('textarea')?.value||'']));const roots=rows,replyById=new Map(rows.map(m=>[String(m.id),m]));const reactionMarkup=m=>{const list=reactionsData.filter(x=>String(x.message_id)===String(m.id));const counts=reactions.map(([emoji,label])=>{const matches=list.filter(x=>x.reaction===emoji);return matches.length?`<button type="button" class="jconv-reaction-count ${matches.some(x=>x.user_id===user.id)?'mine':''}" data-react="${esc(m.id)}" data-emoji="${emoji}" title="${label}">${emoji} ${matches.length}</button>`:''}).join('');return counts?`<div class="jconv-reactions">${counts}</div>`:'';};
      const renderOne=async(m,reply=false)=>{const url=await mediaUrl(m);const mediaHint=String(m.media_path||m.media_url||'').split('?')[0].toLowerCase();const mediaKind=m.message_type==='audio'?'audio':m.message_type==='video'||/\.(mp4|mov|m4v|ogv)(?:$)/i.test(mediaHint)?'video':m.message_type==='image'||/\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)(?:$)/i.test(mediaHint)?'image':m.message_type;const posterUrl=mediaKind==='video'?await privateChatThumbnailUrl(m):'';let content='';if(mediaKind==='image')content=url?`<img class="jconv-media-image jconv-media-expandable" data-chat-media-open="1" data-chat-media-kind="image" src="${esc(url)}" alt="Image attachment" loading="lazy" role="button" tabindex="0" aria-label="Open image larger" data-joint-media-fallback="1">`:'<p>Image unavailable.</p>';else if(mediaKind==='video')content=url?`<div class="jconv-video-wrap"><video class="jconv-media-video joint-video-preview" data-src="${esc(url)}" playsinline crossorigin="anonymous" preload="none" data-joint-media-fallback="1" ${posterUrl?`poster="${esc(posterUrl)}"`:""}></video><button type="button" class="jconv-video-expand" data-chat-media-kind="video" data-chat-media-src="${esc(url)}" aria-label="Open video larger">⛶</button></div>`:'<p>Video unavailable. Check Storage permissions.</p>';else if(m.message_type==='audio')content=url?`<div class="jconv-audio-wrap"><button type="button" class="jconv-audio-play" data-audio-play="${esc(m.id)}" aria-label="Play voice note">▶</button><input class="jconv-audio-progress" type="range" min="0" max="100" value="0" step="0.1" data-audio-progress="${esc(m.id)}" aria-label="Voice note progress"><span class="jconv-audio-clock" data-audio-clock="${esc(m.id)}">0:00</span><audio class="jconv-media-audio" data-src="${esc(url)}" preload="none" data-joint-media-fallback="1"></audio><div class="jconv-audio-menu-wrap"><button type="button" class="jconv-audio-menu-button" data-audio-menu-toggle="${esc(m.id)}" aria-label="Voice note options">⋮</button><div class="jconv-audio-menu" data-audio-menu="${esc(m.id)}" hidden><button type="button" data-audio-download="${esc(m.id)}">Download voice note</button><label>Playback speed</label><div class="jconv-speed-options"><button type="button" data-audio-speed="1" data-audio-id="${esc(m.id)}">1×</button><button type="button" data-audio-speed="1.25" data-audio-id="${esc(m.id)}">1.25×</button><button type="button" data-audio-speed="1.5" data-audio-id="${esc(m.id)}">1.5×</button><button type="button" data-audio-speed="2" data-audio-id="${esc(m.id)}">2×</button></div><label>Start playback position</label><input class="jconv-audio-seek" type="range" min="0" max="100" value="0" step="0.1" data-audio-seek="${esc(m.id)}"><small data-audio-time="${esc(m.id)}">0:00</small></div></div></div>`:'<p>Voice note unavailable. Check Storage permissions.</p>';else if(String(m.body||'').startsWith('JOINT_CHAT_STICKER::')){try{const sticker=JSON.parse(String(m.body).slice('JOINT_CHAT_STICKER::'.length));const stickerUrl=await androidStickerMediaUrl(sticker),stickerPoster=await androidStickerPosterUrl(sticker);const isVideo=String(sticker.media_type||'').startsWith('video/')||/\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(stickerUrl);content=stickerUrl?(isVideo?`<video class="jconv-sticker-message jconv-media-expandable" data-joint-media-fallback="1" data-joint-sticker-animation="1" data-src="${esc(stickerUrl)}" data-chat-media-open="1" data-chat-media-kind="video" ${stickerPoster?`poster="${esc(stickerPoster)}"`:''} muted loop playsinline webkit-playsinline preload="none" role="button" tabindex="0" aria-label="Open animated sticker larger"></video>`:`<img class="jconv-sticker-message jconv-media-expandable" data-joint-media-fallback="1" data-chat-media-open="1" data-chat-media-kind="image" src="${esc(stickerUrl)}" alt="Sticker" loading="lazy" decoding="async" role="button" tabindex="0" aria-label="Open sticker larger">`):'<p>Sticker unavailable. Its saved media URL could not be resolved.</p>';}catch(error){console.warn('JOINT Android saved sticker could not be rendered.',error);content='<p>Sticker unavailable.</p>';}}else content=`<p class="jconv-body">${esc(m.body||'')}</p>`;const replyParent=m.reply_to_message_id?replyById.get(String(m.reply_to_message_id)):null;const quoted=replyParent?`<div class="jconv-reply-quote"><strong>Replying to</strong><span>${esc(String(replyParent.body|| (replyParent.message_type==='audio'?'Voice note':replyParent.message_type==='video'?'Video':replyParent.message_type==='image'?'Image':'Message')).slice(0,140))}</span></div>`:'';return `<article class="jconv-bubble ${m.sender_id===user.id?'mine':'theirs'} ${reply?'jconv-reply':''}" data-message-id="${esc(m.id)}">${quoted}${content}<div class="jconv-message-footer"><small class="jconv-meta">${esc(when(m.created_at))}</small>${m.sender_id===user.id?`<small class="jconv-receipt ${readReceiptAt&&new Date(readReceiptAt)>=new Date(m.created_at)?'is-read':''}" title="${readReceiptAt&&new Date(readReceiptAt)>=new Date(m.created_at)?'Read':'Sent'}">${readReceiptAt&&new Date(readReceiptAt)>=new Date(m.created_at)?'✓✓':'✓'}</small>`:''}</div>${reactionMarkup(m)}<div class="jconv-message-actions"><button type="button" data-reply="${esc(m.id)}">Reply</button></div>${''}</article>`;};
      const html=await renderMessagesInChunks(roots,m=>renderOne(m),6);document.querySelectorAll('.jconv-audio-menu[data-portal-open="1"]').forEach(menu=>{menu.hidden=true;menu.removeAttribute('data-portal-open');const owner=menu.dataset.audioMenu,wrap=target.querySelector(`[data-audio-menu-toggle="${CSS.escape(owner)}"]`)?.parentElement;if(wrap)wrap.appendChild(menu);});const playingMedia=new Map();
      target.querySelectorAll('audio,video').forEach(media=>{
        if(media.paused||media.ended)return;
        const bubble=media.closest('[data-message-id]');
        if(bubble)playingMedia.set(String(bubble.dataset.messageId),media);
      });
      target.innerHTML=(hasOlderMessages?'<button type="button" class="jconv-load-older" data-load-older>Load older messages</button>':'')+(html||'<p class="jconv-status">No messages yet. Say hello to start the conversation.</p>');
      playingMedia.forEach((media,id)=>{
        const bubble=target.querySelector('[data-message-id="'+CSS.escape(id)+'"]');
        const replacement=bubble?.querySelector('audio,video');
        if(replacement)replacement.replaceWith(media);
      });
      bindAndroidPrivateMediaFallbacks(target);lastRenderedSignature=signature;
      const olderButton=target.querySelector('[data-load-older]');if(olderButton)olderButton.onclick=loadOlderMessages;for(const [id,draft] of replyDrafts){const box=target.querySelector(`[data-reply-box="${CSS.escape(id)}"]`);if(box){box.hidden=false;const area=box.querySelector('textarea');if(area)area.value=draft;}}if(scrollMessagesToBottom||(near&&rows.length>oldCount))target.scrollTop=target.scrollHeight;scrollMessagesToBottom=false;saveConversationSnapshot();say('');bindRenderedMessages(target,reactionsData);bindAudioMenus(target);bindLazyChatMedia(target);await markConversationRead();if(window.jointRefreshMessageBadge)window.jointRefreshMessageBadge();}catch(e){console.error(e);say('Messages could not be refreshed: '+String(e?.message||e)+' (check private-chat tables and permissions).',true);}finally{loadingMessages=false;if(refreshMessagesAfterLoad){refreshMessagesAfterLoad=false;queueMicrotask(()=>loadMessages(true));}}}
  function ensurePrivateChatMediaViewer(){
    let overlay=document.getElementById('jconv-media-viewer');
    if(overlay)return overlay;
    overlay=document.createElement('div');overlay.id='jconv-media-viewer';overlay.className='jconv-media-viewer';overlay.hidden=true;
    overlay.innerHTML='<button type="button" class="jconv-media-viewer-close" aria-label="Close media viewer">×</button><div class="jconv-media-viewer-stage"></div>';
    document.body.appendChild(overlay);
    const close=()=>{const stage=overlay.querySelector('.jconv-media-viewer-stage');stage.querySelectorAll('video').forEach(v=>{try{v.pause();v.removeAttribute('src');v.load();}catch(_){}});stage.replaceChildren();overlay.hidden=true;document.body.classList.remove('jconv-media-viewer-open');};
    overlay.querySelector('.jconv-media-viewer-close').addEventListener('click',close);
    overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!overlay.hidden)close();});
    overlay._closeViewer=close;return overlay;
  }
  function openPrivateChatMediaViewer(src,kind){
    if(!src)return;const overlay=ensurePrivateChatMediaViewer(),stage=overlay.querySelector('.jconv-media-viewer-stage');stage.replaceChildren();
    if(kind==='video'){const video=document.createElement('video');video.src=src;video.controls=true;video.autoplay=true;video.playsInline=true;video.preload='auto';video.className='jconv-media-viewer-video';video.addEventListener('canplay',()=>video.play().catch(()=>{}),{once:true});stage.appendChild(video);video.play().catch(()=>{});}
    else{const img=document.createElement('img');img.src=src;img.alt='Expanded chat media';img.className='jconv-media-viewer-image';stage.appendChild(img);}
    overlay.hidden=false;document.body.classList.add('jconv-media-viewer-open');
  }
  function bindPrivateChatMediaViewer(target){
    target.querySelectorAll('[data-chat-media-open]').forEach(el=>{
      const open=()=>openPrivateChatMediaViewer(el.dataset.chatMediaSrc||el.currentSrc||el.src,el.dataset.chatMediaKind||'image');
      el.addEventListener('click',e=>{if(el.tagName==='VIDEO'&&el.controls)return;e.preventDefault();open();});
      el.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&el.tagName!=='VIDEO'){e.preventDefault();open();}});
    });
    target.querySelectorAll('.jconv-video-expand').forEach(button=>button.addEventListener('click',()=>openPrivateChatMediaViewer(button.dataset.chatMediaSrc,'video')));
  }
  let messageActionMenu=null,messageHoldTimer=null,messageHoldTarget=null,messageHoldTriggered=false,messageHoldTriggeredBubble=null,messageActionBusy=false;
  const jointQuickReactions=[['❤️','Love'],['😂','Laugh'],['😭','Cry'],['👍','Like'],['😡','Angry'],['🤔','Thinking']];
  function closeMessageActionMenu(){
    if(messageHoldTimer)clearTimeout(messageHoldTimer);
    messageHoldTimer=null;messageHoldTarget=null;messageHoldTriggered=false;messageHoldTriggeredBubble=null;
    if(messageActionMenu){messageActionMenu.remove();messageActionMenu=null;}
    document.removeEventListener('pointerdown',outsideMessageActionMenu,true);
  }
  function outsideMessageActionMenu(event){if(messageActionMenu&&!messageActionMenu.contains(event.target))closeMessageActionMenu();}
  function paintPrivateReaction(messageId,emoji,mode){
    const bubble=document.querySelector('.jconv-bubble[data-message-id="'+CSS.escape(String(messageId))+'"]');
    if(!bubble)return;
    let wrap=bubble.querySelector('.jconv-reactions');
    const buttons=wrap?[...wrap.querySelectorAll('[data-react]')]:[];
    let button=buttons.find(x=>x.dataset.emoji===emoji);
    if(mode==='add'){
      if(button){const match=button.textContent.match(/(\d+)\s*$/);button.textContent=emoji+' '+(Number(match?.[1]||0)+1);}
      else{if(!wrap){wrap=document.createElement('div');wrap.className='jconv-reactions';bubble.appendChild(wrap);}button=document.createElement('button');button.type='button';button.className='jconv-reaction-count mine';button.dataset.react=String(messageId);button.dataset.emoji=emoji;button.title='Reaction';button.textContent=emoji+' 1';wrap.appendChild(button);}
    }else if(button){const match=button.textContent.match(/(\d+)\s*$/),count=Math.max(0,Number(match?.[1]||1)-1);if(count)button.textContent=emoji+' '+count;else button.remove();if(wrap&&!wrap.querySelector('[data-react]'))wrap.remove();}
  }
  async function togglePrivateMessageReaction(messageId,emoji){
    const conversationId=activeConversationId,userId=user?.id;
    if(!messageId||!conversationId||!userId)throw new Error('The selected message or signed-in account is no longer available.');
    const findMine=()=>client.from('joint_message_reactions').select('message_id,reaction')
      .eq('conversation_id',conversationId).eq('message_id',messageId).eq('user_id',userId).limit(1);
    const current=await findMine();
    if(current.error)throw current.error;
    const mine=(current.data||[])[0];
    if(mine&&mine.reaction===emoji){
      const removed=await client.from('joint_message_reactions').delete()
        .eq('conversation_id',conversationId).eq('message_id',messageId).eq('user_id',userId);
      if(removed.error)throw removed.error;
      return 'removed';
    }
    if(mine){
      // Use the same DELETE + INSERT permissions as the existing toggle path;
      // this avoids depending on a separate UPDATE RLS policy.
      const removed=await client.from('joint_message_reactions').delete()
        .eq('conversation_id',conversationId).eq('message_id',messageId).eq('user_id',userId);
      if(removed.error)throw removed.error;
    }
    const inserted=await client.from('joint_message_reactions').insert({
      conversation_id:conversationId,message_id:messageId,user_id:userId,reaction:emoji
    });
    if(inserted.error){
      // A fast double tap or another device may win the unique-key race.
      // Re-read and converge to the requested emoji rather than exposing SQL.
      const verify=await findMine();
      if(verify.error)throw verify.error;
      const raced=(verify.data||[])[0];
      if(raced){
        if(raced.reaction!==emoji){
          const removed=await client.from('joint_message_reactions').delete()
            .eq('conversation_id',conversationId).eq('message_id',messageId).eq('user_id',userId);
          if(removed.error)throw removed.error;
          const retried=await client.from('joint_message_reactions').insert({conversation_id:conversationId,message_id:messageId,user_id:userId,reaction:emoji});
          if(retried.error){const finalCheck=await findMine();if(finalCheck.error||(finalCheck.data||[]).every(row=>row.reaction!==emoji))throw retried.error;}
        }
        return 'updated';
      }
      if(inserted.error.code==='23505')throw new Error('You have already reacted to this message. Refresh the chat and try again.');
      throw inserted.error;
    }
    return 'added';
  }
  function showMessageActionMenu(message){
    closeMessageActionMenu();const menu=document.createElement('div');menu.className='jconv-hold-menu';menu.setAttribute('role','dialog');menu.setAttribute('aria-label','Message actions');
    const reactionRow=document.createElement('div');reactionRow.className='jconv-hold-reactions';
    jointQuickReactions.forEach(([emoji,label])=>{const b=document.createElement('button');b.type='button';b.className='jconv-hold-emoji';b.textContent=emoji;b.title=label;b.setAttribute('aria-label',label);b.dataset.holdReact=emoji;reactionRow.append(b);});
    const divider=document.createElement('div');divider.className='jconv-hold-divider';
    const del=document.createElement('button');del.type='button';del.className='jconv-hold-delete';del.innerHTML='<span aria-hidden="true">♲</span><strong>Delete for me</strong>';del.dataset.holdDelete='1';
    const copy=document.createElement('button');copy.type='button';copy.className='jconv-hold-copy';copy.innerHTML='<span aria-hidden="true">▢</span><strong>Copy</strong>';copy.dataset.holdCopy='1';
    menu.append(reactionRow,divider,copy,del);document.body.append(menu);messageActionMenu=menu;menu.dataset.messageId=String(message.dataset.messageId||'');
    const rect=message.getBoundingClientRect(),pad=12;menu.style.visibility='hidden';menu.style.left='12px';menu.style.top='12px';requestAnimationFrame(()=>{if(!menu.isConnected)return;const w=menu.offsetWidth,h=menu.offsetHeight;let left=Math.max(pad,Math.min(window.innerWidth-w-pad,rect.right-w));let top=rect.top-h-10;if(top<pad)top=Math.min(window.innerHeight-h-pad,rect.bottom+10);menu.style.left=Math.round(left)+'px';menu.style.top=Math.round(top)+'px';menu.style.visibility='visible';});
    menu.addEventListener('click',async event=>{
      const reaction=event.target.closest('[data-hold-react]');
      const copyButton=event.target.closest('[data-hold-copy]');
      const deleteButton=event.target.closest('[data-hold-delete]');
      const id=String(menu.dataset.messageId||'');
      if(messageActionBusy)return;
      if(reaction){
        if(messageActionBusy)return;
        messageActionBusy=true;
        const emoji=reaction.dataset.holdReact;
        reaction.disabled=true;
        try{
          await togglePrivateMessageReaction(id,emoji);
          closeMessageActionMenu();
          loadMessages(true).catch(error=>console.warn('JOINT chat refreshed after reaction, but the display refresh failed:',error));
        }catch(error){
          console.error('JOINT quick reaction failed:',error);
          closeMessageActionMenu();
          say('Reaction could not be saved: '+String(error?.message||error),true);
        }finally{messageActionBusy=false;}
        return;
      }
      if(copyButton){
        const bubble=document.querySelector('.jconv-bubble[data-message-id="'+CSS.escape(id)+'"]');
        const textNode=bubble?.querySelector('.jconv-body');
        let text=textNode?.innerText||bubble?.innerText||'';
        text=text.replace(/\n(?:\w{3} \d{1,2},.*)$/,'').trim();
        try{
          if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(text);
          else{
            const area=document.createElement('textarea');
            area.value=text;area.style.position='fixed';area.style.opacity='0';
            document.body.append(area);area.select();
            const copied=document.execCommand('copy');area.remove();
            if(!copied)throw new Error('Copy is unavailable in this browser.');
          }
          closeMessageActionMenu();
        }catch(error){say('Could not copy this message. Allow clipboard access and try again.',true);}
        return;
      }
      if(deleteButton){
        messageActionBusy=true;
        deleteButton.disabled=true;
        const conversationAtDelete=activeConversationId;
        try{
          const confirmed=await window.jointConfirm('Delete this message from your chat only? The other person will still see it.');
          if(!confirmed){deleteButton.disabled=false;return;}
          if(!id||!conversationAtDelete||!user?.id)throw new Error('The selected message is no longer available.');
          // Verify the message still belongs to the open conversation before changing visibility.
          const messageCheck=await client.from('joint_messages').select('id').eq('id',id).eq('conversation_id',conversationAtDelete).maybeSingle();
          if(messageCheck.error)throw messageCheck.error;
          if(!messageCheck.data)throw new Error('This message could not be found in the current conversation. Refresh and try again.');
          // Make the action idempotent: a repeated tap or retry must not fail on an existing row.
          const existing=await client.from('joint_message_user_deletions').select('message_id').eq('message_id',id).eq('user_id',user.id).maybeSingle();
          if(existing.error)throw existing.error;
          if(!existing.data){
            const inserted=await client.from('joint_message_user_deletions').insert({message_id:id,user_id:user.id});
            if(inserted.error){
              // A concurrent/retried request may have inserted the same visibility row.
              const verify=await client.from('joint_message_user_deletions').select('message_id').eq('message_id',id).eq('user_id',user.id).maybeSingle();
              if(verify.error||!verify.data)throw inserted.error;
            }
          }
          const bubble=document.querySelector('.jconv-bubble[data-message-id="'+CSS.escape(id)+'"]');
          if(bubble)bubble.remove();
          closeMessageActionMenu();
          lastRenderedSignature='';
          saveConversationSnapshot();
          if(activeConversationId===conversationAtDelete)await loadMessages(true);
        }catch(error){
          console.error('JOINT delete-for-me failed:',error);
          const message=String(error?.message||error);
          say(/joint_message_user_deletions|does not exist|schema cache/i.test(message)
            ?'Message delete needs the JOINT private-chat message visibility table and permissions. Please check the private-chat migration.'
            :'Could not delete this message: '+message,true);
          if(deleteButton.isConnected)deleteButton.disabled=false;
        }finally{
          messageActionBusy=false;
        }
      }
    });
    document.addEventListener('pointerdown',outsideMessageActionMenu,true);
  }
  function setActiveReplyTarget(bubble){
    const id=bubble?.dataset.messageId;if(!id)return;activeReplyToId=id;
    const preview=$('jconv-reply-preview'),label=$('jconv-reply-preview-text');
    if(preview&&label){
      const body=bubble.querySelector('.jconv-body')?.innerText||bubble.querySelector('img')?.alt||(bubble.querySelector('audio')?'Voice note':bubble.querySelector('video')?'Video':'Media message');
      label.textContent=String(body||'Message').slice(0,140);preview.hidden=false;
    }
    $('jconv-input')?.focus();
  }
  function clearActiveReplyTarget(){activeReplyToId=null;const preview=$('jconv-reply-preview');if(preview)preview.hidden=true;}
  function bindMessageLongPress(target){
    if(target.dataset.jointHoldBound==='1')return;target.dataset.jointHoldBound='1';
    let swipeStart=null;
    const resetSwipe=()=>{
      if(!swipeStart)return;
      const bubble=swipeStart.bubble;
      if(bubble?.isConnected){bubble.style.transition='transform 180ms cubic-bezier(.2,.75,.25,1)';bubble.style.transform='translateX(0)';}
      swipeStart=null;
    };
    target.addEventListener('pointerdown',event=>{
      const bubble=event.target.closest('.jconv-bubble[data-message-id]');
      if(!bubble||event.target.closest('button,a,input,textarea,video,audio,[data-chat-media-open]'))return;
      if(event.pointerType==='mouse'&&event.button!==0)return;
      swipeStart={x:event.clientX,y:event.clientY,lastX:event.clientX,pointerId:event.pointerId,bubble,moved:false};
    },{passive:true});
    target.addEventListener('pointermove',event=>{
      if(!swipeStart||event.pointerId!==swipeStart.pointerId)return;
      const dx=event.clientX-swipeStart.x,dy=event.clientY-swipeStart.y;
      if(Math.abs(dx)<7||Math.abs(dx)<Math.abs(dy)*1.15)return;
      const mine=swipeStart.bubble.classList.contains('mine');
      const allowed=mine?dx<0:dx>0;
      if(!allowed)return;
      swipeStart.moved=true;swipeStart.lastX=event.clientX;
      const distance=Math.max(-92,Math.min(92,dx*.72));
      swipeStart.bubble.style.transition='none';swipeStart.bubble.style.transform=`translateX(${distance}px)`;
      if(event.cancelable)event.preventDefault();
    },{passive:false});
    target.addEventListener('pointerup',event=>{
      if(!swipeStart||event.pointerId!==swipeStart.pointerId)return;
      const state=swipeStart,dx=event.clientX-state.x,dy=event.clientY-state.y,bubble=state.bubble;
      const mine=bubble?.classList.contains('mine');
      const correctDirection=mine?dx<=-58:dx>=58;
      const successful=state.moved&&correctDirection&&Math.abs(dy)<65&&bubble?.isConnected;
      resetSwipe();
      if(successful){if(event.cancelable)event.preventDefault();setActiveReplyTarget(bubble);}
    },{passive:false});
    ['pointercancel','pointerleave'].forEach(type=>target.addEventListener(type,resetSwipe,{passive:true}));
    const clearHold=()=>{if(messageHoldTimer)clearTimeout(messageHoldTimer);messageHoldTimer=null;messageHoldTarget=null;};
    target.addEventListener('pointerdown',event=>{
      const bubble=event.target.closest('.jconv-bubble[data-message-id]');
      if(!bubble||event.target.closest('button,a,input,textarea,video,audio,[data-chat-media-open]'))return;
      if(event.pointerType==='mouse'&&event.button!==0)return;
      clearHold();messageHoldTriggered=false;messageHoldTriggeredBubble=null;
      messageHoldTarget=bubble;
      const startX=event.clientX,startY=event.clientY;
      messageHoldTimer=setTimeout(()=>{
        if(!messageHoldTarget?.isConnected)return;
        messageHoldTriggered=true;messageHoldTriggeredBubble=messageHoldTarget;
        showMessageActionMenu(messageHoldTarget);
      },520);
      messageHoldTarget.dataset.jointHoldStartX=String(startX);
      messageHoldTarget.dataset.jointHoldStartY=String(startY);
    },{passive:true});
    target.addEventListener('pointermove',event=>{
      if(!messageHoldTimer||!messageHoldTarget)return;
      const sx=Number(messageHoldTarget.dataset.jointHoldStartX),sy=Number(messageHoldTarget.dataset.jointHoldStartY);
      if(Math.hypot(event.clientX-sx,event.clientY-sy)>12)clearHold();
    },{passive:true});
    ['pointerup','pointercancel','pointerleave'].forEach(type=>target.addEventListener(type,clearHold,{passive:true}));
    target.addEventListener('contextmenu',event=>{
      const bubble=event.target.closest('.jconv-bubble[data-message-id]');
      if(!bubble||event.target.closest('button,a,input,textarea,video,audio'))return;
      event.preventDefault();event.stopPropagation();clearHold();
      if(messageActionMenu&&messageActionMenu.dataset.messageId===String(bubble.dataset.messageId||''))return;
      messageHoldTriggered=true;messageHoldTriggeredBubble=bubble;
      showMessageActionMenu(bubble);
    });
    target.addEventListener('selectstart',event=>{if(event.target.closest('.jconv-bubble'))event.preventDefault();});
    target.addEventListener('click',event=>{
      const clickedBubble=event.target.closest('.jconv-bubble[data-message-id]');
      if(messageHoldTriggered&&clickedBubble&&clickedBubble===messageHoldTriggeredBubble){
        event.preventDefault();event.stopPropagation();
        messageHoldTriggered=false;messageHoldTriggeredBubble=null;
      }
    },{capture:true});
  }
    function bindAndroidMessageTouchFallback(target){
    if(!target||target.dataset.jointAndroidHoldTouchBound==='1')return;
    target.dataset.jointAndroidHoldTouchBound='1';
    const clear=()=>{
      if(messageHoldTimer)clearTimeout(messageHoldTimer);
      messageHoldTimer=null;messageHoldTarget=null;
    };
    target.addEventListener('touchstart',event=>{
      const bubble=event.target.closest?.('.jconv-bubble[data-message-id]');
      if(!bubble||event.target.closest('button,a,input,textarea,video,audio,[data-chat-media-open]'))return;
      // Pointer Events normally handle this; use touch only when the WebView
      // did not start a pointer hold, avoiding duplicate timers.
      if(messageHoldTimer)return;
      const touch=event.touches?.[0];if(!touch)return;
      const startX=touch.clientX,startY=touch.clientY;
      messageHoldTarget=bubble;messageHoldTriggered=false;messageHoldTriggeredBubble=null;
      bubble.dataset.jointTouchHoldX=String(startX);
      bubble.dataset.jointTouchHoldY=String(startY);
      messageHoldTimer=setTimeout(()=>{
        if(!messageHoldTarget?.isConnected)return;
        messageHoldTriggered=true;messageHoldTriggeredBubble=messageHoldTarget;
        showMessageActionMenu(messageHoldTarget);
      },520);
    },{passive:true});
    target.addEventListener('touchmove',event=>{
      if(!messageHoldTimer||!messageHoldTarget)return;
      const touch=event.touches?.[0];if(!touch)return;
      const sx=Number(messageHoldTarget.dataset.jointTouchHoldX);
      const sy=Number(messageHoldTarget.dataset.jointTouchHoldY);
      if(Math.hypot(touch.clientX-sx,touch.clientY-sy)>12)clear();
    },{passive:true});
    ['touchend','touchcancel'].forEach(type=>target.addEventListener(type,clear,{passive:true}));
  }

  function bindRenderedMessages(target,reactionsData){bindAndroidMessageTouchFallback(target);
    bindMessageLongPress(target);
    bindPrivateChatMediaViewer(target);
target.querySelectorAll('[data-reaction-open]').forEach(b=>b.onclick=()=>{const box=target.querySelector(`[data-picker="${CSS.escape(b.dataset.reactionOpen)}"]`);if(box)box.hidden=!box.hidden;});target.querySelectorAll('[data-react]').forEach(b=>b.onclick=async()=>{if(b.disabled||messageActionBusy)return;b.disabled=true;messageActionBusy=true;try{await togglePrivateMessageReaction(b.dataset.react,b.dataset.emoji);loadMessages(true).catch(e=>console.warn('JOINT reaction saved but message refresh failed:',e));}catch(e){console.error('JOINT inline reaction failed:',e);say('Reaction could not be saved: '+String(e?.message||e),true);}finally{messageActionBusy=false;b.disabled=false;}});target.querySelectorAll('[data-reply]').forEach(b=>b.onclick=()=>{const bubble=target.querySelector(`[data-message-id="${CSS.escape(b.dataset.reply)}"]`);if(bubble)setActiveReplyTarget(bubble);});target.querySelectorAll('[data-reply-cancel]').forEach(b=>b.onclick=()=>{const box=target.querySelector(`[data-reply-box="${CSS.escape(b.dataset.replyCancel)}"]`);if(box)box.hidden=true;});target.querySelectorAll('[data-reply-form]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();e.stopPropagation();const body=f.querySelector('textarea').value.trim();if(!body){say('Write a reply or attach media first.');return;}const ok=await insertMessage({body,message_type:'text',reply_to_message_id:f.dataset.replyForm});if(ok){const box=target.querySelector(`[data-reply-box="${CSS.escape(f.dataset.replyForm)}"]`);if(box)box.hidden=true;}});target.querySelectorAll('[data-reply-file]').forEach(input=>input.addEventListener('change',async e=>{const file=e.target.files?.[0];if(file)await uploadMedia(file,input.dataset.replyFile);e.target.value='';}));target.querySelectorAll('[data-reply-voice]').forEach(b=>b.onclick=()=>startVoice(b.dataset.replyVoice));target.querySelectorAll('[data-reply-voice-stop]').forEach(b=>b.onclick=()=>stopReplyVoice(b.dataset.replyVoiceStop));}
  function formatAudioTime(value){const n=Math.max(0,Math.floor(Number(value)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');}
  function bindLazyChatMedia(target){
    const attach=el=>{if(!el||el.src||!el.dataset.src)return;el.src=el.dataset.src;el.removeAttribute('data-src');if(el.tagName==='VIDEO'||el.tagName==='AUDIO')el.load();};
    const media=[...target.querySelectorAll('video[data-src],audio[data-src]')];
    if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
        const el=entry.target;
        if(entry.isIntersecting){attach(el);if(el.matches('[data-joint-sticker-animation="1"]'))el.play().catch(()=>{});}
        else if(el.matches('[data-joint-sticker-animation="1"]'))el.pause();
      }),{root:target,rootMargin:'300px 0px'});
      media.forEach(el=>observer.observe(el));
    }else media.forEach(el=>{attach(el);if(el.matches('[data-joint-sticker-animation="1"]'))el.play().catch(()=>{});});
    target.querySelectorAll('[data-audio-play]').forEach(button=>button.addEventListener('click',()=>{const audio=button.closest('.jconv-audio-wrap')?.querySelector('audio');if(audio)attach(audio);},{capture:true}));
    target.querySelectorAll('img[data-joint-media-fallback],video[data-joint-media-fallback],audio[data-joint-media-fallback]').forEach(media=>{
      if(media.dataset.jointRetryBound==='1')return;media.dataset.jointRetryBound='1';
      media.addEventListener('error',()=>{if(navigator.onLine)media.dataset.jointRetryFailed='1';},{once:true});
    });
  }
  function bindAudioMenus(target){
    target.querySelectorAll('[data-audio-play]').forEach(button=>{const audio=button.closest('.jconv-audio-wrap')?.querySelector('audio');if(!audio)return;const sync=()=>{button.textContent=audio.paused?'▶':'Ⅱ';button.setAttribute('aria-label',audio.paused?'Play voice note':'Pause voice note');const clock=button.closest('.jconv-audio-wrap')?.querySelector('[data-audio-clock]');if(clock)clock.textContent=formatAudioTime(audio.currentTime)+' / '+(Number.isFinite(audio.duration)?formatAudioTime(audio.duration):'0:00');const progress=button.closest('.jconv-audio-wrap')?.querySelector('[data-audio-progress]');if(progress&&Number.isFinite(audio.duration)&&audio.duration>0)progress.value=String(audio.currentTime/audio.duration*100);};button.onclick=()=>{if(!audio.src&&audio.dataset.src){audio.src=audio.dataset.src;audio.removeAttribute('data-src');audio.load();}if(audio.paused)audio.play().catch(()=>say('Could not play this voice note. Check your connection and try again.',true));else audio.pause();};if(audio.dataset.jointAudioBound!=='1'){audio.dataset.jointAudioBound='1';audio.addEventListener('play',sync);audio.addEventListener('pause',sync);audio.addEventListener('ended',()=>{sync();if(refreshMessagesAfterLoad)loadMessages(true);});audio.addEventListener('timeupdate',sync);audio.addEventListener('loadedmetadata',sync);}sync();});
    target.querySelectorAll('[data-audio-progress]').forEach(range=>{const audio=range.closest('.jconv-audio-wrap')?.querySelector('audio');if(!audio||range.dataset.jointProgressBound==='1')return;range.dataset.jointProgressBound='1';range.addEventListener('input',()=>{if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=audio.duration*Number(range.value)/100;});});
    target.querySelectorAll('[data-audio-menu-toggle]').forEach(button=>button.onclick=()=>{
      const id=button.dataset.audioMenuToggle,menu=target.querySelector(`[data-audio-menu="${CSS.escape(id)}"]`);
      document.querySelectorAll('.jconv-audio-menu[data-portal-open="1"]').forEach(x=>{x.hidden=true;x.removeAttribute('data-portal-open');const owner=x.dataset.audioMenu,wrap=target.querySelector(`[data-audio-menu-toggle="${CSS.escape(owner)}"]`)?.parentElement;if(wrap)wrap.appendChild(x);});
      if(!menu)return;if(!menu.hidden){menu.hidden=true;return;}
      menu.dataset.portalOpen='1';menu.hidden=false;menu.style.position='fixed';menu.style.zIndex='2147483000';menu.style.visibility='hidden';document.body.appendChild(menu);
      requestAnimationFrame(()=>{const rect=button.getBoundingClientRect(),width=menu.getBoundingClientRect().width||220,height=menu.getBoundingClientRect().height||210,gap=8,pad=12;let left=rect.right+gap;if(left+width>window.innerWidth-pad)left=rect.left-width-gap;if(left<pad)left=Math.max(pad,Math.min(rect.right-width,window.innerWidth-width-pad));let top=rect.bottom+gap;if(top+height>window.innerHeight-pad)top=Math.max(pad,rect.top-height-gap);menu.style.left=Math.round(left)+'px';menu.style.top=Math.round(top)+'px';menu.style.visibility='visible';});
    });
    target.querySelectorAll('[data-audio-speed]').forEach(button=>button.onclick=()=>{const id=button.dataset.audioId,audio=target.querySelector(`[data-message-id="${CSS.escape(id)}"] audio`);if(audio)audio.playbackRate=Number(button.dataset.audioSpeed)||1;button.closest('.jconv-audio-menu')?.querySelectorAll('[data-audio-speed]').forEach(x=>x.style.outline=x===button?'2px solid #6335c7':'none');});
    target.querySelectorAll('[data-audio-seek]').forEach(range=>{if(range.dataset.jointSeekBound==='1')return;range.dataset.jointSeekBound='1';const id=range.dataset.audioSeek,audio=target.querySelector(`[data-message-id="${CSS.escape(id)}"] audio`),time=range.closest('.jconv-audio-menu')?.querySelector('[data-audio-time]');const update=()=>{if(!audio||!Number.isFinite(audio.duration))return;range.max=String(audio.duration);range.value=String(audio.currentTime);if(time)time.textContent=formatAudioTime(audio.currentTime)+' / '+formatAudioTime(audio.duration);};audio?.addEventListener('loadedmetadata',update);audio?.addEventListener('timeupdate',update);update();range.addEventListener('input',()=>{if(audio&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,Math.max(0,Number(range.value)));update();});});
    target.querySelectorAll('[data-audio-download]').forEach(button=>button.onclick=async()=>{const id=button.closest('.jconv-audio-menu')?.dataset.audioMenu,audio=id?target.querySelector(`[data-message-id="${CSS.escape(id)}"] audio`):null;if(!audio?.src)return;try{const response=await fetch(audio.src);if(!response.ok)throw new Error('Download unavailable');const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='joint-voice-note.'+(blob.type.includes('mp4')?'m4a':'webm');document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){window.open(audio.src,'_blank','noopener');say('If download did not start, save the audio from the opened page.',true);}});

  }
  function appendOptimisticMessage(payload,messageId){
    const target=$('jconv-messages');if(!target||!messageId)return;
    if(target.querySelector('[data-message-id="'+CSS.escape(String(messageId))+'"]'))return;
    const card=document.createElement('article');card.className='jconv-bubble mine';card.dataset.messageId=String(messageId);
    const type=payload.message_type||'text',bodyText=String(payload.body||''),preview=payload.media_preview_url||'';
    const attachPreview=(element)=>{if(preview&&element.tagName!=='AUDIO'){const cleanup=()=>{try{URL.revokeObjectURL(preview);}catch(_){}};element.addEventListener('load',cleanup,{once:true});element.addEventListener(element.tagName==='IMG'?'error':'canplay',cleanup,{once:true});element.addEventListener('loadeddata',cleanup,{once:true});}};
    if(bodyText.startsWith('JOINT_CHAT_STICKER::')){
      try{const sticker=JSON.parse(bodyText.slice('JOINT_CHAT_STICKER::'.length)),src=sticker.media_url||'';if(src){if(String(sticker.media_type||'').startsWith('video/')||/\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(src)){const v=document.createElement('video');v.className='jconv-sticker-message';v.src=src;v.autoplay=true;v.muted=true;v.loop=true;v.playsInline=true;v.addEventListener('loadedmetadata',()=>v.play().catch(()=>{}),{once:true});card.append(v);}else{const img=document.createElement('img');img.className='jconv-sticker-message';img.src=src;img.alt='Sticker';attachPreview(img);card.append(img);}}else{const label=document.createElement('p');label.className='jconv-body';label.textContent='Sticker';card.append(label);}}catch(_){const label=document.createElement('p');label.className='jconv-body';label.textContent='Sticker';card.append(label);}
    }else if(type==='text'){
      const body=document.createElement('p');body.className='jconv-body';body.textContent=bodyText;card.append(body);
    }else if((type==='image'||type==='video')&&preview){
      if(type==='image'){const img=document.createElement('img');img.className='jconv-media-image jconv-media-expandable';img.src=preview;img.alt='Image attachment';img.loading='eager';img.dataset.chatMediaOpen='1';img.dataset.chatMediaKind='image';attachPreview(img);card.append(img);}
      else{const video=document.createElement('video');video.className='jconv-media-video joint-video-preview';video.src=preview;video.playsInline=true;video.controls=true;video.preload='metadata';attachPreview(video);card.append(video);}
    }else if(type==='audio'&&preview){
      const audioId=String(messageId);
      const wrap=document.createElement('div');wrap.className='jconv-audio-wrap';
      const play=document.createElement('button');play.type='button';play.className='jconv-audio-play';play.dataset.audioPlay=audioId;play.setAttribute('aria-label','Play voice note');play.textContent='▶';
      const progress=document.createElement('input');progress.type='range';progress.className='jconv-audio-progress';progress.min='0';progress.max='100';progress.value='0';progress.step='0.1';progress.dataset.audioProgress=audioId;progress.setAttribute('aria-label','Voice note progress');
      const clock=document.createElement('span');clock.className='jconv-audio-clock';clock.dataset.audioClock=audioId;clock.textContent='0:00';
      const audio=document.createElement('audio');audio.className='jconv-media-audio';audio.src=preview;audio.preload='metadata';audio.dataset.jointOptimisticPreview='1';
      const menuWrap=document.createElement('div');menuWrap.className='jconv-audio-menu-wrap';
      const menuButton=document.createElement('button');menuButton.type='button';menuButton.className='jconv-audio-menu-button';menuButton.dataset.audioMenuToggle=audioId;menuButton.setAttribute('aria-label','Voice note options');menuButton.textContent='⋮';
      const menu=document.createElement('div');menu.className='jconv-audio-menu';menu.dataset.audioMenu=audioId;menu.hidden=true;
      const download=document.createElement('button');download.type='button';download.dataset.audioDownload=audioId;download.textContent='Download voice note';
      const speedLabel=document.createElement('label');speedLabel.textContent='Playback speed';
      const speeds=document.createElement('div');speeds.className='jconv-speed-options';
      [['1','1×'],['1.25','1.25×'],['1.5','1.5×'],['2','2×']].forEach(([speed,label])=>{const b=document.createElement('button');b.type='button';b.dataset.audioSpeed=speed;b.dataset.audioId=audioId;b.textContent=label;speeds.append(b);});
      const seekLabel=document.createElement('label');seekLabel.textContent='Start playback position';
      const seek=document.createElement('input');seek.type='range';seek.className='jconv-audio-seek';seek.min='0';seek.max='100';seek.value='0';seek.step='0.1';seek.dataset.audioSeek=audioId;
      const seekTime=document.createElement('small');seekTime.dataset.audioTime=audioId;seekTime.textContent='0:00';
      menu.append(download,speedLabel,speeds,seekLabel,seek,seekTime);menuWrap.append(menuButton,menu);wrap.append(play,progress,clock,audio,menuWrap);card.append(wrap);
    }else{
      const placeholder=document.createElement('p');placeholder.className='jconv-body';placeholder.textContent=type==='image'?'Image':type==='video'?'Video':type==='audio'?'Voice note':'Attachment';card.append(placeholder);
    }
    const footer=document.createElement('div');footer.className='jconv-message-footer';const time=document.createElement('small');time.className='jconv-meta';time.textContent=when(new Date().toISOString());const receipt=document.createElement('small');receipt.className='jconv-receipt';receipt.textContent=String(messageId).startsWith('pending-')?'◌':'✓';receipt.title=String(messageId).startsWith('pending-')?'Sending':'Sent';if(String(messageId).startsWith('pending-'))card.classList.add('jconv-pending-message');footer.append(time,receipt);card.append(footer);
    target.querySelector('.jconv-status')?.remove();target.append(card);if(type==='audio')bindAudioMenus(target);target.scrollTop=target.scrollHeight;saveConversationSnapshot();
  }
  async function insertMessage(payload){try{if(!activeConversationId||!user?.id)throw new Error('Open a chat before sending.');const conversationAtSend=activeConversationId;const {data,error}=await client.from('joint_messages').insert({conversation_id:conversationAtSend,sender_id:user.id,body:payload.body||'',message_type:payload.message_type||'text',media_path:payload.media_path||null,reply_to_message_id:payload.reply_to_message_id||null}).select('id').single();if(error)throw error;if(!data?.id)throw new Error('The message was not confirmed by the server.');
      latestMessageId=String(data.id);
      if(payload.media_path&&payload.media_preview_url){
        const mediaPath=String(payload.media_path),previewUrl=String(payload.media_preview_url);
        optimisticMediaPreviewUrls.set(mediaPath,previewUrl);
        setTimeout(()=>{if(optimisticMediaPreviewUrls.get(mediaPath)===previewUrl)optimisticMediaPreviewUrls.delete(mediaPath);},55000);
      }
      if(activeConversationId===conversationAtSend){appendOptimisticMessage(payload,data.id);if(payload.pending_message_id)$('jconv-messages')?.querySelector('[data-message-id="'+CSS.escape(String(payload.pending_message_id))+'"]')?.remove();say('');loadMessages(true).catch(err=>console.warn('Sent message reconciliation failed',err));}
      // Conversation ordering is ancillary; never hold message display on this update.
      client.from('joint_conversations').update({updated_at:new Date().toISOString()}).eq('id',conversationAtSend).then(({error:updateError})=>{if(updateError)console.warn('Conversation timestamp update failed',updateError);});
      if(window.jointRefreshMessageBadge)window.jointRefreshMessageBadge();return true;
    }catch(e){console.error(e);say('Message was not sent: '+(e.message||e)+'. Check chat migration and Storage permissions.',true);return false;}}
  async function sendText(e){e.preventDefault();const input=$('jconv-input'),body=input.value.trim();if(!body)return;$('jconv-send').disabled=true;const ok=await insertMessage({body,message_type:'text',reply_to_message_id:activeReplyToId});if(ok){input.value='';clearActiveReplyTarget();}$('jconv-send').disabled=false;input.focus();}
  async function uploadVideoNotificationThumbnail(source, isRemote=false){
    let objectUrl='';
    try{
      objectUrl=isRemote?String(source||''):URL.createObjectURL(source);
      if(!objectUrl)return '';
      const blob=await new Promise(resolve=>{
        const video=document.createElement('video');
        let settled=false, timer=setTimeout(()=>finish(null),10000);
        const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);video.removeAttribute('src');video.load();resolve(value);};
        video.muted=true;video.playsInline=true;video.preload='auto';
        if(isRemote)video.crossOrigin='anonymous';
        const capture=()=>{
          try{
            if(!video.videoWidth||!video.videoHeight)return finish(null);
            const scale=Math.min(1,640/video.videoWidth,360/video.videoHeight);
            const canvas=document.createElement('canvas');
            canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
            canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
            const ctx=canvas.getContext('2d');if(!ctx)return finish(null);
            ctx.drawImage(video,0,0,canvas.width,canvas.height);
            canvas.toBlob(result=>finish(result),'image/jpeg',0.82);
          }catch(_){finish(null);}
        };
        video.addEventListener('loadeddata',()=>{
          try{
            if(Number.isFinite(video.duration)&&video.duration>0){
              const target=Math.min(0.35,Math.max(0,video.duration/10));
              if(target>0.02){video.addEventListener('seeked',capture,{once:true});video.currentTime=target;}
              else capture();
            }else capture();
          }catch(_){capture();}
        },{once:true});
        video.addEventListener('error',()=>finish(null),{once:true});
        video.src=objectUrl;video.load();
      });
      if(!blob)return '';
      const path=`private/${activeConversationId}/${user.id}/${crypto.randomUUID()}-notification-preview.jpg`;
      const uploaded=await withTimeout(client.storage.from('joint-chat-media').upload(path,blob,{contentType:'image/jpeg',upsert:false}));
      if(uploaded.error)throw uploaded.error;
      return path;
    }catch(error){console.warn('JOINT notification video thumbnail unavailable; original media will still send.',error);return '';}
    finally{if(objectUrl&&!isRemote)URL.revokeObjectURL(objectUrl);}
  }
  async function uploadMedia(file,replyToId=activeReplyToId){if(file.size>100*1024*1024){say('Files must be smaller than 100 MB. Choose a shorter/smaller video.',true);return;}const type=file.type.startsWith('image/')?'image':file.type.startsWith('video/')?'video':null;if(!type){say('Choose an image or video file.',true);return;}const status=$('jconv-status'),previewUrl=URL.createObjectURL(file),pendingId='pending-'+crypto.randomUUID(),pendingPayload={body:file.name||'Attachment',message_type:type,media_preview_url:previewUrl};appendOptimisticMessage(pendingPayload,pendingId);if(status)status.textContent=`Uploading ${type} (${(file.size/1024/1024).toFixed(1)} MB)…`;try{const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100),path=`private/${activeConversationId}/${user.id}/${crypto.randomUUID()}-${safeName}`;const up=await withTimeout(client.storage.from('joint-chat-media').upload(path,file,{contentType:file.type,upsert:false}));if(up.error)throw up.error;let thumbnailPath='';if(type==='video')thumbnailPath=await uploadVideoNotificationThumbnail(file,false);const messageBody=[file.name||'Attachment',thumbnailPath?`JOINT_CHAT_THUMBNAIL::${thumbnailPath}`:''].filter(Boolean).join('\n'),finalPreviewUrl=URL.createObjectURL(file);const ok=await insertMessage({body:messageBody,message_type:type,media_path:path,media_preview_url:finalPreviewUrl,pending_message_id:pendingId,reply_to_message_id:replyToId});if(ok){URL.revokeObjectURL(previewUrl);setTimeout(()=>URL.revokeObjectURL(finalPreviewUrl),60000);if(replyToId)clearActiveReplyTarget();say(`${type==='video'?'Video':'Image'} uploaded successfully.`);}else{URL.revokeObjectURL(previewUrl);URL.revokeObjectURL(finalPreviewUrl);$('jconv-messages')?.querySelector('[data-message-id="'+CSS.escape(pendingId)+'"]')?.remove();}}catch(e){URL.revokeObjectURL(previewUrl);$('jconv-messages')?.querySelector('[data-message-id="'+CSS.escape(pendingId)+'"]')?.remove();console.error(e);say('Upload failed: '+(e.message||e)+'. Check the joint-chat-media bucket, MIME types, file-size limit and Storage policies.',true);}}
  async function startVoice(replyToId=null){
    if(replyToId){
      if(replyRecorder&&replyRecorder.state!=='inactive'){replyRecorder.stop();return;}
      if(recorder&&recorder.state!=='inactive'){say('Finish the current voice recording first.',true);return;}
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){say('Voice recording is not supported by this browser.',true);return;}
      try{const stream=await navigator.mediaDevices.getUserMedia({audio:true}),rec=new MediaRecorder(stream),chunks=[];replyRecorder=rec;replyVoiceTarget=replyToId;replyChunks=chunks;rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};rec.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks,{type:rec.mimeType||'audio/webm'});if(!blob.size)return;const ext=blob.type.includes('mp4')?'m4a':'webm',file=new File([blob],`voice-reply.${ext}`,{type:blob.type});try{const path=`private/${activeConversationId}/${user.id}/${crypto.randomUUID()}.${ext}`;say('Uploading voice reply…');const up=await withTimeout(client.storage.from('joint-chat-media').upload(path,file,{contentType:file.type,upsert:false}));if(up.error)throw up.error;await insertMessage({body:'Voice reply',message_type:'audio',media_path:path,reply_to_message_id:replyToId});}catch(e){say('Voice reply upload failed: '+(e.message||e),true);}finally{replyRecorder=null;replyVoiceTarget=null;const form=document.querySelector(`[data-reply-form="${CSS.escape(replyToId)}"]`),a=form?.querySelector('[data-reply-voice]'),b=form?.querySelector('[data-reply-voice-stop]');if(a)a.hidden=false;if(b)b.hidden=true;}};rec.start();const form=document.querySelector(`[data-reply-form="${CSS.escape(replyToId)}"]`),a=form?.querySelector('[data-reply-voice]'),b=form?.querySelector('[data-reply-voice-stop]');if(a)a.hidden=true;if(b)b.hidden=false;say('Recording voice reply… tap Stop & send voice reply when finished.');}catch(e){say('Microphone permission failed: '+(e.message||e),true);}return;
    }
    if(recorder&&recorder.state!=='inactive'){recorder.stop();return;}if(voicePreviewBlob){cancelRecordedVoice();return;}if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){say('Voice recording is not supported by this browser.',true);return;}
    try{voiceRecordingStream=await navigator.mediaDevices.getUserMedia({audio:true});recorder=new MediaRecorder(voiceRecordingStream);voiceChunks=[];recorder.ondataavailable=e=>{if(e.data.size)voiceChunks.push(e.data);};recorder.onstop=()=>{voiceRecordingStream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;voicePreviewBlob=new Blob(voiceChunks,{type:recorder?.mimeType||'audio/webm'});if(!voicePreviewBlob.size){cancelRecordedVoice();return;}voicePreviewUrl=URL.createObjectURL(voicePreviewBlob);const preview=$('jconv-voice-preview');preview.src=voicePreviewUrl;preview.hidden=true;preview.controls=false;let custom=$('joint-voice-preview');if(!custom){custom=document.createElement('div');custom.id='joint-voice-preview';custom.className='joint-voice-preview';custom.innerHTML='<button type="button" aria-label="Play voice note" data-jvoice-play>▶</button><input type="range" min="0" max="100" value="0" step="0.1" aria-label="Voice note playback position" data-jvoice-progress><time data-jvoice-time>0:00 / 0:00</time>';preview.parentNode.insertBefore(custom,preview);}const play=custom.querySelector('[data-jvoice-play]'),range=custom.querySelector('[data-jvoice-progress]'),clock=custom.querySelector('[data-jvoice-time]');custom.hidden=false;const fmt=t=>{t=Number.isFinite(t)?Math.floor(t):0;return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};play.onclick=()=>{if(preview.paused)preview.play().catch(()=>say('Could not play the recording.',true));else preview.pause();};preview.onplay=()=>play.textContent='Ⅱ';preview.onpause=()=>play.textContent='▶';preview.ontimeupdate=()=>{range.value=preview.duration?String(preview.currentTime/preview.duration*100):'0';clock.textContent=fmt(preview.currentTime)+' / '+fmt(preview.duration);};range.oninput=()=>{if(preview.duration)preview.currentTime=preview.duration*Number(range.value)/100;};preview.onloadedmetadata=()=>clock.textContent='0:00 / '+fmt(preview.duration);const recordButton=$('jconv-record-voice');recordButton.hidden=true;recordButton.disabled=false;recordButton.textContent='🎙️ Voice note';const voiceMenu=$('jconv-voice-menu-choice');if(voiceMenu)voiceMenu.textContent='Voice note';$('jconv-send-voice').hidden=false;$('jconv-cancel-voice').hidden=false;say('Voice note recorded. Send it or cancel it.');};recorder.start();$('jconv-record-voice').hidden=false;$('jconv-record-voice').disabled=false;$('jconv-record-voice').textContent='Stop recording';const voiceMenu=$('jconv-voice-menu-choice');if(voiceMenu)voiceMenu.textContent='Stop recording';$('jconv-send-voice').hidden=true;$('jconv-cancel-voice').hidden=true;say('Recording… tap Recording to finish.');}catch(e){voiceRecordingStream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;say('Microphone permission failed: '+(e.message||e),true);}
  }
  
  function cancelRecordedVoice(){if(recorder&&recorder.state!=='inactive'){recorder.onstop=null;recorder.stop();}voiceRecordingStream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;voicePreviewBlob=null;voiceChunks=[];if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl='';const preview=$('jconv-voice-preview');if(preview){preview.pause();preview.removeAttribute('src');preview.hidden=true;const custom=$('joint-voice-preview');if(custom)custom.hidden=true;}['jconv-send-voice','jconv-cancel-voice'].forEach(id=>$(id).hidden=true);$('jconv-record-voice').hidden=false;$('jconv-record-voice').disabled=false;$('jconv-record-voice').textContent='🎙️ Voice note';const voiceMenu=$('jconv-voice-menu-choice');if(voiceMenu)voiceMenu.textContent='Voice note';say('Voice note cancelled.');}
  async function sendRecordedVoice(){if(!voicePreviewBlob)return;const button=$('jconv-send-voice');if(button.disabled)return;button.disabled=true;let uploadedPath=null,pendingId=null,pendingAudioUrl=null;try{if(!activeConversationId||!user?.id)throw new Error('Open a chat before sending.');const blob=voicePreviewBlob,ext=blob.type.includes('mp4')?'m4a':'webm',file=new File([blob],`voice-note.${ext}`,{type:blob.type||'audio/webm'});uploadedPath=`private/${activeConversationId}/${user.id}/${crypto.randomUUID()}.${ext}`;pendingId='pending-'+crypto.randomUUID();pendingAudioUrl=URL.createObjectURL(blob);appendOptimisticMessage({body:'Voice note',message_type:'audio',media_preview_url:pendingAudioUrl},pendingId);say('Uploading voice note…');const up=await withTimeout(client.storage.from('joint-chat-media').upload(uploadedPath,file,{contentType:file.type,upsert:false}));if(up.error)throw up.error;const chatPreviewUrl=URL.createObjectURL(blob);const ok=await insertMessage({body:'Voice note',message_type:'audio',media_path:uploadedPath,media_preview_url:chatPreviewUrl,pending_message_id:pendingId,reply_to_message_id:activeReplyToId});if(!ok){URL.revokeObjectURL(chatPreviewUrl);await client.storage.from('joint-chat-media').remove([uploadedPath]);return;}if(pendingAudioUrl)URL.revokeObjectURL(pendingAudioUrl);setTimeout(()=>URL.revokeObjectURL(chatPreviewUrl),60000);voicePreviewBlob=null;voiceChunks=[];if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl='';const preview=$('jconv-voice-preview');preview.pause();preview.removeAttribute('src');preview.hidden=true;const custom=$('joint-voice-preview');if(custom)custom.hidden=true;$('jconv-send-voice').hidden=true;$('jconv-cancel-voice').hidden=true;$('jconv-record-voice').hidden=false;$('jconv-record-voice').disabled=false;$('jconv-record-voice').textContent='🎙️ Voice note';const voiceMenu=$('jconv-voice-menu-choice');if(voiceMenu)voiceMenu.textContent='Voice note';clearActiveReplyTarget();say('Voice note sent.');}catch(e){console.error('JOINT voice note send failed',e);if(pendingAudioUrl)URL.revokeObjectURL(pendingAudioUrl);if(pendingId)$('jconv-messages')?.querySelector('[data-message-id="'+CSS.escape(pendingId)+'"]')?.remove();if(uploadedPath)try{await client.storage.from('joint-chat-media').remove([uploadedPath]);}catch(_){}say('Voice note was not sent: '+(e.message||e)+'. Your recording is still available; try Send again.',true);}finally{button.disabled=false;}}
  function stopVoice(){if(recorder&&recorder.state!=='inactive')recorder.stop();if(replyRecorder&&replyRecorder.state!=='inactive')replyRecorder.stop();}
  function stopReplyVoice(id){if(replyRecorder&&replyRecorder.state!=='inactive'&&String(replyVoiceTarget)===String(id))replyRecorder.stop();}
  async function openChatStickers(){const panel=$('jconv-sticker-panel'),gallery=$('jconv-sticker-gallery');panel.hidden=false;gallery.textContent='Loading saved stickers…';try{const bucket=client.storage.from('joint-saved-stickers'),auth=await client.auth.getUser();if(auth.error)throw auth.error;const owners=new Set([auth.data?.user?.id,user?.id].filter(Boolean));const listAll=async(folder)=>{const all=[];for(let offset=0;offset<100000;offset+=1000){const r=await bucket.list(folder,{limit:1000,offset,sortBy:{column:'name',order:'desc'}});if(r.error)throw r.error;const page=r.data||[];all.push(...page);if(page.length<1000)break;}return all;};const roots=await listAll('');for(const x of roots)if(x?.name&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.name)&&(!x.id||x.metadata==null))owners.add(x.name);const entries=[];for(const owner of owners){const folder=owner+'/saved-stickers';for(const item of await listAll(folder)){if(!item?.name||item.name.startsWith('.'))continue;const ext=(item.name.split('.').pop()||'').toLowerCase(),type=String(item.metadata?.mimetype||({gif:'image/gif',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',ogv:'video/ogg',m4v:'video/mp4'}[ext]||'')),url=bucket.getPublicUrl(folder+'/'+item.name).data?.publicUrl;if(url)entries.push({name:item.name,url,type:type||( /^(mp4|webm|mov|ogv|m4v)$/.test(ext)?'video/'+(ext==='ogv'?'ogg':ext):'image/'+(ext==='jpg'?'jpeg':ext))});}}gallery.replaceChildren();if(!entries.length){gallery.textContent='No edited saved stickers are available yet.';return;}entries.sort((a,b)=>a.name.localeCompare(b.name));for(const item of entries){const b=document.createElement('button');b.type='button';b.className='jconv-sticker-choice';b.title=item.name;const media=document.createElement(item.type.startsWith('video/')?'video':'img');media.src=item.url;if(media.tagName==='VIDEO'){media.muted=true;media.loop=true;media.autoplay=true;media.playsInline=true;media.addEventListener('loadedmetadata',()=>media.play().catch(()=>{}),{once:true});}else media.alt=item.name;b.append(media);b.onclick=async()=>{if(b.disabled)return;b.disabled=true;panel.hidden=true;const stickerData={name:item.name,media_url:item.url,media_type:item.type},payload={body:'JOINT_CHAT_STICKER::'+JSON.stringify(stickerData),message_type:'text'},pendingId='pending-'+crypto.randomUUID();appendOptimisticMessage(payload,pendingId);try{const ok=await insertMessage({...payload,pending_message_id:pendingId});if(!ok)$('jconv-messages')?.querySelector('[data-message-id="'+CSS.escape(pendingId)+'"]')?.remove();}finally{b.disabled=false;}};gallery.append(b);}}catch(e){console.error('JOINT chat sticker gallery failed',e);gallery.textContent='Saved stickers could not be loaded. Check joint-saved-stickers Storage list permissions.';}}
  document.addEventListener('click',e=>{if(!e.target.closest('.jconv-audio-menu-wrap'))document.querySelectorAll('.jconv-audio-menu').forEach(menu=>menu.hidden=true);});
  document.addEventListener('DOMContentLoaded',init);
})();
