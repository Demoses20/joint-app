#!/usr/bin/env python3
"""Apply Android-only JOINT frontend compatibility patches to copied APK assets.

This script runs only in the Android packaging workflow after main-branch frontend
files have been copied into android/app/src/main/assets. It never edits the website
repository or the main-branch source files.
"""
from pathlib import Path
import sys
import re

MARKER = "/* JOINT_ANDROID_COMPAT_PATCH_V10 */"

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
        const emoji=reaction.dataset.holdReact;reaction.disabled=true;
        try{
          const current=await client.from('joint_message_reactions').select('message_id').eq('message_id',id).eq('user_id',user.id).eq('reaction',emoji).maybeSingle();
          if(current.error)throw current.error;
          const result=current.data
            ?await client.from('joint_message_reactions').delete().eq('message_id',id).eq('user_id',user.id).eq('reaction',emoji)
            :await client.from('joint_message_reactions').insert({conversation_id:activeConversationId,message_id:id,user_id:user.id,reaction:emoji});
          if(result.error)throw result.error;
          closeMessageActionMenu();await loadMessages(true);
        }catch(error){console.error('JOINT quick reaction failed:',error);say('Reaction could not be saved. Please try again.',true);reaction.disabled=false;}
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

def patch_current_main_chat_backend(path: Path) -> None:
    """Apply narrowly-scoped Android WebView sticker/reaction fixes to current main."""
    text = path.read_text(encoding="utf-8")
    marker = "/* JOINT_ANDROID_CHAT_STICKER_REACTION_V12 */"
    if marker in text:
        return

    signed_url_function = r"""async function signedStorageUrl(bucketName,path,cachePrefix,forceRefresh=false){
    if(!bucketName||!path)return '';
    const key=cachePrefix+':'+bucketName+':'+path;
    if(forceRefresh)androidMediaUrlCache.delete(key);
    const cached=androidMediaUrlCache.get(key);
    if(!forceRefresh&&cached&&cached.expires>Date.now())return cached.url;
    const result=await client.storage.from(bucketName).createSignedUrl(path,3600);
    if(result.error)throw result.error;
    const signed=result.data?.signedUrl||'';
    if(signed)androidMediaUrlCache.set(key,{url:signed,expires:Date.now()+50*60*1000});
    return signed;
  }
  """
    text = replace_function_before_anchor(
        text, "async function signedStorageUrl(bucketName,path,cachePrefix){",
        "  async function mediaUrl(m){", signed_url_function,
        "Android signed Storage URL refresh"
    )

    sticker_function = r"""async function androidStickerMediaUrl(sticker,forceRefresh=false){
    const raw=String(sticker?.media_url||sticker?.url||sticker?.src||'').trim();
    if(/^(data:|blob:)/i.test(raw))return raw;
    const parsed=raw?parseJointStorageUrl(raw):null;
    if(/^https?:\/\//i.test(raw)&&!parsed&&!sticker?.media_is_private)return raw;
    const bucketName=String(sticker?.media_bucket||sticker?.bucket||parsed?.bucket||'joint-saved-stickers');
    const path=String(sticker?.media_path||sticker?.storage_path||sticker?.path||parsed?.path||raw).replace(/^\/+/, '');
    if(!path)return '';
    // Public Storage objects must stay on their public URL. Signing every
    // public sticker caused otherwise-valid stickers to disappear in WebView.
    if(parsed?.mode==='public'&&!sticker?.media_is_private)return raw;
    try{
      if(parsed||sticker?.media_is_private===true){
        return await signedStorageUrl(bucketName,path,'joint-sticker-media',forceRefresh)||raw;
      }
      if(/^https?:\/\//i.test(raw))return raw;
      const publicUrl=client.storage.from(bucketName).getPublicUrl(path).data?.publicUrl||'';
      if(publicUrl)return publicUrl;
      return await signedStorageUrl(bucketName,path,'joint-sticker-media',forceRefresh)||raw;
    }catch(error){
      console.warn('JOINT Android sticker media URL could not be resolved:',error);
      return parsed?.mode==='public'||(/^https?:\/\//i.test(raw)&&!sticker?.media_is_private)?raw:'';
    }
  }
  """
    text = replace_function_before_anchor(
        text, "async function androidStickerMediaUrl(sticker){",
        "  async function androidStickerPosterUrl(sticker){", sticker_function,
        "Android public sticker URL resolver"
    )

    reaction_function = r"""async function togglePrivateMessageReaction(messageId,emoji){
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
      const removed=await client.from('joint_message_reactions').delete()
        .eq('conversation_id',conversationId).eq('message_id',messageId).eq('user_id',userId);
      if(removed.error)throw removed.error;
    }
    const inserted=await client.from('joint_message_reactions').insert({conversation_id:conversationId,message_id:messageId,user_id:userId,reaction:emoji});
    if(inserted.error){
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
  """
    text = replace_function_before_anchor(
        text, "async function togglePrivateMessageReaction(messageId,emoji){",
        "  function showMessageActionMenu(message){", reaction_function,
        "Android message reaction toggle"
    )

    old_guard = "if([...target.querySelectorAll('video,audio')].some(media=>!media.paused&&!media.ended)){refreshMessagesAfterLoad=true;return;}"
    new_guard = "if([...target.querySelectorAll('video,audio')].some(media=>!media.paused&&!media.ended&&!media.matches('video.jconv-sticker-message[autoplay][loop]'))){refreshMessagesAfterLoad=true;return;}"
    if old_guard in text:
        text = text.replace(old_guard, new_guard, 1)
    elif new_guard not in text:
        raise SystemExit("Android sticker/reaction refresh guard was not found in current main chat source.")

    old_fetch = "fetchJointRowsByIds('joint_message_reactions','message_id,user_id,reaction','message_id',visibleIds)"
    new_fetch = "fetchJointRowsByIds('joint_message_reactions','message_id,user_id,reaction','message_id',visibleIds,[['conversation_id',activeConversationId]])"
    if old_fetch in text:
        text = text.replace(old_fetch, new_fetch, 1)
    elif new_fetch not in text:
        raise SystemExit("Android reaction lookup was not found in current main chat source.")

    # Include OGV in the animated video sticker extension detection.
    text = text.replace("/\\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(stickerUrl)",
                        "/\\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(stickerUrl)", 1)
    text = text.replace("})();", marker + "\n})();", 1)
    path.write_text(text, encoding="utf-8")


