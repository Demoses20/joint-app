/* JOINT app-wide error and connectivity reporting. No backend behaviour is changed. */
(() => {
  'use strict';
  // Preserve fetch semantics while replacing browser-specific transport text
  // with a stable JOINT network classification for application catch blocks.
  if(typeof window.fetch==='function'&&!window.fetch.__jointWrapped){
    const nativeFetch=window.fetch.bind(window);
    const jointFetch=(...args)=>nativeFetch(...args).catch(cause=>{
      window.jointLastNetworkFailureAt=Date.now();
      const error=new TypeError('Network error. Check your internet connection and try again.');
      error.name='JointNetworkError';error.code='JOINT_NETWORK_ERROR';error.cause=cause;throw error;
    });
    jointFetch.__jointWrapped=true;window.fetch=jointFetch;
  }
  const STYLE = `#joint-network-status{position:fixed;z-index:2147483646;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));max-width:680px;margin:auto;padding:12px 16px;border-radius:14px;background:#32134f;color:#fff;box-shadow:0 10px 32px #16072d55;font:600 14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;display:none}#joint-network-status[data-kind=error]{background:#8e263d}#joint-network-status[data-kind=success]{background:#245c45}#joint-network-status button{float:right;margin-left:12px;border:0;background:#ffffff22;color:#fff;border-radius:8px;padding:3px 8px;font-weight:800}`;
  function ensureUI(){
    if(!document.getElementById('joint-network-status')){
      const style=document.createElement('style');style.textContent=STYLE;document.head.append(style);
      const box=document.createElement('div');box.id='joint-network-status';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
      const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Dismiss message');close.onclick=()=>{box.style.display='none';};
      const message=document.createElement('span');message.id='joint-network-status-message';box.append(close,message);document.body.append(box);
    }
  }
  function describe(error,fallback='Something went wrong. Please try again.'){
    const parts=[];let e=error;
    for(let i=0;e&&i<4;i++,e=e.cause||e.context){parts.push([e.message,e.details,e.hint,e.code].filter(Boolean).join(' '));}
    const raw=parts.join(' '),m=raw.toLowerCase();
    if(navigator.onLine===false||/failed to fetch|fetch failed|networkerror|network request failed|load failed|err_network|network.*(timeout|unreachable|reset)|connection.*(reset|refused|timed out)|joint_network_error/.test(m))return 'Network error. Check your internet connection and try again.';
    if(/jwt expired|invalid jwt|not authenticated|unauthorized|\b401\b/.test(m))return 'Your sign-in session has expired. Sign in again and retry.';
    if(/permission denied|not allowed|forbidden|\b403\b/.test(m))return 'You do not have permission to complete this action.';
    if(/pgrst116|no rows|no data|not found|does not exist|\b404\b/.test(m))return 'No data found for this request.';
    if(/too many requests|rate limit|\b429\b/.test(m))return 'Too many requests. Wait a moment and try again.';
    if(/edge function|functionsfetcherror|function.*(unavailable|not found)|\b502\b|\b503\b|\b504\b|\b500\b|internal server/.test(m))return 'The JOINT service is temporarily unavailable. Please try again shortly.';
    if(/23505|duplicate key|unique constraint/.test(m))return 'This item already exists. Refresh the page and check before trying again.';
    if(/23503|foreign key/.test(m))return 'This action refers to information that is no longer available. Refresh and try again.';
    if(/23502|not-null constraint/.test(m))return 'Some required information is missing. Check the form and try again.';
    const clean=raw.replace(/supabase|postgrest|edge function|functionsfetcherror/ig,'JOINT service').replace(/\s+/g,' ').trim();
    return clean||fallback;
  }
  window.jointExplainError=describe;
  window.jointShowError=(messageOrError,options={})=>{
    if(!document.body)return;
    ensureUI();const box=document.getElementById('joint-network-status');
    document.getElementById('joint-network-status-message').textContent=typeof messageOrError==='string'?messageOrError:describe(messageOrError,options.fallback);
    box.dataset.kind=options.kind||'error';box.style.display='block';
    if(options.duration!==0){clearTimeout(box._jointHideTimer);box._jointHideTimer=setTimeout(()=>{box.style.display='none';},options.duration||6500);}
  };
  // Some legacy JOINT screens render caught Supabase transport exceptions
  // directly into notices. Correct only the known generic transport wording,
  // and only when the browser confirms offline or a fetch just failed.
  function correctLegacyTransportText(root){
    if(!root||!root.querySelectorAll)return;
    const nodes=[];
    if(root.nodeType===Node.TEXT_NODE)nodes.push(root);
    else nodes.push(...root.querySelectorAll('*'));
    for(const element of nodes){
      if(element.nodeType!==Node.TEXT_NODE&&element.children?.length)continue;
      const value=element.nodeType===Node.TEXT_NODE?element.nodeValue:element.textContent;
      if(!value||!/failed to send a request to the edge function|supabase.*(fetch|network)|failed to fetch/i.test(value))continue;
      const recent=Date.now()-Number(window.jointLastNetworkFailureAt||0)<20000;
      if(navigator.onLine===false||recent){
        if(element.nodeType===Node.TEXT_NODE)element.nodeValue='Network error. Check your internet connection and try again.';
        else element.textContent='Network error. Check your internet connection and try again.';
      }
    }
  }
  if(typeof MutationObserver!=='undefined'){
    const observer=new MutationObserver(records=>records.forEach(record=>{
      if(record.type==='characterData')correctLegacyTransportText(record.target);
      else record.addedNodes.forEach(node=>correctLegacyTransportText(node));
    }));
    const observe=()=>{if(document.body)observer.observe(document.body,{subtree:true,childList:true,characterData:true});};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observe,{once:true});else observe();
  }
  function connectivity(){
    if(navigator.onLine===false)window.jointShowError('You are offline. JOINT will reconnect when your internet connection returns.',{duration:0});
    else if(document.getElementById('joint-network-status')?.textContent.includes('You are offline'))window.jointShowError('Connection restored. You can try your action again.',{kind:'success'});
  }
  window.addEventListener('offline',connectivity);
  window.addEventListener('online',connectivity);
  window.addEventListener('unhandledrejection',event=>{
    const error=event.reason;
    console.error('JOINT unhandled application error:',error);
    window.jointShowError(error,{fallback:'An unexpected error occurred. Please try again.'});
  });
  window.addEventListener('error',event=>{
    // Resource load events also fire for optional assets (icons, analytics,
    // images and stylesheets) and can be harmless during navigation. Do not
    // raise a global error toast for those events. Real application errors
    // remain visible through explicit request handling and uncaught exceptions.
    if(event.target&&event.target!==window)return;
    if(event.error){
      const message=String(event.message||event.error.message||'');
      if(/Cannot read properties of null.*focus|reading ['\\"]focus['\\"]|Identifier ['\\"]JOINT_JOINT_service_URL['\\"] has already been declared/i.test(message)){
        console.warn('JOINT non-critical UI initialization issue:',event.error);return;
      }
      window.jointShowError(event.error,{fallback:'An unexpected page error occurred.'});
    }
  },true);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',connectivity,{once:true});else connectivity();
})();
