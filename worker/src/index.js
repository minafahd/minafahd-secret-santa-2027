import { sendWebPush } from "./webpush.js";
const POLICY="2027-v1", SESSION_TTL=1209600;
const DEFAULT_ADMIN_USERNAME="superadmin", DEFAULT_ADMIN_PASSWORD="admin12345678";
const eventId = env => String(env.EVENT_ID || "secret-santa-2027");
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const b64=b=>{let s="";for(const x of b)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");};
const un64=s=>{s=s.replace(/-/g,"+").replace(/_/g,"/");const x=atob(s+"=".repeat((4-s.length%4)%4));return Uint8Array.from(x,c=>c.charCodeAt(0));};
async function sha(s){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");}
async function mac(env,s){const k=await crypto.subtle.importKey("raw",un64(env.INDEX_PEPPER),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");}
async function seal(env,v){const k=await crypto.subtle.importKey("raw",un64(env.SESSION_ENCRYPTION_KEY),"AES-GCM",false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12)),c=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,new TextEncoder().encode(JSON.stringify(v))),a=new Uint8Array(12+c.byteLength);a.set(iv);a.set(new Uint8Array(c),12);return b64(a);}
async function unseal(env,v){const a=un64(v),iv=a.slice(0,12),c=a.slice(12),k=await crypto.subtle.importKey("raw",un64(env.SESSION_ENCRYPTION_KEY),"AES-GCM",false,["decrypt"]),p=await crypto.subtle.decrypt({name:"AES-GCM",iv},k,c);return JSON.parse(new TextDecoder().decode(p));}
function username(v){if(typeof v!=="string")return null;const s=v.trim().toLowerCase();return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(s)?s:null;}
function constantTimeTextEqual(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function phone(v){if(typeof v!=="string")return null;const d=v.replace(/\D/g,""),n=d.length===11&&d.startsWith("01")?"20"+d.slice(1):d;return /^201[0125][0-9]{8}$/.test(n)?"+"+n:null;}
function adult(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+"T00:00:00Z");if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==v)return false;const t=new Date();let a=t.getUTCFullYear()-d.getUTCFullYear();if(t.getUTCMonth()<d.getUTCMonth()||(t.getUTCMonth()===d.getUTCMonth()&&t.getUTCDate()<d.getUTCDate()))a--;return a>=18&&d.getTime()<=t.getTime();}
async function firebase(env,action,payload){const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:"+action+"?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...payload,returnSecureToken:true})}),j=await r.json();if(!r.ok)throw new Error(j?.error?.message||"AUTH_FAILED");return j;}
async function delAuth(env,token){await firebase(env,"delete",{idToken:token}).catch(()=>{});}
async function roleFor(env, uid) {
  const row = await env.AUTH_DB.prepare(
    "SELECT role FROM admin_roles WHERE uid=? AND event_id=? AND is_active=1"
  ).bind(uid, eventId(env)).first();
  return row?.role || "participant";
}

const ADMIN_STATUSES = new Set(["pending", "approved", "rejected", "suspended"]);


const STATUS_NOTIFICATIONS = {
  approved: { type: "registration_approved", title: "تم قبول طلب اشتراكك", body: "أصبحت مشاركتك مقبولة. تابع تفاصيل الحدث من حسابك." },
  rejected: { type: "registration_rejected", title: "تحديث طلب الاشتراك", body: "تم تحديث حالة طلب الاشتراك. تواصل مع إدارة الحدث لمعرفة التفاصيل." },
  suspended: { type: "registration_suspended", title: "تم إيقاف الحساب مؤقتًا", body: "تم إيقاف حسابك مؤقتًا. تواصل مع إدارة الحدث للمساعدة." },
  pending: { type: "registration_pending", title: "طلب الاشتراك قيد المراجعة", body: "تمت إعادة طلب اشتراكك إلى انتظار مراجعة الإدارة." }
};

function validPushEndpoint(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host === "web.push.apple.com" ||
    host === "api.push.apple.com" ||
    host === "wns.notify.windows.com" ||
    host.endsWith(".notify.windows.com");
}

function pushConfigured(env) {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
}

async function sendSubscriptions(env, subscriptions, payload) {
  if (!pushConfigured(env) || !subscriptions?.length) return 0;
  let attempted = 0;
  for (let start = 0; start < subscriptions.length; start += 20) {
    const batch = subscriptions.slice(start, start + 20);
    const results = await Promise.allSettled(batch.map(async subscription => {
      attempted += 1;
      const response = await sendWebPush({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth }
      }, payload, env);
      if (response.status === 404 || response.status === 410) {
        await env.AUTH_DB.prepare(
          "DELETE FROM push_subscriptions WHERE event_id=? AND endpoint=?"
        ).bind(eventId(env), subscription.endpoint).run();
      } else if (!response.ok) {
        console.warn("web_push_delivery_failed", response.status);
      }
      return response.ok;
    }));
    for (const result of results) {
      if (result.status === "rejected") console.warn("web_push_delivery_error", String(result.reason));
    }
  }
  return attempted;
}

async function isTestCircle(env, circleId) {
  const circle = await env.AUTH_DB.prepare(
    "SELECT is_test AS isTest FROM circles WHERE id=? AND event_id=?"
  ).bind(circleId, eventId(env)).first();
  return Number(circle?.isTest) === 1;
}

async function notifyChatParticipants(env, assignment, circleId, senderUid) {
  try {
    if (await isTestCircle(env, circleId)) return;
    const recipients = senderUid
      ? [senderUid === assignment.giverUid ? assignment.receiverUid : assignment.giverUid]
      : [assignment.giverUid, assignment.receiverUid];
    const uniqueRecipients = [...new Set(recipients)];
    for (const uid of uniqueRecipients) {
      try {
        await notifyUser(env, uid, {
          type: "chat_message",
          title: "رسالة جديدة في المحادثة السرية",
          body: "لديك رسالة جديدة في محادثة Secret Santa."
        });
      } catch (error) {
        console.warn("chat_notification_failed", String(error));
      }
    }
  } catch (error) {
    console.warn("chat_notification_setup_failed", String(error));
  }
}

async function notifyUser(env, uid, notification) {
  const now = Math.floor(Date.now() / 1000);
  const id = crypto.randomUUID();
  await env.AUTH_DB.prepare(
    "INSERT INTO notifications (id,event_id,uid,announcement_id,type,title,body,href,created_at) VALUES (?,?,?,NULL,?,?,?,?,?)"
  ).bind(id, eventId(env), uid, notification.type, notification.title, notification.body, notification.href || "/", now).run();

  try {
    const rows = await env.AUTH_DB.prepare(
      "SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE event_id=? AND uid=?"
    ).bind(eventId(env), uid).all();
    await sendSubscriptions(env, rows.results || [], {
      title: notification.title, body: notification.body,
      url: notification.href || "/", tag: notification.type
    });
  } catch (error) {
    console.warn("notification_push_failed", String(error));
  }
  return id;
}

async function listNotifications(req, env, session) {
  const [rows, count] = await Promise.all([
    env.AUTH_DB.prepare(
      "SELECT id,type,title,body,href,created_at AS createdAt,read_at AS readAt " +
      "FROM notifications WHERE event_id=? AND uid=? ORDER BY created_at DESC LIMIT 40"
    ).bind(eventId(env), session.uid).all(),
    env.AUTH_DB.prepare(
      "SELECT COUNT(*) AS unread FROM notifications WHERE event_id=? AND uid=? AND read_at IS NULL"
    ).bind(eventId(env), session.uid).first()
  ]);
  return reply({ ok: true, notifications: rows.results || [], unreadCount: Number(count?.unread || 0) });
}

async function markNotificationRead(req, env, session) {
  const body = await req.json();
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id || id.length > 100) return reply({ error: "INVALID_INPUT", message: "معرّف الإشعار غير صالح." }, 400);
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "UPDATE notifications SET read_at=? WHERE id=? AND event_id=? AND uid=? AND read_at IS NULL"
  ).bind(now, id, eventId(env), session.uid).run();
  return reply({ ok: true });
}

async function markAllNotificationsRead(env, session) {
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "UPDATE notifications SET read_at=? WHERE event_id=? AND uid=? AND read_at IS NULL"
  ).bind(now, eventId(env), session.uid).run();
  return reply({ ok: true });
}

async function savePushSubscription(req, env, session) {
  const body = await req.json();
  const subscription = body?.subscription || {};
  const endpoint = subscription.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!validPushEndpoint(endpoint) ||
      typeof p256dh !== "string" || !/^[A-Za-z0-9_-]{80,120}$/.test(p256dh) ||
      typeof auth !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(auth)) {
    return reply({ error: "INVALID_SUBSCRIPTION", message: "بيانات إشعارات المتصفح غير صالحة." }, 400);
  }
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  if (await limit(env, "push-subscription:" + session.uid, ip)) {
    return reply({ error: "RATE_LIMITED", message: "محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة." }, 429);
  }
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "INSERT INTO push_subscriptions (id,event_id,uid,endpoint,p256dh,auth,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?) " +
    "ON CONFLICT(event_id,endpoint) DO UPDATE SET uid=excluded.uid,p256dh=excluded.p256dh,auth=excluded.auth,updated_at=excluded.updated_at"
  ).bind(crypto.randomUUID(), eventId(env), session.uid, endpoint, p256dh, auth, now, now).run();
  return reply({ ok: true });
}

async function deletePushSubscription(req, env, session) {
  const body = await req.json();
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  if (!validPushEndpoint(endpoint)) return reply({ error: "INVALID_SUBSCRIPTION", message: "عنوان إشعارات المتصفح غير صالح." }, 400);
  await env.AUTH_DB.prepare(
    "DELETE FROM push_subscriptions WHERE event_id=? AND uid=? AND endpoint=?"
  ).bind(eventId(env), session.uid, endpoint).run();
  return reply({ ok: true });
}

async function createAdminAnnouncement(req, env, session) {
  const role = await roleFor(env, session.uid);
  if (!["super_admin", "event_admin"].includes(role)) {
    return reply({ error: "FORBIDDEN", message: "إرسال إعلانات الحدث متاح للأدمن الرئيسي ومدير الحدث فقط." }, 403);
  }
  const body = await req.json();
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const message = typeof body.body === "string" ? body.body.trim() : "";
  if (title.length < 4 || title.length > 100 || message.length < 5 || message.length > 1200) {
    return reply({ error: "INVALID_ANNOUNCEMENT", message: "اكتب عنوانًا من 4 إلى 100 حرف ورسالة من 5 إلى 1200 حرف." }, 400);
  }
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  if (await limit(env, "announcement:" + session.uid, ip)) {
    return reply({ error: "RATE_LIMITED", message: "تم إرسال إعلانات كثيرة. حاول مرة أخرى بعد 15 دقيقة." }, 429);
  }
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const result = await env.AUTH_DB.batch([
    env.AUTH_DB.prepare(
      "INSERT INTO event_announcements (id,event_id,author_uid,title,body,created_at) VALUES (?,?,?,?,?,?)"
    ).bind(id, eventId(env), session.uid, title, message, now),
    env.AUTH_DB.prepare(
      "INSERT INTO notifications (id,event_id,uid,announcement_id,type,title,body,href,created_at) " +
      "SELECT lower(hex(randomblob(16))),?,p.uid,?,'announcement',?,?, '/', ? " +
      "FROM participant_profiles p JOIN identity_map i ON i.uid=p.uid " +
      "WHERE p.event_id=? AND i.registration_state='active' AND p.registration_status IN ('pending','approved')"
    ).bind(eventId(env), id, title, message, now, eventId(env))
  ]);
  const recipientCount = Number(result?.[1]?.meta?.changes || 0);
  let pushAttempts = 0;
  try {
    const subscriptions = await env.AUTH_DB.prepare(
      "SELECT s.uid,s.endpoint,s.p256dh,s.auth FROM push_subscriptions s " +
      "JOIN participant_profiles p ON p.uid=s.uid AND p.event_id=s.event_id " +
      "JOIN identity_map i ON i.uid=s.uid " +
      "WHERE s.event_id=? AND i.registration_state='active' AND p.registration_status IN ('pending','approved') LIMIT 1000"
    ).bind(eventId(env)).all();
    pushAttempts = await sendSubscriptions(env, subscriptions.results || [], {
      title, body: message, url: "/", tag: "announcement-" + id
    });
  } catch (error) {
    console.warn("announcement_push_failed", String(error));
  }
  return reply({ ok: true, announcement: { id, title, body: message, createdAt: now }, recipientCount, pushAttempts }, 201);
}

