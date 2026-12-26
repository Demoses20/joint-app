(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const params = new URLSearchParams(location.search);
  const memberId = params.get('id');
  let client, me, profile;
  const compact = n => { n = Number(n) || 0; if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return String(n); };
  function status(text) { const el = $('mp-status'); if (el) el.textContent = text || ''; }
  function initials(name) { return String(name || 'J').trim().split(/\s+/).slice(0,2).map(x => x[0] || '').join('').toUpperCase() || 'J'; }
  function profileUrl(id) { return 'member-profile.html?id=' + encodeURIComponent(id); }
  async function trackProfileBoostEvent(postId, eventType, source) {
    if (!client || !me || !profile || profile.id === me.id) return;
    try {
      const { data, error } = await client.rpc('joint_track_post_boost_event_by_post', {
        p_post_id: String(postId), p_event_type: eventType,
        p_source: source || 'member_profile',
        p_metadata: { post_id: String(postId), placement: source || 'member_profile' }
      });
      if (error) throw error;
      const result = Array.isArray(data) ? (data[0] || {}) : (data || {});
      if (result.ok === false || result.stopped || result.ineligible) {
        console.info('Profile post boost event was not charged:', result.message || result.status || 'Not eligible');
      }
      return result;
    } catch (error) {
      console.warn('Profile post boost tracking unavailable:', error.message);
      return { ok: false, error: error.message };
    }
  }
  function observeProfileBoostCard(card, postId) {
    if (!me || !profile || profile.id === me.id) return;
    if (!('IntersectionObserver' in window)) {
      void trackProfileBoostEvent(postId, 'impression', 'member_profile');
      void trackProfileBoostEvent(postId, 'view', 'member_profile');
      return;
    }
    let impressionSent = false, viewSent = false;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!impressionSent && entry.intersectionRatio >= 0.35) {
          impressionSent = true;
          void trackProfileBoostEvent(postId, 'impression', 'member_profile');
        }
        if (!viewSent && entry.intersectionRatio >= 0.5) {
          viewSent = true;
          void trackProfileBoostEvent(postId, 'view', 'member_profile');
        }
        if (impressionSent && viewSent) observer.disconnect();
      }
    }, { threshold: [0.35, 0.5] });
    observer.observe(card);
  }
  function appendPostLinkButtons(container, text, postId) {
    const matches = [...String(text || '').matchAll(/(?:https?:\/\/|www\.)[^\s<>()]+/ig)]
      .map(match => match[0].replace(/[.,!?;:]+$/, ''));
    const urls = [...new Set(matches.map(raw => {
      const candidate = raw.startsWith('www.') ? 'https://' + raw : raw;
      try { const parsed = new URL(candidate); return /^https?:$/.test(parsed.protocol) ? parsed.href : ''; }
      catch (_) { return ''; }
    }).filter(Boolean))].slice(0, 5);
    if (!urls.length) return;
    const box = document.createElement('div');
    box.className = 'post-link-buttons';
    box.style.cssText = 'display:grid;gap:8px;margin:8px 0';
    urls.forEach((href, index) => {
      const link = document.createElement('a');
      link.className = 'link-card';
      link.textContent = urls.length > 1 ? 'Open link ' + (index + 1) + ' →' : 'Open link →';
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;align-self:start;padding:10px 15px;border-radius:999px;background:#6938d1;color:#fff;font-weight:800;text-decoration:none';
      link.addEventListener('click', () => { void trackProfileBoostEvent(postId, 'click', 'member_profile_link'); });
      box.appendChild(link);
    });
    container.appendChild(box);
  }
  function parseMedia(value) {
    if (typeof value === 'string') { try { value = JSON.parse(value); } catch (_) { value = [value]; } }
    if (!Array.isArray(value)) value = value ? [value] : [];
    return value.map(item => {
      if (typeof item === 'string') return { url: item, type: '' };
      if (!item || typeof item !== 'object') return null;
      return { url: item.url || item.publicUrl || item.public_url || item.src || item.path || item.href || '', type: String(item.type || item.mime_type || item.contentType || item.mimetype || ''), name: String(item.name || item.filename || '') };
    }).filter(item => item && item.url);
  }
  function mediaUrl(item) {
    const url = String(item.url || '').trim();
    if (!url) return '';
    if (/^(https?:|data:image\/|blob:|\/\/)/i.test(url)) return url;
    try {
      let path = url.replace(/^\/+/, '').replace(/^joint-post-media\//, '');
      return client.storage.from('joint-post-media').getPublicUrl(path).data?.publicUrl || url;
    } catch (_) { return url; }
  }
  function isVideo(item, url) { return /video/i.test(item.type) || /\.(mp4|webm|ogg|mov|m4v)(?:[?#].*)?$/i.test(url) || /\.(mp4|webm|ogg|mov|m4v)$/i.test(item.name); }

  function ensureFollowListStyles() {
    if (document.getElementById('joint-follow-list-styles')) return;
    const style = document.createElement('style'); style.id = 'joint-follow-list-styles';
    style.textContent = `.mp-stats{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:22px 0}.mp-stat-follow{appearance:none;display:inline-flex;flex-direction:row-reverse;align-items:center;justify-content:center;gap:6px;width:auto;min-width:0;min-height:0;padding:7px 11px;border:1px solid #e7dcfb;border-radius:999px;background:#fbf9ff;color:#5424b5;font:inherit;font-size:.82rem;line-height:1.15;cursor:pointer;white-space:nowrap;box-shadow:none}.mp-stat-follow strong{display:inline-block;font-size:.86rem;line-height:1;color:#5424b5}.mp-stat-follow span{display:inline;color:#654e91;font-size:.8rem;margin:0}.mp-stat-follow:hover{border-color:#cbb4f4;background:#f5efff;transform:translateY(-1px)}.mp-stat-follow:focus-visible{outline:2px solid #8c62e8;outline-offset:2px}.mp-stats>.mp-stat-post-compact{appearance:none!important;display:inline-flex!important;flex:0 0 auto!important;flex-direction:row-reverse!important;align-items:center!important;justify-content:center!important;gap:6px!important;width:auto!important;min-width:0!important;min-height:0!important;height:auto!important;margin:0!important;padding:7px 11px!important;border:1px solid #e7dcfb!important;border-radius:999px!important;background:#fbf9ff!important;color:#5424b5!important;font:inherit!important;font-size:.82rem!important;line-height:1.15!important;box-shadow:none!important;text-align:center!important;white-space:nowrap!important}.mp-stats>.mp-stat-post-compact strong{display:inline-block!important;margin:0!important;padding:0!important;font-size:.86rem!important;line-height:1!important;color:#5424b5!important}.mp-stats>.mp-stat-post-compact span{display:inline!important;margin:0!important;padding:0!important;color:#654e91!important;font-size:.8rem!important;line-height:1.15!important}.mp-stats>.mp-stat-post-compact:hover{border-color:#cbb4f4!important;background:#f5efff!important}.mp-stats>.mp-stat{appearance:none;display:inline-flex;flex:0 0 auto;flex-direction:row-reverse;align-items:center;justify-content:center;gap:6px;width:auto;min-width:0;min-height:0;padding:7px 11px;border:1px solid #e7dcfb;border-radius:999px;background:#fbf9ff;color:#5424b5;font:inherit;font-size:.82rem;line-height:1.15;box-shadow:none;white-space:nowrap}.mp-stats>.mp-stat strong{display:inline-block;font-size:.86rem;line-height:1;color:#5424b5}.mp-stats>.mp-stat span{display:inline;color:#654e91;font-size:.8rem;margin:0}.mp-stats>.mp-stat:hover{border-color:#cbb4f4;background:#f5efff}.joint-follow-overlay{position:fixed;inset:0;z-index:10000;background:#17112680;display:flex;align-items:center;justify-content:center;padding:16px}.joint-follow-dialog{width:min(100%,430px);max-height:min(78vh,680px);display:flex;flex-direction:column;background:#fff;border:1px solid #e9e1f4;border-radius:20px;box-shadow:0 20px 70px #17112640;overflow:hidden}.joint-follow-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px;border-bottom:1px solid #f0ebf6}.joint-follow-dialog-head h2{margin:0;font-size:1.1rem;color:#292238}.joint-follow-close{width:34px;height:34px;border:0;border-radius:50%;background:#f4effb;color:#51465f;font-size:22px;cursor:pointer}.joint-follow-list{overflow:auto;padding:8px 12px 14px}.joint-follow-row{display:flex;align-items:center;gap:12px;padding:10px;border-radius:12px;color:inherit;text-decoration:none}.joint-follow-row:hover{background:#f8f4ff}.joint-follow-avatar{width:44px;height:44px;flex:0 0 44px;border-radius:50%;object-fit:cover;display:grid;place-items:center;background:#eee5ff;color:#5424b5;font-weight:800}.joint-follow-person{min-width:0;display:flex;flex-direction:column;gap:3px}.joint-follow-person strong{overflow-wrap:anywhere;color:#292238}.joint-follow-person small{color:#777486;overflow-wrap:anywhere}.joint-follow-empty{padding:26px 16px;text-align:center;color:#777486}.mp-button.mp-message{display:inline-flex;align-items:center;justify-content:center;width:auto;max-width:100%;min-height:40px;padding:9px 14px;border-radius:10px;font-size:.92rem;line-height:1.2;white-space:normal;overflow-wrap:anywhere}`;
    document.head.appendChild(style);
  }
  async function openFollowList(kind, profileId) {
    ensureFollowListStyles(); document.querySelector('.joint-follow-overlay')?.remove();
    const overlay=document.createElement('div');overlay.className='joint-follow-overlay';
    const dialog=document.createElement('section');dialog.className='joint-follow-dialog';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',kind==='followers'?'Followers':'Following');
    const head=document.createElement('div');head.className='joint-follow-dialog-head';const title=document.createElement('h2');title.textContent=kind==='followers'?'Followers':'Following';const close=document.createElement('button');close.type='button';close.className='joint-follow-close';close.setAttribute('aria-label','Close');close.textContent='×';
    const list=document.createElement('div');list.className='joint-follow-list';list.innerHTML='<p class="joint-follow-empty">Loading people…</p>';close.onclick=()=>overlay.remove();head.append(title,close);dialog.append(head,list);overlay.append(dialog);document.body.append(overlay);overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove()});const onKey=e=>{if(e.key==='Escape'){overlay.remove();document.removeEventListener('keydown',onKey)}};document.addEventListener('keydown',onKey);close.focus();
    try {
      const q=kind==='followers'?client.from('joint_follows').select('follower_id').eq('followed_user_id',profileId):client.from('joint_follows').select('followed_user_id').eq('follower_id',profileId);
      const {data:relations,error}=await q;if(error)throw error;const ids=[...new Set((relations||[]).map(r=>kind==='followers'?r.follower_id:r.followed_user_id).filter(Boolean))];
      if(!ids.length){list.innerHTML='<p class="joint-follow-empty">No '+(kind==='followers'?'followers':'following')+' yet.</p>';return}
      const {data:people,error:peopleError}=await client.from('joint_profiles').select('id,username,display_name,avatar_url').in('id',ids);if(peopleError)throw peopleError;const map=new Map((people||[]).map(p=>[p.id,p]));list.replaceChildren();
      ids.forEach(id=>{const person=map.get(id)||{id,display_name:'JOINT member',username:'',avatar_url:''};const row=document.createElement('a');row.className='joint-follow-row';row.href='member-profile.html?id='+encodeURIComponent(id);let avatar;if(person.avatar_url){avatar=document.createElement('img');avatar.className='joint-follow-avatar';avatar.src=person.avatar_url;avatar.alt='';avatar.loading='lazy';avatar.onerror=()=>{const fallback=document.createElement('span');fallback.className='joint-follow-avatar';fallback.textContent=(person.display_name||'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();avatar.replaceWith(fallback)}}else{avatar=document.createElement('span');avatar.className='joint-follow-avatar';avatar.textContent=(person.display_name||'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()}row.append(avatar);const text=document.createElement('span');text.className='joint-follow-person';const name=document.createElement('strong');name.textContent=person.display_name||'JOINT member';text.append(name);if(person.username){const username=document.createElement('small');username.textContent='@'+person.username;text.append(username)}row.append(text);list.append(row)});
    }catch(error){console.error('Could not load JOINT follow list:',error);list.innerHTML='<p class="joint-follow-empty">Could not load this list. Please try again.</p>'}
  }

  function renderProfile() {
    const p = profile;
    const avatar = p.avatar_url ? '<img class="mp-avatar" src="' + esc(p.avatar_url) + '" alt="' + esc(p.display_name || 'Member') + ' profile picture">' : '<div class="mp-avatar">' + esc(initials(p.display_name)) + '</div>';
    $('mp-hero').innerHTML = '<div class="mp-identity">' + avatar + '<div class="mp-details"><h1>' + esc(p.display_name || 'JOINT member') + '</h1><p class="mp-meta">' + esc(p.username ? '@' + p.username : '') + '</p></div></div>'; 
    if (p.id !== me.id) { const wrap=document.createElement('div');wrap.className='mp-profile-report-wrap';wrap.style.cssText='position:relative;margin-left:auto';const btn=document.createElement('button');btn.type='button';btn.className='mp-post-menu-simple';btn.textContent='⋯';btn.setAttribute('aria-label','Profile options');const menu=document.createElement('div');menu.hidden=true;menu.style.cssText='position:absolute;right:0;top:100%;z-index:50;min-width:190px;background:#fff;border:1px solid #e6e0ee;border-radius:12px;padding:7px;box-shadow:0 10px 28px #20133424';['sexual content','violence','scam','misleading'].forEach(reason=>{const item=document.createElement('button');item.type='button';item.textContent=reason;item.style.cssText='display:block;width:100%;text-align:left;padding:10px;border:0;border-radius:8px;background:#fff;color:#292238';item.onclick=async()=>{menu.hidden=true;try{const {data,error}=await client.rpc('joint_submit_report',{p_target_type:'profile',p_reason:reason,p_post_id:null,p_target_user_id:profile.id});if(error)throw error;alert(data?.message||'Reported.')}catch(e){alert('Could not submit report: '+e.message)}};menu.append(item)});btn.onclick=()=>menu.hidden=!menu.hidden;wrap.append(btn,menu);$('mp-hero').append(wrap); }
    $('mp-bio').textContent = p.bio || 'No introduction has been added yet.';
    const interestNode = $('mp-interests');
    interestNode.replaceChildren();
    let interestValues = p.interests || [];
    if (typeof interestValues === 'string') {
      const raw = interestValues.trim();
      try {
        const parsed = JSON.parse(raw);
        interestValues = Array.isArray(parsed) ? parsed : raw.split(/[,;|]/);
      } catch (_) {
        interestValues = raw.split(/[,;|]/);
      }
    }
    if (!Array.isArray(interestValues)) interestValues = [interestValues];
    const cleanInterests = [...new Set(interestValues.map(value => String(value || '').trim()).filter(Boolean))];
    if (cleanInterests.length) {
      const label = document.createElement('strong');
      label.className = 'mp-interests-label';
      label.textContent = 'Interests';
      const chips = document.createElement('div');
      chips.className = 'mp-interest-chips';
      cleanInterests.forEach(value => {
        const chip = document.createElement('span');
        chip.className = 'mp-interest-chip';
        chip.textContent = value.replace(/[-_]+/g, ' ').replace(/\b\w/g, character => character.toUpperCase());
        chips.appendChild(chip);
      });
      interestNode.append(label, chips);
    }
    $('mp-actions').innerHTML = p.id === me.id ? '<a class="mp-button mp-primary" href="profile.html">✎ Edit profile</a><a class="mp-button mp-secondary" href="profile.html#joint-post-form">＋ Create a post</a>' : '<a class="mp-button mp-primary mp-message" href="conversation.html?user=' + encodeURIComponent(p.id) + '">✉ Message ' + esc(p.display_name || 'member') + '</a>';
  }
  async function load() {
    if (!memberId) { status('This profile link is missing its member ID.'); return; }
    try {
      client = await window.jointSupabaseConnection;
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError) throw authError;
      me = auth?.user;
      if (!me) { location.replace('auth.html?next=' + encodeURIComponent('member-profile.html?id=' + memberId)); return; }
      const { data: p, error } = await client.from('joint_profiles').select('id,username,display_name,bio,interests,avatar_url,account_type').eq('id', memberId).maybeSingle();
      if (error) throw error;
      if (!p) throw new Error('This member profile could not be found or is not visible.');

      profile = p; renderProfile();

      // One profile-level LIVE NOW badge, only for a confirmed current host session.
      // Presence validation avoids stale DB rows; stable confirmation avoids startup flicker.
      const liveBadgeId='mp-live-now-badge';
      let liveCandidateId=null,liveCandidateSince=0,liveBadgeCheckInFlight=false;
      const LIVE_CONFIRM_MS=6500;
      const liveBadgeDetails=()=>document.querySelector('#mp-hero .mp-details');
      const removeLiveBadge=()=>document.querySelectorAll('#mp-hero .mp-live-now-badge, .mp-live-now-badge[data-joint-profile-live="1"]').forEach(node=>node.remove());
      const hostIsPresentInLive=async(session)=>{
        if(!session?.id||!session?.host_user_id)return false;
        const channel=client.channel('joint-live-engagement-'+session.id,{config:{presence:{key:'profile-live-check-'+me.id}}});
        try{
          return await new Promise(resolve=>{
            let settled=false;
            const finish=value=>{if(settled)return;settled=true;resolve(value);};
            channel.on('presence',{event:'sync'},()=>{
              const entries=Object.values(channel.presenceState()).flat();
              finish(entries.some(entry=>String(entry?.user_id)===String(session.host_user_id)&&entry?.role==='host'));
            });
            channel.subscribe(status=>{
              if(status==='SUBSCRIBED'){
                setTimeout(()=>{
                  const entries=Object.values(channel.presenceState()).flat();
                  finish(entries.some(entry=>String(entry?.user_id)===String(session.host_user_id)&&entry?.role==='host'));
                },450);
              }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED')finish(null);
            });
            setTimeout(()=>finish(null),2600);
          });
        }catch(_){return null;}
        finally{try{await client.removeChannel(channel);}catch(_){}}
      };
      const syncProfileLiveBadge=async()=>{
        if(liveBadgeCheckInFlight)return;
        liveBadgeCheckInFlight=true;
        try{
          const result=await client.from('joint_live_sessions')
            .select('id,title,status,started_at,ended_at,host_user_id')
            .eq('host_user_id',memberId).eq('status','live').is('ended_at',null)
            .order('started_at',{ascending:false}).limit(1).maybeSingle();
          if(result.error){console.warn('Profile live status check failed:',result.error.message);return;}
          const session=result.data;
          if(!session||String(session.host_user_id)!==String(memberId)||session.status!=='live'||session.ended_at){
            liveCandidateId=null;liveCandidateSince=0;removeLiveBadge();return;
          }
          const presence=await hostIsPresentInLive(session);
          if(presence===null)return; // realtime check unavailable: preserve last confirmed state
          if(!presence){liveCandidateId=null;liveCandidateSince=0;removeLiveBadge();return;}
          const sessionId=String(session.id);
          const current=document.querySelector('#mp-hero .mp-live-now-badge');
          if(current?.dataset.sessionId===sessionId)return;
          const now=Date.now();
          if(liveCandidateId!==sessionId){liveCandidateId=sessionId;liveCandidateSince=now;return;}
          if(now-liveCandidateSince<LIVE_CONFIRM_MS)return;
          // Remove every prior injected instance before adding the unique badge.
          removeLiveBadge();
          const badge=document.createElement('a');
          badge.id=liveBadgeId;badge.dataset.jointProfileLive='1';badge.dataset.sessionId=sessionId;
          badge.className='mp-live-now-badge';
          badge.href='live.html?watch_session='+encodeURIComponent(sessionId);
          badge.innerHTML='<span class="mp-live-dot" aria-hidden="true"></span><span>LIVE NOW</span><span class="mp-live-watch">Watch live&nbsp; ↗</span>';
          badge.setAttribute('aria-label',(p.display_name||p.username||'Member')+' is live now. Tap to watch.');
          const details=liveBadgeDetails();
          if(details)details.appendChild(badge);
        }catch(error){console.warn('Profile live status unavailable:',error.message||error);}
        finally{liveBadgeCheckInFlight=false;}
      };
      // Clean duplicates left by older profile scripts, then start one checker.
      removeLiveBadge();
      void syncProfileLiveBadge();
      const profileLiveBadgeTimer=window.setInterval(syncProfileLiveBadge,12000);
      window.addEventListener('pagehide',()=>window.clearInterval(profileLiveBadgeTimer),{once:true});
      try{
        client.channel('profile-live-status-'+memberId)
          .on('postgres_changes',{event:'*',schema:'public',table:'joint_live_sessions',filter:'host_user_id=eq.'+memberId},syncProfileLiveBadge)
          .subscribe();
      }catch(_){}

      const [followers, following, posts] = await Promise.all([
        client.from('joint_follows').select('follower_id', { count: 'exact', head: true }).eq('followed_user_id', memberId),
        client.from('joint_follows').select('followed_user_id', { count: 'exact', head: true }).eq('follower_id', memberId),
        client.from('joint_posts').select('id,author_id,content,media_urls,created_at').eq('author_id', memberId).order('created_at', { ascending: false }).limit(200)
      ]);
      if (followers.error) throw followers.error; if (following.error) throw following.error; if (posts.error) throw posts.error;
      const followerTotal=Number(followers.count||0);const profileTitle=$('mp-hero').querySelector('h1');if(profileTitle){profileTitle.textContent=p.display_name||'JOINT member';if(followerTotal>=100000){const star=document.createElement('span');star.textContent=' ⭐';star.title='100,000+ followers';star.setAttribute('aria-label','Verified star');profileTitle.append(star)}}$('mp-stats').innerHTML = '<button type="button" class="mp-stat-follow" data-follow-list="followers"><strong>' + followerTotal.toLocaleString() + '</strong><span>Followers</span></button><button type="button" class="mp-stat-follow" data-follow-list="following"><strong>' + Number(following.count || 0).toLocaleString() + '</strong><span>Following</span></button><div class="mp-stat-post-compact"><strong>' + (posts.data || []).length.toLocaleString() + '</strong><span>Posts</span></div>'; 
      ensureFollowListStyles();
      $('mp-stats').querySelectorAll('[data-follow-list]').forEach(button => button.addEventListener('click', () => openFollowList(button.dataset.followList, memberId)));
      $('mp-post-heading').textContent = 'Posts & community activity';
      // Record a unique signed-in view for each post shown on this profile, matching the home feed.
      for (const post of (posts.data || [])) { try { const {error:viewError}=await client.from('joint_post_views').insert({post_id:post.id,user_id:me.id}); if(viewError&&viewError.code!=='23505') console.warn('Profile post view was not recorded:',viewError.message); } catch(_){} }
      await renderPosts(posts.data || []); status('');
    } catch (error) {
      console.error('Member profile load failed:', error);
      $('mp-hero').innerHTML = '<p class="mp-status">Could not load this profile. Please refresh and try again.</p>';
      status(error.message || 'Profile unavailable. Check Supabase profile, post and follow read policies.');
    }
  }
  async function renderPosts(posts) {
    const root = $('mp-posts'); root.replaceChildren();
    if (!posts.length) { root.innerHTML = '<div class="mp-empty"><strong>No posts yet</strong><p>When this member shares an update, it will appear here.</p></div>'; return; }
    for (const post of posts) {
      const card = document.createElement('article'); card.className = 'mp-post'; card.dataset.postId = post.id;
      const head = document.createElement('div'); head.className = 'mp-post-head';
      const authorLink = document.createElement('a'); authorLink.className = 'mp-post-author'; authorLink.href = profileUrl(profile.id); authorLink.textContent = profile.display_name || 'JOINT member';
      const avatar = document.createElement('a'); avatar.className = 'mp-post-avatar'; avatar.href = profileUrl(profile.id);
      if (profile.avatar_url) { const img = document.createElement('img'); img.src = profile.avatar_url; img.alt = ''; avatar.append(img); } else avatar.textContent = initials(profile.display_name);
      const identity = document.createElement('div'); identity.className = 'mp-post-identity'; identity.style.cssText='flex:1 1 auto;min-width:0;overflow-wrap:anywhere'; identity.append(authorLink);
      const time = document.createElement('time'); time.textContent = post.created_at ? new Date(post.created_at).toLocaleString() : ''; identity.append(time); head.append(avatar, identity);
      if (true) { const wrap=document.createElement('div');wrap.className='mp-post-report-wrap';wrap.style.cssText='position:relative;margin-left:auto;display:flex!important;flex:0 0 42px;width:42px;min-width:42px;visibility:visible;opacity:1;z-index:20';const more=document.createElement('button');more.type='button';more.className='mp-post-menu-simple';more.textContent='⋯';more.style.cssText='display:inline-flex!important;align-items:center;justify-content:center;flex:0 0 42px;width:42px;min-width:42px;height:42px;min-height:42px;visibility:visible;opacity:1;position:relative;z-index:5;border:0!important;outline:0!important;background:transparent!important;box-shadow:none!important;border-radius:0!important;color:#6d6878;font:700 27px/1 system-ui,sans-serif;padding:0;margin:0;cursor:pointer';more.setAttribute('aria-label','Post options');const menu=document.createElement('div');menu.hidden=true;menu.style.cssText='position:absolute;right:0;top:100%;z-index:40;min-width:180px;background:#fff;border:1px solid #e6e0ee;border-radius:12px;padding:7px;box-shadow:0 10px 28px #20133424';['sexual content','violence','scam','misleading'].forEach(reason=>{const item=document.createElement('button');item.type='button';item.textContent=reason;item.style.cssText='display:block;width:100%;text-align:left;padding:10px;border:0;border-radius:8px;background:#fff;color:#292238';item.onclick=async()=>{menu.hidden=true;try{const {data,error}=await client.rpc('joint_submit_report',{p_target_type:'post',p_reason:reason,p_post_id:String(post.id),p_target_user_id:null});if(error)throw error;alert(data?.message||'Reported.');if(data?.removed)card.remove()}catch(e){alert('Could not submit report: '+e.message)}};menu.append(item)});more.onclick=()=>menu.hidden=!menu.hidden;wrap.append(more,menu);head.append(wrap)}
      card.append(head);
      if (post.content) { const body = document.createElement('p'); body.className = 'mp-post-text'; body.textContent = post.content; card.append(body); }
      appendPostLinkButtons(card, post.content || '', post.id);
      parseMedia(post.media_urls).forEach(item => {
        const url = mediaUrl(item); if (!url) return;
        let media;
        if (isVideo(item, url)) { media = document.createElement('video'); media.controls = false; media.muted = false; media.loop = true; media.playsInline = true; media.preload = 'metadata'; media.classList.add('joint-autoplay-video'); media.setAttribute('webkit-playsinline','true'); }
        else { media = document.createElement('img'); media.loading = 'lazy'; media.alt = 'Photo shared in this post'; }
        media.className = 'mp-media'; media.src = url;
        media.onerror = () => { const err = document.createElement('p'); err.className = 'mp-media-error'; err.textContent = 'This media could not be displayed. It may be private or unavailable.'; media.replaceWith(err); };
        card.append(media);
      });
      const actions = document.createElement('div'); actions.className = 'actions mp-post-actions';
      const makeAction = (icon, label, count = '0') => { const button = document.createElement('button'); button.type = 'button'; button.className = 'action'; button.title = label; button.setAttribute('aria-label', label); const glyph = document.createElement('span'); glyph.className = 'action-icon'; glyph.setAttribute('aria-hidden', 'true'); const svgStart = '<svg xmlns="http://www.w3.org/2000/svg" width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;width:27px;height:27px;flex:0 0 27px;">'; if (icon === 'bookmark') { glyph.innerHTML = svgStart + '<path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.8L6 21z"/></svg>'; } else if (icon === 'views') { glyph.innerHTML = svgStart + '<path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>'; } else if (icon === 'share') { glyph.innerHTML = svgStart + '<path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>'; } else { glyph.textContent = icon; } const badge = document.createElement('span'); badge.className = 'action-count'; badge.textContent = count; button.append(glyph, badge); actions.append(button); return button; };
      const likeBtn = makeAction('❤️', 'Like post', '…');
      const commentBtn = makeAction('💬', 'Show comments', '…');
      const shareBtn = makeAction('share', 'Share post', '0');
      const saveBtn = makeAction('bookmark', 'Save post', '0');
      const viewsBtn = makeAction('views', 'Unique views', '0'); viewsBtn.disabled = true;
      const followBtn = makeAction('✦', 'Follow creator', profile.id === me.id ? 'On' : 'Follow'); if (profile.id === me.id) followBtn.disabled = true;
      actions.append(); card.append(actions);
      const commentPanel = document.createElement('section'); commentPanel.className = 'mp-comment-panel'; commentPanel.hidden = true;
      const commentList = document.createElement('div'); commentList.className = 'mp-comment-list';
      const commentForm = document.createElement('form'); commentForm.className = 'mp-comment-form';
      const input = document.createElement('input'); input.type = 'text'; input.maxLength = 1000; input.placeholder = 'Write a comment…'; input.setAttribute('aria-label', 'Write a comment'); input.required = true;
      const send = document.createElement('button'); send.type = 'submit'; send.textContent = 'Send'; commentForm.append(input, send); commentPanel.append(commentList, commentForm); card.append(commentPanel); root.append(card);
      // Profile pages previously recorded ordinary post views but never sent paid boost events.
      // Track a qualified visible impression and a separate 50%-visible view for non-owners.
      observeProfileBoostCard(card, post.id);
      async function refreshCounts() {
        const previousY = window.scrollY;
        const [likes, comments, mine, saves, mySave, follows, myFollow, postViews, postShares] = await Promise.all([
          client.from('joint_likes').select('id', { count: 'exact', head: true }).eq('post_id', post.id),
          client.from('joint_comments').select('id', { count: 'exact', head: true }).eq('post_id', post.id),
          client.from('joint_likes').select('id').eq('post_id', post.id).eq('user_id', me.id).maybeSingle(),
          client.from('joint_saves').select('id', { count: 'exact', head: true }).eq('post_id', post.id),
          client.from('joint_saves').select('id').eq('post_id', post.id).eq('user_id', me.id).maybeSingle(),
          client.from('joint_follows').select('follower_id', { count: 'exact', head: true }).eq('followed_user_id', profile.id),
          client.from('joint_follows').select('follower_id').eq('follower_id', me.id).eq('followed_user_id', profile.id).maybeSingle(),
          client.from('joint_post_views').select('user_id',{count:'exact',head:true}).eq('post_id',post.id),
          client.from('joint_post_shares').select('user_id',{count:'exact',head:true}).eq('post_id',post.id)
        ]);
        likeBtn.querySelector('.action-icon').textContent = '❤️'; likeBtn.querySelector('.action-count').textContent = compact(likes.count || 0); likeBtn.title = mine.data ? 'Unlike post' : 'Like post'; likeBtn.setAttribute('aria-label', likeBtn.title);
        likeBtn.classList.toggle('selected', !!mine.data); commentBtn.querySelector('.action-count').textContent = compact(comments.count || 0); commentBtn.title = 'Show comments';
        saveBtn.querySelector('.action-count').textContent = compact(saves.count || 0); saveBtn.classList.toggle('selected', !!mySave.data); saveBtn.title = mySave.data ? 'Remove saved post' : 'Save post';
        followBtn.querySelector('.action-count').textContent = profile.id === me.id ? 'On' : (myFollow.data ? 'On' : 'Follow'); followBtn.classList.toggle('selected', !!myFollow.data); followBtn.title = myFollow.data ? 'Unfollow creator' : 'Follow creator';
        viewsBtn.querySelector('.action-count').textContent=compact(postViews.count||0);
        shareBtn.querySelector('.action-count').textContent=compact(postShares.count||0);
        requestAnimationFrame(() => window.scrollTo({ top: previousY, behavior: 'instant' }));
      }
      likeBtn.addEventListener('click', async () => {
        likeBtn.disabled = true;
        try { const { data: existing, error } = await client.from('joint_likes').select('id').eq('post_id', post.id).eq('user_id', me.id).maybeSingle(); if (error) throw error;
          const result = existing ? await client.from('joint_likes').delete().eq('id', existing.id) : await client.from('joint_likes').insert({ post_id: post.id, user_id: me.id }); if (result.error) throw result.error; if (!existing) void trackProfileBoostEvent(post.id, 'click', 'member_profile_reaction'); await refreshCounts();
        } catch (e) { alert('Could not update your like: ' + e.message); } finally { likeBtn.disabled = false; }
      });
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try { const { data: existing, error } = await client.from('joint_saves').select('id').eq('post_id', post.id).eq('user_id', me.id).maybeSingle(); if (error) throw error; const result = existing ? await client.from('joint_saves').delete().eq('id', existing.id) : await client.from('joint_saves').insert({ post_id: post.id, user_id: me.id }); if (result.error) throw result.error; await refreshCounts(); }
        catch (e) { alert('Could not update saved post: ' + e.message); } finally { saveBtn.disabled = false; }
      });
      followBtn.addEventListener('click', async () => {
        if (profile.id === me.id) return;
        followBtn.disabled = true;
        try { const { data: existing, error } = await client.from('joint_follows').select('follower_id').eq('follower_id', me.id).eq('followed_user_id', profile.id).maybeSingle(); if (error) throw error; const result = existing ? await client.from('joint_follows').delete().eq('follower_id', me.id).eq('followed_user_id', profile.id) : await client.from('joint_follows').insert({ follower_id: me.id, followed_user_id: profile.id }); if (result.error) throw result.error; await refreshCounts(); }
        catch (e) { alert('Could not update follow: ' + e.message); } finally { followBtn.disabled = false; }
      });
      async function loadComments() {
        commentList.innerHTML = '<p class="mp-muted">Loading comments…</p>';
        try {
          const { data, error } = await client.from('joint_comments').select('id,user_id,content,created_at,parent_comment_id').eq('post_id', post.id).order('created_at', { ascending: true }); if (error) throw error;
          commentList.replaceChildren();
          if (!data?.length) { const empty = document.createElement('p'); empty.className = 'mp-muted'; empty.textContent = 'No comments yet. Start the conversation.'; commentList.append(empty); return; }
          const ids = [...new Set(data.map(c => c.user_id).filter(Boolean))]; let names = {};
          if (ids.length) { const res = await client.from('joint_profiles').select('id,display_name,avatar_url').in('id', ids); if (!res.error) (res.data || []).forEach(p => names[p.id] = p); }
          const byParent = new Map(); data.forEach(c => { const key = c.parent_comment_id || null; if (!byParent.has(key)) byParent.set(key, []); byParent.get(key).push(c); }); const rankComments = list => list.sort((a,b) => ((byParent.get(b.id)||[]).length-(byParent.get(a.id)||[]).length) || ((Date.parse(b.created_at||0)||0)-(Date.parse(a.created_at||0)||0))); for (const list of byParent.values()) rankComments(list);
          const renderComment = (c, depth = 0, container = commentList) => { const person = names[c.user_id] || {}; const display = person.display_name || 'JOINT member'; const item = document.createElement('div'); item.className = 'mp-comment'; item.style.cssText = `box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin:0;background:${depth===0?'#f7f4fc':depth===1?'#eee7fb':'#e5dcf7'};border:1px solid ${depth===0?'#eee7f5':'#d9c9f1'};border-radius:12px;padding:10px;overflow-wrap:anywhere;word-break:break-word;overflow-x:hidden`; const head = document.createElement('div'); head.style.cssText = 'display:flex;align-items:center;gap:9px'; const avatar = document.createElement('a'); avatar.href = profileUrl(c.user_id); avatar.style.cssText = 'width:34px;height:34px;flex:0 0 34px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#eee5ff;color:#5424b5;text-decoration:none;font-size:.78rem;font-weight:800'; avatar.textContent = initials(display); if (person.avatar_url) { const img = document.createElement('img'); img.src = person.avatar_url; img.alt = display + ' profile picture'; img.style.cssText = 'width:100%;height:100%;object-fit:cover'; img.onerror = () => { img.remove(); avatar.textContent = initials(display); }; avatar.textContent = ''; avatar.append(img); } const who = document.createElement('a'); who.href = profileUrl(c.user_id); who.textContent = display; who.style.cssText = 'font-weight:800;color:inherit;text-decoration:none'; head.append(avatar, who); const text = document.createElement('p'); text.textContent = c.content || ''; text.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0'; const date = document.createElement('small'); date.textContent = c.created_at ? new Date(c.created_at).toLocaleString() : ''; item.append(head, text, date); const reply = document.createElement('button'); reply.type = 'button'; reply.textContent = 'reply'; reply.style.cssText = 'border:0;background:transparent;color:#5424b5;font-weight:700;font-size:.78rem;padding:2px 0;cursor:pointer'; const replyForm = document.createElement('form'); replyForm.hidden = true; replyForm.className = 'mp-comment-form'; replyForm.style.cssText='display:flex;flex-wrap:wrap;gap:7px;width:100%;max-width:100%;min-width:0;box-sizing:border-box'; const replyInput = document.createElement('input'); replyInput.type = 'text'; replyInput.maxLength = 1000; replyInput.required = true; replyInput.placeholder = 'Reply to ' + display + '…'; replyInput.style.cssText='flex:1 1 150px;min-width:0;max-width:100%;box-sizing:border-box'; const replySend = document.createElement('button'); replySend.type = 'submit'; replySend.textContent = 'Reply'; replyForm.append(replyInput, replySend); reply.onclick = () => { replyForm.hidden = !replyForm.hidden; if (!replyForm.hidden) replyInput.focus(); }; replyForm.addEventListener('submit', async event => { event.preventDefault(); const content = replyInput.value.trim(); if (!content) return; replySend.disabled = true; try { const { error } = await client.from('joint_comments').insert({ post_id: post.id, user_id: me.id, content, parent_comment_id: c.id }); if (error) throw error; await loadComments(); await refreshCounts(); } catch (e) { alert('Could not publish your reply: ' + e.message); } finally { replySend.disabled = false; } }); item.append(reply, replyForm); container.append(item); const children = byParent.get(c.id) || []; if (!children.length) return; const replyArea = document.createElement('div'); replyArea.style.cssText = `display:grid;gap:7px;margin:5px 0 0;padding:0 0 0 7px;border-left:3px solid ${depth===0?'#d7c4fb':'#bda5e9'};width:100%;max-width:100%;min-width:0;max-height:135px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;box-sizing:border-box`; item.append(replyArea); let visible = 0; const more = document.createElement('button'); more.type='button'; more.textContent='View replies ('+children.length+')'; more.style.cssText='justify-self:start;border:0;border-radius:999px;background:#eee5ff;color:#5424b5;padding:5px 10px;font-size:.82rem;font-weight:800;cursor:pointer'; const showNext=()=>{if(visible>=children.length){replyArea.innerHTML='';visible=0;more.textContent='View replies ('+children.length+')';return;}children.slice(visible,visible+5).forEach(child=>renderComment(child,depth+1,replyArea));visible=Math.min(visible+5,children.length);more.textContent=visible<children.length?'View more replies ('+(children.length-visible)+' remaining)':'^';};more.addEventListener('click',showNext);item.append(more); };
          (byParent.get(null) || []).forEach(c => renderComment(c, 0, commentList));
        } catch (e) { commentList.innerHTML = ''; const msg = document.createElement('p'); msg.className = 'mp-muted'; msg.textContent = 'Comments could not be loaded: ' + e.message; commentList.append(msg); }
      }
      commentBtn.addEventListener('click', async () => { commentPanel.hidden = !commentPanel.hidden; if (!commentPanel.hidden) { await loadComments(); input.focus(); } });
      commentForm.addEventListener('submit', async event => { event.preventDefault(); const content = input.value.trim(); if (!content) return; send.disabled = true;
        try { const { error } = await client.from('joint_comments').insert({ post_id: post.id, user_id: me.id, content, parent_comment_id: null }); if (error) throw error; input.value = ''; await loadComments(); await refreshCounts(); }
        catch (e) { alert('Could not publish your comment: ' + e.message); } finally { send.disabled = false; }
      });
      shareBtn.addEventListener('click', async () => { const url = new URL(profileUrl(profile.id), location.href); url.searchParams.set('post', post.id); try { if (navigator.share) await navigator.share({ title: 'JOINT post', text: (profile.display_name || 'JOINT member') + ' on JOINT', url: url.href }); else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url.href); alert('Post link copied.'); } else prompt('Copy this post link:', url.href); const {error}=await client.from('joint_post_shares').insert({post_id:post.id,user_id:me.id,share_method:'profile'});if(error&&error.code!=='23505')console.warn('Profile share count was not recorded:',error.message);await refreshCounts(); } catch (e) { if (e.name !== 'AbortError') alert('Could not share this post.'); } });
      await refreshCounts().catch(e => console.warn('Post interactions unavailable:', e));
    }
  }
  load();
})();
