const EVENT_ID="secret-santa-2027", POLICY="2027-v1", SESSION_TTL=1209600;
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const b64=b=>{let s="";for(const x of b)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");};
const un64=s=>{s=s.replace(/-/g,"+").replace(/_/g,"/");const x=atob(s+"=".repeat((4-s.length%4)%4));return Uint8Array.from(x,c=>c.charCodeAt(0));};
async function sha(s){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");}
async function mac(env,s){const k=await crypto.subtle.importKey("raw",un64(env.INDEX_PEPPER),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");}
async function seal(env,v){const k=await crypto.subtle.importKey("raw",un64(env.SESSION_ENCRYPTION_KEY),"AES-GCM",false,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12)),c=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,new TextEncoder().encode(JSON.stringify(v))),a=new Uint8Array(12+c.byteLength);a.set(iv);a.set(new Uint8Array(c),12);return b64(a);}
async function unseal(env,v){const a=un64(v),iv=a.slice(0,12),c=a.slice(12),k=await crypto.subtle.importKey("raw",un64(env.SESSION_ENCRYPTION_KEY),"AES-GCM",false,["decrypt"]),p=await crypto.subtle.decrypt({name:"AES-GCM",iv},k,c);return JSON.parse(new TextDecoder().decode(p));}
function username(v){if(typeof v!=="string")return null;const s=v.trim().toLowerCase();return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(s)?s:null;}
function phone(v){if(typeof v!=="string")return null;const d=v.replace(/\D/g,""),n=d.length===11&&d.startsWith("01")?"20"+d.slice(1):d;return /^201[0125][0-9]{8}$/.test(n)?"+"+n:null;}
function adult(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+"T00:00:00Z");if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==v)return false;const t=new Date();let a=t.getUTCFullYear()-d.getUTCFullYear();if(t.getUTCMonth()<d.getUTCMonth()||(t.getUTCMonth()===d.getUTCMonth()&&t.getUTCDate()<d.getUTCDate()))a--;return a>=18&&d.getTime()<=t.getTime();}
async function firebase(env,action,payload){const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:"+action+"?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...payload,returnSecureToken:true})}),j=await r.json();if(!r.ok)throw new Error(j?.error?.message||"AUTH_FAILED");return j;}
async function delAuth(env,token){await firebase(env,"delete",{idToken:token}).catch(()=>{});}
async function roleFor(env, uid) {
  const row = await env.AUTH_DB.prepare(
    "SELECT role FROM admin_roles WHERE uid=? AND event_id=? AND is_active=1"
  ).bind(uid, EVENT_ID).first();
  return row?.role || "participant";
}

const ADMIN_STATUSES = new Set(["pending", "approved", "rejected", "suspended"]);

async function indexParticipant(env, profile) {
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "INSERT INTO participant_profiles (uid,event_id,username,full_name,phone,birth_date,gender,registration_status,initial_wishlist,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET username=excluded.username,full_name=excluded.full_name,phone=excluded.phone,birth_date=excluded.birth_date,gender=excluded.gender,initial_wishlist=excluded.initial_wishlist,updated_at=excluded.updated_at"
  ).bind(
    profile.uid, EVENT_ID, profile.username, profile.fullName, profile.phone,
    profile.birthDate, profile.gender, profile.registrationStatus,
    profile.initialWishlist, profile.createdAt, now
  ).run();
  const row = await env.AUTH_DB.prepare(
    "SELECT registration_status FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(profile.uid, EVENT_ID).first();
  return {
    ...profile,
    registrationStatus: row?.registration_status || profile.registrationStatus,
    role: await roleFor(env, profile.uid)
  };
}

