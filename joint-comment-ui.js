/* JOINT compact full-width comment experience */
(() => {
  const style = document.createElement('style');
  style.textContent = `
  .comments.open,.mp-comment-panel:not([hidden]),.joint-comment-panel:not([hidden]) {
    position:fixed!important; z-index:100050!important; left:0!important; right:0!important;
    top:9vh!important; bottom:0!important; width:100vw!important; max-width:100vw!important;
    height:91vh!important; max-height:91vh!important; margin:0!important;
    padding:12px 12px calc(82px + env(safe-area-inset-bottom))!important;
    box-sizing:border-box!important; overflow-y:auto!important; overflow-x:hidden!important;
    background:#fff!important; border:0!important; border-radius:18px 18px 0 0!important;
    box-shadow:0 -8px 30px #20133124!important;
  }
  .comments.open { display:block!important; }
  .mp-comment-panel:not([hidden]),.joint-comment-panel:not([hidden]) { display:flex!important; flex-direction:column!important; }
  .comments.open .comment-list,.mp-comment-list,.joint-own-comment-list { width:100%!important; max-width:none!important; }
  .comment,.mp-comment,.mp-comment-reply {
    display:block!important; width:100%!important; max-width:100%!important;
    box-sizing:border-box!important; padding:7px 9px!important; margin:4px 0!important;
    border-radius:13px!important; line-height:1.35!important;
  }
  .comment { background:#e8def7!important; border:1px solid #d4c3ee!important; }
  .comment-replies .comment,.mp-comment-reply { background:#f3edfc!important; border:1px solid #e5daf4!important; }
  .comment-person img,.mp-comment img,.mp-comment-reply img,
  .joint-own-post-avatar img,.joint-post-head img,.mp-post img,.mp-hero img {
    border:3px solid #fff!important; outline:2px solid #a98ae8!important;
    box-shadow:0 1px 5px #6938d133!important; border-radius:50%!important;
    box-sizing:border-box!important;
  }
  .joint-comment-react-add,.mp-comment-react-add,.joint-comment-reaction-add,button[aria-label="React to comment"],[data-jointCommentId] button[aria-label*="React"] { display:none!important; }
  .joint-comment-emoji-picker[hidden] { display:none!important; }
  .joint-comment-close,.mp-comment-close {
    position:sticky!important; top:0!important; z-index:5!important; margin:0 0 8px auto!important;
    display:flex!important; align-items:center!important; justify-content:center!important;
    width:36px!important; height:36px!important; flex:0 0 36px!important;
    border:0!important; border-radius:50%!important; background:#f1e9ff!important;
    color:#5424b5!important; font-size:27px!important; line-height:1!important;
  }
  .comment button:not(.joint-comment-react-add),.mp-comment button { max-width:100%; }
  .joint-reply-form[hidden],.comment-form[hidden] { display:none!important; }
  .comment-form,.mp-comment-form,.joint-comment-form {
    position:fixed!important;left:0!important;right:0!important;bottom:0!important;z-index:100060!important;
    width:100vw!important;max-width:100vw!important;box-sizing:border-box!important;
    padding:9px 12px calc(10px + env(safe-area-inset-bottom))!important;
    background:#fff!important;border-top:1px solid #e9e1f2!important;
    box-shadow:0 -3px 12px #2013310d!important;
  }
  .comment-list,.mp-comment-list,.joint-own-comment-list {
    max-height:calc(91vh - 150px)!important;overflow-y:auto!important;
    padding-bottom:12px!important;overscroll-behavior:contain!important;
  }
  .comment > button:not(.joint-comment-react-add),.mp-comment > button,[data-jointCommentId] > button {display:none!important;}
  .joint-comment-panel:not([hidden]) {display:flex!important;flex-direction:column!important;}

  /* Refined compact message composer and comment bubbles */
  .joint-comment-form,.mp-comment-form,.comment-form {
    display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:0!important;
    padding:8px 12px calc(9px + env(safe-area-inset-bottom))!important;
    background:#fff!important;border-top:1px solid #eee8f4!important;
  }
  .joint-comment-composer,.mp-comment-form .joint-comment-composer {
    display:flex!important;flex-direction:row!important;align-items:center!important;gap:5px!important;
    width:100%!important;min-width:0!important;flex:1 1 100%!important;
    padding:5px 9px!important;border:1px solid #ded9e7!important;border-radius:25px!important;
    background:#fff!important;box-sizing:border-box!important;min-height:48px!important;
  }
  .joint-comment-composer textarea,.mp-comment-form textarea,.comment-form textarea {
    display:block!important;flex:1 1 auto!important;width:0!important;min-width:0!important;
    min-height:34px!important;height:34px!important;max-height:34px!important;resize:none!important;
    overflow-y:auto!important;padding:5px 3px!important;margin:0!important;border:0!important;
    outline:0!important;background:transparent!important;line-height:1.4!important;box-shadow:none!important;
  }
  .joint-comment-composer .joint-comment-sticker-draft {flex:0 0 auto!important;width:auto!important;max-width:48px!important;height:40px!important;margin:0!important;}
  .joint-comment-composer button[aria-label="Add sticker, upload or gift"],
  .joint-comment-composer button[aria-label="Post comment"] {
    display:inline-flex!important;align-items:center!important;justify-content:center!important;
    flex:0 0 30px!important;width:30px!important;height:36px!important;min-width:30px!important;
    padding:0!important;margin:0!important;border:0!important;border-radius:0!important;
    background:transparent!important;box-shadow:none!important;outline:0!important;
  }
  .joint-comment-composer button[aria-label="Add sticker, upload or gift"] {font-size:23px!important;color:#5424b5!important;}
  .joint-comment-composer button[aria-label="Post comment"] {font-size:28px!important;color:#6938d1!important;}
  .comment,.mp-comment,.mp-comment-reply,[data-jointCommentId] {
    display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;
    box-sizing:border-box!important;padding:7px 10px!important;margin:3px 0!important;
    border-radius:14px!important;line-height:1.28!important;box-shadow:0 1px 2px #33204a0a!important;
  }
  .comment p,.mp-comment p {margin:2px 0 4px!important;line-height:1.32!important;font-size:.98rem!important;}
  .comment-person,.mp-comment-head {margin:0 0 3px!important;gap:7px!important;}
  .comment-person img,.mp-comment img {width:34px!important;height:34px!important;}
  .comment > small,.mp-comment > small,.mp-comment-reply > small,.comment time,.mp-comment time,
  .comment .comment-date,.mp-comment .comment-date {display:none!important;}
  .comment .comment-replies,.mp-comment-replies,.joint-reply-area {
    margin:3px 0 0 10px!important;padding:0!important;border:0!important;border-left:2px solid #e3d5f5!important;
    border-radius:0!important;background:transparent!important;max-height:none!important;height:auto!important;
  }
  .mp-comment-reply-list,.joint-reply-list {padding:2px 0 2px 7px!important;gap:3px!important;}
  .mp-comment-reply-footer,.joint-reply-footer {padding:0 0 0 7px!important;border:0!important;background:transparent!important;}
  .mp-comment-reply-footer button,.joint-reply-footer button {
    display:inline-flex!important;align-items:center!important;justify-content:center!important;
    min-width:22px!important;width:22px!important;height:22px!important;padding:0!important;
    border:0!important;border-radius:0!important;background:transparent!important;color:#5424b5!important;
    font-size:19px!important;line-height:1!important;font-weight:900!important;box-shadow:none!important;
  }
  .mp-comment > button,.comment > button:not(.joint-comment-react-add),[data-jointCommentId] > button {display:none!important;}
  .mp-comment-replies .mp-comment-reply {padding:6px 8px!important;margin:2px 0!important;}
  .joint-own-comment-list,.mp-comment-list,.comments.open .comment-list {gap:5px!important;padding:7px 0 12px!important;}
  .mp-comment-form input {min-width:0!important;}

  `;
  document.head.appendChild(style);
  const panels = () => [...document.querySelectorAll('.comments.open,.mp-comment-panel:not([hidden]),.joint-comment-panel:not([hidden])')];
  function addClose(panel) {
    if (panel.querySelector(':scope > .joint-comment-close,:scope > .mp-comment-close')) return;
    const b=document.createElement('button'); b.type='button'; b.className=panel.classList.contains('mp-comment-panel')?'mp-comment-close':'joint-comment-close';
    b.textContent='×'; b.setAttribute('aria-label','Close comments');
    b.addEventListener('click',()=> {
      if(panel.classList.contains('mp-comment-panel')||panel.classList.contains('joint-comment-panel')) { panel.hidden=true; panel.style.display='none'; }
      else panel.classList.remove('open');
      document.body.style.overflow='';
    });
    panel.prepend(b);
  }
  const sync=()=>panels().forEach(addClose);
  new MutationObserver(sync).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden']});
  sync();

  const compactReplyToggles = () => {
    document.querySelectorAll('.mp-comment-reply-footer button,.joint-reply-footer button').forEach(button => {
      const label=(button.textContent||'').trim();
      if (/^(?:View replies|⌃|\^)/i.test(label) || /repl(?:y|ies)/i.test(label)) {
        button.textContent='⌃';
        button.setAttribute('aria-label','Show more replies');
        button.title='Show more replies';
      }
    });
  };
  compactReplyToggles();
  new MutationObserver(compactReplyToggles).observe(document.documentElement,{subtree:true,childList:true,characterData:true});
  let holdTimer=null, heldNode=null, startPoint=null, swipeNode=null;
  document.addEventListener('pointerdown',e=>{
    const node=e.target.closest('.comment,.mp-comment,.mp-comment-reply,[data-jointCommentId]');
    if(!node || e.target.closest('button,input,textarea,a')) return;
    heldNode=node; startPoint={x:e.clientX,y:e.clientY};
    holdTimer=setTimeout(()=>{
      if(!heldNode?.isConnected)return;
      const plus=heldNode.querySelector('.joint-comment-react-add,.mp-comment-react-add,.joint-comment-reaction-add,button[aria-label="React to comment"],[data-jointCommentId] button[aria-label*="React"]');
      if(plus) plus.click();
      else {
        const picker=heldNode.querySelector('.joint-comment-emoji-picker');
        if(picker) picker.hidden=false;
      }
      heldNode=null;
    },520);
  },{passive:true});
  document.addEventListener('pointermove',e=>{
    if(!holdTimer||!startPoint)return;
    if(Math.hypot(e.clientX-startPoint.x,e.clientY-startPoint.y)>12){clearTimeout(holdTimer);holdTimer=null;heldNode=null;}
  },{passive:true});
  const clearHold=()=>{if(holdTimer)clearTimeout(holdTimer);holdTimer=null;heldNode=null;startPoint=null;};
  document.addEventListener('pointerup',clearHold,{passive:true});
  document.addEventListener('pointercancel',clearHold,{passive:true});
  document.addEventListener('touchstart',e=>{
    const node=e.target.closest('.comment,.mp-comment,.mp-comment-reply,[data-jointCommentId]');
    if(!node||e.target.closest('button,input,textarea,a'))return;
    const t=e.touches[0]; swipeNode=node; startPoint={x:t.clientX,y:t.clientY};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!swipeNode||!startPoint)return;
    const t=e.touches[0],dx=t.clientX-startPoint.x,dy=t.clientY-startPoint.y;
    if(dx>0&&Math.abs(dy)<45)swipeNode.style.transform='translateX('+Math.min(80,dx)+'px)';
  },{passive:true});
  document.addEventListener('touchend',e=>{
    if(!swipeNode||!startPoint)return;
    const t=e.changedTouches[0],dx=t.clientX-startPoint.x,dy=t.clientY-startPoint.y,node=swipeNode;
    node.style.transition='transform .18s ease';node.style.transform='translateX(0)';
    setTimeout(()=>{if(node.isConnected)node.style.transition='';},220);
    if(dx>65&&Math.abs(dy)<45){
      const reply=node.querySelector(':scope > button:not(.joint-comment-react-add),:scope > .mp-comment-actions button,:scope > button[aria-label*="Reply"]');
      if(reply) reply.click();
      else {
        const parent=node.closest('.comment,.mp-comment');
        const action=parent?.querySelector('button[aria-label*="Reply"],button[data-reply]');
        action?.click();
      }
    }
    swipeNode=null;startPoint=null;
  },{passive:true});
})();
