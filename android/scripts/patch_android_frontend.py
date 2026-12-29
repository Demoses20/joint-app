#!/usr/bin/env python3
"""Apply Android-only JOINT frontend compatibility patches to copied APK assets.

This script runs only in the Android packaging workflow after main-branch frontend
files have been copied into android/app/src/main/assets. It never edits the website
repository or the main-branch source files.
"""
from pathlib import Path
import sys
import re

MARKER = "/* JOINT_ANDROID_COMPAT_PATCH_V15 */"
PREVIOUS_MARKER = "/* JOINT_ANDROID_COMPAT_PATCH_V10 */"

ANDROID_LONGPRESS_CODE = r'''  let messageActionMenu=null,messageHoldTimer=null,messageHoldTarget=null,messageHoldTriggered=false;
  const jointQuickReactions=[['❤️','Love'],['😂','Laugh'],['😭','Cry'],['👍','Like'],['😡','Angry'],['🤔','Thinking']];
  function closeMessageActionMenu(){if(messageActionMenu){messageActionMenu.remove();messageActionMenu=null;}document.removeEventListener('pointerdown',outsideMessageActionMenu,true);}
  function outsideMessageActionMenu(event){if(messageActionMenu&&!messageActionMenu.contains(event.target))closeMessageActionMenu();}
  function showMessageActionMenu(message){
    closeMessageActionMenu();const menu=document.createElement('div');menu.className='jconv-hold-menu';menu.setAttribute('role','dialog');menu.setAttribute('aria-label','Message actions');
    const reactionRow=document.createElement('div');reactionRow.className='jconv-hold-reactions';
    jointQuickReactions.forEach(([emoji,label])=>{const button=document.createElement('button');button.type='button';button.className='jconv-hold-emoji';button.textContent=emoji;button.title=label;button.setAttribute('aria-label',label);button.dataset.holdReact=emoji;reactionRow.append(button);});
    const divider=document.createElement('div');divider.className='jconv-hold-divider';
    const del=document.createElement('button');del.type='button';del.className='jconv-hold-delete';del.innerHTML='<span aria-hidden="true">♲</span><strong>Delete for me</strong>';del.dataset.holdDelete='1';
    menu.append(reactionRow,divider,del);document.body.append(menu);messageActionMenu=menu;menu.dataset.messageId=String(message.dataset.messageId||'');
    const rect=message.getBoundingClientRect(),pad=12;menu.style.visibility='hidden';menu.style.left='12px';menu.style.top='12px';
    requestAnimationFrame(()=>{if(!menu.isConnected)return;const width=menu.offsetWidth,height=menu.offsetHeight;let left=Math.max(pad,Math.min(window.innerWidth-width-pad,rect.right-width));let top=rect.top-height-10;if(top<pad)top=Math.min(window.innerHeight-height-pad,rect.bottom+10);menu.style.left=Math.round(left)+'px';menu.style.top=Math.round(top)+'px';menu.style.visibility='visible';});
    menu.addEventListener('click',async event=>{
      const reaction=event.target.closest('[data-hold-react]'),deleteButton=event.target.closest('[data-hold-delete]'),id=menu.dataset.messageId;
      if(reaction){
        if(messageActionBusy)return;
        messageActionBusy=true;
        const emoji=reaction.dataset.holdReact;reaction.disabled=true;
        const bubble=document.querySelector('.jconv-bubble[data-message-id="'+CSS.escape(String(id))+'"]');
        const previous=bubble?[...bubble.querySelectorAll('.jconv-reaction-count.mine')].map(button=>button.dataset.emoji).find(Boolean):'';
        const same=previous===emoji;
        if(previous)paintPrivateReaction(id,previous,'remove');
        if(!same)paintPrivateReaction(id,emoji,'add');
        closeMessageActionMenu();
        try{
          await togglePrivateMessageReaction(id,emoji);
          loadMessages(true).catch(error=>console.warn('JOINT chat refreshed after reaction, but the display refresh failed:',error));
        }catch(error){
          console.error('JOINT quick reaction failed:',error);
          loadMessages(true).catch(()=>{});
          say('Reaction could not be saved. Please check your connection and try again.',true);
        }finally{messageActionBusy=false;}
        return;
      }
      if(deleteButton){
        deleteButton.disabled=true;
        try{
          const prompt='Delete this message from your chat only? The other person will still see it.';
          const confirmed=typeof window.jointConfirm==='function'?await window.jointConfirm(prompt):window.confirm(prompt);
          if(!confirmed){deleteButton.disabled=false;return;}
          const result=await client.from('joint_message_user_deletions').insert({message_id:id,user_id:user.id});
          if(result.error)throw result.error;
          closeMessageActionMenu();lastRenderedSignature='';await loadMessages(true);
        }catch(error){
          console.error('JOINT delete-for-me failed:',error);
          const message=String(error?.message||error);
          say(/joint_message_user_deletions|does not exist|schema cache/i.test(message)
            ?'Message delete needs the JOINT private-chat message visibility migration. Run the included SQL migration in Supabase first.'
            :'Could not delete this message: '+message,true);
          deleteButton.disabled=false;
        }
      }
    });
    document.addEventListener('pointerdown',outsideMessageActionMenu,true);
  }
  function bindMessageLongPress(target){
    if(!target||target.dataset.jointHoldBound==='1')return;target.dataset.jointHoldBound='1';
    const clear=()=>{if(messageHoldTimer)clearTimeout(messageHoldTimer);messageHoldTimer=null;messageHoldTarget=null;};
    const start=bubble=>{
      if(!bubble)return;if(messageHoldTimer)clearTimeout(messageHoldTimer);
      messageHoldTarget=bubble;messageHoldTriggered=false;
      messageHoldTimer=setTimeout(()=>{if(!messageHoldTarget?.isConnected)return;messageHoldTriggered=true;showMessageActionMenu(messageHoldTarget);},500);
    };
    target.addEventListener('pointerdown',event=>{
      const bubble=event.target.closest('.jconv-bubble[data-message-id]');
      if(!bubble||event.target.closest('button,a,input,textarea,video,audio,[data-chat-media-open]'))return;
      if(event.pointerType==='mouse'&&event.button!==0)return;start(bubble);
    },{passive:true});
    target.addEventListener('touchstart',event=>{
      const bubble=event.target.closest?.('.jconv-bubble[data-message-id]');
      if(!bubble||event.target.closest('button,a,input,textarea,video,audio,[data-chat-media-open]'))return;
      if(!messageHoldTimer)start(bubble);
    },{passive:true});
    ['pointerup','pointercancel','pointerleave','touchend','touchcancel'].forEach(type=>target.addEventListener(type,clear,{passive:true}));
    target.addEventListener('contextmenu',event=>{
      const bubble=event.target.closest('.jconv-bubble[data-message-id]');
      if(!bubble||event.target.closest('button,a,input,textarea,video,audio'))return;
      event.preventDefault();clear();messageHoldTriggered=true;showMessageActionMenu(bubble);
    });
    target.addEventListener('click',event=>{if(messageHoldTriggered){event.preventDefault();event.stopPropagation();messageHoldTriggered=false;}},{capture:true});
  }
'''

ANDROID_TOUCH_FALLBACK_CODE = r'''  function bindAndroidMessageTouchFallback(target){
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
'''