async function listAdminParticipants(req, env, session) {
  const role = await roleFor(env, session.uid);
  if (!["super_admin", "registration_admin"].includes(role)) {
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
  const params = [EVENT_ID];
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
    ).bind(EVENT_ID).all()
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

async function changeParticipantStatus(req, env, session) {
  const role = await roleFor(env, session.uid);
  if (!["super_admin", "registration_admin"].includes(role)) {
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
  ).bind(uid, EVENT_ID).first();
  if (!target) return reply({ error: "PARTICIPANT_NOT_FOUND", message: "لم يتم العثور على طلب التسجيل." }, 404);
  if (target.registrationStatus !== status) {
    const now = Math.floor(Date.now() / 1000);
    const auditReason = reason || "تعديل من لوحة الإدارة";
    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare(
        "INSERT INTO participant_status_audit (event_id,target_uid,old_status,new_status,actor_uid,reason,created_at) SELECT event_id,uid,registration_status,?,?,?,? FROM participant_profiles WHERE uid=? AND event_id=?"
      ).bind(status, session.uid, auditReason, now, uid, EVENT_ID),
      env.AUTH_DB.prepare(
        "UPDATE participant_profiles SET registration_status=?,updated_at=? WHERE uid=? AND event_id=?"
      ).bind(status, now, uid, EVENT_ID)
    ]);
  }
  const updated = await env.AUTH_DB.prepare(
    "SELECT uid,username,full_name AS fullName,phone,birth_date AS birthDate,gender,registration_status AS registrationStatus,initial_wishlist AS initialWishlist,created_at AS createdAt FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, EVENT_ID).first();
  return reply({ ok: true, participant: updated });
}

async function requireCircleAdmin(env, uid) {
  const role = await roleFor(env, uid);
  return ["super_admin", "circle_admin"].includes(role) ? role : null;
}

async function listAdminCircles(env, session) {
  const role = await requireCircleAdmin(env, session.uid);
  if (!role) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية إدارة الدوائر." }, 403);
  const rows = await env.AUTH_DB.prepare(
    "SELECT c.id,c.name,c.gender,c.is_test AS isTest,c.status,c.created_at AS createdAt,c.drawn_at AS drawnAt,COUNT(cm.uid) AS memberCount FROM circles c LEFT JOIN circle_members cm ON cm.circle_id=c.id AND cm.event_id=c.event_id WHERE c.event_id=? GROUP BY c.id ORDER BY c.created_at DESC"
  ).bind(EVENT_ID).all();
  const memberRows = await env.AUTH_DB.prepare(
    "SELECT cm.circle_id AS circleId,cm.uid,p.username,p.full_name AS fullName FROM circle_members cm JOIN participant_profiles p ON p.uid=cm.uid AND p.event_id=cm.event_id WHERE cm.event_id=? ORDER BY p.full_name"
  ).bind(EVENT_ID).all();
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
      ).bind(EVENT_ID).all()
    : await env.AUTH_DB.prepare(
        "SELECT uid,username,full_name AS fullName,gender FROM participant_profiles WHERE event_id=? AND registration_status='approved' AND gender=? ORDER BY full_name LIMIT 500"
      ).bind(EVENT_ID, gender).all();
  return reply({ ok: true, participants: rows.results || [] });
}

