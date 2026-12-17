/* Shared compact comment presentation for Home, member profiles and personal profile. */
(() => {
  if (window.__jointCompactCommentsInstalled) return;
  window.__jointCompactCommentsInstalled = true;
  const style = document.createElement('style');
  style.id = 'joint-compact-comments-style';
  style.textContent = `
/* JOINT compact comments/replies: preserve full available width, reduce vertical footprint. */
.comment,.mp-comment,.mp-comment-reply,[data-jointCommentId]{
  width:100%!important;max-width:100%!important;min-width:0!important;
  padding:4px 6px!important;margin:2px 0!important;border-radius:10px!important;
  line-height:1.16!important;box-shadow:none!important;
}
.comment-person,.mp-comment-head{gap:5px!important;margin:0 0 1px!important;}
.comment-person img,.mp-comment img,.mp-comment-reply img,
[data-jointCommentId] img:not(.joint-comment-sticker-media){
  width:25px!important;height:25px!important;max-width:25px!important;max-height:25px!important;
  border-width:1px!important;outline-width:1px!important;
}
.comment p,.mp-comment p,.mp-comment-reply p,[data-jointCommentId] p{
  margin:1px 0 2px!important;font-size:13px!important;line-height:1.2!important;
  font-weight:600!important;
}
.comment .joint-gift-comment-card,.mp-comment .joint-gift-comment-card{
  gap:1px!important;margin:1px 0!important;padding:0!important;
}
.comment .joint-gift-comment-card p,.mp-comment .joint-gift-comment-card p{
  margin:0!important;font-size:13px!important;line-height:1.2!important;
}
.comment .joint-comment-sticker-media,.mp-comment .joint-comment-sticker-media,
.comment .comment-sticker,.mp-comment .comment-sticker{
  width:40px!important;height:40px!important;min-width:40px!important;min-height:40px!important;
  max-width:40px!important;max-height:40px!important;margin:1px 0!important;
}
.comment .joint-comment-animated-emoji,.mp-comment .joint-comment-animated-emoji,
.comment .joint-animated-sticker,.mp-comment .joint-animated-sticker{
  width:auto!important;height:auto!important;min-width:0!important;min-height:0!important;
  font-size:28px!important;line-height:1!important;flex:0 0 auto!important;
}
.comment [class*="reaction"],.mp-comment [class*="reaction"],
[data-jointCommentId] [class*="reaction"]{gap:4px!important;margin:2px 0!important;}
.social-comment-reaction-count,.mp-comment-reaction-count{
  font-size:13px!important;line-height:1.1!important;font-weight:600!important;
}
.joint-reply-area,.mp-comment-replies{
  display:flex!important;flex-direction:column!important;gap:0!important;
  margin:0!important;padding:0!important;border:0!important;background:transparent!important;
}
.joint-reply-list,.mp-comment-reply-list{
  gap:2px!important;padding:2px 0 2px 5px!important;margin:0!important;
}
.mp-comment-reply,.comment-replies .comment{
  padding:3px 5px!important;margin:1px 0!important;border-radius:8px!important;
}
.joint-reply-footer,.mp-comment-reply-footer{
  display:none!important;height:0!important;min-height:0!important;padding:0!important;margin:0!important;
}
.joint-reply-footer button,.mp-comment-reply-footer button{display:none!important;}
.social-comment-reaction-counts,.mp-comment-reaction-counts{
  display:inline-flex!important;align-items:center!important;gap:4px!important;min-width:0!important;
}
.joint-reply-area > .joint-reply-list,.mp-comment-replies > .mp-comment-reply-list{
  border-left:1px solid #e3d5f5!important;
}
.joint-reply-area button[aria-label*="reply"],.mp-comment-replies button[aria-label*="reply"]{font-size:11px!important;}
.joint-comment-reaction-row{
  display:flex!important;align-items:center!important;flex-wrap:wrap!important;
  gap:4px!important;margin:2px 0!important;min-height:18px!important;
}
/* The single caret sits beside reactions and is the only reply expand/collapse control. */
.joint-reply-area > button,.mp-comment-replies > button{display:none!important;}
.social-comment-reaction-counts + button,.mp-comment-reaction-counts + button,
.social-comment-reaction-counts ~ button,.mp-comment-reaction-counts ~ button{
  display:inline-flex!important;align-items:center!important;justify-content:center!important;
  width:20px!important;min-width:20px!important;height:20px!important;padding:0!important;
  margin:0 0 0 3px!important;border:0!important;border-radius:0!important;
  background:transparent!important;color:#5424b5!important;font-size:17px!important;
  line-height:1!important;font-weight:900!important;box-shadow:none!important;
}
.joint-comment-form,.mp-comment-form,.comment-form{
  padding:5px 9px calc(5px + env(safe-area-inset-bottom))!important;
}
.joint-comment-composer{
  min-height:38px!important;padding:3px 7px!important;gap:3px!important;
}
.joint-comment-composer textarea,.mp-comment-form textarea,.comment-form textarea{
  min-height:28px!important;height:28px!important;max-height:28px!important;
  padding:3px!important;font-size:13px!important;line-height:1.2!important;
}
.joint-comment-composer .joint-comment-sticker-draft{
  width:auto!important;max-width:38px!important;height:34px!important;max-height:34px!important;
}
.joint-comment-composer .joint-comment-sticker-draft img,
.joint-comment-composer .joint-comment-sticker-draft video,
.joint-comment-composer .joint-comment-sticker-draft span{
  width:32px!important;height:32px!important;min-width:32px!important;max-width:32px!important;
  font-size:25px!important;line-height:1!important;object-fit:contain!important;
}
.joint-comment-composer button[aria-label="Add sticker, upload or gift"],
.joint-comment-composer button[aria-label="Post comment"]{
  width:26px!important;min-width:26px!important;height:28px!important;flex-basis:26px!important;
  font-size:21px!important;
}
.joint-comment-tools-panel button{font-size:13px!important;}

/* FIX: square cover rendering for posted sticker media in all three social comment feeds.
   Use the exact nested gift-card/video-player selectors used by Home and profile renderers,
   overriding their older 70px/100px contain rules and preventing player letterbox backgrounds. */
.comment-list .comment .joint-gift-comment-card,
#joint-own-posts .joint-comment-list .comment .joint-gift-comment-card,
.mp-comment-list .mp-comment .joint-gift-comment-card,
.comment .joint-gift-comment-card,
.mp-comment .joint-gift-comment-card,
[data-jointCommentId] .joint-gift-comment-card{
  background:transparent!important;border:0!important;padding:0!important;
}
.comments .comment .joint-gift-comment-card .joint-video-player,
#joint-own-posts .comment .joint-gift-comment-card .joint-video-player,
.mp-comment-list .mp-comment .joint-gift-comment-card .joint-video-player,
.comment .joint-gift-comment-card .joint-video-player,
.mp-comment .joint-gift-comment-card .joint-video-player,
[data-jointCommentId] .joint-gift-comment-card .joint-video-player{
  display:block!important;position:relative!important;width:72px!important;height:72px!important;
  min-width:72px!important;min-height:72px!important;max-width:72px!important;max-height:72px!important;
  aspect-ratio:1/1!important;overflow:hidden!important;background:transparent!important;
  border:0!important;padding:0!important;margin:2px 0!important;border-radius:8px!important;
  box-sizing:border-box!important;flex:0 0 72px!important;
}
.comment-list .comment .joint-gift-comment-card img.comment-sticker,
.comment-list .comment .joint-gift-comment-card img.joint-comment-sticker-media,
.comment-list .comment .joint-gift-comment-card video.comment-sticker,
.comment-list .comment .joint-gift-comment-card video.joint-comment-sticker-media,
#joint-own-posts .comment .joint-gift-comment-card img,
#joint-own-posts .comment .joint-gift-comment-card video,
.mp-comment-list .mp-comment .joint-gift-comment-card img.comment-sticker,
.mp-comment-list .mp-comment .joint-gift-comment-card img.joint-comment-sticker-media,
.mp-comment-list .mp-comment .joint-gift-comment-card video.comment-sticker,
.mp-comment-list .mp-comment .joint-gift-comment-card video.joint-comment-sticker-media,
.comment .joint-gift-comment-card .joint-video-player>video,
.mp-comment .joint-gift-comment-card .joint-video-player>video,
[data-jointCommentId] .joint-gift-comment-card .joint-video-player>video,
.comment img.comment-sticker,.comment video.comment-sticker,
.comment img.joint-comment-sticker-media,.comment video.joint-comment-sticker-media,
.mp-comment img.comment-sticker,.mp-comment video.comment-sticker,
.mp-comment img.joint-comment-sticker-media,.mp-comment video.joint-comment-sticker-media,
.mp-comment-reply img.comment-sticker,.mp-comment-reply video.comment-sticker,
.mp-comment-reply img.joint-comment-sticker-media,.mp-comment-reply video.joint-comment-sticker-media,
[data-jointCommentId] img.comment-sticker,[data-jointCommentId] video.comment-sticker,
[data-jointCommentId] img.joint-comment-sticker-media,[data-jointCommentId] video.joint-comment-sticker-media{
  display:block!important;position:static!important;width:72px!important;height:72px!important;
  min-width:72px!important;min-height:72px!important;max-width:72px!important;max-height:72px!important;
  aspect-ratio:1/1!important;box-sizing:border-box!important;object-fit:cover!important;
  object-position:center center!important;background:transparent!important;border:0!important;
  border-radius:8px!important;padding:0!important;margin:2px 0!important;flex:0 0 72px!important;
  transform:none!important;box-shadow:none!important;
}
.comment .joint-gift-comment-card .joint-video-controls,
.mp-comment .joint-gift-comment-card .joint-video-controls,
[data-jointCommentId] .joint-gift-comment-card .joint-video-controls{display:none!important;}
`;
  document.head.appendChild(style);
})();
