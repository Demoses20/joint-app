/* JOINT meetings backend. Uses the existing Supabase schema: room_type, invite_code, tools. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const params = new URLSearchParams(location.search);
  const requestedMeetingId = params.get('meeting');
  let db, user, currentMeeting, profileCache = [], invitedMemberIds = new Set();
  const dateFmt = value => value ? new Date(value).toLocaleString() : 'Starts when the host begins';
  const profileHref = id => 'member-profile.html?id=' + encodeURIComponent(id || '');
  const initials = name => String(name || 'J').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase() || 'J';
  const hostBadge = (id, profile={}) => { const name=profile.name||profile.display_name||profile.username||'JOINT member'; const avatar=profile.avatar||profile.avatar_url||profile.photo_url||''; return `<a class="meeting-host-avatar" href="${profileHref(id)}" title="View ${esc(name)} profile" aria-label="View ${esc(name)} profile">${avatar?`<img src="${esc(avatar)}" alt="${esc(name)} profile picture" loading="lazy">`:`<span>${esc(initials(name))}</span>`}</a>`; };
  async function bannerHref(path) {
    if (!path) return '';
    try { const r = await db.storage.from('joint-meeting-media').createSignedUrl(path, 3600); return r.data?.signedUrl || ''; }
    catch (_) { return ''; }
  }
  const show = (target, message, isError = false) => {
    if (!target) return;
    target.hidden = false;
    target.style.display = 'block';
    target.textContent = message;
    target.style.color = isError ? '#a52834' : '';
  };
  const friendlyError = error => {
    const message = error?.message || error?.details || String(error || 'Unknown error');
    if (/row-level security|permission denied|not allowed/i.test(message)) return 'Supabase blocked this action. Check the RLS policies for joint_meetings and your signed-in account.';
    if (/column .* does not exist|could not find the .* column/i.test(message)) return 'The database columns do not match the meeting code: ' + message;
    return message;
  };

  async function ensureSupabaseConnection() {
    // Use the shared client if it is already available.
    if (window.jointSupabaseConnection) return await window.jointSupabaseConnection;

    // Load supabase.js explicitly and wait for its load event before checking
    // the connection. This avoids racing navigation.js on mobile browsers.
    const existing = [...document.scripts].find(script => {
      try { return new URL(script.src, location.href).pathname.endsWith('/supabase.js'); }
      catch (_) { return false; }
    });

    if (existing && !existing.dataset.jointLoadFailed) {
      await new Promise((resolve, reject) => {
        if (window.jointSupabaseConnection) return resolve();
        let settled = false;
        const finish = (fn, value) => {
          if (settled) return;
          settled = true;
          clearInterval(check);
          clearTimeout(timeout);
          fn(value);
        };
        const check = setInterval(() => {
          if (window.jointSupabaseConnection) finish(resolve);
        }, 50);
        const timeout = setTimeout(() => finish(reject, new Error('supabase.js loaded, but it did not create the JOINT Supabase connection. Check the contents of supabase.js.')), 10000);
        existing.addEventListener('error', () => finish(reject, new Error('The supabase.js file failed to load.')), { once: true });
      });
    } else {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './supabase.js?v=joint-meeting-fix-2';
        script.async = true;
        const timeout = setTimeout(() => reject(new Error('Timed out loading supabase.js. Confirm that supabase.js exists in the repository root beside meeting-backend.js.')), 15000);
        script.onload = () => {
          clearTimeout(timeout);
          if (window.jointSupabaseConnection) resolve();
          else reject(new Error('supabase.js loaded but window.jointSupabaseConnection was not created. Check that the latest supabase.js is published.'));
        };
        script.onerror = () => {
          clearTimeout(timeout);
          reject(new Error('Could not load ./supabase.js. Make sure the filename is exactly supabase.js and it is in the same GitHub repository folder as meeting-backend.js.'));
        };
        document.head.appendChild(script);
      });
    }

    if (!window.jointSupabaseConnection) throw new Error('JOINT Supabase connection did not initialize.');
    return await window.jointSupabaseConnection;
  }

  async function boot() {
    try {
      db = await ensureSupabaseConnection();
      const { data, error } = await db.auth.getUser();
      if (error) throw error;
      user = data.user;
      if (!user) {
        const next = location.pathname.split('/').pop() + location.search;
        location.replace('auth.html?next=' + encodeURIComponent(next));
        return;
      }
      if ($('meeting-form')) setupHost();
      if ($('public-meetings')) await setupList();
      if ($('join-meeting-form') || $('join-quick-form')) setupJoin();
      if ($('room-title')) await setupRoom();
    } catch (error) {
      console.error('JOINT meetings initialization failed:', error);
      const target = $('meeting-success') || $('room-message') || $('public-empty') || $('join-meeting-success');
      if (target) show(target, 'Meetings could not connect to Supabase: ' + friendlyError(error), true);
      else window.jointAlert('Meetings could not connect to Supabase: ' + friendlyError(error));
    }
  }

  function setupHost() {
    const form = $('meeting-form');
    const visibilityInputs = [...document.querySelectorAll('input[name="visibility"]')];
    const toggleCode = () => {
      const selectedVisibility = document.querySelector('input[name="visibility"]:checked')?.value || 'public';
      const isPrivate = selectedVisibility === 'private';
      const codeField = $('code-field');
      const codeInput = $('meeting-code');

      // The shared stylesheet gives .field display:flex, which can override
      // the browser's default [hidden] display rule.
      if (codeField) codeField.hidden = !isPrivate;
      if (codeInput) {
        codeInput.required = isPrivate;
        codeInput.disabled = !isPrivate;
        if (!isPrivate) codeInput.value = '';
      }
    };
    visibilityInputs.forEach(input => {
      input.addEventListener('change', toggleCode);
      input.addEventListener('click', toggleCode);
    });
    toggleCode();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const title = $('meeting-title')?.value.trim();
      const visibility = document.querySelector('input[name="visibility"]:checked')?.value || 'public';
      const code = $('meeting-code')?.value.trim() || '';
      const out = $('meeting-success');
      if (!title) { $('meeting-title')?.focus(); return; }
      if (visibility === 'private' && code.length < 4) { show(out, 'Create a private invitation code with at least 4 characters.', true); $('meeting-code')?.focus(); return; }
      const dateValue = $('meeting-date')?.value;
      const scheduledAt = dateValue ? new Date(dateValue) : null;
      if (scheduledAt && Number.isNaN(scheduledAt.getTime())) { show(out, 'Please choose a valid meeting date and time.', true); return; }
      if (scheduledAt && scheduledAt.getTime() <= Date.now()) { show(out, 'Choose a future date and time, or clear the date to start the meeting now.', true); return; }
      const tools = {
        chat: !!$('tool-chat')?.checked,
        materials: !!$('tool-materials')?.checked,
        qa: !!$('tool-qa')?.checked,
        screen: !!$('tool-screen')?.checked,
        hand: !!$('tool-hand')?.checked
      };
      // These names match the actual joint_meetings columns shown in Supabase Table Editor.
      let bannerUrl = null;
      const bannerFile = $('meeting-banner')?.files?.[0];
      if (bannerFile) {
        if (!bannerFile.type.startsWith('image/') || bannerFile.size > 5 * 1024 * 1024) { show(out, 'Choose an image smaller than 5 MB.', true); return; }
        const ext = (bannerFile.name.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
        const path = `meetings/${user.id}/${crypto.randomUUID()}.${ext}`;
        const uploaded = await db.storage.from('joint-meeting-media').upload(path, bannerFile, {upsert:false, contentType:bannerFile.type});
        if (uploaded.error) { show(out, 'Banner upload failed. Run the included meeting migration and check Storage policies: ' + friendlyError(uploaded.error), true); return; }
        bannerUrl = path;
      }
      const row = {
        host_id: user.id,
        banner_url: bannerUrl,
        title,
        description: $('meeting-description')?.value.trim() || '',
        room_type: $('meeting-type')?.value || 'Video meeting',
        visibility,
        invite_code: visibility === 'private' ? code : null,
        tools,
        status: scheduledAt ? 'scheduled' : 'active',
        scheduled_at: scheduledAt ? scheduledAt.toISOString() : null,
      };
      const button = form.querySelector('[type="submit"]');
      if (button) { button.disabled = true; button.textContent = 'Creating…'; }
      show(out, 'Saving your meeting…');
      try {
        const { data: created, error } = await db.from('joint_meetings').insert(row).select('*').single();
        if (error) throw error;
        currentMeeting = created;
        // Open the room immediately; private invitation details stay host-only in the room.
        location.replace('meeting-room.html?meeting=' + encodeURIComponent(created.id));
      } catch (error) {
        console.error('Meeting insert failed:', error);
        show(out, 'Meeting was NOT created. ' + friendlyError(error), true);
      } finally {
        if (button) { button.disabled = false; button.textContent = 'Create meeting'; }
      }
    });
  }

  async function setupList() {
    const search = $('meeting-search');
    const target = $('public-meetings');
    const empty = $('public-empty');
    let hostNames = {};
    async function searchMeetings() {
      const query = (search?.value || '').trim();
      if (!query) {
        target.innerHTML = '';
        show(empty, 'Paste a public meeting invitation link to find that meeting.');
        return;
      }
      let publicMeetingId = '';
      try {
        const parsed = new URL(query, location.href);
        publicMeetingId = parsed.searchParams.get('meeting') || '';
      } catch (_) {}
      if (!publicMeetingId || !/^[0-9a-f-]{36}$/i.test(publicMeetingId)) {
        target.innerHTML = '';
        show(empty, 'Enter a valid JOINT public meeting invitation URL.');
        return;
      }
      target.innerHTML = '<p class="muted">Searching meetings…</p>';
      try {
        const { data, error } = await db.from('joint_meetings')
          .select('id,host_id,title,description,room_type,visibility,status,scheduled_at,created_at,banner_url')
          .eq('id', publicMeetingId).eq('visibility', 'public').in('status', ['scheduled','active'])
          .order('created_at', {ascending:false}).limit(1);
        if (error) throw error;
        const rows = data || [];
        const ids = [...new Set(rows.map(row => row.host_id).filter(Boolean))];
        hostNames = {};
        if (ids.length) {
          const result = await db.from('joint_profiles').select('id,display_name,username,avatar_url').in('id', ids);
          if (result.error) console.warn('Host names unavailable:', result.error.message);
          (result.data || []).forEach(profile => { hostNames[profile.id] = { name: profile.display_name || profile.username || '', avatar: profile.avatar_url || '' }; });
        }
        if (!rows.length) { target.innerHTML=''; show(empty, 'That link does not identify an available public meeting. Private meetings cannot be found here.'); return; }
        empty.hidden = true; empty.style.display = 'none';
        const cards = await Promise.all(rows.map(async row => {
          const hostProfile = hostNames[row.host_id] || {name:'JOINT member',avatar:''};
          const banner = await bannerHref(row.banner_url);
          return `<article class="meeting-card meeting-card-with-host">${hostBadge(row.host_id,hostProfile)}${banner ? `<a class="meeting-banner-link" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}" aria-label="View ${esc(row.title)}"><img class="meeting-card-banner" src="${esc(banner)}" alt="${esc(row.title)} meeting banner" loading="lazy"></a>` : ''}<span class="meeting-label">${row.status === 'active' ? 'Active' : 'Scheduled'}</span><h3>${esc(row.title)}</h3><p>${esc(row.description || '')}</p><p class="muted">Host: <a class="meeting-profile-link" href="${profileHref(row.host_id)}">${esc(hostProfile.name || 'JOINT member')}</a><br>${esc(row.room_type || 'Meeting')} · ${esc(dateFmt(row.scheduled_at))}</p><div class="meeting-actions"><a class="btn" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}">${row.status === 'active' ? 'Join meeting' : 'View meeting'}</a></div></article>`;
        }));
        target.innerHTML = cards.join('');
      } catch (error) {
        console.error('Public meeting search failed:', error);
        target.innerHTML = '';
        show(empty, 'Could not search meetings. ' + friendlyError(error), true);
      }
    }
    $('meeting-search-form')?.addEventListener('submit', event => { event.preventDefault(); searchMeetings(); });
    search?.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); searchMeetings(); } });
    await Promise.all([renderMyMeetings(), renderInvitedMeetings(), renderJoinedMeetings()]);
  }

  async function renderMeetingCards(targetId, emptyId, rows, emptyText, actionText='Open meeting') {
    const target=$(targetId), empty=$(emptyId);
    if (!target) return;
    if (!rows.length) { target.innerHTML=''; if(empty){empty.hidden=false;empty.style.display='block';empty.textContent=emptyText;} return; }
    if(empty){empty.hidden=true;empty.style.display='none';}
    const hostIds=[...new Set(rows.map(row=>row.host_id).filter(Boolean))];
    const hostProfiles={};
    if(hostIds.length){const pr=await db.from('joint_profiles').select('id,display_name,username,avatar_url').in('id',hostIds);if(pr.error)console.warn('Meeting host profiles unavailable:',pr.error.message);(pr.data||[]).forEach(p=>hostProfiles[p.id]={name:p.display_name||p.username||'',avatar:p.avatar_url||''});}
    const cards=await Promise.all(rows.map(async row=>{
      const banner=await bannerHref(row.banner_url),hp=hostProfiles[row.host_id]||{};
      return `<article class="meeting-card meeting-card-with-host">${hostBadge(row.host_id,hp)}${banner?`<a class="meeting-banner-link" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}"><img class="meeting-card-banner" src="${esc(banner)}" alt="${esc(row.title||'Meeting')} banner" loading="lazy"></a>`:''}<span class="meeting-label">${row.status==='active'?'Active':row.status==='scheduled'?'Scheduled':row.status==='ended'?'Ended':'Cancelled'}</span><h3>${esc(row.title||'Meeting')}</h3><p>${esc(row.description||'')}</p><p class="muted">${esc(row.room_type||'Meeting')} · ${esc(dateFmt(row.scheduled_at))}</p><div class="meeting-actions"><a class="btn" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}">${actionText}</a></div></article>`;
    }));
    target.innerHTML=cards.join('');
  }

  async function renderInvitedMeetings() {
    try {
      // Only invitations that the member has not accepted belong in this list.
      const {data:invites,error}=await db.from('joint_meeting_invitations').select('meeting_id,status').eq('invitee_id',user.id).eq('status','pending').limit(100);
      if(error) throw error;
      const ids=[...new Set((invites||[]).map(x=>x.meeting_id).filter(Boolean))];
      if(!ids.length){await renderMeetingCards('invited-meetings','invited-empty',[],'No meeting invitations yet.');return;}
      const {data:rows,error:meetingError}=await db.from('joint_meetings').select('id,host_id,title,description,room_type,status,scheduled_at,banner_url').in('id',ids).in('status',['scheduled','active']);
      if(meetingError) throw meetingError;
      const target = $('invited-meetings'), empty = $('invited-empty');
      const activeRows = rows || [];
      if (!activeRows.length) { await renderMeetingCards('invited-meetings','invited-empty',[],'No active or scheduled invitations.'); return; }
      if (empty) { empty.hidden = true; empty.style.display = 'none'; }
      const hostIds = [...new Set(activeRows.map(r => r.host_id).filter(Boolean))];
      const profiles = {};
      if (hostIds.length) {
        const result = await db.from('joint_profiles').select('id,display_name,username,avatar_url').in('id', hostIds);
        (result.data || []).forEach(p => profiles[p.id] = {name:p.display_name || p.username || 'JOINT member', avatar:p.avatar_url || ''});
      }
      const cards = await Promise.all(activeRows.map(async row => {
        const banner = await bannerHref(row.banner_url), hp = profiles[row.host_id] || {};
        return `<article class="meeting-card meeting-card-with-host">${hostBadge(row.host_id,hp)}${banner ? `<img class="meeting-card-banner" src="${esc(banner)}" alt="${esc(row.title || 'Meeting')} banner" loading="lazy">` : ''}<span class="meeting-label">Invitation</span><h3>${esc(row.title || 'Meeting')}</h3><p>${esc(row.description || '')}</p><p class="muted">${esc(row.room_type || 'Meeting')} · ${esc(dateFmt(row.scheduled_at))}</p><div class="meeting-actions"><a class="btn" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}">Join invitation</a><button type="button" class="btn secondary" data-reject-meeting-invite="${esc(row.id)}">Reject / delete invitation</button></div></article>`;
      }));
      target.innerHTML = cards.join('');
      target.querySelectorAll('[data-reject-meeting-invite]').forEach(button => button.addEventListener('click', async () => {
        const meetingId = button.dataset.rejectMeetingInvite;
        if (!(await window.jointConfirm('Reject and remove this meeting invitation?'))) return;
        button.disabled = true;
        try {
          const rejected = await db.from('joint_meeting_invitations')
            .update({status:'rejected'}).eq('meeting_id', meetingId).eq('invitee_id', user.id)
            .select('meeting_id').maybeSingle();
          if (rejected.error || !rejected.data) {
            const removed = await db.from('joint_meeting_invitations')
              .delete().eq('meeting_id', meetingId).eq('invitee_id', user.id)
              .select('meeting_id').maybeSingle();
            if (removed.error) throw removed.error;
          }
          const stillListed = await db.from('joint_meeting_invitations')
            .select('meeting_id,status').eq('meeting_id', meetingId).eq('invitee_id', user.id)
            .in('status',['pending','accepted']).maybeSingle();
          if (stillListed.error) throw stillListed.error;
          if (stillListed.data) throw new Error('Your account does not have permission to reject this invitation. Check the meeting invitation table policies.');
          await renderInvitedMeetings();
        } catch (error) {
          console.error('Could not reject meeting invitation:', error);
          window.jointAlert('Could not remove this invitation: ' + friendlyError(error));
          button.disabled = false;
        }
      }));
    } catch(error){console.error('Invited meetings failed:',error);show($('invited-empty'),'Invitations could not load. '+friendlyError(error),true);}
  }

  async function renderJoinedMeetings() {
    try {
      const {data:parts,error}=await db.from('joint_meeting_participants')
        .select('meeting_id,joined_at,left_at').eq('user_id',user.id)
        .order('joined_at',{ascending:false}).limit(100);
      if(error) throw error;
      const ids=[...new Set((parts||[]).map(x=>x.meeting_id).filter(Boolean))];
      if(!ids.length){await renderMeetingCards('joined-meetings','joined-empty',[],'Meetings you join will appear here.');return;}
      const {data:rows,error:meetingError}=await db.from('joint_meetings')
        .select('id,host_id,title,description,room_type,status,scheduled_at,banner_url')
        .in('id',ids).in('status',['scheduled','active','ended']);
      if(meetingError) throw meetingError;
      // Pending invitations are not joined meetings.
      const {data:pendingInvites,error:pendingError}=await db.from('joint_meeting_invitations')
        .select('meeting_id').eq('invitee_id',user.id).eq('status','pending');
      if(pendingError) throw pendingError;
      const pendingIds=new Set((pendingInvites||[]).map(x=>x.meeting_id));
      const joinedRows=(rows||[]).filter(row=>!pendingIds.has(row.id));
      const order=new Map(ids.map((id,i)=>[id,i]));
      joinedRows.sort((a,b)=>(order.get(a.id)??999)-(order.get(b.id)??999));

      const target=$('joined-meetings'), empty=$('joined-empty');
      if(!target) return;
      if(!joinedRows.length){
        await renderMeetingCards('joined-meetings','joined-empty',[],'Meetings you join will appear here.');
        return;
      }
      if(empty){empty.hidden=true;empty.style.display='none';}
      const hostIds=[...new Set(joinedRows.map(row=>row.host_id).filter(Boolean))];
      const hostProfiles={};
      if(hostIds.length){
        const pr=await db.from('joint_profiles').select('id,display_name,username,avatar_url').in('id',hostIds);
        if(pr.error) console.warn('Meeting host profiles unavailable:',pr.error.message);
        (pr.data||[]).forEach(p=>hostProfiles[p.id]={name:p.display_name||p.username||'',avatar:p.avatar_url||''});
      }
      const cards=await Promise.all(joinedRows.map(async row=>{
        const banner=await bannerHref(row.banner_url),hp=hostProfiles[row.host_id]||{};
        return `<article class="meeting-card meeting-card-with-host">
          <div class="joined-card-menu">
            <button type="button" class="joined-card-menu-trigger" aria-label="Meeting options" aria-expanded="false" aria-haspopup="true" data-joined-menu="${esc(row.id)}">...</button>
            <div class="joined-card-menu-popover" hidden data-joined-menu-popover="${esc(row.id)}">
              <button type="button" class="joined-card-menu-item" data-leave-delete-meeting="${esc(row.id)}">Leave and delete</button>
            </div>
          </div>
          ${hostBadge(row.host_id,hp)}
          ${banner?`<a class="meeting-banner-link" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}"><img class="meeting-card-banner" src="${esc(banner)}" alt="${esc(row.title||'Meeting')} banner" loading="lazy"></a>`:''}
          <span class="meeting-label">${row.status==='active'?'Active':row.status==='scheduled'?'Scheduled':row.status==='ended'?'Ended':'Cancelled'}</span>
          <h3>${esc(row.title||'Meeting')}</h3><p>${esc(row.description||'')}</p>
          <p class="muted">${esc(row.room_type||'Meeting')} · ${esc(dateFmt(row.scheduled_at))}</p>
          <div class="meeting-actions"><a class="btn" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}">Return to meeting</a></div>
        </article>`;
      }));
      target.innerHTML=cards.join('');

      target.querySelectorAll('[data-joined-menu]').forEach(button=>button.addEventListener('click',()=>{
        const meetingId=button.dataset.joinedMenu;
        const popover=target.querySelector(`[data-joined-menu-popover="${meetingId}"]`);
        const shouldOpen=popover?.hidden;
        target.querySelectorAll('.joined-card-menu-popover').forEach(menu=>menu.hidden=true);
        target.querySelectorAll('[data-joined-menu]').forEach(trigger=>trigger.setAttribute('aria-expanded','false'));
        if(popover){popover.hidden=!shouldOpen;button.setAttribute('aria-expanded',String(!!shouldOpen));}
      }));

      target.querySelectorAll('[data-leave-delete-meeting]').forEach(button=>button.addEventListener('click',async()=>{
        const meetingId=button.dataset.leaveDeleteMeeting;
        if(!(await window.jointConfirm('Leave and remove this meeting from your Joined meetings? The meeting will remain available to other members.'))) return;
        button.disabled=true;
        try{
          // Delete only this member's participant row; never delete the shared meeting.
          const removed=await db.from('joint_meeting_participants').delete()
            .eq('meeting_id',meetingId).eq('user_id',user.id)
            .select('meeting_id').maybeSingle();
          if(removed.error) throw removed.error;
          if(!removed.data) throw new Error('The meeting could not be removed from your account. Please check your participant-record permissions.');
          await renderJoinedMeetings();
        }catch(error){
          console.error('Could not remove joined meeting:',error);
          window.jointAlert('Could not leave and delete this meeting: '+friendlyError(error));
          button.disabled=false;
        }
      }));
    } catch(error){
      console.error('Joined meetings failed:',error);
      show($('joined-empty'),'Joined meetings could not load. '+friendlyError(error),true);
    }
  }

  async function renderMyMeetings() {
    const target = $('active-meetings');
    if (!target) return;
    const empty = $('active-empty');
    try {
      const { data, error } = await db.from('joint_meetings')
        .select('id,host_id,title,description,room_type,status,scheduled_at,visibility,created_at,banner_url')
        .eq('host_id', user.id).order('created_at', {ascending:false}).limit(100);
      if (error) throw error;
      const rows = data || [];
      const ownProfileResult=await db.from('joint_profiles').select('display_name,username,avatar_url').eq('id',user.id).maybeSingle();
      const ownHostProfile={name:ownProfileResult.data?.display_name||ownProfileResult.data?.username||'You',avatar:ownProfileResult.data?.avatar_url||''};
      target.innerHTML = (await Promise.all(rows.map(async row => { const banner = await bannerHref(row.banner_url); return `<article class="meeting-card meeting-card-with-host">${hostBadge(row.host_id,ownHostProfile)}${banner ? `<a class="meeting-banner-link" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}" aria-label="Open ${esc(row.title)}"><img class="meeting-card-banner" src="${esc(banner)}" alt="${esc(row.title)} meeting banner" loading="lazy"></a>` : ''}<span class="meeting-label">${row.status === 'active' ? 'Active' : row.status === 'scheduled' ? 'Scheduled' : row.status === 'ended' ? 'Ended' : 'Cancelled'}</span><h3>${esc(row.title)}</h3><p>${esc(row.description || '')}</p><p class="muted">${esc(row.room_type || 'Meeting')} · ${esc(dateFmt(row.scheduled_at))} · ${esc(row.visibility)}</p><div class="meeting-actions">${row.status === 'ended' || row.status === 'cancelled' ? '' : `<a class="btn" href="meeting-room.html?meeting=${encodeURIComponent(row.id)}">Open</a>`}<button type="button" class="btn secondary" data-delete-meeting="${esc(row.id)}">Delete</button></div></article>`; }))).join('');
      target.querySelectorAll('[data-delete-meeting]').forEach(button => button.addEventListener('click', async () => { if (!(await window.jointConfirm('Permanently delete this meeting? This cannot be undone.'))) return; button.disabled = true; const result = await db.from('joint_meetings').delete().eq('id', button.dataset.deleteMeeting).eq('host_id', user.id); if (result.error) { window.jointAlert('Could not delete meeting: ' + friendlyError(result.error)); button.disabled = false; return; } await renderMyMeetings(); }));
      if (empty) { empty.hidden = rows.length > 0; empty.style.display = rows.length ? 'none' : 'block'; empty.textContent = 'You have no hosted meetings yet.'; }
    } catch (error) { console.error('Your meetings could not load:', error); target.innerHTML = ''; show(empty, 'Your meetings could not load. ' + friendlyError(error), true); }
  }

  function setupJoin() {
    async function findMeeting(rawValue) {
      const raw = (rawValue || '').trim();
      if (!raw) return;
      let candidate = raw;
      let suppliedCode = '';
      let isMeetingLink = false;
      try {
        const url = new URL(raw, location.href);
        if (url.searchParams.has('meeting')) {
          candidate = url.searchParams.get('meeting') || raw;
          // Never trust a code embedded in a shared URL. A private meeting
          // link must lead to the explicit code gate in the meeting room.
          isMeetingLink = true;
        }
      } catch (_) {}
      let row = null;
      if (isMeetingLink || /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(candidate)) {
        const lookup = await db.rpc('joint_enter_meeting', { p_meeting_id: candidate, p_invite_code: '' });
        if (lookup.error) throw lookup.error;
        row = lookup.data;
        if (typeof row === 'string') { try { row = JSON.parse(row); } catch (_) {} }
        if (row?.meeting) row = row.meeting;
      }
      if (!row) throw new Error('No public meeting matched that invitation link.');
      if (row.visibility !== 'public') throw new Error('This search accepts public meeting links only. Open your private invitation and verify its code inside the meeting room.');
      if (['ended','cancelled'].includes(row.status)) throw new Error('This meeting has ended or was cancelled.');
      const query = new URLSearchParams({ meeting: row.id });
      // Do not carry a code in a URL. A link-only entry always opens the
      // in-room code form; a code typed directly above is accepted once.
      location.href = 'meeting-room.html?' + query.toString();
    }
    const attach = (form, input) => form?.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      const target = $('join-meeting-success');
      if (button) { button.disabled = true; button.textContent = 'Checking…'; }
      try { await findMeeting($(input)?.value); }
      catch (error) { console.error('Meeting join lookup failed:', error); if (target) show(target, friendlyError(error), true); else window.jointAlert(friendlyError(error)); }
      finally { if (button) { button.disabled = false; button.textContent = form.id === 'join-quick-form' ? 'Continue' : 'Find meeting'; } }
    });
    attach($('join-quick-form'), 'join-value');
    attach($('join-meeting-form'), 'meeting-code');
    if (requestedMeetingId && $('join-meeting-success')) findMeeting(requestedMeetingId).catch(error => show($('join-meeting-success'), friendlyError(error), true));
  }

  async function setupRoom() {
    const title = $('room-title');
    if (!requestedMeetingId) { show(title, 'Meeting link is missing.', true); show($('room-subtitle'), 'Return to Meetings and open a meeting link.'); return; }
    const cachedCode = localStorage.getItem('joint-private-meeting-code:' + user.id + ':' + requestedMeetingId) || '';
    const accessResult = await db.rpc('joint_enter_meeting', { p_meeting_id: requestedMeetingId, p_invite_code: cachedCode });
    if (accessResult.error || !accessResult.data) { console.error('Meeting room lookup failed:', accessResult.error); show(title, 'Meeting unavailable', true); show($('room-subtitle'), accessResult.error ? friendlyError(accessResult.error) : 'This meeting was not found or your account does not have access.'); return; }
    let row = accessResult.data;
    if (typeof row === 'string') { try { row = JSON.parse(row); } catch (_) {} }
    const isHost = row.host_id === user.id;
    if (row.code_required && !isHost) {
      const gate = $('room-message');
      if (gate) {
        gate.hidden = false; gate.style.display = 'block'; gate.style.color = '#a52834';
        gate.innerHTML = '<strong>This is a private meeting.</strong><p>Enter the invitation code supplied by the host to continue. Being invited does not replace the code.</p><form id="private-meeting-code-form" class="inline-join"><input id="private-meeting-code-input" type="password" autocomplete="off" placeholder="Private meeting code" required aria-label="Private meeting code"><button type="submit">Verify code</button></form><p id="private-meeting-code-error" role="alert"></p>';
        $('private-meeting-code-form')?.addEventListener('submit', async event => {
          event.preventDefault(); const button = event.currentTarget.querySelector('button'); if (button) button.disabled = true;
          const entered = $('private-meeting-code-input')?.value.trim() || '';
          try {
            const verified = await db.rpc('joint_enter_meeting', { p_meeting_id: requestedMeetingId, p_invite_code: entered });
            if (verified.error || !verified.data || verified.data.code_required) throw verified.error || new Error('That invitation code is incorrect.');
            localStorage.setItem('joint-private-meeting-code:' + user.id + ':' + requestedMeetingId, entered);
            const next = new URL(location.href); next.searchParams.delete('code'); location.replace(next.toString());
          } catch (e) { show($('private-meeting-code-error'), e.message || 'That invitation code is incorrect. Please check with the host.', true); if (button) button.disabled = false; }
        });
      }
      if (title) title.textContent = row.title || 'Private meeting';
      if ($('room-subtitle')) $('room-subtitle').textContent = 'Code required';
      return;
    }
    if (row.meeting) row = row.meeting;

    // Opening an invitation and successfully passing any private-meeting code check
    // is the member's acceptance action. Update only that member's own pending row.
    if (!isHost) {
      const ownInvite = await db.from('joint_meeting_invitations')
        .select('id,status')
        .eq('meeting_id', row.id)
        .eq('invitee_id', user.id)
        .in('status', ['pending','accepted'])
        .maybeSingle();
      if (ownInvite.error) {
        console.error('Could not verify this member invitation:', ownInvite.error);
        show($('room-message'), 'Could not verify your meeting invitation. Please return to Meetings and try again.', true);
        return;
      }
      if (ownInvite.data?.status === 'pending') {
        const accepted = await db.from('joint_meeting_invitations')
          .update({status:'accepted', responded_at:new Date().toISOString()})
          .eq('id', ownInvite.data.id)
          .eq('invitee_id', user.id)
          .eq('status', 'pending')
          .select('id')
          .maybeSingle();
        if (accepted.error || !accepted.data) {
          console.error('Could not accept meeting invitation:', accepted.error);
          show($('room-message'), 'You could not be added to Joined meetings because your invitation acceptance was not saved. Please try again.', true);
          return;
        }
      }
    }

    currentMeeting = row;
    title.textContent = row.title || 'Meeting room';
    $('room-subtitle').textContent = row.status === 'active' ? 'Active meeting' : row.status === 'scheduled' ? 'Scheduled meeting' : row.status === 'ended' ? 'Meeting ended' : 'Meeting cancelled';
    $('stage-title').textContent = row.title || 'Meeting stage';
    $('stage-description').textContent = row.status === 'active' ? 'Meeting details are connected. Live audio/video requires a meeting provider.' : 'Meeting details are ready.';
    $('room-details').textContent = [row.description, row.room_type || 'Meeting', row.visibility, dateFmt(row.scheduled_at)].filter(Boolean).join(' · ');
    if (isHost) {
      if ($('host-controls')) $('host-controls').hidden = false;
      const inviteDetails=$('host-invitation-details');
      if(inviteDetails){inviteDetails.hidden=false;const meetingLink=new URL('meeting-room.html?meeting='+encodeURIComponent(row.id),location.href).href;const linkInput=$('host-meeting-link');if(linkInput)linkInput.value=meetingLink;const codeWrap=$('host-meeting-code-wrap');if(codeWrap)codeWrap.hidden=row.visibility!=='private';const codeInput=$('host-meeting-code');if(codeInput)codeInput.value=row.visibility==='private'?(row.invite_code||''):'';const copyLink=$('copy-host-meeting-link');if(copyLink)copyLink.onclick=async()=>{try{await navigator.clipboard.writeText(meetingLink);show($('host-invitation-status'),'Meeting link copied.');}catch(_){window.prompt('Copy meeting link',meetingLink);}};const copyCode=$('copy-host-meeting-code');if(copyCode)copyCode.onclick=async()=>{const code=row.invite_code||'';if(!code)return;try{await navigator.clipboard.writeText(code);show($('host-invitation-status'),'Private invitation code copied.');}catch(_){window.prompt('Copy private invitation code',code);}};}
      if ($('end-delete-room')) $('end-delete-room').hidden = false;
      if ($('host-status')) $('host-status').textContent = 'You are the host.';
      await loadInviteMembers();
      if ($('end-delete-room')) $('end-delete-room').onclick = endAndDeleteMeeting;
      if (row.status === 'scheduled' && $('room-controls') && !$('start-room')) {
        const start = document.createElement('button'); start.id = 'start-room'; start.type = 'button'; start.textContent = 'Start meeting';
        start.onclick = async () => { start.disabled = true; const result = await db.from('joint_meetings').update({status:'active'}).eq('id', row.id).eq('host_id', user.id); if (result.error) { window.jointAlert('Could not start meeting: ' + friendlyError(result.error)); start.disabled = false; return; } location.reload(); };
        $('room-controls').appendChild(start);
      }
    }
    if (!['ended','cancelled'].includes(row.status)) {
      const participant = await db.from('joint_meeting_participants').upsert({meeting_id:row.id,user_id:user.id,joined_at:new Date().toISOString(),left_at:null},{onConflict:'meeting_id,user_id'});
      if (participant.error) console.warn('Participant record was not saved:', participant.error.message);
    }
    if ($('leave-room')) $('leave-room').onclick = async () => { await db.from('joint_meeting_participants').update({left_at:new Date().toISOString()}).eq('meeting_id',row.id).eq('user_id',user.id); location.href='meetings.html'; };
    if ($('share-room')) $('share-room').onclick = async () => { const link = location.href; try { await navigator.clipboard.writeText(link); show($('room-message'),'Meeting link copied.'); } catch (_) { window.prompt('Copy meeting link',link); } };
    document.querySelectorAll('[data-toggle]').forEach(button => button.addEventListener('click', () => { const type = button.dataset.toggle; const on = button.dataset.on !== 'true'; button.dataset.on = String(on); button.textContent = (type === 'camera' ? '📹 Camera: ' : type === 'mic' ? '🎙️ Mic: ' : '✋ Raise hand: ') + (on ? 'On' : 'Off'); }));
    if (row.tools && $('room-tools')) $('room-tools').innerHTML = Object.entries(row.tools).filter(([,enabled]) => enabled).map(([key]) => `<span class="tool-state">${esc(({chat:'Chat',materials:'Shared materials',qa:'Q&A',screen:'Screen sharing',hand:'Raise hand'})[key] || key)}</span>`).join('');
  }

  async function endAndDeleteMeeting() {
    if (!currentMeeting || !(await window.jointConfirm('End this meeting for everyone and permanently delete it? This cannot be undone.'))) return;
    const button = $('end-delete-room');
    if (button) { button.disabled = true; button.textContent = 'Ending and deleting…'; }
    try {
      if (!['ended','cancelled'].includes(currentMeeting.status)) {
        const ended = await db.from('joint_meetings')
          .update({status:'ended', ended_at:new Date().toISOString()})
          .eq('id', currentMeeting.id).eq('host_id', user.id);
        if (ended.error) throw ended.error;
      }
      const removed = await db.from('joint_meetings').delete()
        .eq('id', currentMeeting.id).eq('host_id', user.id);
      if (removed.error) throw removed.error;
      location.replace('meetings.html');
    } catch (error) {
      console.error('End/delete meeting failed:', error);
      window.jointAlert('The meeting could not be fully ended and deleted: ' + friendlyError(error));
      if (button) { button.disabled = false; button.textContent = 'End and delete meeting'; }
    }
  }
  async function loadInviteMembers() {
    const search = $('invite-search'), target = $('invite-members');
    if (!target) return;
    target.style.cssText = 'max-height:280px;overflow-y:auto;overflow-x:hidden;overscroll-behavior-y:auto;touch-action:pan-y;-webkit-overflow-scrolling:touch;padding:4px 6px 4px 0';
    try {
      const [followA,followB,convos] = await Promise.all([
        db.from('joint_follows').select('follower_id,followed_user_id').eq('follower_id',currentMeeting.host_id),
        db.from('joint_follows').select('follower_id,followed_user_id').eq('followed_user_id',currentMeeting.host_id),
        db.from('joint_conversations').select('user1_id,user2_id').or(`user1_id.eq.${currentMeeting.host_id},user2_id.eq.${currentMeeting.host_id}`)
      ]);
      if(followA.error) throw followA.error;
      if(followB.error) throw followB.error;
      if(convos.error) throw convos.error;
      const friendIds = new Set();
      (followA.data||[]).forEach(x=>friendIds.add(x.followed_user_id));
      (followB.data||[]).forEach(x=>friendIds.add(x.follower_id));
      (convos.data||[]).forEach(x=>friendIds.add(x.user1_id===currentMeeting.host_id?x.user2_id:x.user1_id));
      friendIds.delete(currentMeeting.host_id);
      if(!friendIds.size){profileCache=[];target.innerHTML='<p>No followers, following connections, or chat contacts are available to invite yet.</p>';return;}
      const {data,error}=await db.from('joint_profiles').select('id,display_name,username,avatar_url').in('id',[...friendIds]).order('display_name').limit(300);
      if(error) throw error;
      profileCache=data||[];
      const {data:existingInvites,error:inviteLoadError}=await db.from('joint_meeting_invitations').select('invitee_id,status').eq('meeting_id',currentMeeting.id);
      if(inviteLoadError) throw inviteLoadError;
      invitedMemberIds=new Set((existingInvites||[]).filter(x=>['pending','accepted'].includes(String(x.status||'').toLowerCase())).map(x=>x.invitee_id));
      const render=()=>{
        const query=(search?.value||'').trim().toLowerCase();
        const rows=profileCache.filter(p=>!query||[p.display_name,p.username].some(v=>String(v||'').toLowerCase().includes(query)));
        target.innerHTML=rows.map(p=>{const name=p.display_name||p.username||'JOINT member',avatar=p.avatar_url||'',invited=invitedMemberIds.has(p.id);return `<div class="invite-member-row"><a class="invite-member-identity" href="${profileHref(p.id)}" target="_blank" rel="noopener"><span class="invite-member-avatar">${avatar?`<img src="${esc(avatar)}" alt="${esc(name)} profile picture" loading="lazy">`:`${esc(initials(name))}`}</span><span><span class="invite-member-name">${esc(name)}</span>${p.username?`<span class="invite-member-username">@${esc(p.username)}</span>`:''}</span></a><button type="button" ${invited?`data-remove="${esc(p.id)}"`:`data-invite="${esc(p.id)}"`}>${invited?'Remove':'Invite'}</button></div>`;}).join('')||'<p>No connected members match your search.</p>';
        target.querySelectorAll('[data-invite]').forEach(button=>button.onclick=()=>inviteMember(button.dataset.invite,button));
        target.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>removeMeetingMember(button.dataset.remove,button));
      };
      search?.addEventListener('input',render);render();
    } catch(error){console.error('Invite friends load failed:',error);target.textContent='Connected members could not be loaded: '+friendlyError(error);}
  }
  async function inviteMember(profileId, button) {
    button.disabled = true;
    try {
      const { data, error } = await db.rpc('joint_host_invite_meeting_member', {
        p_meeting_id: currentMeeting.id,
        p_member_id: profileId
      });
      if (error) throw error;
      if (!data?.ok) throw new Error('The invitation could not be created.');
      invitedMemberIds.add(profileId);
      show($('invite-status'), 'Meeting invitation sent.'); 
      button.textContent = 'Remove';
      button.removeAttribute('data-invite');
      button.dataset.remove = profileId;
      button.onclick = () => removeMeetingMember(profileId, button);
    } catch (error) {
      console.error('Meeting invitation failed:', error);
      show($('invite-status'), 'Could not invite this member: ' + friendlyError(error), true);
    } finally {
      button.disabled = false;
    }
  }
  async function removeMeetingMember(profileId, button) {
    const member = profileCache.find(p => p.id === profileId);
    const memberName = member?.display_name || member?.username || 'this member';
    if (!(await window.jointConfirm(`Remove ${memberName} from this meeting? They will lose access and the meeting will disappear from their Joined meetings. You can invite them again later.`))) return;
    button.disabled = true;
    try {
      const { data, error } = await db.rpc('joint_host_remove_meeting_member', {
        p_meeting_id: currentMeeting.id,
        p_member_id: profileId
      });
      if (error) throw error;
      if (!data?.ok) throw new Error('The member could not be removed.');
      invitedMemberIds.delete(profileId);
      show($('invite-status'), `${memberName} was removed from the meeting.`);
      button.textContent = 'Invite';
      button.removeAttribute('data-remove');
      button.dataset.invite = profileId;
      button.onclick = () => inviteMember(profileId, button);
    } catch (error) {
      console.error('Meeting member removal failed:', error);
      show($('invite-status'), 'Could not remove this member: ' + friendlyError(error), true);
    } finally {
      button.disabled = false;
    }
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