async function createAdminCircle(req, env, session) {
  const role = await requireCircleAdmin(env, session.uid);
  if (!role) return reply({ error: "FORBIDDEN", message: "ليس لديك صلاحية إنشاء الدوائر." }, 403);
  const body = await req.json();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const gender = body.gender;
  const isTest = body.isTest !== false;
  if (name.length < 3 || name.length > 60 || !["male", "female"].includes(gender)) {
    return reply({ error: "INVALID_INPUT", message: "أدخل اسم الدائرة واختر النوع." }, 400);
  }
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.batch([
    env.AUTH_DB.prepare(
      "INSERT INTO circles (id,event_id,name,gender,is_test,status,created_by,created_at) VALUES (?,?,?,?,?,'open',?,?)"
    ).bind(id, EVENT_ID, name, gender, isTest ? 1 : 0, session.uid, now),
    env.AUTH_DB.prepare(
      "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'created',?,?)"
    ).bind(EVENT_ID, id, session.uid, JSON.stringify({ name, gender, isTest }), now)
  ]);
  return reply({ ok: true, circle: { id, name, gender, isTest, status: "open", createdAt: now, drawnAt: null, memberCount: 0, members: [] } }, 201);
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
  ).bind(circleId, EVENT_ID).first();
  if (!circle) return reply({ error: "CIRCLE_NOT_FOUND", message: "الدائرة غير موجودة." }, 404);
  if (circle.status !== "open") return reply({ error: "CIRCLE_LOCKED", message: "لا يمكن تعديل أعضاء دائرة بعد بدء أو اعتماد القرعة." }, 409);

  const now = Math.floor(Date.now() / 1000);
  if (action === "remove") {
    const result = await env.AUTH_DB.prepare(
      "DELETE FROM circle_members WHERE circle_id=? AND event_id=? AND uid=?"
    ).bind(circleId, EVENT_ID, uid).run();
    if (Number(result.meta?.changes || 0) > 0) {
      await env.AUTH_DB.prepare(
        "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'member_removed',?,?)"
      ).bind(EVENT_ID, circleId, session.uid, JSON.stringify({ uid }), now).run();
    }
    return reply({ ok: true });
  }

  const person = await env.AUTH_DB.prepare(
    "SELECT uid,gender,registration_status FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(uid, EVENT_ID).first();
  if (!person) return reply({ error: "PARTICIPANT_NOT_FOUND", message: "المشترك غير موجود في سجل المشاركين." }, 404);
  if (person.registration_status !== "approved") {
    return reply({ error: "PARTICIPANT_NOT_APPROVED", message: "يمكن إضافة المشتركين المقبولين فقط إلى الدائرة." }, 409);
  }
  if (person.gender !== circle.gender) {
    return reply({ error: "GENDER_MISMATCH", message: "نوع المشترك لا يطابق نوع الدائرة." }, 409);
  }
  if (Number(circle.is_test) === 0) {
    const existing = await env.AUTH_DB.prepare(
      "SELECT c.name FROM circle_members cm JOIN circles c ON c.id=cm.circle_id AND c.event_id=cm.event_id WHERE cm.event_id=? AND cm.uid=? AND c.is_test=0 AND c.status<>'cancelled' AND c.id<>? LIMIT 1"
    ).bind(EVENT_ID, uid, circleId).first();
    if (existing) return reply({ error: "ALREADY_IN_OFFICIAL_CIRCLE", message: "المشترك موجود بالفعل في دائرة رسمية أخرى." }, 409);
  }
  try {
    await env.AUTH_DB.prepare(
      "INSERT INTO circle_members (circle_id,event_id,uid,is_test,added_by,added_at) VALUES (?,?,?,?,?,?)"
    ).bind(circleId, EVENT_ID, uid, Number(circle.is_test), session.uid, now).run();
  } catch {
    return reply({ error: "ALREADY_MEMBER", message: "المشترك موجود بالفعل في هذه الدائرة." }, 409);
  }
  await env.AUTH_DB.prepare(
    "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'member_added',?,?)"
  ).bind(EVENT_ID, circleId, session.uid, JSON.stringify({ uid }), now).run();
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
  ).bind(circleId, EVENT_ID).run();
  if (Number(lock.meta?.changes || 0) !== 1) {
    const exists = await env.AUTH_DB.prepare(
      "SELECT status FROM circles WHERE id=? AND event_id=?"
    ).bind(circleId, EVENT_ID).first();
    if (!exists) return reply({ error: "CIRCLE_NOT_FOUND", message: "الدائرة غير موجودة." }, 404);
    return reply({ error: "CIRCLE_NOT_OPEN", message: "هذه الدائرة تم قفلها أو إجراء القرعة لها بالفعل." }, 409);
  }
  try {
    const circle = await env.AUTH_DB.prepare(
      "SELECT id,name,gender,is_test FROM circles WHERE id=? AND event_id=?"
    ).bind(circleId, EVENT_ID).first();
    const members = await env.AUTH_DB.prepare(
      "SELECT cm.uid,p.full_name AS fullName FROM circle_members cm JOIN participant_profiles p ON p.uid=cm.uid AND p.event_id=cm.event_id WHERE cm.circle_id=? AND cm.event_id=? AND p.registration_status='approved' AND p.gender=? ORDER BY cm.added_at,cm.uid"
    ).bind(circleId, EVENT_ID, circle.gender).all();
    const people = members.results || [];
    if (people.length < 2) {
      await env.AUTH_DB.prepare("UPDATE circles SET status='open' WHERE id=? AND event_id=? AND status='drawing'").bind(circleId, EVENT_ID).run();
      return reply({ error: "NOT_ENOUGH_MEMBERS", message: "تحتاج الدائرة إلى مشتركين مقبولين اثنين على الأقل لإجراء القرعة." }, 409);
    }
    if (people.length > 150) {
      await env.AUTH_DB.prepare("UPDATE circles SET status='open' WHERE id=? AND event_id=? AND status='drawing'").bind(circleId, EVENT_ID).run();
      return reply({ error: "CIRCLE_TOO_LARGE", message: "الحد الأقصى للدائرة الواحدة 150 مشتركاً في هذه المرحلة." }, 400);
    }
    const order = secureShuffle(people);
    const drawnAt = Math.floor(Date.now() / 1000);
    const statements = [];
    for (let i = 0; i < order.length; i++) {
      statements.push(env.AUTH_DB.prepare(
        "INSERT INTO secret_assignments (circle_id,event_id,giver_uid,receiver_uid,drawn_at) VALUES (?,?,?,?,?)"
      ).bind(circleId, EVENT_ID, order[i].uid, order[(i + 1) % order.length].uid, drawnAt));
    }
    statements.push(env.AUTH_DB.prepare(
      "UPDATE circles SET status='drawn',drawn_at=? WHERE id=? AND event_id=? AND status='drawing'"
    ).bind(drawnAt, circleId, EVENT_ID));
    statements.push(env.AUTH_DB.prepare(
      "INSERT INTO circle_audit (event_id,circle_id,actor_uid,action,details,created_at) VALUES (?,?,?,'drawn',?,?)"
    ).bind(EVENT_ID, circleId, session.uid, JSON.stringify({ participantCount: order.length, algorithm: "secure_random_single_cycle_v1" }), drawnAt));
    await env.AUTH_DB.batch(statements);
    return reply({ ok: true, circle: { id: circleId, name: circle.name, status: "drawn", participantCount: order.length, isTest: Number(circle.is_test) === 1 } });
  } catch (error) {
    await env.AUTH_DB.prepare(
      "UPDATE circles SET status='open' WHERE id=? AND event_id=? AND status='drawing'"
    ).bind(circleId, EVENT_ID).run().catch(() => {});
    throw error;
  }
}