async function listAdminAnnouncements(env, session) {
  const role = await roleFor(env, session.uid);
  if (!["super_admin", "event_admin"].includes(role)) {
    return reply({ error: "FORBIDDEN", message: "سجل إعلانات الحدث متاح للأدمن الرئيسي ومدير الحدث فقط." }, 403);
  }
  const rows = await env.AUTH_DB.prepare(
    "SELECT a.id,a.title,a.body,a.created_at AS createdAt,COUNT(n.id) AS recipientCount " +
    "FROM event_announcements a LEFT JOIN notifications n ON n.announcement_id=a.id " +
    "WHERE a.event_id=? GROUP BY a.id ORDER BY a.created_at DESC LIMIT 20"
  ).bind(eventId(env)).all();
  return reply({ ok: true, announcements: rows.results || [] });
}


async function indexParticipant(env, profile) {
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "INSERT INTO participant_profiles (uid,event_id,username,full_name,phone,birth_date,gender,registration_status,initial_wishlist,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET username=excluded.username,full_name=excluded.full_name,phone=excluded.phone,birth_date=excluded.birth_date,gender=excluded.gender,initial_wishlist=excluded.initial_wishlist,updated_at=excluded.updated_at"
  ).bind(
    profile.uid, eventId(env), profile.username, profile.fullName, profile.phone,
    profile.birthDate, profile.gender, profile.registrationStatus,
    profile.initialWishlist, profile.createdAt, now
  ).run();
  const row = await env.AUTH_DB.prepare(
    "SELECT registration_status FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(profile.uid, eventId(env)).first();
  return {
    ...profile,
    registrationStatus: row?.registration_status || profile.registrationStatus,
    role: await roleFor(env, profile.uid)
  };
}

async function listAdminParticipants(req, env, session) {
  const role = await roleFor(env, session.uid);
  if (!["super_admin", "registration_admin", "event_admin"].includes(role)) {
    return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية مراجعة التسجيلات." }, 403);
  }
  const url = new URL(req.url);
  const rawStatus = url.searchParams.get("status") || "all";
  const rawGender = url.searchParams.get("gender") || "all";
  if (rawStatus !== "all" && !ADMIN_STATUSES.has(rawStatus)) {
    return reply({ error: "INVALID_FILTER", message: "فلتر الحالة غير صالح." }, 400);
  }
  if (rawGender !== "all" && !["male", "female"].includes(rawGender)) {
    return reply({ error: "INVALID_FILTER", message: "فلتر النوع غير صالح." }, 400);
  }
  const page = Math.max(1, Math.min(10000, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const limit = Math.max(1, Math.min(50, Number.parseInt(url.searchParams.get("limit") || "20", 10) || 20));
  const search = (url.searchParams.get("search") || "").trim().slice(0, 80);
  const clauses = ["event_id=?"];
  const params = [eventId(env)];
  if (rawStatus !== "all") { clauses.push("registration_status=?"); params.push(rawStatus); }
  if (rawGender !== "all") { clauses.push("gender=?"); params.push(rawGender); }
  if (search) {
    clauses.push("(instr(lower(full_name),lower(?))>0 OR instr(lower(username),lower(?))>0 OR instr(phone,?)>0)");
    params.push(search, search, search);
  }
  const where = clauses.join(" AND ");
  const [countRow, rows, grouped] = await Promise.all([
    env.AUTH_DB.prepare("SELECT COUNT(*) AS total FROM participant_profiles WHERE " + where).bind(...params).first(),
    env.AUTH_DB.prepare(
      "SELECT uid,username,full_name AS fullName,phone,birth_date AS birthDate,gender,registration_status AS registrationStatus,initial_wishlist AS initialWishlist,created_at AS createdAt FROM participant_profiles WHERE " +
      where + " ORDER BY created_at DESC LIMIT ? OFFSET ?"
    ).bind(...params, limit, (page - 1) * limit).all(),
    env.AUTH_DB.prepare(
      "SELECT registration_status,COUNT(*) AS count FROM participant_profiles WHERE event_id=? GROUP BY registration_status"
    ).bind(eventId(env)).all()
  ]);
  const summary = { total: 0, pending: 0, approved: 0, rejected: 0, suspended: 0 };
  for (const row of grouped.results || []) {
    const key = row.registration_status;
    if (Object.prototype.hasOwnProperty.call(summary, key)) summary[key] = Number(row.count || 0);
    summary.total += Number(row.count || 0);
  }
  return reply({
    ok: true,
    items: rows.results || [],
    total: Number(countRow?.total || 0),
    page,
    pageSize: limit,
    summary
  });
}


async function getStoredFirebaseTokenForUser(env, uid) {
  const rows = await env.AUTH_DB.prepare(
    "SELECT token_hash,encrypted_auth FROM app_sessions WHERE uid=? ORDER BY created_at DESC LIMIT 10"
  ).bind(uid).all();
  for (const row of rows.results || []) {
    try {
      let auth = await unseal(env, row.encrypted_auth);
      if (!auth?.idToken || !auth?.refreshToken) continue;
      if (Number(auth.exp || 0) < Date.now() + 120000) {
        const refreshed = await fetch(
          "https://securetoken.googleapis.com/v1/token?key=" + encodeURIComponent(env.FIREBASE_API_KEY),
          {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: auth.refreshToken })
          }
        );
        const body = await refreshed.json().catch(() => ({}));
        if (!refreshed.ok || !body.id_token) continue;
        auth = {
          idToken: body.id_token,
          refreshToken: body.refresh_token,
          exp: Date.now() + Number(body.expires_in || 3600) * 1000
        };
        await env.AUTH_DB.prepare(
          "UPDATE app_sessions SET encrypted_auth=? WHERE token_hash=?"
        ).bind(await seal(env, auth), row.token_hash).run();
      }
      return auth.idToken;
    } catch {
      // Try another stored session. App access will still be blocked by deleting the D1 identity.
    }
  }
  return null;
}

async function deleteFirestoreProfile(env, idToken, uid) {
  const url = "https://firestore.googleapis.com/v1/projects/" + env.FIREBASE_PROJECT_ID +
    "/databases/(default)/documents/profiles/" + encodeURIComponent(uid);
  const response = await fetch(url, {
    method: "DELETE",
    headers: { authorization: "Bearer " + idToken }
  });
  return response.ok || response.status === 404;
}

async function deleteAdminParticipant(req, env, session) {
  const actorRole = await roleFor(env, session.uid);
  if (!["super_admin", "registration_admin", "event_admin"].includes(actorRole)) {
    return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية حذف المشاركين." }, 403);
  }

  const body = await req.json();
  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  if (!uid || uid.length > 128) {
    return reply({ error: "INVALID_INPUT", message: "معرّف المشارك غير صالح." }, 400);
  }
  if (uid === session.uid) {
    return reply({ error: "SELF_DELETE_NOT_ALLOWED", message: "لا يمكنك حذف حسابك الحالي من لوحة المشاركين." }, 409);
  }

  const target = await env.AUTH_DB.prepare(
    "SELECT uid,username,full_name AS fullName,registration_status AS registrationStatus FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, eventId(env)).first();
  if (!target) return reply({ error: "PARTICIPANT_NOT_FOUND", message: "المشارك غير موجود أو تم حذفه بالفعل." }, 404);

  const adminRole = await env.AUTH_DB.prepare(
    "SELECT role,is_active AS isActive FROM admin_roles WHERE uid=? AND event_id=?"
  ).bind(uid, eventId(env)).first();
  if (adminRole && (Number(adminRole.isActive) === 1 || adminRole.role === "super_admin")) {
    return reply({
      error: "ADMIN_ACCOUNT_PROTECTED",
      message: "هذا الحساب لديه صلاحية إدارية. اسحب الصلاحية من إدارة المشرفين أولاً، ثم احذف المشارك."
    }, 409);
  }

  const relatedCircles = await env.AUTH_DB.prepare(
    "SELECT c.id,c.name,c.status,c.published_at AS publishedAt FROM circles c WHERE c.event_id=? AND (" +
      "EXISTS (SELECT 1 FROM circle_members cm WHERE cm.circle_id=c.id AND cm.event_id=c.event_id AND cm.uid=?) OR " +
      "EXISTS (SELECT 1 FROM secret_assignments a WHERE a.circle_id=c.id AND a.event_id=c.event_id AND (a.giver_uid=? OR a.receiver_uid=?))) " +
      "ORDER BY c.created_at"
  ).bind(eventId(env), uid, uid, uid).all();
  const circles = relatedCircles.results || [];
  const publishedCircle = circles.find(circle => circle.publishedAt !== null && Number(circle.publishedAt) > 0);
  if (publishedCircle) {
    return reply({
      error: "PARTICIPANT_IN_PUBLISHED_CIRCLE",
      message: "لا يمكن حذف هذا المشارك لأنه مرتبط بقرعة منشورة في دائرة «" + publishedCircle.name +
        "». حذف عضو بعد النشر سيؤثر على نتائج ومحادثات باقي المشاركين. عالج الدائرة المنشورة أولاً."
    }, 409);
  }
  const busyCircle = circles.find(circle => circle.status === "drawing" || Number(circle.publishedAt) === 0);
  if (busyCircle) {
    return reply({
      error: "PARTICIPANT_CIRCLE_BUSY",
      message: "لا يمكن حذف المشارك الآن لأن الدائرة «" + busyCircle.name + "» يجري تجهيزها أو نشرها."
    }, 409);
  }

  // Capture one target auth token before removing app_sessions. It lets us clean up
  // the Firestore profile and Firebase Auth account where a stored session exists.
  const targetIdToken = await getStoredFirebaseTokenForUser(env, uid);
  const statements = [];
  for (const circle of circles) {
    statements.push(env.AUTH_DB.prepare(
      "DELETE FROM secret_messages WHERE circle_id=? AND event_id=?"
    ).bind(circle.id, eventId(env)));
    statements.push(env.AUTH_DB.prepare(
      "DELETE FROM secret_assignments WHERE circle_id=? AND event_id=?"
    ).bind(circle.id, eventId(env)));
    statements.push(env.AUTH_DB.prepare(
      "UPDATE circles SET status=CASE WHEN status='cancelled' THEN 'cancelled' ELSE 'open' END,drawn_at=NULL,published_at=NULL " +
      "WHERE id=? AND event_id=? AND published_at IS NULL AND status<>'drawing'"
    ).bind(circle.id, eventId(env)));
    statements.push(env.AUTH_DB.prepare(
      "DELETE FROM circle_members WHERE circle_id=? AND event_id=? AND uid=?"
    ).bind(circle.id, eventId(env), uid));
  }
  statements.push(env.AUTH_DB.prepare(
    "DELETE FROM circle_audit WHERE event_id=? AND (actor_uid=? OR instr(details,?)>0)"
  ).bind(eventId(env), uid, uid));
  statements.push(env.AUTH_DB.prepare(
    "DELETE FROM participant_status_audit WHERE event_id=? AND (target_uid=? OR actor_uid=?)"
  ).bind(eventId(env), uid, uid));
  statements.push(env.AUTH_DB.prepare(
    "DELETE FROM admin_role_audit WHERE event_id=? AND (target_uid=? OR actor=?)"
  ).bind(eventId(env), uid, uid));
  statements.push(env.AUTH_DB.prepare(
    "DELETE FROM admin_roles WHERE uid=? AND event_id=? AND is_active=0"
  ).bind(uid, eventId(env)));
  statements.push(env.AUTH_DB.prepare(
    "DELETE FROM app_sessions WHERE uid=?"
  ).bind(uid));
  statements.push(env.AUTH_DB.prepare(
    "DELETE FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, eventId(env)));
  statements.push(env.AUTH_DB.prepare(
    "DELETE FROM identity_map WHERE uid=?"
  ).bind(uid));
  await env.AUTH_DB.batch(statements);

  let firestoreProfileDeleted = false;
  let authAccountDeleted = false;
  if (targetIdToken) {
    try {
      firestoreProfileDeleted = await deleteFirestoreProfile(env, targetIdToken, uid);
    } catch (error) {
      console.error("participant_firestore_cleanup_failed", uid, String(error));
    }
    try {
      await firebase(env, "delete", { idToken: targetIdToken });
      authAccountDeleted = true;
    } catch (error) {
      console.error("participant_auth_cleanup_failed", uid, String(error));
    }
  }

  return reply({
    ok: true,
    deletedParticipant: { uid, username: target.username, fullName: target.fullName, previousStatus: target.registrationStatus },
    resetCircles: circles.length,
    firestoreProfileDeleted,
    authAccountDeleted,
    appAccessRevoked: true
  });
}


let googleServiceTokenCache = null;

function base64UrlJson(value) {
  return b64(new TextEncoder().encode(JSON.stringify(value)));
}

async function getFirebaseAdminAccessToken(env) {
  if (googleServiceTokenCache && googleServiceTokenCache.expiresAt > Date.now() + 60000) {
    return googleServiceTokenCache.token;
  }
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    throw new Error("FIREBASE_ADMIN_CREDENTIALS_NOT_CONFIGURED");
  }
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } catch {
    throw new Error("FIREBASE_ADMIN_CREDENTIALS_INVALID");
  }
  if (!serviceAccount.client_email || !serviceAccount.private_key ||
      serviceAccount.project_id !== env.FIREBASE_PROJECT_ID) {
    throw new Error("FIREBASE_ADMIN_CREDENTIALS_INVALID");
  }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64UrlJson({ alg: "RS256", typ: "JWT" }) + "." +
    base64UrlJson({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/identitytoolkit",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600
    });
  const pem = serviceAccount.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(pem);
  const keyBytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(unsigned)
  );
  const assertion = unsigned + "." + b64(new Uint8Array(signature));
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const tokenBody = await response.json().catch(() => ({}));
  if (!response.ok || !tokenBody.access_token) {
    throw new Error("FIREBASE_ADMIN_TOKEN_EXCHANGE_FAILED");
  }
  googleServiceTokenCache = {
    token: tokenBody.access_token,
    expiresAt: Date.now() + Number(tokenBody.expires_in || 3600) * 1000
  };
  return googleServiceTokenCache.token;
}

