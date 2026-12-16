/* JOINT notification inbox + global unread badge. Requires the notification migration. */
(async function () {
  'use strict';
  if (window.__jointNotificationsCenterLoaded) return;
  window.__jointNotificationsCenterLoaded = true;
  const style = document.createElement('style');
  style.textContent = `
    .joint-notification-link{position:relative!important;white-space:nowrap}
    .joint-notification-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;margin-left:5px;border-radius:99px;background:#e83e69;color:#fff;font:800 11px/1 Arial,sans-serif;vertical-align:middle}
    .bottom-nav .joint-notification-badge{position:absolute;top:0;right:8%;margin:0}
    .joint-notification-row{padding:14px;border-radius:13px;background:#fff;border:1px solid #e8e2f2;margin:10px 0;overflow-wrap:anywhere;cursor:pointer}.joint-notification-row:focus-visible{outline:2px solid #6938d1;outline-offset:2px}.joint-notification-actor-name{display:inline-block;margin:0 0 8px 8px;color:#5b2ab9;font-weight:700;text-decoration:none}
    .joint-notification-row.unread{border-left:4px solid #6938d1;background:#faf7ff}
    .joint-notification-row p{margin:6px 0;color:#655f72}
    .joint-notification-row a{color:#5b2ab9;font-weight:700}
    .joint-notification-small{font-size:12px;color:#827b90}
    .joint-notification-actor{display:flex;width:42px;height:42px;border-radius:50%;overflow:hidden;align-items:center;justify-content:center;background:#f0eaff;margin-bottom:8px;text-decoration:none}
    .joint-notification-actor img{width:100%;height:100%;object-fit:cover}
  `;
    style.textContent += `.joint-notification-media{display:block;max-width:min(100%,260px);max-height:190px;object-fit:contain;border-radius:10px;margin:10px 0;background:#f2ecfa}.joint-notification-media[hidden]{display:none}.joint-notification-description{overflow-wrap:break-word;word-break:normal}`;
  document.head.appendChild(style);
  const clientPromise = window.jointSupabaseConnection;
  if (!clientPromise) return;
  let client, user, inboxEnabled = true;
  try {
    client = await clientPromise;
    const result = await client.auth.getUser();
    if (result.error || !result.data.user) return;
    user = result.data.user;
    const { data: prefs } = await client.from('joint_notification_preferences')
      .select('inbox_enabled').eq('user_id', user.id).maybeSingle();
    if (prefs && prefs.inbox_enabled === false) inboxEnabled = false;
  } catch (_) { return; }

  const notificationLinks = Array.from(document.querySelectorAll('a[href]')).filter(a => {
    const href = (a.getAttribute('href') || '').split(/[?#]/)[0];
    return href === 'notifications.html' || href.endsWith('/notifications.html');
  });
  // Notifications belong in the main navigation, never as a separate header action/box.
  const mainNav = document.querySelector('.main-nav');
  if (mainNav && !notificationLinks.some(a => a.closest('.main-nav'))) {
    const link = document.createElement('a');
    link.href = 'notifications.html';
    link.textContent = 'Notifications';
    link.setAttribute('aria-label', 'Open notifications');
    mainNav.appendChild(link);
    notificationLinks.push(link);
  }
  notificationLinks.forEach(a => {
    a.classList.add('joint-notification-link');
    if (a.closest('.main-nav') && location.pathname.split('/').pop() === 'notifications.html') a.classList.add('active');
  });

  const settingsList = document.getElementById('settings-notification-list');
  const unreadNode = document.getElementById('settings-unread-count');
  const refreshBtn = document.getElementById('settings-refresh-notifications');
  const markBtn = document.getElementById('settings-mark-all-read');
  const centerList = document.getElementById('joint-notifications-list');
  const centerUnread = document.getElementById('joint-notifications-unread');

  function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
  function timeLabel(value) { try { return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)); } catch (_) { return ''; } }
  function badgeCount(count) {
    notificationLinks.forEach(a => {
      let badge = a.querySelector('.joint-notification-badge');
      if (count > 0) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'joint-notification-badge'; a.appendChild(badge); }
        badge.textContent = count > 99 ? '99+' : String(count);
        badge.setAttribute('aria-label', `${count} unread notifications`);
      } else if (badge) badge.remove();
    });
    if (unreadNode) unreadNode.textContent = `${count} unread`;
    if (centerUnread) centerUnread.textContent = `${count} unread`;
  }
  function notificationTarget(n, actorId) {
    const metadata = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
    const entityType = String(n.entity_type || metadata.entity_type || '').toLowerCase();
    const entityId = n.entity_id || metadata.entity_id || metadata.post_id || metadata.novus_post_id ||
      metadata.novus_content_id || metadata.content_post_id || metadata.feed_post_id ||
      metadata.message_id || metadata.course_id || metadata.class_id ||
      metadata.lesson_id || metadata.meeting_id || metadata.conversation_id;
    const type = String(n.event_type || n.notification_type || '').toLowerCase();
    const conversationId = metadata.conversation_id || metadata.chat_conversation_id || metadata.conversationId;
    const postId = metadata.post_id || metadata.novus_post_id || metadata.novus_content_id ||
      metadata.content_post_id || metadata.feed_post_id ||
      ((entityType === 'post' || /post/.test(type)) ? entityId : null);
    if (postId) return `index.html?post=${encodeURIComponent(postId)}`;
    const explicit = n.target_url || metadata.target_url || metadata.url || metadata.href;
    if (explicit) {
      try {
        const parsed = new URL(String(explicit), location.href);
        if (parsed.origin === location.origin && /^https?:$/.test(parsed.protocol)) return parsed.href;
      } catch (_) {}
    }
    const meetingId = metadata.meeting_id || (entityType === 'meeting' ? entityId : null);
    const courseId = metadata.course_id || metadata.class_id || metadata.lesson_id ||
      ((/course|class|lesson|assignment|quiz/.test(type) || ['course','class','lesson'].includes(entityType)) ? entityId : null);
    if ((entityType === 'post' || metadata.post_id || metadata.novus_post_id || /post|comment|like|reaction|share|mention/.test(type)) && postId) {
      return `index.html?post=${encodeURIComponent(postId)}`;
    }
    if ((entityType === 'message' || /message|chat/.test(type)) && (conversationId || entityId)) {
      return `conversation.html?id=${encodeURIComponent(conversationId || entityId)}`;
    }
    if ((entityType === 'meeting' || /meeting/.test(type)) && meetingId) {
      return `meeting-room.html?id=${encodeURIComponent(meetingId)}`;
    }
    if (courseId) {
      return `class-details.html?id=${encodeURIComponent(courseId)}`;
    }
    if (/host.*approv|approv.*host|organization.*approv|personal.*approv/.test(type)) {
      return 'host-dashboard.html';
    }
    if (/follow/.test(type) && actorId) return `member-profile.html?id=${encodeURIComponent(actorId)}`;
    return 'notifications.html';
  }
  function safeMediaUrl(value) {
    try { const url = new URL(String(value || ''), location.href); return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''; } catch (_) { return ''; }
  }
  function notificationMedia(n) {
    const meta = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
    const post = n._novusPost && typeof n._novusPost === 'object' ? n._novusPost : {};
    const isNovusPost = !!(n._novusPostId || String(n.entity_type || '').toLowerCase() === 'post' || meta.post_id);
    const raw = String(n.body || '').replace(/course earnings after joint commission/ig, 'Novus earnings after JOINT commission');
    const stickerPrefix = 'JOINT_CHAT_STICKER::';
    let sticker = {};
    if (raw.includes(stickerPrefix)) {
      try { sticker = JSON.parse(raw.slice(raw.indexOf(stickerPrefix) + stickerPrefix.length)); } catch (_) {}
    }
    const nested = [meta.attachment, meta.media, meta.file].find(v => v && typeof v === 'object') || {};
    const postMedia = n._novusPostMedia && typeof n._novusPostMedia === 'object' ? n._novusPostMedia : {};
    const details = isNovusPost ? {...meta, ...post, ...postMedia} : {...meta, ...nested, ...sticker};
    const type = String(details.media_type || details.message_type || details.attachment_type || details.mime_type || details.content_type || details.type || '').toLowerCase();
    const possible = details.url || details.media_url || details.image_url || details.sticker_url || details.video_url || details.attachment_url || details.file_url || details.thumbnail_url || details.preview_url || '';
    const url = safeMediaUrl(n._novusPostMediaUrl || possible);
    const bodyUrl = raw.match(/https?:\/\/[^\s"'<>]+/i)?.[0] || '';
    const candidate = url || safeMediaUrl(bodyUrl);
    const isSticker = !isNovusPost && (raw.includes(stickerPrefix) || /sticker/.test(type + ' ' + raw.slice(0,60)));
    const isVideo = /video|\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(type + ' ' + candidate + ' ' + raw.slice(0,120));
    const isImage = /image|photo|picture|\.(png|jpe?g|gif|webp|avif)(?:[?#]|$)/i.test(type + ' ' + candidate + ' ' + raw.slice(0,120));
    const isAudio = /audio|voice note|\.(mp3|m4a|ogg|wav)(?:[?#]|$)/i.test(type + ' ' + raw.slice(0,120));
    const label = isSticker ? 'Sent you a sticker' : isVideo ? 'Sent you a video' : isImage ? 'Sent you a photo' : isAudio ? 'Sent you a voice note' : '';
    const looksLikeFile = /(?:^|[\s:])[^\s/]+\.(?:mp4|webm|mov|m4v|png|jpe?g|gif|webp|avif)(?:$|[\s?])/i.test(raw);
    const body = (raw.includes(stickerPrefix) || /https?:\/\/|\{["'](?:media_url|name)["']|storage\/v1\/|JOINT_CHAT_STICKER/i.test(raw) || (label && looksLikeFile)) ? (label || 'Sent you an attachment') : raw;
    const thumbnail = safeMediaUrl((isNovusPost ? n._novusPostPreviewUrl : '') || details.thumbnail_url || details.preview_url || details.poster_url || details.video_thumbnail_url || details.attachment_preview_url || '');
    const previewUrl = thumbnail || candidate;
    const previewType = thumbnail ? 'image' : isVideo ? 'video' : 'image';
    let preview = previewUrl && (isSticker || isImage || isVideo) ? (previewType === 'video'
      ? `<video class="joint-notification-media" src="${escapeHtml(previewUrl)}" controls playsinline preload="metadata" onerror="this.hidden=true"></video>`
      : `<img class="joint-notification-media" src="${escapeHtml(previewUrl)}" alt="${escapeHtml(label || 'Notification attachment')}" loading="lazy" onerror="this.hidden=true">`) : '';
    const isCourseSchedule = /course_schedule_(started|ended)/.test(String(n.event_type || n.notification_type || '').toLowerCase());
    if (isCourseSchedule && n._scheduleCourseBannerUrl) {
      preview = `<img class="joint-notification-media" src="${escapeHtml(n._scheduleCourseBannerUrl)}" alt="${escapeHtml(n._scheduleCourseCategory || 'Course banner')}" loading="lazy" onerror="this.hidden=true">`;
    }
    const category = String(n._scheduleCourseCategory || n._novusPostCategory || meta.course_category || meta.post_category || meta.novus_category || meta.category_name || meta.category || post.category || post.post_category || post.novus_category || post.category_name || '').trim();
    return {body, preview, category};
  }
  function normalizeNovusNotificationText(value) {
    return String(value || '')
      .replace(/school\s*\/\s*institute\s*\/\s*course/ig, 'Novus / Space')
      .replace(/school|institute|course/ig, 'Novus / Space')
      .replace(/course earnings after joint commission/ig, 'Novus earnings after JOINT commission');
  }
  function render(rows, target) {
    if (!target) return;
    if (!rows.length) { target.innerHTML = '<p>You’re all caught up. New JOINT activity will appear here.</p>'; return; }
    target.innerHTML = rows.map(n => {
      n.title = normalizeNovusNotificationText(n.title);
      n.body = normalizeNovusNotificationText(n.body);
      const actorId = n.actor_user_id || n.actor_id || n.sender_user_id || n.from_user_id || '';
      const actorName = n.actor_name || n.sender_name || '';
      n.title = String(n.title || '').replace(/course earnings after joint commission/ig, 'Novus earnings after JOINT commission');
      const actorAvatar = n.actor_avatar_url || n.sender_avatar_url || '';
      const destination = notificationTarget(n, actorId);
      const media = notificationMedia(n);
      const categoryWord = String(media.category || '').trim();
      const isCourseSchedule = /course_schedule_(started|ended)/.test(String(n.event_type || n.notification_type || '').toLowerCase());
      const replacementPhrase = isCourseSchedule && categoryWord ? `${categoryWord} content` : categoryWord;
      const displayTitle = replacementPhrase
        ? String(n.title || '').replace(/\bcourse\b/ig, replacementPhrase).replace(/\bclass\b/ig, replacementPhrase)
        : String(n.title || '');
      const displayBody = replacementPhrase
        ? String(media.body || '').replace(/\bcourse\b/ig, replacementPhrase).replace(/\bclass\b/ig, replacementPhrase)
        : String(media.body || '');
      const actor = actorId ? `<a class="joint-notification-actor" href="member-profile.html?id=${encodeURIComponent(actorId)}" aria-label="View ${escapeHtml(actorName || 'profile')} profile">${actorAvatar ? `<img src="${escapeHtml(actorAvatar)}" alt="" loading="lazy">` : '👤'}</a>` : '';
      const actorLabel = actorId ? `<a class="joint-notification-actor-name" href="member-profile.html?id=${encodeURIComponent(actorId)}">${escapeHtml(actorName || 'View profile')}</a>` : '';
      const categoryLabel = media.category ? `<div class="joint-notification-small" style="display:inline-block;margin:6px 0;padding:3px 9px;border-radius:99px;background:#f0eaff;color:#5b2ab9;font-weight:700">${escapeHtml(media.category)}</div>` : '';
      return `<article class="joint-notification-row ${n.read_at ? '' : 'unread'}" data-notification-id="${escapeHtml(n.id)}" data-notification-target="${escapeHtml(destination)}" tabindex="0" role="link" aria-label="Open notification: ${escapeHtml(n.title || 'JOINT notification')}">${actor}${actorLabel}<strong>${escapeHtml(displayTitle)}</strong>${categoryLabel}<p class="joint-notification-description">${escapeHtml(displayBody)}</p>${media.preview}<div class="joint-notification-small">${escapeHtml(timeLabel(n.created_at))}${n.read_at ? ' · Read' : ' · Unread'}</div><p><a href="${escapeHtml(destination)}" data-notification-open="${escapeHtml(n.id)}">Open</a></p>${!n.read_at ? `<button type="button" data-notification-read="${escapeHtml(n.id)}" class="settings-button secondary" style="min-height:36px;padding:8px 12px;margin-top:8px">Mark read</button>` : ''}</article>`;
    }).join('');
  }
  async function refresh() {
    const { data, error } = await client.from('joint_notifications').select('*').eq('recipient_user_id', user.id).order('created_at',{ascending:false}).limit(100);
    if (error) {
      const message = 'Notifications are not connected yet. Apply the JOINT notifications SQL migration, then refresh.';
      if (settingsList) settingsList.textContent = message;
      if (centerList) centerList.textContent = message;
      console.warn('JOINT notifications inbox query failed:', error.message);
      return;
    }
    const rows = data || [];
    if (!inboxEnabled) {
      badgeCount(0);
      if (settingsList) settingsList.textContent = 'Your in-app notification inbox is turned off. Email and push notifications follow their separate settings.';
      if (centerList) centerList.textContent = 'Your in-app notification inbox is turned off. Email and push notifications follow their separate settings.';
      return;
    }
    const actorIds = [...new Set(rows.map(n => n.actor_user_id || n.actor_id || n.sender_user_id || n.from_user_id).filter(Boolean))];
    if (actorIds.length) {
      const { data: actors, error: actorError } = await client.from('joint_profiles').select('id,display_name,avatar_url').in('id', actorIds);
      if (!actorError) { const actorMap = new Map((actors || []).map(p => [p.id, p])); rows.forEach(n => { const actor = actorMap.get(n.actor_user_id || n.actor_id || n.sender_user_id || n.from_user_id); if (actor) { n.actor_name = n.actor_name || actor.display_name; n.actor_avatar_url = n.actor_avatar_url || actor.avatar_url; } }); }
    }
    // Resolve Novus post records separately from course/class records. This makes the
    // inbox render the original post category and its own media, not a course thumbnail.
    const postIds = [...new Set(rows.map(n => {
      const m = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
      const entityType = String(n.entity_type || m.entity_type || '').toLowerCase();
      const eventType = String(n.event_type || n.notification_type || '').toLowerCase();
      return m.post_id || m.novus_post_id || m.novus_content_id || m.content_post_id || m.feed_post_id ||
        ((entityType === 'post' || /post/.test(eventType)) ? n.entity_id : null);
    }).filter(Boolean).map(String))];
    if (postIds.length) {
      const postResult = await client.from('joint_posts').select('*').in('id', postIds.slice(0,100));
      if (!postResult.error) {
        const postMap = new Map((postResult.data || []).map(post => [String(post.id), post]));
        for (const n of rows) {
          const meta = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
          const id = meta.post_id || meta.novus_post_id || meta.novus_content_id || meta.content_post_id || meta.feed_post_id ||
            (String(n.entity_type || '').toLowerCase() === 'post' ? n.entity_id : null);
          if (!id) continue;
          const post = postMap.get(String(id));
          if (!post) continue;
          n._novusPostId = String(id);
          n._novusPost = post;
          n._novusPostCategory = String(meta.post_category || meta.novus_category || meta.category_name || meta.category ||
            post.post_category || post.novus_category || post.category_name || post.category || post.content_category || post.content_type || post.post_type || post.novus_type || '').trim();
          const mediaList = Array.isArray(post.media_urls) ? post.media_urls :
            (Array.isArray(post.media) ? post.media : Array.isArray(post.attachments) ? post.attachments : []);
          const media = mediaList.map(item => typeof item === 'string' ? {url:item} : (item && typeof item === 'object' ? item : {}))
            .find(item => item.url || item.media_url || item.src || item.video_url || item.image_url || item.path);
          if (media) {
            n._novusPostMedia = media;
            let mediaUrl = media.url || media.media_url || media.src || media.video_url || media.image_url || media.signed_url || '';
            if (!mediaUrl && media.path) {
              const bucket = media.bucket || media.storage_bucket || post.media_bucket || post.storage_bucket || 'joint-post-media';
              const signed = await client.storage.from(bucket).createSignedUrl(media.path, 3600);
              if (!signed.error) mediaUrl = signed.data?.signedUrl || '';
            }
            n._novusPostMediaUrl = safeMediaUrl(mediaUrl);
            let previewUrl = media.thumbnail_url || media.preview_url || media.poster_url || media.video_thumbnail_url || '';
            if (!previewUrl && (media.thumbnail_path || media.preview_path || media.poster_path)) {
              const bucket = media.thumbnail_bucket || media.preview_bucket || post.thumbnail_bucket || 'joint-post-media';
              const signed = await client.storage.from(bucket).createSignedUrl(media.thumbnail_path || media.preview_path || media.poster_path, 3600);
              if (!signed.error) previewUrl = signed.data?.signedUrl || '';
            }
            n._novusPostPreviewUrl = safeMediaUrl(previewUrl);
          }
        }
      } else {
        console.warn('JOINT Novus notification post lookup failed:', postResult.error.message);
      }
    }

    // Resolve scheduled course notifications from joint_courses. Their category
    // and banner are stored on the course row / content.course JSON, not joint_posts.
    const scheduledCourseIds = [...new Set(rows.filter(n =>
      /course_schedule_(started|ended)/.test(String(n.event_type || n.notification_type || '').toLowerCase())
    ).map(n => {
      const meta = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
      return meta.course_id || n.entity_id;
    }).filter(Boolean).map(String))];
    if (scheduledCourseIds.length) {
      const courseResult = await client.from('joint_courses')
        .select('id,title,category,banner_url,content')
        .in('id', scheduledCourseIds.slice(0, 100));
      if (!courseResult.error) {
        const courseMap = new Map((courseResult.data || []).map(course => [String(course.id), course]));
        for (const n of rows) {
          if (!/course_schedule_(started|ended)/.test(String(n.event_type || n.notification_type || '').toLowerCase())) continue;
          const meta = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
          const courseId = String(meta.course_id || n.entity_id || '');
          const course = courseMap.get(courseId);
          if (!course) continue;
          const nestedCourse = course.content && typeof course.content === 'object' ? course.content.course || {} : {};
          n._scheduleCourseCategory = String(course.category || nestedCourse.category || meta.course_category || '').trim();
          let bannerUrl = String(course.banner_url || nestedCourse.banner_url || meta.course_banner_url || '').trim();
          const bannerPath = String(nestedCourse.banner_path || course.banner_path || '').trim();
          if (!bannerUrl && bannerPath) {
            const bucket = String(nestedCourse.banner_bucket || course.banner_bucket || 'joint-learning-media');
            const signed = await client.storage.from(bucket).createSignedUrl(bannerPath, 3600);
            if (!signed.error) bannerUrl = signed.data?.signedUrl || '';
          }
          n._scheduleCourseBannerUrl = safeMediaUrl(bannerUrl);
        }
      } else {
        console.warn('JOINT scheduled course notification lookup failed:', courseResult.error.message);
      }
    }

    const messageIds = [...new Set(rows.map(n => {
      const m = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
      return m.message_id || (String(n.entity_type || '').toLowerCase() === 'message' ? n.entity_id : null);
    }).filter(Boolean))];
    if (messageIds.length) {
      const result = await client.from('joint_messages').select('id,body,message_type,media_path,media_url').in('id', messageIds.slice(0,100));
      if (!result.error) {
        const messages = new Map((result.data || []).map(m => [String(m.id),m]));
        for (const n of rows) {
          const meta = n.metadata && typeof n.metadata === 'object' ? n.metadata : {};
          const id = meta.message_id || (String(n.entity_type || '').toLowerCase() === 'message' ? n.entity_id : null);
          const m = messages.get(String(id)); if (!m) continue;
          n.metadata = {...meta, message_type:m.message_type, media_url:m.media_url || meta.media_url};
          if (m.body && (String(m.body).startsWith('JOINT_CHAT_STICKER::') || m.message_type !== 'text')) n.body = m.body;
          if (m.media_path && !n.metadata.media_url) {
            const signed = await client.storage.from('joint-chat-media').createSignedUrl(m.media_path,3600);
            if (signed.data?.signedUrl) n.metadata.media_url = signed.data.signedUrl;
          }
        }
      }
    }
    badgeCount(rows.filter(n => !n.read_at).length);
    render(rows, settingsList); render(rows, centerList);
  }
  async function markRead(id) {
    const { error } = await client.from('joint_notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('recipient_user_id',user.id);
    if (error) { window.jointAlert('Could not update this notification. Please try again.'); return; }
    await refresh();
  }
  async function openNotification(row) {
    if (!row) return;
    const id = row.getAttribute('data-notification-id');
    const destination = row.getAttribute('data-notification-target') || 'notifications.html';
    if (id) await markRead(id);
    window.location.href = new URL(destination, window.location.href).href;
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-notification-read]');
    const link = event.target.closest('[data-notification-open]');
    const actorLink = event.target.closest('.joint-notification-actor, .joint-notification-actor-name');
    if (button) { event.preventDefault(); event.stopPropagation(); await markRead(button.getAttribute('data-notification-read')); }
    else if (actorLink) { /* Profile links intentionally open the actor profile, not the notification target. */ }
    else if (link) { event.preventDefault(); const row = link.closest('[data-notification-id]'); if (row) await openNotification(row); }
    else {
      const row = event.target.closest('.joint-notification-row[data-notification-target]');
      if (row) await openNotification(row);
    }
  });
  document.addEventListener('keydown', async event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.joint-notification-row[data-notification-target]')) {
      event.preventDefault(); await openNotification(event.target);
    }
  });
  refreshBtn?.addEventListener('click', refresh);
  markBtn?.addEventListener('click', async () => {
    const { error } = await client.from('joint_notifications').update({read_at:new Date().toISOString()}).eq('recipient_user_id',user.id).is('read_at',null);
    if (error) { window.jointAlert('Could not mark notifications as read. Please try again.'); return; }
    await refresh();
  });
  await refresh();
  window.setInterval(() => { if (!document.hidden) refresh(); }, 45000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