async function getMySecretAssignments(env, session) {
  const person = await env.AUTH_DB.prepare(
    "SELECT registration_status FROM participant_profiles WHERE uid=? AND event_id=?"
  ).bind(session.uid, EVENT_ID).first();
  if (!person || person.registration_status !== "approved") {
    return reply({ error: "NOT_APPROVED", message: "نتيجة القرعة متاحة للمشتركين المقبولين فقط." }, 403);
  }
  const rows = await env.AUTH_DB.prepare(
    "SELECT c.id AS circleId,c.name AS circleName,c.is_test AS isTest,c.drawn_at AS drawnAt,p.full_name AS recipientName,p.initial_wishlist AS recipientWishlist FROM secret_assignments a JOIN circles c ON c.id=a.circle_id AND c.event_id=a.event_id JOIN participant_profiles p ON p.uid=a.receiver_uid AND p.event_id=a.event_id WHERE a.event_id=? AND a.giver_uid=? AND c.status='drawn' ORDER BY c.drawn_at DESC"
  ).bind(EVENT_ID, session.uid).all();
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

function decodeDoc(doc){if(!doc?.fields)return null;const o={};for(const [k,v] of Object.entries(doc.fields))o[k]=v.stringValue??v.booleanValue??v.timestampValue??v.integerValue??null;return o;}
async function readProfile(env,token,uid){const u="https://firestore.googleapis.com/v1/projects/"+env.FIREBASE_PROJECT_ID+"/databases/(default)/documents/profiles/"+encodeURIComponent(uid),r=await fetch(u,{headers:{authorization:"Bearer "+token}});return r.ok?decodeDoc(await r.json()):null;}
async function writeProfile(env,token,p){const f={};for(const k of ["uid","eventId","username","fullName","phone","birthDate","gender","registrationStatus","initialWishlist","policyVersion"])f[k]={stringValue:p[k]};f.consentAccepted={booleanValue:true};f.consentAcceptedAt={timestampValue:p.createdAt};f.createdAt={timestampValue:p.createdAt};const u="https://firestore.googleapis.com/v1/projects/"+env.FIREBASE_PROJECT_ID+"/databases/(default)/documents/profiles?documentId="+encodeURIComponent(p.uid),r=await fetch(u,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify({fields:f})});return r.ok;}
async function newSession(env,uid,a){const token=b64(crypto.getRandomValues(new Uint8Array(32))),h=await sha(token),now=Math.floor(Date.now()/1000),enc=await seal(env,{idToken:a.idToken,refreshToken:a.refreshToken,exp:Date.now()+Number(a.expiresIn||3600)*1000});await env.AUTH_DB.prepare("INSERT INTO app_sessions(token_hash,uid,encrypted_auth,expires_at,created_at) VALUES(?,?,?,?,?)").bind(h,uid,enc,now+SESSION_TTL,now).run();return token;}
async function getSession(req,env){const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;const token=h.slice(7).trim();if(token.length<32||token.length>128)return null;const hash=await sha(token),row=await env.AUTH_DB.prepare("SELECT uid,encrypted_auth,expires_at FROM app_sessions WHERE token_hash=?").bind(hash).first();if(!row)return null;if(Number(row.expires_at)<=Math.floor(Date.now()/1000)){await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE token_hash=?").bind(hash).run();return null;}let a;try{a=await unseal(env,row.encrypted_auth);}catch{return null;}if(a.exp<Date.now()+120000){const r=await fetch("https://securetoken.googleapis.com/v1/token?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"refresh_token",refresh_token:a.refreshToken})}),j=await r.json();if(!r.ok)return null;a={idToken:j.id_token,refreshToken:j.refresh_token,exp:Date.now()+Number(j.expires_in||3600)*1000};await env.AUTH_DB.prepare("UPDATE app_sessions SET encrypted_auth=? WHERE token_hash=?").bind(await seal(env,a),hash).run();}return {uid:String(row.uid),hash,idToken:a.idToken};}
async function limit(env,key,ip){const k=await mac(env,key+":"+ip),n=Math.floor(Date.now()/1000),edge=n-900;await env.AUTH_DB.prepare("INSERT INTO auth_attempts(attempt_key,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(attempt_key) DO UPDATE SET attempts=CASE WHEN auth_attempts.window_started_at<? THEN 1 ELSE auth_attempts.attempts+1 END,window_started_at=CASE WHEN auth_attempts.window_started_at<? THEN excluded.window_started_at ELSE auth_attempts.window_started_at END").bind(k,n,edge,edge).run();const r=await env.AUTH_DB.prepare("SELECT attempts FROM auth_attempts WHERE attempt_key=?").bind(k).first();return Number(r?.attempts||0)>10;}
async function register(req,env){const b=await req.json(),u=username(b.username),p=phone(b.phone),name=typeof b.fullName==="string"?b.fullName.trim():"",pw=typeof b.password==="string"?b.password:"",wish=typeof b.initialWishlist==="string"?b.initialWishlist.trim():"";if(!u)return reply({error:"INVALID_USERNAME",message:"اسم المستخدم من 3 إلى 24 حرفاً إنجليزياً أو رقماً، ويمكن استخدام . _ -."},400);if(pw.length<10||pw.length>128)return reply({error:"INVALID_PASSWORD",message:"كلمة المرور يجب ألا تقل عن 10 أحرف."},400);if(name.length<2||name.length>100)return reply({error:"INVALID_NAME",message:"اكتب الاسم بالكامل."},400);if(!p)return reply({error:"INVALID_PHONE",message:"أدخل رقم موبايل مصري صحيحاً."},400);if(!adult(b.birthDate))return reply({error:"AGE_RESTRICTION",message:"التسجيل متاح لمن بلغوا 18 سنة فقط."},400);if(!["male","female"].includes(b.gender))return reply({error:"INVALID_GENDER",message:"اختر النوع."},400);if(wish.length<3||wish.length>2000)return reply({error:"INVALID_WISHLIST",message:"اكتب قائمة أمنيات مختصرة."},400);if(b.consentAccepted!==true)return reply({error:"CONSENT_REQUIRED",message:"يجب الموافقة على الشروط وسياسة الخصوصية."},400);const ip=req.headers.get("CF-Connecting-IP")||"unknown";if(await limit(env,"register",ip))return reply({error:"RATE_LIMITED",message:"محاولات كثيرة. حاول بعد 15 دقيقة."},429);const ph=await mac(env,p),dup=await env.AUTH_DB.prepare("SELECT uid FROM identity_map WHERE username_normalized=? OR phone_hash=?").bind(u,ph).first();if(dup)return reply({error:"DUPLICATE_ACCOUNT",message:"اسم المستخدم أو رقم الموبايل مسجل بالفعل."},409);const alias="ss_"+b64(crypto.getRandomValues(new Uint8Array(24))).replace(/[-_]/g,""),email=alias+"@"+env.FIREBASE_PROJECT_ID+".firebaseapp.com";let a;try{a=await firebase(env,"signUp",{email,password:pw});}catch(e){const m=String(e),msg=m.includes("WEAK_PASSWORD")?"كلمة المرور ضعيفة.":m.includes("OPERATION_NOT_ALLOWED")?"مزود المصادقة غير مفعل في Firebase.":"تعذر إنشاء الحساب. حاول مرة أخرى.";return reply({error:"REGISTRATION_FAILED",message:msg},400);}const now=Math.floor(Date.now()/1000);try{await env.AUTH_DB.prepare("INSERT INTO identity_map(uid,username_normalized,phone_hash,auth_email,registration_state,created_at,updated_at) VALUES(?,?,?,?, 'active',?,?)").bind(a.localId,u,ph,email,now,now).run();}catch{await delAuth(env,a.idToken);return reply({error:"DUPLICATE_ACCOUNT",message:"اسم المستخدم أو رقم الموبايل مسجل بالفعل."},409);}const createdAt=new Date().toISOString(),profile={uid:a.localId,eventId:EVENT_ID,username:u,fullName:name,phone:p,birthDate:b.birthDate,gender:b.gender,registrationStatus:"pending",initialWishlist:wish,policyVersion:POLICY,createdAt};if(!await writeProfile(env,a.idToken,profile)){await env.AUTH_DB.prepare("DELETE FROM identity_map WHERE uid=?").bind(a.localId).run();await delAuth(env,a.idToken);return reply({error:"PROFILE_CREATE_FAILED",message:"تعذر حفظ البيانات. لم يكتمل التسجيل."},503);}const indexedProfile=await indexParticipant(env,profile);return reply({ok:true,sessionToken:await newSession(env,a.localId,a),profile:indexedProfile});}
async function login(req,env){const b=await req.json(),u=username(b.username),pw=typeof b.password==="string"?b.password:"";if(!u||!pw)return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);const ip=req.headers.get("CF-Connecting-IP")||"unknown";if(await limit(env,"login:"+u,ip))return reply({error:"RATE_LIMITED",message:"محاولات كثيرة. حاول بعد 15 دقيقة."},429);const row=await env.AUTH_DB.prepare("SELECT uid,auth_email FROM identity_map WHERE username_normalized=? AND registration_state='active'").bind(u).first();if(!row)return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);let a;try{a=await firebase(env,"signInWithPassword",{email:row.auth_email,password:pw});}catch{return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);}if(a.localId!==row.uid)return reply({error:"INVALID_CREDENTIALS",message:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);const profile=await readProfile(env,a.idToken,row.uid);if(!profile)return reply({error:"PROFILE_NOT_FOUND",message:"الحساب يحتاج إلى مراجعة الإدارة."},403);const indexedProfile=await indexParticipant(env,profile);return reply({ok:true,sessionToken:await newSession(env,row.uid,a),profile:indexedProfile});}
export default {async fetch(req,env){const origin=req.headers.get("Origin")||"",allowed=env.APP_ORIGINS.split(",").map(x=>x.trim()),cors=new Headers();if(allowed.includes(origin)){cors.set("Access-Control-Allow-Origin",origin);cors.set("Access-Control-Allow-Methods","GET, POST, OPTIONS");cors.set("Access-Control-Allow-Headers","Content-Type, Authorization");cors.set("Access-Control-Max-Age","86400");cors.set("Vary","Origin");}const done=r=>{const h=new Headers(r.headers);cors.forEach((v,k)=>h.set(k,v));return new Response(r.body,{status:r.status,headers:h});};if(req.method==="OPTIONS")return allowed.includes(origin)?done(new Response(null,{status:204})):new Response(null,{status:403});if(origin&&!allowed.includes(origin))return reply({error:"ORIGIN_NOT_ALLOWED"},403);const path=new URL(req.url).pathname;try{if(path==="/health"&&req.method==="GET")return done(reply({ok:true,service:"secret-santa-2027-api",phase:2}));if(path==="/auth/register"&&req.method==="POST")return done(await register(req,env));if(path==="/auth/login"&&req.method==="POST")return done(await login(req,env));if(path==="/auth/me"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));const p=await readProfile(env,s.idToken,s.uid);if(!p)return done(reply({error:"PROFILE_NOT_FOUND"},404));const indexedProfile=await indexParticipant(env,p);return done(reply({ok:true,profile:indexedProfile}));}if(path==="/admin/access"&&req.method==="GET"){
        const s=await getSession(req,env);
        if(!s)return done(reply({error:"UNAUTHENTICATED"},401));
        const role=await roleFor(env,s.uid);
        if(role==="participant")return done(reply({error:"FORBIDDEN",message:"ليس لديك صلاحية دخول لوحة الإدارة."},403));
        return done(reply({ok:true,role,permissions:role==="super_admin"?["*"]:role==="registration_admin"?["participants:read","participants:approve","participants:reject","participants:suspend"]:role==="circle_admin"?["circles:manage","draw:manage"]:role==="chat_moderator"?["chat:read","chat:moderate"]:["photos:moderate"]}));
      }
      if(path==="/admin/participants"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminParticipants(req,env,s));}
      if(path==="/admin/participants/status"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await changeParticipantStatus(req,env,s));}
      if(path==="/admin/circles/eligible"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listCircleEligibleParticipants(req,env,s));}
      if(path==="/admin/circles"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await listAdminCircles(env,s));}
      if(path==="/admin/circles"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await createAdminCircle(req,env,s));}
      if(path==="/admin/circles/members"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await changeCircleMember(req,env,s));}
      if(path==="/admin/circles/draw"&&req.method==="POST"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await drawAdminCircle(req,env,s));}
      if(path==="/matches/me"&&req.method==="GET"){const s=await getSession(req,env);if(!s)return done(reply({error:"UNAUTHENTICATED"},401));return done(await getMySecretAssignments(env,s));}
      if(path==="/auth/logout"&&req.method==="POST"){const s=await getSession(req,env);if(s)await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE token_hash=?").bind(s.hash).run();return done(reply({ok:true}));}return done(reply({error:"NOT_FOUND"},404));}catch(e){console.error("api_error",path,String(e));return done(reply({error:"INTERNAL_ERROR",message:"حدث خطأ غير متوقع. حاول مرة أخرى."},500));}}};