async function setFirebasePasswordAsAdmin(env, uid, password) {
  const accessToken = await getFirebaseAdminAccessToken(env);
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/projects/" +
      encodeURIComponent(env.FIREBASE_PROJECT_ID) + "/accounts:update",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + accessToken
      },
      body: JSON.stringify({ localId: uid, password })
    }
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.localId !== uid) {
    const code = result?.error?.status || result?.error?.message || "FIREBASE_PASSWORD_UPDATE_FAILED";
    throw new Error(String(code).slice(0, 120));
  }
}

function generateTemporaryPassword(length = 18) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const random = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(random, value => alphabet[value % alphabet.length]).join("");
}

async function resetParticipantPassword(req, env, session) {
  const actorRole = await roleFor(env, session.uid);
  if (!["super_admin", "registration_admin", "event_admin", "support_admin"].includes(actorRole)) {
    return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية إعادة تعيين كلمات مرور المشاركين." }, 403);
  }
  const body = await req.json();
  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  if (!uid || uid.length > 128 || uid === session.uid) {
    return reply({ error: "INVALID_INPUT", message: "اختر حساب مشارك صحيحًا. لا يمكن إعادة تعيين كلمة مرور حسابك من هذه الشاشة." }, 400);
  }
  const target = await env.AUTH_DB.prepare(
    "SELECT p.uid,p.username,p.full_name AS fullName FROM participant_profiles p JOIN identity_map i ON i.uid=p.uid AND i.registration_state='active' WHERE p.uid=? AND p.event_id=?"
  ).bind(uid, eventId(env)).first();
  if (!target) return reply({ error: "PARTICIPANT_NOT_FOUND", message: "لم يتم العثور على حساب نشط لهذا المشارك." }, 404);
  const targetRole = await roleFor(env, uid);
  if (targetRole === "super_admin" || (targetRole !== "participant" && actorRole !== "super_admin")) {
    return reply({
      error: "PROTECTED_ACCOUNT",
      message: targetRole === "super_admin"
        ? "لا يمكن إعادة تعيين كلمة مرور الأدمن الرئيسي من لوحة المشاركين."
        : "إعادة تعيين كلمات مرور المشرفين متاحة للأدمن الرئيسي فقط."
    }, 409);
  }

  const temporaryPassword = generateTemporaryPassword();
  try {
    await setFirebasePasswordAsAdmin(env, uid, temporaryPassword);
  } catch (error) {
    const code = String(error);
    console.error("participant_password_reset_failed", code);
    if (code.includes("FIREBASE_ADMIN_CREDENTIALS_NOT_CONFIGURED")) {
      return reply({ error: "PASSWORD_RESET_NOT_CONFIGURED", message: "ميزة إعادة تعيين كلمة المرور تحتاج إعداد صلاحية Firebase Admin للـ Worker أولاً." }, 503);
    }
    if (code.includes("FIREBASE_ADMIN_CREDENTIALS_INVALID")) {
      return reply({ error: "PASSWORD_RESET_CONFIG_INVALID", message: "إعداد Firebase Admin غير صحيح. راجع إعدادات Worker Secrets." }, 503);
    }
    return reply({ error: "PASSWORD_RESET_FAILED", message: "تعذر تحديث كلمة المرور في Firebase. راجع صلاحيات حساب الخدمة وحاول مرة أخرى." }, 502);
  }

  // Password resets sign out every device from this application.
  await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE uid=?").bind(uid).run();
  return reply({
    ok: true,
    participant: { uid: target.uid, username: target.username, fullName: target.fullName },
    temporaryPassword
  });
}

async function changeOwnPassword(req, env, session) {
  const body = await req.json();
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  if (currentPassword.length < 1 || newPassword.length < 10 || newPassword.length > 128) {
    return reply({ error: "INVALID_PASSWORD", message: "كلمة المرور الجديدة يجب أن تكون من 10 إلى 128 حرفًا." }, 400);
  }
  if (currentPassword === newPassword) {
    return reply({ error: "SAME_PASSWORD", message: "اختر كلمة مرور مختلفة عن الحالية." }, 400);
  }

  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  if (await limit(env, "password-change:" + session.uid, ip)) {
    return reply({ error: "RATE_LIMITED", message: "محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة." }, 429);
  }
  const identity = await env.AUTH_DB.prepare(
    "SELECT auth_email FROM identity_map WHERE uid=? AND registration_state='active'"
  ).bind(session.uid).first();
  if (!identity?.auth_email) {
    return reply({ error: "ACCOUNT_NOT_FOUND", message: "تعذر العثور على حسابك النشط." }, 404);
  }

  let verified;
  try {
    verified = await firebase(env, "signInWithPassword", {
      email: identity.auth_email,
      password: currentPassword
    });
  } catch {
    return reply({ error: "CURRENT_PASSWORD_INCORRECT", message: "كلمة المرور الحالية غير صحيحة." }, 401);
  }
  if (verified.localId !== session.uid) {
    return reply({ error: "CURRENT_PASSWORD_INCORRECT", message: "تعذر التحقق من كلمة المرور الحالية." }, 401);
  }

  let updated;
  try {
    updated = await firebase(env, "update", {
      idToken: verified.idToken,
      password: newPassword
    });
  } catch (error) {
    const code = String(error);
    if (code.includes("WEAK_PASSWORD")) {
      return reply({ error: "WEAK_PASSWORD", message: "كلمة المرور الجديدة ضعيفة. استخدم 10 أحرف على الأقل." }, 400);
    }
    if (code.includes("CREDENTIAL_TOO_OLD_LOGIN_AGAIN") || code.includes("INVALID_ID_TOKEN")) {
      return reply({ error: "REAUTHENTICATION_REQUIRED", message: "تعذر تأكيد تسجيل الدخول. اخرج من الحساب ثم ادخل مرة أخرى وحاول." }, 401);
    }
    return reply({ error: "PASSWORD_UPDATE_FAILED", message: "تعذر تغيير كلمة المرور في Firebase. حاول مرة أخرى." }, 502);
  }
  if (updated.localId !== session.uid || !updated.idToken || !updated.refreshToken) {
    return reply({ error: "PASSWORD_UPDATE_FAILED", message: "لم يؤكد Firebase اكتمال تغيير كلمة المرور." }, 502);
  }

  const now = Math.floor(Date.now() / 1000);
  const encryptedAuth = await seal(env, {
    idToken: updated.idToken,
    refreshToken: updated.refreshToken,
    exp: Date.now() + Number(updated.expiresIn || 3600) * 1000
  });
  const result = await env.AUTH_DB.batch([
    env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE uid=? AND token_hash<>?").bind(session.uid, session.hash),
    env.AUTH_DB.prepare("UPDATE app_sessions SET encrypted_auth=?,expires_at=? WHERE uid=? AND token_hash=?")
      .bind(encryptedAuth, now + SESSION_TTL, session.uid, session.hash)
  ]);
  const updatedSession = Number(result?.[1]?.meta?.changes || 0) === 1;
  return reply({
    ok: true,
    currentSessionPreserved: updatedSession,
    message: updatedSession
      ? "تم تغيير كلمة المرور وإغلاق الجلسات الأخرى."
      : "تم تغيير كلمة المرور. سجل الدخول مرة أخرى بكلمة المرور الجديدة."
  });
}

async function changeParticipantStatus(req, env, session) {
  const role = await roleFor(env, session.uid);
  if (!["super_admin", "registration_admin", "event_admin"].includes(role)) {
    return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية تعديل حالة التسجيل." }, 403);
  }
  const body = await req.json();
  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  const status = typeof body.status === "string" ? body.status : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!uid || uid.length > 128 || !ADMIN_STATUSES.has(status)) {
    return reply({ error: "INVALID_INPUT", message: "بيانات تغيير الحالة غير صالحة." }, 400);
  }
  if (reason.length > 250) {
    return reply({ error: "INVALID_REASON", message: "سبب القرار يجب ألا يزيد عن 250 حرفاً." }, 400);
  }
  const target = await env.AUTH_DB.prepare(
    "SELECT uid,username,full_name AS fullName,phone,birth_date AS birthDate,gender,registration_status AS registrationStatus,initial_wishlist AS initialWishlist,created_at AS createdAt FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, eventId(env)).first();
  if (!target) return reply({ error: "PARTICIPANT_NOT_FOUND", message: "لم يتم العثور على طلب التسجيل." }, 404);
  if (target.registrationStatus !== status) {
    const previousStatus = target.registrationStatus;
    const now = Math.floor(Date.now() / 1000);
    const auditReason = reason || "تعديل من لوحة الإدارة";
    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare(
        "INSERT INTO participant_status_audit (event_id,target_uid,old_status,new_status,actor_uid,reason,created_at) SELECT event_id,uid,registration_status,?,?,?,? FROM participant_profiles WHERE uid=? AND event_id=?"
      ).bind(status, session.uid, auditReason, now, uid, eventId(env)),
      env.AUTH_DB.prepare(
        "UPDATE participant_profiles SET registration_status=?,updated_at=? WHERE uid=? AND event_id=?"
      ).bind(status, now, uid, eventId(env))
    ]);
    const notification = STATUS_NOTIFICATIONS[status];
    if (notification && previousStatus !== status) {
      try { await notifyUser(env, uid, notification); }
      catch (error) { console.warn("registration_notification_failed", String(error)); }
    }
  }
  const updated = await env.AUTH_DB.prepare(
    "SELECT uid,username,full_name AS fullName,phone,birth_date AS birthDate,gender,registration_status AS registrationStatus,initial_wishlist AS initialWishlist,created_at AS createdAt FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, eventId(env)).first();
  return reply({ ok: true, participant: updated });
}