def patch_chat_backend(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if MARKER in text:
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
    text = text.replace(load_anchor, fallback_helper + r"""async function androidStickerMediaUrl(sticker,forceRefresh=false){
    // Stickers selected from the website are stored as public Storage URLs.
    // Keep public URLs public instead of needlessly signing them in WebView.
    const raw=String(sticker?.media_url||sticker?.url||sticker?.src||'').trim();
    if(/^(data:|blob:)/i.test(raw))return raw;
    const parsed=raw?parseJointStorageUrl(raw):null;
    if(/^https?:\/\//i.test(raw)&&!parsed&&!sticker?.media_is_private)return raw;
    const bucketName=String(sticker?.media_bucket||sticker?.bucket||parsed?.bucket||'joint-saved-stickers');
    const path=String(sticker?.media_path||sticker?.storage_path||sticker?.path||parsed?.path||raw).replace(/^\/+/, '');
    if(!path)return '';
    if(parsed?.mode==='public'&&!sticker?.media_is_private)return raw;
    try{
      if(parsed||sticker?.media_is_private===true){
        return await signedStorageUrl(bucketName,path,'joint-sticker-media',forceRefresh)||raw;
      }
      if(/^https?:\/\//i.test(raw))return raw;
      const publicUrl=client.storage.from(bucketName).getPublicUrl(path).data?.publicUrl||'';
      if(publicUrl)return publicUrl;
      return await signedStorageUrl(bucketName,path,'joint-sticker-media',forceRefresh)||raw;
    }catch(error){
      console.warn('JOINT Android sticker media URL could not be resolved:',error);
      if(parsed?.mode==='public'||(/^https?:\/\//i.test(raw)&&!sticker?.media_is_private))return raw;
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
    if reaction_count == 0 and "joint_message_reactions" in text:
        # Current website source already uses the bounded helper. Do not mistake
        # that supported query for an unrecognised direct PostgREST request.
        supported_helper = "fetchJointRowsByIds('joint_message_reactions','message_id,user_id,reaction','message_id'"
        if supported_helper not in text and (".in('message_id',ids)" in text or '.in("message_id",ids)' in text):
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
    if old_bind in text:
        text = require_replace(text, old_bind, new_bind, "private chat options menu binding")
    elif "const optionsButton=$('jconv-options-toggle')" in text and "joint_conversation_user_state" in text:
        # The current main-branch chat already includes the options and
        # per-user conversation removal handlers. Do not duplicate them.
        pass
    else:
        raise SystemExit("private chat options menu binding: current source has no recognised options handler.")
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
    # Keep reaction toggles consistent with the website: one reaction per
    # member/message, replacing a previous emoji rather than violating the
    # unique (message_id,user_id) constraint.
    reaction_function = r"""async function togglePrivateMessageReaction(messageId,emoji){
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
      const removed=await client.from('joint_message_reactions').delete()
        .eq('conversation_id',conversationId).eq('message_id',messageId).eq('user_id',userId);
      if(removed.error)throw removed.error;
    }
    const inserted=await client.from('joint_message_reactions').insert({
      conversation_id:conversationId,message_id:messageId,user_id:userId,reaction:emoji
    });
    if(inserted.error){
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
  """
    text = replace_function_before_anchor(
        text, "async function togglePrivateMessageReaction(messageId,emoji){",
        "  function showMessageActionMenu(message){", reaction_function,
        "Android private-chat reaction toggle"
    )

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


def patch_android_private_chat_v11(path: Path) -> None:
    """Apply Android-WebView-only private-chat pagination and media retry fixes."""
    text = path.read_text(encoding="utf-8")
    marker = "/* JOINT_ANDROID_PRIVATE_CHAT_MEDIA_V12 */"
    if marker in text:
        return

    load_anchor = ".order('created_at',{ascending:false}).limit(100);if(r.error)throw r.error;const latestRows="
    if text.count(load_anchor) == 1:
        text = text.replace(load_anchor,
            ".order('created_at',{ascending:false}).limit(30);if(r.error)throw r.error;const latestRows=", 1)
        text = text.replace("hasOlderMessages=latestRows.length===100;", "hasOlderMessages=latestRows.length===30;", 1)
    elif "const latestRows=(r.data||[]).reverse()" not in text:
        raise SystemExit("Android chat pagination: expected latestRows query was not found.")

    older_start = text.find("async function loadOlderMessages(){")
    if older_start >= 0:
        older_end = text.find("function bindAndroidPrivateMediaFallbacks(root){", older_start)
        if older_end < 0:
            older_end = len(text)
        older_block = text[older_start:older_end]
        older_block_new, count = re.subn(
            r"\.order\('created_at',\{ascending:false\}\)\.limit\(100\)",
            ".order('created_at',{ascending:false}).limit(30)",
            older_block, count=1
        )
        if count == 1:
            text = text[:older_start] + older_block_new + text[older_end:]
            text = text.replace("hasOlderMessages=page.length===100;", "hasOlderMessages=page.length===30;", 1)

    text = text.replace("async function renderMessagesInChunks(items,renderer,chunkSize=6)",
                        "async function renderMessagesInChunks(items,renderer,chunkSize=3)", 1)
    text = text.replace("renderMessagesInChunks(roots,m=>renderOne(m),6)",
                        "renderMessagesInChunks(roots,m=>renderOne(m),3)", 1)

    text = text.replace(
        "async function signedStorageUrl(bucketName,path,cachePrefix){",
        "async function signedStorageUrl(bucketName,path,cachePrefix,forceRefresh=false){", 1
    )
    # Cache bypass must be applied to the actual source newline sequence.
    text = text.replace(
        "const cached=androidMediaUrlCache.get(key);\n    if(cached&&cached.expires>Date.now())return cached.url;",
        "const cached=androidMediaUrlCache.get(key);\n    if(!forceRefresh&&cached&&cached.expires>Date.now())return cached.url;\n    if(forceRefresh)androidMediaUrlCache.delete(key);", 1
    )
    text = text.replace(
        "const cached=androidMediaUrlCache.get(key);\\n    if(cached&&cached.expires>Date.now())return cached.url;",
        "const cached=androidMediaUrlCache.get(key);\\n    if(!forceRefresh&&cached&&cached.expires>Date.now())return cached.url;\\n    if(forceRefresh)androidMediaUrlCache.delete(key);", 1
    )
    text = text.replace("async function mediaUrl(m){", "async function mediaUrl(m,forceRefresh=false){", 1)
    text = text.replace(
        "const batch=signedMediaUrlCache.get('joint-chat-media:'+parsed.path);\\n        if(batch&&batch.expires>Date.now())return batch.url;",
        "const batch=signedMediaUrlCache.get('joint-chat-media:'+parsed.path);\\n        if(!forceRefresh&&batch&&batch.expires>Date.now())return batch.url;\\n        if(forceRefresh)signedMediaUrlCache.delete('joint-chat-media:'+parsed.path);", 1
    )
    text = text.replace(
        "return await signedStorageUrl(parsed.bucket,parsed.path,'joint-chat-media-url')||existing;",
        "return await signedStorageUrl(parsed.bucket,parsed.path,'joint-chat-media-url',forceRefresh)||existing;", 1
    )
    text = text.replace(
        "if(existing&&/^https?:\\\\/\\\\//i.test(existing))return existing;",
        "if(existing&&/^https?:\\\\/\\\\//i.test(existing)&&!forceRefresh)return existing;", 1
    )
    text = text.replace(
        "const batch=signedMediaUrlCache.get('joint-chat-media:'+path);\\n    if(batch&&batch.expires>Date.now())return batch.url;",
        "const batch=signedMediaUrlCache.get('joint-chat-media:'+path);\\n    if(!forceRefresh&&batch&&batch.expires>Date.now())return batch.url;\\n    if(forceRefresh)signedMediaUrlCache.delete('joint-chat-media:'+path);", 1
    )
    text = text.replace(
        "return await signedStorageUrl(pathParsed.bucket,pathParsed.path,'joint-chat-media-url')||path;",
        "return await signedStorageUrl(pathParsed.bucket,pathParsed.path,'joint-chat-media-url',forceRefresh)||path;", 1
    )
    text = text.replace(
        "return await signedStorageUrl('joint-chat-media',path,'joint-chat-media-url')||existing;",
        "return await signedStorageUrl('joint-chat-media',path,'joint-chat-media-url',forceRefresh)||existing;", 1
    )
    # Animated stickers are intentionally autoplaying. Do not let their looped
    # video elements block message refreshes (including reaction count updates).
    active_media_guard = "if([...target.querySelectorAll('video,audio')].some(media=>!media.paused&&!media.ended)){refreshMessagesAfterLoad=true;return;}"
    sticker_safe_guard = "if([...target.querySelectorAll('video,audio')].some(media=>!media.paused&&!media.ended&&!media.matches('video.jconv-sticker-message[autoplay][loop]'))){refreshMessagesAfterLoad=true;return;}"
    if active_media_guard in text:
        text = text.replace(active_media_guard, sticker_safe_guard, 1)
    elif sticker_safe_guard not in text:
        raise SystemExit("Android chat refresh: could not locate active-media guard to exempt looping stickers.")

    # Restrict reaction reads to this conversation while still fetching IDs in
    # bounded batches. This preserves RLS scope and prevents cross-chat lookups.
    old_reaction_fetch = "fetchJointRowsByIds('joint_message_reactions','message_id,user_id,reaction','message_id',visibleIds)"
    new_reaction_fetch = "fetchJointRowsByIds('joint_message_reactions','message_id,user_id,reaction','message_id',visibleIds,[['conversation_id',activeConversationId]])"
    if old_reaction_fetch in text:
        text = text.replace(old_reaction_fetch, new_reaction_fetch, 1)
    elif new_reaction_fetch not in text:
        raise SystemExit("Android chat reactions: could not locate the bounded reaction lookup.")
    # The public-URL-aware sticker resolver is installed by patch_chat_backend.

    fallback_start = text.find("function bindAndroidPrivateMediaFallbacks(root){")
    load_anchor = "async function loadMessages(force=false)"
    fallback_end = text.find(load_anchor, fallback_start) if fallback_start >= 0 else -1
    if fallback_start < 0 or fallback_end < 0:
        raise SystemExit("Android chat media retry: expected compatibility fallback and loadMessages anchors.")
    replacement = r'''function bindAndroidPrivateMediaFallbacks(root){
    if(!root)return;
    const showFailure=media=>{
      const card=media.closest('[data-message-id]');
      if(!card||card.querySelector('.jconv-media-load-failed'))return;
      const fallback=document.createElement('div');
      fallback.className='jconv-media-load-failed';
      fallback.setAttribute('role','status');
      const label=document.createElement('span');
      label.textContent=media.tagName==='AUDIO'?'Voice note could not be loaded.':
        media.tagName==='VIDEO'?'Video could not be loaded.':'Image could not be loaded.';
      const button=document.createElement('button');
      button.type='button';button.dataset.jointMediaRetry='1';button.textContent='Retry';
      fallback.append(label,button);
      const host=media.closest('.jconv-audio-wrap,.jconv-video-wrap')||media.parentElement||card;
      host.appendChild(fallback);
      media.dataset.jointRetryHidden='1';
      if(media.tagName!=='AUDIO')media.style.display='none';
    };
    root.querySelectorAll('img[data-joint-media-fallback],video[data-joint-media-fallback],audio[data-joint-media-fallback]').forEach(media=>{
      if(media.dataset.jointRetryBound==='1')return;
      media.dataset.jointRetryBound='1';
      media.addEventListener('error',()=>showFailure(media),{once:true});
    });
    if(root.dataset.jointRetryClickBound!=='1'){
      root.dataset.jointRetryClickBound='1';
      root.addEventListener('click',async event=>{
        const button=event.target.closest('[data-joint-media-retry],[data-joint-media-retry="1"],[data-joint-media-retry=""]');
        if(!button)return;
        event.preventDefault();event.stopPropagation();
        const card=button.closest('[data-message-id]');
        const messageId=card?.dataset.messageId;
        if(!messageId||button.disabled)return;
        button.disabled=true;button.textContent='Retrying…';
        try{
          const message=[...(window.jointLatestChatRows||[]),...(olderMessages||[])].find(item=>String(item.id)===String(messageId));
          if(!message)throw new Error('This attachment is not available in the loaded message history.');
          let fresh='';
          if(String(message.body||'').startsWith('JOINT_CHAT_STICKER::')){
            try{const sticker=JSON.parse(String(message.body).slice('JOINT_CHAT_STICKER::'.length));fresh=await androidStickerMediaUrl(sticker,true);}catch(_){}
          }else{
            const path=String(message.media_path||'').trim();
            if(path){signedMediaUrlCache.delete('joint-chat-media:'+path);androidMediaUrlCache.delete('joint-chat-media-url:joint-chat-media:'+path);}
            fresh=await mediaUrl(message,true);
          }
          if(!fresh){
            const target=$('jconv-messages'),oldScroll=target?.scrollTop||0;
            lastRenderedSignature='';
            await loadMessages(true);
            if(target)target.scrollTop=oldScroll;
            return;
          }
          const media=card.querySelector('img.jconv-media-image,video.jconv-media-video,audio.jconv-media-audio,video.jconv-sticker-message');
          if(!media){
            const target=$('jconv-messages'),oldScroll=target?.scrollTop||0;
            lastRenderedSignature='';
            await loadMessages(true);
            if(target)target.scrollTop=oldScroll;
            return;
          }
          card.querySelector('.jconv-media-load-failed')?.remove();
          media.style.display='';media.dataset.jointRetryHidden='';
          media.removeAttribute('data-src');media.src=fresh;
          if(media.tagName==='VIDEO'||media.tagName==='AUDIO')media.load();
          if(media.matches('[data-joint-sticker-animation="1"]'))media.play().catch(()=>{});
        }catch(error){
          console.warn('JOINT Android private-chat media retry failed:',error);
          const label=card?.querySelector('.jconv-media-load-failed span');
          if(label)label.textContent='Still unable to load. Check your connection and retry.';
          button.disabled=false;button.textContent='Retry';
        }
      });
    }
  }
  async function androidStickerMediaUrl(sticker,forceRefresh=false){
    const raw=String(sticker?.media_url||sticker?.url||sticker?.src||'').trim();
    if(/^(data:|blob:)/i.test(raw))return raw;
    const parsed=raw?parseJointStorageUrl(raw):null;
    if(/^https?:\/\//i.test(raw)&&!parsed&&!sticker?.media_is_private)return raw;
    const bucketName=String(sticker?.media_bucket||sticker?.bucket||parsed?.bucket||'joint-saved-stickers');
    const path=String(sticker?.media_path||sticker?.storage_path||sticker?.path||parsed?.path||raw).replace(/^\/+/, '');
    if(!path)return '';
    if(parsed?.mode==='public'&&!sticker?.media_is_private)return raw;
    try{
      if(parsed||sticker?.media_is_private===true){
        return await signedStorageUrl(bucketName,path,'joint-sticker-media',forceRefresh)||raw;
      }
      if(/^https?:\/\//i.test(raw))return raw;
      const publicUrl=client.storage.from(bucketName).getPublicUrl(path).data?.publicUrl||'';
      if(publicUrl)return publicUrl;
      return await signedStorageUrl(bucketName,path,'joint-sticker-media',forceRefresh)||raw;
    }catch(error){
      console.warn('JOINT Android sticker media URL could not be resolved:',error);
      if(parsed?.mode==='public'||(/^https?:\/\//i.test(raw)&&!sticker?.media_is_private))return raw;
      return '';
    }
  }
  async function androidStickerPosterUrl(sticker){
    const path=String(sticker?.thumbnail_path||'').trim();
    if(!path)return '';
    const bucketName=String(sticker?.thumbnail_bucket||'joint-chat-media');
    try{return await signedStorageUrl(bucketName,path,'joint-sticker-thumbnail');}
    catch(error){console.warn('JOINT Android sticker thumbnail could not be resolved:',error);return '';}
  }
  '''
    text = text[:fallback_start] + replacement + text[fallback_end:]

    text = text.replace(":'<p>Image unavailable.</p>';", ":'<div class=jconv-media-load-failed role=status><span>Image unavailable.</span><button type=button data-joint-media-retry=1>Retry</button></div>';", 1)
    text = text.replace(":'<p>Video unavailable. Check Storage permissions.</p>';", ":'<div class=jconv-media-load-failed role=status><span>Video unavailable.</span><button type=button data-joint-media-retry=1>Retry</button></div>';", 1)
    text = text.replace(":'<p>Voice note unavailable. Check Storage permissions.</p>';", ":'<div class=jconv-media-load-failed role=status><span>Voice note unavailable.</span><button type=button data-joint-media-retry=1>Retry</button></div>';", 1)
    text = text.replace(":'<p>Sticker unavailable. Its saved media URL could not be resolved.</p>'", ":'<div class=jconv-media-load-failed role=status><span>Sticker unavailable.</span><button type=button data-joint-media-retry=1>Retry</button></div>'", 1)

    online_anchor = "document.addEventListener('click',e=>{if(!e.target.closest('.jconv-audio-menu-wrap'))"
    online_code = r'''if(!window.__jointAndroidChatMediaOnlineRetry){
    window.__jointAndroidChatMediaOnlineRetry=true;
    window.addEventListener('online',()=>{
      const target=$('jconv-messages');
      if(!activeConversationId||!target||!target.querySelector('.jconv-media-load-failed'))return;
      androidMediaUrlCache.clear();signedMediaUrlCache.clear();lastRenderedSignature='';
      loadMessages(true).catch(error=>console.warn('JOINT Android media recovery refresh failed:',error));
    });
  }
  '''
    if online_anchor in text:
        text = text.replace(online_anchor, online_code + online_anchor, 1)
    elif "window.__jointAndroidChatMediaOnlineRetry" not in text:
        raise SystemExit("Android chat media retry: could not locate safe online-listener insertion point.")

    text = text.replace("})();", marker + "\n})();", 1)
    required = ["data-joint-media-retry", "forceRefresh=false", "window.__jointAndroidChatMediaOnlineRetry", ".limit(30)"]
    missing = [item for item in required if item not in text]
    if missing:
        raise SystemExit("Android private chat V12 patch incomplete: " + ", ".join(missing))
    path.write_text(text, encoding="utf-8")


def patch_android_private_chat_css_v11(path: Path) -> None:
    """Keep retry UI readable and media controls within the message bubble."""
    text = path.read_text(encoding="utf-8")
    marker = "joint-android-chat-media-v11"
    if marker in text:
        return
    style = r'''
<style id="joint-android-chat-media-v11">
.jconv-bubble{min-width:0!important;box-sizing:border-box!important}
.jconv-bubble .jconv-media-load-failed{
  display:flex!important;flex-flow:row wrap!important;align-items:center!important;
  justify-content:space-between!important;gap:10px!important;
  width:min(100%,320px)!important;min-width:0!important;max-width:100%!important;
  min-height:72px!important;padding:12px!important;box-sizing:border-box!important;
  overflow-wrap:normal!important;word-break:normal!important;white-space:normal!important;
  text-align:left!important
}
.jconv-media-load-failed span{display:block!important;flex:1 1 150px!important;min-width:0!important;overflow-wrap:break-word!important;word-break:normal!important}
.jconv-media-load-failed button{display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;min-width:68px!important;max-width:100%!important;white-space:nowrap!important;padding:9px 13px!important;border:0!important;border-radius:10px!important;background:#6335c7!important;color:#fff!important;font-weight:700!important}
.jconv-audio-wrap .jconv-media-load-failed{flex:1 1 100%!important;width:100%!important}
.jconv-video-wrap .jconv-media-load-failed{position:relative!important}
.jconv-bubble img,.jconv-bubble video,.jconv-bubble audio{min-width:0!important;max-width:100%!important}
</style>
'''
    if "</head>" not in text.lower():
        raise SystemExit("Android chat media CSS: missing closing head tag.")
    index = text.lower().rfind("</head>")
    text = text[:index] + style + "\n" + text[index:]
    path.write_text(text, encoding="utf-8")

def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: patch_android_frontend.py <android-assets-directory>")
    assets = Path(sys.argv[1])
    required = ["chat-backend.js", "conversation.html", "meeting-live.js", "joint-video-thumbnails.js"]
    missing = [name for name in required if not (assets / name).is_file()]
    if missing:
        raise SystemExit("Missing required frontend assets: " + ", ".join(missing))
    chat_backend = assets / "chat-backend.js"
    chat_text = chat_backend.read_text(encoding="utf-8")
    current_main_chat = all(token in chat_text for token in (
        "async function androidStickerMediaUrl(sticker){",
        "async function renderMessagesInChunks(items,renderer,chunkSize=6){",
        "async function fetchJointRowsByIds(table,columns,idColumn,ids,filters=[]){",
        "async function togglePrivateMessageReaction(messageId,emoji){",
        "function bindAndroidPrivateMediaFallbacks(root){"
    ))
    if current_main_chat:
        patch_current_main_chat_backend(chat_backend)
    else:
        patch_chat_backend(chat_backend)
        patch_android_private_chat_v11(chat_backend)
    patch_private_chat_video_viewer(chat_backend)
    patch_conversation_html(assets / "conversation.html")
    patch_meeting_live(assets / "meeting-live.js")
    patch_video_thumbnails(assets / "joint-video-thumbnails.js")
    patch_android_private_chat_css_v11(assets / "conversation.html")
    print("Applied Android-only JOINT compatibility patches to packaged assets.")

if __name__ == "__main__":
    main()
