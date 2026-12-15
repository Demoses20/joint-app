/* JOINT learning opportunities are inserted into the scrolling community feed as post-style cards. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  if(!document.getElementById('joint-verified-badge-style')){const st=document.createElement('style');st.id='joint-verified-badge-style';st.textContent='.joint-verified-badge{display:inline-flex;align-items:center;gap:3px;white-space:nowrap;margin-left:5px;padding:3px 7px;border-radius:999px;background:#e8f7ee;color:#137a3f;font-size:.68em;font-weight:800;vertical-align:middle;border:1px solid #bce7cb}.learning-title-with-badge{display:flex;align-items:center;flex-wrap:wrap;gap:5px}.learning-feed-card{position:relative}.learning-share-wrap{display:flex;justify-content:flex-end;margin:0 0 8px}.learning-share-btn{border:0;border-radius:999px;background:#efe6ff;color:#5424b5;padding:9px 13px;font:inherit;font-weight:900;cursor:pointer;box-shadow:0 1px 3px #5424b522}.learning-share-btn:focus-visible{outline:3px solid #6938d1;outline-offset:2px}.learning-share-status{font-size:.82rem;color:#5424b5;margin-right:8px;align-self:center}';document.head.appendChild(st)}
  const terms = value => String(value || '').split(/[,;|]/).map(x => x.trim().toLowerCase()).filter(Boolean);
  const actualCategory = (...values) => { for (const value of values) { if (typeof value === 'string' && value.trim() && !/^(school\s*\/\s*institute|school|institute|institution|community)$/i.test(value.trim())) return value.trim(); } return ''; };
  const isApprovedOrganization = row => { const meta=row?.application_data||row?.metadata||{}; const owner=String(row?.owner_type||row?.host_type||row?.hosting_type||meta.owner_type||meta.host_type||'').trim().toLowerCase(); const organization=['organization','organisation','org','institution','company'].includes(owner); const approval=String(row?.status||'').toLowerCase()==='approved'||row?.__source==='public'; return organization&&approval&&row?.is_approved!==false&&row?.approved!==false; };
  const money = (value,currency='NGN') => { const n=Number(value)||0; if(n<=0)return 'Free to explore'; try{return new Intl.NumberFormat(undefined,{style:'currency',currency:currency||'NGN',notation:'compact',maximumFractionDigits:1}).format(n)}catch(_){return currency+' '+n.toLocaleString()} };
  let opportunities=[], paidPromotions=[], inserted=false, scheduled=false, feedObserver=null; const trackedPromoImpressions=new Set();
  // Never deliver campaigns whose budget has already been consumed, even if a
  // stale/legacy RPC response still labels them active.
  function promotionBudgetReached(p){
    const budget=Number(p?.budget);
    const spent=Number(p?.spent_amount ?? p?.spent ?? 0);
    const status=String(p?.status||'').toLowerCase();
    return ['exhausted','rejected','paused','cancelled','canceled'].includes(status) ||
      (Number.isFinite(budget) && budget > 0 && Number.isFinite(spent) && spent >= budget);
  }
  function removePromotionFromFeed(id){
    paidPromotions=paidPromotions.filter(p=>String(p.id)!==String(id));
    document.querySelectorAll('[data-paid-promotion]').forEach(n=>{if(String(n.dataset.paidPromotion)===String(id))n.remove()});
    scheduleInject();
  }
  async function load() {
    if (!window.jointSupabaseConnection) return;
    try {
      const db = await window.jointSupabaseConnection;
      const {data: auth} = await db.auth.getUser();
      if (!auth?.user) return;
      const [profile, courses, classes] = await Promise.all([
        db.from('joint_profiles').select('interests').eq('id',auth.user.id).maybeSingle(),
        db.from('joint_courses').select('*').eq('status','published').limit(300),
        db.from('joint_school_classes').select('*').eq('is_active',true).limit(300)
      ]);
      try { const promoResult=await db.rpc('joint_get_eligible_school_promotions',{p_source:'home'}); if(!promoResult.error) paidPromotions=(promoResult.data||[]).filter(p=>p&&p.id&&Array.isArray(p.targets)&&!promotionBudgetReached(p)); else console.warn('Sponsored promotions unavailable; apply joint-school-promotion-delivery.sql:',promoResult.error.message); } catch(promoError){console.warn('Sponsored promotions unavailable:',promoError)}
      // Prefer the public directory: host applications can be private under RLS,
      // while the public school table is intended for Home and Classes discovery.
      const schoolRows=[];
      try { const r=await db.from('joint_public_schools').select('*').limit(300); if(!r.error)schoolRows.push(...(r.data||[]).map(x=>({...x,__source:'public'}))); else console.warn('Public school directory unavailable:',r.error.message); }
      catch(e){console.warn('Public school directory unavailable:',e)}
      try { const r=await db.from('joint_school_host_applications').select('*').eq('status','approved').limit(300); if(!r.error)schoolRows.push(...(r.data||[]).map(x=>({...x,__source:'application'}))); else console.warn('Approved school fallback unavailable:',r.error.message); }
      catch(e){console.warn('Approved school fallback unavailable:',e)}
      const schoolMap=new Map();
      for(const row of schoolRows){
        const id=row.application_id||row.host_application_id||row.id;
        const name=row.school_name||row.institute_name||row.organization_name||row.name||row.title;
        if(!id||!name)continue;
        if(row.__source==='application'&&row.status!=='approved')continue;
        const meta=row.application_data||row.metadata||{};
        if(meta.joint_school_is_published===false||row.is_published===false||row.is_public===false||row.published===false||row.is_active===false)continue;
        const previous=schoolMap.get(String(id))||{};
        const logoPath=row.logo_path||row.logo_url||row.school_logo_url||row.institute_logo_url||row.logo_storage_path||meta.logo_path||meta.logo_url||previous.logo_path||'';
        const bannerPath=row.banner_path||row.banner_url||row.banner_image_url||row.school_banner_url||row.institute_banner_url||row.school_banner_path||row.institute_banner_path||row.cover_image_url||row.cover_path||meta.banner_path||meta.banner_url||meta.school_banner_url||meta.cover_image_url||meta.cover_path||previous.banner_path||'';
        const normalized={...previous,...row,id:String(id),application_id:String(id),school_name:name,title:name,category:actualCategory(row.category,row.category_name,row.school_category,row.institute_category,row.institution_category,row.host_category,row.space_category,row.organization_category,row.school_type,row.institute_type,meta.category,meta.category_name,meta.category_type,meta.host_category,meta.space_category,meta.organization_category,meta.school_category,meta.institute_category,previous.category,previous.category_name,previous.school_category,previous.institute_category),description:row.description||row.about||row.bio||previous.description||'',country:row.country||previous.country||'',state_region:row.state_region||row.state||row.region||previous.state_region||'',city:row.city||previous.city||'',logo_path:logoPath,banner_path:bannerPath,owner_type:row.owner_type||row.host_type||row.hosting_type||meta.owner_type||meta.host_type||previous.owner_type||'',__source:row.__source||previous.__source};
        normalized.verifiedOrganization=isApprovedOrganization(normalized);
        // Preserve uploaded banner/logo paths when the public directory omits those columns.
        schoolMap.set(String(id),normalized);
      }
      const schools=[...schoolMap.values()];
      // The public directory can omit banner_path. Resolve public media paths through
      // a narrow RPC that returns paths only for approved, published schools.
      try {
        const ids=schools.map(s=>s.id).filter(Boolean);
        if(ids.length){
          const media=await db.rpc('joint_get_public_school_assets',{p_application_ids:ids});
          if(!media.error) for(const asset of (media.data||[])){
            const target=schoolMap.get(String(asset.application_id));
            if(target){target.logo_path=target.logo_path||asset.logo_path||'';target.banner_path=target.banner_path||asset.banner_path||'';}
          }
          else console.warn('Public school banner paths unavailable; run joint-school-public-assets.sql:',media.error.message);
        }
      } catch(e){console.warn('Public school asset lookup failed:',e)}
      const interests=terms(profile.data?.interests), items=[];
      const courseMap=new Map((courses.data||[]).map(c=>[String(c.id),c]));
      const appMap=new Map(schools.map(a=>[String(a.id),a]));
      schools.forEach(s=>items.push({kind:'School / Institute',title:s.school_name,description:s.description,category:s.category,location:[s.city,s.state_region,s.country].filter(Boolean).join(', '),host:s.school_name,logoPath:s.logo_path||'',bannerPath:s.banner_path||'',verifiedOrganization:Boolean(s.verifiedOrganization),price:0,interestText:[s.school_name,s.category,s.description,s.country,s.state_region,s.city].join(' '),applicationId:s.id,ownerId:s.owner_id||s.created_by||'',href:'classes.html?schoolId='+encodeURIComponent(s.id),created:s.submitted_at||s.created_at||s.updated_at}));
      (courses.data||[]).forEach(c=>items.push({kind:c.host_type==='school'?'School course':'Course',title:c.title,description:c.description,category:actualCategory(c.category,c.category_name,c.course_category,c.subject_category),location:[c.state,c.country].filter(Boolean).join(', '),host:c.host_name||'JOINT',logoPath:'',verifiedOrganization:false,price:Number(c.price)||0,currency:c.currency||'NGN',bannerUrl:c.banner_url||c.content?.course?.banner_url||'',interestText:[c.title,c.category,c.description,c.host_name,c.country,c.state,JSON.stringify(c.content?.course?.subjects||[])].join(' '),courseId:c.id,applicationId:c.application_id,ownerId:c.owner_id||'',href:'classes.html?course='+encodeURIComponent(c.id),created:c.published_at||c.created_at}));
      // If a published course/class references a school not in the first query,
      // fetch that exact public directory row so it can still be shown on Home.
      const referenced=[...new Set([...(classes.data||[]).map(c=>c.application_id),...(courses.data||[]).map(c=>c.application_id)].filter(Boolean).map(String))];
      const missing=referenced.filter(id=>!appMap.has(id));
      if(missing.length){
        try{const r=await db.from('joint_public_schools').select('*').in('id',missing);if(!r.error)(r.data||[]).forEach(row=>{const id=row.application_id||row.id,name=row.school_name||row.institute_name||row.organization_name||row.name||row.title;if(!id||!name)return;const meta=row.application_data||row.metadata||{};if(meta.joint_school_is_published===false||row.is_published===false||row.is_public===false||row.published===false||row.is_active===false)return;const n={...row,id,school_name:name,title:name,category:actualCategory(row.category,row.category_name,row.school_category,row.institute_category,row.institution_category,row.school_type,row.institute_type,meta.category,meta.category_name,meta.school_category,meta.institute_category),description:row.description||meta.description||'',country:row.country||'',state_region:row.state_region||row.state||'',city:row.city||'',owner_type:row.owner_type||row.host_type||row.hosting_type||meta.owner_type||meta.host_type||'',__source:'public',logo_path:row.logo_path||row.logo_url||row.school_logo_url||row.institute_logo_url||row.logo_storage_path||meta.logo_path||meta.logo_url||'',banner_path:row.banner_path||row.banner_url||row.banner_image_url||row.school_banner_url||row.institute_banner_url||row.school_banner_path||row.institute_banner_path||row.cover_image_url||row.cover_path||meta.banner_path||meta.banner_url||meta.school_banner_url||meta.cover_image_url||meta.cover_path||''};n.verifiedOrganization=isApprovedOrganization(n);appMap.set(String(id),n);if(!items.some(i=>i.kind==='School / Institute'&&String(i.applicationId)===String(id)))items.push({kind:'School / Institute',title:name,description:n.description,category:n.category,location:[n.city,n.state_region,n.country].filter(Boolean).join(', '),host:name,logoPath:n.logo_path,bannerPath:n.banner_path,price:0,interestText:[name,n.category,n.description,n.country,n.state_region,n.city].join(' '),applicationId:id,verifiedOrganization:Boolean(n.verifiedOrganization),href:'classes.html?schoolId='+encodeURIComponent(id),created:n.created_at||n.updated_at});});}catch(e){console.warn('Could not load referenced public schools',e)}
      }
      // Resolve the verified badge through a public-safe RPC. Public directory views may
      // omit owner_type, and other members cannot necessarily read private host applications.
      try {
        const ids=[...appMap.keys()];
        if(ids.length){
          const verification=await db.rpc('joint_get_public_school_verification',{p_application_ids:ids});
          if(!verification.error){
            const verified=new Map((verification.data||[]).map(x=>[String(x.application_id),x.verified_organization===true]));
            for(const [id,school] of appMap) school.verifiedOrganization=verified.get(String(id))===true;
          } else console.warn('Public school verification lookup unavailable; run joint-school-public-verification.sql:',verification.error.message);
        }
      } catch(e){console.warn('Public school verification lookup failed:',e)}
      (courses.data||[]).forEach(c=>{const a=appMap.get(String(c.application_id));if(!a)return;const item=items.find(x=>x.kind==='School course'||x.kind==='Course' ? x.courseId===c.id : false);if(item&&!item.logoPath)item.logoPath=a.logo_path||'';});
      (classes.data||[]).filter(c=>appMap.has(String(c.application_id))).forEach(c=>{const a=appMap.get(String(c.application_id));items.push({kind:'Class',title:c.title||c.name||'Class',description:c.description,category:actualCategory(c.category,c.category_name,c.class_category,c.class_type,a.category),location:[a.city,a.state_region,a.country].filter(Boolean).join(', '),host:a.school_name||a.title,logoPath:a.logo_path||'',bannerPath:a.banner_path||'',bannerUrl:c.banner_url||'',price:Number(c.price)||0,currency:c.currency||'NGN',interestText:[c.title,c.class_type,c.description,a.school_name,a.category,a.country,a.state_region].join(' '),classId:c.id,applicationId:c.application_id,ownerId:a.owner_id||'',href:'classes.html?class='+encodeURIComponent(c.id)+'&schoolId='+encodeURIComponent(c.application_id),created:c.created_at});});
      // Public directory entries represent approved/published schools; only linked opportunities inherit the organization's verification.
      for(const item of items){const school=item.applicationId?appMap.get(String(item.applicationId)):null;item.verifiedOrganization=Boolean(school?.verifiedOrganization);}
      async function resolveMedia(value){if(!value)return '';const raw=String(value).trim();if(/^https?:\/\//i.test(raw)||raw.startsWith('data:'))return raw;const bucket='joint-host-verification';let path=raw.replace(/^\/+/, '').replace(/^storage\/v1\/object\/(?:public|sign)\//i,'').replace(/^joint-host-verification\//i,'');let decoded=path;try{decoded=decodeURIComponent(path)}catch(_){}const candidates=[...new Set([path,decoded,raw.replace(/^\/+/, '')].filter(Boolean))];for(const candidate of candidates){try{const r=await db.storage.from(bucket).createSignedUrl(candidate,3600);if(!r.error&&r.data?.signedUrl)return r.data.signedUrl}catch(_){}}for(const candidate of candidates){try{const r=db.storage.from(bucket).getPublicUrl(candidate);if(r.data?.publicUrl)return r.data.publicUrl}catch(_){}}return '';}
      for(const item of items){item.logoUrl=await resolveMedia(item.logoPath);if(!item.bannerUrl)item.bannerUrl=await resolveMedia(item.bannerPath);}
      // Attach each paid school/course campaign to its original learning asset media.
      // This is display-only: eligibility and audience targeting remain enforced by the RPC.
      async function resolvePromotionMedia(value){if(!value)return '';const raw=String(value).trim();if(/^https?:\/\//i.test(raw)||raw.startsWith('data:'))return raw;const bucket='joint-host-verification';let path=raw.replace(/^\/+/, '').replace(/^storage\/v1\/object\/(?:public|sign)\//i,'').replace(/^joint-host-verification\//i,'');let decoded=path;try{decoded=decodeURIComponent(path)}catch(_){}for(const candidate of [...new Set([path,decoded,raw.replace(/^\/+/, '')].filter(Boolean))]){try{const q=await db.storage.from(bucket).createSignedUrl(candidate,3600);if(!q.error&&q.data?.signedUrl)return q.data.signedUrl}catch(_){}}try{const q=db.storage.from(bucket).getPublicUrl(path);if(q.data?.publicUrl)return q.data.publicUrl}catch(_){}return '';}
      for(const promo of paidPromotions){const t=(promo.targets||[]).find(x=>x&&typeof x==='object')||{},kind=String(t.kind||'').toLowerCase(),courseId=t.course_id||((kind==='course')?t.key:null),schoolId=t.application_id||((kind.includes('school')||kind.includes('institute'))?t.key:null);let school=schoolId?appMap.get(String(schoolId)):null,course=courseId?courseMap.get(String(courseId)):null;if(!school&&course?.application_id)school=appMap.get(String(course.application_id));if(!school&&schoolId){try{const q=await db.from('joint_school_host_applications').select('*').eq('id',schoolId).eq('status','approved').maybeSingle();if(!q.error&&q.data)school=q.data}catch(_){}}const meta=school?.application_data||school?.metadata||{};const logoPath=school?.logo_path||school?.logo_url||school?.school_logo_url||school?.institute_logo_url||school?.logo_storage_path||meta.logo_path||meta.logo_url||'';const schoolBanner=school?.banner_path||school?.banner_url||school?.banner_image_url||school?.school_banner_url||school?.institute_banner_url||school?.cover_image_url||school?.cover_path||meta.banner_path||meta.banner_url||meta.cover_image_url||'';const courseBanner=course?.banner_url||course?.content?.course?.banner_url||course?.content?.banner_url||'';promo._originalMedia={title:course?.title||school?.school_name||school?.institute_name||promo.name||'Promoted learning opportunity',description:course?.description||school?.description||school?.about||promo.description||'',logoUrl:await resolvePromotionMedia(logoPath),bannerUrl:await resolvePromotionMedia(courseBanner||schoolBanner),isSchool:!!school};}
      // Only show the new branded sponsored format. Campaigns without BOTH a profile/logo and banner are intentionally hidden instead of falling back to the legacy text-only card.
      paidPromotions=paidPromotions.filter(p=>Boolean(p._originalMedia?.logoUrl&&p._originalMedia?.bannerUrl));
      const score=i=>{const text=String(i.interestText||'').toLowerCase();return interests.reduce((n,t)=>n+(text.includes(t)?1:0),0)};
      items.sort((a,b)=>score(b)-score(a)||new Date(b.created||0)-new Date(a.created||0));
      const firstSchool=items.find(x=>x.kind==='School / Institute');const chosen=firstSchool?[firstSchool,...items.filter(x=>!(x.kind==='School / Institute'&&String(x.applicationId)===String(firstSchool.applicationId)))].slice(0,6):items.slice(0,6);
      // Do not show an ordinary discovery card for an asset that already has a
      // paid sponsored card. Otherwise the same school/course appears twice:
      // once without the campaign media and once with its original banner/logo.
      const promotedSchoolIds=new Set(),promotedCourseIds=new Set();
      for(const promo of paidPromotions.filter(p=>!promotionBudgetReached(p))){for(const target of (Array.isArray(promo.targets)?promo.targets:[])){
        if(!target||typeof target!=='object')continue;
        const kind=String(target.kind||'').toLowerCase();
        const courseId=target.course_id||((kind==='course')?target.key:null);
        const schoolId=target.application_id||((kind.includes('school')||kind.includes('institute'))?target.key:null);
        if(courseId)promotedCourseIds.add(String(courseId));
        if(schoolId)promotedSchoolIds.add(String(schoolId));
      }}
      opportunities=chosen.filter(item=>{
        if(item.kind==='School / Institute'&&promotedSchoolIds.has(String(item.applicationId)))return false;
        if(item.courseId&&promotedCourseIds.has(String(item.courseId)))return false;
        return true;
      });
      scheduleInject();
    } catch(e){console.warn('Learning opportunities could not load:',e)}
  }
  function cardHTML(i){
    const isSchool=i.kind==='School / Institute';
    const media=isSchool
      ? `<div class="learning-school-media" style="display:flex;align-items:center;gap:12px;margin:0 0 12px;min-width:0">${i.logoUrl?`<img src="${esc(i.logoUrl)}" alt="${esc(i.host||i.title)} logo" loading="lazy" style="width:76px;height:76px;flex:0 0 76px;object-fit:contain;border-radius:14px;background:#fff;border:1px solid #eee5fb;padding:5px" onerror="this.remove()">`:''}${i.bannerUrl?`<img src="${esc(i.bannerUrl)}" alt="${esc(i.title)} banner" loading="lazy" style="display:block;width:calc(100% - 88px);height:100px;min-width:0;flex:1;object-fit:cover;border-radius:12px" onerror="this.remove()">`:`<div aria-label="No school banner uploaded" style="display:flex;align-items:center;justify-content:center;flex:1;min-width:0;height:100px;border-radius:12px;background:linear-gradient(135deg,#f1e8ff,#ddd0ff);color:#5e35b1;font-weight:700;text-align:center;padding:8px">SCHOOL / INSTITUTE</div>`}</div>`
      : `${i.bannerUrl?`<img src="${esc(i.bannerUrl)}" alt="${esc(i.title)} banner" loading="lazy" style="width:100%;height:150px;object-fit:cover;border-radius:12px;margin-bottom:10px" onerror="this.remove()">`:''}${i.logoUrl?`<img src="${esc(i.logoUrl)}" alt="${esc(i.host||i.title)} logo" loading="lazy" style="width:54px;height:54px;object-fit:contain;border-radius:12px;background:#fff;margin-bottom:8px" onerror="this.remove()">`:''}`;
    const engagementType=isSchool?'school':(i.courseId?'course':'class');const engagementId=isSchool?i.applicationId:(i.courseId||i.classId||i.applicationId);const shareControl=(isSchool||i.courseId)?'':`<div class="learning-share-wrap"><span class="learning-share-status" aria-live="polite"></span><button type="button" class="learning-share-btn" data-share-href="${esc(i.href)}" aria-label="Share ${esc(i.title)} by copying its link">⋮ Share / Copy link</button></div>`;return `<article class="learning-feed-card joint-learning-feed-card" data-learning-feed-card="1" data-learning-engagement="1" data-engagement-type="${engagementType}" data-engagement-id="${esc(engagementId||'')}" data-engagement-owner="${esc(i.ownerId||'')}">${shareControl}${media}<span class="learning-feed-kicker">${esc(actualCategory(i.category,i.category_name,i.school_category,i.institute_category)|| (isSchool?'SPACE':i.kind))}</span><h3 class="learning-title-with-badge">${esc(i.title)} ${i.verifiedOrganization?'<span class="joint-verified-badge" title="Approved organization host" aria-label="Approved organization">✓ Approved</span>':''}</h3><p>${esc(i.description||'Explore this learning opportunity on JOINT.')}</p><div class="learning-feed-meta">${esc(i.host||'JOINT')}${i.location?' · '+esc(i.location):''}</div><div class="learning-feed-actions"><strong>${esc(money(i.price,i.currency))}</strong><a href="${esc(i.href)}">Explore ${isSchool?'school':i.kind==='Class'?'class':'course'} →</a></div></article>`;
  }
  document.addEventListener('click',async event=>{const button=event.target.closest('.learning-share-btn');if(!button)return;event.preventDefault();event.stopPropagation();const status=button.parentElement?.querySelector('.learning-share-status');const url=new URL(button.dataset.shareHref||location.href,location.href).href;try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(url)}else{const field=document.createElement('textarea');field.value=url;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();const ok=document.execCommand('copy');field.remove();if(!ok)throw new Error('Copy is not available in this browser.')}if(status)status.textContent='Link copied';button.textContent='✓ Copied';setTimeout(()=>{button.textContent='⋮ Share / Copy link';if(status)status.textContent=''},2200)}catch(error){if(status)status.textContent='Copy unavailable';window.prompt('Copy this sharing link:',url)}});
  function promotionHref(p){
    const t=(p.targets||[]).find(x=>x&&typeof x==='object')||{};
    const kind=String(t.kind||'').toLowerCase();
    const id=t.course_id||((kind==='course')?t.key:null);
    const school=t.application_id||((kind.includes('school')||kind.includes('institute'))?t.key:null);
    const base=id?'classes.html?course='+encodeURIComponent(id):school?'classes.html?schoolId='+encodeURIComponent(school):'classes.html'; return base+(base.includes('?')?'&':'?')+'joint_promotion_view='+encodeURIComponent(p.id);
  }
  function promotionHTML(p){
    const href=promotionHref(p),m=p._originalMedia||{},media=`${m.bannerUrl?`<img src="${esc(m.bannerUrl)}" alt="${esc(m.title||p.name||'Promoted learning opportunity')} banner" loading="lazy" style="display:block;width:100%;max-height:220px;object-fit:cover;border-radius:13px;margin:0 0 12px" onerror="this.remove()">`:''}${m.logoUrl?`<div style="display:flex;align-items:center;gap:10px;margin:0 0 10px"><img src="${esc(m.logoUrl)}" alt="${esc(m.title||p.name||'School')} profile" loading="lazy" style="width:64px;height:64px;object-fit:contain;border-radius:14px;background:#fff;border:1px solid #eee5fb;padding:4px" onerror="this.remove()"><strong>${esc(m.title||p.name||'Promoted learning opportunity')}</strong></div>`:''}`;
    return `<article class="learning-feed-card joint-paid-promotion" data-paid-promotion="${esc(p.id)}" style="border:2px solid #d7c4fb;background:linear-gradient(135deg,#fff,#fbf8ff)"><span class="learning-feed-kicker" style="display:inline-flex;background:#eee5ff;color:#5424b5;border-radius:999px;padding:4px 9px;font-weight:900">SPONSORED</span>${media}<h3>${esc(m.title||p.name||'School / course promotion')}</h3><p>${esc(m.description||p.description||'Discover this promoted school, institute or course on JOINT.')}</p><p class="learning-feed-meta">Sponsored learning opportunity · ${esc((p.targeting?.countries||[]).join(', ')||'Selected audience')}</p><div class="learning-feed-actions"><a data-promo-click="${esc(p.id)}" href="${esc(href)}">Explore promotion →</a></div></article>`;
  }
  const promotionTrackPending=new Set();
  async function trackPromotion(id,type){
    let key='';
    try{
      const db=await window.jointSupabaseConnection;
      const auth=await db.auth.getUser();const uid=auth.data?.user?.id;
      if(!uid){console.warn('Promotion tracking skipped: signed-in user unavailable.');return null}
      key='joint_promo_event_'+(type==='click'?'v2':'v1')+':'+uid+':'+id+':'+type;
      if(localStorage.getItem(key)||promotionTrackPending.has(key))return {data:{duplicate:true}};
      promotionTrackPending.add(key);
      const r=await db.rpc('joint_track_school_promotion_event',{p_promotion_id:id,p_event_type:type,p_source:'home',p_metadata:{placement:'home_learning_feed',dedupe_key:key}});
      if(r.error)console.warn('Promotion event could not be tracked:',r.error.message);
      const result=Array.isArray(r.data)?r.data[0]:r.data;
      // Only persist client-side dedupe after the database accepted the event.
      // A business-level rejection (for example, ineligible/stopped) must not
      // masquerade as a successfully recorded impression, click, or view.
      if(!r.error && result?.ok !== false){try{localStorage.setItem(key,'1')}catch(_){}}
      else if(result?.message)console.warn('Promotion event was not recorded:',result.message);
      const current=paidPromotions.find(p=>String(p.id)===String(id));
      const serverSaysExhausted=!!(result?.stopped||result?.exhausted||String(result?.status||'').toLowerCase()==='exhausted'||
        (result?.remaining_budget!=null&&Number(result.remaining_budget)<=0)||
        (result?.remaining_amount!=null&&Number(result.remaining_amount)<=0));
      if(serverSaysExhausted || (current&&promotionBudgetReached({...current,...(result||{})}))) removePromotionFromFeed(id);
      else if(current&&result&&result.spent_amount!=null){
        Object.assign(current,{spent_amount:Number(result.spent_amount)});
        if(promotionBudgetReached(current)) removePromotionFromFeed(id);
      }
      return r
    }catch(e){console.warn('Promotion event could not be tracked:',e);return null}
    finally{if(key)promotionTrackPending.delete(key)}
  }
  function observePaidPromotions(feed){
    if(!('IntersectionObserver' in window))return;
    const io=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const id=entry.target.dataset.paidPromotion;if(id&&!trackedPromoImpressions.has(id)){trackedPromoImpressions.add(id);trackPromotion(id,'impression')}io.unobserve(entry.target)}},{threshold:0.35});
    feed.querySelectorAll('[data-paid-promotion]').forEach(n=>{if(!trackedPromoImpressions.has(n.dataset.paidPromotion))io.observe(n)});
  }
  document.addEventListener('click',async event=>{const link=event.target.closest('[data-promo-click]');if(!link)return;event.preventDefault();if(link.dataset.tracking==='1')return;link.dataset.tracking='1';const id=link.dataset.promoClick;const destination=link.href;link.setAttribute('aria-disabled','true');try{if(id)await trackPromotion(id,'click')}finally{location.href=destination}});
  function scheduleInject(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;inject()})}
  function inject(){
    const feed=document.getElementById('feed');
    if(!feed||(!opportunities.length&&!paidPromotions.length))return;
    // The discovery observer watches direct feed children. Disconnect it while
    // replacing learning cards so our own inserts/removals do not trigger an
    // endless reinjection loop that repeatedly destroys the reaction widgets.
    if(feedObserver)feedObserver.disconnect();
    try{
      feed.querySelectorAll('[data-learning-feed-card], [data-paid-promotion]').forEach(n=>n.remove());
      const posts=[...feed.children].filter(n=>n.matches('.post'));
      if(!posts.length){
        opportunities.slice(0,2).forEach(item=>{const card=document.createElement('div');card.innerHTML=cardHTML(item);feed.appendChild(card.firstElementChild)});
        paidPromotions.slice(0,4).forEach(p=>{const card=document.createElement('div');card.innerHTML=promotionHTML(p);feed.appendChild(card.firstElementChild)});
        observePaidPromotions(feed);
        return;
      }
      const positions=posts.length>=6?[2,5]:posts.length>=3?[2]:[posts.length-1];
      let offset=0;
      positions.forEach((pos,idx)=>{const item=opportunities[idx];if(!item)return;const card=document.createElement('div');card.innerHTML=cardHTML(item);const node=card.firstElementChild;const target=posts[Math.min(pos+offset,posts.length-1)];target.insertAdjacentElement('afterend',node);offset++});
      paidPromotions.slice(0,4).forEach(p=>{const card=document.createElement('div');card.innerHTML=promotionHTML(p);feed.appendChild(card.firstElementChild)});
      observePaidPromotions(feed);
    }finally{
      if(feedObserver&&feed.isConnected)feedObserver.observe(feed,{childList:true});
    }
  }
  function observe(){const feed=document.getElementById('feed');if(!feed)return;feedObserver=new MutationObserver(()=>scheduleInject());feedObserver.observe(feed,{childList:true});scheduleInject()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{observe();load()});else{observe();load()}
})();