async function listAdminRoleUsers(req, env, session) {
  if (await roleFor(env, session.uid) !== "super_admin") {
    return reply({ error: "FORBIDDEN", message: "قائمة إدارة المشرفين متاحة للأدمن الرئيسي فقط." }, 403);
  }
  const url = new URL(req.url);
  const search = (url.searchParams.get("search") || "").trim().slice(0, 80);
  const status = url.searchParams.get("status") || "all";
  if (status !== "all" && !ADMIN_STATUSES.has(status)) {
    return reply({ error: "INVALID_FILTER", message: "فلتر حالة المستخدم غير صالح." }, 400);
  }
  const clauses = ["p.event_id=?"];
  const params = [eventId(env)];
  if (status !== "all") { clauses.push("p.registration_status=?"); params.push(status); }
  if (search) {
    clauses.push("(instr(lower(p.full_name),lower(?))>0 OR instr(lower(p.username),lower(?))>0)");
    params.push(search, search);
  }
  const rows = await env.AUTH_DB.prepare(
    "SELECT p.uid,p.username,p.full_name AS fullName,p.gender,p.registration_status AS registrationStatus,ar.role,ar.is_active AS isActive FROM participant_profiles p LEFT JOIN admin_roles ar ON ar.uid=p.uid AND ar.event_id=p.event_id WHERE " + clauses.join(" AND ") + " ORDER BY p.full_name LIMIT 500"
  ).bind(...params).all();
  return reply({ ok: true, users: (rows.results || []).map(row => ({
    ...row,
    isActive: Number(row.isActive || 0) === 1
  })) });
}

async function listSupportUsers(req, env, session) {
  const role = await roleFor(env, session.uid);
  if (!["super_admin", "support_admin"].includes(role)) {
    return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية مساعدة المستخدمين." }, 403);
  }
  const url = new URL(req.url);
  const search = (url.searchParams.get("search") || "").trim().slice(0, 80);
  const clauses = ["p.event_id=?", "i.registration_state='active'", "NOT EXISTS (SELECT 1 FROM admin_roles ar WHERE ar.uid=p.uid AND ar.event_id=p.event_id AND ar.is_active=1)"];
  const params = [eventId(env)];
  if (search) {
    clauses.push("(instr(lower(p.full_name),lower(?))>0 OR instr(lower(p.username),lower(?))>0)");
    params.push(search, search);
  }
  const rows = await env.AUTH_DB.prepare(
    "SELECT p.uid,p.username,p.full_name AS fullName,p.registration_status AS registrationStatus " +
    "FROM participant_profiles p JOIN identity_map i ON i.uid=p.uid WHERE " +
    clauses.join(" AND ") + " ORDER BY p.full_name LIMIT 50"
  ).bind(...params).all();
  return reply({ ok: true, users: rows.results || [] });
}

const ASSIGNABLE_ADMIN_ROLES = new Set(["super_admin", "event_admin", "registration_admin", "circle_admin", "chat_moderator", "support_admin"]);

async function listAdminRoles(env, session) {
  if (await roleFor(env, session.uid) !== "super_admin") {
    return reply({ error: "FORBIDDEN", message: "إدارة صلاحيات المشرفين متاحة للأدمن الرئيسي فقط." }, 403);
  }
  const rows = await env.AUTH_DB.prepare(
    "SELECT ar.uid,p.username,p.full_name AS fullName,ar.role,ar.is_active AS isActive,ar.granted_at AS grantedAt FROM admin_roles ar LEFT JOIN participant_profiles p ON p.uid=ar.uid AND p.event_id=ar.event_id WHERE ar.event_id=? ORDER BY CASE ar.role WHEN 'super_admin' THEN 0 ELSE 1 END, p.full_name"
  ).bind(eventId(env)).all();
  return reply({ ok: true, admins: (rows.results || []).map(row => ({ ...row, isActive: Number(row.isActive) === 1 })) });
}

async function changeAdminRole(req, env, session) {
  if (await roleFor(env, session.uid) !== "super_admin") {
    return reply({ error: "FORBIDDEN", message: "إدارة صلاحيات المشرفين متاحة للأدمن الرئيسي فقط." }, 403);
  }
  const body = await req.json();
  const action = body.action;
  const now = Math.floor(Date.now() / 1000);
  if (action === "grant") {
    const normalized = username(body.username);
    const role = typeof body.role === "string" ? body.role : "";
    if (!normalized || !ASSIGNABLE_ADMIN_ROLES.has(role)) {
      return reply({ error: "INVALID_INPUT", message: "اكتب اسم مستخدم صحيحاً واختر صلاحية متاحة." }, 400);
    }
    const target = await env.AUTH_DB.prepare(
      "SELECT uid,username,full_name AS fullName,registration_status AS registrationStatus FROM participant_profiles WHERE event_id=? AND lower(username)=?"
    ).bind(eventId(env), normalized).first();
    if (!target) return reply({ error: "PARTICIPANT_NOT_FOUND", message: "اسم المستخدم غير موجود. يجب إنشاء حساب للمشارك أولاً." }, 404);
    if (target.registrationStatus !== "approved") {
      return reply({ error: "PARTICIPANT_NOT_APPROVED", message: "يجب أن يكون حساب المشرف مقبولاً أولاً." }, 409);
    }
    if (target.uid === session.uid) {
      return reply({ error: "SELF_ROLE_CHANGE", message: "لا يمكن تغيير صلاحيتك من هذه الشاشة." }, 409);
    }
    const previous = await env.AUTH_DB.prepare(
      "SELECT role,is_active AS isActive FROM admin_roles WHERE uid=? AND event_id=?"
    ).bind(target.uid, eventId(env)).first();
    if (previous?.role === "super_admin" && Number(previous.isActive) === 1) {
      return reply({ error: "PROTECTED_ADMIN", message: "لا يمكن تعديل صلاحية الأدمن الرئيسي من هذه الشاشة." }, 409);
    }
    const statements = [];
    if (previous && Number(previous.isActive) === 1 && previous.role !== role) {
      statements.push(env.AUTH_DB.prepare(
        "INSERT INTO admin_role_audit (event_id,target_uid,role,action,actor,reason,created_at) VALUES (?,?,?,'revoked',?,?,?)"
      ).bind(eventId(env), target.uid, previous.role, session.uid, "استبدال الصلاحية", now));
    }
    statements.push(env.AUTH_DB.prepare(
      "INSERT INTO admin_roles (uid,event_id,role,is_active,granted_by,granted_at) VALUES (?,?,?,1,?,?) ON CONFLICT(uid,event_id) DO UPDATE SET role=excluded.role,is_active=1,granted_by=excluded.granted_by,granted_at=excluded.granted_at"
    ).bind(target.uid, eventId(env), role, session.uid, now));
    statements.push(env.AUTH_DB.prepare(
      "INSERT INTO admin_role_audit (event_id,target_uid,role,action,actor,reason,created_at) VALUES (?,?,?,'granted',?,?,?)"
    ).bind(eventId(env), target.uid, role, session.uid, "منح صلاحية من لوحة الأدمن الرئيسي", now));
    await env.AUTH_DB.batch(statements);
    return reply({ ok: true, admin: { uid: target.uid, username: target.username, fullName: target.fullName, role, isActive: true, grantedAt: now } });
  }
  if (action === "revoke") {
    const uid = typeof body.uid === "string" ? body.uid.trim() : "";
    if (!uid || uid.length > 128 || uid === session.uid) {
      return reply({ error: "INVALID_INPUT", message: "لا يمكن سحب صلاحيتك الحالية أو استخدام معرف غير صالح." }, 400);
    }
    const target = await env.AUTH_DB.prepare(
      "SELECT role,is_active AS isActive FROM admin_roles WHERE uid=? AND event_id=?"
    ).bind(uid, eventId(env)).first();
    if (!target || Number(target.isActive) !== 1) return reply({ error: "ADMIN_NOT_FOUND", message: "هذا المستخدم ليس مشرفاً نشطاً." }, 404);
    const revoke = await env.AUTH_DB.prepare(
      "UPDATE admin_roles SET is_active=0 WHERE uid=? AND event_id=? AND is_active=1 " +
      "AND (role<>'super_admin' OR (SELECT COUNT(*) FROM admin_roles WHERE event_id=? AND role='super_admin' AND is_active=1)>1)"
    ).bind(uid, eventId(env), eventId(env)).run();
    if (Number(revoke?.meta?.changes || 0) !== 1) {
      return reply({ error: target.role === "super_admin" ? "LAST_SUPER_ADMIN" : "ADMIN_NOT_FOUND", message: target.role === "super_admin" ? "لا يمكن سحب صلاحية آخر Super Admin نشط." : "تعذر سحب الصلاحية. حدّث القائمة وحاول مرة أخرى." }, 409);
    }
    await env.AUTH_DB.prepare(
      "INSERT INTO admin_role_audit (event_id,target_uid,role,action,actor,reason,created_at) VALUES (?,?,?,'revoked',?,?,?)"
    ).bind(eventId(env), uid, target.role, session.uid, "سحب الصلاحية من لوحة الأدمن الرئيسي", now).run();
    return reply({ ok: true });
  }
  return reply({ error: "INVALID_ACTION", message: "الإجراء غير صالح." }, 400);
}

async function requireCircleAdmin(env, uid) {
  const role = await roleFor(env, uid);
  return ["super_admin", "circle_admin", "event_admin"].includes(role) ? role : null;
}

async function listAdminCircles(env, session) {
  const role = await requireCircleAdmin(env, session.uid);
  if (!role) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية إدارة الدوائر." }, 403);
  const rows = await env.AUTH_DB.prepare(
    "SELECT c.id,c.name,c.gender,c.is_test AS isTest,c.status,c.created_at AS createdAt,c.drawn_at AS drawnAt,c.published_at AS publishedAt,COUNT(cm.uid) AS memberCount FROM circles c LEFT JOIN circle_members cm ON cm.circle_id=c.id AND cm.event_id=c.event_id WHERE c.event_id=? GROUP BY c.id ORDER BY c.created_at DESC"
  ).bind(eventId(env)).all();
  const memberRows = await env.AUTH_DB.prepare(
    "SELECT cm.circle_id AS circleId,cm.uid,p.username,p.full_name AS fullName FROM circle_members cm JOIN participant_profiles p ON p.uid=cm.uid AND p.event_id=cm.event_id WHERE cm.event_id=? ORDER BY p.full_name"
  ).bind(eventId(env)).all();
  const membersByCircle = new Map();
  for (const member of memberRows.results || []) {
    if (!membersByCircle.has(member.circleId)) membersByCircle.set(member.circleId, []);
    membersByCircle.get(member.circleId).push({
      uid: member.uid,
      username: member.username,
      fullName: member.fullName
    });
  }
  return reply({
    ok: true,
    circles: (rows.results || []).map(circle => ({
      ...circle,
      isTest: Number(circle.isTest) === 1,
      memberCount: Number(circle.memberCount || 0),
      members: membersByCircle.get(circle.id) || []
    }))
  });
}


async function listCircleEligibleParticipants(req, env, session) {
  const role = await requireCircleAdmin(env, session.uid);
  if (!role) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية عرض المشاركين للدوائر." }, 403);
  const url = new URL(req.url);
  const gender = url.searchParams.get("gender") || "all";
  if (gender !== "all" && !["male", "female"].includes(gender)) {
    return reply({ error: "INVALID_FILTER", message: "فلتر النوع غير صالح." }, 400);
  }
  const rows = gender === "all"
    ? await env.AUTH_DB.prepare(
        "SELECT uid,username,full_name AS fullName,gender FROM participant_profiles WHERE event_id=? AND registration_status='approved' ORDER BY full_name LIMIT 500"
      ).bind(eventId(env)).all()
    : await env.AUTH_DB.prepare(
        "SELECT uid,username,full_name AS fullName,gender FROM participant_profiles WHERE event_id=? AND registration_status='approved' AND gender=? ORDER BY full_name LIMIT 500"
      ).bind(eventId(env), gender).all();
  return reply({ ok: true, participants: rows.results || [] });
}