def require_replace(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected exactly one source match, found {count}. Refusing to build a partial patch.")
    return text.replace(old, new, 1)

def replace_function_before_anchor(text: str, function_anchor: str, next_anchor: str, replacement: str, label: str) -> str:
    start_count = text.count(function_anchor)
    end_count = text.count(next_anchor)
    if start_count != 1 or end_count != 1:
        raise SystemExit(
            f"{label}: expected one function and one following anchor, "
            f"found {start_count} and {end_count}. Refusing to build a partial patch."
        )
    start = text.index(function_anchor)
    end = text.index(next_anchor, start)
    if end <= start:
        raise SystemExit(f"{label}: function boundary is invalid.")
    return text[:start] + replacement.rstrip() + "\n" + text[end:]

def patch_chat_backend(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if MARKER in text or "/* JOINT_ANDROID_CHAT_STABILITY_V16 */" in text:
        return
    if PREVIOUS_MARKER in text:
        # V10 is already present in the main-branch frontend. Upgrade only the
        # Android chat-specific hotspots; do not replay the older full adapter.
        old_reaction = r"""        if(messageActionBusy)return;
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
        return;"""
        new_reaction = r"""        if(messageActionBusy)return;
        messageActionBusy=true;
        const emoji=reaction.dataset.holdReact;
        reaction.disabled=true;
        const bubble=document.querySelector('.jconv-bubble[data-message-id="'+CSS.escape(String(id))+'"]');
        const previous=bubble?[...bubble.querySelectorAll('.jconv-reaction-count.mine')].map(button=>button.dataset.emoji).find(Boolean):'';
        const same=previous===emoji;
        if(previous)paintPrivateReaction(id,previous,'remove');
        if(!same)paintPrivateReaction(id,emoji,'add');
        closeMessageActionMenu();
        try{
          await togglePrivateMessageReaction(id,emoji);
          loadMessages(true).catch(error=>console.warn('JOINT chat refreshed after reaction, but the display refresh failed:',error));
        }catch(error){
          console.error('JOINT quick reaction failed:',error);
          loadMessages(true).catch(()=>{});
          say('Reaction could not be saved. Please check your connection and try again.',true);
        }finally{messageActionBusy=false;}
        return;"""
        text = require_replace(text, old_reaction, new_reaction, "Android long-press optimistic reaction")

        old_batch = """const missingPaths=[...new Set(rows.map(m=>m.media_path).filter(path=>path&&!signedMediaUrlCache.has('joint-chat-media:'+path)))];
      if(missingPaths.length){try{const signed=await client.storage.from('joint-chat-media').createSignedUrls(missingPaths,3600);if(!signed.error)for(const item of (signed.data||[]))if(item.path&&item.signedUrl)signedMediaUrlCache.set('joint-chat-media:'+item.path,{url:item.signedUrl,expires:Date.now()+50*60*1000});}catch(e){console.warn('Batch media URL preparation failed; individual fallback will be used.',e);}}"""
        new_batch = """const missingPaths=[...new Set(rows.map(m=>m.media_path).filter(path=>path&&!signedMediaUrlCache.has('joint-chat-media:'+path)))];
      // Supabase Storage signed-URL batches are deliberately kept small. Long
      // histories can contain hundreds of attachments; one oversized request
      // must not make every video/sticker fall back to an unavailable state.
      for(let offset=0;offset<missingPaths.length;offset+=35){
        const pathBatch=missingPaths.slice(offset,offset+35);
        try{
          const signed=await client.storage.from('joint-chat-media').createSignedUrls(pathBatch,3600);
          if(signed.error)throw signed.error;
          for(const item of (signed.data||[]))if(item.path&&item.signedUrl)signedMediaUrlCache.set('joint-chat-media:'+item.path,{url:item.signedUrl,expires:Date.now()+50*60*1000});
        }catch(e){console.warn('Batch media URL preparation failed for one small batch; individual fallback will be used.',e);}
      }"""
        text = require_replace(text, old_batch, new_batch, "chunked private-chat media URL signing")

        old_sticker = r"""  async function androidStickerMediaUrl(sticker){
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
"""
        new_sticker = r"""  async function androidStickerMediaUrl(sticker){
    const raw=String(sticker?.media_url||'').trim();
    if(/^(data:|blob:)/i.test(raw))return raw;
    const parsed=raw?parseJointStorageUrl(raw):null;
    // Public Supabase objects should use their public URL directly. Attempting
    // to sign every public sticker in a long thread creates needless requests
    // and can fail under stricter Storage policies.
    if(parsed?.mode==='public')return raw;
    if(raw&&/^https?:\/\//i.test(raw)&&!parsed)return raw;
    const bucketName=String(sticker?.media_bucket||parsed?.bucket||'joint-saved-stickers');
    const path=String(sticker?.media_path||parsed?.path||raw).replace(/^\/+/, '');
    if(!path)return '';
    try{
      if(parsed||sticker?.media_is_private===true)return await signedStorageUrl(bucketName,path,'joint-sticker-media')||'';
      const publicUrl=client.storage.from(bucketName).getPublicUrl(path).data?.publicUrl||'';
      if(publicUrl)return publicUrl;
      return await signedStorageUrl(bucketName,path,'joint-sticker-media');
    }catch(error){
      console.warn('JOINT Android sticker media URL could not be resolved:',error);
      return parsed?.mode==='public'?raw:'';
    }
  }
"""
        text = require_replace(text, old_sticker, new_sticker, "public/private saved-sticker URL resolution")
        older_preflight = r"""  async function preloadOlderMediaResource(url,kind,timeoutMs=18000){
    if(!url)return;
    await new Promise((resolve,reject)=>{
      let settled=false;const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);if(error)reject(error);else resolve();};
      const timer=setTimeout(()=>finish(new Error('Older chat media did not become ready in time.')),timeoutMs);
      if(kind==='image'){
        const image=new Image();image.decoding='async';
        image.onload=async()=>{try{if(image.decode)await image.decode();finish();}catch(error){finish(error);}};
        image.onerror=()=>finish(new Error('An older chat image could not be decoded.'));
        image.src=url;if(image.complete&&image.naturalWidth>0){if(image.decode)image.decode().then(()=>finish(),finish);else finish();}
        return;
      }
      const media=document.createElement(kind==='audio'?'audio':'video');media.preload='auto';media.muted=true;media.playsInline=true;
      media.addEventListener('canplay',()=>finish(),{once:true});
      media.addEventListener('error',()=>finish(new Error(kind==='audio'?'An older voice note could not be loaded.':'An older video could not be loaded.')),{once:true});
      media.src=url;try{media.load();}catch(error){finish(error);}
    });
  }
  async function verifyOlderPageMedia(rows,conversationId){
    const tasks=[];
    for(const row of rows||[]){
      if(String(row.conversation_id||conversationId)!==String(conversationId))throw new Error('The conversation changed while preparing older messages.');
      const body=String(row.body||'');
      if(body.startsWith('JOINT_CHAT_STICKER::')){
        let sticker;try{sticker=JSON.parse(body.slice('JOINT_CHAT_STICKER::'.length));}catch(_){throw new Error('An older animated sticker has invalid data.');}
        const url=await androidStickerMediaUrl(sticker);if(!url)throw new Error('An older sticker media link could not be resolved.');
        const type=String(sticker.media_type||'').toLowerCase(),isVideo=type.startsWith('video/')||/\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(url);
        tasks.push({url,kind:isVideo?'video':'image'});const poster=await androidStickerPosterUrl(sticker);if(poster)tasks.push({url:poster,kind:'image'});continue;
      }
      const hint=String(row.media_path||row.media_url||'').split('?')[0].toLowerCase();
      const kind=row.message_type==='audio'?'audio':row.message_type==='video'||/\.(mp4|mov|m4v|ogv|webm)(?:$)/i.test(hint)?'video':row.message_type==='image'||/\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)(?:$)/i.test(hint)?'image':'';
      if(!kind)continue;const url=await mediaUrl(row);if(!url)throw new Error('An older message media link could not be resolved.');tasks.push({url,kind});
      if(kind==='video'){const poster=await privateChatThumbnailUrl(row);if(poster)tasks.push({url:poster,kind:'image'});}
    }
    for(let offset=0;offset<tasks.length;offset+=4){
      if(String(activeConversationId)!==String(conversationId))throw new Error('The conversation changed while preparing older messages.');
      await Promise.all(tasks.slice(offset,offset+4).map(item=>preloadOlderMediaResource(item.url,item.kind)));
    }
  }
"""
        text = require_replace(text, "  async function loadOlderMessages(){", older_preflight + "  async function loadOlderMessages(){", "atomic older-page media readiness preflight")
        text = require_replace(
            text,
            "await loadMessages();subscribeToConversationMessages();",
            "await loadMessages();if(hasOlderMessages)loadOlderMessages();subscribeToConversationMessages();",
            "start one bounded older-page preload when a conversation opens"
        )

        old_lazy = r"""  function bindLazyChatMedia(target){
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
"""
        new_lazy = r"""  function bindLazyChatMedia(target){
    if(!target)return;
    const attach=el=>{
      if(!el||!el.isConnected||el.dataset.jointMediaAttached==='1')return;
      const source=String(el.dataset.src||'').trim();
      if(!source)return;
      el.dataset.jointMediaAttached='1';
      el.src=source;
      el.removeAttribute('data-src');
      if(el.tagName==='VIDEO'||el.tagName==='AUDIO'){
        try{el.load();}catch(error){console.warn('JOINT media load could not start:',error);}
      }
    };
    const activate=el=>{
      attach(el);
      if(el?.matches('[data-joint-sticker-animation="1"]'))el.play().catch(()=>{});
    };
    const media=[...target.querySelectorAll('video[data-src],audio[data-src]')];
    if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
        const el=entry.target;
        if(entry.isIntersecting)activate(el);
        else if(el.matches('[data-joint-sticker-animation="1"]'))el.pause();
      }),{root:target,rootMargin:'700px 0px',threshold:0.01});
      media.forEach(el=>observer.observe(el));
      // Android WebView can occasionally miss an initial observer notification
      // after a large DOM insertion. Eagerly attach media already near the
      // current scroll viewport, while leaving distant media lazy.
      requestAnimationFrame(()=>{
        const rootRect=target.getBoundingClientRect();
        media.forEach(el=>{
          const rect=el.getBoundingClientRect();
          if(rect.bottom>=rootRect.top-700&&rect.top<=rootRect.bottom+700)activate(el);
        });
      });
    }else media.forEach(activate);
    target.querySelectorAll('[data-audio-play]').forEach(button=>button.addEventListener('click',()=>{
      const audio=button.closest('.jconv-audio-wrap')?.querySelector('audio');if(audio)activate(audio);
    },{capture:true}));
    target.querySelectorAll('img[data-joint-media-fallback],video[data-joint-media-fallback],audio[data-joint-media-fallback]').forEach(media=>{
      if(media.dataset.jointRetryBound==='1')return;media.dataset.jointRetryBound='1';
      media.addEventListener('error',()=>{if(navigator.onLine)media.dataset.jointRetryFailed='1';},{once:true});
    });
  }
"""
        text = require_replace(text, old_lazy, new_lazy, "reliable Android lazy media activation")

        # Smaller history pages prevent long threads from monopolising Android WebView.
        old_page_query = ".order('created_at',{ascending:false}).limit(100);if(r.error)throw r.error;const latestRows="
        new_page_query = ".order('created_at',{ascending:false}).order('id',{ascending:false}).limit(13);if(r.error)throw r.error;const latestRows="
        if old_page_query in text:
            text = require_replace(text, old_page_query, new_page_query, "smaller initial private-chat page")
        elif new_page_query not in text:
            raise SystemExit("private chat page size: could not identify the newest-message query safely.")
        text = text.replace("hasOlderMessages=latestRows.length===100;", "hasOlderMessages=latestRows.length===35;", 1)
        # Use a deterministic (created_at, id) cursor. Timestamp-only cursors
        # skip messages that share the oldest row's created_at value.
        # The website chat backend may already contain the live-message
        # latestMessageId assignment. Accept both the original and updated
        # source forms, while still requiring exactly one known safe anchor.
        initial_page_anchors = [
            "const latestRows=(r.data||[]).reverse();window.jointLatestChatRows=latestRows;hasOlderMessages=latestRows.length===35;",
            "const latestRows=(r.data||[]).reverse();window.jointLatestChatRows=latestRows;if(latestRows.length)latestMessageId=String(latestRows[latestRows.length-1].id);hasOlderMessages=latestRows.length===35;",
        ]
        initial_page_matches = [anchor for anchor in initial_page_anchors if text.count(anchor) == 1]
        if len(initial_page_matches) != 1:
            found = sum(text.count(anchor) for anchor in initial_page_anchors)
            raise SystemExit(
                "Android bounded initial chat page: expected exactly one supported source "
                f"match, found {found}. Refusing to build a partial patch."
            )
        initial_page_replacement = (
            "const latestData=r.data||[];const latestRows=latestData.slice(0,12).reverse();"
            "window.jointLatestChatRows=latestRows;"
            "if(latestRows.length)latestMessageId=String(latestRows[latestRows.length-1].id);"
            "if(!initialChatPageLoaded){olderHistoryExhausted=latestData.length<=12;initialChatPageLoaded=true;}"
            "hasOlderMessages=!olderHistoryExhausted;"
        )
        text = text.replace(initial_page_matches[0], initial_page_replacement, 1)
        text = require_replace(
            text,
            "olderMessages=[],hasOlderMessages=false,loadingOlderMessages=false,activeReplyToId=null",
            "olderMessages=[],hasOlderMessages=false,olderHistoryExhausted=false,initialChatPageLoaded=false,pendingOlderMessageIds=[],pendingOlderAnchor=null,loadingOlderMessages=false,activeReplyToId=null",
            "Android older-history exhaustion state"
        )
        text = require_replace(
            text,
            "olderMessages=[];hasOlderMessages=false;signedMediaUrlCache.clear()",
            "olderMessages=[];hasOlderMessages=false;olderHistoryExhausted=false;initialChatPageLoaded=false;pendingOlderMessageIds=[];pendingOlderAnchor=null;signedMediaUrlCache.clear()",
            "Android conversation pagination reset"
        )
        text = require_replace(
            text,
            ").sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)),ids=allRows.map(m=>m.id)",
            ").sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)||String(a.id).localeCompare(String(b.id))),ids=allRows.map(m=>m.id)",
            "Android stable message ordering"
        )
        pagination_pattern = re.compile(r"  async function loadOlderMessages\(\)\{.*?\n  \}\n  function bindAndroidPrivateMediaFallbacks", re.S)
        pagination_replacement = r'''  async function loadOlderMessages(){
    const target=$('jconv-messages');
    if(loadingOlderMessages||loadingMessages||!hasOlderMessages||!target)return;
    const conversationId=activeConversationId;
    const loaded=[...olderMessages,...(window.jointLatestChatRows||[])].filter(Boolean);
    const compare=(a,b)=>new Date(a.created_at)-new Date(b.created_at)||String(a.id).localeCompare(String(b.id));
    const oldest=loaded.reduce((found,row)=>!found||compare(row,found)<0?row:found,null);
    if(!oldest)return;
    const cursorTime=String(oldest.created_at||''),cursorId=String(oldest.id||'');
    if(!cursorTime||!cursorId)return;
    const viewport=target.getBoundingClientRect();
    const visibleAnchor=[...target.querySelectorAll('[data-message-id]')].find(node=>{const rect=node.getBoundingClientRect();return rect.bottom>viewport.top+1&&rect.top<viewport.bottom;});
    pendingOlderAnchor=visibleAnchor?{id:String(visibleAnchor.dataset.messageId),top:visibleAnchor.getBoundingClientRect().top-viewport.top}:null;
    loadingOlderMessages=true;
    const loader=target.querySelector('[data-load-older]');
    if(loader){loader.hidden=false;loader.classList.add('is-loading');loader.classList.remove('is-error');const label=loader.querySelector('.jconv-older-label');if(label)label.textContent='Preparing older messages';loader.onclick=null;}
    try{
      const r=await client.from('joint_messages').select('*')
        .eq('conversation_id',conversationId)
        .or('created_at.lt.'+cursorTime+',and(created_at.eq.'+cursorTime+',id.lt.'+cursorId+')')
        .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(13);
      if(r.error)throw r.error;
      if(activeConversationId!==conversationId)return;
      const data=r.data||[],page=data.slice(0,12).reverse();
      const known=new Set([...olderMessages,...(window.jointLatestChatRows||[])].filter(Boolean).map(row=>String(row.id)));
      const fresh=page.filter(row=>!known.has(String(row.id)));
      const hasMore=data.length>12&&fresh.length>0;
      if(!fresh.length){
        olderHistoryExhausted=true;hasOlderMessages=false;pendingOlderMessageIds=[];pendingOlderAnchor=null;lastRenderedSignature='';
        await loadMessages(true);
        return;
      }
      // Resolve and verify every media item before exposing this batch. A failed
      // item keeps the whole page off-screen and leaves the cursor unchanged.
      await verifyOlderPageMedia(fresh,conversationId);
      if(activeConversationId!==conversationId)return;
      // Render only this newly fetched page; existing cards remain mounted.
      pendingOlderMessageIds=fresh.map(row=>String(row.id));
      olderMessages=[...fresh,...olderMessages];
      olderHistoryExhausted=!hasMore;hasOlderMessages=hasMore;lastRenderedSignature='';
      await loadMessages(true);
    }catch(e){
      console.warn('Could not load older private-chat messages',e);
      say('Older messages are not ready yet. The batch was kept hidden; tap the loader to retry.',true);
      const failedLoader=target.querySelector('[data-load-older]');if(failedLoader){failedLoader.hidden=false;failedLoader.classList.remove('is-loading');failedLoader.classList.add('is-error');const label=failedLoader.querySelector('.jconv-older-label');if(label)label.textContent='Could not prepare messages — tap to retry';failedLoader.onclick=()=>loadOlderMessages();}
    }finally{
      loadingOlderMessages=false;
      const currentLoader=target.querySelector('[data-load-older]');
      if(currentLoader&&!currentLoader.classList.contains('is-error')){currentLoader.classList.remove('is-loading');currentLoader.hidden=true;}
    }
  }
  function bindAndroidPrivateMediaFallbacks'''
        text, pagination_count = pagination_pattern.subn(pagination_replacement, text, count=1)
        if pagination_count != 1:
            raise SystemExit("private chat pagination: expected exactly one older-message loader.")
        # Retry failed public/private Supabase URLs as signed URLs before showing an error.
        # Replace the complete audio/video wrapper to prevent a narrow flex-child fallback.
        fallback_pattern = re.compile(r"function\s+bindAndroidPrivateMediaFallbacks\(root\)\s*\{.*?\n  \}\n  async function retryPrivateChatMedia\(\)", re.S)
        fallback_replacement = r'''function bindAndroidPrivateMediaFallbacks(root){
    if(!root)return;
    root.querySelectorAll('[data-joint-media-fallback="1"]').forEach(media=>{
      if(media.dataset.jointFallbackBound==='1')return;
      media.dataset.jointFallbackBound='1';
      const showFallback=()=>{
        if(!media.isConnected||media.dataset.jointRetryShown==='1')return;
        media.dataset.jointRetryShown='1';
        const fallback=document.createElement('div');fallback.className='jconv-media-load-failed';fallback.setAttribute('role','status');
        const label=document.createElement('span');label.textContent=media.tagName==='VIDEO'?'Video could not be loaded.':media.tagName==='AUDIO'?'Voice note could not be loaded.':'Media could not be loaded.';
        const retry=document.createElement('button');retry.type='button';retry.className='jconv-media-retry';retry.textContent='Retry';retry.addEventListener('click',()=>retryPrivateChatMedia());
        fallback.append(label,retry);
        const host=media.closest('.jconv-audio-wrap,.jconv-video-wrap')||media;host.replaceWith(fallback);
      };
      let signedRetryUsed=false;
      const recover=async()=>{
        if(!media.isConnected||signedRetryUsed)return false;
        signedRetryUsed=true;
        const raw=String(media.currentSrc||media.src||media.dataset.src||'').trim(),parsed=parseJointStorageUrl(raw);
        if(parsed){
          try{
            const signed=await signedStorageUrl(parsed.bucket,parsed.path,'joint-chat-media-error-retry');
            if(signed&&signed!==raw&&media.isConnected){media.dataset.jointRetryShown='0';media.dataset.jointMediaAttached='1';media.src=signed;if(media.tagName==='VIDEO'||media.tagName==='AUDIO')media.load();return true;}
          }catch(error){console.warn('JOINT private media signed-URL recovery failed:',error);}
        }
        showFallback();return false;
      };
      const onFailure=()=>{if(signedRetryUsed)showFallback();else recover();};
      media.addEventListener('error',onFailure);
      if(media.tagName==='VIDEO'||media.tagName==='AUDIO')media.addEventListener('stalled',onFailure);
    });
  }
  async function retryPrivateChatMedia()'''
        text, fallback_count = fallback_pattern.subn(fallback_replacement, text, count=1)
        if fallback_count != 1:
            raise SystemExit("private chat media recovery: expected exactly one media fallback helper.")
        # Older-page loading must prepend only the newly fetched cards. Rebuilding
        # every card re-requests images/videos/stickers and can freeze Android WebView.
        text = require_replace(
            text,
            "const html=await renderMessagesInChunks(roots,m=>renderOne(m),6);",
            "const prependOnly=pendingOlderMessageIds.length>0&&!!target.querySelector('[data-message-id]');const renderRows=prependOnly?rows.filter(message=>pendingOlderMessageIds.includes(String(message.id))):roots;let html=await renderMessagesInChunks(renderRows,m=>renderOne(m),6);if(prependOnly)html=html.replace(/data-src=/g,'src=').replace(/preload=\"none\"/g,'preload=\"auto\"');",
            "incremental older-page message rendering"
        )
        old_render_assignment = "target.innerHTML=(hasOlderMessages?'<button type=\"button\" class=\"jconv-load-older\" data-load-older>Load older messages</button>':'')+(html||'<p class=\"jconv-status\">No messages yet. Say hello to start the conversation.</p>');"
        new_render_assignment = "if(prependOnly){const holder=document.createElement('div');holder.innerHTML=html;const fragment=document.createDocumentFragment();while(holder.firstChild)fragment.appendChild(holder.firstChild);const firstMessage=target.querySelector('[data-message-id]');if(firstMessage)target.insertBefore(fragment,firstMessage);else target.appendChild(fragment);if(pendingOlderAnchor){const anchor=[...target.querySelectorAll('[data-message-id]')].find(node=>String(node.dataset.messageId)===pendingOlderAnchor.id);if(anchor){const currentTop=anchor.getBoundingClientRect().top-target.getBoundingClientRect().top;target.scrollTop+=currentTop-pendingOlderAnchor.top;}}pendingOlderAnchor=null;}else{target.innerHTML=(hasOlderMessages?'<div class=\"jconv-older-loader\" data-load-older role=\"status\" aria-live=\"polite\" hidden><span class=\"jconv-older-dots\"><i></i><i></i><i></i></span><span class=\"jconv-older-label\">Preparing older messages</span></div>':'')+(html||'<p class=\"jconv-status\">No messages yet. Say hello to start the conversation.</p>');}pendingOlderMessageIds=[];"
        if old_render_assignment not in text:
            raise SystemExit("incremental older-page rendering: could not identify the chat DOM replacement safely.")
        text = require_replace(text, old_render_assignment, new_render_assignment, "incremental older-page DOM insertion")
        # The updated website frontend already removed the active-media render
        # lock. Only apply the legacy Android adjustment when its exact anchor
        # is still present; absence means the behavior is already fixed.
        active_media_lock = "if([...target.querySelectorAll('video,audio')].some(media=>!media.paused&&!media.ended)){refreshMessagesAfterLoad=true;return;}"
        active_media_page_lock = "if(!pendingOlderMessageIds.length&&[...target.querySelectorAll('video,audio')].some(media=>!media.paused&&!media.ended)){refreshMessagesAfterLoad=true;return;}"
        if text.count(active_media_lock) == 1:
            text = text.replace(active_media_lock, active_media_page_lock, 1)
        elif text.count(active_media_lock) > 1:
            raise SystemExit("Android active-media guard: ambiguous legacy source; refusing a partial patch.")
        text = require_replace(
            text,
            "const olderButton=target.querySelector('[data-load-older]');if(olderButton)olderButton.onclick=loadOlderMessages;",
            "const olderButton=target.querySelector('[data-load-older]');if(olderButton){if(!hasOlderMessages)olderButton.remove();else{olderButton.hidden=!loadingOlderMessages&&!olderButton.classList.contains('is-error');if(target.dataset.jointOlderScrollBound!=='1'){target.dataset.jointOlderScrollBound='1';let armed=false;target.addEventListener('scroll',()=>{if(target.scrollTop>220)armed=true;else if(armed&&target.scrollTop<90){armed=false;loadOlderMessages();}},{passive:true});}}}",
            "remove the older button after the final page"
        )
        text = require_replace(
            text,
            "catch(e){console.error(e);say('Messages could not be refreshed: '+String(e?.message||e)+' (check private-chat tables and permissions).',true);}",
            "catch(e){if(pendingOlderMessageIds.length){const failedIds=new Set(pendingOlderMessageIds);olderMessages=olderMessages.filter(row=>!failedIds.has(String(row.id)));hasOlderMessages=true;olderHistoryExhausted=false;}pendingOlderMessageIds=[];pendingOlderAnchor=null;console.error(e);say('Messages could not be refreshed: '+String(e?.message||e)+' (check private-chat tables and permissions).',true);}",
            "clear pending older-page state after render errors"
        )
        text = require_replace(
            text,
            "if(scrollMessagesToBottom||(near&&rows.length>oldCount))target.scrollTop=target.scrollHeight;",
            "if(!prependOnly&&(scrollMessagesToBottom||(near&&rows.length>oldCount)))target.scrollTop=target.scrollHeight;",
            "prevent older-page loads from jumping to conversation end"
        )
        # Bind each newly inserted media/control once; older cards stay intact.
        text = require_replace(
            text,
            "target.querySelectorAll('[data-chat-media-open]').forEach(el=>{\n      const open=",
            "target.querySelectorAll('[data-chat-media-open]').forEach(el=>{\n      if(el.dataset.jointViewerBound==='1')return;el.dataset.jointViewerBound='1';\n      const open=",
            "idempotent chat media viewer bindings"
        )
        text = require_replace(
            text,
            "target.querySelectorAll('.jconv-video-expand').forEach(button=>button.addEventListener('click',()=>openPrivateChatMediaViewer(button.dataset.chatMediaSrc,'video')));",
            "target.querySelectorAll('.jconv-video-expand').forEach(button=>{if(button.dataset.jointViewerBound==='1')return;button.dataset.jointViewerBound='1';button.addEventListener('click',()=>openPrivateChatMediaViewer(button.dataset.chatMediaSrc,'video'));});",
            "idempotent video expand bindings"
        )
        text = require_replace(
            text,
            "const media=[...target.querySelectorAll('video[data-src],audio[data-src]')];",
            "const media=[...target.querySelectorAll('video[data-src],audio[data-src]')].filter(el=>el.dataset.jointMediaObserved!=='1');media.forEach(el=>el.dataset.jointMediaObserved='1');",
            "avoid duplicate observers for existing chat media"
        )
        text = require_replace(
            text,
            "target.querySelectorAll('[data-audio-play]').forEach(button=>{const audio=",
            "target.querySelectorAll('[data-audio-play]').forEach(button=>{if(button.dataset.jointAudioBound==='1')return;button.dataset.jointAudioBound='1';const audio=",
            "idempotent voice-note controls"
        )
        progress_anchor = "target.querySelectorAll('[data-audio-progress]').forEach(range=>{const audio="
        if text.count(progress_anchor) == 1:
            text = text.replace(progress_anchor,
                "target.querySelectorAll('[data-audio-progress]').forEach(range=>{if(range.dataset.jointAudioBound==='1')return;range.dataset.jointAudioBound='1';const audio=", 1)
        elif text.count("target.querySelectorAll('[data-audio-progress]').forEach(range=>{if(range.dataset.joint") != 1:
            raise SystemExit("Android voice-note progress controls: unsupported source; refusing a partial patch.")
        seek_anchor = "target.querySelectorAll('[data-audio-seek]').forEach(range=>{const id="
        if text.count(seek_anchor) == 1:
            text = text.replace(seek_anchor,
                "target.querySelectorAll('[data-audio-seek]').forEach(range=>{if(range.dataset.jointAudioBound==='1')return;range.dataset.jointAudioBound='1';const id=", 1)
        elif text.count("target.querySelectorAll('[data-audio-seek]').forEach(range=>{if(range.dataset.joint") != 1:
            raise SystemExit("Android voice-note seek controls: unsupported source; refusing a partial patch.")
        text = text.replace(PREVIOUS_MARKER, MARKER, 1)
        path.write_text(text, encoding="utf-8")
        return
    media_anchor = "async function mediaUrl(m){"
    media_next_anchor = "  async function loadOlderMessages(){"
    if text.count(media_anchor) != 1 or text.count(media_next_anchor) != 1:
        raise SystemExit("private chat thumbnail helper: expected one mediaUrl function and its next anchor.")
    media_start = text.index(media_anchor)
    media_end = text.index(media_next_anchor, media_start)
    media_function = text[media_start:media_end].rstrip()
    new_helper = media_function + r'''
  async function privateChatThumbnailUrl(message){
    const marker='JOINT_CHAT_THUMBNAIL::';
    const line=String(message.body||'').split(String.fromCharCode(10)).find(value=>value.startsWith(marker));
    const path=line?line.slice(marker.length).trim():'';
    if(!path)return '';
    if(/^https?:\/\//i.test(path)||/^(data:|blob:)/i.test(path))return path;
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
      console.warn('JOINT Android private-chat thumbnail unavailable.',error);
      return '';
    }
  }
  function androidConversationConfirm(message){
    const modal=$('jconv-android-confirm'),messageNode=$('jconv-android-confirm-message');
    const yes=$('jconv-android-confirm-yes'),no=$('jconv-android-confirm-no');
    if(!modal||!messageNode||!yes||!no){console.error('JOINT Android confirmation dialog is missing.');return Promise.resolve(false);}
    messageNode.textContent=message;
    modal.hidden=false;
    return new Promise(resolve=>{
      const finish=value=>{
        modal.hidden=true;
        yes.removeEventListener('click',onYes);
        no.removeEventListener('click',onNo);
        modal.removeEventListener('click',onBackdrop);
        document.removeEventListener('keydown',onKey);
        resolve(value);
      };
      const onYes=()=>finish(true),onNo=()=>finish(false);
      const onBackdrop=event=>{if(event.target===modal)finish(false);};
      const onKey=event=>{if(event.key==='Escape')finish(false);};
      yes.addEventListener('click',onYes,{once:true});
      no.addEventListener('click',onNo,{once:true});
      modal.addEventListener('click',onBackdrop);
      document.addEventListener('keydown',onKey);
      no.focus();
    });
  }
'''
    text = text[:media_start] + new_helper + "\\n" + text[media_end:]
    load_anchor = "async function loadMessages(force=false)"
    if text.count(load_anchor) != 1:
        raise SystemExit("private chat media helpers: expected one loadMessages function")
    fallback_helper = r"""function bindAndroidPrivateMediaFallbacks(root){
    if(!root)return;
    root.querySelectorAll('[data-joint-media-fallback="1"]').forEach(media=>{
      if(media.dataset.jointFallbackBound==='1')return;
      media.dataset.jointFallbackBound='1';
      media.addEventListener('error',()=>{
        if(!media.isConnected)return;
        const fallback=document.createElement('div');
        fallback.className='jconv-media-load-failed';
        fallback.setAttribute('role','status');
        fallback.textContent=media.tagName==='VIDEO'
          ? 'Video could not be loaded. Check the media link or connection.'
          : 'Image could not be loaded. Check the media link or connection.';
        media.replaceWith(fallback);
      },{once:true});
    });
  }
  """
    text = text.replace(load_anchor, fallback_helper + r"""async function androidStickerMediaUrl(sticker){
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
  async function preloadOlderMediaResource(url,kind,timeoutMs=18000){
    if(!url)return;
    await new Promise((resolve,reject)=>{
      let settled=false;const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);if(error)reject(error);else resolve();};
      const timer=setTimeout(()=>finish(new Error('Older chat media did not become ready in time.')),timeoutMs);
      if(kind==='image'){
        const image=new Image();image.decoding='async';
        image.onload=async()=>{try{if(image.decode)await image.decode();finish();}catch(error){finish(error);}};
        image.onerror=()=>finish(new Error('An older chat image could not be decoded.'));
        image.src=url;if(image.complete&&image.naturalWidth>0){if(image.decode)image.decode().then(()=>finish(),finish);else finish();}
        return;
      }
      const media=document.createElement(kind==='audio'?'audio':'video');
      media.preload='auto';media.muted=true;media.playsInline=true;
      media.addEventListener('canplay',()=>finish(),{once:true});
      media.addEventListener('error',()=>finish(new Error(kind==='audio'?'An older voice note could not be loaded.':'An older video could not be loaded.')),{once:true});
      media.src=url;try{media.load();}catch(error){finish(error);}
    });
  }
  async function verifyOlderPageMedia(rows,conversationId){
    const tasks=[];
    for(const row of rows||[]){
      if(String(row.conversation_id||conversationId)!==String(conversationId))throw new Error('The conversation changed while preparing older messages.');
      const body=String(row.body||'');
      if(body.startsWith('JOINT_CHAT_STICKER::')){
        let sticker;try{sticker=JSON.parse(body.slice('JOINT_CHAT_STICKER::'.length));}catch(_){throw new Error('An older animated sticker has invalid data.');}
        const url=await androidStickerMediaUrl(sticker);
        if(!url)throw new Error('An older sticker media link could not be resolved.');
        const type=String(sticker.media_type||'').toLowerCase();
        const isVideo=type.startsWith('video/')||/\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(url);
        tasks.push({url,kind:isVideo?'video':'image'});
        const poster=await androidStickerPosterUrl(sticker);if(poster)tasks.push({url:poster,kind:'image'});
        continue;
      }
      const hint=String(row.media_path||row.media_url||'').split('?')[0].toLowerCase();
      const kind=row.message_type==='audio'?'audio':row.message_type==='video'||/\.(mp4|mov|m4v|ogv|webm)(?:$)/i.test(hint)?'video':row.message_type==='image'||/\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)(?:$)/i.test(hint)?'image':'';
      if(!kind)continue;
      const url=await mediaUrl(row);if(!url)throw new Error('An older message media link could not be resolved.');
      tasks.push({url,kind});
      if(kind==='video'){const poster=await privateChatThumbnailUrl(row);if(poster)tasks.push({url:poster,kind:'image'});}
    }
    // Keep Android WebView network/decode pressure bounded. A page is published
    // only after every image is decoded and every audio/video can begin playback.
    for(let offset=0;offset<tasks.length;offset+=4){
      if(String(activeConversationId)!==String(conversationId))throw new Error('The conversation changed while preparing older messages.');
      await Promise.all(tasks.slice(offset,offset+4).map(item=>preloadOlderMediaResource(item.url,item.kind)));
    }
  }
  async function renderMessagesInChunks(items,renderer,chunkSize=8){
    const rendered=[];
    for(let index=0;index<items.length;index+=chunkSize){
      const chunk=items.slice(index,index+chunkSize);
      rendered.push(...await Promise.all(chunk.map(renderer)));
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
""" + load_anchor, 1)
    new_media_url = r"""const androidMediaUrlCache=new Map();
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
    if(existing&&/^(data:|blob:)/i.test(existing))return existing;
    const parsed=existing?parseJointStorageUrl(existing):null;
    if(parsed){
      try{return await signedStorageUrl(parsed.bucket,parsed.path,'joint-chat-media-url')||existing;}
      catch(error){console.warn('JOINT Android chat media URL refresh failed:',error);return parsed.mode==='public'?existing:'';}
    }
    if(existing&&/^https?:\/\//i.test(existing))return existing;
    if(!path)return existing;
    const pathParsed=parseJointStorageUrl(path);
    if(pathParsed){
      try{return await signedStorageUrl(pathParsed.bucket,pathParsed.path,'joint-chat-media-url')||path;}
      catch(error){console.warn('JOINT Android chat media URL refresh failed:',error);return pathParsed.mode==='public'?path:'';}
    }
    try{return await signedStorageUrl('joint-chat-media',path,'joint-chat-media-url')||existing;}
    catch(error){console.warn('JOINT Android chat media URL resolution failed:',error);return existing;}
  }"""
    text = replace_function_before_anchor(
        text, "async function mediaUrl(m){", "  async function loadOlderMessages(){",
        new_media_url, "private chat signed media URL refresh"
    )
    # The website renderer evolves independently from the Android packaging
    # branch. Match the renderOne function structurally instead of requiring one
    # exact minified declaration (which caused Android builds to fail after
    # harmless website-side changes).
    renderer_pattern = re.compile(
        r"(const\s+renderOne\s*=\s*async\s*\(\s*m\s*,\s*reply\s*=\s*false\s*\)\s*=>\s*\{)"
        r"(.*?)"
        r"(let\s+content\s*=\s*(?:''|\"\")\s*;)",
        re.S,
    )
    renderer_matches = list(renderer_pattern.finditer(text))
    if len(renderer_matches) != 1:
        raise SystemExit(
            f"private chat video renderer: expected one renderOne function, found {len(renderer_matches)}. "
            "The Android patch was not applied; update the compatibility adapter for this renderer."
        )
    renderer_match = renderer_matches[0]
    renderer_prefix = renderer_match.group(2)
    if "mediaUrl(m)" not in renderer_prefix or not re.search(r"\burl\s*=\s*await\s+mediaUrl\(m\)", renderer_prefix):
        raise SystemExit(
            "private chat video renderer: recognised renderOne, but its media URL setup has changed. "
            "Refusing to guess how to adapt it."
        )
    if "mediaKind=" not in renderer_prefix and "mediaKind =" not in renderer_prefix:
        renderer_prefix += (
            "const mediaHint=String(m.media_path||m.media_url||'').split('?')[0].toLowerCase();"
            "const mediaKind=m.message_type==='audio'?'audio':"
            "m.message_type==='video'||/\\.(mp4|mov|m4v|ogv)(?:$)/i.test(mediaHint)?'video':"
            "m.message_type==='image'||/\\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)(?:$)/i.test(mediaHint)?'image':"
            "m.message_type;"
            "const posterUrl=mediaKind==='video'?await privateChatThumbnailUrl(m):'';"
        )
    text = (
        text[:renderer_match.start(2)]
        + renderer_prefix
        + text[renderer_match.end(2):]
    )
    if "if((m.message_type||'text')==='image')" in text:
        text = require_replace(text, "if((m.message_type||'text')==='image')", "if(mediaKind==='image')", "media type detection for images")
    elif "if(mediaKind==='image')" not in text:
        raise SystemExit("media type detection for images: no supported image branch was found.")
    if "else if(m.message_type==='video')" in text:
        text = require_replace(text, "else if(m.message_type==='video')", "else if(mediaKind==='video')", "media type detection for videos")
    elif "else if(mediaKind==='video')" not in text:
        raise SystemExit("media type detection for videos: no supported video branch was found.")
    # Enhance the actual media elements without depending on attribute order
    # or a particular set of classes used by the website renderer.
    def enhance_media_tag(source, tag_name, required_class, extra_attributes, label):
        candidates = list(re.finditer(r"<" + tag_name + r"\b[^>]*>", source, re.I))
        candidates = [match for match in candidates if re.search(
            r"\bclass\s*=\s*(['\"])[^'\"]*\b" + re.escape(required_class) + r"\b[^'\"]*\1",
            match.group(0), re.I
        )]
        if len(candidates) != 1:
            if f'data-joint-media-fallback="1"' in source and (
                tag_name == "img" or 'poster="${esc(posterUrl)}"' in source
            ):
                return source
            raise SystemExit(f"{label}: expected one {required_class} media element, found {len(candidates)}.")
        match = candidates[0]
        tag = match.group(0)
        class_match = re.search(r"\bclass\s*=\s*(['\"])(.*?)\1", tag, re.I)
        if class_match and tag_name == "video":
            classes = class_match.group(2).split()
            if "joint-video-preview" not in classes:
                classes.append("joint-video-preview")
                tag = tag[:class_match.start(2)] + " ".join(classes) + tag[class_match.end(2):]
        for attribute, value in extra_attributes:
            if attribute == "__raw__":
                if not re.search(r"\bposter\s*=", tag, re.I):
                    tag = tag[:-1] + value + ">"
            elif not re.search(r"\b" + re.escape(attribute) + r"\s*=", tag, re.I):
                tag = tag[:-1] + f' {attribute}="{value}">'
        return source[:match.start()] + tag + source[match.end():]

    text = enhance_media_tag(
        text, "video", "jconv-media-video",
        [("data-joint-media-fallback", "1"),
         ("__raw__", ' ${posterUrl?`poster="${esc(posterUrl)}"`:""}')],
        "private chat poster attribute"
    )
    text = enhance_media_tag(
        text, "img", "jconv-media-image",
        [("data-joint-media-fallback", "1")],
        "private chat image loading"
    )
    sticker_pattern = r"else if\(String\(m\.body\|\|''\)\.startsWith\('JOINT_CHAT_STICKER::'\)\)\{try\{.*?\}\}else content="
    sticker_replacement = 'else if(String(m.body||\'\').startsWith(\'JOINT_CHAT_STICKER::\')){try{const sticker=JSON.parse(String(m.body).slice(\'JOINT_CHAT_STICKER::\'.length));const stickerUrl=await androidStickerMediaUrl(sticker),stickerPoster=await androidStickerPosterUrl(sticker);const isVideo=String(sticker.media_type||\'\').startsWith(\'video/\')||/\\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(stickerUrl);content=stickerUrl?(isVideo?`<video class="jconv-sticker-message jconv-media-expandable" data-joint-media-fallback="1" data-chat-media-open="1" data-chat-media-kind="video" src="${esc(stickerUrl)}" ${stickerPoster?`poster="${esc(stickerPoster)}"`:\'\'} autoplay muted loop playsinline webkit-playsinline preload="metadata" role="button" tabindex="0" aria-label="Open animated sticker larger"></video>`:`<img class="jconv-sticker-message jconv-media-expandable" data-joint-media-fallback="1" data-chat-media-open="1" data-chat-media-kind="image" src="${esc(stickerUrl)}" alt="Sticker" loading="eager" decoding="async" role="button" tabindex="0" aria-label="Open sticker larger">`):\'<p>Sticker unavailable. Its saved media URL could not be resolved.</p>\';}catch(error){console.warn(\'JOINT Android saved sticker could not be rendered.\',error);content=\'<p>Sticker unavailable.</p>\';}}else content='
    text, sticker_count = re.subn(sticker_pattern, sticker_replacement, text, count=1, flags=re.S)
    if sticker_count != 1 and "androidStickerMediaUrl(sticker)" not in text:
        raise SystemExit(f"private chat sticker renderer: expected one supported source match, found {sticker_count}.")
    render_complete_anchor = "lastRenderedSignature=signature;"
    if text.count(render_complete_anchor) == 1:
        if "bindAndroidPrivateMediaFallbacks(target);" not in text:
            text = text.replace(
                render_complete_anchor,
                "bindAndroidPrivateMediaFallbacks(target);" + render_complete_anchor,
                1
            )
    elif "bindAndroidPrivateMediaFallbacks(target);" not in text:
        raise SystemExit("private chat media error fallback: expected one render-completion anchor.")
    # Rendering-loop parallelisation is an optional performance enhancement.
    # Different website revisions use different loop shapes; never fail the
    # Android build just because the optional loop optimisation is inapplicable.
    old_nested = "let nested='';for(const child of children)nested+=await renderOne(child,true);"
    new_nested = "const nested=await renderMessagesInChunks(children,child=>renderOne(child,true),6);"
    if old_nested in text:
        text = require_replace(text, old_nested, new_nested, "parallel private chat reply rendering")
    old_roots = "let html='';for(const m of roots)html+=await renderOne(m);"
    new_roots = "const html=await renderMessagesInChunks(roots,m=>renderOne(m),8);"
    if old_roots in text:
        text = require_replace(text, old_roots, new_roots, "bounded parallel private chat message rendering")

    # Fetch the newest 500 records, then reverse them for chronological display.
    # Ascending + limit(500) incorrectly selects the oldest 500 in long conversations.
    # Newest-first history is an optional optimisation. Main-branch chat code
    # may already use a different query shape or already be descending. Adapt
    # only the recognised PostgREST query; never fail packaging because this
    # optional optimisation is not applicable to a newer website revision.
    query_pattern = re.compile(
        r"(?P<start>const\s+r\s*=\s*await\s+client\.from\(['\"]joint_messages['\"]\)"
        r"\.select\(['\"]\*['\"]\)\.eq\(['\"]conversation_id['\"],\s*activeConversationId\)"
        r"\.order\(\s*['\"]created_at['\"]\s*,\s*\{\s*ascending\s*:\s*)"
        r"(?P<direction>true|false)"
        r"(?P<end>\s*\}\)\.limit\(\s*500\s*\)\s*;\s*if\s*\(\s*r\.error\s*\)\s*throw\s+r\.error\s*;"
        r"\s*const\s+rows\s*=\s*(?P<rows>r\.data\s*\|\|\s*\[\]|\(\s*r\.data\s*\|\|\s*\[\]\s*\)\.reverse\(\))"
        r"\s*,\s*ids\s*=\s*rows\.map\(\s*m\s*=>\s*m\.id\s*\)\s*;)",
        re.S,
    )
    query_matches = list(query_pattern.finditer(text))
    if len(query_matches) == 1:
        match = query_matches[0]
        direction = "false"
        rows_expr = "(r.data||[]).reverse()"
        query_end = re.sub(r"\s*const\s+rows\s*=.*$", "", match.group("end"), flags=re.S)
        replacement = (
            match.group("start") + direction + query_end
            + "let rows=" + rows_expr + ";"
            + "let hiddenRows=[];try{hiddenRows=await fetchJointRowsByIds('joint_message_user_deletions','message_id','message_id',rows.map(m=>m.id),[['user_id',user.id]]);}catch(hiddenError){console.warn('JOINT per-user message visibility lookup unavailable; keeping the conversation readable.',hiddenError);}"
            + "const hiddenIds=new Set(hiddenRows.map(item=>String(item.message_id)));"
            + "rows=rows.filter(message=>!hiddenIds.has(String(message.id))&&!hiddenIds.has(String(message.reply_to_message_id||'')));"
            + "const ids=rows.map(m=>m.id);"
        )
        text = text[:match.start()] + replacement + text[match.end():]
    elif len(query_matches) > 1:
        raise SystemExit("newest-first private chat history query: multiple candidate queries found; refusing an ambiguous patch.")
    elif "order('created_at',{ascending:false})" in text or "ascending: false" in text or "ascending:false" in text:
        # The website already has a descending query; leave its established
        # pagination and row-order logic untouched.
        pass
    else:
        print("Android patch note: private-chat history query shape differs; optional newest-first optimisation skipped.")

    # Chunk reaction lookups to avoid oversized PostgREST URLs on conversations
    # with hundreds of messages.
    reaction_pattern = re.compile(
        r"const\s+rr\s*=\s*await\s+client\.from\(['\"]joint_message_reactions['\"]\)"
        r"\.select\(['\"]message_id,user_id,reaction['\"]\)\.in\(['\"]message_id['\"],\s*(ids|visibleIds)\s*\)"
    )
    text, reaction_count = reaction_pattern.subn(
        lambda m: "let rr={data:[],error:null};try{rr.data=await fetchJointRowsByIds('joint_message_reactions','message_id,user_id,reaction','message_id'," + m.group(1) + ");}catch(reactionError){rr.error=reactionError;console.warn('JOINT message reactions could not be loaded:',reactionError);}",
        text
    )
    if reaction_count == 0 and "joint_message_reactions" in text and "fetchJointRowsByIds('joint_message_reactions'" not in text:
        if ".in('message_id',ids)" in text or '.in("message_id",ids)' in text:
            raise SystemExit("private chat reaction lookup: found an unrecognised ID query; refusing an unsafe partial patch.")

    old_refresh_catch = "catch(e){console.error(e);say('Messages could not be refreshed. Check your connection and chat migration.',true);}"
    new_refresh_catch = "catch(e){console.error('JOINT private chat refresh failed:',e);const code=e?.code?(' ['+e.code+']'):'';say('Messages could not be refreshed'+code+'. Check your connection and chat migration.',true);}"
    if old_refresh_catch in text:
        text = require_replace(text, old_refresh_catch, new_refresh_catch, "private chat refresh error reporting")

    old_bind = "$('jconv-sticker-close')?.addEventListener('click',()=>{$('jconv-sticker-panel').hidden=true;});}"
    new_bind = r'''$('jconv-sticker-close')?.addEventListener('click',()=>{$('jconv-sticker-panel').hidden=true;});
    const optionsButton=$('jconv-options-toggle'),optionsMenu=$('jconv-options-menu');
    optionsButton?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(optionsMenu)optionsMenu.hidden=!optionsMenu.hidden;});
    document.addEventListener('click',event=>{if(optionsMenu&&!event.target.closest('.jconv-native-menu'))optionsMenu.hidden=true;});
    $('jconv-delete-conversation')?.addEventListener('click',async()=>{
      if(!activeConversationId||!user?.id)return;
      if(!(await androidConversationConfirm('Remove this conversation from your chat list? This will not delete messages for the other member.')))return;
      const button=$('jconv-delete-conversation');if(button)button.disabled=true;
      try{
        const result=await client.from('joint_conversation_user_state').upsert(
          {conversation_id:activeConversationId,user_id:user.id,is_hidden:true,is_unread:false,updated_at:new Date().toISOString()},
          {onConflict:'conversation_id,user_id'}
        );
        if(result.error)throw result.error;
        location.href='chat.html';
      }catch(error){
        console.error('JOINT Android conversation hide failed.',error);
        say('Could not remove this conversation: '+(error.message||error),true);
        if(button)button.disabled=false;
      }
    });
  }'''
    text = require_replace(text, old_bind, new_bind, "private chat options menu binding")
    # Sticker records have changed shape across website revisions. The Android
    # resolver can derive the bucket and object path from a Supabase Storage URL,
    # so adding duplicate path fields is an optional compatibility enhancement,
    # not a build prerequisite. Enrich only a recognised payload; otherwise keep
    # the website's current payload unchanged.
    old_sticker_payload = "const stickerData={name:item.name,media_url:item.url,media_type:item.type,...(thumbnailPath?{thumbnail_path:thumbnailPath,thumbnail_bucket:'joint-chat-media'}:{})};"
    new_sticker_payload = "const stickerData={name:item.name,media_url:item.url,media_path:folder+'/'+item.name,media_bucket:'joint-saved-stickers',media_is_private:true,media_type:item.type,...(thumbnailPath?{thumbnail_path:thumbnailPath,thumbnail_bucket:'joint-chat-media'}:{})};"
    if old_sticker_payload in text:
        text = require_replace(text, old_sticker_payload, new_sticker_payload, "saved sticker bucket and object path")
    elif "androidStickerMediaUrl(sticker)" in text and (
        "media_url:item.url" in text or "media_url: item.url" in text
    ):
        print("Android patch note: sticker payload shape differs; retaining it because the Android resolver derives Storage bucket/path from media_url.")
    elif "JOINT_CHAT_STICKER::" in text:
        print("Android patch note: sticker payload shape differs; optional bucket/path enrichment skipped.")
    else:
        print("Android patch note: no saved-sticker payload found; sticker payload enrichment skipped.")
    # Add Android touch-compatible JOINT long-press actions to the packaged app.
    bind_anchor = "function bindRenderedMessages(target,reactionsData){"
    if text.count(bind_anchor) != 1:
        raise SystemExit("private chat long-press actions: expected one message binder.")
    if "function bindMessageLongPress(target)" not in text:
        text = text.replace(bind_anchor, ANDROID_LONGPRESS_CODE + "\n  " + bind_anchor, 1)
        text = text.replace(bind_anchor, bind_anchor + "bindMessageLongPress(target);", 1)
    else:
        # The website already has the menu. Add a touch-only fallback for Android
        # WebViews that do not reliably dispatch pointerdown in scrollable panes.
        if "function bindAndroidMessageTouchFallback(target)" not in text:
            text = text.replace(bind_anchor, ANDROID_TOUCH_FALLBACK_CODE + "\n  " + bind_anchor, 1)
        binder_pos = text.find(bind_anchor)
        binder_end = binder_pos + len(bind_anchor)
        binder_tail = text[binder_end:binder_end+500]
        calls = ""
        if "bindMessageLongPress(target);" not in binder_tail:
            calls += "bindMessageLongPress(target);"
        if "bindAndroidMessageTouchFallback(target);" not in binder_tail:
            calls += "bindAndroidMessageTouchFallback(target);"
        if calls:
            text = text[:binder_end] + calls + text[binder_end:]
    path.write_text(MARKER + "\n" + text, encoding="utf-8")


def patch_private_chat_video_viewer(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    viewer_marker = "/* JOINT_ANDROID_CHAT_VIDEO_VIEWER_V7 */"
    if viewer_marker in text:
        return

    # Some current website builds do not expose the legacy viewer functions:
    # media may be opened through the shared viewer module instead. The viewer
    # enhancement is optional, so do not fail the Android build when that
    # legacy block is absent.
    if "function openPrivateChatMediaViewer(" not in text or "function bindPrivateChatMediaViewer(" not in text:
        print("Android patch note: legacy private-chat media viewer block not present; keeping the website viewer implementation.")
        return

    pattern = re.compile(
        r"  function openPrivateChatMediaViewer\(src,kind\)\{.*?"
        r"  function bindPrivateChatMediaViewer\(target\)\{.*?"
        r"  \}\n  function bindRenderedMessages",
        re.S
    )
    replacement = r"""  function openPrivateChatMediaViewer(src,kind,poster=''){
    if(!src)return;
    const overlay=ensurePrivateChatMediaViewer();
    const stage=overlay.querySelector('.jconv-media-viewer-stage');
    stage.replaceChildren();

    if(kind==='video'){
      const video=document.createElement('video');
      video.className='jconv-media-viewer-video';
      video.controls=true;
      video.autoplay=false;
      video.playsInline=true;
      video.preload='auto';
      video.setAttribute('controls','controls');
      video.setAttribute('playsinline','');
      video.setAttribute('webkit-playsinline','');
      if(poster)video.poster=poster;

      // Show the viewer before assigning/loading the source. Android WebView can
      // leave a dynamically-created video stuck on its placeholder when it is
      // loaded while its parent overlay is still display:none.
      stage.appendChild(video);
      overlay.hidden=false;
      document.body.classList.add('jconv-media-viewer-open');
      requestAnimationFrame(()=>{
        if(!video.isConnected)return;
        video.src=src;
        video.load();
      });
      return;
    }

    const img=document.createElement('img');
    img.src=src;
    img.alt='Expanded chat media';
    img.className='jconv-media-viewer-image';
    stage.appendChild(img);
    overlay.hidden=false;
    document.body.classList.add('jconv-media-viewer-open');
  }

  function bindPrivateChatMediaViewer(target){
    target.querySelectorAll('[data-chat-media-open]').forEach(el=>{
      const open=()=>{
        const src=el.currentSrc||el.dataset.chatMediaSrc||el.src;
        openPrivateChatMediaViewer(src,el.dataset.chatMediaKind||'image',el.poster||'');
      };
      el.addEventListener('click',e=>{
        if(el.tagName==='VIDEO'&&el.controls)return;
        e.preventDefault();
        open();
      });
      el.addEventListener('keydown',e=>{
        if((e.key==='Enter'||e.key===' ')&&el.tagName!=='VIDEO'){
          e.preventDefault();
          open();
        }
      });
    });
    target.querySelectorAll('.jconv-video-expand').forEach(button=>{
      button.addEventListener('click',()=>{
        const inlineVideo=button.closest('.jconv-video-wrap')?.querySelector('video');
        const src=inlineVideo?.currentSrc||inlineVideo?.src||button.dataset.chatMediaSrc;
        const poster=inlineVideo?.poster||'';
        if(inlineVideo&&!inlineVideo.paused)inlineVideo.pause();
        openPrivateChatMediaViewer(src,'video',poster);
      });
    });
  }
  function bindRenderedMessages"""
    text, count = pattern.subn(replacement, text, count=1)
    if count == 0:
        # Some website builds have a newer or differently formatted viewer.
        # Keep it intact instead of failing the whole APK build on an optional
        # viewer enhancement.
        print("Android patch note: private-chat media viewer shape differs; keeping the website viewer implementation.")
        text = viewer_marker + "\n" + text
        path.write_text(text, encoding="utf-8")
        return
    if count != 1:
        raise SystemExit(
            f"private chat video viewer: expected one viewer block, found {count}"
        )
    text = viewer_marker + "\n" + text
    path.write_text(text, encoding="utf-8")

def patch_conversation_html(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    previous_html_marker = "<!-- " + PREVIOUS_MARKER + " -->"
    if previous_html_marker in text:
        text = text.replace(previous_html_marker, "<!-- " + MARKER + " -->", 1)
        old_css = ".jconv-media-load-failed{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:min(100%,320px);min-height:88px;padding:14px;border:1px dashed #c9bfd9;border-radius:12px;background:#f5f0fb;color:#665b75;text-align:center;font:500 13px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}"
        new_css = ".jconv-media-load-failed{display:flex;align-items:center;justify-content:center;gap:12px;flex:1 1 100%;box-sizing:border-box;width:100%;min-width:0;min-height:76px;padding:14px;border:1px dashed #c9bfd9;border-radius:12px;background:#f5f0fb;color:#665b75;text-align:center;font:500 13px/1.45 system-ui,sans-serif;overflow-wrap:anywhere;word-break:normal}.jconv-media-retry{flex:0 0 auto;border:0;border-radius:10px;padding:10px 16px;background:#6336c7;color:#fff;font:700 14px system-ui,sans-serif}.jconv-audio-wrap,.jconv-video-wrap{box-sizing:border-box;min-width:0;max-width:100%;width:100%}.jconv-load-older{position:sticky;top:6px;z-index:30;display:block;width:max-content;max-width:calc(100% - 20px);margin:6px auto 12px;padding:7px 13px;border:1px solid #d9c8f4;border-radius:999px;background:#f1e8ff;color:#5930ad;font:700 12px system-ui,sans-serif;box-shadow:0 2px 8px rgba(35,18,58,.10)}.jconv-older-loader{position:sticky;top:5px;z-index:35;width:max-content;max-width:calc(100% - 24px);margin:7px auto;padding:8px 14px;border:1px solid #ddcef5;border-radius:999px;background:rgba(244,235,255,.97);color:#5630ad;box-shadow:0 3px 12px rgba(45,24,75,.13);display:flex;align-items:center;justify-content:center;gap:9px;font:700 12px/1.2 system-ui,sans-serif}.jconv-older-loader[hidden]{display:none!important}.jconv-older-dots{display:inline-flex;align-items:center;gap:4px;height:12px}.jconv-older-dots i{display:block;width:6px;height:6px;border-radius:50%;background:#6336c7;animation:jconv-older-dot-bounce .85s infinite ease-in-out}.jconv-older-dots i:nth-child(2){animation-delay:.14s}.jconv-older-dots i:nth-child(3){animation-delay:.28s}.jconv-older-loader:not(.is-loading) .jconv-older-dots i{animation:none;opacity:.45}.jconv-older-loader.is-error{border-color:#e5b9c0;color:#9b2638}.jconv-older-loader.is-error .jconv-older-dots i{background:#9b2638;animation:none}@keyframes jconv-older-dot-bounce{0%,60%,100%{transform:translateY(0);opacity:.55}30%{transform:translateY(-4px);opacity:1}}"
        if old_css in text:
            text = require_replace(text, old_css, new_css, "private chat media fallback and load-more layout")
        elif ".jconv-load-older{position:sticky" not in text:
            raise SystemExit("conversation CSS: expected the V10 media fallback style.")
        path.write_text(text, encoding="utf-8")
        return
    # Repair assets produced by the earlier faulty patch, which wrote a JS-style
    # comment at byte zero of an HTML document where it was rendered as text.
    raw_marker = MARKER + "\n"
    if text.startswith(raw_marker):
        text = "<!-- " + MARKER + " -->\n" + text[len(raw_marker):]
        path.write_text(text, encoding="utf-8")
        return
    if "<!-- " + MARKER + " -->" in text:
        return
    old_head = '<div class="jconv-head"><div id="jconv-avatar" class="jconv-avatar">J</div><div><strong id="jconv-name">Loading…</strong><div id="jconv-subtitle" class="muted">Private conversation</div></div></div>'
    new_head = '''<div class="jconv-head"><div id="jconv-avatar" class="jconv-avatar">J</div><div><strong id="jconv-name">Loading…</strong><div id="jconv-subtitle" class="muted">Private conversation</div></div><div class="jconv-native-menu"><button type="button" id="jconv-options-toggle" aria-label="Conversation options" aria-expanded="false">···</button><div id="jconv-options-menu" hidden><button type="button" id="jconv-delete-conversation">Remove conversation</button></div></div></div>'''
    text = require_replace(text, old_head, new_head, "conversation header options menu")
    style = r'''
<style id="joint-android-message-hold-menu">
.jconv-hold-menu{position:fixed;z-index:1000002;display:flex;flex-direction:column;gap:9px;width:max-content;max-width:calc(100vw - 24px);padding:11px 12px;background:#fff;border:1px solid #e9def7;border-radius:22px;box-shadow:0 12px 34px rgba(35,18,58,.22);box-sizing:border-box;color:#24163a;visibility:visible;animation:jconv-hold-in .14s ease-out}
.jconv-hold-reactions{display:flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}
.jconv-hold-emoji{display:grid;place-items:center;width:42px;height:42px;flex:0 0 42px;border:0;border-radius:50%;background:#f4edff;color:#35204e;font-size:25px;font-weight:900;line-height:1;cursor:pointer;transition:transform .12s ease,background .12s ease}
.jconv-hold-emoji:active{transform:scale(1.16);background:#e6d5ff}
.jconv-hold-divider{height:1px;background:#eee7f6;margin:0 2px}
.jconv-hold-delete{display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;border:0;border-radius:12px;background:#fff4f5;color:#b42336;text-align:left;font-family:inherit;font-size:15px;font-weight:800;line-height:1.2;cursor:pointer}
.jconv-hold-delete span{font-size:23px;font-weight:900}
.jconv-hold-delete:disabled,.jconv-hold-emoji:disabled{opacity:.55;cursor:wait}
@keyframes jconv-hold-in{from{opacity:0;transform:translateY(5px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
@media(max-width:520px){.jconv-hold-menu{padding:9px 10px;border-radius:20px}.jconv-hold-emoji{width:39px;height:39px;flex-basis:39px;font-size:24px;gap:3px}}
@media(prefers-reduced-motion:reduce){.jconv-hold-menu,.jconv-hold-emoji{animation:none;transition:none}}
</style>

<style id="joint-android-conversation-menu">
.jconv-native-menu{position:relative;margin-left:auto;flex:0 0 auto}
#jconv-options-toggle{min-width:42px;min-height:42px;border:0;border-radius:12px;background:transparent;color:var(--text,#24202b);font-size:27px;line-height:1;cursor:pointer}
#jconv-options-menu{position:absolute;right:0;top:calc(100% + 5px);z-index:1000;min-width:190px;padding:7px;border:1px solid var(--line,#e5e0ed);border-radius:12px;background:#fff;box-shadow:0 8px 28px rgba(30,20,50,.16)}
#jconv-options-menu[hidden]{display:none!important}
#jconv-options-menu button{display:block;width:100%;padding:12px;border:0;border-radius:8px;background:transparent;color:#9d263b;text-align:left;font:600 14px system-ui;cursor:pointer}
#jconv-options-menu button:active{background:#f4effb}
.jconv-media-load-failed{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:min(100%,320px);min-height:88px;padding:14px;border:1px dashed #c9bfd9;border-radius:12px;background:#f5f0fb;color:#665b75;text-align:center;font:500 13px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}
.jconv-sticker-message{width:clamp(88px,24vw,112px)!important;height:clamp(88px,24vw,112px)!important;min-width:0!important;min-height:0!important;max-width:112px!important;max-height:112px!important;object-fit:contain!important;object-position:center!important}
#jconv-android-confirm[hidden]{display:none!important}
#jconv-android-confirm{position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:22px;background:rgba(20,14,30,.58)}
#jconv-android-confirm .jconv-android-confirm-card{width:min(100%,390px);padding:22px;border-radius:18px;background:#fff;box-shadow:0 18px 55px rgba(0,0,0,.25);color:#211b2b}
#jconv-android-confirm h3{margin:0 0 12px;font-size:19px}
#jconv-android-confirm p{margin:0;line-height:1.5;color:#514b5a}
#jconv-android-confirm .jconv-android-confirm-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:22px}
#jconv-android-confirm button{min-height:42px;padding:9px 17px;border:0;border-radius:10px;font:600 14px system-ui;cursor:pointer}
#jconv-android-confirm-no{background:#f0eafb;color:#5930ad}
#jconv-android-confirm-yes{background:#6336c7;color:#fff}
</style>
'''
    text = require_replace(text, "</head>", style + "\n</head>", "conversation menu styles")
    modal = '''<div id="jconv-android-confirm" hidden role="presentation"><div class="jconv-android-confirm-card" role="dialog" aria-modal="true" aria-labelledby="jconv-android-confirm-title"><h3 id="jconv-android-confirm-title">JOINT confirmation</h3><p id="jconv-android-confirm-message"></p><div class="jconv-android-confirm-actions"><button type="button" id="jconv-android-confirm-no">Cancel</button><button type="button" id="jconv-android-confirm-yes">Remove</button></div></div></div>'''
    text = require_replace(text, "</body>", modal + "\n</body>", "JOINT in-app confirmation dialog")
    # HTML comments are not rendered as text. Keep the idempotency marker invisible.
    path.write_text("<!-- " + MARKER + " -->\n" + text, encoding="utf-8")

def patch_meeting_live(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if MARKER in text:
        return
    # Newer JOINT meeting-live.js already uses the queued attachment pipeline,
    # generates local video posters, stores poster metadata and renders posters.
    # The legacy direct-upload patch below targets an older sendFile() body;
    # trying to force that old shape into the new pipeline breaks Android builds.
    if ("queueRoomAttachment({kind,file,posterBlob,posterUrl,url:imageUrl})" in text and
        "JOINT_MEETING_THUMBNAIL::" in text and "joint-video-preview" in text):
        path.write_text(MARKER + "\n" + text, encoding="utf-8")
        return
    helper = r'''  async function createMeetingVideoThumbnail(file){
    let objectUrl='';
    try{
      objectUrl=URL.createObjectURL(file);
      return await new Promise(resolve=>{
        const video=document.createElement('video');
        let settled=false,capturing=false;
        const timer=setTimeout(()=>finish(null),15000);
        const finish=value=>{
          if(settled)return;
          settled=true;clearTimeout(timer);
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
          }catch(error){capturing=false;console.warn('JOINT Android thumbnail frame capture failed.',error);}
        };
        video.muted=true;video.defaultMuted=true;video.playsInline=true;video.setAttribute('playsinline','');video.setAttribute('webkit-playsinline','');video.preload='auto';
        ['loadeddata','canplay','seeked','timeupdate'].forEach(eventName=>video.addEventListener(eventName,capture));
        video.addEventListener('error',()=>finish(null),{once:true});
        video.addEventListener('loadedmetadata',()=>{
          try{
            if(Number.isFinite(video.duration)&&video.duration>0){
              video.currentTime=Math.min(0.35,Math.max(0.05,video.duration*0.04));
            }
          }catch(_){}
          // Muted playback prompts Android WebView to decode a real frame;
          // seeking alone is not reliable on some device/codec combinations.
          const playback=video.play();
          if(playback&&typeof playback.catch==='function')playback.catch(()=>{});
          if(typeof video.requestVideoFrameCallback==='function'){
            video.requestVideoFrameCallback(()=>capture());
          }
          setTimeout(capture,500);
        },{once:true});
        video.src=objectUrl;video.load();
      });
    }catch(error){
      console.warn('JOINT Android meeting thumbnail generation failed.',error);
      return null;
    }finally{
      if(objectUrl)URL.revokeObjectURL(objectUrl);
    }
  }

'''

    if "async function createMeetingVideoThumbnail(file)" not in text:
        text = require_replace(text, "  async function sendFile(file,replyToId=null){", helper + "  async function sendFile(file,replyToId=null){", "meeting thumbnail helper")
    if "let uploadedPath=null,uploadedThumbnailPath=null;" not in text:
        old_start = '''    let uploadedPath=null;
    try{'''
        new_start = '''    let uploadedPath=null,uploadedThumbnailPath=null;
    try{'''
        text = require_replace(text, old_start, new_start, "meeting thumbnail cleanup tracking")
    old_upload = '''      if(up.error)throw up.error;uploadedPath=path;
      const type=file.type.startsWith('image/')?'image':'video';
      const payload={meeting_id:meetingId,user_id:user.id,display_name:profile.display_name||user.email?.split('@')[0]||'JOINT member',message_type:type,media_path:path,body:file.name};if(replyToId)payload.reply_to_message_id=replyToId;
'''
    new_upload = r'''      if(up.error)throw up.error;uploadedPath=path;
      const type=file.type.startsWith('image/')?'image':'video';
      if(type==='video'){
        const thumbnailBlob=await createMeetingVideoThumbnail(file);
        if(thumbnailBlob){
          const candidate=path.replace(/(\.[^./]+)?$/,'-thumbnail.jpg');
          try{
            const thumbnailUpload=await db.storage.from('joint-meeting-media').upload(candidate,thumbnailBlob,{contentType:'image/jpeg',upsert:false,cacheControl:'3600'});
            if(!thumbnailUpload.error)uploadedThumbnailPath=candidate;
            else console.warn('JOINT Android meeting thumbnail upload failed; original video will still be shared.',thumbnailUpload.error);
          }catch(thumbnailError){
            console.warn('JOINT Android meeting thumbnail upload failed; original video will still be shared.',thumbnailError);
          }
        }
      }
      const messageBody=[file.name||'Video',uploadedThumbnailPath?'JOINT_MEETING_THUMBNAIL::'+uploadedThumbnailPath:''].filter(Boolean).join('\n');
      const payload={meeting_id:meetingId,user_id:user.id,display_name:profile.display_name||user.email?.split('@')[0]||'JOINT member',message_type:type,media_path:path,body:messageBody};if(replyToId)payload.reply_to_message_id=replyToId;
'''
    if "uploadedThumbnailPath?'JOINT_MEETING_THUMBNAIL::'+uploadedThumbnailPath" not in text:
        text = require_replace(text, old_upload, new_upload, "meeting upload thumbnail metadata")
    if "const cleanupPaths=[uploadedPath,uploadedThumbnailPath].filter(Boolean)" not in text:
        old_catch = "}catch(e){if(uploadedPath){try{await db.storage.from('joint-meeting-media').remove([uploadedPath]);}catch(_){}}console.error('JOINT room media upload failed',e);"
        new_catch = "}catch(e){const cleanupPaths=[uploadedPath,uploadedThumbnailPath].filter(Boolean);if(cleanupPaths.length){try{await db.storage.from('joint-meeting-media').remove(cleanupPaths);}catch(_){}}console.error('JOINT room media upload failed',e);"
        text = require_replace(text, old_catch, new_catch, "meeting upload cleanup")
    if "let posterUrl=" not in text:
        old_sign = "if(!url&&m.media_url)url=m.media_url;\n        if(m.message_type==='image')"
        new_sign = r'''if(!url&&m.media_url)url=m.media_url;
        let posterUrl='';
        if(m.message_type==='video'){
          const marker='JOINT_MEETING_THUMBNAIL::';
          const markerLine=String(m.body||'').split(/\r?\n/).find(value=>value.startsWith(marker));
          const thumbnailPath=markerLine?markerLine.slice(marker.length).trim():'';
          if(thumbnailPath){
            try{
              const thumbnail=await db.storage.from('joint-meeting-media').createSignedUrl(thumbnailPath,3600);
              if(!thumbnail.error)posterUrl=thumbnail.data?.signedUrl||'';
              else console.warn('JOINT Android meeting thumbnail URL failed.',thumbnail.error);
            }catch(thumbnailError){console.warn('JOINT Android meeting thumbnail URL failed.',thumbnailError);}
          }
        }
        if(m.message_type==='image')'''
        text = require_replace(text, old_sign, new_sign, "meeting thumbnail signing")
    # Match the actual video element inside the meeting video renderer rather
    # than relying on one exact attribute order. The website may already have
    # joint-video-preview (the class required by joint-video-thumbnails.js),
    # controls, or browser-specific attributes.
    video_branch = re.compile(
        r"(else\s+if\s*\(\s*m\.message_type\s*===\s*['\"]video['\"]\s*\)\s*content\s*=\s*url\s*\?\s*`)(.*?)(`\s*:\s*`)",
        re.DOTALL,
    )
    branch_matches = list(video_branch.finditer(text))
    if len(branch_matches) != 1:
        raise SystemExit(
            f"meeting video poster: expected one video-renderer branch, found {len(branch_matches)}. "
            "Refusing to build a partial patch."
        )
    match = branch_matches[0]
    markup = match.group(2)
    video_tag = re.search(r"<video\b[^>]*>", markup, re.IGNORECASE)
    if not video_tag:
        raise SystemExit("meeting video poster: video renderer contains no video element. Refusing to build a partial patch.")
    tag = video_tag.group(0)
    # The thumbnail helper only enhances video.joint-video-preview. Preserve
    # existing classes and add the required class if it is not already present.
    class_match = re.search(r"\bclass\s*=\s*(['\"])(.*?)\1", tag, re.IGNORECASE)
    if class_match:
        classes = class_match.group(2).split()
        if "joint-video-preview" not in classes:
            updated_class = " ".join(classes + ["joint-video-preview"])
            tag = tag[:class_match.start(2)] + updated_class + tag[class_match.end(2):]
    else:
        tag = tag.replace("<video", '<video class="joint-video-preview"', 1)
    if not re.search(r"\bposter\s*=", tag, re.IGNORECASE):
        tag = tag[:-1] + ' ${posterUrl?`poster="${esc(posterUrl)}"`:""}>'
    updated_markup = markup[:video_tag.start()] + tag + markup[video_tag.end():]
    text = text[:match.start(2)] + updated_markup + text[match.end(2):]
    old_body = '''if(m.body&&m.body!=='Voice note'&&m.message_type!=='audio')content+=`<p class="muted">${esc(m.body)}</p>`;'''
    new_body = r'''const visibleBody=String(m.body||'').split(/\r?\n/).filter(line=>!line.startsWith('JOINT_MEETING_THUMBNAIL::')).join('\n');if(visibleBody&&visibleBody!=='Voice note'&&m.message_type!=='audio')content+=`<p class="muted">${esc(visibleBody)}</p>`;'''
    if "visibleBody=visibleBody.split" not in text and "JOINT_MEETING_THUMBNAIL::" not in text:
        text = require_replace(text, old_body, new_body, "meeting thumbnail marker display")
    path.write_text(MARKER + "\n" + text, encoding="utf-8")

def patch_video_thumbnails(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if MARKER in text:
        return
    old = '''  function enhance(video) {
    if (!(video instanceof HTMLVideoElement) || video.dataset.jointChatVideoReady === '1') return;
    video.dataset.jointChatVideoReady = '1';
'''
    new = r'''  function captureAndroidPoster(video){
    if(video.poster||video.dataset.jointAndroidPoster==='pending'||video.dataset.jointAndroidPoster==='done')return;
    video.dataset.jointAndroidPoster='pending';
    const capture=()=>{
      if(video.poster||!video.videoWidth||!video.videoHeight)return;
      try{
        const scale=Math.min(1,640/video.videoWidth,360/video.videoHeight);
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
        canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
        const context=canvas.getContext('2d');
        if(!context)throw new Error('Canvas unavailable');
        context.drawImage(video,0,0,canvas.width,canvas.height);
        video.poster=canvas.toDataURL('image/jpeg',0.82);
        video.dataset.jointAndroidPoster='done';
      }catch(error){
        video.dataset.jointAndroidPoster='unavailable';
      }
    };
    video.addEventListener('loadeddata',capture,{once:true});
    video.addEventListener('seeked',capture,{once:true});
    video.addEventListener('loadedmetadata',()=>{
      if(!video.poster&&Number.isFinite(video.duration)&&video.duration>0){
        try{video.currentTime=Math.min(0.12,video.duration/20);}catch(_){}
      }
    },{once:true});
    if(video.readyState>=2)capture();
  }

  function watchAndroidMediaErrors(video){
    const report=()=>{
      if(!video.error)return;
      const code=video.error.code||0;
      const reasons={1:'Playback was interrupted',2:'Network or signed-media request failed',3:'Video decoding failed',4:'Video format or source is unsupported'};
      const frame=video.closest('.joint-video-frame')||video.parentElement;
      if(!frame)return;
      let note=frame.querySelector('.joint-video-android-error');
      if(!note){
        note=document.createElement('div');
        note.className='joint-video-android-error';
        note.style.cssText='position:absolute;left:8px;right:8px;top:8px;z-index:6;padding:7px 9px;border-radius:8px;background:rgba(130,20,35,.88);color:#fff;font:11px/1.35 system-ui,sans-serif;overflow-wrap:anywhere;pointer-events:none';
        frame.appendChild(note);
      }
      note.textContent='Android video error '+code+': '+(reasons[code]||'Media could not be loaded')+'.';
    };
    video.addEventListener('error',report);
    video.addEventListener('loadedmetadata',()=>{
      const frame=video.closest('.joint-video-frame')||video.parentElement;
      frame?.querySelector('.joint-video-android-error')?.remove();
    });
  }

  function enhance(video) {
    if (!(video instanceof HTMLVideoElement) || video.dataset.jointChatVideoReady === '1') return;
    video.dataset.jointChatVideoReady = '1';
    captureAndroidPoster(video);
    watchAndroidMediaErrors(video);
'''
    text = require_replace(text, old, new, "video poster fallback")
    path.write_text(MARKER + "\n" + text, encoding="utf-8")


def restore_website_social_video_layout(assets: Path) -> None:
    """Remove legacy Android-only social-video overrides from home/member pages.

    The website's index.html, member-profile.html, and shared video controller
    already contain the working layout. Android must package those files as-is;
    older patch versions injected competing positioning and loading overlays.
    This cleanup intentionally never touches profile.html.
    """
    targets = ("index.html", "member-profile.html")
    patterns = (
        re.compile(r"\s*<style\b(?=[^>]*\bid=[\"']joint-android-social-video-layout-v[123][\"'])[^>]*>.*?</style>\s*", re.I | re.S),
        re.compile(r"\s*<script\b(?=[^>]*\bid=[\"']joint-android-video-wait-v[12][\"'])[^>]*>.*?</script>\s*", re.I | re.S),
    )
    for name in targets:
        path = assets / name
        if not path.is_file():
            raise SystemExit(f"Social video layout cleanup: required asset {name} is missing.")
        text = path.read_text(encoding="utf-8")
        original = text
        for pattern in patterns:
            text = pattern.sub("\n", text)
        if text != original:
            path.write_text(text, encoding="utf-8")



def patch_android_home_member_control_spacing(assets: Path) -> None:
    """Separate playback controls from the in-video engagement row on Android.

    Keep the website's media DOM and engagement overlay intact. Only lift the
    play/pause and mute bar above the existing action row on the home feed and
    member profiles. The personal profile is deliberately not modified.
    """
    style = r'''<style id="joint-android-home-member-control-spacing-v1">
/* Android WebView: keep playback controls clearly above the bottom action row. */
.home-media-stage .joint-video-player .joint-video-controls {
  bottom: calc(78px + env(safe-area-inset-bottom, 0px)) !important;
  z-index: 50 !important;
}
.mp-own-media-stage .joint-video-player .joint-video-controls {
  bottom: calc(78px + env(safe-area-inset-bottom, 0px)) !important;
  z-index: 50 !important;
}
</style>
'''
    for name in ("index.html", "member-profile.html"):
        path = assets / name
        if not path.is_file():
            raise SystemExit(f"Home/member video control spacing: required asset {name} is missing.")
        text = path.read_text(encoding="utf-8")
        marker = 'id="joint-android-home-member-control-spacing-v1"'
        if marker in text:
            pattern = re.compile(r"<style\b(?=[^>]*\bid=['\"]joint-android-home-member-control-spacing-v1['\"])[^>]*>.*?</style>", re.I | re.S)
            updated, count = pattern.subn(style.strip(), text, count=1)
            if count != 1:
                raise SystemExit(f"Home/member video control spacing: could not safely update {name}.")
            text = updated
        else:
            if "</body>" not in text:
                raise SystemExit(f"Home/member video control spacing: {name} has no </body> anchor.")
            text = text.replace("</body>", style + "\n</body>", 1)
        path.write_text(text, encoding="utf-8")


def patch_android_social_video_loading(assets: Path) -> None:
    'Add per-video loading dots and bounded ahead-of-scroll preloading.'
    controller = assets / "joint-post-video-controls.js"
    if not controller.is_file():
        raise SystemExit("Social video loading: joint-post-video-controls.js is missing.")
    js = controller.read_text(encoding="utf-8")
    marker = "/* JOINT_ANDROID_SOCIAL_VIDEO_LOADING_V1 */"
    if marker not in js:
        addition = r'''
/* JOINT_ANDROID_SOCIAL_VIDEO_LOADING_V1 */
(()=>{'use strict';
 if(window.__jointAndroidSocialVideoLoadingV1)return;
 window.__jointAndroidSocialVideoLoadingV1=true;
 const style=document.createElement('style');
 style.id='joint-android-social-video-loading-style';
 style.textContent=`
 .joint-video-player.joint-video-loading{position:relative!important;aspect-ratio:9/16!important;min-height:min(70vh,520px)!important;background:#09070d!important;overflow:hidden!important}
 .joint-video-player.joint-video-loading>video{opacity:0!important;transition:opacity .18s ease}
 .joint-video-player.joint-video-has-frame>video{opacity:1!important;transition:opacity .18s ease}
 .joint-video-loading-dots{position:absolute!important;inset:0!important;z-index:90!important;display:flex!important;align-items:center!important;justify-content:center!important;gap:8px!important;background:rgba(9,7,13,.18)!important;pointer-events:none!important}
 .joint-video-loading-dots[hidden]{display:none!important}
 .joint-video-loading-dots span{display:block!important;width:9px!important;height:9px!important;border-radius:50%!important;background:#a982ff!important;box-shadow:0 0 12px rgba(169,130,255,.5)!important;animation:jointAndroidVideoDot .72s ease-in-out infinite alternate!important}
 .joint-video-loading-dots span:nth-child(2){animation-delay:.16s!important}
 .joint-video-loading-dots span:nth-child(3){animation-delay:.32s!important}
 .joint-video-player.joint-video-buffering .joint-video-loading-dots{background:rgba(9,7,13,.28)!important}
 .joint-video-player.joint-video-error .joint-video-loading-dots{background:rgba(9,7,13,.82)!important;color:#fff!important;font:600 13px system-ui,sans-serif!important}
 @keyframes jointAndroidVideoDot{from{opacity:.35;transform:translateY(0) scale(.78)}to{opacity:1;transform:translateY(-5px) scale(1.12)}}
 @media(prefers-reduced-motion:reduce){.joint-video-loading-dots span{animation:none!important;opacity:1!important}}
 `;
 document.head.appendChild(style);
 const isTarget=v=>!!(v&&v.closest&&v.closest('.home-media-stage,.mp-own-media-stage,.joint-own-media-stage'))
   &&!v.closest('.joint-gift-comment-card,.joint-comment-sticker-wrap,.joint-comment-sticker-draft,.joint-sticker-preview-overlay,.joint-post-preview-content');
 const queue=[],queued=new WeakSet(),active=new Set();let pumpScheduled=false;
 function pump(){pumpScheduled=false;while(active.size<2&&queue.length){const v=queue.shift();if(!v||!v.isConnected||v.readyState>=2)continue;active.add(v);let done=false;const finish=()=>{if(done)return;done=true;active.delete(v);v.removeEventListener('loadeddata',finish);v.removeEventListener('error',finish);pump()};v.addEventListener('loadeddata',finish,{once:true});v.addEventListener('error',finish,{once:true});try{v.preload='auto';v.load()}catch(_){finish()}setTimeout(finish,18000)}}
 function queuePreload(v){if(!isTarget(v)||queued.has(v)||v.readyState>=2)return;queued.add(v);queue.push(v);if(!pumpScheduled){pumpScheduled=true;requestAnimationFrame(pump)}}
 const preloadObserver=('IntersectionObserver'in window)?new IntersectionObserver(entries=>{
   entries.filter(e=>e.isIntersecting).sort((a,b)=>Math.abs(a.boundingClientRect.top)-Math.abs(b.boundingClientRect.top)).forEach(e=>queuePreload(e.target));
 },{rootMargin:'180% 0px',threshold:0}):null;
 function attach(v){
  if(!(v instanceof HTMLVideoElement)||!isTarget(v)||v.dataset.jointAndroidLoadingUi==='1')return;
  const player=v.closest('.joint-video-player');if(!player)return;
  v.dataset.jointAndroidLoadingUi='1';
  try{v.preload='none'}catch(_){}
  let loader=player.querySelector(':scope > .joint-video-loading-dots');
  if(!loader){loader=document.createElement('div');loader.className='joint-video-loading-dots';loader.setAttribute('role','status');loader.setAttribute('aria-label','Loading video');loader.innerHTML='<span></span><span></span><span></span>';player.appendChild(loader)}
  const show=()=>{if(!v.dataset.jointAndroidHasFrame){player.classList.add('joint-video-loading')}else{player.classList.add('joint-video-buffering')}loader.hidden=false;player.classList.remove('joint-video-error')};
  const hide=()=>{v.dataset.jointAndroidHasFrame='1';player.classList.remove('joint-video-loading','joint-video-buffering','joint-video-error');player.classList.add('joint-video-has-frame');loader.hidden=true};
  const size=()=>{if(v.videoWidth>0&&v.videoHeight>0){player.style.setProperty('aspect-ratio',v.videoWidth+'/'+v.videoHeight,'important');player.style.setProperty('min-height','0','important')}};
  show();
  v.addEventListener('loadedmetadata',size);v.addEventListener('loadeddata',()=>{size();hide()},{once:true});
  v.addEventListener('canplay',()=>{size();hide()});v.addEventListener('playing',hide);
  v.addEventListener('waiting',show);v.addEventListener('stalled',show);
  v.addEventListener('error',()=>{player.classList.add('joint-video-error');loader.hidden=false;loader.textContent='Video unavailable';},{once:true});
  if(v.readyState>=2){size();hide()}else if(!v.dataset.jointAndroidPreloadObserved){v.dataset.jointAndroidPreloadObserved='1';if(preloadObserver)preloadObserver.observe(v);else queuePreload(v)}
 }
 function scan(root=document){if(root instanceof HTMLVideoElement)attach(root);root.querySelectorAll?.('video').forEach(attach)}
 function start(){scan();new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)scan(n)}))).observe(document.documentElement,{childList:true,subtree:true});}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
'''
        js += addition
        controller.write_text(js, encoding="utf-8")

    # Home feed currently creates each rendered video with preload=auto and also
    # starts detached auto-preloads for a large batch. Keep the detached helper
    # for images only; the shared observer now preloads nearby rendered videos.
    home = assets / "index.html"
    if not home.is_file():
        raise SystemExit("Social video loading: index.html is missing.")
    text = home.read_text(encoding="utf-8")
    add_media_pattern = re.compile(r'(function addMedia\(p,card\)\{.*?v\.preload=)"auto"', re.S)
    if 'function addMedia(p,card)' in text and 'v.preload="auto"' in text:
        text, count = add_media_pattern.subn(r'\1"metadata"', text, count=1)
        if count != 1:
            raise SystemExit("Social video loading: could not safely change home-feed video preload mode.")
    elif 'function addMedia(p,card)' not in text:
        raise SystemExit("Social video loading: home-feed media renderer was not found.")
    # Detached home-feed preloader previously fetched many full videos before
    # their cards were near the viewport. Keep this helper for images only.
    preload_start = text.find("function preloadHomeMedia(posts)")
    preload_end = text.find("\n function saveHomeFeedState", preload_start)
    if preload_start < 0 or preload_end < 0:
        raise SystemExit("Social video loading: could not locate the complete home media preloader.")
    image_only_preloader = '''function preloadHomeMedia(posts){const queue=[];(posts||[]).forEach(post=>{const items=Array.isArray(post.mediaItems)&&post.mediaItems.length?post.mediaItems:[{url:post.mediaUrl,type:post.mediaType}];items.forEach(item=>{const source=url(item&&item.url),type=String(item.type||post.mediaType||"").toLowerCase();if(!source||type==="video"||homePreloadCache.has(source))return;homePreloadCache.add(source);queue.push(source);});});let active=0,index=0;const pump=()=>{while(active<4&&index<queue.length){const source=queue[index++];active++;const media=new Image();media.decoding="async";media.onload=media.onerror=()=>{active--;pump();};media.src=source;homePreloadElements.push(media);}};pump();}'''
    text = text[:preload_start] + image_only_preloader + text[preload_end:]
    home.write_text(text, encoding="utf-8")

    # Member and personal profile code used to hold the entire stage until every
    # video reached canplay, forcing all clips to load at once. Delegate readiness
    # and the loading UI to the shared per-video controller instead.
    replacement = '''function jointHoldVideoStageUntilReady(stage, videos) {
  if (!stage) return;
  Array.from(videos || []).filter(video => video && video.tagName === 'VIDEO').forEach(video => {
    video.dataset.jointSocialPostVideo = '1';
    video.preload = 'none';
  });
}'''
    for name in ("social.js", "member-profile.js"):
        path = assets / name
        if not path.is_file():
            raise SystemExit(f"Social video loading: {name} is missing.")
        source = path.read_text(encoding="utf-8")
        pattern = re.compile(r"function jointHoldVideoStageUntilReady\(stage, videos\) \{.*?\n\}", re.S)
        updated, count = pattern.subn(replacement, source, count=1)
        if count != 1:
            raise SystemExit(f"Social video loading: could not safely update loading helper in {name}.")
        path.write_text(updated, encoding="utf-8")



ANDROID_PROFILE_AND_ACTIVITY_POSTER_V20 = "/* JOINT_ANDROID_PROFILE_AND_ACTIVITY_POSTER_V20 */"

def patch_android_profile_and_activity_poster(assets: Path) -> None:
    """Android-only fix: repair profile script injection and give lesson videos an initial frame."""
    social = assets / "social.js"
    profile = assets / "profile.html"
    learning = assets / "classes-learning-backend.js"
    for path in (social, profile, learning):
        if not path.is_file():
            raise SystemExit(f"Android profile/activity poster patch: required asset {path.name} is missing.")

    js = social.read_text(encoding="utf-8")
    old_marker = "/* JOINT_ANDROID_PROFILE_POSTS_AND_THUMBNAILS_V19 */"
    if old_marker in js:
        start = js.find(old_marker)
        end = js.find("})();", start)
        if end >= 0:
            js = js[:start] + js[end + 4:]
            js = re.sub(r"\\n;?\s*$", "", js)
        social.write_text(js, encoding="utf-8")

    html = profile.read_text(encoding="utf-8")
    html = html.replace("\\n", "", 1) if html.startswith("\\n") else html
    prior_style = re.compile(r"<style id=['\"]joint-android-personal-post-full-text-v19['\"]>.*?</style>", re.I | re.S)
    html = prior_style.sub("", html)
    if html.startswith("\\n"):
        html = html[2:]
    if ANDROID_PROFILE_AND_ACTIVITY_POSTER_V20 not in html:
        css = """<style id="joint-android-profile-post-full-text-v20">
#joint-own-posts,.joint-own-media-stage{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow:visible!important}
#joint-own-posts .joint-user-post{display:block!important;height:auto!important;max-height:none!important;overflow:visible!important}
#joint-own-posts .joint-user-post>p{display:block!important;visibility:visible!important;white-space:pre-wrap!important;overflow:visible!important;overflow-wrap:anywhere!important;word-break:break-word!important;text-overflow:clip!important;-webkit-line-clamp:unset!important;line-clamp:unset!important;max-height:none!important;height:auto!important}
</style>
"""
        if "</head>" not in html:
            raise SystemExit("Android profile full-text patch: profile.html has no </head> anchor.")
        html = html.replace("</head>", css + "</head>", 1)
    profile.write_text(html, encoding="utf-8")

    if ANDROID_PROFILE_AND_ACTIVITY_POSTER_V20 not in js:
        js_addition = r'''/* JOINT_ANDROID_PROFILE_AND_ACTIVITY_POSTER_V20 */
(()=>{'use strict';
 if(window.__jointAndroidProfileAndActivityPosterV20)return;
 window.__jointAndroidProfileAndActivityPosterV20=true;
 const style=document.createElement('style');
 style.id='joint-android-profile-post-full-text-v20';
 style.textContent='#joint-own-posts .joint-user-post>p{white-space:pre-wrap!important;overflow-wrap:anywhere!important;max-height:none!important;height:auto!important;display:block!important;-webkit-line-clamp:unset!important;line-clamp:unset!important}';
 document.head.appendChild(style);
})();
'''
        social.write_text(js + "\n" + js_addition, encoding="utf-8")

    backend = learning.read_text(encoding="utf-8")
    if ANDROID_PROFILE_AND_ACTIVITY_POSTER_V20 not in backend:
        poster_addition = r'''/* JOINT_ANDROID_PROFILE_AND_ACTIVITY_POSTER_V20 */
(()=>{'use strict';
 if(window.__jointAndroidLessonVideoPosterV20)return;
 window.__jointAndroidLessonVideoPosterV20=true;
 const seen=new WeakSet();
 function enhance(video){
   if(!(video instanceof HTMLVideoElement)||seen.has(video))return;
   const wrap=video.closest('.joint-lesson-video-player');
   if(!wrap)return;
   seen.add(video);
   if(video.poster)return;
   video.preload='auto';
   const capture=()=>{
     if(video.poster||!video.videoWidth||!video.videoHeight)return;
     try{
       const canvas=document.createElement('canvas');
       const scale=Math.min(1,720/video.videoWidth,405/video.videoHeight);
       canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
       canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
       const ctx=canvas.getContext('2d');if(!ctx)return;
       ctx.drawImage(video,0,0,canvas.width,canvas.height);
       video.poster=canvas.toDataURL('image/jpeg',.82);
       video.dataset.jointAndroidPosterReady='1';
       video.style.backgroundImage='none';
     }catch(error){console.warn('JOINT Android lesson thumbnail frame capture failed:',error);}
   };
   video.addEventListener('loadeddata',capture,{once:true});
   video.addEventListener('seeked',capture,{once:true});
   video.addEventListener('loadedmetadata',()=>{
     if(video.poster||!Number.isFinite(video.duration)||video.duration<=0)return;
     try{video.currentTime=Math.min(.12,video.duration/25);}catch(_){}
   },{once:true});
   if(video.readyState>=2)capture();
 }
 function scan(root){if(root instanceof HTMLVideoElement)enhance(root);root.querySelectorAll?.('.joint-lesson-video-player video').forEach(enhance);}
 scan(document);
 new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1)scan(node)}))).observe(document.documentElement,{childList:true,subtree:true});
})();
'''
        backend += "\n" + poster_addition
        learning.write_text(backend, encoding="utf-8")



ANDROID_PROFILE_POST_RENDER_V21 = "/* JOINT_ANDROID_PROFILE_POST_RENDER_V21 */"

def patch_android_profile_post_render(assets: Path) -> None:
    """Android-only: make own-post fetch/render resilient and force profile post cards visible."""
    social = assets / "social.js"
    profile = assets / "profile.html"
    if not social.is_file() or not profile.is_file():
        raise SystemExit("Android profile post render V21: social.js or profile.html is missing.")

    js = social.read_text(encoding="utf-8")
    # Support both the older profile-post query and the current renderOwnPosts()
    # implementation in the website ZIP. Website updates may rename the query
    # result variable while keeping the same author filter.
    query_old = """const { data: items, error } = await client.from('joint_posts')
        .select('id, author_id, content, media_urls, created_at, updated_at')
        .eq('author_id', currentUser.id)
        .order('created_at', { ascending: false });
      if (error) throw error;"""
    query_new = """let ownPostsQuery = await client.from('joint_posts')
        .select('*')
        .eq('author_id', String(currentUser.id))
        .order('created_at', { ascending: false });
      if (ownPostsQuery.error) {
        console.warn('JOINT Android profile posts: retrying a simpler own-post query.', ownPostsQuery.error);
        ownPostsQuery = await client.from('joint_posts')
          .select('*')
          .eq('author_id', String(currentUser.id));
      }
      if (ownPostsQuery.error) throw ownPostsQuery.error;
      const items = ownPostsQuery.data || [];"""
    query_current = """const postsResult = await client.from('joint_posts')
          .select('id, author_id, content, media_urls, created_at, updated_at')
          .eq('author_id', currentUser.id).order('created_at', { ascending: false });
        items = postsResult.data; error = postsResult.error;"""
    query_current_new = """let postsResult = await client.from('joint_posts')
          .select('*')
          .eq('author_id', String(currentUser.id)).order('created_at', { ascending: false });
        if (postsResult.error) {
          console.warn('JOINT Android profile posts: retrying a simpler own-post query.', postsResult.error);
          postsResult = await client.from('joint_posts')
            .select('*')
            .eq('author_id', String(currentUser.id));
        }
        items = postsResult.data || []; error = postsResult.error;"""
    if ANDROID_PROFILE_POST_RENDER_V21 not in js:
        old_count = js.count(query_old)
        current_count = js.count(query_current)
        if old_count + current_count != 1:
            raise SystemExit(
                "Android profile post render V21: expected one supported own-post query, "
                f"found older={old_count}, current={current_count}."
            )
        if old_count:
            js = js.replace(query_old, query_new, 1)
        else:
            js = js.replace(query_current, query_current_new, 1)
        js += r'''/* JOINT_ANDROID_PROFILE_POST_RENDER_V21 */
(()=>{'use strict';
 if(window.__jointAndroidProfilePostRenderV21)return;
 window.__jointAndroidProfilePostRenderV21=true;
 const css=document.createElement('style');
 css.id='joint-android-profile-post-render-v21';
 css.textContent=`
 #joint-own-posts{display:flex!important;flex-direction:column!important;gap:16px!important;width:100%!important;min-width:0!important;height:auto!important;min-height:0!important;overflow:visible!important}
 #joint-own-posts>article.joint-user-post{display:block!important;visibility:visible!important;opacity:1!important;position:relative!important;box-sizing:border-box!important;width:100%!important;max-width:100%!important;min-width:0!important;height:auto!important;min-height:120px!important;max-height:none!important;overflow:visible!important;padding:16px!important;margin:0 0 16px!important;border:1px solid #e6e0ef!important;border-radius:18px!important;background:#fff!important;color:#201b2a!important}
 #joint-own-posts .joint-post-head{display:flex!important;visibility:visible!important;opacity:1!important;align-items:center!important;gap:10px!important;width:100%!important;height:auto!important;min-height:48px!important;overflow:visible!important}
 #joint-own-posts .joint-user-post>p{display:block!important;visibility:visible!important;opacity:1!important;white-space:pre-wrap!important;overflow:visible!important;overflow-wrap:anywhere!important;word-break:break-word!important;text-overflow:clip!important;-webkit-line-clamp:unset!important;line-clamp:unset!important;max-height:none!important;height:auto!important;margin:12px 0!important;color:inherit!important}
 #joint-own-posts .joint-own-media-stage{display:block!important;visibility:visible!important;opacity:1!important;position:relative!important;width:100%!important;max-width:100%!important;min-width:0!important;height:auto!important;min-height:0!important;aspect-ratio:9/16!important;overflow:hidden!important;border-radius:16px!important;background:#100d18!important}
 #joint-own-posts .joint-own-media-stage video,#joint-own-posts .joint-own-media-stage img{display:block!important;visibility:visible!important;opacity:1!important;width:100%!important;height:100%!important;max-width:100%!important;object-fit:contain!important;background:#100d18!important}
 #joint-own-posts .joint-own-media-stage video{aspect-ratio:9/16!important}
 #joint-own-posts .joint-profile-interactions{display:block!important;visibility:visible!important;opacity:1!important;height:auto!important;min-height:0!important;overflow:visible!important}
 `;
 document.head.appendChild(css);
})();
'''
        social.write_text(js, encoding="utf-8")

    # Add the full-bleed card layout after the existing profile-render CSS.
    # This only runs in Android's asset patcher; website source stays unchanged.
    full_width_marker = "/* JOINT_ANDROID_PROFILE_POST_FULL_WIDTH_V23 */"
    if full_width_marker not in js:
        full_width_css_js = r'''/* JOINT_ANDROID_PROFILE_POST_FULL_WIDTH_V23 */
(()=>{'use strict';
 if(window.__jointAndroidProfilePostFullWidthV22)return;
 window.__jointAndroidProfilePostFullWidthV22=true;
 const style=document.createElement('style');
 style.id='joint-android-profile-post-full-width-v23';
 style.textContent=`
 html,body{width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;padding:0!important;box-sizing:border-box!important}
 body:has(#joint-own-posts){background:#100d18!important;overflow-x:hidden!important}
 body:has(#joint-own-posts) #joint-own-posts{position:relative!important;left:50%!important;transform:translateX(-50%)!important;width:100vw!important;max-width:100vw!important;min-width:100vw!important;margin-left:0!important;margin-right:0!important;padding-left:0!important;padding-right:0!important;box-sizing:border-box!important}
 body:has(#joint-own-posts) #joint-own-posts>article.joint-user-post{background:#100d18!important;border:0!important}
 body:has(#joint-own-posts) #joint-own-posts{display:block!important;width:100vw!important;max-width:100vw!important;min-width:100vw!important;overflow:visible!important}
 #joint-own-posts>article.joint-user-post{
   display:block!important;box-sizing:border-box!important;
   width:100vw!important;max-width:100vw!important;min-width:100vw!important;
   margin-top:0!important;margin-right:0!important;margin-bottom:16px!important;
   margin-left:calc(50% - 50vw)!important;padding:0!important;
   border-radius:0!important;overflow:visible!important;
 }
 #joint-own-posts .joint-own-media-stage{
   display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;
   margin:0!important;padding:0!important;border-radius:0!important;overflow:visible!important;
   aspect-ratio:auto!important;height:auto!important;
 }
 #joint-own-posts .joint-own-media-stage video,
 #joint-own-posts .joint-own-media-stage img{
   display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;
   height:auto!important;max-height:none!important;margin:0!important;border-radius:0!important;
   object-fit:contain!important;background:#100d18!important;
 }
 #joint-own-posts .joint-own-media-top{width:100%!important;box-sizing:border-box!important;padding:10px 16px!important}
 #joint-own-posts .joint-user-post>p{width:100%!important;box-sizing:border-box!important;padding:12px 16px!important}
 /* Personal profile only: captions/text/URLs stay inside the existing <> dropdown for media posts. */
 #joint-own-posts>article.joint-user-post:has(.joint-own-media-stage)>p{display:none!important}
 #joint-own-posts .joint-profile-interactions{width:100%!important;box-sizing:border-box!important;padding:12px 16px 14px!important;margin:0!important}
 `;
 document.head.appendChild(style);
})();
'''
        js += "\n" + full_width_css_js
        social.write_text(js, encoding="utf-8")

    html = profile.read_text(encoding="utf-8")
    if 'joint-android-profile-post-render-v21' not in html:
        css = '''<style id="joint-android-profile-post-render-v21">
#joint-own-posts{display:flex!important;flex-direction:column!important;gap:16px!important;width:100%!important;height:auto!important;overflow:visible!important}
#joint-own-posts>article.joint-user-post{display:block!important;visibility:visible!important;opacity:1!important;width:100%!important;height:auto!important;min-height:120px!important;max-height:none!important;overflow:visible!important;margin:0 0 16px!important;padding:16px!important;background:#fff!important;border:1px solid #e6e0ef!important;border-radius:18px!important}
#joint-own-posts .joint-post-head{display:flex!important;visibility:visible!important;opacity:1!important;min-height:48px!important;overflow:visible!important}
#joint-own-posts .joint-user-post>p{display:block!important;visibility:visible!important;opacity:1!important;white-space:pre-wrap!important;overflow:visible!important;overflow-wrap:anywhere!important;max-height:none!important;height:auto!important}
#joint-own-posts .joint-own-media-stage{display:block!important;visibility:visible!important;opacity:1!important;width:100%!important;height:auto!important;min-height:0!important;aspect-ratio:9/16!important;overflow:hidden!important}
#joint-own-posts .joint-own-media-stage video,#joint-own-posts .joint-own-media-stage img{display:block!important;visibility:visible!important;opacity:1!important;width:100%!important;height:100%!important;object-fit:contain!important}
</style>
'''
        if "</head>" not in html:
            raise SystemExit("Android profile post render V21: profile.html has no </head> anchor.")
        html = html.replace("</head>", css + "</head>", 1)
        profile.write_text(html, encoding="utf-8")

ANDROID_PROFILE_MEDIA_NORMALIZE_V26 = "/* JOINT_ANDROID_PROFILE_MEDIA_NORMALIZE_V26 */"

def patch_android_profile_media_normalize(assets: Path) -> None:
    """Android-only: normalize own-post media shapes and resolve storage paths."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Android profile media normalization V26: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PROFILE_MEDIA_NORMALIZE_V26 in text:
        return
    old = "        (Array.isArray(post.media_urls) ? post.media_urls : []).forEach(media => {\n          if (!media || !media.url) return;\n          const mediaUrl = String(media.url || '');\n          const mediaType = String(media.type || media.mime_type || media.content_type || '').toLowerCase();\n          const isVideo = mediaType.startsWith('video') || /\\.(mp4|webm|mov|m4v|ogv)(?:$|[?#])/i.test(mediaUrl);"
    new = "        // Normalize profile media like the robust member feed.\n        // media_urls may be JSON text, URL strings, arrays, or objects.\n        let ownMediaSource = post.media_urls ?? post.media ?? post.attachments ?? [];\n        if (typeof ownMediaSource === 'string') {\n          try { ownMediaSource = JSON.parse(ownMediaSource); }\n          catch (_) { ownMediaSource = [ownMediaSource]; }\n        }\n        if (!Array.isArray(ownMediaSource)) ownMediaSource = ownMediaSource ? [ownMediaSource] : [];\n        ownMediaSource = ownMediaSource.map(item => {\n          if (typeof item === 'string') return { url: item, type: '' };\n          if (!item || typeof item !== 'object') return null;\n          return {\n            url: item.url || item.publicUrl || item.public_url || item.src || item.path || item.href || item.file_url || item.media_url || '',\n            type: String(item.type || item.mime_type || item.content_type || item.contentType || item.mimetype || item.media_type || item.kind || ''),\n            name: String(item.name || item.filename || item.file_name || '')\n          };\n        }).filter(item => item && item.url);\n        ownMediaSource.forEach(media => {\n          let mediaUrl = String(media.url || '').trim();\n          if (!mediaUrl) return;\n          if (!/^(https?:|data:image\\/|blob:|\\/\\/)/i.test(mediaUrl)) {\n            try {\n              const storagePath = mediaUrl.replace(/^\\/+/, '').replace(/^joint-post-media\\//, '');\n              const resolved = client.storage.from('joint-post-media').getPublicUrl(storagePath).data?.publicUrl;\n              if (resolved) mediaUrl = resolved;\n            } catch (mediaUrlError) {\n              console.warn('JOINT Android profile media URL resolution failed:', mediaUrlError);\n            }\n          }\n          const mediaType = String(media.type || '').toLowerCase();\n          const mediaName = String(media.name || '').toLowerCase();\n          const isVideo = mediaType.startsWith('video') || /\\.(mp4|webm|mov|m4v|ogv|ogg)(?:$|[?#])/i.test(mediaUrl) || /\\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(mediaName);"
    if text.count(old) != 1:
        raise SystemExit(f"Android profile media normalization V26: expected one media renderer block, found {text.count(old)}.")
    text = text.replace(old, new, 1)
    text += "\n" + ANDROID_PROFILE_MEDIA_NORMALIZE_V26 + "\n"
    social.write_text(text, encoding="utf-8")



ANDROID_PROFILE_VIDEO_STAGE_FIX_V27 = "/* JOINT_ANDROID_PROFILE_VIDEO_STAGE_FIX_V27 */"

def patch_android_profile_video_stage_fix(assets: Path) -> None:
    """Android-only: restore intrinsic height for the profile video player."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Android profile video stage V27: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PROFILE_VIDEO_STAGE_FIX_V27 in text:
        return
    addition = r'''
(()=>{'use strict';
 if(window.__jointAndroidProfileVideoStageFixV27)return;
 window.__jointAndroidProfileVideoStageFixV27=true;
 const style=document.createElement('style');
 style.id='joint-android-profile-video-stage-fix-v27';
 style.textContent=`
 /* The shared video-controls patch positions its player absolutely. Give the
    profile stage a real 9:16 box so it cannot collapse to zero height. */
 #joint-own-posts .joint-own-media-stage{
   position:relative!important;display:block!important;
   width:100vw!important;max-width:100vw!important;min-width:100vw!important;
   height:auto!important;min-height:0!important;aspect-ratio:9/16!important;
   margin:10px 0 0 calc(50% - 50vw)!important;padding:0!important;
   overflow:hidden!important;box-sizing:border-box!important;
   background:transparent!important;border:0!important;border-radius:0!important;
 }
 #joint-own-posts .joint-own-media-stage>.joint-video-player{
   position:absolute!important;inset:0!important;
   display:block!important;width:100%!important;max-width:100%!important;
   height:100%!important;min-height:0!important;aspect-ratio:auto!important;
   margin:0!important;padding:0!important;overflow:hidden!important;
   border:0!important;border-radius:0!important;background:transparent!important;
 }
 #joint-own-posts .joint-own-media-stage>.joint-video-player>video{
   display:block!important;width:100%!important;height:100%!important;
   max-width:100%!important;max-height:100%!important;min-height:0!important;
   aspect-ratio:auto!important;object-fit:contain!important;object-position:center!important;
   margin:0!important;padding:0!important;background:#09070d!important;
 }
 #joint-own-posts .joint-own-media-stage>.joint-video-player>.joint-video-controls{
   position:absolute!important;left:0!important;right:0!important;bottom:0!important;
   z-index:8!important;width:100%!important;box-sizing:border-box!important;
 }
 `;
 document.head.appendChild(style);
})();
'''
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")



ANDROID_PROFILE_COMMENT_COMPOSER_AND_CONTROLS_V28 = "/* JOINT_ANDROID_PROFILE_COMMENT_COMPOSER_AND_CONTROLS_V28 */"

def patch_android_profile_comment_composer_and_controls(assets: Path) -> None:
    """Android-only: lower the profile comment composer and lift playback controls."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Android profile composer/control patch V28: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PROFILE_COMMENT_COMPOSER_AND_CONTROLS_V28 in text:
        return
    addition = r''' 
/* JOINT_ANDROID_PROFILE_COMMENT_COMPOSER_AND_CONTROLS_V28 */
(()=>{'use strict';
 if(window.__jointAndroidProfileCommentComposerAndControlsV28)return;
 window.__jointAndroidProfileCommentComposerAndControlsV28=true;
 const style=document.createElement('style');
 style.id='joint-android-profile-comment-composer-controls-v28';
 style.textContent=`
 /* Android app only: move the input bar lower, preserving the comment cards. */
 #joint-own-posts .joint-comment-form{
   transform:translateY(12px)!important;
   margin-bottom:-12px!important;
   padding-bottom:0!important;
 }
 #joint-own-posts .joint-own-comment-list{
   max-height:60vh!important;
 }
 #joint-own-posts .joint-comment-form input,
 #joint-own-posts .joint-comment-form textarea{
   min-height:34px!important;height:34px!important;padding:6px 9px!important;
   border:1px solid #ded9e5!important;border-radius:22px!important;
   box-shadow:none!important;line-height:20px!important;
 }
 #joint-own-posts .joint-comment-form button{
   min-height:32px!important;padding:5px 9px!important;
   border:0!important;border-radius:18px!important;
 }
 /* Lift play/pause and mute controls clear of the bookmark/view action row. */
 #joint-own-posts .joint-own-media-stage>.joint-video-player>.joint-video-controls{
   bottom:58px!important;
 }
 `;
 document.head.appendChild(style);
})();
'''
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")


ANDROID_HOME_MEMBER_COMMENT_COMPOSER_V29 = "joint-android-home-member-comment-composer-v29"

def patch_android_home_member_comment_composer(assets: Path) -> None:
    """Android-only: lower Home and Members post comment composers without resizing cards."""
    styles = {
        "index.html": """<style id=\"joint-android-home-member-comment-composer-v29\">
/* Android WebView only: move Home comment input down; keep comment cards unchanged. */
#feed .comments.open>.comment-form,
.comments.open>.comment-form {
  transform: none !important;
  margin: 0 !important;\n  gap: 5px !important;\n  padding: 4px 0 1px !important;\n  border-top: 1px solid #eee9f3 !important;
}
#feed .comments.open>.comment-form input,
.comments.open>.comment-form input,
#feed .comments.open>.comment-form textarea,
.comments.open>.comment-form textarea {
  min-height:34px !important; height:34px !important; padding:6px 9px !important;
  border:1px solid #ded9e5 !important; border-radius:22px !important;
  box-shadow:none !important; line-height:20px !important;
}
#feed .comments.open>.comment-form button,
.comments.open>.comment-form button {
  min-height:32px !important; padding:5px 9px !important;
  border:0 !important; border-radius:18px !important;
}
#feed .comments.open>.comment-list,
.comments.open>.comment-list {
  max-height: 60vh !important;
}
</style>""",
        "member-profile.html": """<style id=\"joint-android-home-member-comment-composer-v29\">
/* Android WebView only: move Members comment input down; keep comment cards unchanged. */
.mp-comment-panel .mp-comment-form {
  transform: none !important;
  margin: 0 !important;\n  gap: 5px !important;\n  padding: 4px 0 1px !important;\n  border-top: 1px solid #eee9f3 !important;
}
.mp-comment-panel .mp-comment-list {
  max-height: 70vh !important;
}
</style>"""
    }
    for name, style in styles.items():
        path = assets / name
        if not path.is_file():
            raise SystemExit(f"Home/member comment composer V29: required asset {name} is missing.")
        text = path.read_text(encoding="utf-8")
        marker = f'id=\"{ANDROID_HOME_MEMBER_COMMENT_COMPOSER_V29}\"'
        if marker in text:
            pattern = re.compile(r"<style\b(?=[^>]*\bid=['\"]joint-android-home-member-comment-composer-v29['\"])[^>]*>.*?</style>", re.I | re.S)
            text, count = pattern.subn(style, text, count=1)
            if count != 1:
                raise SystemExit(f"Home/member comment composer V29: could not safely update {name}.")
        else:
            if "</body>" not in text:
                raise SystemExit(f"Home/member comment composer V29: {name} has no </body> anchor.")
            text = text.replace("</body>", style + "\n</body>", 1)
        path.write_text(text, encoding="utf-8")




ANDROID_BOTTOM_NAV_EXACT_WEBSITE_V5 = "joint-bottom-nav-adaptive-cross-device-v7"

def patch_android_bottom_nav_exact_website(assets: Path) -> None:
    """Compact the website bottom nav and position it above Android/iOS system gesture areas."""
    css = r"""
<style id="joint-bottom-nav-adaptive-cross-device-v7">
html, body { -webkit-text-size-adjust:100% !important; }
body { padding-bottom:calc(58px + var(--joint-system-bottom-inset, 0px) + env(safe-area-inset-bottom, 0px)) !important; }
.bottom-nav {
  display:flex !important; position:fixed !important; z-index:9999 !important;
  bottom:calc(var(--joint-system-bottom-inset, 0px) + env(safe-area-inset-bottom, 0px)) !important;
  left:0 !important; right:0 !important; width:100% !important;
  box-sizing:border-box !important; background:#fff !important;
  border-top:1px solid var(--line,#e8e4ef) !important;
  padding:4px 3px !important; justify-content:space-around !important;
  align-items:center !important; transform:none !important; zoom:1 !important;
  height:58px !important; min-height:58px !important; max-height:58px !important;
  overflow:visible !important;
}
.bottom-nav a {
  display:flex !important; flex:0 1 auto !important; flex-direction:column !important;
  align-items:center !important; justify-content:center !important; gap:2px !important;
  color:var(--muted,#777486) !important; font-size:10px !important;
  font-weight:800 !important; line-height:1.1 !important; padding:2px 5px !important;
  margin:0 !important; min-width:0 !important; min-height:0 !important;
  height:auto !important; box-sizing:border-box !important; white-space:nowrap !important;
  transform:none !important;
}
.bottom-nav a span { font-size:18px !important; line-height:1 !important;
  width:auto !important; height:auto !important; min-height:0 !important; transform:none !important; }
/* Every selected destination gets the same home-sized purple indicator tile. */
.bottom-nav a.active,
.bottom-nav a[aria-current="page"] {
  width:50px !important; min-width:50px !important; max-width:50px !important;
  height:50px !important; min-height:50px !important; max-height:50px !important;
  flex:0 0 50px !important; box-sizing:border-box !important;
  border-radius:16px !important;
  background:var(--purple,#6938d1) !important;
  padding:0 !important; margin:0 !important;
  display:flex !important; align-items:center !important; justify-content:center !important;
  color:#fff !important; box-shadow:0 3px 10px rgba(105,56,209,.24) !important;
}
.bottom-nav a.active { color:#fff !important; }
 /* Selected navigation icon linework stays white against the purple active
    surface for stronger contrast. */
 .bottom-nav a.active svg,
 .bottom-nav a[aria-current="page"] svg {
   color:#fff !important; stroke:#fff !important; fill:none !important;
 }
 .bottom-nav a.active svg *,
 .bottom-nav a[aria-current="page"] svg * {
   stroke:#fff !important; fill:none !important;
 }
 /* Prevent the Live page from stretching the shared bottom navigation. */
 body:has(.joint-live-studio) .bottom-nav,
 body:has(#live-studio) .bottom-nav,
 body:has(.live-studio) .bottom-nav {
   height:58px !important; min-height:58px !important; max-height:58px !important;
   padding-top:4px !important; padding-bottom:4px !important;
   align-items:center !important;
 }
 body:has(.joint-live-studio) .bottom-nav a,
 body:has(#live-studio) .bottom-nav a,
 body:has(.live-studio) .bottom-nav a {
   height:50px !important; min-height:50px !important; max-height:50px !important;
   flex:0 1 auto !important; align-self:center !important;
 }
</style>
<script id="joint-bottom-nav-adaptive-cross-device-v7">
(()=>{'use strict';
 if(window.__jointBottomNavAdaptiveCrossDeviceV5)return;
 window.__jointBottomNavAdaptiveCrossDeviceV5=true;
 const root=document.documentElement;
 const ua=navigator.userAgent||'';
 const isAndroid=/Android/i.test(ua);
 const isAppleMobile=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 /* iOS needs viewport-fit=cover for safe-area-inset-bottom to describe the
    Home Indicator area. Preserve existing viewport settings and only add it. */
 if(isAppleMobile){
   let viewport=document.querySelector('meta[name="viewport"]');
   if(!viewport){viewport=document.createElement('meta');viewport.name='viewport';viewport.content='width=device-width, initial-scale=1';document.head.appendChild(viewport);}
   if(!/viewport-fit\s*=\s*cover/i.test(viewport.content))viewport.content=(viewport.content?viewport.content+', ':'')+'viewport-fit=cover';
 }
 const update=()=>{
   let bottom=0;
   if(isAndroid){
     /* Android WebView: estimate the system navigation area from the viewport
        difference, then clamp to avoid excessive gap on unusual devices. */
     const total=Math.max(0,(Number(screen.height)||0)-(Number(window.innerHeight)||0));
     const statusGuess=24;
     bottom=Math.max(0,Math.min(60,total-statusGuess));
   }
   /* iOS uses its native CSS safe-area inset instead of Android screen math. */
   root.style.setProperty('--joint-system-bottom-inset',Math.round(bottom)+'px');
 };
 update();
 window.addEventListener('resize',update,{passive:true});
 window.addEventListener('orientationchange',()=>setTimeout(update,150),{passive:true});
 if(window.visualViewport)window.visualViewport.addEventListener('resize',update,{passive:true});
})();
</script>
"""
    leaked = [
        "/* JOINT_ANDROID_BOTTOM_NAV_EXACT_WEBSITE */",
        "/* JOINT_ANDROID_BOTTOM_NAV_EXACT_WEBSITE_V2 */",
        "/* JOINT_ANDROID_BOTTOM_NAV_EXACT_WEBSITE_V3 */",
        r"\\n/* JOINT_ANDROID_BOTTOM_NAV_EXACT_WEBSITE */\\n",
        r"\\n/* JOINT_ANDROID_BOTTOM_NAV_EXACT_WEBSITE_V2 */\\n",
    ]
    for path in assets.rglob("*.html"):
        text = path.read_text(encoding="utf-8")
        for token in leaked:
            text = text.replace(token, "")
        text = re.sub(r'<style id="joint-(?:android-bottom-nav-exact-website-v[234]|bottom-nav-adaptive-cross-device-v[567])">.*?</style>', "", text, flags=re.S)
        text = re.sub(r'<script id="joint-(?:android-bottom-nav-adaptive-v[234]|bottom-nav-adaptive-cross-device-v[567])">.*?</script>', "", text, flags=re.S)
        if ".bottom-nav" not in text and 'class="bottom-nav"' not in text and "class='bottom-nav'" not in text:
            path.write_text(text, encoding="utf-8")
            continue
        if "</head>" not in text:
            raise SystemExit(f"Adaptive bottom navigation: missing </head> in {path.name}")
        text = text.replace("</head>", css + "\n</head>", 1)
        path.write_text(text, encoding="utf-8")

ANDROID_MEMBER_PROFILE_NAV_FIXED_HEIGHT_V1 = "joint-android-member-profile-nav-fixed-height-v1"
ANDROID_MEMBER_PROFILE_NAV_CENTER_ICONS_V2 = "joint-android-member-profile-nav-center-icons-v2"


def patch_android_member_profile_nav_fixed_height(assets: Path) -> None:
    """Android-only: keep member-profile.html bottom navigation compact and vertically center its icons."""
    page = assets / "member-profile.html"
    if not page.is_file():
        raise SystemExit("Member profile navigation V2: member-profile.html is missing.")
    html = page.read_text(encoding="utf-8")

    # V1 may already have been applied by an earlier packaging run. Clean its
    # accidental literal backslash-n before the closing head tag as well.
    html = html.replace(r"\n</head>", "\n</head>")
    if ANDROID_MEMBER_PROFILE_NAV_FIXED_HEIGHT_V1 not in html:
        css = r"""
<style id="joint-android-member-profile-nav-fixed-height-v1">
/* Member profile only: use the same fixed 58px navigation footprint as other pages. */
.bottom-nav {
  height:58px !important;
  min-height:58px !important;
  max-height:58px !important;
  flex:0 0 58px !important;
  box-sizing:border-box !important;
  padding:4px 3px !important;
  align-items:center !important;
  align-content:center !important;
  justify-content:space-around !important;
  flex-wrap:nowrap !important;
  overflow:hidden !important;
}
.bottom-nav > *,
.bottom-nav a {
  box-sizing:border-box !important;
  min-height:0 !important;
  max-height:50px !important;
  align-self:center !important;
}
.bottom-nav a.active,
.bottom-nav a[aria-current="page"] {
  height:50px !important;
  min-height:50px !important;
  max-height:50px !important;
  flex:0 0 50px !important;
}
</style>
"""
        if "</head>" not in html:
            raise SystemExit("Member profile navigation V1: member-profile.html has no </head> anchor.")
        html = html.replace("</head>", css + "\n</head>", 1)

    if ANDROID_MEMBER_PROFILE_NAV_CENTER_ICONS_V2 not in html:
        center_css = r"""
<style id="joint-android-member-profile-nav-center-icons-v2">
/* Member profile only: give each nav link a full-height centered icon slot. */
.bottom-nav > a {
  display:flex !important;
  height:50px !important;
  min-height:50px !important;
  max-height:50px !important;
  box-sizing:border-box !important;
  align-self:center !important;
  align-items:center !important;
  justify-content:center !important;
  padding:0 !important;
  margin-top:0 !important;
  margin-bottom:0 !important;
  line-height:1 !important;
  flex-direction:row !important;
}
.bottom-nav > a > svg,
.bottom-nav > a > i,
.bottom-nav > a > img,
.bottom-nav > a > span {
  display:block !important;
  flex:0 0 auto !important;
  margin:auto !important;
  vertical-align:middle !important;
}
.bottom-nav > a svg {
  width:26px !important;
  height:26px !important;
}
</style>
"""
        if "</head>" not in html:
            raise SystemExit("Member profile navigation V2: member-profile.html has no </head> anchor.")
        html = html.replace("</head>", center_css + "\n</head>", 1)
    # V3: reset inherited icon/link positioning and center each nav item in
    # its own equal-width, 58px-high flex cell, matching the shared page nav.
    center_v3_marker = "joint-android-member-profile-nav-center-icons-v3"
    if center_v3_marker not in html:
        center_v3 = r"""
<style id="joint-android-member-profile-nav-center-icons-v3">
/* Member profile only: exact shared bottom-nav cell geometry and icon centering. */
body:has(.bottom-nav) .bottom-nav {
  height:58px !important; min-height:58px !important; max-height:58px !important;
  padding:0 !important; box-sizing:border-box !important;
  display:flex !important; flex-flow:row nowrap !important;
  align-items:center !important; justify-content:space-around !important;
  gap:0 !important; overflow:visible !important;
}
body:has(.bottom-nav) .bottom-nav > a,
body:has(.bottom-nav) .bottom-nav a {
  position:relative !important; top:auto !important; bottom:auto !important;
  left:auto !important; right:auto !important; transform:none !important;
  float:none !important; flex:1 1 0 !important;
  width:auto !important; min-width:0 !important; max-width:none !important;
  height:58px !important; min-height:58px !important; max-height:58px !important;
  margin:0 !important; padding:0 !important; box-sizing:border-box !important;
  display:flex !important; flex-direction:row !important;
  align-items:center !important; justify-content:center !important;
  align-self:center !important; line-height:1 !important;
  text-align:center !important; overflow:visible !important;
}
body:has(.bottom-nav) .bottom-nav a.active,
body:has(.bottom-nav) .bottom-nav a[aria-current="page"] {
  flex:1 1 0 !important; width:auto !important; height:58px !important;
  min-height:58px !important; max-height:58px !important;
  margin:0 !important; padding:0 !important; border-radius:0 !important;
  box-shadow:none !important; background:transparent !important;
}
body:has(.bottom-nav) .bottom-nav a > svg,
body:has(.bottom-nav) .bottom-nav a > i,
body:has(.bottom-nav) .bottom-nav a > img,
body:has(.bottom-nav) .bottom-nav a > span,
body:has(.bottom-nav) .bottom-nav a svg,
body:has(.bottom-nav) .bottom-nav a i {
  position:static !important; inset:auto !important; transform:none !important;
  display:block !important; flex:0 0 auto !important;
  width:26px !important; height:26px !important;
  margin:0 !important; padding:0 !important;
  line-height:26px !important; vertical-align:middle !important;
}
</style>
"""
        if "</head>" not in html:
            raise SystemExit("Member profile navigation V3: member-profile.html has no </head> anchor.")
        html = html.replace("</head>", center_v3 + "\n</head>", 1)
    page.write_text(html, encoding="utf-8")


ANDROID_POST_MEDIA_FOCUS_V2 = "/* JOINT_ANDROID_POST_MEDIA_FOCUS_V2 */"

def patch_android_post_media_focus(assets: Path) -> None:
    """Allow sound from one visible home-feed post video only; switch focus on scroll."""
    runtime = r'''<script id="joint-android-post-media-focus-v2">
/* JOINT_ANDROID_POST_MEDIA_FOCUS_V2 */
(()=>{'use strict';
 if(window.__jointAndroidPostMediaFocusV2)return;
 window.__jointAndroidPostMediaFocusV2=true;
 const postScope='.home-media-stage,.mp-own-media-stage,.joint-own-media-stage,.joint-post-card,.post-card,[data-post-id]';
 const excluded='.joint-gift-comment-card,.joint-comment-sticker-wrap,.joint-comment-sticker-draft,.joint-sticker-preview-overlay,.joint-post-preview-content,.jconv-messages';
 const isPostVideo=el=>el instanceof HTMLVideoElement&&el.closest(postScope)&&!el.closest(excluded);
 const videos=()=>[...document.querySelectorAll('video')].filter(isPostVideo);
 let focused=null,scrollQueued=false;
 const pause=el=>{try{el.pause();}catch(_){}};
 function pauseAllExcept(current){videos().forEach(v=>{if(v!==current)pause(v);});}
 function visibleScore(v){
   const r=v.getBoundingClientRect(),w=Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0));
   const h=Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,0));
   return w*h;
 }
 function bestVisible(){
   const list=videos().filter(v=>visibleScore(v)>0);
   list.sort((a,b)=>visibleScore(b)-visibleScore(a));
   return list[0]||null;
 }
 function switchToCurrent(){
   const next=bestVisible();
   if(!next){videos().forEach(pause);focused=null;return;}
   if(next!==focused){
     const previous=focused;focused=next;pauseAllExcept(next);
     // Scrolling to a different post transfers playback focus. Never restart
     // the same video merely because it was paused or the page was rescanned.
     if(previous&&previous!==next){
       try{const result=next.play();if(result&&result.catch)result.catch(()=>{});}catch(_){}
     }
   }else pauseAllExcept(focused);
 }
 document.addEventListener('play',event=>{
   const el=event.target;if(!isPostVideo(el))return;
   if(focused&&focused!==el)pause(focused);
   focused=el;pauseAllExcept(el);
 },true);
 const observer=new IntersectionObserver(entries=>{
   entries.forEach(entry=>{const el=entry.target;if(!isPostVideo(el))return;
     if(entry.intersectionRatio<.08)pause(el);
   });
   queueSwitch();
 },{threshold:[0,.08,.25,.5,.75,1]});
 function scan(root=document){
   if(root instanceof HTMLVideoElement&&isPostVideo(root)&&!root.__jointPostFocusObserved){root.__jointPostFocusObserved=true;observer.observe(root);}
   root.querySelectorAll?.('video').forEach(v=>{if(isPostVideo(v)&&!v.__jointPostFocusObserved){v.__jointPostFocusObserved=true;observer.observe(v);}});
 }
 function queueSwitch(){if(scrollQueued)return;scrollQueued=true;requestAnimationFrame(()=>{scrollQueued=false;switchToCurrent();});}
 const mutation=new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)scan(n);})));
 mutation.observe(document.documentElement,{childList:true,subtree:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)videos().forEach(pause);else{scan();queueSwitch();}});
 window.addEventListener('pagehide',()=>videos().forEach(pause));
 window.addEventListener('blur',()=>videos().forEach(pause));
 window.addEventListener('scroll',queueSwitch,{passive:true});
 window.addEventListener('resize',queueSwitch,{passive:true});
 scan();queueSwitch();
})();
</script>
'''
    for name in ("index.html", "member-profile.html", "profile.html"):
        path = assets / name
        if not path.is_file():
            raise SystemExit(f"Post media focus: required asset {name} is missing.")
        text = path.read_text(encoding="utf-8")
        if ANDROID_POST_MEDIA_FOCUS_V2 in text:
            continue
        old_start = text.find('<script id="joint-android-post-media-focus-v1">')
        old_end = text.find('</script>', old_start) + len('</script>') if old_start >= 0 else -1
        if old_start >= 0 and old_end > old_start:
            text = text[:old_start] + runtime + text[old_end:]
        else:
            if "</body>" not in text:
                raise SystemExit(f"Post media focus: {name} has no </body> anchor.")
            text = text.replace("</body>", runtime + "\n</body>", 1)
        path.write_text(text, encoding="utf-8")



ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V34 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V34 */"

ANDROID_PERSONAL_PROFILE_WHITE_BACKGROUND_V30 = "/* JOINT_ANDROID_PERSONAL_PROFILE_WHITE_BACKGROUND_V30 */"

def patch_android_personal_profile_comment_composer_avatar(assets: Path) -> None:
    """Android-only: align the avatar in the personal-profile own-post comment sheet composer."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment composer avatar V34: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V34 in text:
        return
    addition = r'''
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V34 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentComposerAvatarV34)return;
 window.__jointAndroidPersonalProfileCommentComposerAvatarV34=true;
 const style=document.createElement('style');
 style.id='joint-android-personal-profile-comment-composer-avatar-v34';
 style.textContent=`
 /* Personal profile comment sheet is promoted to body by the app.
    Scope through the still-present own-posts page as well as the sheet. */
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form,
 #joint-own-posts .joint-comment-form{
   display:flex!important;flex-direction:row!important;align-items:center!important;
   justify-content:flex-start!important;width:100%!important;box-sizing:border-box!important;
 }
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form input,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form textarea,
 #joint-own-posts .joint-comment-form input,#joint-own-posts .joint-comment-form textarea{
   min-width:0!important;flex:1 1 auto!important;order:1!important;
 }
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form button,
 #joint-own-posts .joint-comment-form button{flex:0 0 auto!important;order:2!important}
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form .joint-comment-avatar,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form .comment-avatar,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form .user-avatar,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form .avatar,
 #joint-own-posts .joint-comment-form .joint-comment-avatar,
 #joint-own-posts .joint-comment-form .comment-avatar,
 #joint-own-posts .joint-comment-form .user-avatar,
 #joint-own-posts .joint-comment-form .avatar{
   order:0!important;flex:0 0 36px!important;width:36px!important;height:36px!important;
   align-self:center!important;position:relative!important;inset:auto!important;
   transform:none!important;margin:0 8px 0 0!important;float:none!important;
 }
 `;
 document.head.appendChild(style);
 const isPersonalProfile=()=>!!document.querySelector('#joint-own-posts');
 const forms=()=>document.querySelectorAll('.joint-own-comment-sheet .joint-comment-form,#joint-own-posts .joint-comment-form');
 const alignForm=form=>{
   if(!isPersonalProfile()||!form||form.dataset.jointAvatarAlignedV34)return;
   const avatar=form.querySelector('.joint-comment-avatar,.comment-avatar,.user-avatar,.avatar,img');
   if(!avatar)return;
   let item=avatar;
   while(item.parentElement&&item.parentElement!==form)item=item.parentElement;
   if(item.parentElement!==form)return;
   form.style.setProperty('display','flex','important');
   form.style.setProperty('flex-direction','row','important');
   form.style.setProperty('align-items','center','important');
   form.style.setProperty('justify-content','flex-start','important');
   item.style.setProperty('order','0','important');
   item.style.setProperty('flex','0 0 36px','important');
   item.style.setProperty('margin','0 8px 0 0','important');
   avatar.style.setProperty('width','36px','important');
   avatar.style.setProperty('height','36px','important');
   avatar.style.setProperty('max-width','36px','important');
   avatar.style.setProperty('object-fit','cover','important');
   avatar.style.setProperty('border-radius','50%','important');
   const field=form.querySelector('input,textarea');
   if(field){
     let fieldItem=field;
     while(fieldItem.parentElement&&fieldItem.parentElement!==form)fieldItem=fieldItem.parentElement;
     fieldItem.style.setProperty('order','1','important');
     fieldItem.style.setProperty('flex','1 1 auto','important');
     fieldItem.style.setProperty('min-width','0','important');
   }
   form.querySelectorAll('button').forEach(button=>button.style.setProperty('order','2','important'));
   form.dataset.jointAvatarAlignedV34='1';
 };
 const scan=()=>{if(isPersonalProfile())forms().forEach(alignForm);};
 scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});
})();
'''
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")

def patch_android_personal_profile_white_background(assets: Path) -> None:
    """Android-only: change the personal profile page's dark page background to white, without altering its layout or content."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile white background V30: social.js is missing.")
    js = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_WHITE_BACKGROUND_V30 in js:
        return
    js += r'''
/* JOINT_ANDROID_PERSONAL_PROFILE_WHITE_BACKGROUND_V30 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileWhiteBackgroundV30)return;
 window.__jointAndroidPersonalProfileWhiteBackgroundV30=true;
 const style=document.createElement('style');
 style.id='joint-android-personal-profile-white-background-v30';
 style.textContent=`
 body:has(#joint-own-posts),body:has(#joint-own-posts) main,
 body:has(#joint-own-posts) #joint-own-posts,
 body:has(#joint-own-posts) #joint-own-posts>article.joint-user-post{
   background:#fff!important;color:inherit!important;
 }
 `;
 document.head.appendChild(style);
})();
'''
    social.write_text(js, encoding="utf-8")




ANDROID_PERSONAL_PROFILE_POST_COMMENT_LAYOUT_V38 = "/* JOINT_ANDROID_PERSONAL_PROFILE_POST_COMMENT_LAYOUT_V38 */"

def patch_android_personal_profile_post_comment_layout_v38(assets: Path) -> None:
    """Android-only: compact the personal-profile own-post comment sheet and improve comment visibility."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile own-post comment layout V38: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_POST_COMMENT_LAYOUT_V38 in text:
        return
    addition = r'''
/* JOINT_ANDROID_PERSONAL_PROFILE_POST_COMMENT_LAYOUT_V38 */
(()=>{'use strict';
  if(window.__jointAndroidPersonalProfilePostCommentLayoutV38)return;
  window.__jointAndroidPersonalProfilePostCommentLayoutV38=true;
  const style=document.createElement('style');
  style.id='joint-android-personal-profile-post-comment-layout-v38';
  style.textContent=`
  /* Personal profile own-post comment sheet only; leave member profiles untouched. */
  body:has(#joint-own-posts) .joint-own-comment-sheet{
    padding-bottom:8px!important;margin-bottom:0!important;
    box-sizing:border-box!important;
  }
  body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer,
  body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-form{
    margin-bottom:0!important;padding-bottom:0!important;
  }
  /* Match the more compact comment typography used on other pages. */
  body:has(#joint-own-posts) .joint-own-comment-sheet .joint-own-comment-list,
  #joint-own-posts .joint-own-comment-list{
    font-size:14px!important;line-height:1.35!important;
  }
  body:has(#joint-own-posts) .joint-own-comment-sheet .joint-own-comment-list p,
  body:has(#joint-own-posts) .joint-own-comment-sheet .joint-own-comment-list .comment-text,
  body:has(#joint-own-posts) .joint-own-comment-sheet .joint-own-comment-list .joint-comment-text,
  #joint-own-posts .joint-own-comment-list p,
  #joint-own-posts .joint-own-comment-list .comment-text,
  #joint-own-posts .joint-own-comment-list .joint-comment-text{
    font-size:14px!important;line-height:1.35!important;
  }
  /* Let the list occupy more of the available sheet height while scrolling. */
  body:has(#joint-own-posts) .joint-own-comment-sheet .joint-own-comment-list,
  #joint-own-posts .joint-own-comment-list{
    max-height:calc(100dvh - 190px)!important;
    max-height:calc(100vh - 190px)!important;
    overflow-y:auto!important;overscroll-behavior:contain!important;
  }
  `;
  document.head.appendChild(style);
})();
'''
    social.write_text(text + "\n" + addition, encoding="utf-8")




ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_NAV_CLEARANCE_V40 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_NAV_CLEARANCE_V40 */"

def patch_android_personal_profile_comment_composer_nav_clearance_v40(assets: Path) -> None:
    """Android-only: keep the personal-profile own-post comment composer above system navigation when keyboard is closed."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment composer navigation clearance V39: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_NAV_CLEARANCE_V40 in text:
        return
    addition = r''' 
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_NAV_CLEARANCE_V40 */
(()=>{'use strict';
  if(window.__jointAndroidPersonalProfileCommentComposerNavClearanceV40)return;
  window.__jointAndroidPersonalProfileCommentComposerNavClearanceV40=true;
  const style=document.createElement('style');
  style.id='joint-android-personal-profile-comment-composer-nav-clearance-v40';
  style.textContent=`
    /* Personal profile own-post comment modal only; member profile comments are unchanged. */
    body:has(#joint-own-posts) .joint-own-comment-sheet{
      bottom:var(--joint-own-comment-sheet-bottom,calc(25px + env(safe-area-inset-bottom,0px)))!important;
      max-height:calc(100dvh - var(--joint-own-comment-sheet-bottom,calc(25px + env(safe-area-inset-bottom,0px))) - 8px)!important;
      max-height:calc(100vh - var(--joint-own-comment-sheet-bottom,calc(25px + env(safe-area-inset-bottom,0px))) - 8px)!important;
      box-sizing:border-box!important;
    }
  `;
  document.head.appendChild(style);

  const update=()=>{
    if(!document.querySelector('#joint-own-posts'))return;
    const vv=window.visualViewport;
    const keyboardOpen=!!vv && (window.innerHeight-vv.height)>140;
    document.querySelectorAll('.joint-own-comment-sheet').forEach(sheet=>{
      sheet.style.setProperty('--joint-own-comment-sheet-bottom',keyboardOpen?'0px':'calc(25px + env(safe-area-inset-bottom,0px))');
    });
  };
  update();
  window.addEventListener('resize',update,{passive:true});
  window.addEventListener('orientationchange',()=>setTimeout(update,120),{passive:true});
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize',update,{passive:true});
    window.visualViewport.addEventListener('scroll',update,{passive:true});
  }
  new MutationObserver(update).observe(document.documentElement,{childList:true,subtree:true});
})();
'''
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")




ANDROID_SOCIAL_VIDEO_WEBVIEW_LOAD_GUARD_V50 = "/* JOINT_ANDROID_SOCIAL_VIDEO_WEBVIEW_LOAD_GUARD_V50 */"

def patch_android_social_video_webview_load_guard_v50(assets: Path) -> None:
    """Android-only: throttle near-viewport video fetch/decode work to prevent whole-WebView stalls."""
    controller = assets / "joint-post-video-controls.js"
    if not controller.is_file():
        raise SystemExit("Social video WebView load guard V50: joint-post-video-controls.js is missing.")
    js = controller.read_text(encoding="utf-8")
    if ANDROID_SOCIAL_VIDEO_WEBVIEW_LOAD_GUARD_V50 in js:
        return
    marker = "/* JOINT_ANDROID_SOCIAL_VIDEO_LOADING_V1 */"
    start = js.find(marker)
    if start < 0:
        raise SystemExit("Social video WebView load guard V50: expected V1 loading controller is missing.")
    end = js.find("})();", start)
    if end < 0:
        raise SystemExit("Social video WebView load guard V50: could not locate loading controller end.")
    block = js[start:end + len("})();")]
    replacements = [("while(active.size<2", "while(active.size<1"),
                    ("v.preload='auto';v.load()", "v.preload='metadata';v.load()"),
                    ("{rootMargin:'180% 0px',threshold:0}", "{rootMargin:'60% 0px',threshold:0}")]
    for old, new in replacements:
        if old not in block:
            raise SystemExit("Social video WebView load guard V50: expected controller pattern missing: " + old)
        block = block.replace(old, new, 1)
    js = js[:start] + block + js[end + len("})();"): ]
    js += "\n" + ANDROID_SOCIAL_VIDEO_WEBVIEW_LOAD_GUARD_V50 + "\n"
    controller.write_text(js, encoding="utf-8")


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: patch_android_frontend.py <android-assets-directory>")
    assets = Path(sys.argv[1])
    required = ["chat-backend.js", "conversation.html", "meeting-live.js", "joint-video-thumbnails.js", "joint-post-video-controls.js", "index.html", "social.js", "member-profile.js"]
    missing = [name for name in required if not (assets / name).is_file()]
    if missing:
        raise SystemExit("Missing required frontend assets: " + ", ".join(missing))
    restore_website_social_video_layout(assets)
    patch_android_bottom_nav_exact_website(assets)
    patch_android_member_profile_nav_fixed_height(assets)
    patch_android_home_member_control_spacing(assets)
    patch_android_post_media_focus(assets)
    patch_android_social_video_loading(assets)
    patch_android_social_video_webview_load_guard_v50(assets)
    patch_android_profile_and_activity_poster(assets)
    patch_android_profile_post_render(assets)
    patch_android_personal_profile_white_background(assets)
    patch_android_personal_profile_post_comment_layout_v38(assets)
    patch_android_personal_profile_comment_composer_nav_clearance_v40(assets)
    patch_android_profile_media_normalize(assets)
    patch_android_profile_video_stage_fix(assets)
    patch_android_profile_comment_composer_and_controls(assets)
    patch_android_personal_profile_comment_composer_avatar(assets)
    patch_android_personal_profile_comment_composer_send_v37(assets)
    patch_android_personal_profile_comment_composer_width_v49(assets)
    patch_android_personal_profile_comment_composer_match_home_member_v53(assets)
    patch_android_home_member_comment_composer(assets)
    patch_android_profile_modal_forward(assets)
    patch_chat_backend(assets / "chat-backend.js")
    patch_v16_chat_stability(assets / "chat-backend.js")
    patch_v17_private_chat_voice(assets / "chat-backend.js")
    patch_v18_private_chat_recovery(assets / "chat-backend.js")
    patch_private_chat_video_viewer(assets / "chat-backend.js")
    patch_conversation_html(assets / "conversation.html")
    patch_v16_conversation_css(assets / "conversation.html")
    patch_meeting_live(assets / "meeting-live.js")
    patch_video_thumbnails(assets / "joint-video-thumbnails.js")
    patch_android_personal_profile_comment_field_width_grid_v54(assets)
    patch_android_personal_profile_detached_comment_sheet_width_v55(assets)
    patch_android_personal_profile_comment_composer_home_member_layout_v56(assets)
    patch_android_personal_profile_comment_textarea_full_width_v57(assets)
    print("Applied Android-only profile full-post display, robust profile media URL normalization, profile video stage sizing, throttled video loading to avoid WebView freezes, fixed profile-loading JavaScript injection and explicit full-width grid input plus targeted flex-width fix for the body-mounted personal-profile comment sheet, and course activity video poster capture, alongside existing compatibility patches.")


V16_CHAT_MARKER = "/* JOINT_ANDROID_CHAT_STABILITY_V16 */"

def patch_v16_chat_stability(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if V16_CHAT_MARKER in text:
        return
    if MARKER not in text:
        raise SystemExit("V16 chat stability: expected the V15 Android chat patch before applying V16.")

    timeout_helper = r'''async function jointChatWithTimeout(request,timeoutMs=12000,label='Chat request timed out.'){
    let timer;
    try{
      return await Promise.race([
        Promise.resolve(request),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label)),timeoutMs);})
      ]);
    }finally{if(timer)clearTimeout(timer);}
  }
  '''
    text = require_replace(text, "async function loadMessages(force=false)", timeout_helper + "async function loadMessages(force=false)", "V16 bounded chat requests")
    text = require_replace(text,
        "olderMessages=[],hasOlderMessages=false,olderHistoryExhausted=false,initialChatPageLoaded=false,pendingOlderMessageIds=[],pendingOlderAnchor=null,loadingOlderMessages=false",
        "olderMessages=[],hasOlderMessages=false,olderHistoryExhausted=false,initialChatPageLoaded=false,olderCursor=null,olderPageRenderFailed=false,pendingOlderMessageIds=[],pendingOlderAnchor=null,loadingOlderMessages=false",
        "V16 explicit older-page cursor state")
    text = require_replace(text,
        "olderMessages=[];hasOlderMessages=false;olderHistoryExhausted=false;initialChatPageLoaded=false;pendingOlderMessageIds=[];pendingOlderAnchor=null;signedMediaUrlCache.clear()",
        "olderMessages=[];hasOlderMessages=false;olderHistoryExhausted=false;initialChatPageLoaded=false;olderCursor=null;olderPageRenderFailed=false;pendingOlderMessageIds=[];pendingOlderAnchor=null;signedMediaUrlCache.clear()",
        "V16 reset pagination cursor on conversation change")
    text = require_replace(text,
        "if(!initialChatPageLoaded){olderHistoryExhausted=latestData.length<=12;initialChatPageLoaded=true;}",
        "if(!initialChatPageLoaded){olderHistoryExhausted=latestData.length<=12;olderCursor=latestRows[0]||null;initialChatPageLoaded=true;}",
        "V16 initialize cursor from oldest visible message")

    text = require_replace(text,
        "const r=await client.from('joint_messages').select('*').eq('conversation_id',activeConversationId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(13);",
        "const r=await jointChatWithTimeout(client.from('joint_messages').select('*').eq('conversation_id',activeConversationId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(13),12000,'Chat history request timed out.');",
        "V16 timeout latest chat page query")
    text = require_replace(text,
        "const dr=await client.from('joint_message_user_deletions').select('message_id').eq('user_id',user.id).in('message_id',ids);",
        "const dr=await jointChatWithTimeout(client.from('joint_message_user_deletions').select('message_id').eq('user_id',user.id).in('message_id',ids),10000,'Message visibility request timed out.');",
        "V16 timeout private message visibility query")
    text = require_replace(text,
        "const readResult=await client.from('joint_message_reads').select('last_read_at').eq('conversation_id',activeConversationId).eq('user_id',otherUserId).maybeSingle();",
        "const readResult=await jointChatWithTimeout(client.from('joint_message_reads').select('last_read_at').eq('conversation_id',activeConversationId).eq('user_id',otherUserId).maybeSingle(),8000,'Read receipt request timed out.');",
        "V16 timeout read receipt query")
    text = require_replace(text,
        "const signed=await client.storage.from('joint-chat-media').createSignedUrls(pathBatch,3600);",
        "const signed=await jointChatWithTimeout(client.storage.from('joint-chat-media').createSignedUrls(pathBatch,3600),10000,'Chat media URL request timed out.');",
        "V16 timeout media URL batch request")
    text = require_replace(text,
        "const result=await query.in(idColumn,values.slice(offset,offset+60));",
        "const result=await jointChatWithTimeout(query.in(idColumn,values.slice(offset,offset+60)),10000,'Chat reactions request timed out.');",
        "V16 timeout reaction query")

    old_finally = "finally{loadingMessages=false;if(refreshMessagesAfterLoad){refreshMessagesAfterLoad=false;queueMicrotask(()=>loadMessages(true));}}}"
    new_finally = r'''finally{
        loadingMessages=false;
        if(refreshMessagesAfterLoad){
          const root=$('jconv-messages');
          const active=[...(root?.querySelectorAll('video,audio')||[])].filter(media=>!media.paused&&!media.ended);
          if(active.length){
            active.forEach(media=>{
              if(media.dataset.jointDeferredRefreshBound==='1')return;
              media.dataset.jointDeferredRefreshBound='1';
              const resume=()=>{
                media.dataset.jointDeferredRefreshBound='0';
                if([...(root?.querySelectorAll('video,audio')||[])].some(item=>!item.paused&&!item.ended))return;
                if(!refreshMessagesAfterLoad)return;
                refreshMessagesAfterLoad=false;
                queueMicrotask(()=>loadMessages(true).catch(error=>console.warn('JOINT deferred chat refresh failed:',error)));
              };
              media.addEventListener('pause',resume,{once:true});
              media.addEventListener('ended',resume,{once:true});
            });
          }else{
            refreshMessagesAfterLoad=false;
            queueMicrotask(()=>loadMessages(true).catch(error=>console.warn('JOINT deferred chat refresh failed:',error)));
          }
        }
      }}'''
    text = require_replace(text, old_finally, new_finally, "V16 stop playback-triggered refresh loop")
    text = text.replace("await markConversationRead();", "markConversationRead().catch(error=>console.warn('JOINT read-state update failed:',error));")
    init_state_write = "await client.from('joint_conversation_user_state').upsert({conversation_id:activeConversationId,user_id:user.id,is_hidden:false,is_unread:false,updated_at:new Date().toISOString()},{onConflict:'conversation_id,user_id'});"
    init_state_async = "client.from('joint_conversation_user_state').upsert({conversation_id:activeConversationId,user_id:user.id,is_hidden:false,is_unread:false,updated_at:new Date().toISOString()},{onConflict:'conversation_id,user_id'}).then(result=>{if(result.error)console.warn('JOINT conversation state could not be refreshed:',result.error);}).catch(error=>console.warn('JOINT conversation state update failed:',error));"
    text = text.replace(init_state_write, init_state_async, 1)
    text = text.replace("const url=await androidStickerMediaUrl(sticker);", "const url=await jointChatWithTimeout(androidStickerMediaUrl(sticker),10000,'Sticker link request timed out.');", 1)
    text = text.replace("const poster=await androidStickerPosterUrl(sticker);", "const poster=await jointChatWithTimeout(androidStickerPosterUrl(sticker),10000,'Sticker thumbnail request timed out.');", 1)
    text = text.replace("const url=await mediaUrl(row);", "const url=await jointChatWithTimeout(mediaUrl(row),10000,'Message media link request timed out.');", 1)
    text = text.replace("const poster=await privateChatThumbnailUrl(row);", "const poster=await jointChatWithTimeout(privateChatThumbnailUrl(row),10000,'Video thumbnail request timed out.');", 1)
    text = require_replace(text,
        "}catch(e){if(pendingOlderMessageIds.length){const failedIds=new Set(pendingOlderMessageIds);",
        "}catch(e){if(pendingOlderMessageIds.length){olderPageRenderFailed=true;const failedIds=new Set(pendingOlderMessageIds);",
        "V16 signal failed older-page render")

    pagination_pattern = re.compile(r"  async function loadOlderMessages\(\)\{.*?\n  \}\n  function bindAndroidPrivateMediaFallbacks", re.S)
    pagination_replacement = r'''  async function loadOlderMessages(){
    const target=$('jconv-messages');
    if(loadingOlderMessages||!hasOlderMessages||!target||!activeConversationId)return;
    if(loadingMessages){setTimeout(()=>{if(activeConversationId&&hasOlderMessages)loadOlderMessages();},300);return;}
    const conversationId=activeConversationId;
    const loaded=[...olderMessages,...(window.jointLatestChatRows||[])].filter(Boolean);
    const compare=(a,b)=>new Date(a.created_at)-new Date(b.created_at)||String(a.id).localeCompare(String(b.id));
    const cursor=olderCursor||loaded.reduce((found,row)=>!found||compare(row,found)<0?row:found,null);
    if(!cursor)return;
    const cursorTime=String(cursor.created_at||''),cursorId=String(cursor.id||'');
    if(!cursorTime||!cursorId)return;
    const viewport=target.getBoundingClientRect();
    const visibleAnchor=[...target.querySelectorAll('[data-message-id]')].find(node=>{const rect=node.getBoundingClientRect();return rect.bottom>viewport.top+1&&rect.top<viewport.bottom;});
    pendingOlderAnchor=visibleAnchor?{id:String(visibleAnchor.dataset.messageId),top:visibleAnchor.getBoundingClientRect().top-viewport.top}:null;
    loadingOlderMessages=true;olderPageRenderFailed=false;
    const loader=target.querySelector('[data-load-older]');
    if(loader){loader.hidden=false;loader.classList.add('is-loading');loader.classList.remove('is-error');const label=loader.querySelector('.jconv-older-label');if(label)label.textContent='Preparing older messages';}
    let freshIds=[];
    try{
      const request=client.from('joint_messages').select('*')
        .eq('conversation_id',conversationId)
        .or('created_at.lt.'+cursorTime+',and(created_at.eq.'+cursorTime+',id.lt.'+cursorId+')')
        .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(13);
      const r=await jointChatWithTimeout(request,12000,'Older-message request timed out.');
      if(r.error)throw r.error;
      if(activeConversationId!==conversationId)return;
      const data=r.data||[],page=data.slice(0,12).reverse();
      const known=new Set([...olderMessages,...(window.jointLatestChatRows||[])].filter(Boolean).map(row=>String(row.id)));
      const fresh=page.filter(row=>!known.has(String(row.id)));
      const hasMore=data.length>12;
      if(!fresh.length){
        if(page.length)olderCursor=page[0];
        olderHistoryExhausted=!hasMore;hasOlderMessages=hasMore;
        if(hasMore)setTimeout(()=>{if(activeConversationId===conversationId&&hasOlderMessages)loadOlderMessages();},0);
        return;
      }
      await verifyOlderPageMedia(fresh,conversationId);
      if(activeConversationId!==conversationId)return;
      freshIds=fresh.map(row=>String(row.id));
      pendingOlderMessageIds=freshIds;
      olderMessages=[...fresh,...olderMessages];
      olderHistoryExhausted=!hasMore;hasOlderMessages=hasMore;
      await loadMessages(true);
      if(olderPageRenderFailed)throw new Error('The prepared older-message batch could not be displayed.');
      olderCursor=page[0]||fresh[0];
    }catch(error){
      if(freshIds.length){const failed=new Set(freshIds);olderMessages=olderMessages.filter(row=>!failed.has(String(row.id)));}
      pendingOlderMessageIds=[];pendingOlderAnchor=null;olderPageRenderFailed=false;hasOlderMessages=true;olderHistoryExhausted=false;
      console.warn('Could not load older private-chat messages:',error);
      say('Older messages are waiting for a stable connection. JOINT navigation remains available.',true);
      const failedLoader=target.querySelector('[data-load-older]');
      if(failedLoader){failedLoader.hidden=false;failedLoader.classList.remove('is-loading');failedLoader.classList.add('is-error');const label=failedLoader.querySelector('.jconv-older-label');if(label)label.textContent='Connection interrupted — retrying when available';}
      window.addEventListener('online',()=>{if(activeConversationId===conversationId&&hasOlderMessages)loadOlderMessages();},{once:true});
    }finally{
      loadingOlderMessages=false;
      const currentLoader=target.querySelector('[data-load-older]');
      if(currentLoader&&!currentLoader.classList.contains('is-error')){currentLoader.classList.remove('is-loading');currentLoader.hidden=true;}
    }
  }
  function bindAndroidPrivateMediaFallbacks'''
    text, count = pagination_pattern.subn(pagination_replacement, text, count=1)
    if count != 1:raise SystemExit("V16 pagination: expected exactly one loadOlderMessages function.")

    # Keep existing media DOM mounted on routine polls and append only genuinely new messages.
    old_article = 'data-message-id="${esc(m.id)}">'
    new_article = 'data-message-id="${esc(m.id)}" data-message-updated="${esc(m.updated_at||\'\')}">'
    text = require_replace(text, old_article, new_article, "V16 message update identity")
    old_render_rows = "const prependOnly=pendingOlderMessageIds.length>0&&!!target.querySelector('[data-message-id]');const renderRows=prependOnly?rows.filter(message=>pendingOlderMessageIds.includes(String(message.id))):roots;let html=await renderMessagesInChunks(renderRows,m=>renderOne(m),6);"
    new_render_rows = r'''const existingBubbles=[...target.querySelectorAll('[data-message-id]')];
      const existingById=new Map(existingBubbles.map(node=>[String(node.dataset.messageId),node]));
      const existingIds=new Set(existingById.keys());
      const unchangedExisting=existingBubbles.length>0&&existingBubbles.every(node=>{const row=rows.find(item=>String(item.id)===String(node.dataset.messageId));return !!row&&String(node.dataset.messageUpdated||'')===String(row.updated_at||'');});
      const allRowsAlreadyMounted=rows.length===existingBubbles.length&&unchangedExisting&&rows.every(row=>existingIds.has(String(row.id)));
      if(allRowsAlreadyMounted&&!pendingOlderMessageIds.length){
        for(const row of rows){
          const bubble=existingById.get(String(row.id));if(!bubble)continue;
          const oldReactions=bubble.querySelector('.jconv-reactions'),newReactions=reactionMarkup(row);
          if(oldReactions){if(newReactions)oldReactions.outerHTML=newReactions;else oldReactions.remove();}
          else if(newReactions){const actions=bubble.querySelector('.jconv-message-actions');if(actions)actions.insertAdjacentHTML('beforebegin',newReactions);else bubble.insertAdjacentHTML('beforeend',newReactions);}
          if(row.sender_id===user.id){const receipt=bubble.querySelector('.jconv-receipt');if(receipt){const read=!!(readReceiptAt&&new Date(readReceiptAt)>=new Date(row.created_at));receipt.textContent=read?'✓✓':'✓';receipt.classList.toggle('is-read',read);receipt.title=read?'Read':'Sent';}}
        }
        lastRenderedSignature=signature;saveConversationSnapshot();say('');bindRenderedMessages(target,reactionsData);
        markConversationRead().catch(error=>console.warn('JOINT read-state update failed:',error));
        if(window.jointRefreshMessageBadge)window.jointRefreshMessageBadge();
        return;
      }
      const appendRows=rows.filter(row=>!existingIds.has(String(row.id)));
      const newestMounted=rows.filter(row=>existingIds.has(String(row.id))).reduce((latest,row)=>!latest||new Date(row.created_at)>new Date(latest.created_at)||(new Date(row.created_at).getTime()===new Date(latest.created_at).getTime()&&String(row.id)>String(latest.id))?row:latest,null);
      const appendOnly=!pendingOlderMessageIds.length&&unchangedExisting&&appendRows.length>0&&!!newestMounted&&(new Date(appendRows[0].created_at)>new Date(newestMounted.created_at)||(new Date(appendRows[0].created_at).getTime()===new Date(newestMounted.created_at).getTime()&&String(appendRows[0].id)>String(newestMounted.id)));
      const prependOnly=pendingOlderMessageIds.length>0&&existingBubbles.length>0;
      const renderRows=prependOnly?rows.filter(message=>pendingOlderMessageIds.includes(String(message.id))):appendOnly?appendRows:roots;
      let html=await renderMessagesInChunks(renderRows,m=>renderOne(m),6);'''
    text = require_replace(text, old_render_rows, new_render_rows, "V16 incremental chat DOM updates")
    old_branch = "}else{target.innerHTML=(hasOlderMessages?"
    new_branch = "}else if(appendOnly){const holder=document.createElement('div');holder.innerHTML=html;const fragment=document.createDocumentFragment();while(holder.firstChild)fragment.appendChild(holder.firstChild);target.appendChild(fragment);}else{try{target._jointChatMediaObserver?.disconnect();}catch(_){}target._jointChatMediaObserver=null;target.innerHTML=(hasOlderMessages?"
    text = require_replace(text, old_branch, new_branch, "V16 append new messages without rebuilding prior media")

    # Voice notes must wait for playable data instead of calling play() immediately after load().
    old_audio_click = "button.onclick=()=>{if(!audio.src&&audio.dataset.src){audio.src=audio.dataset.src;audio.removeAttribute('data-src');audio.load();}if(audio.paused)audio.play().catch(()=>say('Could not play this voice note. Check your connection and try again.',true));else audio.pause();};"
    new_audio_click = r'''button.onclick=()=>{
        if(!audio.src&&audio.dataset.src){audio.src=audio.dataset.src;audio.removeAttribute('data-src');audio.load();}
        if(!audio.paused){audio.pause();return;}
        const play=()=>audio.play().catch(error=>{console.warn('JOINT voice-note playback failed:',error);say('Could not play this voice note yet. Check your connection and tap play to retry.',true);});
        if(audio.readyState>=2){play();return;}
        if(button.dataset.jointAudioWaiting==='1')return;
        button.dataset.jointAudioWaiting='1';button.disabled=true;
        let timer;
        const cleanup=()=>{clearTimeout(timer);audio.removeEventListener('canplay',ready);audio.removeEventListener('error',failed);audio.removeEventListener('stalled',failed);button.dataset.jointAudioWaiting='0';button.disabled=false;};
        const ready=()=>{cleanup();play();};
        const failed=()=>{cleanup();say('This voice note could not load. JOINT is still available; check your connection and retry playback.',true);};
        audio.addEventListener('canplay',ready,{once:true});audio.addEventListener('error',failed,{once:true});audio.addEventListener('stalled',failed,{once:true});
        timer=setTimeout(failed,15000);
        if(audio.readyState===0&&audio.src){try{audio.load();}catch(_){} }
      };'''
    text = require_replace(text, old_audio_click, new_audio_click, "V16 wait for voice-note readiness")
    text = text.replace("audio.addEventListener('ended',()=>{sync();if(refreshMessagesAfterLoad)loadMessages(true);});", "audio.addEventListener('ended',sync);")

    lazy_pattern = re.compile(r"  function bindLazyChatMedia\(target\)\{.*?\n  \}", re.S)
    lazy_replacement = r'''  function bindLazyChatMedia(target){
    if(!target)return;
    const attach=el=>{
      if(!el||!el.isConnected||el.dataset.jointMediaAttached==='1')return;
      const source=String(el.dataset.src||'').trim();if(!source)return;
      el.dataset.jointMediaAttached='1';el.src=source;el.removeAttribute('data-src');
      if(el.tagName==='VIDEO'||el.tagName==='AUDIO'){try{el.load();}catch(error){console.warn('JOINT media load could not start:',error);}}
    };
    const activate=el=>{
      if(!el)return;
      const isSticker=el.matches('[data-joint-sticker-animation="1"]');
      if(isSticker&&el.dataset.jointStickerReadyBound!=='1'){
        el.dataset.jointStickerReadyBound='1';
        const playWhenReady=()=>{if(el.isConnected&&el.getBoundingClientRect().width>0)el.play().catch(()=>{});};
        el.addEventListener('canplay',playWhenReady);
        el.addEventListener('loadeddata',playWhenReady);
      }
      attach(el);
      if(isSticker&&el.readyState>=2)el.play().catch(()=>{});
    };
    const media=[...target.querySelectorAll('video[data-src],audio[data-src],video[data-joint-sticker-animation="1"]')];
    if('IntersectionObserver' in window){
      let observer=target._jointChatMediaObserver;
      if(!observer){
        observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
          const el=entry.target;
          if(entry.isIntersecting)activate(el);
          else if(el.matches('[data-joint-sticker-animation="1"]'))el.pause();
        }),{root:target,rootMargin:'700px 0px',threshold:0.01});
        target._jointChatMediaObserver=observer;
      }
      media.forEach(el=>{if(el.dataset.jointMediaObserved==='1')return;el.dataset.jointMediaObserved='1';observer.observe(el);});
      requestAnimationFrame(()=>{
        const rootRect=target.getBoundingClientRect();
        media.forEach(el=>{const rect=el.getBoundingClientRect();if(rect.bottom>=rootRect.top-700&&rect.top<=rootRect.bottom+700)activate(el);});
      });
    }else media.forEach(activate);
    target.querySelectorAll('[data-audio-play]').forEach(button=>{
      if(button.dataset.jointAudioAttachBound==='1')return;button.dataset.jointAudioAttachBound='1';
      button.addEventListener('click',()=>{const audio=button.closest('.jconv-audio-wrap')?.querySelector('audio');if(audio)activate(audio);},{capture:true});
    });
    target.querySelectorAll('img[data-joint-media-fallback],video[data-joint-media-fallback],audio[data-joint-media-fallback]').forEach(media=>{
      if(media.dataset.jointRetryBound==='1')return;media.dataset.jointRetryBound='1';
      media.addEventListener('error',()=>{if(navigator.onLine)media.dataset.jointRetryFailed='1';},{once:true});
    });
  }'''
    text, lazy_count = lazy_pattern.subn(lazy_replacement, text, count=1)
    if lazy_count != 1:raise SystemExit("V16 sticker/media activation: expected one lazy-media binder.")
    text = text.replace("}else{target.innerHTML=(hasOlderMessages?", "}else{try{target._jointChatMediaObserver?.disconnect();}catch(_){}target._jointChatMediaObserver=null;target.innerHTML=(hasOlderMessages?", 1)
    text = text.replace('alt="Sticker" loading="lazy" decoding="async"', 'alt="Sticker" loading="eager" decoding="async"')
    text = text.replace(MARKER, V16_CHAT_MARKER, 1)
    path.write_text(text, encoding="utf-8")



VOICE_V17_MARKER = "/* JOINT_ANDROID_CHAT_VOICE_V17 */"

def patch_v17_private_chat_voice(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if VOICE_V17_MARKER in text:
        return

    # Select an audio container/codec explicitly instead of relying on the
    # Android WebView's implicit MediaRecorder default. Keep a closure-bound
    # recorder reference so stop/final-data events cannot read a stale global.
    old_recorder = "recorder=new MediaRecorder(voiceRecordingStream);voiceChunks=[];recorder.ondataavailable=e=>{if(e.data.size)voiceChunks.push(e.data);};recorder.onstop=()=>{voiceRecordingStream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;voicePreviewBlob=new Blob(voiceChunks,{type:recorder?.mimeType||'audio/webm'});"
    new_recorder = r'''const preferredVoiceMimes=['audio/webm;codecs=opus','audio/webm','audio/mp4'];
      let selectedVoiceMime='';
      try{selectedVoiceMime=preferredVoiceMimes.find(type=>MediaRecorder.isTypeSupported?.(type))||'';}catch(_){selectedVoiceMime='';}
      const activeVoiceRecorder=selectedVoiceMime?new MediaRecorder(voiceRecordingStream,{mimeType:selectedVoiceMime}):new MediaRecorder(voiceRecordingStream);
      recorder=activeVoiceRecorder;voiceChunks=[];
      activeVoiceRecorder.ondataavailable=e=>{if(e.data&&e.data.size)voiceChunks.push(e.data);};
      activeVoiceRecorder.onerror=e=>{console.error('JOINT private voice recorder error:',e);say('Voice recording encountered an error. Try recording again.',true);};
      activeVoiceRecorder.onstop=()=>{voiceRecordingStream?.getTracks().forEach(t=>t.stop());voiceRecordingStream=null;const actualVoiceMime=activeVoiceRecorder.mimeType||voiceChunks.find(chunk=>chunk.type)?.type||'audio/webm';voicePreviewBlob=new Blob(voiceChunks,{type:actualVoiceMime});'''
    if text.count(old_recorder) != 1:
        raise SystemExit(f"V17 voice recorder: expected one main recorder setup, found {text.count(old_recorder)}.")
    text = text.replace(old_recorder, new_recorder, 1)
    old_start = "recorder.start();$('jconv-record-voice').hidden=false;"
    new_start = "activeVoiceRecorder.start(250);$('jconv-record-voice').hidden=false;"
    if text.count(old_start) != 1:
        raise SystemExit(f"V17 voice recorder start: expected one main recorder start, found {text.count(old_start)}.")
    text = text.replace(old_start, new_start, 1)

    # Validate both the captured Blob and its uploaded Storage object before
    # inserting a database message. A broken/unsupported recording therefore
    # cannot appear as a sent-but-unplayable chat bubble.
    send_pattern = re.compile(r"  async function sendRecordedVoice\(\)\{.*?(?=\n  function stopVoice)", re.S)
    matches = list(send_pattern.finditer(text))
    if len(matches) != 1:
        raise SystemExit(f"V17 voice send: expected one sendRecordedVoice function, found {len(matches)}.")
    replacement = r'''  async function verifyPrivateVoiceSource(source,label='Voice note',timeoutMs=15000){
    if(!source)throw new Error(label+' has no playable media URL.');
    const audio=document.createElement('audio');
    audio.preload='auto';audio.muted=true;audio.playsInline=true;
    return await new Promise((resolve,reject)=>{
      let settled=false,timer=null;
      const cleanup=()=>{
        clearTimeout(timer);
        audio.removeEventListener('canplay',ready);
        audio.removeEventListener('loadeddata',ready);
        audio.removeEventListener('error',failed);
        audio.removeEventListener('abort',failed);
        audio.removeEventListener('stalled',stalled);
        try{audio.pause();audio.removeAttribute('src');audio.load();}catch(_){}
      };
      const finish=(error)=>{if(settled)return;settled=true;cleanup();error?reject(error):resolve(true);};
      const ready=()=>{if(audio.readyState>=2)finish();};
      const failed=()=>{const code=audio.error?.code||0;finish(new Error(label+' could not be decoded by this device (audio error '+code+'). The recording was not sent.'));};
      const stalled=()=>{if(audio.error)failed();};
      audio.addEventListener('canplay',ready);
      audio.addEventListener('loadeddata',ready);
      audio.addEventListener('error',failed);
      audio.addEventListener('abort',failed);
      audio.addEventListener('stalled',stalled);
      timer=setTimeout(()=>finish(new Error(label+' did not become playable before the check timed out. Check your connection and try again.')),timeoutMs);
      audio.src=source;
      try{audio.load();}catch(error){finish(error);}
    });
  }
  async function sendRecordedVoice(){
    if(!voicePreviewBlob)return;
    const button=$('jconv-send-voice');if(button.disabled)return;button.disabled=true;
    let uploadedPath=null,pendingId=null,pendingAudioUrl='',chatPreviewUrl='',inserted=false;
    try{
      if(!activeConversationId||!user?.id)throw new Error('Open a chat before sending.');
      const blob=voicePreviewBlob;
      if(!blob.size)throw new Error('The recording is empty. Please record again.');
      const mime=String(blob.type||'audio/webm').toLowerCase();
      const ext=mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm';
      const file=new File([blob],`voice-note.${ext}`,{type:mime});
      pendingAudioUrl=URL.createObjectURL(blob);
      say('Checking voice note…');
      await verifyPrivateVoiceSource(pendingAudioUrl,'Your recorded voice note');

      uploadedPath=`private/${activeConversationId}/${user.id}/${crypto.randomUUID()}.${ext}`;
      say('Uploading voice note…');
      const upload=await withTimeout(client.storage.from('joint-chat-media').upload(uploadedPath,file,{contentType:mime,upsert:false}),45000);
      if(upload.error)throw upload.error;

      say('Verifying uploaded voice note…');
      const signed=await withTimeout(client.storage.from('joint-chat-media').createSignedUrl(uploadedPath,900),12000);
      if(signed.error)throw signed.error;
      const remoteUrl=signed.data?.signedUrl||'';
      if(!remoteUrl)throw new Error('The uploaded voice note did not receive a playable link. It was not sent.');
      await verifyPrivateVoiceSource(remoteUrl,'The uploaded voice note');

      pendingId='pending-'+crypto.randomUUID();
      chatPreviewUrl=URL.createObjectURL(blob);
      appendOptimisticMessage({body:'Voice note',message_type:'audio',media_preview_url:pendingAudioUrl},pendingId);
      const ok=await insertMessage({body:'Voice note',message_type:'audio',media_path:uploadedPath,media_preview_url:chatPreviewUrl,pending_message_id:pendingId,reply_to_message_id:activeReplyToId});
      if(!ok)throw new Error('The voice note could not be saved to this conversation. Your recording is still available.');
      inserted=true;
      if(pendingAudioUrl){URL.revokeObjectURL(pendingAudioUrl);pendingAudioUrl='';}
      setTimeout(()=>{try{URL.revokeObjectURL(chatPreviewUrl);}catch(_){}},120000);
      voicePreviewBlob=null;voiceChunks=[];
      if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl='';
      const preview=$('jconv-voice-preview');if(preview){preview.pause();preview.removeAttribute('src');preview.hidden=true;}
      $('jconv-send-voice').hidden=true;$('jconv-cancel-voice').hidden=true;
      $('jconv-record-voice').hidden=false;$('jconv-record-voice').disabled=false;$('jconv-record-voice').textContent='🎙️ Voice note';
      clearActiveReplyTarget();say('Voice note sent and verified.');
    }catch(error){
      console.error('JOINT private voice note send/verification failed:',error);
      if(pendingId&&!inserted)$('jconv-messages')?.querySelector('[data-message-id="'+CSS.escape(pendingId)+'"]')?.remove();
      if(pendingAudioUrl)try{URL.revokeObjectURL(pendingAudioUrl);}catch(_){}
      if(chatPreviewUrl)try{URL.revokeObjectURL(chatPreviewUrl);}catch(_){}
      if(uploadedPath&&!inserted){try{await withTimeout(client.storage.from('joint-chat-media').remove([uploadedPath]),10000);}catch(cleanupError){console.warn('JOINT failed to clean up an unverified voice upload:',cleanupError);}}
      say((error?.message||'Voice note could not be verified.')+' Your recording is still available; you can retry without recording again.',true);
    }finally{button.disabled=false;}
  }
'''
    text = text[:matches[0].start()] + replacement + text[matches[0].end():]
    if MARKER in text:
        text = text.replace(MARKER, MARKER + "\n" + VOICE_V17_MARKER, 1)
    else:
        text = VOICE_V17_MARKER + "\n" + text
    path.write_text(text, encoding="utf-8")


CHAT_V18_MARKER = "/* JOINT_ANDROID_CHAT_RECOVERY_V18 */"

def patch_v18_private_chat_recovery(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if CHAT_V18_MARKER in text:
        return

    # Recovery is scoped to the private-chat page. Normal request failures use
    # bounded exponential retries; only a repeated, sustained failure can cause
    # one guarded reload of the conversation page (never the whole JOINT app).
    recovery = r'''let jointChatFailureStreak=0,jointChatRecoveryTimer=null,jointChatRecoveryBusy=false;
  function scheduleJointChatRecovery(reason){
    jointChatFailureStreak=Math.min(10,jointChatFailureStreak+1);
    if(jointChatRecoveryTimer||!activeConversationId)return;
    const delay=Math.min(30000,1000*Math.pow(2,Math.min(jointChatFailureStreak-1,5)));
    jointChatRecoveryTimer=setTimeout(()=>{
      jointChatRecoveryTimer=null;
      if(!activeConversationId)return;
      if(jointChatFailureStreak>=6){
        const key='joint_chat_recovery_reload_'+activeConversationId;
        let last=0;try{last=Number(sessionStorage.getItem(key)||0);}catch(_){}
        if(Date.now()-last>180000){
          try{sessionStorage.setItem(key,String(Date.now()));}catch(_){}
          console.warn('JOINT private chat remains unresponsive; performing one guarded conversation-page recovery.',reason);
          location.reload();return;
        }
      }
      if(jointChatRecoveryBusy)return;
      jointChatRecoveryBusy=true;
      const root=$('jconv-messages');
      try{root?._jointChatMediaObserver?.disconnect();}catch(_){}
      if(root)root._jointChatMediaObserver=null;
      loadingMessages=false;refreshMessagesAfterLoad=false;lastRenderedSignature='';
      Promise.resolve().then(()=>loadMessages(true)).catch(error=>console.warn('JOINT private-chat recovery retry failed:',error)).finally(()=>{jointChatRecoveryBusy=false;});
    },delay);
  }
  function clearJointChatRecovery(){
    jointChatFailureStreak=0;
    if(jointChatRecoveryTimer){clearTimeout(jointChatRecoveryTimer);jointChatRecoveryTimer=null;}
  }
  '''
    # Insert helpers before init, after the existing say() helper.
    say_anchor = "  async function init(){"
    if text.count(say_anchor)!=1: raise SystemExit('V18: could not find chat init anchor.')
    text=text.replace(say_anchor,recovery+say_anchor,1)

    # A slow private visibility query must not abort chat UI or block the
    # navigation. Do not render unfiltered rows on failure: keep the last known
    # DOM (including optimistic sent media) and retry safely in the background.
    old = "const dr=await jointChatWithTimeout(client.from('joint_message_user_deletions').select('message_id').eq('user_id',user.id).in('message_id',ids),10000,'Message visibility request timed out.');if(dr.error)throw dr.error;deletedForMe=new Set((dr.data||[]).map(x=>String(x.message_id)));"
    new = r'''let dr;
        try{
          dr=await jointChatWithTimeout(client.from('joint_message_user_deletions').select('message_id').eq('user_id',user.id).in('message_id',ids),8000,'Message visibility request timed out.');
          if(dr.error)throw dr.error;
          deletedForMe=new Set((dr.data||[]).map(x=>String(x.message_id)));
        }catch(visibilityError){
          console.warn('JOINT private-chat visibility check delayed; keeping the last safe message view.',visibilityError);
          refreshMessagesAfterLoad=false;
          say('Chat is reconnecting. Your messages and navigation remain available.',true);
          scheduleJointChatRecovery('message visibility');
          return;
        }'''
    if text.count(old)!=1: raise SystemExit(f'V18: expected one V16 visibility query, found {text.count(old)}.')
    text=text.replace(old,new,1)

    # Count other hard refresh failures too; a successful render resets the
    # watchdog. Never make read receipts or the conversation timestamp a gate.
    old_catch = "}catch(e){if(pendingOlderMessageIds.length){olderPageRenderFailed=true;const failedIds=new Set(pendingOlderMessageIds);olderMessages=olderMessages.filter(row=>!failedIds.has(String(row.id)));hasOlderMessages=true;olderHistoryExhausted=false;}pendingOlderMessageIds=[];pendingOlderAnchor=null;console.error(e);say('Messages could not be refreshed: '+String(e?.message||e)+' (check private-chat tables and permissions).',true);}"
    new_catch = "}catch(e){pendingOlderMessageIds=[];pendingOlderAnchor=null;console.error('JOINT private-chat refresh failed:',e);say('Chat is reconnecting. You can continue using JOINT navigation.',true);scheduleJointChatRecovery('message refresh');}"
    if text.count(old_catch)!=1: raise SystemExit(f'V18: expected one V16 private-chat refresh catch, found {text.count(old_catch)}.')
    text=text.replace(old_catch,new_catch,1)

    # Ensure recently sent voice notes fetch metadata immediately so the
    # duration is shown without requiring app minimize/restore or first play.
    audio_anchor = "  function bindAudioMenus(target){\n    target.querySelectorAll('[data-audio-play]')"
    audio_new = r'''  function bindAudioMenus(target){
    const recentAudio=[...target.querySelectorAll('.jconv-audio-wrap audio[data-src]')].slice(-3);
    recentAudio.forEach(audio=>{try{audio.preload='metadata';audio.src=audio.dataset.src;audio.removeAttribute('data-src');audio.load();}catch(error){console.warn('JOINT recent voice-note metadata preload deferred.',error);}});
    target.querySelectorAll('[data-audio-play]')'''
    if text.count(audio_anchor)!=1: raise SystemExit(f'V18: expected one audio binder anchor, found {text.count(audio_anchor)}.')
    text=text.replace(audio_anchor,audio_new,1)

    # Reset the watchdog only after the full render/bind sequence succeeded.
    success_anchor = "saveConversationSnapshot();say('');bindRenderedMessages(target,reactionsData);bindAudioMenus(target);"
    success_new = "saveConversationSnapshot();clearJointChatRecovery();say('');bindRenderedMessages(target,reactionsData);bindAudioMenus(target);"
    if text.count(success_anchor)!=1: raise SystemExit(f'V18: expected one successful render anchor, found {text.count(success_anchor)}.')
    text=text.replace(success_anchor,success_new,1)

    # Do not let a queued refresh immediately spin after a visibility timeout.
    # The retry timer owns the next attempt.
    text=text.replace("if(refreshMessagesAfterLoad){refreshMessagesAfterLoad=false;queueMicrotask(()=>loadMessages(true));}",
                      "if(refreshMessagesAfterLoad){refreshMessagesAfterLoad=false;queueMicrotask(()=>loadMessages(true).catch(error=>scheduleJointChatRecovery(error)));}",1)

    text = CHAT_V18_MARKER + "\n" + text
    path.write_text(text,encoding="utf-8")

def patch_v16_conversation_css(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    marker = "<!-- /* JOINT_ANDROID_CHAT_CSS_V16 */ -->"
    if marker in text:return
    css = r'''<style id="joint-chat-v16-stability">
.jconv-sticker-message{display:block!important;width:clamp(76px,20vw,100px)!important;height:clamp(76px,20vw,100px)!important;min-width:76px!important;min-height:76px!important;max-width:100px!important;max-height:100px!important;object-fit:contain!important;object-position:center!important;background:transparent!important;vertical-align:middle!important}
.jconv-bubble video.jconv-sticker-message{aspect-ratio:1/1!important}
.jconv-messages{overflow-anchor:none!important;overscroll-behavior:contain!important;touch-action:pan-y!important}
.jconv-older-loader{pointer-events:none!important}
</style>
'''
    if "</head>" not in text:raise SystemExit("V16 CSS: conversation.html has no </head> anchor.")
    text=text.replace("</head>",css+marker+"\n</head>",1)
    path.write_text(text,encoding="utf-8")



ANDROID_PROFILE_MODAL_FORWARD_V32 = "/* JOINT_ANDROID_PROFILE_MODAL_FORWARD_V32 */"

def patch_android_profile_modal_forward(assets: Path) -> None:
    """Android WebView: promote personal-profile comment/sticker/gift overlays to body-level layers."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Profile modal forward-layer patch V31: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PROFILE_MODAL_FORWARD_V32 in text:
        return
    anchor = "const commentToolsPanel=document.createElement('div');commentToolsPanel.hidden=true;"
    if text.count(anchor) != 1:
        raise SystemExit("Profile modal forward-layer patch V31: sticker/gift picker anchor not found exactly once.")
    text = text.replace(anchor, "const commentToolsPanel=document.createElement('div');commentToolsPanel.className='joint-comment-tools-panel';commentToolsPanel.hidden=true;", 1)
    addition = r"""
/* JOINT_ANDROID_PROFILE_MODAL_FORWARD_V32 */
(()=>{'use strict';
  if(window.__jointAndroidProfileModalForwardV32)return;
  window.__jointAndroidProfileModalForwardV32=true;
  const isPersonalProfileNode=node=>{
    if(!node||!node.closest)return false;
    return !!node.closest('#joint-own-posts');
  };
  const promote=node=>{
    if(!node||node.nodeType!==1||!isPersonalProfileNode(node))return;
    const isCommentSheet=node.classList.contains('joint-own-comment-sheet');
    const isStickerGiftPicker=node.classList.contains('joint-comment-tools-panel');
    const isStickerPreview=node.classList.contains('joint-sticker-preview-overlay');
    if(!(isCommentSheet||isStickerGiftPicker||isStickerPreview))return;
    if(node.parentElement!==document.body)document.body.appendChild(node);
    node.style.setProperty('position','fixed','important');
    /* Keep the comment sheet underneath the sticker/gift picker.
       Android WebView can otherwise paint the comment sheet above it
       when both overlays share the same maximum z-index. */
    const overlayZ=isStickerGiftPicker?'2147483647':(isCommentSheet?'2147483000':'2147483600');
    node.style.setProperty('z-index',overlayZ,'important');
    node.style.setProperty('isolation','isolate','important');
  };
  const scan=root=>{
    if(!root||root.nodeType!==1)return;
    promote(root);
    root.querySelectorAll?.('.joint-own-comment-sheet,.joint-comment-tools-panel,.joint-sticker-preview-overlay').forEach(promote);
  };
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes')scan(record.target);
      for(const node of record.addedNodes)scan(node);
    }
  });
  observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden']});
  document.addEventListener('click',()=>requestAnimationFrame(()=>scan(document.querySelector('#joint-own-posts'))),true);
  scan(document.querySelector('#joint-own-posts'));
})();
"""
    social.write_text(text + "\n" + addition, encoding="utf-8")




ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V35 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V35 */"

def patch_android_personal_profile_comment_composer_avatar_v35(assets: Path) -> None:
    """Android-only: align the avatar inside the personal profile own-post composer capsule."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment composer avatar V35: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V35 in text:
        return
    addition = r'''
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_AVATAR_V35 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentComposerAvatarV35)return;
 window.__jointAndroidPersonalProfileCommentComposerAvatarV35=true;
 const style=document.createElement('style');
 style.id='joint-android-personal-profile-comment-composer-avatar-v35';
 style.textContent=`
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer,
 #joint-own-posts .joint-comment-composer{
   display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;
   align-items:center!important;justify-content:flex-start!important;
   gap:6px!important;width:100%!important;min-width:0!important;
   box-sizing:border-box!important;
 }
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer input,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer textarea,
 #joint-own-posts .joint-comment-composer input,
 #joint-own-posts .joint-comment-composer textarea{
   order:1!important;flex:1 1 0!important;width:0!important;min-width:0!important;
   margin:0!important;text-align:left!important;
 }
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer .joint-comment-avatar,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer .comment-avatar,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer .user-avatar,
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer .avatar,
 #joint-own-posts .joint-comment-composer .joint-comment-avatar,
 #joint-own-posts .joint-comment-composer .comment-avatar,
 #joint-own-posts .joint-comment-composer .user-avatar,
 #joint-own-posts .joint-comment-composer .avatar{
   order:0!important;flex:0 0 36px!important;width:36px!important;height:36px!important;
   min-width:36px!important;min-height:36px!important;max-width:36px!important;max-height:36px!important;
   position:relative!important;left:auto!important;right:auto!important;top:auto!important;bottom:auto!important;
   inset:auto!important;transform:none!important;align-self:center!important;
   margin:0 2px 0 0!important;float:none!important;justify-self:start!important;
 }
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer>button,
 #joint-own-posts .joint-comment-composer>button{
   order:2!important;flex:0 0 30px!important;width:30px!important;min-width:30px!important;
   margin:0!important;position:relative!important;left:auto!important;right:auto!important;
   transform:none!important;
 }
 body:has(#joint-own-posts) .joint-own-comment-sheet .joint-comment-composer .joint-comment-sticker-draft,
 #joint-own-posts .joint-comment-composer .joint-comment-sticker-draft{
   order:0!important;flex:0 0 auto!important;
 }
 `;
 document.head.appendChild(style);
 const personalProfileActive=()=>!!document.querySelector('#joint-own-posts');
 const composers=()=>document.querySelectorAll('#joint-own-posts .joint-comment-composer,.joint-own-comment-sheet .joint-comment-composer');
 const align=composer=>{
   if(!personalProfileActive()||!composer)return;
   composer.style.setProperty('display','flex','important');
   composer.style.setProperty('flex-direction','row','important');
   composer.style.setProperty('flex-wrap','nowrap','important');
   composer.style.setProperty('align-items','center','important');
   composer.style.setProperty('justify-content','flex-start','important');
   composer.style.setProperty('gap','6px','important');
   composer.style.setProperty('width','100%','important');
   composer.style.setProperty('min-width','0','important');
   let avatar=composer.querySelector('.joint-comment-avatar,.comment-avatar,.user-avatar,.avatar,[data-comment-composer-avatar]');
   if(!avatar){
     const candidates=[...composer.children];
     avatar=candidates.find(el=>/avatar|profile/i.test(String(el.className||'')+' '+String(el.getAttribute?.('aria-label')||'')))||null;
   }
   if(!avatar){
     const profileImage=[...composer.querySelectorAll('img')].find(img=>!img.closest('.joint-comment-sticker-draft'));
     if(profileImage){
       avatar=profileImage;
       while(avatar.parentElement&&avatar.parentElement!==composer)avatar=avatar.parentElement;
       if(avatar.parentElement!==composer)avatar=null;
     }
   }
   if(avatar){
     avatar.style.setProperty('order','0','important');
     avatar.style.setProperty('flex','0 0 36px','important');
     avatar.style.setProperty('width','36px','important');
     avatar.style.setProperty('height','36px','important');
     avatar.style.setProperty('min-width','36px','important');
     avatar.style.setProperty('min-height','36px','important');
     avatar.style.setProperty('max-width','36px','important');
     avatar.style.setProperty('max-height','36px','important');
     avatar.style.setProperty('position','relative','important');
     avatar.style.setProperty('left','auto','important');
     avatar.style.setProperty('right','auto','important');
     avatar.style.setProperty('transform','none','important');
     avatar.style.setProperty('margin','0 2px 0 0','important');
     avatar.style.setProperty('align-self','center','important');
     const img=avatar.matches?.('img')?avatar:avatar.querySelector?.('img');
     if(img){
       img.style.setProperty('width','36px','important');img.style.setProperty('height','36px','important');
       img.style.setProperty('object-fit','cover','important');img.style.setProperty('border-radius','50%','important');
     }
   }
   const field=composer.querySelector('input,textarea');
   if(field){
     field.style.setProperty('order','1','important');
     field.style.setProperty('flex','1 1 0','important');
     field.style.setProperty('width','0','important');
     field.style.setProperty('min-width','0','important');
     field.style.setProperty('text-align','left','important');
     field.style.setProperty('margin','0','important');
   }
   composer.querySelectorAll(':scope>button').forEach(button=>{
     button.style.setProperty('order','2','important');
     button.style.setProperty('flex','0 0 30px','important');
     button.style.setProperty('width','30px','important');
     button.style.setProperty('min-width','30px','important');
     button.style.setProperty('margin','0','important');
   });
 };
 const scan=()=>{if(personalProfileActive())composers().forEach(align);};
 scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});
})();
'''
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")



ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_LAYOUT_V36 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_LAYOUT_V36 */"

def patch_android_personal_profile_comment_composer_layout_v36(assets: Path) -> None:
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment composer layout V36: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_LAYOUT_V36 in text:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_LAYOUT_V36 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentComposerLayoutV36)return;
 window.__jointAndroidPersonalProfileCommentComposerLayoutV36=true;
 const isOwnProfile=()=>!!document.querySelector('#joint-own-posts');
 const composers=()=>document.querySelectorAll('#joint-own-posts .joint-comment-composer,.joint-own-comment-sheet .joint-comment-composer');
 const layout=composer=>{
   if(!isOwnProfile()||!composer)return;
   const field=composer.querySelector('textarea,input');
   const plus=[...composer.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||'').toLowerCase().includes('add sticker'));
   let avatar=composer.querySelector('.joint-comment-avatar,.comment-avatar,.user-avatar,.avatar,[data-comment-composer-avatar]');
   if(!avatar){
     const img=[...composer.querySelectorAll('img')].find(i=>!i.closest('.joint-comment-sticker-draft'));
     if(img){avatar=img;while(avatar.parentElement&&avatar.parentElement!==composer)avatar=avatar.parentElement;if(avatar.parentElement!==composer)avatar=null;}
   }
   if(!avatar||!field||!plus)return;
   composer.style.setProperty('display','grid','important');
   composer.style.setProperty('grid-template-columns','36px minmax(0,1fr) 30px','important');
   composer.style.setProperty('grid-template-rows','auto','important');
   composer.style.setProperty('align-items','center','important');
   composer.style.setProperty('justify-content','stretch','important');
   composer.style.setProperty('column-gap','8px','important');
   composer.style.setProperty('row-gap','6px','important');
   composer.style.setProperty('width','100%','important');
   composer.style.setProperty('min-width','0','important');
   composer.style.setProperty('box-sizing','border-box','important');
   composer.style.setProperty('padding','7px 12px','important');
   composer.style.setProperty('border-radius','999px','important');
   avatar.style.setProperty('grid-column','1','important');
   avatar.style.setProperty('grid-row','1','important');
   avatar.style.setProperty('justify-self','start','important');
   avatar.style.setProperty('align-self','center','important');
   avatar.style.setProperty('position','relative','important');
   avatar.style.setProperty('inset','auto','important');
   avatar.style.setProperty('transform','none','important');
   avatar.style.setProperty('margin','0','important');
   avatar.style.setProperty('width','36px','important');
   avatar.style.setProperty('height','36px','important');
   avatar.style.setProperty('min-width','36px','important');
   avatar.style.setProperty('min-height','36px','important');
   avatar.style.setProperty('max-width','36px','important');
   avatar.style.setProperty('max-height','36px','important');
   avatar.style.setProperty('flex','none','important');
   avatar.style.setProperty('border-radius','50%','important');
   const avatarImg=avatar.matches?.('img')?avatar:avatar.querySelector?.('img');
   if(avatarImg){avatarImg.style.setProperty('width','36px','important');avatarImg.style.setProperty('height','36px','important');avatarImg.style.setProperty('object-fit','cover','important');avatarImg.style.setProperty('border-radius','50%','important');}
   field.style.setProperty('grid-column','2','important');
   field.style.setProperty('grid-row','1','important');
   field.style.setProperty('width','100%','important');
   field.style.setProperty('min-width','0','important');
   field.style.setProperty('max-width','100%','important');
   field.style.setProperty('flex','none','important');
   field.style.setProperty('margin','0','important');
   field.style.setProperty('text-align','left','important');
   field.style.setProperty('box-sizing','border-box','important');
   plus.style.setProperty('grid-column','3','important');
   plus.style.setProperty('grid-row','1','important');
   plus.style.setProperty('justify-self','end','important');
   plus.style.setProperty('align-self','center','important');
   plus.style.setProperty('position','relative','important');
   plus.style.setProperty('inset','auto','important');
   plus.style.setProperty('transform','none','important');
   plus.style.setProperty('margin','0','important');
   plus.style.setProperty('width','30px','important');
   plus.style.setProperty('min-width','30px','important');
   plus.style.setProperty('max-width','30px','important');
   plus.style.setProperty('flex','none','important');
   const sticker=composer.querySelector('.joint-comment-sticker-draft');
   if(sticker){sticker.style.setProperty('grid-column','1 / -1','important');sticker.style.setProperty('grid-row','2','important');}
 };
 const scan=()=>{if(isOwnProfile())composers().forEach(layout);};
 scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','hidden']});
})();
"""
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")


ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_SEND_V37 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_SEND_V37 */"

def patch_android_personal_profile_comment_composer_send_v37(assets: Path) -> None:
    """Android-only: keep avatar, input, plus, and send action in that left-to-right order."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment composer send V37: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_SEND_V37 in text:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_SEND_V37 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentComposerSendV37)return;
 window.__jointAndroidPersonalProfileCommentComposerSendV37=true;
 const ownProfile=()=>!!document.querySelector('#joint-own-posts');
 const composers=()=>document.querySelectorAll('#joint-own-posts .joint-comment-composer,.joint-own-comment-sheet .joint-comment-composer');
 const apply=composer=>{
   if(!ownProfile()||!composer)return;
   const field=composer.querySelector('textarea,input');
   const buttons=[...composer.querySelectorAll('button')];
   const plus=buttons.find(b=>(b.getAttribute('aria-label')||b.title||'').toLowerCase().includes('add sticker'));
   const send=buttons.find(b=>b!==plus&&(b.type==='submit'||/send|post comment|submit comment/i.test((b.getAttribute('aria-label')||'')+' '+(b.title||'')+' '+(b.textContent||''))))||
      buttons.find(b=>b!==plus&&b!==field);
   let avatar=composer.querySelector('.joint-comment-avatar,.comment-avatar,.user-avatar,.avatar,[data-comment-composer-avatar]');
   if(!avatar){
     const img=[...composer.querySelectorAll('img')].find(i=>!i.closest('.joint-comment-sticker-draft'));
     if(img){avatar=img;while(avatar.parentElement&&avatar.parentElement!==composer)avatar=avatar.parentElement;if(avatar.parentElement!==composer)avatar=null;}
   }
   if(!avatar||!field||!plus||!send)return;
   composer.style.setProperty('display','grid','important');
   composer.style.setProperty('grid-template-columns','36px minmax(0,1fr) 30px 30px','important');
   composer.style.setProperty('grid-template-rows','auto','important');
   composer.style.setProperty('align-items','center','important');
   composer.style.setProperty('justify-content','stretch','important');
   composer.style.setProperty('column-gap','6px','important');
   composer.style.setProperty('row-gap','6px','important');
   composer.style.setProperty('width','100%','important');
   composer.style.setProperty('min-width','0','important');
   composer.style.setProperty('box-sizing','border-box','important');
   composer.style.setProperty('padding','7px 12px','important');
   composer.style.setProperty('border-radius','999px','important');
   const place=(el,col,w)=>{
     el.style.setProperty('grid-column',String(col),'important');
     el.style.setProperty('grid-row','1','important');
     el.style.setProperty('justify-self',col===1?'start':'center','important');
     el.style.setProperty('align-self','center','important');
     el.style.setProperty('position','relative','important');
     el.style.setProperty('inset','auto','important');
     el.style.setProperty('transform','none','important');
     el.style.setProperty('margin','0','important');
     el.style.setProperty('width',w+'px','important');
     el.style.setProperty('min-width',w+'px','important');
     el.style.setProperty('max-width',w+'px','important');
     el.style.setProperty('flex','none','important');
   };
   place(avatar,1,36);
   avatar.style.setProperty('height','36px','important');
   avatar.style.setProperty('min-height','36px','important');
   avatar.style.setProperty('max-height','36px','important');
   avatar.style.setProperty('border-radius','50%','important');
   const avatarImg=avatar.matches?.('img')?avatar:avatar.querySelector?.('img');
   if(avatarImg){avatarImg.style.setProperty('width','36px','important');avatarImg.style.setProperty('height','36px','important');avatarImg.style.setProperty('object-fit','cover','important');avatarImg.style.setProperty('border-radius','50%','important');}
   field.style.setProperty('grid-column','2','important');
   field.style.setProperty('grid-row','1','important');
   field.style.setProperty('width','100%','important');
   field.style.setProperty('min-width','0','important');
   field.style.setProperty('max-width','100%','important');
   field.style.setProperty('flex','none','important');
   field.style.setProperty('margin','0','important');
   field.style.setProperty('text-align','left','important');
   field.style.setProperty('box-sizing','border-box','important');
   place(plus,3,30);
   place(send,4,38);
   /* Website-style purple circular send button with a visible white paper-plane icon.
      Keep the original button and handlers; change appearance only. */
   send.style.setProperty('height','38px','important');
   send.style.setProperty('min-height','38px','important');
   send.style.setProperty('max-height','38px','important');
   send.style.setProperty('display','inline-flex','important');
   send.style.setProperty('align-items','center','important');
   send.style.setProperty('justify-content','center','important');
   send.style.setProperty('visibility','visible','important');
   send.style.setProperty('opacity','1','important');
   send.style.setProperty('overflow','visible','important');
   send.style.setProperty('z-index','2','important');
   send.style.setProperty('background-color','#7138c8','important');
   send.style.setProperty('background','#7138c8','important');
   send.style.setProperty('border','0','important');
   send.style.setProperty('border-radius','50%','important');
   send.style.setProperty('box-shadow','0 2px 5px rgba(90,45,160,.22)','important');
   send.style.setProperty('padding','0','important');
   send.style.setProperty('color','#fff','important');
   send.style.setProperty('line-height','1','important');
   send.querySelectorAll('svg').forEach(svg=>{
     svg.style.setProperty('display','block','important');
     svg.style.setProperty('visibility','visible','important');
     svg.style.setProperty('opacity','1','important');
     svg.style.setProperty('width','22px','important');
     svg.style.setProperty('height','22px','important');
     svg.style.setProperty('overflow','visible','important');
     svg.style.setProperty('color','#fff','important');
     svg.style.setProperty('stroke','#fff','important');
     svg.style.setProperty('fill','none','important');
   });
   send.querySelectorAll('svg path,svg polyline,svg line,svg polygon').forEach(shape=>{
     shape.style.setProperty('visibility','visible','important');
     shape.style.setProperty('opacity','1','important');
     shape.style.setProperty('stroke','#fff','important');
     shape.style.setProperty('stroke-width','2.2','important');
     shape.style.setProperty('fill','none','important');
   });
   const sticker=composer.querySelector('.joint-comment-sticker-draft');
   if(sticker){sticker.style.setProperty('grid-column','1 / -1','important');sticker.style.setProperty('grid-row','2','important');}
 };
 const scan=()=>{if(ownProfile())composers().forEach(apply);};
 scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','hidden']});
})();
"""
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")


ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V41 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V41 */"

def patch_android_personal_profile_comment_input_width_v41(assets: Path) -> None:
    """Android-only: give personal-profile post comment/reply text fields 120px of horizontal typing room."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment input width V41: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V41 in text:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V41 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentInputWidthV41)return;
 window.__jointAndroidPersonalProfileCommentInputWidthV41=true;
 const ownProfile=()=>!!document.querySelector('#joint-own-posts');
 const composers=()=>document.querySelectorAll('#joint-own-posts .joint-comment-composer,.joint-own-comment-sheet .joint-comment-composer');
 const apply=composer=>{
   if(!ownProfile()||!composer)return;
   const field=composer.querySelector('textarea,input');
   if(!field)return;
   /* Preserve the existing composer, reply state, send/sticker controls and handlers.
      Only reserve 120px for the typing field so text does not wrap after a few letters. */
   composer.style.setProperty('grid-template-columns','36px minmax(120px,1fr) 30px 38px','important');
   field.style.setProperty('min-width','0','important');
   field.style.setProperty('width','100%','important');
   field.style.setProperty('max-width','120px','important');
   field.style.setProperty('white-space','nowrap','important');
   field.style.setProperty('overflow-x','auto','important');
   field.style.setProperty('overflow-y','hidden','important');
   field.style.setProperty('flex','none','important');
   field.style.setProperty('box-sizing','border-box','important');
 };
 const scan=()=>{if(ownProfile())composers().forEach(apply);};
 scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")



ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V43 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V43 */"

def patch_android_personal_profile_comment_input_alignment_v43(assets: Path) -> None:
    """Android-only: align the personal-profile comment/reply input after the avatar without clipping typed text."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment input alignment V43: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V43 in text:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V43 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentInputAlignmentV43)return;
 window.__jointAndroidPersonalProfileCommentInputAlignmentV43=true;
 const ownProfile=()=>!!document.querySelector('#joint-own-posts');
 const composers=()=>document.querySelectorAll('#joint-own-posts .joint-comment-composer,.joint-own-comment-sheet .joint-comment-composer');
 const apply=composer=>{
   if(!ownProfile()||!composer)return;
   const field=composer.querySelector('textarea,input');
   const avatar=composer.querySelector('.joint-comment-avatar,.comment-avatar,.user-avatar,.avatar,[data-comment-composer-avatar]');
   const buttons=[...composer.querySelectorAll('button')];
   const plus=buttons.find(b=>(b.getAttribute('aria-label')||b.title||'').toLowerCase().includes('add sticker'));
   const send=buttons.find(b=>b!==plus&&(b.type==='submit'||/send|post comment|submit comment/i.test((b.getAttribute('aria-label')||'')+' '+(b.title||'')+' '+(b.textContent||''))))||
      buttons.find(b=>b!==plus&&b!==field);
   if(!field||!avatar||!plus||!send)return;
   /* Reflow the same composer into non-overlapping columns. The field gets at least
      120px of usable typing width when space permits, but can shrink on narrow screens. */
   composer.style.setProperty('display','grid','important');
   composer.style.setProperty('grid-template-columns','36px minmax(0,1fr) 30px 38px','important');
   composer.style.setProperty('grid-template-rows','auto','important');
   composer.style.setProperty('column-gap','6px','important');
   composer.style.setProperty('align-items','center','important');
   composer.style.setProperty('justify-content','stretch','important');
   composer.style.setProperty('width','100%','important');
   composer.style.setProperty('min-width','0','important');
   composer.style.setProperty('box-sizing','border-box','important');
   avatar.style.setProperty('grid-column','1','important');
   avatar.style.setProperty('grid-row','1','important');
   avatar.style.setProperty('position','relative','important');
   avatar.style.setProperty('inset','auto','important');
   avatar.style.setProperty('transform','none','important');
   avatar.style.setProperty('z-index','1','important');
   field.style.setProperty('grid-column','2','important');
   field.style.setProperty('grid-row','1','important');
   field.style.setProperty('position','relative','important');
   field.style.setProperty('inset','auto','important');
   field.style.setProperty('transform','none','important');
   field.style.setProperty('justify-self','stretch','important');
   field.style.setProperty('align-self','center','important');
   field.style.setProperty('z-index','2','important');
   field.style.setProperty('width','100%','important');
   field.style.setProperty('min-width','0','important');
   field.style.setProperty('max-width','100%','important');
   field.style.setProperty('margin','0','important');
   field.style.setProperty('padding-left','8px','important');
   field.style.setProperty('padding-right','4px','important');
   field.style.setProperty('text-align','left','important');
   field.style.setProperty('white-space','nowrap','important');
   field.style.setProperty('overflow-x','auto','important');
   field.style.setProperty('overflow-y','hidden','important');
   field.style.setProperty('box-sizing','border-box','important');
   field.style.setProperty('flex','1 1 auto','important');
   plus.style.setProperty('grid-column','3','important');
   plus.style.setProperty('grid-row','1','important');
   plus.style.setProperty('position','relative','important');
   plus.style.setProperty('inset','auto','important');
   plus.style.setProperty('transform','none','important');
   plus.style.setProperty('margin','0','important');
   plus.style.setProperty('justify-self','center','important');
   plus.style.setProperty('z-index','2','important');
   send.style.setProperty('grid-column','4','important');
   send.style.setProperty('grid-row','1','important');
   send.style.setProperty('position','relative','important');
   send.style.setProperty('inset','auto','important');
   send.style.setProperty('transform','none','important');
   send.style.setProperty('margin','0','important');
   send.style.setProperty('justify-self','center','important');
   send.style.setProperty('z-index','2','important');
 };
 const scan=()=>{if(ownProfile())composers().forEach(apply);};
 scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    text += "\n" + addition
    social.write_text(text, encoding="utf-8")



ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V44 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V44 */"

def patch_android_personal_profile_comment_input_alignment_v44(assets: Path) -> None:
    """Fix overlap by positioning the actual input wrapper after the avatar in the personal-profile composer."""
    social = assets / "social.js"
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V44 in text:
        return
    code = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_ALIGNMENT_V44 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentInputAlignmentV44)return;
 window.__jointAndroidPersonalProfileCommentInputAlignmentV44=true;
 const own=()=>!!document.querySelector('#joint-own-posts');
 const list=()=>document.querySelectorAll('#joint-own-posts .joint-comment-composer,.joint-own-comment-sheet .joint-comment-composer');
 const set=(el,styles)=>{if(!el)return;for(const [k,v] of Object.entries(styles))el.style.setProperty(k,v,'important');};
 const fix=composer=>{
   if(!own()||!composer)return;
   const field=composer.querySelector('textarea,input');
   if(!field)return;
   const buttons=[...composer.querySelectorAll('button')];
   const plus=buttons.find(b=>/sticker|attach|add/i.test((b.getAttribute('aria-label')||'')+' '+(b.title||'')))||buttons[0];
   const send=buttons.find(b=>b!==plus&&(/send|submit|comment/i.test((b.getAttribute('aria-label')||'')+' '+(b.title||''))||b.type==='submit'))||buttons[buttons.length-1];
   let avatar=composer.querySelector('.joint-comment-avatar,.comment-avatar,.user-avatar,.avatar,[data-comment-composer-avatar]');
   if(!avatar){const img=[...composer.querySelectorAll('img')].find(i=>!i.closest('.joint-comment-sticker-draft'));if(img){avatar=img;while(avatar.parentElement&&avatar.parentElement!==composer)avatar=avatar.parentElement;if(avatar.parentElement!==composer)avatar=null;}}
   if(!avatar)return;
   let fieldWrap=field.parentElement;
   while(fieldWrap&&fieldWrap.parentElement!==composer)fieldWrap=fieldWrap.parentElement;
   if(!fieldWrap)return;
   /* Layout the avatar, field's real wrapper, and controls side-by-side.
      Earlier patches styled the input itself as a grid item, but it is nested,
      so those grid coordinates had no effect and it remained underneath avatar. */
   set(composer,{display:'flex', 'flex-direction':'row','flex-wrap':'nowrap','align-items':'center','justify-content':'flex-start',gap:'6px',width:'100%', 'min-width':'0','box-sizing':'border-box',position:'relative'});
   set(avatar,{position:'relative',inset:'auto',left:'auto',right:'auto',top:'auto',bottom:'auto',transform:'none',order:'0','flex':'0 0 40px',width:'40px',height:'40px','min-width':'40px','max-width':'40px',margin:'0',float:'none','z-index':'1'});
   set(fieldWrap,{position:'relative',inset:'auto',left:'auto',right:'auto',top:'auto',bottom:'auto',transform:'none',order:'1','flex':'1 1 120px','width':'auto','min-width':'120px','max-width':'none',margin:'0','padding':'0','box-sizing':'border-box',float:'none','z-index':'2'});
   set(field,{position:'relative',inset:'auto',left:'auto',right:'auto',top:'auto',bottom:'auto',transform:'none',display:'block',width:'100%','min-width':'120px','max-width':'100%',margin:'0','padding-left':'8px','padding-right':'4px','box-sizing':'border-box','text-align':'left','white-space':'nowrap','overflow-x':'auto','overflow-y':'hidden',float:'none'});
   buttons.forEach(b=>set(b,{position:'relative',inset:'auto',left:'auto',right:'auto',top:'auto',bottom:'auto',transform:'none',order:b===plus?'2':'3','flex':'0 0 34px',width:'34px','min-width':'34px',margin:'0',float:'none','z-index':'2'}));
 };
 const scan=()=>{if(own())list().forEach(fix);};
 scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    text += "\n" + code
    social.write_text(text, encoding="utf-8")



ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_LAYOUT_V46 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_LAYOUT_V46 */"

def patch_android_personal_profile_comment_input_layout_v46(assets: Path) -> None:
    """Fix the real avatar/input shell in the personal-profile post composer; do not grid the whole composer."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment input layout V46: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_LAYOUT_V46 in text:
        return
    code = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_LAYOUT_V46 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentInputLayoutV46)return;
 window.__jointAndroidPersonalProfileCommentInputLayoutV46=true;
 const inPersonalProfile=()=>!!document.querySelector('#joint-own-posts');
 const fix=()=>{
   if(!inPersonalProfile())return;
   document.querySelectorAll('#joint-own-posts .joint-comment-form').forEach(form=>{
     const composer=form.querySelector('.joint-comment-composer');
     const shell=form.querySelector('.joint-comment-input-shell');
     const avatar=form.querySelector('.joint-comment-composer-avatar');
     const field=form.querySelector('textarea[aria-label="Write a comment"]');
     const plus=form.querySelector('button[aria-label="Add sticker, upload or gift"]');
     const send=form.querySelector('button[type="submit"]');
     if(!composer||!shell||!avatar||!field||!plus||!send)return;
     /* Keep the website's row layout. Avatar and textarea are siblings inside
        the shell; sticker and send remain outside it as separate controls. */
     form.style.setProperty('display','flex','important');
     form.style.setProperty('flex-direction','row','important');
     form.style.setProperty('align-items','center','important');
     form.style.setProperty('flex-wrap','nowrap','important');
     form.style.setProperty('width','100%','important');
     form.style.setProperty('max-width','100%','important');
     form.style.setProperty('min-width','0','important');
     form.style.setProperty('box-sizing','border-box','important');
     composer.style.setProperty('display','flex','important');
     composer.style.setProperty('flex-direction','row','important');
     composer.style.setProperty('align-items','center','important');
     composer.style.setProperty('flex-wrap','nowrap','important');
     composer.style.setProperty('width','100%','important');
     composer.style.setProperty('min-width','0','important');
     composer.style.setProperty('box-sizing','border-box','important');
     shell.style.setProperty('display','flex','important');
     shell.style.setProperty('flex-direction','row','important');
     shell.style.setProperty('align-items','center','important');
     shell.style.setProperty('justify-content','flex-start','important');
     shell.style.setProperty('flex','1 1 120px','important');
     shell.style.setProperty('width','0','important');
     shell.style.setProperty('min-width','120px','important');
     shell.style.setProperty('max-width','100%','important');
     shell.style.setProperty('box-sizing','border-box','important');
     shell.style.setProperty('overflow','hidden','important');
     avatar.style.setProperty('position','relative','important');
     avatar.style.setProperty('inset','auto','important');
     avatar.style.setProperty('transform','none','important');
     avatar.style.setProperty('flex','0 0 34px','important');
     avatar.style.setProperty('width','34px','important');
     avatar.style.setProperty('height','34px','important');
     avatar.style.setProperty('margin','0','important');
     avatar.style.setProperty('z-index','1','important');
     field.style.setProperty('display','block','important');
     field.style.setProperty('position','relative','important');
     field.style.setProperty('inset','auto','important');
     field.style.setProperty('transform','none','important');
     field.style.setProperty('flex','1 1 0%','important');
     field.style.setProperty('width','100%','important');
     field.style.setProperty('min-width','0','important');
     field.style.setProperty('max-width','100%','important');
     field.style.setProperty('margin','0','important');
     field.style.setProperty('padding','7px 4px 7px 8px','important');
     field.style.setProperty('box-sizing','border-box','important');
     field.style.setProperty('text-align','left','important');
     field.style.setProperty('text-indent','0','important');
     field.style.setProperty('white-space','nowrap','important');
     field.style.setProperty('overflow-x','auto','important');
     field.style.setProperty('overflow-y','hidden','important');
     field.style.setProperty('z-index','2','important');
     [plus,send].forEach(button=>{
       button.style.setProperty('position','relative','important');
       button.style.setProperty('inset','auto','important');
       button.style.setProperty('transform','none','important');
       button.style.setProperty('flex-shrink','0','important');
       button.style.setProperty('margin','0','important');
     });
   });
 };
 fix();
 new MutationObserver(fix).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    text += "\n" + code
    social.write_text(text, encoding="utf-8")




ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V48 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V48 */"

def patch_android_personal_profile_comment_input_width_v48(assets: Path) -> None:
    """Android-only personal-profile post comment/reply composer: wrap long text and grow downward."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment input wrap V48: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V48 in text:
        return
    code = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_INPUT_WIDTH_V48 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentInputWrapV48)return;
 window.__jointAndroidPersonalProfileCommentInputWrapV48=true;
 const personalProfile=()=>!!document.querySelector('#joint-own-posts');
 const fix=()=>{
   if(!personalProfile())return;
   document.querySelectorAll('#joint-own-posts .joint-comment-form textarea[aria-label="Write a comment"]').forEach(field=>{
     const form=field.closest('.joint-comment-form');
     const composer=form&&form.querySelector('.joint-comment-composer');
     const shell=form&&form.querySelector('.joint-comment-input-shell');
     const avatar=form&&form.querySelector('.joint-comment-composer-avatar');
     if(!form||!composer||!shell||!avatar)return;
     /* Keep avatar and field side by side; make the actual textarea wrap,
        so a long draft grows downward instead of scrolling its start away. */
     shell.style.setProperty('display','flex','important');
     shell.style.setProperty('flex-direction','row','important');
     shell.style.setProperty('align-items','center','important');
     shell.style.setProperty('justify-content','flex-start','important');
     shell.style.setProperty('flex','1 1 0%','important');
     shell.style.setProperty('width','0','important');
     shell.style.setProperty('min-width','0','important');
     shell.style.setProperty('max-width','100%','important');
     shell.style.setProperty('box-sizing','border-box','important');
     shell.style.setProperty('overflow','hidden','important');
     avatar.style.setProperty('flex','0 0 34px','important');
     avatar.style.setProperty('width','34px','important');
     avatar.style.setProperty('height','34px','important');
     avatar.style.setProperty('position','relative','important');
     avatar.style.setProperty('inset','auto','important');
     avatar.style.setProperty('transform','none','important');
     avatar.style.setProperty('margin','0','important');
     avatar.style.setProperty('align-self','flex-start','important');
     field.rows=1;
     field.wrap='off';
     field.style.setProperty('display','block','important');
     field.style.setProperty('position','relative','important');
     field.style.setProperty('inset','auto','important');
     field.style.setProperty('transform','none','important');
     field.style.setProperty('flex','1 1 0%','important');
     field.style.setProperty('width','100%','important');
     field.style.setProperty('min-width','0','important');
     field.style.setProperty('max-width','100%','important');
     field.style.setProperty('margin','0','important');
     field.style.setProperty('padding','7px 5px 7px 8px','important');
     field.style.setProperty('box-sizing','border-box','important');
     field.style.setProperty('text-align','left','important');
     field.style.setProperty('text-indent','0','important');
     field.style.setProperty('white-space','pre','important');
     field.style.setProperty('overflow-wrap','normal','important');
     field.style.setProperty('word-break','normal','important');
     field.style.setProperty('overflow-x','auto','important');
     field.style.setProperty('overflow-y','hidden','important');
     field.style.setProperty('height','38px','important');
     field.style.setProperty('min-height','38px','important');
     field.style.setProperty('max-height','38px','important');
     field.style.setProperty('resize','none','important');
     field.style.setProperty('line-height','22px','important');
     field.style.setProperty('z-index','2','important');
     const grow=()=>{
       field.style.setProperty('height','38px','important');
       const next=38;
       field.style.setProperty('height',next+'px','important');
     };
     if(!field.dataset.jointWrapGrowV48){
       field.dataset.jointWrapGrowV48='1';
       field.addEventListener('input',grow,{passive:true});
       field.addEventListener('change',grow,{passive:true});
     }
     grow();
     composer.style.setProperty('align-items','center','important');
     composer.style.setProperty('min-width','0','important');
     composer.style.setProperty('height','auto','important');
     composer.style.setProperty('min-height','52px','important');
     composer.style.setProperty('max-height','none','important');
     composer.style.setProperty('overflow','hidden','important');
   });
 };
 fix();
 new MutationObserver(fix).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    text += "\n" + code
    social.write_text(text, encoding="utf-8")




ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_WIDTH_V49 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_WIDTH_V49 */"

def patch_android_personal_profile_comment_composer_width_v49(assets: Path) -> None:
    """Restore flex layout and make personal-profile comment text wrap visibly like the website."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment composer width V49: social.js is missing.")
    text = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_WIDTH_V49 in text:
        return
    code = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_WIDTH_V49 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentComposerWidthV49)return;
 window.__jointAndroidPersonalProfileCommentComposerWidthV49=true;
 const isOwnProfile=()=>!!document.querySelector('#joint-own-posts');
 const apply=()=>{
   if(!isOwnProfile())return;
   document.querySelectorAll('#joint-own-posts .joint-comment-form .joint-comment-composer').forEach(composer=>{
     const shell=composer.querySelector('.joint-comment-input-shell');
     const avatar=shell&&shell.querySelector('.joint-comment-composer-avatar');
     const field=shell&&shell.querySelector('textarea[aria-label="Write a comment"]');
     const sticker=composer.querySelector('button[aria-label="Add sticker, upload or gift"]');
     const send=[...composer.querySelectorAll('button')].find(b=>b!==sticker&&(/send|comment/i.test((b.getAttribute('aria-label')||'')+' '+(b.title||''))||b.type==='submit'));
     if(!shell||!avatar||!field||!sticker||!send)return;
     /* Undo prior grid/absolute/zero-width overrides, then use a predictable
        flex row: fixed avatar + flexible textarea + fixed actions. */
     composer.style.setProperty('display','flex','important');
     composer.style.setProperty('flex-direction','row','important');
     composer.style.setProperty('flex-wrap','nowrap','important');
     composer.style.setProperty('align-items','center','important');
     composer.style.setProperty('justify-content','flex-start','important');
     composer.style.setProperty('width','100%','important');
     composer.style.setProperty('max-width','100%','important');
     composer.style.setProperty('min-width','0','important');
     composer.style.setProperty('box-sizing','border-box','important');
     composer.style.setProperty('overflow','visible','important');
     composer.style.setProperty('gap','6px','important');
     composer.style.removeProperty('grid-template-columns');
     composer.style.removeProperty('grid-template-rows');
     shell.style.setProperty('display','flex','important');
     shell.style.setProperty('flex-direction','row','important');
     shell.style.setProperty('flex','1 1 0%','important');
     shell.style.setProperty('width','auto','important');
     shell.style.setProperty('min-width','0','important');
     shell.style.setProperty('max-width','100%','important');
     shell.style.setProperty('align-items','center','important');
     shell.style.setProperty('justify-content','flex-start','important');
     shell.style.setProperty('gap','8px','important');
     shell.style.setProperty('overflow','visible','important');
     shell.style.setProperty('box-sizing','border-box','important');
     avatar.style.setProperty('display','inline-flex','important');
     avatar.style.setProperty('flex','0 0 34px','important');
     avatar.style.setProperty('width','34px','important');
     avatar.style.setProperty('min-width','34px','important');
     avatar.style.setProperty('height','34px','important');
     avatar.style.setProperty('position','relative','important');
     avatar.style.setProperty('inset','auto','important');
     avatar.style.setProperty('transform','none','important');
     avatar.style.setProperty('margin','0','important');
     avatar.style.setProperty('order','0','important');
     avatar.style.setProperty('overflow','hidden','important');
     field.style.setProperty('display','block','important');
     field.style.setProperty('flex','1 1 0%','important');
     field.style.setProperty('width','0','important');
     field.style.setProperty('min-width','120px','important');
     field.style.setProperty('max-width','100%','important');
     field.style.setProperty('position','relative','important');
     field.style.setProperty('inset','auto','important');
     field.style.setProperty('transform','none','important');
     field.style.setProperty('margin','0','important');
     field.style.setProperty('padding','7px 4px 7px 8px','important');
     field.style.setProperty('box-sizing','border-box','important');
     field.style.setProperty('text-align','left','important');
     field.style.setProperty('text-indent','0','important');
     /* Match the website composer: wrap typed text into visible lines rather
        than horizontally scrolling to the last few characters. */
     field.setAttribute('wrap','soft');
     field.style.setProperty('white-space','pre-wrap','important');
     field.style.setProperty('overflow-wrap','anywhere','important');
     field.style.setProperty('word-break','break-word','important');
     field.style.setProperty('overflow-x','hidden','important');
     field.style.setProperty('overflow-y','auto','important');
     field.style.setProperty('height','auto','important');
     field.style.setProperty('min-height','38px','important');
     field.style.setProperty('max-height','90px','important');
     field.style.setProperty('resize','none','important');
     field.style.setProperty('order','1','important');
     const resizeField=()=>{
       field.style.setProperty('height','auto','important');
       const h=Math.min(90,Math.max(38,field.scrollHeight||38));
       field.style.setProperty('height',h+'px','important');
       field.scrollLeft=0;
     };
     if(field.dataset.jointAndroidV51TextWrap!=='1'){
       field.dataset.jointAndroidV51TextWrap='1';
       field.addEventListener('input',resizeField,{passive:true});
       field.addEventListener('change',resizeField,{passive:true});
       window.addEventListener('resize',resizeField,{passive:true});
     }
     resizeField();
     [sticker,send].forEach((button,i)=>{
       button.style.setProperty('display','inline-flex','important');
       button.style.setProperty('flex','0 0 auto','important');
       button.style.setProperty('width',i===0?'30px':'38px','important');
       button.style.setProperty('min-width',i===0?'30px':'38px','important');
       button.style.setProperty('position','relative','important');
       button.style.setProperty('inset','auto','important');
       button.style.setProperty('transform','none','important');
       button.style.setProperty('margin','0','important');
       button.style.setProperty('order',i===0?'2':'3','important');
       button.style.setProperty('z-index','2','important');
     });
   });
 };
 apply();
 new MutationObserver(apply).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    text += "\n" + code
    social.write_text(text, encoding="utf-8")


ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_MATCH_HOME_MEMBER_V53 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_MATCH_HOME_MEMBER_V53 */"

def patch_android_personal_profile_comment_composer_match_home_member_v53(assets: Path) -> None:
    """Android-only: restore the personal-profile comment composer to the Home/member page's horizontal single-line input layout."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile composer V52: social.js is missing.")
    js = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_MATCH_HOME_MEMBER_V53 in js:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_MATCH_HOME_MEMBER_V53 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentComposerMatchHomeMemberV53)return;
 window.__jointAndroidPersonalProfileCommentComposerMatchHomeMemberV53=true;
 const own=()=>!!document.querySelector('#joint-own-posts');
 const forms=()=>document.querySelectorAll('#joint-own-posts .joint-comment-form');
 const set=(el,styles)=>{if(el)for(const [key,value] of Object.entries(styles))el.style.setProperty(key,value,'important');};
 const fix=form=>{
   if(!own()||!form)return;
   const composer=form.querySelector('.joint-comment-composer');
   const shell=form.querySelector('.joint-comment-input-shell');
   const avatar=form.querySelector('.joint-comment-composer-avatar');
   const field=form.querySelector('textarea[aria-label="Write a comment"]');
   const sticker=form.querySelector('button[aria-label="Add sticker, upload or gift"]');
   const send=form.querySelector('button[type="submit"]');
   if(!composer||!shell||!avatar||!field||!sticker||!send)return;

   /* Match the working Home/member composer: one horizontal row, a flexible
      text area between a fixed avatar and fixed action buttons. The previous
      profile-only wrap/auto-height rules were making the field collapse narrow. */
   set(form,{display:'flex','flex-direction':'row','flex-wrap':'nowrap','align-items':'center',
      'justify-content':'stretch',width:'100%','max-width':'100%','min-width':'0',
      'box-sizing':'border-box',gap:'0',overflow:'visible'});
   set(composer,{display:'flex','flex-direction':'row','flex-wrap':'nowrap','align-items':'center',
      'justify-content':'stretch',flex:'1 1 0%','width':'100%','max-width':'100%',
      'min-width':'0','box-sizing':'border-box',gap:'6px',overflow:'visible'});
   set(shell,{display:'flex','flex-direction':'row','flex-wrap':'nowrap','align-items':'center',
      'justify-content':'flex-start',flex:'1 1 0%','width':'0','min-width':'0',
      'max-width':'100%','box-sizing':'border-box',gap:'6px',overflow:'visible'});
   set(avatar,{display:'inline-flex',flex:'0 0 34px',width:'34px','min-width':'34px',
      height:'34px','max-width':'34px',position:'relative',inset:'auto',transform:'none',
      margin:'0',order:'0',overflow:'hidden','align-self':'center'});
   set(field,{display:'block',flex:'1 1 0%',width:'100%','min-width':'0','max-width':'100%',
      position:'relative',inset:'auto',transform:'none',margin:'0',padding:'7px 5px 7px 8px',
      'box-sizing':'border-box','text-align':'left','text-indent':'0',
      'white-space':'nowrap','overflow-wrap':'normal','word-break':'normal',
      'overflow-x':'auto','overflow-y':'hidden',height:'38px','min-height':'38px',
      'max-height':'38px',resize:'none','line-height':'22px',order:'1'});
   field.rows=1;
   field.wrap='off';
   set(sticker,{display:'inline-flex',flex:'0 0 30px',width:'30px','min-width':'30px',
      position:'relative',inset:'auto',transform:'none',margin:'0',order:'2','z-index':'2'});
   set(send,{display:'inline-flex',flex:'0 0 38px',width:'38px','min-width':'38px',
      position:'relative',inset:'auto',transform:'none',margin:'0',order:'3','z-index':'2'});
 };
 const scan=()=>{if(own())forms().forEach(fix);};
 scan();
 new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)scan();})
   .observe(document.documentElement,{childList:true,subtree:true});
})();
"""
    js += "\n" + addition
    social.write_text(js, encoding="utf-8")




ANDROID_PERSONAL_PROFILE_COMMENT_FIELD_WIDTH_GRID_V54 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_FIELD_WIDTH_GRID_V54 */"

def patch_android_personal_profile_comment_field_width_grid_v54(assets: Path) -> None:
    """Android-only: give the profile comment textarea a real grid column instead of conflicting inherited flex sizing."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile composer V54: social.js is missing.")
    js = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_FIELD_WIDTH_GRID_V54 in js:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_FIELD_WIDTH_GRID_V54 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentFieldWidthGridV54)return;
 window.__jointAndroidPersonalProfileCommentFieldWidthGridV54=true;
 const apply=()=>{
   const profile=document.querySelector('#joint-own-posts');
   if(!profile)return;
   profile.querySelectorAll('.joint-comment-form').forEach(form=>{
     const composer=form.querySelector('.joint-comment-composer');
     const shell=form.querySelector('.joint-comment-input-shell');
     const avatar=form.querySelector('.joint-comment-composer-avatar');
     const field=form.querySelector('textarea[aria-label="Write a comment"]');
     const sticker=form.querySelector('button[aria-label="Add sticker, upload or gift"]');
     const send=form.querySelector('button[type="submit"]');
     if(!composer||!shell||!avatar||!field||!sticker||!send)return;
     const set=(el,styles)=>{for(const [k,v] of Object.entries(styles))el.style.setProperty(k,v,'important');};

     /* Explicit track sizing: composer allocates all remaining width to the
        avatar+field shell, then fixed sticker/send columns. Shell allocates
        a fixed avatar column and a minmax(0,1fr) textarea column. This avoids
        flex-basis/width/max-width rules from older Android patches shrinking
        the field to only a few characters. */
     set(form,{display:'flex','flex-direction':'row','flex-wrap':'nowrap',
       'align-items':'center',width:'100%','max-width':'100%','min-width':'0',
       'box-sizing':'border-box',overflow:'visible'});
     set(composer,{display:'grid','grid-template-columns':'minmax(0,1fr) 30px 38px',
       'grid-template-rows':'minmax(38px,auto)','align-items':'center',
       'justify-content':'stretch',width:'100%','max-width':'100%',
       'min-width':'0',flex:'1 1 auto','box-sizing':'border-box',
       gap:'6px',overflow:'visible'});
     set(shell,{display:'grid','grid-template-columns':'34px minmax(0,1fr)',
       'grid-template-rows':'minmax(38px,auto)','align-items':'center',
       'justify-content':'stretch',width:'100%','max-width':'100%',
       'min-width':'0',flex:'1 1 auto','box-sizing':'border-box',
       gap:'8px',overflow:'visible','grid-column':'1','grid-row':'1'});
     set(avatar,{display:'inline-flex','grid-column':'1','grid-row':'1',
       'align-self':'center',flex:'none',width:'34px','min-width':'34px',
       'max-width':'34px',height:'34px',position:'relative',inset:'auto',
       transform:'none',margin:'0',overflow:'hidden'});
     set(field,{display:'block','grid-column':'2','grid-row':'1',
       width:'100%','min-width':'0','max-width':'none',flex:'none',
       position:'relative',inset:'auto',transform:'none',margin:'0',
       padding:'7px 5px 7px 8px','box-sizing':'border-box',
       'text-align':'left','text-indent':'0','white-space':'nowrap',
       'overflow-wrap':'normal','word-break':'normal','overflow-x':'auto',
       'overflow-y':'hidden',height:'38px','min-height':'38px',
       'max-height':'38px',resize:'none','line-height':'22px'});
     field.rows=1;
     field.wrap='off';
     set(sticker,{display:'inline-flex','grid-column':'2','grid-row':'1',
       'justify-self':'center',flex:'none',width:'30px','min-width':'30px',
       'max-width':'30px',position:'relative',inset:'auto',transform:'none',
       margin:'0','z-index':'2'});
     set(send,{display:'inline-flex','grid-column':'3','grid-row':'1',
       'justify-self':'center',flex:'none',width:'38px','min-width':'38px',
       'max-width':'38px',position:'relative',inset:'auto',transform:'none',
       margin:'0','z-index':'2'});
   });
 };
 apply();
 new MutationObserver(records=>{
   for(const r of records){
     if(r.type==='childList'||r.type==='attributes')apply();
   }
 }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    social.write_text(js + "\n" + addition, encoding="utf-8")


ANDROID_PERSONAL_PROFILE_DETACHED_COMMENT_SHEET_WIDTH_V55 = "/* JOINT_ANDROID_PERSONAL_PROFILE_DETACHED_COMMENT_SHEET_WIDTH_V55 */"

def patch_android_personal_profile_detached_comment_sheet_width_v55(assets: Path) -> None:
    """Fix the actual body-mounted personal-profile comment sheet composer, not only elements nested under #joint-own-posts."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile detached comment sheet V55: social.js is missing.")
    js = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_DETACHED_COMMENT_SHEET_WIDTH_V55 in js:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_DETACHED_COMMENT_SHEET_WIDTH_V55 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileDetachedCommentSheetWidthV55)return;
 window.__jointAndroidPersonalProfileDetachedCommentSheetWidthV55=true;
 const onOwnProfile=()=>!!document.querySelector('#joint-own-posts');
 const set=(el,styles)=>{if(el)for(const [k,v] of Object.entries(styles))el.style.setProperty(k,v,'important');};
 const fix=form=>{
   if(!onOwnProfile()||!form)return;
   const composer=form.querySelector('.joint-comment-composer');
   const shell=form.querySelector('.joint-comment-input-shell');
   const avatar=form.querySelector('.joint-comment-composer-avatar');
   const field=form.querySelector('textarea[aria-label="Write a comment"],input[aria-label="Write a comment"]');
   const stickerDraft=form.querySelector('.joint-comment-sticker-draft');
   const plus=form.querySelector('button[aria-label="Add sticker, upload or gift"]');
   const send=form.querySelector('button[type="submit"]');
   if(!composer||!shell||!avatar||!field||!plus||!send)return;

   /* The own-post comments sheet is moved under document.body by social.js.
      Earlier fixes only searched #joint-own-posts, so they missed this live
      composer. Keep the native DOM row structure and make the field the
      zero-basis flex item that grows into all remaining width. */
   set(form,{display:'flex','flex-direction':'row','align-items':'center',
     'flex-wrap':'nowrap',width:'100%','max-width':'100%','min-width':'0',
     'box-sizing':'border-box',margin:'0',padding:'0',overflow:'visible'});
   set(composer,{display:'flex','flex-direction':'row','align-items':'center',
     'flex-wrap':'nowrap','justify-content':'flex-start',width:'100%',
     'max-width':'100%','min-width':'0',flex:'1 1 100%',
     'box-sizing':'border-box',gap:'6px',overflow:'visible'});
   set(shell,{display:'flex','flex-direction':'row','align-items':'center',
     'flex-wrap':'nowrap','justify-content':'flex-start',
     flex:'1 1 0%','width':'0','min-width':'0','max-width':'100%',
     'box-sizing':'border-box',gap:'8px',overflow:'visible'});
   set(avatar,{display:'inline-flex','align-items':'center','justify-content':'center',
     flex:'0 0 34px',width:'34px','min-width':'34px','max-width':'34px',
     height:'34px',position:'relative',inset:'auto',transform:'none',
     margin:'0',order:'0','align-self':'center',overflow:'hidden'});
   set(field,{display:'block',flex:'1 1 0%','flex-basis':'0%',
     width:'0','min-width':'0','max-width':'100%',
     position:'relative',inset:'auto',transform:'none',margin:'0',
     padding:'7px 5px 7px 8px','box-sizing':'border-box',
     'text-align':'left','text-indent':'0','white-space':'nowrap',
     'overflow-wrap':'normal','word-break':'normal',
     'overflow-x':'auto','overflow-y':'hidden',
     height:'38px','min-height':'38px','max-height':'38px',
     resize:'none','line-height':'22px',order:'1'});
   field.rows=1;field.wrap='off';
   if(stickerDraft)set(stickerDraft,{display:'none',flex:'0 0 0px',width:'0','min-width':'0'});
   set(plus,{display:'inline-flex',flex:'0 0 30px',width:'30px',
     'min-width':'30px','max-width':'30px',position:'relative',inset:'auto',
     transform:'none',margin:'0',order:'2','z-index':'2'});
   set(send,{display:'inline-flex',flex:'0 0 38px',width:'38px',
     'min-width':'38px','max-width':'38px',position:'relative',inset:'auto',
     transform:'none',margin:'0',order:'3','z-index':'2'});
 };
 const scan=()=>{
   if(!onOwnProfile())return;
   document.querySelectorAll('.joint-own-comment-sheet .joint-comment-form, #joint-own-posts .joint-comment-form').forEach(fix);
 };
 scan();
 new MutationObserver(records=>{
   for(const r of records){
     if(r.type==='childList')scan();
     else if(r.type==='attributes'&&r.target.matches?.('.joint-own-comment-sheet,#joint-own-posts'))scan();
   }
 }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
})();
"""
    social.write_text(js + "\n" + addition, encoding="utf-8")


ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_HOME_MEMBER_LAYOUT_V56 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_HOME_MEMBER_LAYOUT_V56 */"

def patch_android_personal_profile_comment_composer_home_member_layout_v56(assets: Path) -> None:
    """Use the working Home/member row sizing for the personal-profile opened comment composer only."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile composer V56: social.js is missing.")
    js = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_HOME_MEMBER_LAYOUT_V56 in js:
        return
    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_COMPOSER_HOME_MEMBER_LAYOUT_V56 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentComposerHomeMemberLayoutV56)return;
 window.__jointAndroidPersonalProfileCommentComposerHomeMemberLayoutV56=true;
 const ownPosts=()=>document.querySelector('#joint-own-posts');
 const set=(el,styles)=>{if(el)for(const [k,v] of Object.entries(styles))el.style.setProperty(k,v,'important');};
 const fix=form=>{
   /* The opened own-profile comment panel may be portaled to document.body.
      Scope to its own-post sheet and only activate while own posts are mounted. */
   if(!ownPosts()||!form||!form.closest('.joint-own-comment-sheet'))return;
   const composer=form.querySelector('.joint-comment-composer');
   const shell=form.querySelector('.joint-comment-input-shell');
   const avatar=form.querySelector('.joint-comment-composer-avatar');
   const field=form.querySelector('textarea[aria-label="Write a comment"],input[aria-label="Write a comment"]');
   const plus=form.querySelector('button[aria-label="Add sticker, upload or gift"]');
   const send=form.querySelector('button[type="submit"]');
   if(!composer||!shell||!avatar||!field||!plus||!send)return;

   /* Match the working Home/member composer: fixed avatar, flexible input,
      fixed action buttons all in one row. */
   set(form,{display:'flex','flex-direction':'row','flex-wrap':'nowrap',
     'align-items':'center',width:'100%','max-width':'100%','min-width':'0',
     'box-sizing':'border-box',gap:'0',overflow:'visible'});
   set(composer,{display:'flex','flex-direction':'row','flex-wrap':'nowrap',
     'align-items':'center','justify-content':'stretch',flex:'1 1 0%',
     width:'100%','max-width':'100%','min-width':'0',
     'box-sizing':'border-box',gap:'6px',overflow:'visible'});
   set(shell,{display:'flex','flex-direction':'row','flex-wrap':'nowrap',
     'align-items':'center','justify-content':'flex-start',flex:'1 1 0%',
     width:'0','min-width':'0','max-width':'100%',
     'box-sizing':'border-box',gap:'8px',overflow:'visible'});
   set(avatar,{display:'inline-flex',flex:'0 0 34px',width:'34px',
     'min-width':'34px','max-width':'34px',height:'34px',
     position:'relative',inset:'auto',transform:'none',margin:'0',
     order:'0','align-self':'center',overflow:'hidden'});
   set(field,{display:'block',flex:'1 1 0%','flex-basis':'0%',
     width:'0','min-width':'0','max-width':'100%',
     position:'relative',inset:'auto',transform:'none',margin:'0',
     padding:'7px 5px 7px 8px','box-sizing':'border-box',
     'text-align':'left','text-indent':'0','white-space':'pre-wrap',
     'overflow-wrap':'anywhere','word-break':'break-word',
     'overflow-x':'hidden','overflow-y':'auto',
     height:'auto','min-height':'38px','max-height':'90px',
     resize:'none','line-height':'22px',order:'1'});
   field.setAttribute('wrap','soft');
   set(plus,{display:'inline-flex',flex:'0 0 30px',width:'30px',
     'min-width':'30px','max-width':'30px',position:'relative',
     inset:'auto',transform:'none',margin:'0',order:'2','z-index':'2'});
   set(send,{display:'inline-flex',flex:'0 0 38px',width:'38px',
     'min-width':'38px','max-width':'38px',position:'relative',
     inset:'auto',transform:'none',margin:'0',order:'3','z-index':'2'});
 };
 const scan=()=>{
   if(!ownPosts())return;
   document.querySelectorAll('.joint-own-comment-sheet .joint-comment-form').forEach(fix);
 };
 scan();
 new MutationObserver(records=>{
   if(records.some(r=>r.type==='childList'))scan();
 }).observe(document.documentElement,{childList:true,subtree:true});
})();
"""
    social.write_text(js + "\n" + addition, encoding="utf-8")



ANDROID_PERSONAL_PROFILE_COMMENT_TEXTAREA_FULL_WIDTH_V57 = "/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_TEXTAREA_FULL_WIDTH_V57 */"

def patch_android_personal_profile_comment_textarea_full_width_v57(assets: Path) -> None:
    """Correct nested flex sizing so the own-profile comment text uses the full row before wrapping."""
    social = assets / "social.js"
    if not social.is_file():
        raise SystemExit("Personal profile comment textarea V57: social.js is missing.")
    js = social.read_text(encoding="utf-8")
    if ANDROID_PERSONAL_PROFILE_COMMENT_TEXTAREA_FULL_WIDTH_V57 in js:
        return

    addition = r"""
/* JOINT_ANDROID_PERSONAL_PROFILE_COMMENT_TEXTAREA_FULL_WIDTH_V57 */
(()=>{'use strict';
 if(window.__jointAndroidPersonalProfileCommentTextareaFullWidthV57)return;
 window.__jointAndroidPersonalProfileCommentTextareaFullWidthV57=true;
 const ownPosts=()=>!!document.querySelector('#joint-own-posts');
 const set=(el,styles)=>{if(el)for(const [k,v] of Object.entries(styles))el.style.setProperty(k,v,'important');};
 const fix=form=>{
   if(!ownPosts()||!form||!form.closest('.joint-own-comment-sheet'))return;
   const sheet=form.closest('.joint-own-comment-sheet');
   const composer=form.querySelector('.joint-comment-composer');
   const shell=form.querySelector('.joint-comment-input-shell');
   const avatar=form.querySelector('.joint-comment-composer-avatar');
   const field=form.querySelector('textarea[aria-label="Write a comment"],input[aria-label="Write a comment"]');
   const plus=form.querySelector('button[aria-label="Add sticker, upload or gift"]');
   const send=form.querySelector('button[type="submit"]');
   if(!composer||!shell||!avatar||!field||!plus||!send)return;

   /* Prior versions used width:0 + flex-basis:0% on both the shell and
      textarea. In this nested WebView flex structure those zero bases can
      resolve to a tiny intrinsic column, making typed text wrap every few
      characters. Give the shell a growable auto basis and the field the
      full available width while keeping avatar/actions fixed. */
   set(sheet,{width:'100%','max-width':'100%', 'box-sizing':'border-box'});
   set(form,{display:'flex','flex-direction':'row','flex-wrap':'nowrap',
     'align-items':'center',width:'100%','max-width':'100%','min-width':'0',
     'box-sizing':'border-box',gap:'0',overflow:'visible'});
   set(composer,{display:'flex','flex-direction':'row','flex-wrap':'nowrap',
     'align-items':'center','justify-content':'stretch',
     flex:'1 1 auto',width:'100%','max-width':'100%','min-width':'0',
     'box-sizing':'border-box',gap:'6px',overflow:'visible'});
   set(shell,{display:'flex','flex-direction':'row','flex-wrap':'nowrap',
     'align-items':'center','justify-content':'flex-start',
     flex:'1 1 auto', 'flex-basis':'auto',width:'auto',
     'min-width':'0','max-width':'100%','box-sizing':'border-box',
     gap:'8px',overflow:'visible'});
   set(avatar,{display:'inline-flex','flex':'0 0 34px',
     width:'34px','min-width':'34px','max-width':'34px',
     height:'34px','box-sizing':'border-box',margin:'0',
     position:'relative',inset:'auto',transform:'none',
     order:'0','align-self':'center',overflow:'hidden'});
   set(field,{display:'block','flex':'1 1 auto','flex-basis':'auto',
     width:'100%','min-width':'0','max-width':'100%',
     box-sizing:'border-box',margin:'0',position:'relative',
     inset:'auto',transform:'none',padding:'7px 5px 7px 8px',
     'text-align':'left','text-indent':'0','white-space':'pre-wrap',
     'overflow-wrap':'break-word','word-break':'normal',
     'overflow-x':'hidden','overflow-y':'auto',
     height:'auto','min-height':'38px','max-height':'90px',
     resize:'none','line-height':'22px',order:'1'});
   if(field.tagName==='TEXTAREA'){field.rows=1;field.setAttribute('wrap','soft');}
   set(plus,{display:'inline-flex','flex':'0 0 30px',
     width:'30px','min-width':'30px','max-width':'30px',
     box-sizing:'border-box',margin:'0',position:'relative',
     inset:'auto',transform:'none',order:'2','z-index':'2'});
   set(send,{display:'inline-flex','flex':'0 0 38px',
     width:'38px','min-width':'38px','max-width':'38px',
     box-sizing:'border-box',margin:'0',position:'relative',
     inset:'auto',transform:'none',order:'3','z-index':'2'});
 };
 const scan=()=>{
   if(!ownPosts())return;
   document.querySelectorAll('.joint-own-comment-sheet .joint-comment-form').forEach(fix);
 };
 scan();
 new MutationObserver(records=>{
   if(records.some(r=>r.type==='childList'||r.type==='attributes'))scan();
 }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','style']});
})();
"""
    js += "\n" + addition
    social.write_text(js, encoding="utf-8")

if __name__ == "__main__":
    main()
