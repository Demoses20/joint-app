import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const esc = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[c] ?? c));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("JOINT_NOTIFICATION_FROM") || Deno.env.get("RESEND_FROM_EMAIL");
  if (!supabaseUrl || !serviceKey || !resendKey || !from) {
    return json({ error: "Missing server configuration: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY and JOINT_NOTIFICATION_FROM (or RESEND_FROM_EMAIL) are required." }, 500);
  }

  // This endpoint is intended for a Supabase Database Webhook. Do not expose the service role key to clients.
  // Use a dedicated webhook secret rather than coupling delivery to the rotating
  // Supabase service-role JWT stored in the database trigger.
  const webhookSecret = Deno.env.get("JOINT_NOTIFICATION_WEBHOOK_SECRET");
  const auth = req.headers.get("authorization") || "";
  if (!webhookSecret) {
    return json({ error: "Missing server configuration: JOINT_NOTIFICATION_WEBHOOK_SECRET is required." }, 500);
  }
  if (auth !== `Bearer ${webhookSecret}`) return json({ error: "Unauthorized webhook" }, 401);

  let payload: Record<string, any>;
  try { payload = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const row = payload.record && typeof payload.record === "object" ? payload.record : payload;
  const notificationId = row.id;
  if (!notificationId) return json({ error: "Missing notification record id" }, 400);

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  // Read by ID and claim only pending/failed rows. The conditional update prevents most duplicate sends.
  const { data: notification, error: readError } = await db.from("joint_notifications")
    .select("id, recipient_user_id, recipient_id, actor_user_id, actor_id, title, body, target_url, event_type, notification_type, entity_type, entity_id, metadata, email_status")
    .eq("id", notificationId).maybeSingle();
  if (readError) return json({ error: "Could not read notification", details: readError.message }, 500);
  if (!notification) return json({ skipped: true, reason: "Notification not found" });
  if (notification.email_status === "sent" || notification.email_status === "sending") {
    return json({ skipped: true, reason: `Email status is ${notification.email_status}` });
  }

  const recipientId = notification.recipient_user_id || notification.recipient_id;
  if (!recipientId) return json({ error: "Notification has no recipient user ID" }, 422);

  // Respect email opt-outs and event-specific preferences when the preferences row exists.
  const { data: prefs, error: prefsError } = await db.from("joint_notification_preferences")
    .select("email_enabled, follows, messages, reactions, mentions_tags, account_logins, payments, meetings, followed_posts, interest_posts, courses")
    .eq("user_id", recipientId).maybeSingle();
  if (!prefsError && prefs) {
    const type = String(notification.event_type || notification.notification_type || "system").toLowerCase();
    const metaForPreference = notification.metadata && typeof notification.metadata === "object" ? notification.metadata : {};
    const isNovusPostPreference = !!(metaForPreference.post_id || metaForPreference.novus_post_id ||
      metaForPreference.novus_content_id || String(notification.entity_type || "").toLowerCase() === "post");
    const prefKey = isNovusPostPreference ? "followed_posts"
      : type.includes("follow") ? "follows"
      : type.includes("message") ? "messages"
      : type.includes("react") || type.includes("like") || type.includes("comment") || type.includes("share") ? "reactions"
      : type.includes("mention") || type.includes("tag") ? "mentions_tags"
      : type.includes("login") || type.includes("sign_in") ? "account_logins"
      : type.includes("payment") || type.includes("course_paid") ? "payments"
      : type.includes("meeting") ? "meetings"
      : type.includes("course") || type.includes("lesson") || type.includes("class_start") ? "courses"
      : type.includes("interest") ? "interest_posts"
      : type.includes("followed_post") || type.includes("new_post") ? "followed_posts" : null;
    if (prefs.email_enabled === false || (prefKey && prefs[prefKey] === false)) {
      return json({ skipped: true, reason: "Email notifications disabled by recipient preferences" });
    }
  }

  const { data: claimed, error: claimError } = await db.from("joint_notifications")
    .update({ email_status: "sending", email_error: null })
    .eq("id", notificationId).neq("email_status", "sent").neq("email_status", "sending")
    .select("id").maybeSingle();
  if (claimError) return json({ error: "Could not claim notification", details: claimError.message }, 500);
  if (!claimed) return json({ skipped: true, reason: "Already being processed or sent" });

  try {
    const { data: userData, error: userError } = await db.auth.admin.getUserById(recipientId);
    const email = userData?.user?.email;
    if (userError || !email) throw new Error(userError?.message || "Recipient has no email address");

    const metadata = notification.metadata && typeof notification.metadata === "object" && !Array.isArray(notification.metadata)
      ? notification.metadata as Record<string, any> : {};
    const siteUrl = (Deno.env.get("JOINT_SITE_URL") || "https://myjointapp.com").replace(/\/$/, "");
    const entityType = String(notification.entity_type || metadata.entity_type || "").toLowerCase();
    const eventType = `${notification.event_type || ""} ${notification.notification_type || ""}`.toLowerCase();
    const postId = String(metadata.post_id || metadata.novus_post_id || metadata.novus_content_id ||
      metadata.content_post_id || metadata.feed_post_id ||
      ((entityType === "post" || /post/.test(eventType)) ? notification.entity_id || "" : "")).trim();
    let post: Record<string, any> = {};
    let postCategory = String(metadata.post_category || metadata.novus_category || metadata.category_name || metadata.category || "").trim();
    let postMediaUrl = "";
    let postPreviewUrl = "";
    let postMediaType = "";
    if (postId) {
      const { data: postData, error: postError } = await db.from("joint_posts").select("*").eq("id", postId).maybeSingle();
      if (postError) console.warn("JOINT email post lookup failed:", postError.message);
      post = postData || {};
      postCategory = postCategory || String(post.post_category || post.novus_category || post.category_name ||
        post.category || post.content_category || post.content_type || post.post_type || post.novus_type || post.topic || post.genre || post.interest_category || "").trim();
      const rawMedia = post.media_urls ?? post.media ?? post.attachments ?? [];
      const mediaItems = Array.isArray(rawMedia) ? rawMedia : (typeof rawMedia === "string" ? [rawMedia] : []);
      const media = mediaItems.map((item: any) => typeof item === "string" ? { url: item } : (item && typeof item === "object" ? item : {}))
        .find((item: any) => item.url || item.media_url || item.src || item.video_url || item.image_url || item.path);
      if (media) {
        postMediaType = String(media.type || media.media_type || media.mime_type || media.content_type || "").toLowerCase();
        postMediaUrl = String(media.url || media.media_url || media.src || media.video_url || media.image_url || media.signed_url || "");
        postPreviewUrl = String(media.thumbnail_url || media.preview_url || media.poster_url || media.video_thumbnail_url || "");
        if (!postMediaUrl && media.path) {
          const bucket = String(media.bucket || media.storage_bucket || post.media_bucket || post.storage_bucket || "joint-post-media");
          const { data: signed, error } = await db.storage.from(bucket).createSignedUrl(String(media.path), 60 * 60 * 24 * 3);
          if (error) console.warn("JOINT email post media signing failed:", error.message);
          else postMediaUrl = signed?.signedUrl || "";
        }
        if (!postPreviewUrl && (media.thumbnail_path || media.preview_path || media.poster_path)) {
          const bucket = String(media.thumbnail_bucket || media.preview_bucket || post.thumbnail_bucket || "joint-post-media");
          const { data: signed, error } = await db.storage.from(bucket).createSignedUrl(String(media.thumbnail_path || media.preview_path || media.poster_path), 60 * 60 * 24 * 3);
          if (error) console.warn("JOINT email post thumbnail signing failed:", error.message);
          else postPreviewUrl = signed?.signedUrl || "";
        }
      }
    }

    // Scheduled course notifications carry the course ID, not a Novus post ID.
    // Read the course's category and its nested content.course.banner_url.
    const isCourseScheduleNotification = /course_schedule_(started|ended)/.test(eventType);
    let courseCategory = "";
    let courseBannerUrl = "";
    if (isCourseScheduleNotification) {
      const courseId = String(metadata.course_id || notification.entity_id || "").trim();
      if (courseId) {
        const { data: courseData, error: courseError } = await db.from("joint_courses")
          .select("*").eq("id", courseId).maybeSingle();
        if (courseError) console.warn("JOINT email scheduled course lookup failed:", courseError.message);
        const course = courseData || {};
        const nestedCourse = course.content && typeof course.content === "object"
          ? course.content.course || {} : {};
        courseCategory = String(course.category || nestedCourse.category || metadata.course_category || "").trim();
        courseBannerUrl = String(course.banner_url || nestedCourse.banner_url || metadata.course_banner_url || "").trim();
        const bannerPath = String(nestedCourse.banner_path || course.banner_path || "").trim();
        if (!courseBannerUrl && bannerPath) {
          const bucket = String(nestedCourse.banner_bucket || course.banner_bucket || "joint-learning-media");
          const { data: signedBanner, error: bannerError } = await db.storage.from(bucket)
            .createSignedUrl(bannerPath, 60 * 60 * 24 * 3);
          if (bannerError) console.warn("JOINT email course banner signing failed:", bannerError.message);
          else courseBannerUrl = signedBanner?.signedUrl || "";
        }
      }
    }

    let title = String(notification.title || "New JOINT notification");
    let body = String(notification.body || "You have a new notification on JOINT.");
    if (postId) {
      title = title.replace(/\bcourse\b/ig, postCategory || "post").replace(/\bclass\b/ig, postCategory || "post");
      body = body.replace(/\bcourse\b/ig, postCategory || "post").replace(/\bclass\b/ig, postCategory || "post");
    } else if (/diamond|payment|transaction/.test(eventType.toLowerCase()) || /diamond transaction|diamond payment|payment\s+for\s+course|course earnings after joint commission/i.test(`${title} ${body}`)) {
      // Diamond transactions for Novus are not course purchases; use the current product name.
      title = title.replace(/\bcourse\b/ig, "Novus").replace(/\bclass\b/ig, "Novus");
      body = body.replace(/\bcourse\b/ig, "Novus").replace(/\bclass\b/ig, "Novus");
    } else if (isCourseScheduleNotification && courseCategory) {
      const categoryPhrase = `${courseCategory} content`;
      title = title.replace(/\bcourse\b/ig, categoryPhrase).replace(/\bclass\b/ig, categoryPhrase);
      body = body.replace(/\bcourse\b/ig, categoryPhrase).replace(/\bclass\b/ig, categoryPhrase);
    }
    const requestedTarget = String(notification.target_url || metadata.target_url || metadata.url || "");
    let safeTarget = `${siteUrl}/notifications.html`;
    if (postId) safeTarget = `${siteUrl}/index.html?post=${encodeURIComponent(postId)}`;
    else if (requestedTarget) {
      try {
        const parsed = new URL(requestedTarget, siteUrl);
        if (parsed.origin === new URL(siteUrl).origin && /^https?:$/.test(parsed.protocol)) safeTarget = parsed.href;
      } catch (_) {}
    }

    // Resolve the actor's real profile photo for the email, matching the browser push notification.
    // Profile lookup is best-effort: notification email delivery must still work if the profile is absent.
    let actorName = "JOINT member";
    let avatarUrl = "";
    const actorId = notification.actor_user_id || notification.actor_id;
    if (actorId) {
      const { data: actorProfile, error: actorProfileError } = await db.from("joint_profiles")
        .select("id, display_name, avatar_url, account_type")
        .eq("id", actorId).maybeSingle();
      if (actorProfileError) console.warn("Could not load notification actor profile:", actorProfileError.message);
      if (actorProfile) {
        actorName = String(actorProfile.display_name || "JOINT member");
        const candidate = String(actorProfile.avatar_url || "").trim();
        if (/^https:\/\//i.test(candidate)) avatarUrl = candidate;
      }
    }
    const initials = actorName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "J";
    const avatar = avatarUrl
      ? `<img src="${esc(avatarUrl)}" width="64" height="64" alt="${esc(actorName)} profile photo" style="display:block;width:64px;height:64px;object-fit:cover;border-radius:50%;border:0;background:#eee5ff">`
      : `<div style="width:64px;height:64px;line-height:64px;text-align:center;border-radius:50%;background:#6938d1;color:#fff;font-size:24px;font-weight:bold">${esc(initials)}</div>`;
    const contentImage = courseBannerUrl || postPreviewUrl || (/video/.test(postMediaType) ? "" : postMediaUrl);
    const displayCategory = courseCategory || postCategory;
    const largePhoto = contentImage
      ? `<tr><td style="padding:0 24px 20px"><a href="${esc(safeTarget)}" style="text-decoration:none"><img src="${esc(contentImage)}" width="520" alt="${esc(displayCategory || "JOINT content media")}" style="display:block;width:100%;max-width:520px;height:auto;max-height:360px;object-fit:contain;border-radius:14px;border:0;background:#f4f0fa"></a></td></tr>`
      : "";
    const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#f3eefb;font-family:Arial,Helvetica,sans-serif;color:#211a2e"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f3eefb;padding:24px 8px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#fff;border:1px solid #e9defa;border-radius:18px;overflow:hidden"><tr><td style="padding:22px 24px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td width="72" valign="middle" style="width:72px;padding-right:14px">${avatar}</td><td valign="middle"><div style="font-size:13px;font-weight:bold;letter-spacing:.04em;color:#6938d1;text-transform:uppercase">JOINT notifications</div><div style="font-size:15px;font-weight:bold;color:#30263e;margin-top:5px">${esc(actorName)}</div></td></tr></table></td></tr><tr><td style="padding:0 24px 8px"><h1 style="margin:0 0 10px;font-size:25px;line-height:1.25;color:#211a2e">${esc(title)}</h1>${displayCategory ? `<div style="display:inline-block;margin:0 0 10px;padding:5px 10px;border-radius:99px;background:#f0eaff;color:#5b2ab9;font-size:12px;font-weight:bold">${esc(displayCategory)}</div>` : ""}<p style="margin:0;font-size:16px;line-height:1.6;color:#51485f">${esc(body)}</p></td></tr>${largePhoto}<tr><td style="padding:0 24px 24px"><a href="${esc(safeTarget)}" style="display:inline-block;background:#6938d1;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px;font-weight:bold;font-size:15px">Open notification in JOINT</a><p style="margin:18px 0 0;color:#82798e;font-size:12px;line-height:1.5">You received this email because email notifications are enabled for your JOINT account.</p></td></tr></table><p style="margin:14px 0 0;color:#82798e;font-size:11px;text-align:center">JOINT · Connect, learn and share</p></td></tr></table></body></html>`;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], subject: title, html, tags: [
        { name: "category", value: "joint-notification" },
        { name: "notification_id", value: String(notificationId).slice(0, 256) },
      ] }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.message || result?.name || `Resend returned HTTP ${response.status}`);

    const { error: updateError } = await db.from("joint_notifications").update({
      email_status: "sent", email_error: null, email_sent_at: new Date().toISOString(),
    }).eq("id", notificationId);
    if (updateError) return json({ ok: true, warning: "Email was sent, but notification status could not be updated", details: updateError.message, resend_id: result?.id });
    return json({ ok: true, email_status: "sent", resend_id: result?.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.from("joint_notifications").update({ email_status: "failed", email_error: message.slice(0, 1000) }).eq("id", notificationId);
    return json({ error: "Email delivery failed", details: message }, 502);
  }
});