async function createAdminCircle(req, env, session) {
  const role = await requireCircleAdmin(env, session.uid);
  if (!role) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية إنشاء الدوائر." }, 403);
  const body = await req.json();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const gender = body.gender;
  const isTest = false;
  if (name.length < 3 || name.length > 60 || !["male", "female"].includes(gender)) {
    return reply({ error: "INVALID_INPUT", message: "أدخل اسم الدائرة واختر النوع." }, 400);
  }
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.batch([
    env.AUTH_DB.prepare(
      "INSERT INTO circles (id,event_id,name,gender,is_test,status,created_by,created_at) VALUES (?,?,?,?,?,'open',?,?)"
    ).bind(id, eventId(env), name, gender, isTest ? 1 : 0, session.uid, now),
    env.AUTH_DB.prepare(
      "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'created',?,?)"
    ).bind(eventId(env), id, session.uid, JSON.stringify({ name, gender, isTest }), now)
  ]);
  return reply({ ok: true, circle: { id, name, gender, isTest, status: "open", createdAt: now, drawnAt: null, publishedAt: null, memberCount: 0, members: [] } }, 201);
}

async function changeCircleMember(req, env, session) {
  const role = await requireCircleAdmin(env, session.uid);
  if (!role) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية إدارة أعضاء الدوائر." }, 403);
  const body = await req.json();
  const circleId = typeof body.circleId === "string" ? body.circleId.trim() : "";
  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  const action = body.action;
  if (!circleId || circleId.length > 80 || !uid || uid.length > 128 || !["add", "remove"].includes(action)) {
    return reply({ error: "INVALID_INPUT", message: "بيانات العضوية غير صالحة." }, 400);
  }
  const circle = await env.AUTH_DB.prepare(
    "SELECT id,name,gender,is_test,status FROM circles WHERE id=? AND event_id=?"
  ).bind(circleId, eventId(env)).first();
  if (!circle) return reply({ error: "CIRCLE_NOT_FOUND", message: "الدائرة غير موجودة." }, 404);
  if (circle.status !== "open") return reply({ error: "CIRCLE_LOCKED", message: "لا يمكن تعديل أعضاء دائرة بعد بدء أو اعتماد القرعة." }, 409);

  const now = Math.floor(Date.now() / 1000);
  if (action === "remove") {
    const result = await env.AUTH_DB.prepare(
      "DELETE FROM circle_members WHERE circle_id=? AND event_id=? AND uid=?"
    ).bind(circleId, eventId(env), uid).run();
    if (Number(result.meta?.changes || 0) > 0) {
      await env.AUTH_DB.prepare(
        "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'member_removed',?,?)"
      ).bind(eventId(env), circleId, session.uid, JSON.stringify({ uid }), now).run();
    }
    return reply({ ok: true });
  }

  const person = await env.AUTH_DB.prepare(
    "SELECT uid,gender,registration_status FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, eventId(env)).first();
  if (!person) return reply({ error: "PARTICIPANT_NOT_FOUND", message: "المشترك غير موجود في سجل المشاركين." }, 404);
  if (person.registration_status !== "approved") {
    return reply({ error: "PARTICIPANT_NOT_APPROVED", message: "يمكن إضافة المشتركين المقبولين فقط إلى الدائرة." }, 409);
  }
  if (person.gender !== circle.gender) {
    return reply({ error: "GENDER_MISMATCH", message: "نوع المشترك لا يطابق نوع الدائرة." }, 409);
  }
  const existing = await env.AUTH_DB.prepare(
    "SELECT c.name FROM circle_members cm JOIN circles c ON c.id=cm.circle_id AND c.event_id=cm.event_id WHERE cm.event_id=? AND cm.uid=? AND c.status<>'cancelled' AND c.id<>? LIMIT 1"
  ).bind(eventId(env), uid, circleId).first();
  if (existing) return reply({
    error: "ALREADY_IN_ANOTHER_CIRCLE",
    message: "هذا المشارك موجود بالفعل في دائرة «" + existing.name + "». احذفه من الدائرة القديمة أولاً قبل إضافته هنا."
  }, 409);
  try {
    await env.AUTH_DB.prepare(
      "INSERT INTO circle_members (circle_id,event_id,uid,is_test,added_by,added_at) VALUES (?,?,?,?,?,?)"
    ).bind(circleId, eventId(env), uid, Number(circle.is_test), session.uid, now).run();
  } catch {
    return reply({ error: "ALREADY_MEMBER", message: "المشترك موجود بالفعل في هذه الدائرة." }, 409);
  }
  await env.AUTH_DB.prepare(
    "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'member_added',?,?)"
  ).bind(eventId(env), circleId, session.uid, JSON.stringify({ uid }), now).run();
  return reply({ ok: true });
}

function secureRandomInt(maxExclusive) {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1) throw new Error("INVALID_RANDOM_RANGE");
  const range = 0x100000000;
  const ceiling = Math.floor(range / maxExclusive) * maxExclusive;
  const values = new Uint32Array(1);
  let value;
  do {
    crypto.getRandomValues(values);
    value = values[0];
  } while (value >= ceiling);
  return value % maxExclusive;
}

