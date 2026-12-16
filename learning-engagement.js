/* JOINT learning engagement: likes, comments/replies, shares, saves and follows for schools and courses. */
(function(){'use strict';
const TABLE='joint_learning_engagement';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let db=null,user=null,initPromise=null;const profileCache=new Map();
async function connect(){if(initPromise)return initPromise;initPromise=(async()=>{db=window.jointSupabaseConnection?await window.jointSupabaseConnection:null;if(!db)throw new Error('Supabase is not available');const r=await db.auth.getUser();user=r.data&&r.data.user;return db})();try{return await initPromise}catch(error){initPromise=null;db=null;user=null;throw error}}
function compactCount(value){const n=Number(value)||0;if(n>=1000000)return (n/1000000).toFixed(n>=10000000?0:1).replace(/\.0$/,'')+'M+';if(n>=1000)return (n/1000).toFixed(n>=10000?0:1).replace(/\.0$/,'')+'K+';return String(n)}
function iconMarkup(name){const paths={save:'<path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.8L6 21z"/>',view:'<path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/>'};return '<span class="action-icon" aria-hidden="true"><svg viewBox="0 0 24 24">'+(paths[name]||'')+'</svg></span>'}
function actionButton(icon,kind,count,active,title){const b=document.createElement('button');b.type='button';b.className='action'+(active?' selected':'');b.dataset.action=kind;b.title=title||kind;b.setAttribute('aria-label',title||kind);if(kind==='save'||kind==='view')b.insertAdjacentHTML('afterbegin',iconMarkup(kind));else{const i=document.createElement('span');i.className='action-icon';i.setAttribute('aria-hidden','true');i.textContent=icon;b.append(i)}const c=document.createElement('span');c.className='action-count';c.textContent=compactCount(count);b.append(c);return b}
function style(){if(document.getElementById('joint-learning-engagement-css'))return;const s=document.createElement('style');s.id='joint-learning-engagement-css';s.textContent='.joint-learning-engagement.actions{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:2px;padding:8px 0 0;border-top:1px solid #f0ebf6;margin-top:13px}.joint-learning-engagement .action{position:relative;min-width:0;min-height:49px;height:50px;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;padding:0 0 10px;overflow:visible;color:#777486;font:inherit;font-size:1rem;cursor:pointer;transition:transform .16s ease,color .16s ease}.joint-learning-engagement .action-icon{font-size:1.65rem;line-height:1;display:flex;align-items:center;justify-content:center;min-height:30px}.joint-learning-engagement .action-icon svg{width:27px;height:27px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}.joint-learning-engagement .action-count{position:absolute;bottom:0;left:50%;transform:translateX(-50%);display:inline-flex;align-items:center;justify-content:center;min-width:20px;max-width:calc(100% - 2px);height:16px;padding:0 5px;border-radius:999px;background:#f1edf7;color:#51465f;font-size:.65rem;font-weight:800;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.joint-learning-engagement .action:hover{color:#5424b5}.joint-learning-engagement .action.selected{color:#d92d55!important;background:transparent!important;border:0!important}.joint-learning-engagement .action.selected .action-count{background:#ffe2e8;color:#b42345}.joint-learning-engagement .action:disabled{opacity:.8;cursor:default}.joint-learning-engagement .action:active{transform:scale(.94)}.joint-learning-engagement .action:focus-visible{outline:2px solid #bba0f4;outline-offset:3px;border-radius:8px!important}.joint-engage-loading{grid-column:1/-1;display:block;width:100%;box-sizing:border-box;text-align:center;padding:12px 8px;color:#777486;font-size:.9rem;overflow-wrap:anywhere}.joint-engage-retry{grid-column:1/-1;justify-self:center;border:1px solid #e4d9f3!important;border-radius:999px!important;background:#f4ebff!important;color:#5b2ab8!important;padding:9px 14px!important;font-weight:800!important;white-space:normal}.joint-engage-comments{grid-column:1/-1;width:100%;margin-top:8px;padding:10px;border:1px solid #e7e0f1;border-radius:14px;background:#fff;box-sizing:border-box}.joint-engage-comment-list{max-height:300px;overflow-y:auto;overscroll-behavior:contain;padding:2px 4px 2px 0;scrollbar-width:thin}.joint-engage-comment-list::-webkit-scrollbar,.joint-engagement-activity-scroll::-webkit-scrollbar{width:6px}.joint-engage-comment-list::-webkit-scrollbar-thumb,.joint-engagement-activity-scroll::-webkit-scrollbar-thumb{background:#d8c9ef;border-radius:999px}.joint-engagement-activity-scroll{max-height:340px;overflow-y:auto;overscroll-behavior:contain;padding-right:4px;scrollbar-width:thin}.joint-engage-comment-head{display:flex;align-items:center;gap:9px;min-width:0}.joint-engage-profile{display:inline-flex;align-items:center;gap:8px;min-width:0;color:inherit;text-decoration:none;font-weight:800}.joint-engage-profile:hover{text-decoration:underline;color:#5424b5}.joint-engage-avatar{width:34px;height:34px;flex:0 0 34px;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;border-radius:50%;background:#f2e8ff;color:#5424b5;font-weight:800;font-size:.8rem}.joint-engage-avatar img{width:100%;height:100%;object-fit:cover;display:block}.joint-engage-profile-name{overflow-wrap:anywhere}.joint-engage-comment-meta{display:flex;flex-direction:column;min-width:0;gap:2px}.joint-engage-comment-meta small{font-size:.75rem}.joint-engage-comments[hidden]{display:none!important}.joint-engage-comments textarea{width:100%;min-height:72px;border:1px solid #ded5ec;border-radius:10px;padding:10px;font:inherit;box-sizing:border-box}.joint-engage-comments button{margin-top:7px}.joint-engage-comment{box-sizing:border-box;width:100%;max-width:100%;min-width:0;padding:10px;margin:8px 0;background:#faf8fd;border:1px solid #eee7f5;border-radius:10px;overflow-wrap:anywhere;word-break:break-word;overflow-x:hidden}.joint-engage-comment *{box-sizing:border-box;min-width:0;max-width:100%}.joint-engage-comment small{color:#777486}.joint-engage-comment p{margin:5px 0}.joint-engage-reply{margin-left:0;padding-left:8px;border-left:3px solid #d7c4fb;width:100%;max-width:100%;min-width:0}.joint-engage-error{font-size:12px;color:#a12a2a;grid-column:1/-1}.joint-engagement-dashboard-item{padding:14px;border:1px solid #e7e0f1;border-radius:14px;margin:12px 0;background:#fff}.joint-engagement-dashboard-item textarea{width:100%;min-height:65px;box-sizing:border-box;border:1px solid #ded5ec;border-radius:10px;padding:10px;font:inherit}.joint-engagement-dashboard-item button{margin-top:7px}.joint-engagement-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.joint-engagement-tabs button{border:1px solid #e7e0f1;background:#f5efff;color:#5424b5;border-radius:999px;padding:9px 12px;font-weight:800}.joint-engagement-empty{padding:16px;background:#faf8fd;border-radius:12px;color:#777486}@media(max-width:600px){.joint-learning-engagement.actions{gap:1px}.joint-learning-engagement .action{height:48px;min-height:48px}.joint-learning-engagement .action-icon{font-size:1.55rem}.joint-learning-engagement .action-icon svg{width:25px;height:25px}.joint-learning-engagement .action-count{font-size:.61rem;min-width:18px;height:15px;padding:0 4px}}.joint-engage-comments,.joint-engage-comment-list,.joint-engage-comment,.joint-engage-comment-body,.joint-engage-comment-text,.joint-engage-reply{color:#241b32;font-weight:650;line-height:1.7}.joint-engage-comment p{color:#241b32!important;font-weight:800!important;font-size:1rem!important;line-height:1.7!important;text-shadow:0 0 .01px currentColor}.joint-engage-comment p{margin:7px 0!important}.joint-engage-comments textarea,.joint-engage-comments input{color:#211b2b;font-weight:600}.joint-engage-comments .muted{color:#595267;font-weight:600}.joint-comment-reaction-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:7px 0}.joint-comment-react-add{border:0!important;background:#f0e8ff!important;color:#5424b5!important;border-radius:50%!important;width:36px;height:36px;font-weight:900;font-size:1.2rem}.joint-comment-emoji-picker{display:flex;flex-direction:row;flex-wrap:wrap;gap:8px;padding:7px 0}.joint-comment-emoji-picker[hidden]{display:none}.joint-comment-emoji-picker button,.joint-comment-reaction{border:0!important;box-shadow:none!important;background:transparent!important;padding:3px!important;display:inline-flex;align-items:center;gap:4px;font-size:1.1rem}.joint-comment-emoji-picker button{font-size:1.5rem}.joint-comment-reaction-count{font-size:.78rem;font-weight:800;color:#655b70}.joint-engage-comment-form{display:grid;gap:9px;margin-top:12px}.joint-engage-comment-form textarea{width:100%;max-width:100%;min-width:0;box-sizing:border-box;resize:none;overflow-y:auto}.joint-engage-comment-form .btn{justify-self:start;min-height:40px;padding:8px 14px;line-height:1.2}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comments textarea,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comments textarea,.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment form textarea,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment form textarea{display:block;width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;resize:none!important;overflow-x:hidden!important;white-space:pre-wrap;overflow-wrap:anywhere}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head{display:flex;flex-wrap:wrap;align-items:center;min-width:0}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head .joint-engage-profile,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head .joint-engage-profile{flex:1 1 100%;width:100%;max-width:100%;min-width:0;white-space:normal}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head .joint-engage-profile-name,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head .joint-engage-profile-name{white-space:normal;overflow-wrap:break-word;word-break:normal;min-width:0}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-meta,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-meta{margin-left:42px}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-replies,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-replies{display:flex;flex-direction:column;gap:0;margin:8px 0 0 0;padding:7px 12px;background:#fff;border:1px solid #eee7f5;border-radius:12px;width:100%;max-width:100%;min-width:0;box-sizing:border-box;max-height:280px;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply{display:block!important;width:100%!important;max-width:100%!important;min-width:0!important;height:auto!important;max-height:none!important;min-height:0!important;margin:0!important;padding:10px 2px!important;border:0!important;border-bottom:1px solid #f0ebf5!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;overflow:visible!important}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply:last-child,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply:last-child{border-bottom:0!important}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-engage-comment-head,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-engage-comment-head{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:8px!important}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-engage-profile,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-engage-profile{flex:0 1 auto!important;width:auto!important;max-width:100%!important;white-space:normal!important}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-engage-comment-meta,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-engage-comment-meta{margin-left:0!important}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-comment-reaction-row,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-comment-reaction-row{margin:4px 0}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply form,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply form{display:flex!important;flex-direction:row!important;align-items:center!important;gap:7px!important;width:100%!important;margin:7px 0 0!important;padding:0!important;box-sizing:border-box!important}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply form textarea,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply form textarea{flex:1 1 auto!important;width:0!important;min-width:0!important;min-height:40px!important;height:40px!important;max-height:64px!important;padding:8px 10px!important;border:1px solid #ded5ec!important;border-radius:10px!important;background:#fff!important;resize:none!important;overflow-y:auto!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important}.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply form button,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply form button{flex:0 0 auto!important;min-height:38px!important;margin:0!important;padding:7px 12px!important;white-space:nowrap!important}';s.textContent += `
/* Final learning-comments layout: full-width panel and comfortably spaced replies in one shared thread. */
.joint-learning-engagement.actions{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;align-self:stretch!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comments,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comments,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comments{display:flex!important;flex-direction:column!important;align-items:stretch!important;grid-column:1/-1!important;width:100%!important;max-width:100%!important;min-width:0!important;min-height:0!important;max-height:62vh!important;overflow:hidden!important;padding:14px!important;box-sizing:border-box!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-list,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-list,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-list{display:flex!important;flex:1 1 auto!important;flex-direction:column!important;align-items:stretch!important;gap:10px!important;width:100%!important;max-width:100%!important;min-width:0!important;min-height:110px!important;max-height:48vh!important;overflow-y:auto!important;overflow-x:hidden!important;padding:3px 5px 8px 0!important;box-sizing:border-box!important;-webkit-overflow-scrolling:touch!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment{display:block!important;flex:0 0 auto!important;align-self:stretch!important;width:100%!important;max-width:100%!important;min-width:0!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:13px!important;overflow:visible!important;box-sizing:border-box!important;line-height:1.55!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-head{display:flex!important;flex-flow:row nowrap!important;align-items:center!important;justify-content:flex-start!important;gap:10px!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow:visible!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head .joint-engage-profile,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head .joint-engage-profile,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-head .joint-engage-profile{display:flex!important;flex:1 1 auto!important;align-items:center!important;gap:9px!important;width:auto!important;max-width:calc(100% - 55px)!important;min-width:0!important;white-space:normal!important;overflow:visible!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head .joint-engage-profile-name,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head .joint-engage-profile-name,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-head .joint-engage-profile-name{display:block!important;flex:1 1 auto!important;width:auto!important;min-width:0!important;max-width:100%!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important;line-height:1.35!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-meta,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-meta,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-meta{display:block!important;flex:0 0 auto!important;width:auto!important;max-width:55px!important;min-width:0!important;margin:0!important;padding:0!important;text-align:right!important;white-space:normal!important;overflow-wrap:anywhere!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-meta small,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-meta small,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-meta small{display:inline!important;font-size:.76rem!important;line-height:1.3!important;white-space:normal!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-replies,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-replies,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-replies{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:9px!important;width:100%!important;max-width:100%!important;min-width:0!important;min-height:0!important;max-height:48vh!important;margin:10px 0 0!important;padding:10px!important;background:#fff!important;border:1px solid #eee7f5!important;border-radius:13px!important;box-sizing:border-box!important;overflow-y:auto!important;overflow-x:hidden!important;-webkit-overflow-scrolling:touch!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-thread-reply{display:block!important;flex:0 0 auto!important;align-self:stretch!important;width:100%!important;max-width:100%!important;min-width:0!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:12px!important;border:1px solid #eee7f5!important;border-radius:11px!important;background:#fff!important;box-shadow:none!important;overflow:visible!important;box-sizing:border-box!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-engage-comment-head,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-engage-comment-head,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-thread-reply .joint-engage-comment-head{flex-wrap:nowrap!important;gap:9px!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-engage-profile,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-engage-profile,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-thread-reply .joint-engage-profile{flex:1 1 auto!important;max-width:calc(100% - 55px)!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-engage-comment-meta,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-engage-comment-meta,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-thread-reply .joint-engage-comment-meta{flex:0 0 auto!important;width:auto!important;max-width:55px!important;margin:0!important;text-align:right!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply>p,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply>p,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-thread-reply>p{display:block!important;width:100%!important;max-width:100%!important;margin:9px 0!important;line-height:1.55!important;overflow-wrap:anywhere!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply .joint-comment-reaction-row,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply .joint-comment-reaction-row,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-thread-reply .joint-comment-reaction-row{display:flex!important;flex-flow:row wrap!important;align-items:center!important;gap:8px!important;width:100%!important;margin:8px 0!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-form,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-form,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-form{display:flex!important;flex-direction:row!important;align-items:center!important;gap:8px!important;width:100%!important;max-width:100%!important;min-width:0!important;flex:0 0 auto!important;margin:10px 0 0!important;padding:10px 0 0!important;border-top:1px solid #f0ebf6!important;box-sizing:border-box!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-form textarea,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-form textarea,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-form textarea{flex:1 1 auto!important;width:0!important;min-width:0!important;min-height:44px!important;height:44px!important;max-height:90px!important;padding:9px 11px!important;resize:none!important;box-sizing:border-box!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-form button,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-form button,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-form button{flex:0 0 auto!important;margin:0!important;white-space:nowrap!important}
@media(max-width:600px){
 .joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comments,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comments,.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comments{padding:12px!important;max-height:64vh!important}
 .joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-list,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-list,.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-list{max-height:50vh!important;min-height:110px!important;gap:10px!important}
 .joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-replies,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-replies,.joint-learning-engagement[data-engagement-type="class"] .joint-engage-replies{max-height:50vh!important;padding:9px!important;gap:9px!important}
 .joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-form,.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-form,.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-form{gap:7px!important}

/* School / institute / course only: widen comment and reply cards without changing post cards or other engagement surfaces. */
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comments,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comments,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comments{
  width:calc(100% + 48px)!important;
  max-width:none!important;
  min-width:0!important;
  margin-left:-24px!important;
  margin-right:-24px!important;
  padding-left:16px!important;
  padding-right:16px!important;
  box-sizing:border-box!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-list,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-list,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment-list{
  width:100%!important;
  max-width:none!important;
  padding-left:0!important;
  padding-right:0!important;
  box-sizing:border-box!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-comment{
  width:100%!important;
  max-width:none!important;
  min-width:0!important;
  box-sizing:border-box!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-replies,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-replies,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-replies{
  width:calc(100% + 20px)!important;
  max-width:none!important;
  margin-left:-10px!important;
  margin-right:-10px!important;
  box-sizing:border-box!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply,
.joint-learning-engagement[data-engagement-type="class"] .joint-engage-thread-reply{
  width:100%!important;
  max-width:none!important;
  min-width:0!important;
  box-sizing:border-box!important;
}

}
`;s.textContent += "\n/* Match the existing social.js comment palette; scope only school/institute/course learning comments. */\n.joint-learning-engagement[data-engagement-type=\"school\"] .joint-engage-comment:not(.joint-engage-reply),\n.joint-learning-engagement[data-engagement-type=\"institute\"] .joint-engage-comment:not(.joint-engage-reply),\n.joint-learning-engagement[data-engagement-type=\"course\"] .joint-engage-comment:not(.joint-engage-reply),\n.joint-learning-engagement[data-engagement-type=\"class\"] .joint-engage-comment:not(.joint-engage-reply) {\n  background:#d9c8f5!important;\n  border:1px solid #b99be8!important;\n  border-radius:10px!important;\n  color:#241b32!important;\n}\n.joint-learning-engagement[data-engagement-type=\"school\"] .joint-engage-comment:not(.joint-engage-reply) *,\n.joint-learning-engagement[data-engagement-type=\"institute\"] .joint-engage-comment:not(.joint-engage-reply) *,\n.joint-learning-engagement[data-engagement-type=\"course\"] .joint-engage-comment:not(.joint-engage-reply) *,\n.joint-learning-engagement[data-engagement-type=\"class\"] .joint-engage-comment:not(.joint-engage-reply) * {\n  color:#241b32!important;\n}\n.joint-learning-engagement[data-engagement-type=\"school\"] .joint-engage-reply,\n.joint-learning-engagement[data-engagement-type=\"institute\"] .joint-engage-reply,\n.joint-learning-engagement[data-engagement-type=\"course\"] .joint-engage-reply,\n.joint-learning-engagement[data-engagement-type=\"class\"] .joint-engage-reply {\n  background:#f3edff!important;\n  border:1px solid #e2d5f7!important;\n  border-radius:8px!important;\n  color:#241b32!important;\n  margin:5px 0!important;\n  padding:10px!important;\n}\n.joint-learning-engagement[data-engagement-type=\"school\"] .joint-engage-replies,\n.joint-learning-engagement[data-engagement-type=\"institute\"] .joint-engage-replies,\n.joint-learning-engagement[data-engagement-type=\"course\"] .joint-engage-replies,\n.joint-learning-engagement[data-engagement-type=\"class\"] .joint-engage-replies {\n  background:#fff!important;\n  border:1px solid #d8cde8!important;\n  border-radius:12px!important;\n}\n.joint-learning-engagement[data-engagement-type=\"school\"] .joint-engage-reply-list .joint-engage-comment,\n.joint-learning-engagement[data-engagement-type=\"institute\"] .joint-engage-reply-list .joint-engage-comment,\n.joint-learning-engagement[data-engagement-type=\"course\"] .joint-engage-reply-list .joint-engage-comment,\n.joint-learning-engagement[data-engagement-type=\"class\"] .joint-engage-reply-list .joint-engage-comment {\n  background:#f3edff!important;\n  border:1px solid #e2d5f7!important;\n  border-radius:8px!important;\n  color:#241b32!important;\n}\n";s.textContent += `
/* School / institute / course post engagement: full-width, borderless and compact. */
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]),
.joint-learning-engagement[data-engagement-type="course"]{width:100%!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comments,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comments{width:calc(100% + 20px)!important;max-width:none!important;margin:8px -10px 0!important;padding:10px 8px!important;border:0!important;border-radius:0!important;box-shadow:none!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-list,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-list{padding:0!important;gap:0!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment{padding:7px 9px!important;margin:3px 0!important;border:0!important;border-radius:12px!important;background:#eee4fb!important;line-height:1.35!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment p,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment p{margin:3px 0!important;line-height:1.35!important;font-size:.95rem!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head{gap:7px!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-avatar,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-avatar{width:30px!important;height:30px!important;flex-basis:30px!important}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-comment-reaction-row,
.joint-learning-engagement[data-engagement-type="course"] .joint-comment-reaction-row{display:flex!important;align-items:center!important;gap:7px!important;margin:2px 0!important;min-height:22px!important}
.joint-learning-engagement .joint-comment-emoji-picker{position:absolute!important;z-index:30!important;display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:5px!important;padding:6px 9px!important;background:#fff!important;border:1px solid #e5d9f5!important;border-radius:999px!important;box-shadow:0 4px 18px #241b3226!important}
.joint-learning-engagement .joint-comment-emoji-picker[hidden]{display:none!important}
.joint-learning-engagement .joint-comment-emoji-picker button{font-size:1.35rem!important;padding:2px 4px!important;margin:0!important}
.joint-learning-engagement .joint-comment-reaction-row{position:relative!important}
.joint-learning-engagement .joint-engage-replies{margin:3px 0 0!important;padding:3px 7px!important;border:0!important;border-radius:9px!important;background:#e8dcf8!important}
.joint-learning-engagement .joint-engage-thread-reply{padding:5px 2px!important;margin:0!important;border:0!important;border-bottom:1px solid #d9c9ee!important}
.joint-learning-engagement .joint-engage-thread-reply p{margin:2px 0!important}
.joint-learning-engagement .joint-engage-reply-footer{padding:0!important;margin:0!important;border:0!important;background:transparent!important}
.joint-learning-engagement .joint-engage-comment-form{position:relative!important;display:flex!important;flex-direction:row!important;align-items:center!important;gap:7px!important;width:100%!important;margin:8px 0 0!important;padding:7px 10px!important;border:1px solid #ded5ec!important;border-radius:999px!important;background:#fff!important;box-sizing:border-box!important}
.joint-learning-engagement .joint-engage-comment-form textarea{flex:1 1 auto!important;width:0!important;min-width:0!important;height:40px!important;min-height:40px!important;max-height:80px!important;margin:0!important;padding:8px 2px!important;border:0!important;border-radius:0!important;background:transparent!important;resize:none!important;outline:0!important}
.joint-learning-engagement .joint-engage-comment-form .joint-engage-send{order:-1!important;flex:0 0 30px!important;width:30px!important;height:30px!important;min-height:30px!important;margin:0!important;padding:0!important;border:0!important;border-radius:50%!important;background:transparent!important;color:#5424b5!important;font-size:1.8rem!important;font-weight:900!important;line-height:1!important}
.joint-learning-engagement .joint-engage-comment-form .joint-engage-send:hover{background:transparent!important}
`;
s.textContent += `
/* Compact school / institute / course post comment and reply cards only. */
const compactLearningCommentCss = \`
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comments,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comments,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comments {
  padding:8px!important;
  max-height:44vh!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-list,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment-list,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-list {
  gap:6px!important;
  min-height:0!important;
  max-height:34vh!important;
  padding:2px 3px 4px 0!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment {
  padding:7px 8px!important;
  line-height:1.3!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-head,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment-head,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-head {
  gap:6px!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-avatar,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-avatar,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-avatar {
  width:28px!important;height:28px!important;flex:0 0 28px!important;font-size:.7rem!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-meta,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment-meta,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-meta {
  margin-left:0!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment p,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment p,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment p {
  margin:4px 0!important;
  font-size:.9rem!important;
  line-height:1.35!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-replies,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-replies,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-replies {
  gap:4px!important;
  max-height:25vh!important;
  margin:5px 0 0!important;
  padding:5px 7px!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-thread-reply,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply {
  padding:6px 7px!important;
  margin:2px 0!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-thread-reply>p,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-thread-reply>p,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-thread-reply>p {
  margin:4px 0!important;
  font-size:.88rem!important;
  line-height:1.32!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment .joint-comment-reaction-row,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment .joint-comment-reaction-row,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment .joint-comment-reaction-row {
  gap:5px!important;margin:4px 0!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment .joint-comment-react-add,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment .joint-comment-react-add,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment .joint-comment-react-add {
  width:29px!important;height:29px!important;font-size:1rem!important;
}
.joint-learning-engagement:is([data-engagement-type="school"],[data-engagement-type="institute"]) .joint-engage-comment-form,
.joint-learning-engagement[data-engagement-type="institute"] .joint-engage-comment-form,
.joint-learning-engagement[data-engagement-type="course"] .joint-engage-comment-form {
  margin-top:6px!important;padding-top:6px!important;
}
\`;
s.textContent += compactLearningCommentCss;
`;;s.textContent += `
/* Keep the six engagement actions in one compact horizontal strip on every learning card, including nested branch cards. */
.joint-learning-engagement.actions,
.joint-learning-feed-card > .joint-learning-engagement.actions,
.joint-learning-feed-card .joint-learning-engagement.actions {
  display:grid!important;
  grid-template-columns:repeat(6,minmax(0,1fr))!important;
  grid-auto-flow:row!important;
  grid-auto-rows:50px!important;
  align-items:center!important;
  justify-items:stretch!important;
  justify-content:stretch!important;
  gap:2px!important;
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  height:auto!important;
  min-height:0!important;
  max-height:none!important;
  flex:none!important;
  flex-wrap:nowrap!important;
  box-sizing:border-box!important;
  overflow:visible!important;
}
.joint-learning-engagement.actions > .action,
.joint-learning-feed-card > .joint-learning-engagement.actions > .action,
.joint-learning-feed-card .joint-learning-engagement.actions > .action {
  display:flex!important;
  grid-column:auto!important;
  align-self:center!important;
  justify-self:stretch!important;
  flex:none!important;
  width:auto!important;
  min-width:0!important;
  max-width:100%!important;
  height:48px!important;
  min-height:48px!important;
  max-height:48px!important;
  margin:0!important;
  padding:2px 0 10px!important;
  box-sizing:border-box!important;
  overflow:visible!important;
}
.joint-learning-engagement.actions > .joint-engage-comments {grid-column:1/-1!important;width:100%!important;max-width:100%!important;}
`;
document.head.appendChild(s)}
async function fetchRows(type,id){const r=await db.from(TABLE).select('*').eq('target_type',type).eq('target_id',String(id)).order('created_at',{ascending:true}).limit(300);if(r.error)throw r.error;return (r.data||[]).filter(row=>!row.is_hidden||String(row.target_owner_id||'')===String(user?.id||''))}
async function loadProfiles(ids){const unique=[...new Set((ids||[]).filter(Boolean).map(String))].filter(id=>!profileCache.has(id));if(!unique.length)return;try{const r=await db.from('joint_profiles').select('id,display_name,username,avatar_url').in('id',unique);if(r.error)throw r.error;(r.data||[]).forEach(p=>profileCache.set(String(p.id),p));unique.forEach(id=>{if(!profileCache.has(id))profileCache.set(id,null)})}catch(e){console.warn('JOINT commenter profiles unavailable:',e.message);unique.forEach(id=>{if(!profileCache.has(id))profileCache.set(id,null)})}}
function profileIdentity(actorId,fallback='JOINT learner',compact=false){const id=String(actorId||''),p=profileCache.get(id)||{},name=p.display_name||p.username||fallback,link=document.createElement('a');link.className='joint-engage-profile';link.href=id?'member-profile.html?id='+encodeURIComponent(id):'#';link.setAttribute('aria-label','Open '+name+' profile');if(!id)link.addEventListener('click',e=>e.preventDefault());const avatar=document.createElement('span');avatar.className='joint-engage-avatar';if(p.avatar_url){const img=document.createElement('img');img.src=p.avatar_url;img.alt=name+' profile picture';img.loading='lazy';img.onerror=()=>{img.remove();avatar.textContent=initials(name)};avatar.append(img)}else avatar.textContent=initials(name);link.append(avatar);const label=document.createElement('span');label.className='joint-engage-profile-name';label.textContent=name;link.append(label);return link}
function initials(name){return String(name||'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'J'}
let learningCommentSheet=null,learningCommentSheetArea=null,learningCommentSheetRoot=null,learningCommentScrollY=0,learningCommentBodyState=null;
function syncLearningCommentSheetViewport(){
 if(!learningCommentSheet||!learningCommentSheet.classList.contains('is-open'))return;
 const vv=window.visualViewport;
 if(vv&&vv.height>0){
  const keyboardLikely=vv.height < (window.innerHeight||vv.height)*0.88;
  if(keyboardLikely){
   learningCommentSheet.style.setProperty('top',Math.max(0,vv.offsetTop||0)+'px','important');
   learningCommentSheet.style.setProperty('bottom','auto','important');
   learningCommentSheet.style.setProperty('height',Math.max(240,vv.height)+'px','important');
   learningCommentSheet.style.setProperty('max-height',Math.max(240,vv.height)+'px','important');
  }else{
   learningCommentSheet.style.removeProperty('top');
   learningCommentSheet.style.removeProperty('bottom');
   learningCommentSheet.style.removeProperty('height');
   learningCommentSheet.style.removeProperty('max-height');
  }
 }else{
  learningCommentSheet.style.removeProperty('top');
  learningCommentSheet.style.removeProperty('bottom');
  learningCommentSheet.style.removeProperty('height');
  learningCommentSheet.style.removeProperty('max-height');
 }
}
function ensureLearningCommentSheet(){if(learningCommentSheet)return learningCommentSheet;const sheet=document.createElement('section');sheet.className='joint-learning-comment-sheet';sheet.setAttribute('role','dialog');sheet.setAttribute('aria-modal','true');sheet.setAttribute('aria-label','Comments');sheet.innerHTML='<header class="joint-learning-comment-header"><strong>Comments</strong></header><div class="joint-learning-comment-handle" role="button" tabindex="0" aria-label="Drag down to close comments"><span></span></div><div class="joint-learning-comment-content"></div>';const css=document.createElement('style');css.id='joint-learning-comment-sheet-css';css.textContent=`
.joint-learning-comment-sheet{position:fixed!important;z-index:2147483000!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;height:min(78vh,820px)!important;max-height:88dvh!important;display:none;flex-direction:column!important;gap:0!important;padding:0 16px calc(10px + env(safe-area-inset-bottom))!important;margin:0!important;background:#fff!important;border-radius:28px 28px 0 0!important;box-shadow:0 -10px 40px rgba(20,12,35,.2)!important;box-sizing:border-box!important;overflow:hidden!important;color:#211b2b!important;transform:translateY(0);touch-action:pan-y}
.joint-learning-comment-sheet.is-open{display:flex!important;animation:jointLearningSheetIn .2s ease-out both}
@keyframes jointLearningSheetIn{from{transform:translateY(18px);opacity:.8}to{transform:translateY(0);opacity:1}}
.joint-learning-comment-handle{height:34px;min-height:34px;display:flex;align-items:center;justify-content:center;touch-action:none;cursor:grab;flex:0 0 34px}
.joint-learning-comment-handle span{display:block;width:58px;height:6px;border-radius:99px;background:#d8d2df}
.joint-learning-comment-header{display:flex;align-items:center;justify-content:center;min-height:42px;border-bottom:1px solid #eee9f3;font-size:19px;font-weight:800;flex:0 0 auto}
.joint-learning-comment-content{display:flex;flex:1 1 auto;flex-direction:column;min-height:0;overflow:hidden;padding:8px 0 0}
.joint-learning-comment-content>.joint-engage-comments{display:flex!important;flex:1 1 auto!important;flex-direction:column!important;width:100%!important;max-width:100%!important;min-height:0!important;height:100%!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:#fff!important;overflow:hidden!important;box-sizing:border-box!important}
.joint-learning-comment-content .joint-engage-comment-list{flex:1 1 auto!important;min-height:0!important;height:auto!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;padding:2px 1px 12px!important}
.joint-learning-comment-content .joint-engage-comment-form{display:flex!important;flex:0 0 auto!important;flex-direction:row!important;align-items:center!important;gap:7px!important;width:100%!important;min-width:0!important;margin:8px 0 0!important;padding:5px 7px 5px 14px!important;border:1px solid #ded9e7!important;border-radius:999px!important;background:#fff!important;box-sizing:border-box!important}
.joint-learning-comment-content .joint-engage-comment-form textarea{display:block!important;order:0!important;flex:1 1 auto!important;width:0!important;min-width:0!important;min-height:38px!important;height:40px!important;max-height:72px!important;margin:0!important;padding:8px 2px!important;border:0!important;border-radius:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;resize:none!important;overflow-y:auto!important;font:inherit!important;line-height:1.35!important}
.joint-learning-comment-content .joint-engage-comment-form .joint-engage-send{order:1!important;display:flex!important;flex:0 0 34px!important;align-items:center!important;justify-content:center!important;width:34px!important;height:34px!important;min-width:34px!important;margin:0!important;padding:0!important;border:0!important;border-radius:50%!important;background:#6b35ce!important;color:#fff!important;font-size:24px!important;font-weight:900!important;line-height:1!important;cursor:pointer!important}
.joint-learning-comment-content .joint-engage-comment-form .joint-engage-send:disabled{opacity:.55!important}
/* Match personal-post comment and reply purple tones, limited to school/institute/course sheets. */
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-list .joint-engage-comment:not(.joint-engage-reply){background:#d9c8f5!important;border:1px solid #b99be8!important;border-radius:12px!important;color:#241b32!important;padding:10px 12px!important;margin:7px 0!important}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-list .joint-engage-reply{background:#f3edff!important;border:1px solid #e2d5f7!important;border-radius:9px!important;color:#241b32!important;padding:9px 10px!important;margin:5px 0!important}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-list .joint-engage-comment:not(.joint-engage-reply) *{color:#241b32!important}
html.joint-learning-comment-locked{overflow:hidden!important;overscroll-behavior:none!important}
@media(min-width:700px){.joint-learning-comment-sheet{left:50%!important;right:auto!important;transform:translateX(-50%)!important;width:min(680px,94vw)!important;border-radius:24px 24px 0 0!important}}
/* Match the existing personal-post comments sheet layout. */
.joint-learning-comment-sheet{height:min(82dvh,900px)!important;max-height:92dvh!important;padding:0 16px calc(8px + env(safe-area-inset-bottom))!important;}
.joint-learning-comment-sheet .joint-learning-comment-header{order:0!important;flex:0 0 74px!important;height:74px!important;min-height:74px!important;font-size:22px!important;border-bottom:1px solid #eeeaf2!important;margin:0!important;}
.joint-learning-comment-sheet .joint-learning-comment-handle{order:1!important;flex:0 0 34px!important;height:34px!important;min-height:34px!important;margin:0!important;}
.joint-learning-comment-sheet .joint-learning-comment-handle span{width:76px!important;height:6px!important;background:#d8d2df!important;}
.joint-learning-comment-sheet .joint-learning-comment-content{order:2!important;display:flex!important;flex:1 1 0!important;height:0!important;min-height:0!important;overflow:hidden!important;padding:0!important;}
.joint-learning-comment-sheet .joint-learning-comment-content>.joint-engage-comments{display:flex!important;flex:1 1 0!important;flex-direction:column!important;height:100%!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#fff!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-list{display:flex!important;flex:1 1 0!important;flex-direction:column!important;gap:9px!important;width:100%!important;height:0!important;min-height:0!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;padding:8px 1px 12px!important;margin:0!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form{position:relative!important;bottom:auto!important;z-index:5!important;display:flex!important;flex:0 0 auto!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:center!important;gap:8px!important;width:100%!important;min-width:0!important;min-height:100px!important;margin:0!important;padding:8px 12px 8px 20px!important;border:1px solid #ded9e7!important;border-radius:999px!important;background:#fff!important;box-shadow:none!important;box-sizing:border-box!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form textarea{order:0!important;display:block!important;flex:1 1 auto!important;width:0!important;min-width:0!important;min-height:58px!important;height:58px!important;max-height:90px!important;margin:0!important;padding:8px 2px!important;border:0!important;border-radius:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;resize:none!important;overflow-y:auto!important;font:inherit!important;font-size:22px!important;line-height:1.3!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form .joint-engage-compose-plus{order:1!important;display:flex!important;flex:0 0 34px!important;align-items:center!important;justify-content:center!important;width:34px!important;height:42px!important;min-width:34px!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;color:#5424b5!important;font-size:34px!important;font-weight:800!important;line-height:1!important;cursor:pointer!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form .joint-engage-send{order:2!important;display:flex!important;flex:0 0 30px!important;align-items:center!important;justify-content:center!important;width:30px!important;height:42px!important;min-width:30px!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;color:#5424b5!important;font-size:32px!important;font-weight:800!important;line-height:1!important;cursor:pointer!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-compose-picker{position:absolute!important;right:42px!important;bottom:calc(100% + 8px)!important;z-index:8!important;display:flex!important;flex-wrap:wrap!important;gap:10px!important;max-width:250px!important;padding:12px!important;border:1px solid #e5d9f4!important;border-radius:14px!important;background:#fff!important;box-shadow:0 5px 22px #21173522!important;font-size:22px!important;cursor:pointer!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-compose-picker button{border:0!important;background:transparent!important;padding:2px!important;font-size:22px!important;cursor:pointer!important}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-compose-picker[hidden]{display:none!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-list .joint-engage-comment:not(.joint-engage-reply){background:#d9c9f2!important;border:1px solid #bda5e5!important;border-radius:12px!important;color:#211b2b!important;padding:12px!important;margin:0!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-list .joint-engage-reply{background:#f2eafa!important;border:1px solid #e4d7f3!important;border-radius:10px!important;color:#211b2b!important;padding:10px!important;margin:5px 0!important;}
@media(max-width:520px){.joint-learning-comment-sheet{padding-left:14px!important;padding-right:14px!important;}}

/* Critical portal fix: setCommentsOpen() writes display:block!important inline.
   Reassert the school/course portal as a flex column when it is moved into the sheet. */
.joint-learning-comment-sheet .joint-learning-comment-content>.joint-engage-comments{display:flex!important;flex:1 1 0%!important;flex-direction:column!important;width:100%!important;height:100%!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;overflow:hidden!important;box-sizing:border-box!important;background:#fff!important;}
.joint-learning-comment-sheet .joint-learning-comment-content>.joint-engage-comments>.joint-engage-comment-list{display:block!important;flex:1 1 0%!important;width:100%!important;height:0!important;min-height:0!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;}
.joint-learning-comment-sheet .joint-learning-comment-content>.joint-engage-comments>.joint-engage-comment-form{display:flex!important;position:relative!important;flex:0 0 auto!important;width:100%!important;margin:0!important;background:#fff!important;}
/* Keep the composer in its own fixed footer area; only the comment list scrolls. */
.joint-learning-comment-sheet{height:min(82dvh,900px)!important;max-height:92dvh!important;}
.joint-learning-comment-sheet .joint-learning-comment-content{display:flex!important;flex:1 1 0%!important;height:0!important;min-height:0!important;overflow:hidden!important;padding:8px 0 calc(8px + env(safe-area-inset-bottom))!important;}
.joint-learning-comment-sheet .joint-learning-comment-content>.joint-engage-comments{display:flex!important;flex:1 1 0%!important;height:100%!important;min-height:0!important;max-height:none!important;overflow:hidden!important;background:#fff!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-list{display:block!important;flex:1 1 0%!important;height:0!important;min-height:0!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;padding:4px 2px 14px!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form{position:relative!important;z-index:3!important;display:flex!important;flex:0 0 auto!important;align-items:center!important;width:100%!important;min-height:58px!important;margin:0!important;padding:7px 8px 7px 15px!important;border:1px solid #ded9e7!important;border-radius:999px!important;background:#fff!important;box-shadow:0 -5px 16px rgba(35,20,55,.045)!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form textarea{flex:1 1 auto!important;width:0!important;min-width:0!important;height:40px!important;min-height:40px!important;max-height:64px!important;overflow-y:auto!important;background:#fff!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form .joint-engage-send{flex:0 0 38px!important;width:38px!important;height:38px!important;min-width:38px!important;margin:0!important;}
/* Final compact composer/header rules requested for Android keyboard use. */
.joint-learning-comment-sheet .joint-learning-comment-header{flex:0 0 44px!important;height:44px!important;min-height:44px!important;font-size:20px!important;line-height:1.1!important;padding:0!important;}
.joint-learning-comment-sheet .joint-learning-comment-handle{flex:0 0 24px!important;height:24px!important;min-height:24px!important;}
.joint-learning-comment-sheet .joint-learning-comment-handle span{width:58px!important;height:5px!important;}
.joint-learning-comment-sheet .joint-learning-comment-content{padding:4px 0 calc(5px + env(safe-area-inset-bottom))!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form{min-height:56px!important;height:56px!important;flex:0 0 56px!important;padding:5px 8px 5px 13px!important;gap:5px!important;margin:0!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form textarea{height:40px!important;min-height:40px!important;max-height:40px!important;padding:7px 2px!important;font-size:17px!important;line-height:1.3!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form .joint-engage-compose-plus{display:none!important;width:0!important;min-width:0!important;flex:0 0 0!important;margin:0!important;padding:0!important;visibility:hidden!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-compose-picker{display:none!important;}
.joint-learning-comment-sheet .joint-learning-comment-content .joint-engage-comment-form .joint-engage-send{display:flex!important;flex:0 0 34px!important;width:34px!important;height:34px!important;min-width:34px!important;max-width:34px!important;border-radius:50%!important;background:transparent!important;color:#5424b5!important;font-size:30px!important;line-height:1!important;padding:0!important;}
`;
css.textContent += `
/* School / institute / course comment sheet: compact cards and transparent reply groups. */
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-comment-list{gap:3px!important;padding:3px 1px 8px!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-learning-comment-content .joint-engage-comment-list .joint-engage-comment:not(.joint-engage-reply){padding:7px 9px!important;margin:2px 0!important;border-radius:12px!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-comment p{font-size:.9rem!important;font-weight:550!important;line-height:1.3!important;margin:4px 0!important;text-shadow:none!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-profile{font-size:.9rem!important;font-weight:650!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-comment-meta small{font-size:.7rem!important;font-weight:500!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-replies{display:flex!important;flex-direction:column!important;gap:0!important;margin:3px 0 0!important;padding:0!important;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;max-height:none!important;overflow:visible!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-reply-list{display:flex!important;flex-direction:column!important;gap:0!important;padding:0 4px!important;background:transparent!important;border:0!important;overflow:visible!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-reply-footer{display:none!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-learning-comment-content .joint-engage-comment-list .joint-engage-thread-reply{padding:5px 3px!important;margin:0!important;background:transparent!important;border:0!important;border-bottom:1px solid #e8def4!important;border-radius:0!important;box-shadow:none!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-learning-comment-content .joint-engage-thread-reply{background:#f7f2ff!important;border:1px solid #e9def8!important;border-radius:9px!important;margin:4px 0!important;padding:8px 9px!important;box-shadow:none!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-thread-reply>p{font-size:.88rem!important;font-weight:500!important;line-height:1.3!important;margin:3px 0!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-comment-reaction-row{display:flex!important;align-items:center!important;flex-wrap:wrap!important;gap:7px!important;margin:5px 0 1px!important;min-height:22px!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-comment-emoji-picker{position:absolute!important;top:0!important;left:8px!important;bottom:auto!important;transform:translateY(-108%)!important;z-index:30!important;display:flex!important;flex-flow:row nowrap!important;align-items:center!important;gap:5px!important;width:max-content!important;max-width:calc(100% - 16px)!important;padding:4px 8px!important;margin:0!important;background:#fff!important;border:1px solid #e2d5f4!important;border-radius:999px!important;box-shadow:0 3px 12px #241b3226!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-comment-emoji-picker[hidden]{display:none!important;visibility:hidden!important;pointer-events:none!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-comment-emoji-picker:not([hidden]){display:flex!important;visibility:visible!important;pointer-events:auto!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-comment-emoji-picker button{font-size:1.15rem!important;line-height:1!important;padding:2px!important;margin:0!important}
.joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-engage-replies-toggle{display:inline-flex!important;align-items:center!important;justify-content:center!important;flex:0 0 20px!important;width:20px!important;height:20px!important;padding:0!important;margin:0 0 0 3px!important;border:0!important;background:transparent!important;color:#5424b5!important;font-size:17px!important;font-weight:700!important;line-height:1!important}
`;
css.textContent += `
 /* Force a lighter card fill on school / institute / course replies.
    This specificity beats the earlier transparent-thread rule. */
 .joint-learning-comment-sheet:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) .joint-learning-comment-content .joint-engage-comment-list .joint-engage-comment.joint-engage-reply.joint-engage-thread-reply{
   background:#f7f1ff!important;
   border:1px solid #e5d8f7!important;
   border-radius:9px!important;
   margin:4px 0!important;
   padding:8px 9px!important;
   box-shadow:none!important;
 }
 `;
css.textContent+=`
.joint-learning-engagement.actions:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]){display:flex!important;flex-flow:row wrap!important;align-items:center!important;justify-content:space-evenly!important;gap:8px!important;width:100%!important;max-width:100%!important;min-width:0!important;padding:8px 2px!important;box-sizing:border-box!important}
/* Home discovery cards: keep all six engagement actions in one stable row. */
.joint-learning-feed-card>.joint-learning-engagement.actions{display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;grid-auto-flow:row!important;grid-auto-columns:minmax(0,1fr)!important;align-items:center!important;justify-items:stretch!important;justify-content:stretch!important;gap:2px!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:13px 0 0!important;padding:8px 0 0!important;box-sizing:border-box!important}
.joint-learning-feed-card>.joint-learning-engagement.actions>.action{display:flex!important;flex:initial!important;width:100%!important;min-width:0!important;max-width:100%!important;min-height:48px!important;height:48px!important;margin:0!important;padding:2px 0 10px!important;box-sizing:border-box!important}
.joint-learning-feed-card>.joint-learning-engagement.actions>.joint-engage-comments[hidden]{display:none!important;width:0!important;height:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important}
.joint-learning-feed-card>.joint-learning-engagement.actions>.joint-engage-comments:not([hidden]){grid-column:1/-1!important}
/* Higher-specificity Home-only override: the school/institute flex rule above must not turn the six actions into a vertical stack. */
.joint-learning-feed-card > .joint-learning-engagement.actions:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]){display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;grid-auto-flow:row!important;align-items:center!important;justify-items:stretch!important;justify-content:stretch!important;flex-flow:unset!important;gap:2px!important;width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important}
.joint-learning-feed-card > .joint-learning-engagement.actions:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) > .action{display:flex!important;grid-column:auto!important;flex:initial!important;justify-self:stretch!important;align-self:center!important;width:100%!important;min-width:0!important;max-width:100%!important;height:48px!important;min-height:48px!important;margin:0!important;padding:2px 0 10px!important;box-sizing:border-box!important}
.joint-learning-feed-card > .joint-learning-engagement.actions:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"]) > .joint-engage-comments:not([hidden]){grid-column:1/-1!important}

.joint-learning-engagement.actions:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"])>.action{flex:0 1 auto!important;min-width:42px!important;min-height:42px!important;padding:5px 9px!important;margin:0!important;border-radius:12px!important;box-sizing:border-box!important}
`+`
/* Keep the six engagement actions anchored in one row for every Novus content type. */
.joint-learning-feed-card>.joint-learning-engagement.actions{display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;grid-auto-flow:row!important;align-items:center!important;gap:2px!important;width:100%!important;box-sizing:border-box!important}
.joint-learning-feed-card>.joint-learning-engagement.actions>.action{display:flex!important;grid-column:auto!important;min-width:0!important;width:100%!important;height:48px!important;min-height:48px!important;margin:0!important}
.joint-learning-feed-card>.joint-learning-engagement.actions>.joint-engage-comments:not([hidden]){grid-column:1/-1!important}
/* Final override for feed and branch cards: keep all six controls on one fixed row. */
.joint-learning-engagement.actions:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"],[data-engagement-type="class"]),
.joint-learning-feed-card .joint-learning-engagement.actions {
 display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;grid-auto-flow:row!important;grid-auto-rows:50px!important;align-items:center!important;justify-items:stretch!important;gap:2px!important;width:100%!important;max-width:100%!important;min-width:0!important;height:auto!important;min-height:0!important;max-height:none!important;flex:none!important;flex-flow:unset!important;box-sizing:border-box!important;overflow:visible!important
}
.joint-learning-engagement.actions:is([data-engagement-type="school"],[data-engagement-type="institute"],[data-engagement-type="course"],[data-engagement-type="class"])>.action,
.joint-learning-feed-card .joint-learning-engagement.actions>.action {
 display:flex!important;grid-column:auto!important;flex:none!important;justify-self:stretch!important;align-self:center!important;width:auto!important;min-width:0!important;max-width:100%!important;height:48px!important;min-height:48px!important;max-height:48px!important;margin:0!important;padding:2px 0 10px!important;box-sizing:border-box!important
}
.joint-learning-engagement.actions>.joint-engage-comments:not([hidden]){grid-column:1/-1!important;width:100%!important;max-width:100%!important}
`;document.head.append(css);document.body.append(sheet);if(window.visualViewport){window.visualViewport.addEventListener('resize',syncLearningCommentSheetViewport);window.visualViewport.addEventListener('scroll',syncLearningCommentSheetViewport)}window.addEventListener('resize',syncLearningCommentSheetViewport);const startClose=()=>closeLearningCommentSheet();const handle=sheet.querySelector('.joint-learning-comment-handle');let startY=0,lastY=0,dragging=false;handle.addEventListener('pointerdown',e=>{startY=e.clientY;lastY=startY;dragging=true;handle.setPointerCapture?.(e.pointerId);sheet.style.transition='none'});handle.addEventListener('pointermove',e=>{if(!dragging)return;lastY=e.clientY;const delta=Math.max(0,lastY-startY);sheet.style.transform=`translateY(${delta}px)`});const endDrag=()=>{if(!dragging)return;dragging=false;sheet.style.transition='transform .18s ease';if(lastY-startY>75)startClose();else sheet.style.transform='translateY(0)'};handle.addEventListener('pointerup',endDrag);handle.addEventListener('pointercancel',endDrag);handle.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();startClose()}});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet.classList.contains('is-open'))startClose()});learningCommentSheet=sheet;return sheet}
function openLearningCommentSheet(root,area){const sheet=ensureLearningCommentSheet();sheet.dataset.engagementType=String(root?.dataset?.engagementType||'').toLowerCase();if(learningCommentSheetArea&&learningCommentSheetArea!==area)closeLearningCommentSheet();learningCommentSheetArea=area;learningCommentSheetRoot=root;learningCommentScrollY=window.scrollY||window.pageYOffset||0;learningCommentBodyState={position:document.body.style.position,top:document.body.style.top,left:document.body.style.left,right:document.body.style.right,width:document.body.style.width,overflow:document.body.style.overflow};document.body.style.position='fixed';document.body.style.top=`-${learningCommentScrollY}px`;document.body.style.left='0';document.body.style.right='0';document.body.style.width='100%';document.body.style.overflow='hidden';document.documentElement.classList.add('joint-learning-comment-locked');area.style.setProperty('display','flex','important');area.style.setProperty('flex-direction','column','important');area.style.setProperty('flex','1 1 0%','important');area.style.setProperty('height','100%','important');area.style.setProperty('min-height','0','important');area.style.setProperty('max-height','none','important');area.style.setProperty('width','100%','important');area.style.setProperty('overflow','hidden','important');sheet.querySelector('.joint-learning-comment-content').append(area);sheet.classList.add('is-open');syncLearningCommentSheetViewport();requestAnimationFrame(()=>{syncLearningCommentSheetViewport()});}
function closeLearningCommentSheet(){if(!learningCommentSheet||!learningCommentSheetArea)return;const area=learningCommentSheetArea,root=learningCommentSheetRoot;learningCommentSheet.classList.remove('is-open');learningCommentSheet.style.transform='translateY(0)';learningCommentSheet.style.removeProperty('top');learningCommentSheet.style.removeProperty('bottom');learningCommentSheet.style.removeProperty('height');learningCommentSheet.style.removeProperty('max-height');if(root?.isConnected)root.append(area);area.hidden=true;area.style.setProperty('display','none','important');area.setAttribute('aria-hidden','true');const button=root?.querySelector('[data-action="comments"]');if(button){button.setAttribute('aria-expanded','false');button.title='Show comments';button.setAttribute('aria-label','Show comments')}if(root)root.dataset.commentsOpen='0';document.documentElement.classList.remove('joint-learning-comment-locked');if(learningCommentBodyState){Object.assign(document.body.style,learningCommentBodyState);learningCommentBodyState=null}learningCommentSheetArea=null;learningCommentSheetRoot=null;window.scrollTo(0,learningCommentScrollY);}
function mount(card,type,id,owner){if(!card||!type||!id||card.querySelector(':scope > .joint-learning-engagement'))return;card.dataset.jointEngagementMounted='1';card.dataset.engagementType=type;card.dataset.engagementId=String(id);card.dataset.engagementOwner=owner||'';const root=document.createElement('div');root.className='joint-learning-engagement actions';root.dataset.engagementType=type;card.append(root);const targetId=String(id),targetOwner=String(owner||'');renderControls(root,type,targetId,targetOwner);window.setTimeout(()=>{if(!root.isConnected||root.children.length)return;const retry=document.createElement('button');retry.type='button';retry.className='joint-engage-retry';retry.textContent='Tap to load reactions';retry.addEventListener('click',()=>{retry.disabled=true;retry.textContent='Retrying…';initPromise=null;db=null;user=null;root.replaceChildren();renderControls(root,type,targetId,targetOwner)});root.append(retry)},10000)}
async function renderControls(root,type,id,owner){try{await connect();let rows=await fetchRows(type,id);if(user&&!rows.some(r=>r.actor_id===user.id&&r.action_type==='view')){const viewed=await db.from(TABLE).insert({target_type:type,target_id:id,target_owner_id:owner||null,actor_id:user.id,action_type:'view'});if(viewed.error&&viewed.error.code!=='23505')console.warn('JOINT view could not be recorded:',viewed.error.message);rows=await fetchRows(type,id)}root.__jointLearningRows=rows;const mine=rows.filter(r=>r.actor_id===user?.id);
 const isReplyRecord=r=>{
  const parent=r.parent_id??r.parent_comment_id??r.parentCommentId??r.reply_to_id??r.reply_to;
  if(parent===null||parent===undefined)return false;
  const value=String(parent).trim().toLowerCase();
  return value!==''&&value!=='null'&&value!=='undefined'&&value!=='0';
 };
 const count=k=>rows.filter(r=>r.action_type===k&&(k!=='comment'||!isReplyRecord(r))).length;root.replaceChildren();const isCourse=String(type).toLowerCase()==='course';const actionButtons=[actionButton('❤️','like',count('like'),mine.some(r=>r.action_type==='like'),'Like'),actionButton('💬','comments',count('comment'),false,'Comments'),actionButton('↗','share',count('share'),false,'Share'),actionButton('','save',count('save'),mine.some(r=>r.action_type==='save'),'Save'),actionButton('','view',count('view'),false,'Views'),actionButton(isCourse?'📩':'✦','follow',count('follow'),mine.some(r=>r.action_type==='follow'),isCourse?'Subscribers':'Follow')];root.append(...actionButtons);root.querySelector('[data-action="view"]').disabled=true;if(isCourse){const subscriberButton=root.querySelector('[data-action="follow"]');subscriberButton.disabled=true;subscriberButton.style.cursor='default';subscriberButton.setAttribute('aria-label','Subscribers');subscriberButton.title='Subscribers';db.rpc('joint_public_course_paid_subscription_count',{p_course_id:id}).then(result=>{if(!root.isConnected)return;if(result.error){console.warn('JOINT paid Novus subscription count is unavailable:',result.error.message);return}const countNode=subscriberButton.querySelector('.action-count');const total=Array.isArray(result.data)?(result.data[0]?.count??0):(result.data??0);if(countNode)countNode.textContent=compactCount(Number(total)||0)}).catch(err=>console.warn('JOINT paid Novus subscription count is unavailable:',err));}const area=document.createElement('div');area.className='joint-engage-comments';area.hidden=true;root.dataset.commentsOpen='0';root.append(area);const commentsButton=root.querySelector('[data-action="comments"]');let commentsOpen=false;commentsButton.setAttribute('aria-expanded','false');commentsButton.setAttribute('aria-controls','joint-learning-comments-'+type+'-'+id);area.id='joint-learning-comments-'+type+'-'+id;area.setAttribute('aria-hidden','true');const setCommentsOpen=open=>{commentsOpen=!!open;root.dataset.commentsOpen=commentsOpen?'1':'0';area.hidden=!commentsOpen;area.toggleAttribute('hidden',!commentsOpen);area.style.setProperty('display',commentsOpen?'block':'none','important');area.setAttribute('aria-hidden',commentsOpen?'false':'true');commentsButton.setAttribute('aria-expanded',commentsOpen?'true':'false');commentsButton.title=commentsOpen?'Hide comments':'Show comments';commentsButton.setAttribute('aria-label',commentsButton.title)};commentsButton.onclick=async e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();const useFullWidthSheet=!!root.closest('.joint-learning-feed-card')||['school','institute','course','class'].includes(String(type).toLowerCase());const opening=root.dataset.commentsOpen!=='1';if(!opening){if(useFullWidthSheet)closeLearningCommentSheet();setCommentsOpen(false);return}setCommentsOpen(true);if(!area.dataset.commentsRendered){await renderComments(area,type,id,owner,rows);area.dataset.commentsRendered='1'}if(useFullWidthSheet)openLearningCommentSheet(root,area)};root.addEventListener('click',async e=>{const b=e.target.closest('button[data-action]');if(!b||!root.contains(b))return;const kind=b.dataset.action;if(kind==='comments')return;if(kind==='share'){try{const url=location.origin+location.pathname+(type==='school'?'?schoolId=':'?course=')+encodeURIComponent(id);if(navigator.share)await navigator.share({title:'JOINT learning opportunity',url});else if(navigator.clipboard)await navigator.clipboard.writeText(url);else prompt('Copy this link',url);await db.from(TABLE).insert({target_type:type,target_id:id,target_owner_id:owner||null,actor_id:user.id,action_type:'share'});await renderControlsRefresh(root,type,id,owner)}catch(err){if(err?.name!=='AbortError')showError(root,err.message)}return}if(!user){window.jointAlert('Please sign in to react.');return}b.disabled=true;try{if(['like','save','follow'].includes(kind)){const existing=rows.find(r=>r.actor_id===user.id&&r.action_type===kind);if(existing){const d=await db.from(TABLE).delete().eq('id',existing.id).eq('actor_id',user.id);if(d.error)throw d.error;rows=rows.filter(r=>r.id!==existing.id)}else{const ins=await db.from(TABLE).insert({target_type:type,target_id:id,target_owner_id:owner||null,actor_id:user.id,action_type:kind}).select('*').single();if(ins.error)throw ins.error;if(ins.data)rows.push(ins.data)}const nextCount=rows.filter(r=>r.action_type===kind).length;const countNode=b.querySelector('.action-count');if(countNode)countNode.textContent=compactCount(nextCount);b.classList.toggle('selected',!existing);b.setAttribute('aria-pressed',String(!existing));} }catch(err){console.error('JOINT learning reaction failed:',err);showError(root,'Could not save reaction. Please try again.')}finally{b.disabled=false}})}catch(err){
 const code=String(err?.code||'').toUpperCase();
 const detail=String(err?.message||err||'');
 const missingTable=(code==='42P01'||code==='PGRST205'||(code==='404'&&/joint_learning_engagement/i.test(detail))||(/joint_learning_engagement/i.test(detail)&&/(does not exist|not found|schema cache)/i.test(detail)));
 root.replaceChildren();
 const msg=document.createElement('span');msg.className='joint-engage-status';
 if(missingTable){
   msg.className='joint-engage-error';
   msg.textContent='Engagement unavailable. Apply joint-learning-engagement.sql in Supabase first.';
   root.append(msg);
   console.warn('JOINT learning engagement table is unavailable. Confirm joint-learning-engagement.sql was applied.',err);
   return;
 }
 const attempts=Number(root.dataset.jointEngagementRetryCount||0);
 if(attempts<3){
   root.dataset.jointEngagementRetryCount=String(attempts+1);
   msg.textContent='Connecting to engagement…';
   root.append(msg);
   const delays=[650,1400,2600];
   window.setTimeout(()=>{
     if(!root.isConnected)return;
     initPromise=null;db=null;user=null;
     root.replaceChildren();
     renderControls(root,type,id,owner);
   },delays[attempts]);
 }else{
   msg.textContent='Engagement could not connect. Tap to retry.';
   root.append(msg);
   const retry=document.createElement('button');retry.type='button';retry.className='joint-engage-retry';retry.textContent='Retry';
   retry.addEventListener('click',()=>{retry.disabled=true;root.dataset.jointEngagementRetryCount='0';initPromise=null;db=null;user=null;root.replaceChildren();renderControls(root,type,id,owner)});
   root.append(retry);
   console.warn('JOINT learning engagement temporarily unavailable:',err);
 }
}}
async function renderControlsRefresh(root,type,id,owner){
 if(!root)return;
 try{
  const rows=await fetchRows(type,id),shared=root.__jointLearningRows;
  if(Array.isArray(shared))shared.splice(0,shared.length,...rows);else root.__jointLearningRows=rows;
  const isReply=r=>{const p=r.parent_id??r.parent_comment_id??r.parentCommentId??r.reply_to_id??r.reply_to;return p!==null&&p!==undefined&&!['','null','undefined','0'].includes(String(p).trim().toLowerCase())};
  const counts={like:0,comment:0,share:0,save:0,view:0,follow:0};
  rows.forEach(r=>{if(r.action_type in counts&&!(r.action_type==='comment'&&isReply(r)))counts[r.action_type]++});
  Object.entries(counts).forEach(([kind,count])=>{const n=root.querySelector('[data-action="'+(kind==='comment'?'comments':kind)+'"] .action-count');if(n)n.textContent=compactCount(count)});
  const area=(learningCommentSheetRoot===root&&learningCommentSheetArea)?learningCommentSheetArea:root.querySelector('.joint-engage-comments');
  if(area&&area.dataset.commentsRendered==='1'){
   const oldScroll=area.querySelector('.joint-engage-comment-list')?.scrollTop||0;
   await renderComments(area,type,id,owner,rows);
   const list=area.querySelector('.joint-engage-comment-list');if(list)list.scrollTop=oldScroll;
   if(learningCommentSheetRoot===root&&learningCommentSheet?.classList.contains('is-open'))syncLearningCommentSheetViewport();
  }
 }catch(err){console.warn('JOINT learning engagement refresh failed:',err)}
}
function showError(root,message){let e=root.querySelector('.joint-engage-error');if(!e){e=document.createElement('div');e.className='joint-engage-error';root.append(e)}e.textContent=message||'Could not save this reaction.'}
async function loadLearningCommentReactions(type,id,commentId,wrap,picker){try{await connect();const r=await db.from('joint_comment_reactions').select('emoji,user_id').eq('context_type',String(type)).eq('context_id',String(id)).eq('comment_id',String(commentId));if(r.error)throw r.error;wrap.querySelectorAll('.joint-comment-reaction').forEach(n=>n.remove());const counts=new Map();(r.data||[]).forEach(x=>counts.set(x.emoji,(counts.get(x.emoji)||0)+1));for(const [emoji,count] of counts){const span=document.createElement('span');span.className='joint-comment-reaction';const icon=document.createElement('span');icon.textContent=emoji;const num=document.createElement('span');num.className='joint-comment-reaction-count';num.textContent=String(count);span.append(icon,num);const toggle=wrap.querySelector('.joint-engage-replies-toggle');wrap.insertBefore(span,toggle||null)}}catch(e){console.warn('JOINT comment reactions unavailable:',e.message)}}
function incrementLearningCommentReaction(emoji,wrap){let chip=[...wrap.querySelectorAll('.joint-comment-reaction')].find(node=>node.querySelector('span')?.textContent===emoji);if(!chip){chip=document.createElement('span');chip.className='joint-comment-reaction';const icon=document.createElement('span');icon.textContent=emoji;const count=document.createElement('span');count.className='joint-comment-reaction-count';count.textContent='0';chip.append(icon,count);const toggle=wrap.querySelector('.joint-engage-replies-toggle');wrap.insertBefore(chip,toggle||null)}const countNode=chip.querySelector('.joint-comment-reaction-count');countNode.textContent=String((parseInt(countNode.textContent,10)||0)+1)}
async function saveLearningCommentReaction(type,id,commentId,emoji,wrap,picker){const optimistic=['school','institute','course','class'].includes(String(type).toLowerCase());let didOptimistic=false;try{if(!user)throw new Error('Please sign in to react.');if(optimistic){incrementLearningCommentReaction(emoji,wrap);didOptimistic=true}picker.hidden=true;await connect();if(!user)throw new Error('Please sign in to react.');const r=await db.from('joint_comment_reactions').insert({context_type:String(type),context_id:String(id),comment_id:String(commentId),user_id:user.id,emoji});if(r.error){if(r.error.code==='23505'){if(optimistic)await loadLearningCommentReactions(type,id,commentId,wrap,picker);return}throw r.error}}catch(e){if(didOptimistic)await loadLearningCommentReactions(type,id,commentId,wrap,picker);console.error('JOINT comment reaction save failed:',e);showError(wrap,'Could not save reaction. Please try again.')}}
async function renderComments(area,type,id,owner,known){try{const scopedCommentUX=['school','institute','course','class'].includes(String(type).toLowerCase());const rows=known||await fetchRows(type,id);const comments=rows.filter(r=>r.action_type==='comment');await loadProfiles(comments.map(c=>c.actor_id));area.replaceChildren();let replyTargetId=null,replyMentionToken=null;const form=document.createElement('form');form.className='joint-engage-comment-form';form.innerHTML='<textarea maxlength="2000" required placeholder="Write a comment…" aria-label="Write a comment"></textarea><button class="joint-engage-compose-plus" type="button" aria-label="Add emoji" title="Add emoji">+</button><button class="joint-engage-send" type="submit" aria-label="Post comment" title="Post comment">↑</button><div class="joint-engage-compose-picker" hidden role="group" aria-label="Choose an emoji"><button type="button">😊</button><button type="button">😂</button><button type="button">❤️</button><button type="button">👍</button><button type="button">🥰</button><button type="button">🎉</button><button type="button">🙏</button><button type="button">🔥</button></div>';
const composePlus=form.querySelector('.joint-engage-compose-plus'),composePicker=form.querySelector('.joint-engage-compose-picker');
composePlus.addEventListener('click',()=>{composePicker.hidden=!composePicker.hidden});

composePicker.addEventListener('click',e=>{const emoji=e.target?.textContent?.trim();if(!emoji)return;const start=commentInput.selectionStart??commentInput.value.length,end=commentInput.selectionEnd??commentInput.value.length;commentInput.value=commentInput.value.slice(0,start)+emoji+commentInput.value.slice(end);commentInput.focus({preventScroll:true});commentInput.setSelectionRange(start+emoji.length,start+emoji.length);composePicker.hidden=true;commentInput.dispatchEvent(new Event('input',{bubbles:true}))});const commentInput=form.querySelector('textarea');commentInput.addEventListener('input',()=>{if(replyTargetId&&replyMentionToken&&!commentInput.value.includes(replyMentionToken)){replyTargetId=null;replyMentionToken=null;commentInput.placeholder='Share your thoughts or ask about this course…';}});form.addEventListener('submit',async e=>{e.preventDefault();try{await connect();if(!user)throw new Error('Please sign in to comment.');const content=form.querySelector('textarea').value.trim();if(!content)return;const parentId=replyTargetId;const r=await db.from(TABLE).insert({target_type:type,target_id:id,target_owner_id:owner||null,actor_id:user.id,action_type:'comment',content,parent_id:parentId});if(r.error)throw r.error;replyTargetId=null;replyMentionToken=null;form.reset();const input=form.querySelector('textarea');input.placeholder='Share your thoughts or ask about this course…';const updated=await fetchRows(type,id);const newComment=updated.filter(x=>x.action_type==='comment'&&String(x.parent_id||'')===String(parentId||'')&&x.actor_id===user.id&&x.content===content).sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0))[0];if(parentId&&newComment){const threadKey='learning:'+String(type)+':'+String(id)+':'+String(parentId);const openThreads=window.__jointOpenReplyThreads||(window.__jointOpenReplyThreads=new Set());const openBatchCounts=window.__jointOpenReplyBatchCounts||(window.__jointOpenReplyBatchCounts=new Map());openThreads.add(threadKey);const commentRows=updated.filter(x=>x.action_type==='comment');const childrenByParent=new Map();commentRows.forEach(x=>{const key=String(x.parent_id||'');if(!childrenByParent.has(key))childrenByParent.set(key,[]);childrenByParent.get(key).push(x)});let totalReplies=0;const visited=new Set();const countDescendants=pid=>{(childrenByParent.get(String(pid))||[]).forEach(child=>{const childId=String(child.id);if(visited.has(childId))return;visited.add(childId);totalReplies++;countDescendants(child.id)})};countDescendants(parentId);openBatchCounts.set(threadKey,Math.max(5,totalReplies));}await renderComments(area,type,id,owner,updated);const engagementRoot=learningCommentSheetRoot||area.closest('.joint-learning-engagement');await renderControlsRefresh(engagementRoot,type,id,owner);requestAnimationFrame(()=>{const activeArea=(learningCommentSheetRoot&&learningCommentSheetArea)?learningCommentSheetArea:area;const activeList=activeArea.querySelector('.joint-engage-comment-list');if(parentId&&newComment){const newReply=[...activeArea.querySelectorAll('.joint-engage-thread-reply')].find(node=>node.dataset.commentId===String(newComment.id));const threadScroller=newReply?.closest('.joint-engage-replies');if(newReply&&threadScroller){const replyRect=newReply.getBoundingClientRect(),threadRect=threadScroller.getBoundingClientRect();if(replyRect.bottom>threadRect.bottom)threadScroller.scrollTop+=replyRect.bottom-threadRect.bottom;else if(replyRect.top<threadRect.top)threadScroller.scrollTop-=threadRect.top-replyRect.top;}const rootComment=[...activeArea.querySelectorAll('.joint-engage-comment:not(.joint-engage-reply)')].find(node=>node.dataset.commentId===String(parentId));if(activeList&&rootComment){const rootRect=rootComment.getBoundingClientRect(),listRect=activeList.getBoundingClientRect();if(rootRect.bottom>listRect.bottom)activeList.scrollTop+=rootRect.bottom-listRect.bottom;else if(rootRect.top<listRect.top)activeList.scrollTop-=listRect.top-rootRect.top;}if(newReply&&threadScroller){requestAnimationFrame(()=>{const replyRect=newReply.getBoundingClientRect(),threadRect=threadScroller.getBoundingClientRect();if(replyRect.bottom>threadRect.bottom)threadScroller.scrollTop+=replyRect.bottom-threadRect.bottom;});}}else if(activeList){activeList.scrollTop=activeList.scrollHeight;}})}catch(err){showError(area,err.message)}});const list=document.createElement('div');list.className='joint-engage-comment-list';list.setAttribute('aria-label','Comments');area.append(list);
 const byParent=new Map();comments.forEach(c=>{const k=String(c.parent_id||'');if(!byParent.has(k))byParent.set(k,[]);byParent.get(k).push(c)});const sorted=arr=>arr.sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0));