function secureShuffle(items) {
  const values = [...items];
  for (let i = values.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

async function drawAdminCircle(req, env, session) {
  const role = await requireCircleAdmin(env, session.uid);
  if (!role) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية إجراء القرعة." }, 403);
  const body = await req.json();
  const circleId = typeof body.circleId === "string" ? body.circleId.trim() : "";
  if (!circleId || circleId.length > 80) return reply({ error: "INVALID_INPUT", message: "معرّف الدائرة غير صالح." }, 400);
  const lock = await env.AUTH_DB.prepare(
    "UPDATE circles SET status='drawing' WHERE id=? AND event_id=? AND status='open'"
  ).bind(circleId, eventId(env)).run();
  if (Number(lock.meta?.changes || 0) !== 1) {
    const exists = await env.AUTH_DB.prepare(
      "SELECT status FROM circles WHERE id=? AND event_id=?"
    ).bind(circleId, eventId(env)).first();
    if (!exists) return reply({ error: "CIRCLE_NOT_FOUND", message: "الدائرة غير موجودة." }, 404);
    return reply({ error: "CIRCLE_NOT_OPEN", message: "هذه الدائرة تم قفلها أو إجراء القرعة لها بالفعل." }, 409);
  }
  try {
    const circle = await env.AUTH_DB.prepare(
      "SELECT id,name,gender,is_test FROM circles WHERE id=? AND event_id=?"
    ).bind(circleId, eventId(env)).first();
    const members = await env.AUTH_DB.prepare(
      "SELECT cm.uid,p.full_name AS fullName FROM circle_members cm JOIN participant_profiles p ON p.uid=cm.uid AND p.event_id=cm.event_id WHERE cm.circle_id=? AND cm.event_id=? AND p.registration_status='approved' AND p.gender=? ORDER BY cm.added_at,cm.uid"
    ).bind(circleId, eventId(env), circle.gender).all();
    const people = members.results || [];
    if (people.length < 2) {
      await env.AUTH_DB.prepare("UPDATE circles SET status='open' WHERE id=? AND event_id=? AND status='drawing'").bind(circleId, eventId(env)).run();
      return reply({ error: "NOT_ENOUGH_MEMBERS", message: "تحتاج الدائرة إلى مشتركين مقبولين اثنين على الأقل لإجراء القرعة." }, 409);
    }
    if (people.length > 150) {
      await env.AUTH_DB.prepare("UPDATE circles SET status='open' WHERE id=? AND event_id=? AND status='drawing'").bind(circleId, eventId(env)).run();
      return reply({ error: "CIRCLE_TOO_LARGE", message: "الحد الأقصى للدائرة الواحدة 150 مشتركاً في هذه المرحلة." }, 400);
    }
    const order = secureShuffle(people);
    const drawnAt = Math.floor(Date.now() / 1000);
    const statements = [];
    for (let i = 0; i < order.length; i++) {
      statements.push(env.AUTH_DB.prepare(
        "INSERT INTO secret_assignments (circle_id,event_id,giver_uid,receiver_uid,drawn_at) VALUES (?,?,?,?,?)"
      ).bind(circleId, eventId(env), order[i].uid, order[(i + 1) % order.length].uid, drawnAt));
    }
    statements.push(env.AUTH_DB.prepare(
      "UPDATE circles SET status='drawn',drawn_at=? WHERE id=? AND event_id=? AND status='drawing'"
    ).bind(drawnAt, circleId, eventId(env)));
    statements.push(env.AUTH_DB.prepare(
      "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'drawn',?,?)"
    ).bind(eventId(env), circleId, session.uid, JSON.stringify({ participantCount: order.length, algorithm: "secure_random_single_cycle_v1" }), drawnAt));
    await env.AUTH_DB.batch(statements);
    return reply({ ok: true, circle: { id: circleId, name: circle.name, status: "drawn", participantCount: order.length, isTest: Number(circle.is_test) === 1 } });
  } catch (error) {
    await env.AUTH_DB.prepare(
      "UPDATE circles SET status='open' WHERE id=? AND event_id=? AND status='drawing'"
    ).bind(circleId, eventId(env)).run().catch(() => {});
    throw error;
  }
}



async function deleteAdminCircle(req, env, session) {
  if (!await requireCircleAdmin(env, session.uid)) {
    return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية حذف الدوائر." }, 403);
  }
  const body = await req.json();
  const circleId = typeof body.circleId === "string" ? body.circleId.trim() : "";
  if (!circleId || circleId.length > 80) {
    return reply({ error: "INVALID_INPUT", message: "معرّف الدائرة غير صالح." }, 400);
  }
  const circle = await env.AUTH_DB.prepare(
    "SELECT id,name,is_test AS isTest,status,published_at AS publishedAt FROM circles WHERE id=? AND event_id=?"
  ).bind(circleId, eventId(env)).first();
  if (!circle) return reply({ error: "CIRCLE_NOT_FOUND", message: "الدائرة غير موجودة." }, 404);
  const isTestCircle = Number(circle.isTest) === 1;
  if (circle.publishedAt !== null && !isTestCircle) {
    return reply({ error: "CIRCLE_ALREADY_PUBLISHED", message: "لا يمكن حذف دائرة رسمية تم نشر قرعتها." }, 409);
  }
  if (circle.status === "drawing") {
    return reply({ error: "CIRCLE_BUSY", message: "الدائرة يجري تجهيزها الآن. حاول بعد انتهاء العملية." }, 409);
  }
  const lock = await env.AUTH_DB.prepare(
    "UPDATE circles SET status='cancelled',published_at=NULL WHERE id=? AND event_id=? AND status<>'drawing' AND (published_at IS NULL OR is_test=1)"
  ).bind(circleId, eventId(env)).run();
  if (Number(lock.meta?.changes || 0) !== 1) {
    return reply({ error: "CIRCLE_BUSY_OR_PUBLISHED", message: "تعذر حذف الدائرة لأنها بدأت النشر أو يجري تعديلها." }, 409);
  }
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.batch([
    env.AUTH_DB.prepare("DELETE FROM secret_messages WHERE circle_id=? AND event_id=?").bind(circleId, eventId(env)),
    env.AUTH_DB.prepare("DELETE FROM secret_assignments WHERE circle_id=? AND event_id=?").bind(circleId, eventId(env)),
    env.AUTH_DB.prepare("DELETE FROM circle_members WHERE circle_id=? AND event_id=?").bind(circleId, eventId(env)),
    env.AUTH_DB.prepare("INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'deleted',?,?)").bind(eventId(env), circleId, session.uid, JSON.stringify({ name: circle.name, previousStatus: circle.status }), now),
    env.AUTH_DB.prepare("DELETE FROM circles WHERE id=? AND event_id=? AND status='cancelled' AND published_at IS NULL").bind(circleId, eventId(env))
  ]);
  return reply({ ok: true, deletedCircle: { id: circleId, name: circle.name, wasTest: isTestCircle, wasPublished: circle.publishedAt !== null } });
}

async function listAdminCircleAssignments(req, env, session) {
  if (!await requireCircleAdmin(env, session.uid)) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية معاينة القرعة." }, 403);
  const circleId = new URL(req.url).searchParams.get("circleId") || "";
  const circle = await env.AUTH_DB.prepare(
    "SELECT id,name,status,published_at AS publishedAt FROM circles WHERE id=? AND event_id=?"
  ).bind(circleId, eventId(env)).first();
  if (!circle) return reply({ error: "CIRCLE_NOT_FOUND", message: "الدائرة غير موجودة." }, 404);
  if (circle.status !== "drawn") return reply({ error: "DRAW_NOT_READY", message: "جهّز القرعة أولاً لمعاينة التوزيع." }, 409);
  const rows = await env.AUTH_DB.prepare(
    "SELECT a.giver_uid AS giverUid,g.username AS giverUsername,g.full_name AS giverName,a.receiver_uid AS receiverUid,r.username AS receiverUsername,r.full_name AS receiverName FROM secret_assignments a JOIN participant_profiles g ON g.uid=a.giver_uid AND g.event_id=a.event_id JOIN participant_profiles r ON r.uid=a.receiver_uid AND r.event_id=a.event_id WHERE a.circle_id=? AND a.event_id=? ORDER BY g.full_name"
  ).bind(circleId, eventId(env)).all();
  return reply({ ok: true, circle: { id: circle.id, name: circle.name, publishedAt: circle.publishedAt }, assignments: rows.results || [] });
}

async function swapAdminCircleAssignments(req, env, session) {
  if (!await requireCircleAdmin(env, session.uid)) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية تعديل القرعة." }, 403);
  const body = await req.json();
  const circleId = typeof body.circleId === "string" ? body.circleId.trim() : "";
  const giverA = typeof body.giverA === "string" ? body.giverA.trim() : "";
  const giverB = typeof body.giverB === "string" ? body.giverB.trim() : "";
  if (!circleId || !giverA || !giverB || giverA === giverB) return reply({ error: "INVALID_INPUT", message: "اختر شخصين مختلفين لتبديل المستلمين." }, 400);
  const circle = await env.AUTH_DB.prepare(
    "SELECT status,published_at AS publishedAt FROM circles WHERE id=? AND event_id=?"
  ).bind(circleId, eventId(env)).first();
  if (!circle || circle.status !== "drawn") return reply({ error: "DRAW_NOT_READY", message: "لا توجد قرعة جاهزة لهذه الدائرة." }, 409);
  if (circle.publishedAt !== null) return reply({ error: "DRAW_PUBLISHED", message: "لا يمكن تعديل القرعة بعد بدء النشر." }, 409);
  const [a, b] = await Promise.all([
    env.AUTH_DB.prepare("SELECT receiver_uid AS receiverUid FROM secret_assignments WHERE circle_id=? AND event_id=? AND giver_uid=?").bind(circleId, eventId(env), giverA).first(),
    env.AUTH_DB.prepare("SELECT receiver_uid AS receiverUid FROM secret_assignments WHERE circle_id=? AND event_id=? AND giver_uid=?").bind(circleId, eventId(env), giverB).first()
  ]);
  if (!a || !b) return reply({ error: "ASSIGNMENT_NOT_FOUND", message: "لم يتم العثور على التوزيع المطلوب." }, 404);
  if (a.receiverUid === giverB || b.receiverUid === giverA) {
    return reply({ error: "SELF_MATCH_AFTER_SWAP", message: "هذا التبديل سيجعل أحد المشتركين يهدي لنفسه. اختر شخصين آخرين." }, 409);
  }
  const temp = "__swap__" + crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.batch([
    env.AUTH_DB.prepare("UPDATE secret_assignments SET receiver_uid=? WHERE circle_id=? AND event_id=? AND giver_uid=?").bind(temp, circleId, eventId(env), giverA),
    env.AUTH_DB.prepare("UPDATE secret_assignments SET receiver_uid=? WHERE circle_id=? AND event_id=? AND giver_uid=?").bind(a.receiverUid, circleId, eventId(env), giverB),
    env.AUTH_DB.prepare("UPDATE secret_assignments SET receiver_uid=? WHERE circle_id=? AND event_id=? AND giver_uid=?").bind(b.receiverUid, circleId, eventId(env), giverA),
    env.AUTH_DB.prepare("INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'assignment_swapped',?,?)").bind(eventId(env), circleId, session.uid, JSON.stringify({ giverA, giverB }), now)
  ]);
  return reply({ ok: true });
}

async function publishAdminCircleDraw(req, env, session) {
  if (!await requireCircleAdmin(env, session.uid)) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية نشر القرعة." }, 403);
  const body = await req.json();
  const circleId = typeof body.circleId === "string" ? body.circleId.trim() : "";
  if (!circleId) return reply({ error: "INVALID_INPUT", message: "معرّف الدائرة غير صالح." }, 400);
  const circle = await env.AUTH_DB.prepare(
    "SELECT name,status,published_at AS publishedAt,is_test AS isTest FROM circles WHERE id=? AND event_id=?"
  ).bind(circleId, eventId(env)).first();
  if (!circle) return reply({ error: "CIRCLE_NOT_FOUND", message: "الدائرة غير موجودة." }, 404);
  if (circle.status !== "drawn") return reply({ error: "DRAW_NOT_READY", message: "نفّذ القرعة واعرض توزيعها أولاً." }, 409);
  if (circle.publishedAt !== null) return reply({ error: "ALREADY_PUBLISHED", message: "تم بدء أو إتمام نشر القرعة بالفعل." }, 409);
  const lock = await env.AUTH_DB.prepare(
    "UPDATE circles SET published_at=0 WHERE id=? AND event_id=? AND status='drawn' AND published_at IS NULL"
  ).bind(circleId, eventId(env)).run();
  if (Number(lock.meta?.changes || 0) !== 1) return reply({ error: "ALREADY_PUBLISHED", message: "تم بدء نشر القرعة بالفعل." }, 409);
  try {
    const integrity = await env.AUTH_DB.prepare(
      "SELECT COUNT(*) AS total,COUNT(DISTINCT receiver_uid) AS receivers,SUM(CASE WHEN giver_uid=receiver_uid THEN 1 ELSE 0 END) AS selfMatches,(SELECT COUNT(*) FROM circle_members cm WHERE cm.circle_id=? AND cm.event_id=?) AS memberCount FROM secret_assignments WHERE circle_id=? AND event_id=?"
    ).bind(circleId, eventId(env), circleId, eventId(env)).first();
    if (Number(integrity?.total || 0) < 2 || Number(integrity?.total || 0) !== Number(integrity?.receivers || 0) || Number(integrity?.total || 0) !== Number(integrity?.memberCount || 0) || Number(integrity?.selfMatches || 0) !== 0) {
      await env.AUTH_DB.prepare("UPDATE circles SET published_at=NULL WHERE id=? AND event_id=? AND published_at=0").bind(circleId, eventId(env)).run();
      return reply({ error: "INVALID_DRAW", message: "توزيع القرعة غير مكتمل أو يحتوي على تعارض. لم يتم نشره." }, 409);
    }
    const now = Math.floor(Date.now() / 1000);
    const updated = await env.AUTH_DB.prepare(
      "UPDATE circles SET published_at=? WHERE id=? AND event_id=? AND status='drawn' AND published_at=0"
    ).bind(now, circleId, eventId(env)).run();
    if (Number(updated.meta?.changes || 0) !== 1) throw new Error("PUBLISH_LOCK_LOST");
    await env.AUTH_DB.prepare(
      "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'published',?,?)"
    ).bind(eventId(env), circleId, session.uid, JSON.stringify({ publishedAt: now, participantCount: Number(integrity.total) }), now).run();

    if (Number(circle.isTest) !== 1) {
      try {
        const title = "القرعة جاهزة 🎁";
        const message = "تم نشر القرعة في دائرة «" + circle.name + "». افتح حسابك لمعرفة الشخص المخصص لك.";
        await env.AUTH_DB.prepare(
          "INSERT INTO notifications (id,event_id,uid,announcement_id,type,title,body,href,created_at) " +
          "SELECT lower(hex(randomblob(16))),?,cm.uid,NULL,'draw_published',?,?, '/', ? " +
          "FROM circle_members cm JOIN participant_profiles p ON p.uid=cm.uid AND p.event_id=cm.event_id " +
          "WHERE cm.circle_id=? AND cm.event_id=? AND p.registration_status='approved'"
        ).bind(eventId(env), title, message, now, circleId, eventId(env)).run();
        const subscriptions = await env.AUTH_DB.prepare(
          "SELECT s.uid,s.endpoint,s.p256dh,s.auth FROM push_subscriptions s " +
          "JOIN circle_members cm ON cm.uid=s.uid AND cm.event_id=s.event_id " +
          "WHERE s.event_id=? AND cm.circle_id=?"
        ).bind(eventId(env), circleId).all();
        await sendSubscriptions(env, subscriptions.results || [], { title, body: message, url: "/", tag: "draw-" + circleId });
      } catch (error) {
        console.warn("draw_notification_failed", String(error));
      }
    }
    return reply({ ok: true, publishedAt: now, participantCount: Number(integrity.total) });
  } catch (error) {
    await env.AUTH_DB.prepare("UPDATE circles SET published_at=NULL WHERE id=? AND event_id=? AND published_at=0").bind(circleId, eventId(env)).run().catch(() => {});
    throw error;
  }
}

async function getMySecretAssignments(env, session) {
  const person = await env.AUTH_DB.prepare(
    "SELECT registration_status FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(session.uid, eventId(env)).first();
  if (!person || person.registration_status !== "approved") {
    return reply({ error: "NOT_APPROVED", message: "نتيجة القرعة متاحة للمشتركين المقبولين فقط." }, 403);
  }
  const rows = await env.AUTH_DB.prepare(
    "SELECT c.id AS circleId,c.name AS circleName,c.is_test AS isTest,c.drawn_at AS drawnAt,p.full_name AS recipientName,p.initial_wishlist AS recipientWishlist FROM secret_assignments a JOIN circles c ON c.id=a.circle_id AND c.event_id=a.event_id JOIN participant_profiles p ON p.uid=a.receiver_uid AND p.event_id=a.event_id WHERE a.event_id=? AND a.giver_uid=? AND c.status='drawn' AND c.published_at > 0 ORDER BY c.drawn_at DESC"
  ).bind(eventId(env), session.uid).all();
  return reply({
    ok: true,
    assignments: (rows.results || []).map(row => ({
      circleId: row.circleId,
      circleName: row.circleName,
      isTest: Number(row.isTest) === 1,
      drawnAt: row.drawnAt,
      recipient: {
        fullName: row.recipientName,
        initialWishlist: row.recipientWishlist
      }
    }))
  });
}



async function isApprovedParticipant(env, uid) {
  const row = await env.AUTH_DB.prepare(
    "SELECT registration_status FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, eventId(env)).first();
  return row?.registration_status === "approved";
}

const SANTA_CHAT_SENDER_UID = "__santa__";

async function requireChatAdmin(env, uid) {
  const role = await roleFor(env, uid);
  return ["super_admin", "event_admin", "chat_moderator"].includes(role) ? role : null;
}

async function getMyChatThreads(env, session) {
  if (!await isApprovedParticipant(env, session.uid)) return reply({ error: "NOT_APPROVED", message: "الشات متاح للمشتركين المقبولين فقط." }, 403);
  const rows = await env.AUTH_DB.prepare(
    "SELECT a.circle_id AS circleId,a.giver_uid AS giverUid,a.receiver_uid AS receiverUid,c.name AS circleName,c.is_test AS isTest,CASE WHEN a.giver_uid=? THEN r.full_name ELSE 'Secret Santa' END AS partnerName,CASE WHEN a.giver_uid=? THEN 'outgoing' ELSE 'incoming' END AS threadType,(SELECT m.body FROM secret_messages m WHERE m.circle_id=a.circle_id AND m.event_id=a.event_id AND m.giver_uid=a.giver_uid ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS lastMessage,(SELECT m.created_at FROM secret_messages m WHERE m.circle_id=a.circle_id AND m.event_id=a.event_id AND m.giver_uid=a.giver_uid ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS lastMessageAt,c.published_at AS publishedAt FROM secret_assignments a JOIN circles c ON c.id=a.circle_id AND c.event_id=a.event_id JOIN participant_profiles r ON r.uid=a.receiver_uid AND r.event_id=a.event_id WHERE a.event_id=? AND (a.giver_uid=? OR a.receiver_uid=?) AND c.published_at > 0 ORDER BY c.published_at DESC"
  ).bind(session.uid, session.uid, eventId(env), session.uid, session.uid).all();
  return reply({ ok: true, threads: (rows.results || []).map(row => ({
    circleId: row.circleId,
    giverUid: row.giverUid,
    receiverUid: row.receiverUid,
    threadId: row.circleId + "::" + row.giverUid,
    circleName: row.circleName,
    isTest: Number(row.isTest) === 1,
    threadType: row.threadType,
    partnerName: row.partnerName,
    lastMessage: row.lastMessage || "",
    lastMessageAt: row.lastMessageAt || null
  })) });
}

async function getAdminChatThreads(env, session) {
  if (!await requireChatAdmin(env, session.uid)) {
    return reply({ error: "FORBIDDEN", message: "ليست لديك صلاحية مشاهدة المحادثات." }, 403);
  }
  const rows = await env.AUTH_DB.prepare(
    "SELECT a.circle_id AS circleId,a.giver_uid AS giverUid,a.receiver_uid AS receiverUid,c.name AS circleName,g.full_name AS giverName,g.username AS giverUsername,r.full_name AS receiverName,r.username AS receiverUsername,(SELECT m.body FROM secret_messages m WHERE m.circle_id=a.circle_id AND m.event_id=a.event_id AND m.giver_uid=a.giver_uid ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS lastMessage,(SELECT m.created_at FROM secret_messages m WHERE m.circle_id=a.circle_id AND m.event_id=a.event_id AND m.giver_uid=a.giver_uid ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS lastMessageAt FROM secret_assignments a JOIN circles c ON c.id=a.circle_id AND c.event_id=a.event_id JOIN participant_profiles g ON g.uid=a.giver_uid AND g.event_id=a.event_id JOIN participant_profiles r ON r.uid=a.receiver_uid AND r.event_id=a.event_id WHERE a.event_id=? AND c.published_at > 0 ORDER BY c.published_at DESC,g.full_name LIMIT 1000"
  ).bind(eventId(env)).all();
  return reply({ ok: true, threads: (rows.results || []).map(row => ({
    ...row,
    threadId: row.circleId + "::" + row.giverUid,
    lastMessage: row.lastMessage || "",
    lastMessageAt: row.lastMessageAt || null
  })) });
}

async function loadChatAssignment(env, circleId, giverUid) {
  return env.AUTH_DB.prepare(
    "SELECT a.giver_uid AS giverUid,a.receiver_uid AS receiverUid,g.full_name AS giverName,r.full_name AS receiverName,c.published_at AS publishedAt FROM secret_assignments a JOIN circles c ON c.id=a.circle_id AND c.event_id=a.event_id JOIN participant_profiles g ON g.uid=a.giver_uid AND g.event_id=a.event_id JOIN participant_profiles r ON r.uid=a.receiver_uid AND r.event_id=a.event_id WHERE a.circle_id=? AND a.giver_uid=? AND a.event_id=? AND c.published_at > 0"
  ).bind(circleId, giverUid, eventId(env)).first();
}

async function loadChatRows(env, circleId, giverUid) {
  const rows = await env.AUTH_DB.prepare(
    "SELECT id,sender_uid AS senderUid,body,created_at AS createdAt FROM secret_messages WHERE circle_id=? AND event_id=? AND giver_uid=? ORDER BY created_at ASC,id ASC LIMIT 500"
  ).bind(circleId, eventId(env), giverUid).all();
  return rows.results || [];
}

async function getChatMessages(req, env, session) {
  const chatAdminRole = await requireChatAdmin(env, session.uid);
  const approved = await isApprovedParticipant(env, session.uid);
  if (!approved && !chatAdminRole) return reply({ error: "NOT_APPROVED", message: "الشات متاح للمشتركين المقبولين فقط." }, 403);
  const url = new URL(req.url);
  const circleId = url.searchParams.get("circleId") || "";
  const giverUid = url.searchParams.get("giverUid") || "";
  const assignment = await loadChatAssignment(env, circleId, giverUid);
  const participantInThread = Boolean(assignment && (session.uid === assignment.giverUid || session.uid === assignment.receiverUid));
  if (!assignment || (!participantInThread && !chatAdminRole)) {
    return reply({ error: "CHAT_NOT_AVAILABLE", message: "المحادثة غير متاحة لهذا الحساب أو لم يتم نشر القرعة بعد." }, 403);
  }
  const rows = await loadChatRows(env, circleId, giverUid);
  return reply({ ok: true, messages: rows.map(row => ({
    id: row.id,
    senderLabel: row.senderUid === SANTA_CHAT_SENDER_UID
      ? "بابانويل"
      : chatAdminRole && !participantInThread
        ? row.senderUid === assignment.giverUid ? assignment.giverName : row.senderUid === assignment.receiverUid ? assignment.receiverName : "مسؤول"
        : row.senderUid === session.uid ? "أنت" : session.uid === assignment.receiverUid ? "Secret Santa" : assignment.receiverName,
    body: row.body,
    createdAt: row.createdAt
  })) });
}

async function getAdminChatMessages(req, env, session) {
  if (!await requireChatAdmin(env, session.uid)) {
    return reply({ error: "FORBIDDEN", message: "ليست لديك صلاحية مشاهدة المحادثات." }, 403);
  }
  const url = new URL(req.url);
  const circleId = url.searchParams.get("circleId") || "";
  const giverUid = url.searchParams.get("giverUid") || "";
  const assignment = await loadChatAssignment(env, circleId, giverUid);
  if (!assignment) return reply({ error: "CHAT_NOT_AVAILABLE", message: "المحادثة غير موجودة أو القرعة لم تُنشر." }, 404);
  const rows = await loadChatRows(env, circleId, giverUid);
  return reply({ ok: true, messages: rows.map(row => ({
    id: row.id,
    senderLabel: row.senderUid === SANTA_CHAT_SENDER_UID
      ? "بابانويل"
      : row.senderUid === assignment.giverUid
        ? assignment.giverName
        : row.senderUid === assignment.receiverUid
          ? assignment.receiverName
          : "مسؤول",
    body: row.body,
    createdAt: row.createdAt
  })) });
}

async function sendChatMessage(req, env, session) {
  if (!await isApprovedParticipant(env, session.uid)) return reply({ error: "NOT_APPROVED", message: "الشات متاح للمشتركين المقبولين فقط." }, 403);
  const body = await req.json();
  const circleId = typeof body.circleId === "string" ? body.circleId.trim() : "";
  const giverUid = typeof body.giverUid === "string" ? body.giverUid.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!circleId || !giverUid || message.length < 1 || message.length > 2000) {
    return reply({ error: "INVALID_MESSAGE", message: "اكتب رسالة من حرف واحد إلى 2000 حرف." }, 400);
  }
  const assignment = await loadChatAssignment(env, circleId, giverUid);
  if (!assignment || (session.uid !== assignment.giverUid && session.uid !== assignment.receiverUid)) {
    return reply({ error: "CHAT_NOT_AVAILABLE", message: "المحادثة غير متاحة لهذا الحساب أو لم يتم نشر القرعة بعد." }, 403);
  }
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "INSERT INTO secret_messages (id,circle_id,event_id,giver_uid,receiver_uid,sender_uid,body,created_at) VALUES (?,?,?,?,?,?,?,?)"
  ).bind(id, circleId, eventId(env), giverUid, assignment.receiverUid, session.uid, message, now).run();
  await notifyChatParticipants(env, assignment, circleId, session.uid);
  return reply({ ok: true, message: { id, createdAt: now } }, 201);
}

async function sendAdminChatMessage(req, env, session) {
  if (!await requireChatAdmin(env, session.uid)) {
    return reply({ error: "FORBIDDEN", message: "ليست لديك صلاحية إرسال رسالة باسم بابانويل." }, 403);
  }
  const body = await req.json();
  const circleId = typeof body.circleId === "string" ? body.circleId.trim() : "";
  const giverUid = typeof body.giverUid === "string" ? body.giverUid.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!circleId || !giverUid || message.length < 1 || message.length > 2000) {
    return reply({ error: "INVALID_MESSAGE", message: "اكتب رسالة من حرف واحد إلى 2000 حرف." }, 400);
  }
  const assignment = await loadChatAssignment(env, circleId, giverUid);
  if (!assignment) return reply({ error: "CHAT_NOT_AVAILABLE", message: "المحادثة غير موجودة أو القرعة لم تُنشر." }, 404);
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "INSERT INTO secret_messages (id,circle_id,event_id,giver_uid,receiver_uid,sender_uid,body,created_at) VALUES (?,?,?,?,?,?,?,?)"
  ).bind(id, circleId, eventId(env), giverUid, assignment.receiverUid, SANTA_CHAT_SENDER_UID, message, now).run();
  await notifyChatParticipants(env, assignment, circleId, null);
  return reply({ ok: true, message: { id, createdAt: now }, senderLabel: "بابانويل" }, 201);
}