function renderOne(c,depth=0,container=list,threadRootId=null){
 const item=document.createElement('div');item.dataset.commentId=String(c.id);item.className='joint-engage-comment'+(depth?' joint-engage-reply joint-engage-thread-reply':'');item.style.position='relative';
 item.style.background=depth===0?'#d9c9f2':'transparent';item.style.borderLeft='0';item.style.borderBottom=depth?'1px solid #e8def4':'';item.style.borderRadius=depth?'0':'12px';
 if(depth){item.style.margin='0';item.style.padding='5px 3px';item.style.height='auto';item.style.maxHeight='none';item.style.overflow='visible'}
 const head=document.createElement('div');head.className='joint-engage-comment-head';const identity=profileIdentity(c.actor_id,c.actor_id===user?.id?'You':'JOINT learner');const meta=document.createElement('div');meta.className='joint-engage-comment-meta';const who=document.createElement('small');who.textContent=c.actor_id===user?.id?'You':(c.actor_id===owner?'School / course host':'Comment');meta.append(who);head.append(identity,meta);
 const p=document.createElement('p');p.textContent=c.content||'';item.append(head,p);container.append(item);
 const reactionWrap=document.createElement('div');reactionWrap.className='joint-comment-reaction-row';item.append(reactionWrap);
 const picker=document.createElement('div');picker.className='joint-comment-emoji-picker';picker.style.position='relative';picker.style.zIndex='40';picker.style.width='max-content';picker.style.maxWidth='100%';picker.hidden=true;picker.setAttribute('role','group');picker.setAttribute('aria-label','Choose a reaction');
 const pickerHome=reactionWrap;
 picker.__jointPickerHome=pickerHome;picker.__jointPickerItem=item;
 const hideOneLearningPicker=el=>{
  if(!el)return;
  el.hidden=true;
  el.style.removeProperty('position');el.style.removeProperty('left');el.style.removeProperty('top');el.style.removeProperty('z-index');el.style.removeProperty('visibility');el.style.removeProperty('pointer-events');el.style.removeProperty('width');el.style.removeProperty('max-width');el.style.removeProperty('padding');el.style.removeProperty('margin');el.style.removeProperty('background');el.style.removeProperty('border');el.style.removeProperty('border-radius');el.style.removeProperty('box-shadow');
  const home=el.__jointPickerHome;
  if(home&&el.parentNode!==home)home.appendChild(el);
  el.__jointPickerItem?.setAttribute('data-reaction-picker-open','0');
 };
 const hideReactionPicker=()=>hideOneLearningPicker(picker);
 const showReactionPicker=()=>{
  document.querySelectorAll('.joint-comment-emoji-picker:not([hidden])').forEach(other=>{if(other!==picker)hideOneLearningPicker(other)});
  if(picker.parentNode!==document.body)document.body.appendChild(picker);
  picker.hidden=false;
  picker.style.setProperty('display','flex','important');
  picker.style.setProperty('position','fixed','important');
  picker.style.setProperty('z-index','2147483500','important');
  picker.style.setProperty('visibility','visible','important');
  picker.style.setProperty('pointer-events','auto','important');
  picker.style.setProperty('flex-flow','row nowrap','important');
  picker.style.setProperty('align-items','center','important');
  picker.style.setProperty('justify-content','center','important');
  picker.style.setProperty('gap','5px','important');
  picker.style.setProperty('width','max-content','important');
  picker.style.setProperty('max-width','calc(100vw - 20px)','important');
  picker.style.setProperty('padding','6px 9px','important');
  picker.style.setProperty('margin','0','important');
  picker.style.setProperty('background','#fff','important');
  picker.style.setProperty('border','1px solid #e2d5f4','important');
  picker.style.setProperty('border-radius','999px','important');
  picker.style.setProperty('box-shadow','0 4px 18px rgba(36,27,50,.16)','important');
  const anchor=reactionWrap.getBoundingClientRect();
  const width=Math.min(picker.offsetWidth||164,Math.max(120,window.innerWidth-20));
  const left=Math.max(10,Math.min(window.innerWidth-width-10,anchor.left+(anchor.width-width)/2));
  const height=Math.max(42,picker.offsetHeight||44);
  const top=anchor.top>=height+12?anchor.top-height-8:Math.min(window.innerHeight-height-10,anchor.bottom+8);
  picker.style.setProperty('left',left+'px','important');
  picker.style.setProperty('top',Math.max(8,top)+'px','important');
  item.dataset.reactionPickerOpen='1';
 };
 ['❤️','👍','😂','😡'].forEach(emoji=>{const b=document.createElement('button');b.type='button';b.textContent=emoji;b.setAttribute('aria-label','React '+emoji);b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();hideReactionPicker();saveLearningCommentReaction(type,id,c.id,emoji,reactionWrap,picker)});picker.append(b)});
 item.append(picker);
 if(scopedCommentUX){
  let holdTimer=null,holdX=0,holdY=0,holdDidOpen=false;
  const belongsToThisComment=e=>{
   const target=e.target?.nodeType===1?e.target:e.target?.parentElement;
   return target?.closest?.('.joint-engage-comment')===item;
  };
  const isCommentControl=e=>{
   const target=e.target?.nodeType===1?e.target:e.target?.parentElement;
   return !belongsToThisComment(e)||!!target?.closest?.('button,textarea,input,select,a,form,.joint-comment-emoji-picker,.joint-comment-reaction-row');
  };
  const clearHold=()=>{if(holdTimer)window.clearTimeout(holdTimer);holdTimer=null};
  item.style.webkitUserSelect='none';item.style.userSelect='none';item.style.webkitTouchCallout='none';
  [head,p].forEach(surface=>{surface.style.webkitUserSelect='none';surface.style.userSelect='none';surface.style.webkitTouchCallout='none'});
  item.addEventListener('pointerdown',e=>{
   if(isCommentControl(e))return;
   clearHold();holdDidOpen=false;holdX=e.clientX;holdY=e.clientY;
   holdTimer=window.setTimeout(()=>{holdTimer=null;if(!item.isConnected)return;showReactionPicker();holdDidOpen=true},500);
  },{capture:true,passive:true});
  item.addEventListener('pointermove',e=>{
   if(holdTimer&&belongsToThisComment(e)&&(Math.abs(e.clientX-holdX)>14||Math.abs(e.clientY-holdY)>14))clearHold();
  },{capture:true,passive:true});
  ['pointerup','pointercancel','pointerleave'].forEach(ev=>item.addEventListener(ev,clearHold,{capture:true,passive:true}));
  item.addEventListener('contextmenu',e=>{
   if(!belongsToThisComment(e)||isCommentControl(e))return;
   e.preventDefault();e.stopPropagation();
   if(!holdDidOpen){showReactionPicker();holdDidOpen=true}
  },true);
  item.addEventListener('click',e=>{
   if(!holdDidOpen)return;
   const target=e.target?.nodeType===1?e.target:e.target?.parentElement;
   if(target?.closest?.('.joint-comment-emoji-picker'))return;
   holdDidOpen=false;e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
  },true);
  item.addEventListener('selectstart',e=>e.preventDefault(),true);
  if(!window.__jointLearningReactionDismissBoundV3){
   window.__jointLearningReactionDismissBoundV3=true;
   document.addEventListener('pointerdown',e=>{
    if(e.target?.closest?.('.joint-comment-emoji-picker'))return;
    document.querySelectorAll('.joint-comment-emoji-picker:not([hidden])').forEach(hideOneLearningPicker);
   },true);
  }
 }
 loadLearningCommentReactions(type,id,c.id,reactionWrap,picker);
 let swipeStartX=0,swipeStartY=0;
 const swipeBelongsToThisCard=e=>{
  const target=e.target?.nodeType===1?e.target:e.target?.parentElement;
  return target?.closest?.('.joint-engage-comment')===item;
 };
 if(scopedCommentUX)item.addEventListener('touchstart',e=>{
  if(!swipeBelongsToThisCard(e))return;
  const t=e.touches?.[0];if(t){swipeStartX=t.clientX;swipeStartY=t.clientY}
 },{passive:true});
 if(scopedCommentUX)item.addEventListener('touchend',e=>{
  if(!swipeBelongsToThisCard(e))return;
  const t=e.changedTouches?.[0];if(!t)return;
  const dx=t.clientX-swipeStartX,dy=Math.abs(t.clientY-swipeStartY);
  if(dx<55||dy>45)return;
  e.stopPropagation();
  replyTargetId=threadRootId||c.id;
  const targetProfile=profileCache.get(String(c.actor_id))||{};
  const displayName=String(targetProfile.display_name||targetProfile.username||'this member').trim();
  const handle=String(targetProfile.username||targetProfile.display_name||'member').trim().replace(/\\s+/g,'');
  replyMentionToken='@'+handle;
  commentInput.value=replyMentionToken+' ';
  commentInput.placeholder='Reply to '+displayName+'…';
  commentInput.focus({preventScroll:true});
 },{passive:true});
 const children=depth===0?(function(){const all=[];const collect=pid=>sorted(byParent.get(String(pid))||[]).forEach(child=>{all.push(child);collect(child.id)});collect(c.id);return all})():[];
 if(children.length){
  const nested=document.createElement('div');nested.className='joint-engage-replies';nested.setAttribute('aria-label','Replies to this comment');nested.style.cssText='display:flex;flex-direction:column;gap:0;margin:3px 0 0;padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;width:100%;max-width:100%;min-width:0;box-sizing:border-box;max-height:none;overflow:visible';
  const replyList=document.createElement('div');replyList.className='joint-engage-reply-list';replyList.style.cssText='display:flex;flex-direction:column;gap:0;flex:0 0 auto;min-height:0;overflow:visible;padding:0 4px';nested.append(replyList);item.append(nested);
  const threadKey='learning:'+String(type)+':'+String(id)+':'+String(c.id);const openThreads=window.__jointOpenReplyThreads||(window.__jointOpenReplyThreads=new Set());const openBatchCounts=window.__jointOpenReplyBatchCounts||(window.__jointOpenReplyBatchCounts=new Map());let shown=0;
  const caretStyle='display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:#5424b5;padding:0 5px;margin:0 0 0 4px;font-size:17px;font-weight:700;line-height:1;cursor:pointer;min-width:24px;min-height:24px';
  const mainCaret=document.createElement('button');mainCaret.type='button';mainCaret.className='joint-engage-btn joint-engage-replies-main-toggle';mainCaret.textContent='^';mainCaret.setAttribute('aria-label','Open first 5 replies');mainCaret.style.cssText=caretStyle;reactionWrap.append(mainCaret);
  let batchCaret=null;
  const clearBatchCaret=()=>{if(batchCaret){batchCaret.remove();batchCaret=null}};
  const closeAllBatches=()=>{replyList.replaceChildren();shown=0;clearBatchCaret();openThreads.delete(threadKey);openBatchCounts.delete(threadKey);mainCaret.setAttribute('aria-label','Open first 5 replies')};
  const placeBatchCaret=()=>{
   clearBatchCaret();if(!shown)return;
   batchCaret=document.createElement('button');batchCaret.type='button';batchCaret.className='joint-engage-btn joint-engage-replies-toggle';batchCaret.textContent='^';batchCaret.style.cssText=caretStyle;
   batchCaret.setAttribute('aria-label',shown<children.length?'Open next 5 replies':'Close last 5 replies');const lastReply=replyList.lastElementChild;const lastReaction=lastReply?.querySelector('.joint-comment-reaction-row');(lastReaction||lastReply||replyList).append(batchCaret);
   batchCaret.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();
    if(shown<children.length){showNext();return}
    const count=Math.min(5,shown);
    for(let n=0;n<count;n++){const last=replyList.lastElementChild;if(last&&last!==batchCaret)last.remove()}
    shown=Math.max(0,shown-count);clearBatchCaret();
    if(!shown){openThreads.delete(threadKey);mainCaret.setAttribute('aria-label','Open first 5 replies')}else placeBatchCaret();
   });
  };
  const showNext=()=>{
   if(shown>=children.length)return;clearBatchCaret();
   children.slice(shown,shown+5).forEach(child=>renderOne(child,1,replyList,c.id));
   shown=Math.min(children.length,shown+5);openThreads.add(threadKey);openBatchCounts.set(threadKey,shown);mainCaret.setAttribute('aria-label','Close all replies');placeBatchCaret();
  };
  mainCaret.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(shown>0){closeAllBatches();return}showNext()});
  if(openThreads.has(threadKey)){const restoreCount=Number(openBatchCounts.get(threadKey)||5);while(shown<restoreCount&&shown<children.length)showNext();}
 }
}
const roots=sorted(byParent.get('')||[]).filter(c=>!c.parent_id);if(!roots.length){const p=document.createElement('p');p.className='muted';p.textContent='No comments yet. Be the first to ask a question.';list.append(p)}else roots.forEach(c=>renderOne(c,0,list));area.append(form);}catch(err){showError(area,err.message)}}
function scan(){style();document.querySelectorAll('[data-learning-engagement="1"]').forEach(card=>mount(card,card.dataset.engagementType,card.dataset.engagementId,card.dataset.engagementOwner));}
async function dashboard(){
 const list=document.getElementById('joint-engagement-dashboard-list');if(!list)return;style();list.textContent='Loading school and course activity…';
 try{
  await connect();if(!user)throw new Error('Please sign in to review engagement.');
  const r=await db.from(TABLE).select('*').eq('target_owner_id',user.id).order('created_at',{ascending:false}).limit(1000);if(r.error)throw r.error;
  const rows=r.data||[];await loadProfiles(rows.map(x=>x.actor_id));const schoolIds=[...new Set(rows.filter(x=>x.target_type==='school').map(x=>String(x.target_id)))], courseIds=[...new Set(rows.filter(x=>x.target_type==='course').map(x=>String(x.target_id)))], classIds=[...new Set(rows.filter(x=>x.target_type==='class').map(x=>String(x.target_id)))];
  const targets=new Map();
  async function loadTarget(table,ids,kind){if(!ids.length)return;try{const q=await db.from(table).select('*').in('id',ids);if(q.error){console.warn('Could not load '+table,q.error.message);return}(q.data||[]).forEach(x=>{const resolvedId=(kind==='course'||kind==='class')?x.id:(x.application_id||x.host_application_id||x.id),key=kind+':'+String(resolvedId),old=targets.get(key)||{};const merged={...old,...x};Object.keys(old).forEach(k=>{if((merged[k]===null||merged[k]==='')&&old[k])merged[k]=old[k]});targets.set(key,merged);})}catch(e){console.warn('Could not load '+table,e)}}
  await Promise.all([loadTarget('joint_courses',courseIds,'course'),loadTarget('joint_school_classes',classIds,'class'),loadTarget('joint_public_schools',schoolIds,'school'),loadTarget('joint_school_host_applications',schoolIds,'school')]);
  // Some public directory rows use application_id rather than their own row id.
  async function loadPublicByApplication(ids,kind){if(!ids.length)return;try{const q=await db.from('joint_public_schools').select('*').in('application_id',ids);if(!q.error)(q.data||[]).forEach(x=>{const key=kind+':'+String(x.application_id||x.host_application_id||x.id),old=targets.get(key)||{},merged={...old,...x};Object.keys(old).forEach(k=>{if((merged[k]===null||merged[k]==='')&&old[k])merged[k]=old[k]});targets.set(key,merged)})}catch(e){console.warn('Public school application lookup unavailable',e)}}
  // Resolve host application IDs before using them in the public-school lookup.
  // Keep this declaration above the first reference to avoid the temporal-dead-zone error.
  const appIds=[...new Set([...courseIds.map(id=>targets.get('course:'+id)?.application_id),...classIds.map(id=>targets.get('class:'+id)?.application_id)].filter(Boolean).map(String))];
  await Promise.all([loadPublicByApplication(schoolIds,'school'),loadPublicByApplication(appIds,'application')]);
  // Courses inherit the approved school's identity/media when the course row has no media of its own.
  await Promise.all([loadTarget('joint_public_schools',appIds,'application'),loadTarget('joint_school_host_applications',appIds,'application')]);
  // The public directory deliberately exposes media paths through this RPC; merge paths from it when available.
  const schoolAppIds=[...new Set([...schoolIds,...appIds])];
  if(schoolAppIds.length){try{const media=await db.rpc('joint_get_public_school_assets',{p_application_ids:schoolAppIds});if(!media.error)(media.data||[]).forEach(a=>{for(const key of ['school:'+String(a.application_id),'application:'+String(a.application_id)]){const t=targets.get(key)||{};targets.set(key,{...t,logo_path:t.logo_path||a.logo_path||'',banner_path:t.banner_path||a.banner_path||''})}})}catch(e){console.warn('School media paths unavailable',e)}}
  async function resolveMedia(value,preferredBucket='joint-host-verification'){if(!value)return '';const raw=String(value).trim();if(/^https?:\/\//i.test(raw)||raw.startsWith('data:')||raw.startsWith('blob:'))return raw;const bucketNames=[...new Set([preferredBucket,'joint-learning-media','joint-host-verification'])];for(const bucket of bucketNames){let path=raw.replace(/^\/+/, '').replace(/^storage\/v1\/object\/(?:public|sign)\//i,'').replace(new RegExp('^'+bucket.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\/','i'),'');let decoded=path;try{decoded=decodeURIComponent(path)}catch(_){}const candidates=[...new Set([path,decoded,raw.replace(/^\/+/, '')].filter(Boolean))];for(const candidate of candidates){try{const x=await db.storage.from(bucket).createSignedUrl(candidate,3600);if(!x.error&&x.data?.signedUrl)return x.data.signedUrl}catch(_){}}for(const candidate of candidates){try{const x=db.storage.from(bucket).getPublicUrl(candidate);if(x.data?.publicUrl)return x.data.publicUrl}catch(_){}}}return '';}
  const resolvedMedia=new Map();
  async function mediaUrl(value,preferredBucket='joint-host-verification'){const key=preferredBucket+'|'+String(value||'');if(!value)return '';if(resolvedMedia.has(key))return resolvedMedia.get(key);const url=await resolveMedia(value,preferredBucket);resolvedMedia.set(key,url);return url}
  const filter=document.getElementById('joint-engagement-filter');list.replaceChildren();
  const names={like:'Liked',comment:'Comment',share:'Shared',save:'Saved',follow:'Followed',view:'Viewed'};
  function getTarget(row){return targets.get(row.target_type+':'+String(row.target_id))||targets.get('application:'+String(row.target_id))||{}}
  function targetDetails(row){const t=getTarget(row),meta=t.application_data||t.metadata||{},course=t.content?.course||{};const appId=t.application_id||t.host_application_id||t.id;const app=targets.get('application:'+String(appId))||targets.get('school:'+String(appId))||{};const all={...app,...t};const allMeta=all.application_data||all.metadata||{};return {record:t,title:t.title||t.school_name||t.institute_name||t.organization_name||t.name||t.course_name||(row.target_type==='school'?'School / institute':row.target_type==='course'?'Course':'Class'),description:t.description||course.description||t.about||t.bio||t.subtitle||'',category:t.category||t.school_type||t.institute_type||t.class_type||t.level||course.category||'',banner:t.banner_url||t.banner_path||t.banner_image_url||t.course_banner_url||t.thumbnail_url||t.image_url||t.school_banner_url||t.institute_banner_url||t.cover_image_url||t.cover_path||course.banner_url||course.banner_path||course.course_banner_url||course.thumbnail_url||course.image_url||course.cover_image_url||course.cover_url||all.banner_url||all.banner_path||all.banner_image_url||all.course_banner_url||all.thumbnail_url||all.image_url||all.school_banner_url||all.institute_banner_url||all.cover_image_url||all.cover_path||allMeta.banner_url||allMeta.banner_path||allMeta.cover_image_url||'',logo:t.logo_url||t.logo_path||t.school_logo_url||t.institute_logo_url||t.logo_storage_path||course.logo_url||course.logo_path||course.thumbnail_url||all.logo_url||all.logo_path||all.school_logo_url||all.institute_logo_url||all.logo_storage_path||allMeta.logo_url||allMeta.logo_path||'',host:t.host_name||t.school_name||t.owner_name||app.school_name||app.institute_name||app.name||'',price:t.price,currency:t.currency||'NGN',location:[t.city,t.state_region||t.state,t.country].filter(Boolean).join(', '),appId};}
  function groupRows(source){const groups=new Map();source.forEach(x=>{const key=x.target_type+':'+String(x.target_id);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x)});return [...groups.entries()].sort((a,b)=>Math.max(...b[1].map(x=>new Date(x.created_at||0).getTime()))-Math.max(...a[1].map(x=>new Date(x.created_at||0).getTime())))}
  function draw(){list.replaceChildren();const val=filter?.value||'all';const liveRows=rows.filter(x=>x.target_type!=='course'||targets.has('course:'+String(x.target_id)));const groups=groupRows(liveRows).filter(([,activity])=>val==='all'||activity.some(x=>x.action_type===val));if(!groups.length){const p=document.createElement('div');p.className='joint-engagement-empty';p.textContent='No '+(val==='all'?'engagement':val+' activity')+' yet. Reactions and student comments on your published schools and courses will appear here.';list.append(p);return}
   groups.forEach(([key,activity])=>{
    const row=activity[0],d=targetDetails(row),card=document.createElement('article');card.className='joint-engagement-dashboard-item';card.style.cssText='padding:14px;border:1px solid #e7e0f1;border-radius:16px;margin:12px 0;background:#fff;overflow:hidden';
    const bannerValue=d.banner,logoValue=d.logo;const media=document.createElement('div');media.style.cssText='display:flex;gap:10px;align-items:center;margin-bottom:12px;min-width:0';
    if(bannerValue){const img=document.createElement('img');img.alt=d.title+' banner';img.loading='lazy';img.style.cssText='display:block;width:calc(100% - 66px);height:104px;min-width:0;flex:1;object-fit:cover;border-radius:12px;background:#f2e8ff';media.append(img);media.dataset.banner='1';media._banner=img;}
    if(logoValue){const img=document.createElement('img');img.alt=d.title+' logo';img.loading='lazy';img.style.cssText='width:56px;height:56px;flex:0 0 56px;object-fit:contain;border-radius:12px;border:1px solid #eee5fb;padding:3px;background:#fff;box-sizing:border-box';media.append(img);media.dataset.logo='1';media._logo=img;}
    if(media.children.length){card.append(media);Promise.all([bannerValue?mediaUrl(bannerValue,row.target_type==='course'?'joint-learning-media':'joint-host-verification'):Promise.resolve(''),logoValue?mediaUrl(logoValue,row.target_type==='course'?'joint-learning-media':'joint-host-verification'):Promise.resolve('')]).then(([bu,lu])=>{if(!media.isConnected)return;if(media._banner){if(bu){media._banner.src=bu;media._banner.onerror=()=>media._banner.remove()}else media._banner.remove()}if(media._logo){if(lu){media._logo.src=lu;media._logo.onerror=()=>media._logo.remove()}else media._logo.remove()}if(!media.children.length)media.remove()})}
    else{const placeholder=document.createElement('div');placeholder.textContent=d.category||'EXPERIENCE';placeholder.style.cssText='display:flex;align-items:center;justify-content:center;height:76px;border-radius:12px;background:linear-gradient(135deg,#f2e8ff,#ddd0ff);color:#5424b5;font-weight:800;margin-bottom:12px';card.append(placeholder)}
    const head=document.createElement('div');head.style.cssText='margin-bottom:7px';const type=document.createElement('small');type.style.cssText='display:inline-block;background:#f2e8ff;color:#5424b5;border-radius:999px;padding:4px 9px;font-weight:800;margin-bottom:5px';type.textContent=d.category||'Experience';const h=document.createElement('h3');h.style.cssText='margin:0;font-size:1.08rem;overflow-wrap:anywhere';h.textContent=d.title;head.append(type,h);card.append(head);
    if(d.description){const p=document.createElement('p');p.style.cssText='margin:7px 0;color:#514b5e;overflow-wrap:anywhere';p.textContent=d.description;card.append(p)}const meta=document.createElement('p');meta.style.cssText='margin:6px 0 10px;color:#777486;overflow-wrap:anywhere';meta.textContent=[d.host,d.category,d.location].filter(Boolean).join(' · ');if(meta.textContent)card.append(meta);
    const counts={like:0,comment:0,share:0,save:0,follow:0,view:0};activity.forEach(x=>{const parent=x.parent_id??x.parent_comment_id??x.parentCommentId??x.reply_to_id??x.reply_to;const value=parent===null||parent===undefined?'':String(parent).trim().toLowerCase();const isReply=value!==''&&value!=='null'&&value!=='undefined'&&value!=='0';if(x.action_type in counts&&!(x.action_type==='comment'&&isReply))counts[x.action_type]++});
    const stat=document.createElement('div');stat.className='joint-learning-engagement actions';stat.style.cssText='margin:10px 0 0';
    [['❤️','like'],['💬','comment'],['↗','share'],['','save'],['','view'],['✦','follow']].forEach(([icon,k])=>{const b=actionButton(icon,k,counts[k],false,({like:'Likes',comment:'Comments',share:'Shares',save:'Saves',view:'Views',follow:'Followers'})[k]);b.classList.add('dashboard-reaction');b.style.cursor='pointer';stat.append(b)});card.append(stat);
    const details=document.createElement('section');details.hidden=true;details.style.cssText='margin-top:10px;padding-top:10px;border-top:1px solid #eee8f5';const detailsTitle=document.createElement('strong');detailsTitle.textContent='Latest activity';details.append(detailsTitle);const activityList=document.createElement('div');activityList.className='joint-engagement-activity-scroll';details.append(activityList);card.append(details);
    function drawActivity(action){activityList.replaceChildren();const shown=activity.filter(a=>!a.parent_id&&(action==='all'||a.action_type===action)).sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));if(!shown.length){const empty=document.createElement('p');empty.className='joint-engagement-empty';empty.textContent=action==='comment'?'No comments yet.':'No '+(action==='all'?'activity':(names[action]||action).toLowerCase())+' yet.';activityList.append(empty);return}
     shown.forEach(a=>{const entry=document.createElement('div');entry.style.cssText='padding:10px 0;border-bottom:1px solid #f0ebf6;overflow-wrap:anywhere';const identity=profileIdentity(a.actor_id,a.actor_id===user.id?'You':'Learner');const title=document.createElement('strong');title.textContent=' · '+(names[a.action_type]||a.action_type);const titleRow=document.createElement('div');titleRow.style.cssText='display:flex;align-items:center;gap:5px;flex-wrap:wrap';titleRow.append(identity,title);const date=document.createElement('small');date.style.cssText='display:block;color:#777486;margin:3px 0 6px';date.textContent=a.created_at?new Date(a.created_at).toLocaleString():'';entry.append(titleRow,date);
      if(a.action_type==='comment'){const body=document.createElement('p');body.style.cssText='margin:4px 0 8px';body.textContent=a.content||'';entry.append(body);const replies=activity.filter(x=>String(x.parent_id)===String(a.id)).sort((x,y)=>new Date(x.created_at||0)-new Date(y.created_at||0));if(replies.length){const replyArea=document.createElement('div');replyArea.hidden=true;replyArea.style.cssText='display:none;max-height:260px;overflow-y:auto;overscroll-behavior-y:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;gap:7px;margin:6px 0 6px 12px;padding:8px 9px;border-left:3px solid #d7c4fb;border-radius:8px;background:#fcfaff';replies.forEach(reply=>{const rp=document.createElement('div');rp.style.cssText='margin:0;padding:9px;background:#f0e8ff;border:1px solid #d9c9f1;border-radius:8px;overflow-wrap:anywhere';const ri=profileIdentity(reply.actor_id,reply.actor_id===user.id?'School / course host':'Learner');const rb=document.createElement('p');rb.style.cssText='margin:4px 0 0';rb.textContent=reply.content||'';rp.append(ri,rb);replyArea.append(rp)});const toggleReplies=document.createElement('button');toggleReplies.type='button';toggleReplies.textContent='View replies ('+replies.length+')';toggleReplies.className='btn secondary';toggleReplies.style.cssText='padding:5px 10px;font-size:.82rem;margin:2px 0 6px';toggleReplies.setAttribute('aria-expanded','false');toggleReplies.addEventListener('click',()=>{const opening=replyArea.hidden;replyArea.hidden=!opening;replyArea.style.display=opening?'grid':'none';toggleReplies.textContent=opening?'Hide replies':'View replies ('+replies.length+')';toggleReplies.setAttribute('aria-expanded',String(opening));if(opening)replyArea.scrollTop=0});entry.append(toggleReplies,replyArea)}const form=document.createElement('form');form.innerHTML='<textarea maxlength="2000" required placeholder="Reply to this learner…" style="width:100%;max-width:100%;min-width:0;box-sizing:border-box"></textarea><button class="btn" type="submit">Send reply</button>';form.style.cssText='display:grid;gap:7px;width:100%;max-width:100%;min-width:0;box-sizing:border-box';form.addEventListener('submit',async e=>{e.preventDefault();try{await connect();if(!user)throw new Error('Please sign in again before replying.');const content=form.querySelector('textarea').value.trim();if(!content)return;const ins=await db.from(TABLE).insert({target_type:a.target_type,target_id:String(a.target_id),target_owner_id:a.target_owner_id||user.id,actor_id:user.id,action_type:'comment',content,parent_id:a.id});if(ins.error)throw ins.error;const fresh=await db.from(TABLE).select('*').eq('target_owner_id',user.id).order('created_at',{ascending:false}).limit(1000);if(fresh.error)throw fresh.error;rows.splice(0,rows.length,...(fresh.data||[]));draw()}catch(err){window.jointAlert('Could not send reply: '+err.message)}});entry.append(form)}activityList.append(entry)})
    }
    let activeReaction=null;stat.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(!b)return;const action=b.dataset.action==='comments'?'comment':b.dataset.action;if(!details.hidden&&activeReaction===action){details.hidden=true;activeReaction=null;return}activeReaction=action;details.hidden=false;drawActivity(action);details.scrollIntoView({behavior:'smooth',block:'nearest'})});
    list.append(card)
   })
  }
  if(filter)filter.addEventListener('change',draw);draw();
 }catch(err){list.textContent='Could not load engagement: '+err.message+'. Confirm joint-learning-engagement.sql was run in Supabase.';console.error(err)}
}
window.JOINTLearningEngagement={mount,scan,dashboard};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{scan();dashboard()});else{scan();dashboard()}new MutationObserver(()=>scan()).observe(document.documentElement,{childList:true,subtree:true});
})();