function decodeDoc(doc){if(!doc?.fields)return null;const o={};for(const [k,v] of Object.entries(doc.fields))o[k]=v.stringValue??v.booleanValue??v.timestampValue??v.integerValue??null;return o;}
async function readProfile(env,token,uid){const u="https://firestore.googleapis.com/v1/projects/"+env.FIREBASE_PROJECT_ID+"/databases/(default)/documents/profiles/"+encodeURIComponent(uid),r=await fetch(u,{headers:{authorization:"Bearer "+token}});return r.ok?decodeDoc(await r.json()):null;}
async function writeProfile(env,token,p){const f={};for(const k of ["uid","eventId","username","fullName","phone","birthDate","gender","registrationStatus","initialWishlist","policyVersion"])f[k]={stringValue:p[k]};f.consentAccepted={booleanValue:true};f.consentAcceptedAt={timestampValue:p.createdAt};f.createdAt={timestampValue:p.createdAt};const u="https://firestore.googleapis.com/v1/projects/"+env.FIREBASE_PROJECT_ID+"/databases/(default)/documents/profiles?documentId="+encodeURIComponent(p.uid),r=await fetch(u,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify({fields:f})});return r.ok;}
async function newSession(env,uid,a){const token=b64(crypto.getRandomValues(new Uint8Array(32))),h=await sha(token),now=Math.floor(Date.now()/1000),enc=await seal(env,{idToken:a.idToken,refreshToken:a.refreshToken,exp:Date.now()+Number(a.expiresIn||3600)*1000});await env.AUTH_DB.prepare("INSERT INTO app_sessions(token_hash,uid,encrypted_auth,expires_at,created_at) VALUES(?,?,?,?,?)").bind(h,uid,enc,now+SESSION_TTL,now).run();return token;}
async function getSession(req,env){const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;const token=h.slice(7).trim();if(token.length<32||token.length>128)return null;const hash=await sha(token),row=await env.AUTH_DB.prepare("SELECT uid,encrypted_auth,expires_at FROM app_sessions WHERE token_hash=?").bind(hash).first();if(!row)return null;if(Number(row.expires_at)<=Math.floor(Date.now()/1000)){await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE token_hash=?").bind(hash).run();return null;}let a;try{a=await unseal(env,row.encrypted_auth);}catch{return null;}if(a.exp<Date.now()+120000){const r=await fetch("https://securetoken.googleapis.com/v1/token?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"refresh_token",refresh_token:a.refreshToken})}),j=await r.json();if(!r.ok)return null;a={idToken:j.id_token,refreshToken:j.refresh_token,exp:Date.now()+Number(j.expires_in||3600)*1000};await env.AUTH_DB.prepare("UPDATE app_sessions SET encrypted_auth=? WHERE token_hash=?").bind(await seal(env,a),hash).run();}return {uid:String(row.uid),hash,idToken:a.idToken};}
async function limit(env,key,ip){const k=await mac(env,key+":"+ip),n=Math.floor(Date.now()/1000),edge=n-900;await env.AUTH_DB.prepare("INSERT INTO auth_attempts(attempt_key,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(attempt_key) DO UPDATE SET attempts=CASE WHEN auth_attempts.window_started_at<? THEN 1 ELSE auth_attempts.attempts+1 END,window_started_at=CASE WHEN auth_attempts.window_started_at<? THEN excluded.window_started_at ELSE auth_attempts.window_started_at END").bind(k,n,edge,edge).run();const r=await env.AUTH_DB.prepare("SELECT attempts FROM auth_attempts WHERE attempt_key=?").bind(k).first();return Number(r?.attempts||0)>10;}
async function register(req,env){const b=await req.json(),u=username(b.username),p=phone(b.phone),name=typeof b.fullName==="string"?b.fullName.trim():"",pw=typeof b.password==="string"?b.password:"",wish=typeof b.initialWishlist==="string"?b.initialWishlist.trim():"";if(!u)return reply({error:"INVALID_USERNAME",message:"اسم المستخدم من 3 إلى 24 حرفاً إنجليزياً أو رقماً، ويمكن استخدام . _ -."},400);if(u===DEFAULT_ADMIN_USERNAME){const setupKey=req.headers.get("X-Initial-Admin-Key")||"";if(!env.INITIAL_ADMIN_SETUP_KEY||!constantTimeTextEqual(setupKey,env.INITIAL_ADMIN_SETUP_KEY))return reply({error:"RESERVED_USERNAME",message:"اسم المستخدم superadmin محجوز لإنشاء المسؤول الأول من أداة الإعداد فقط."},403);const existingAdmin=await env.AUTH_DB.prepare("SELECT 1 AS found FROM admin_roles WHERE event_id=? AND role='super_admin' AND is_active=1 LIMIT 1").bind(eventId(env)).first();if(existingAdmin)return reply({error:"SUPER_ADMIN_ALREADY_EXISTS",message:"يوجد أدمن رئيسي بالفعل لهذا الحدث. لا يمكن تشغيل الإعداد الأول مرة أخرى."},409);if(pw!==DEFAULT_ADMIN_PASSWORD)return reply({error:"INVALID_DEFAULT_ADMIN_PASSWORD",message:"كلمة مرور حساب الإعداد الافتراضي غير مطابقة."},400);}if(pw.length<10||pw.length>128)return reply({error:"INVALID_PASSWORD",message:"كلمة المرور يجب ألا تقل عن 10 أحرف."},400);if(name.length<2||name.length>100)return reply({error:"INVALID_NAME",message:"اكتب الاسم بالكامل."},400);if(!p)return reply({error:"INVALID_PHONE",message:"أدخل رقم موبايل مصري صحيحاً."},400);if(!adult(b.birthDate))return reply({error:"AGE_RESTRICTION",message:"التسجيل متاح لمن بلغوا 18 سنة فقط."},400);if(!["male","female"].includes(b.gender))return reply({error:"INVALID_GENDER",message:"اختر النوع."},400);if(wish.length<3||wish.length>2000)return reply({error:"INVALID_WISHLIST",message:"اكتب قائمة أمنيات مختصرة."},400);if(b.consentAccepted!==true)return reply({error:"CONSENT_REQUIRED",message:"يجب الموافقة على الشروط وسياسة الخصوصية."},400);const ip=req.headers.get("CF-Connecting-IP")||"unknown";if(await limit(env,"register",ip))return reply({error:"RATE_LIMITED",message:"محاولات كثيرة. حاول بعد 15 دقيقة."},429);const ph=await mac(env,p),dup=await env.AUTH_DB.prepare("SELECT uid FROM identity_map WHERE username_normalized=? OR phone_hash=?").bind(u,ph).first();if(dup)return reply({error:"DUPLICATE_ACCOUNT",message:"اسم المستخدم أو رقم الموبايل مسجل بالفعل."},409);const alias="ss_"+b64(crypto.getRandomValues(new Uint8Array(24))).replace(/[-_]/g,""),email=alias+"@"+env.FIREBASE_PROJECT_ID+".firebaseapp.com";let a;try{a=await firebase(env,"signUp",{email,password:pw});}catch(e){const m=String(e),msg=m.includes("WEAK_PASSWORD")?"كلمة المرور ضعيفة.":m.includes("OPERATION_NOT_ALLOWED")?"مزود المصادقة غير مفعل في Firebase.":"تعذر إنشاء الحساب. حاول مرة أخرى.";return reply({error:"REGISTRATION_FAILED",message:msg},400);}const now=Math.floor(Date.now()/1000);try{await env.AUTH_DB.prepare("INSERT INTO identity_map(uid,username_normalized,phone_hash,auth_email,registration_state,created_at,updated_at) VALUES(?,?,?,?, 'active',?,?)").bind(a.localId,u,ph,email,now,now).run();}catch{await delAuth(env,a.idToken);return reply({error:"DUPLICATE_ACCOUNT",message:"اسم المستخدم أو رقم الموبايل مسجل بالفعل."},409);}const createdAt=new Date().toISOString(),profile={uid:a.localId,eventId:eventId(env),username:u,fullName:name,phone:p,birthDate:b.birthDate,gender:b.gender,registrationStatus:"pending",initialWishlist:wish,policyVersion:POLICY,createdAt};if(!await writeProfile(env,a.idToken,profile)){await env.AUTH_DB.prepare("DELETE FROM identity_map WHERE uid=?").bind(a.localId).run();await delAuth(env,a.idToken);return reply({error:"PROFILE_CREATE_FAILED",message:"تعذر حفظ البيانات. لم يكتمل التسجيل."},503);}const indexedProfile=await indexParticipant(env,profile);return reply({ok:true,sessionToken:await newSession(env,a.localId,a),profile:indexedProfile});}
async function login(req,env){const b=await req.json(),u=username(b.username),pw=typeof b.password==="string"?b.password:"";if(!u||!pw)return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);const ip=req.headers.get("CF-Connecting-IP")||"unknown";if(await limit(env,"login:"+u,ip))return reply({error:"RATE_LIMITED",message:"محاولات كثيرة. حاول بعد 15 دقيقة."},429);const row=await env.AUTH_DB.prepare("SELECT uid,auth_email FROM identity_map WHERE username_normalized=? AND registration_state='active'").bind(u).first();if(!row)return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);let a;try{a=await firebase(env,"signInWithPassword",{email:row.auth_email,password:pw});}catch{return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);}if(a.localId!==row.uid)return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);const profile=await readProfile(env,a.idToken,row.uid);if(!profile)return reply({error:"PROFILE_NOT_FOUND",message:"الحساب يحتاج إلى مراجعة الإدارة."},403);const indexedProfile=await indexParticipant(env,profile);return reply({ok:true,sessionToken:await newSession(env,row.uid,a),profile:indexedProfile});}
export default {async fetch(req,env){const origin=req.headers.get("Origin")||"",allowed=env.APP_ORIGINS.split(",").map(x=>x.trim()),cors=new Headers();if(allowed.includes(origin)){cors.set("Access-Control-Allow-Origin",origin);cors.set("Access-Control-Allow-Methods","GET, POST, OPTIONS");cors.set("Access-Control-Allow-Headers","Content-Type, Authorization");cors.set("Access-Control-Max-Age","86400");cors.set("Vary","Origin");}const done=r=>{const h=new Headers(r.headers);cors.forEach((v,k)=>h.set(k,v));return new Response(r.body,{status:r.status,headers:h});};if(req.method==="OPTIONS")return allowed.includes(origin)?done(new Response(null,{status:204})):new Response(null,{status:403});if(origin&&!allowed.includes(origin))return reply({error:"ORIGIN_NOT_ALLOWED"},403);const path=new URL(req.url).pathname;try{if(path==="/health"&&req.method==="GET")return done(reply({ok:true,service:"secret-santa-2027-api",phase:2}));
      if(path==="/notifications"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listNotifications(req,env,s));}
      if(path==="/notifications/read"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await markNotificationRead(req,env,s));}
      if(path==="/notifications/read-all"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await markAllNotificationsRead(env,s));}
      if(path==="/notifications/subscriptions"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await savePushSubscription(req,env,s));}
      if(path==="/notifications/subscriptions/delete"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await deletePushSubscription(req,env,s));}
      if(path==="/admin/announcements"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminAnnouncements(env,s));}
      if(path==="/admin/announcements"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await createAdminAnnouncement(req,env,s));}if(path==="/auth/register"&&req.method==="POST")return done(await register(req,env));if(path==="/auth/login"&&req.method==="POST")return done(await login(req,env));
      if(path==="/auth/password"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await changeOwnPassword(req,env,s));}if(path==="/auth/me"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));const p=await readProfile(env,s.idToken,s.uid);if(!p)return done(reply({error:"PROFILE_NOT_FOUND"},404));const indexedProfile=await indexParticipant(env,p);return done(reply({ok:true,profile:indexedProfile}));}if(path==="/admin/roles"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminRoles(env,s));}
      if(path==="/admin/roles/users"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminRoleUsers(req,env,s));}
      if(path==="/admin/support/users"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listSupportUsers(req,env,s));}
      if(path==="/admin/roles"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await changeAdminRole(req,env,s));}
      if(path==="/admin/access"&&req.method==="GET"){
        const s=await getSession(req,env);
        if(!s)return done(reply({error:"UNAUTHENTICATED"},401));
        const role=await roleFor(env,s.uid);
        if(role==="participant")return done(reply({error:"FORBIDDEN",message:"ليس لديك صلاحية دخول لوحة الإدارة."},403));
        return done(reply({ok:true,role,permissions:role==="super_admin"?["*"]:role==="event_admin"?["participants:read","participants:approve","participants:reject","participants:suspend","circles:manage","draw:manage","chat:read","chat:send"]:role==="registration_admin"?["participants:read","participants:approve","participants:reject","participants:suspend"]:role==="circle_admin"?["circles:manage","draw:manage"]:role==="chat_moderator"?["chat:read","chat:send","chat:moderate"]:role==="support_admin"?["users:search","passwords:reset"]:[]}));
      }
      if(path==="/admin/participants"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminParticipants(req,env,s));}
      if(path==="/admin/participants/status"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await changeParticipantStatus(req,env,s));}
      if(path==="/admin/participants/delete"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await deleteAdminParticipant(req,env,s));}
      if(path==="/admin/participants/reset-password"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await resetParticipantPassword(req,env,s));}
      if(path==="/admin/circles/eligible"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listCircleEligibleParticipants(req,env,s));}
      if(path==="/admin/circles"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminCircles(env,s));}
      if(path==="/admin/circles"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await createAdminCircle(req,env,s));}
      if(path==="/admin/circles/members"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await changeCircleMember(req,env,s));}
      if(path==="/admin/circles/delete"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await deleteAdminCircle(req,env,s));}
      if(path==="/admin/circles/draw"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await drawAdminCircle(req,env,s));}
      if(path==="/admin/circles/assignments"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminCircleAssignments(req,env,s));}
      if(path==="/admin/circles/swap"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await swapAdminCircleAssignments(req,env,s));}
      if(path==="/admin/circles/publish"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await publishAdminCircleDraw(req,env,s));}
      if(path==="/admin/chat/threads"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await getAdminChatThreads(env,s));}
      if(path==="/admin/chat/messages"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await getAdminChatMessages(req,env,s));}
      if(path==="/admin/chat/messages"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await sendAdminChatMessage(req,env,s));}
      if(path==="/chat/threads"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await getMyChatThreads(env,s));}
      if(path==="/chat/messages"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await getChatMessages(req,env,s));}
      if(path==="/chat/messages"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await sendChatMessage(req,env,s));}
      if(path==="/matches/me"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await getMySecretAssignments(env,s));}
      if(path==="/auth/logout"&&req.method==="POST"){const s=await getSession(req,env);if(s)await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE token_hash=?").bind(s.hash).run();return done(reply({ok:true}));}return done(reply({error:"NOT_FOUND"},404));}catch(e){console.error("api_error",path,String(e));return done(reply({error:"INTERNAL_ERROR",message:"حدث خطأ غير متوقع. حاول مرة أخرى."},500));}}};
