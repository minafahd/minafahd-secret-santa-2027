export interface Env {
  AUTH_DB: D1Database;
  FIREBASE_API_KEY: string;
  FIREBASE_PROJECT_ID: string;
  APP_ORIGINS: string;
  SESSION_ENCRYPTION_KEY: string;
  INDEX_PEPPER: string;
}

type FirebaseAuthResult = {
  localId: string;
  idToken: string;
  refreshToken: string;
  expiresIn: string;
  email?: string;
};

type AppProfile = {
  uid: string;
  eventId: string;
  username: string;
  fullName: string;
  phone: string;
  birthDate: string;
  gender: "male" | "female";
  registrationStatus: string;
  initialWishlist: string;
  consentAccepted: boolean;
  policyVersion: string;
  createdAt: string;
};

const EVENT_ID = "secret-santa-2027";
const POLICY_VERSION = "2027-v1";
const APP_SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function b64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", fromBase64(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function encryptAuth(env: Env, value: object): Promise<string> {
  const key = await crypto.subtle.importKey("raw", fromBase64(env.SESSION_ENCRYPTION_KEY), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return b64(combined);
}

async function decryptAuth<T>(env: Env, value: string): Promise<T> {
  const combined = fromBase64(value);
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);
  const key = await crypto.subtle.importKey("raw", fromBase64(env.SESSION_ENCRYPTION_KEY), "AES-GCM", false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return JSON.parse(new TextDecoder().decode(plaintext)) as T;
}

function normalizeUsername(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(value) ? value : null;
}

function normalizePhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[^0-9]/g, "");
  let normalized = digits;
  if (digits.length === 11 && digits.startsWith("01")) normalized = "20" + digits.slice(1);
  if (digits.length === 12 && digits.startsWith("201")) normalized = digits;
  if (!/^201[0125][0-9]{8}$/.test(normalized)) return null;
  return "+" + normalized;
}

function validAdultBirthDate(input: unknown): input is string {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return false;
  const birth = new Date(input + "T00:00:00.000Z");
  if (Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== input) return false;
  const today = new Date();
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = today.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < birth.getUTCDate())) age--;
  return age >= 18 && birth.getTime() <= today.getTime();
}

function parseFirestoreDocument(document: any): AppProfile | null {
  if (!document?.fields) return null;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(document.fields as Record<string, any>)) {
    const field = value as Record<string, unknown>;
    result[key] = field.stringValue ?? field.booleanValue ?? field.integerValue ?? field.timestampValue ?? null;
  }
  return result as AppProfile;
}

function firestoreFields(profile: AppProfile) {
  return {
    uid: { stringValue: profile.uid },
    eventId: { stringValue: profile.eventId },
    username: { stringValue: profile.username },
    fullName: { stringValue: profile.fullName },
    phone: { stringValue: profile.phone },
    birthDate: { stringValue: profile.birthDate },
    gender: { stringValue: profile.gender },
    registrationStatus: { stringValue: profile.registrationStatus },
    initialWishlist: { stringValue: profile.initialWishlist },
    consentAccepted: { booleanValue: profile.consentAccepted },
    policyVersion: { stringValue: profile.policyVersion },
    consentAcceptedAt: { timestampValue: new Date().toISOString() },
    createdAt: { timestampValue: profile.createdAt }
  };
}

async function firebaseAuth(env: Env, action: "signUp" | "signInWithPassword" | "delete", payload: Record<string, unknown>) {
  const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:" + action + "?key=" + encodeURIComponent(env.FIREBASE_API_KEY), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...payload, returnSecureToken: true })
  });
  const body = await response.json() as any;
  if (!response.ok) {
    const code = body?.error?.message || "AUTH_FAILED";
    throw new Error(code);
  }
  return body as FirebaseAuthResult;
}

async function deleteFirebaseUser(env: Env, idToken: string) {
  await firebaseAuth(env, "delete", { idToken }).catch(() => undefined);
}

async function writeProfile(env: Env, idToken: string, profile: AppProfile): Promise<boolean> {
  const url = "https://firestore.googleapis.com/v1/projects/" + env.FIREBASE_PROJECT_ID +
    "/databases/(default)/documents/profiles?documentId=" + encodeURIComponent(profile.uid);
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + idToken },
    body: JSON.stringify({ fields: firestoreFields(profile) })
  });
  return response.ok;
}

async function readProfile(env: Env, idToken: string, uid: string): Promise<AppProfile | null> {
  const url = "https://firestore.googleapis.com/v1/projects/" + env.FIREBASE_PROJECT_ID +
    "/databases/(default)/documents/profiles/" + encodeURIComponent(uid);
  const response = await fetch(url, { headers: { authorization: "Bearer " + idToken } });
  if (!response.ok) return null;
  return parseFirestoreDocument(await response.json());
}

async function createSession(env: Env, uid: string, auth: FirebaseAuthResult): Promise<string> {
  const sessionToken = b64(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256(sessionToken);
  const now = Math.floor(Date.now() / 1000);
  const encrypted = await encryptAuth(env, {
    idToken: auth.idToken,
    refreshToken: auth.refreshToken,
    idTokenExpiresAt: Date.now() + Number(auth.expiresIn || "3600") * 1000
  });
  await env.AUTH_DB.prepare(
    "INSERT INTO app_sessions (token_hash, uid, encrypted_auth, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(tokenHash, uid, encrypted, now + APP_SESSION_TTL_SECONDS, now).run();
  return sessionToken;
}

async function loadSession(request: Request, env: Env) {
  const header = request.headers.get("Authorization") || "";
  const sessionToken = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (sessionToken.length < 32 || sessionToken.length > 128) return null;
  const tokenHash = await sha256(sessionToken);
  const row = await env.AUTH_DB.prepare(
    "SELECT token_hash, uid, encrypted_auth, expires_at FROM app_sessions WHERE token_hash = ?"
  ).bind(tokenHash).first<any>();
  if (!row) return null;
  const now = Math.floor(Date.now() / 1000);
  if (Number(row.expires_at) <= now) {
    await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }

  let auth: { idToken: string; refreshToken: string; idTokenExpiresAt: number };
  try {
    auth = await decryptAuth(env, row.encrypted_auth);
  } catch {
    await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }

  if (auth.idTokenExpiresAt <= Date.now() + 120_000) {
    const response = await fetch("https://securetoken.googleapis.com/v1/token?key=" + encodeURIComponent(env.FIREBASE_API_KEY), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: auth.refreshToken })
    });
    const refreshed = await response.json() as any;
    if (!response.ok || !refreshed.id_token || !refreshed.refresh_token) return null;
    auth = {
      idToken: refreshed.id_token,
      refreshToken: refreshed.refresh_token,
      idTokenExpiresAt: Date.now() + Number(refreshed.expires_in || "3600") * 1000
    };
    const encrypted = await encryptAuth(env, auth);
    await env.AUTH_DB.prepare("UPDATE app_sessions SET encrypted_auth = ? WHERE token_hash = ?").bind(encrypted, tokenHash).run();
  }

  return { uid: String(row.uid), tokenHash, idToken: auth.idToken };
}

async function rateLimit(env: Env, key: string): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - 15 * 60;
  await env.AUTH_DB.prepare(
    "INSERT INTO auth_attempts (attempt_key, window_started_at, attempts) VALUES (?, ?, 1) " +
    "ON CONFLICT(attempt_key) DO UPDATE SET " +
    "attempts = CASE WHEN auth_attempts.window_started_at < ? THEN 1 ELSE auth_attempts.attempts + 1 END, " +
    "window_started_at = CASE WHEN auth_attempts.window_started_at < ? THEN excluded.window_started_at ELSE auth_attempts.window_started_at END"
  ).bind(key, now, windowStart, windowStart).run();
  const row = await env.AUTH_DB.prepare("SELECT attempts FROM auth_attempts WHERE attempt_key = ?").bind(key).first<any>();
  return Number(row?.attempts || 0) > 10;
}

async function rateKey(env: Env, label: string, ip: string) {
  return hmacHex(env.INDEX_PEPPER, label + ":" + ip);
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  const body = await request.json() as Record<string, unknown>;
  const username = normalizeUsername(body.username);
  const phone = normalizePhone(body.phone);
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const wishlist = typeof body.initialWishlist === "string" ? body.initialWishlist.trim() : "";
  const gender = body.gender;
  const birthDate = body.birthDate;

  if (!username) return json({ error: "INVALID_USERNAME", message: "اسم المستخدم يجب أن يكون 3 إلى 24 حرفاً إنجليزياً أو رقماً، ويمكن استخدام . _ -" }, 400);
  if (password.length < 10 || password.length > 128) return json({ error: "INVALID_PASSWORD", message: "كلمة المرور يجب ألا تقل عن 10 أحرف." }, 400);
  if (fullName.length < 2 || fullName.length > 100) return json({ error: "INVALID_NAME", message: "اكتب الاسم بالكامل." }, 400);
  if (!phone) return json({ error: "INVALID_PHONE", message: "أدخل رقم موبايل مصري صحيحاً." }, 400);
  if (!validAdultBirthDate(birthDate)) return json({ error: "AGE_RESTRICTION", message: "التسجيل متاح لمن بلغوا 18 سنة فقط." }, 400);
  if (gender !== "male" && gender !== "female") return json({ error: "INVALID_GENDER", message: "اختر النوع." }, 400);
  if (wishlist.length < 3 || wishlist.length > 2000) return json({ error: "INVALID_WISHLIST", message: "اكتب قائمة أمنيات مختصرة." }, 400);
  if (body.consentAccepted !== true) return json({ error: "CONSENT_REQUIRED", message: "يجب الموافقة على شروط المشاركة والخصوصية." }, 400);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimit(env, await rateKey(env, "register", ip))) {
    return json({ error: "RATE_LIMITED", message: "محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة." }, 429);
  }

  const phoneHash = await hmacHex(env.INDEX_PEPPER, phone);
  const existing = await env.AUTH_DB.prepare(
    "SELECT uid FROM identity_map WHERE username_normalized = ? OR phone_hash = ?"
  ).bind(username, phoneHash).first<any>();
  if (existing) return json({ error: "DUPLICATE_ACCOUNT", message: "اسم المستخدم أو رقم الموبايل مسجل بالفعل." }, 409);

  const randomAlias = "ss_" + b64(crypto.getRandomValues(new Uint8Array(24))).replace(/-/g, "").replace(/_/g, "");
  const authEmail = randomAlias + "@" + env.FIREBASE_PROJECT_ID + ".firebaseapp.com";
  let firebaseUser: FirebaseAuthResult;
  try {
    firebaseUser = await firebaseAuth(env, "signUp", { email: authEmail, password });
  } catch (error) {
    const message = String(error);
    if (message.includes("OPERATION_NOT_ALLOWED")) return json({ error: "AUTH_PROVIDER_DISABLED", message: "تسجيل البريد وكلمة المرور غير مفعل في Firebase." }, 503);
    if (message.includes("WEAK_PASSWORD")) return json({ error: "WEAK_PASSWORD", message: "كلمة المرور ضعيفة. استخدم كلمة مرور أقوى." }, 400);
    return json({ error: "REGISTRATION_FAILED", message: "تعذر إنشاء الحساب. حاول مرة أخرى." }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  try {
    await env.AUTH_DB.prepare(
      "INSERT INTO identity_map (uid, username_normalized, phone_hash, auth_email, registration_state, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)"
    ).bind(firebaseUser.localId, username, phoneHash, authEmail, now, now).run();
  } catch {
    await deleteFirebaseUser(env, firebaseUser.idToken);
    return json({ error: "DUPLICATE_ACCOUNT", message: "اسم المستخدم أو رقم الموبايل مسجل بالفعل." }, 409);
  }

  const profile: AppProfile = {
    uid: firebaseUser.localId,
    eventId: EVENT_ID,
    username,
    fullName,
    phone,
    birthDate,
    gender,
    registrationStatus: "pending",
    initialWishlist: wishlist,
    consentAccepted: true,
    policyVersion: POLICY_VERSION,
    createdAt: new Date().toISOString()
  };

  const stored = await writeProfile(env, firebaseUser.idToken, profile);
  if (!stored) {
    await env.AUTH_DB.prepare("DELETE FROM identity_map WHERE uid = ?").bind(firebaseUser.localId).run();
    await deleteFirebaseUser(env, firebaseUser.idToken);
    return json({ error: "PROFILE_CREATE_FAILED", message: "تعذر حفظ بيانات الملف الشخصي. لم يكتمل التسجيل." }, 503);
  }

  const sessionToken = await createSession(env, firebaseUser.localId, firebaseUser);
  return json({ ok: true, sessionToken, profile });
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  const body = await request.json() as Record<string, unknown>;
  const username = normalizeUsername(body.username);
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) return json({ error: "INVALID_CREDENTIALS", message: "اسم المستخدم أو كلمة المرور غير صحيحة." }, 400);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimit(env, await rateKey(env, "login:" + username, ip))) {
    return json({ error: "RATE_LIMITED", message: "محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة." }, 429);
  }

  const account = await env.AUTH_DB.prepare(
    "SELECT uid, auth_email FROM identity_map WHERE username_normalized = ? AND registration_state = 'active'"
  ).bind(username).first<any>();
  if (!account) return json({ error: "INVALID_CREDENTIALS", message: "اسم المستخدم أو كلمة المرور غير صحيحة." }, 401);

  let auth: FirebaseAuthResult;
  try {
    auth = await firebaseAuth(env, "signInWithPassword", { email: account.auth_email, password });
  } catch {
    return json({ error: "INVALID_CREDENTIALS", message: "اسم المستخدم أو كلمة المرور غير صحيحة." }, 401);
  }

  if (auth.localId !== account.uid) return json({ error: "INVALID_CREDENTIALS", message: "اسم المستخدم أو كلمة المرور غير صحيحة." }, 401);
  const profile = await readProfile(env, auth.idToken, account.uid);
  if (!profile) return json({ error: "PROFILE_NOT_FOUND", message: "الحساب يحتاج إلى مراجعة الإدارة." }, 403);
  const sessionToken = await createSession(env, account.uid, auth);
  return json({ ok: true, sessionToken, profile });
}

async function handleMe(request: Request, env: Env): Promise<Response> {
  const session = await loadSession(request, env);
  if (!session) return json({ error: "UNAUTHENTICATED", message: "انتهت الجلسة. سجل الدخول مرة أخرى." }, 401);
  const profile = await readProfile(env, session.idToken, session.uid);
  if (!profile) return json({ error: "PROFILE_NOT_FOUND", message: "لم يتم العثور على الملف الشخصي." }, 404);
  return json({ ok: true, profile });
}

async function handleLogout(request: Request, env: Env): Promise<Response> {
  const session = await loadSession(request, env);
  if (session) await env.AUTH_DB.prepare("DELETE FROM app_sessions WHERE token_hash = ?").bind(session.tokenHash).run();
  return json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const allowedOrigins = env.APP_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean);
    const origin = request.headers.get("Origin") || "";
    const allowed = allowedOrigins.includes(origin);
    const corsHeaders: HeadersInit = allowed ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    } : {};

    if (request.method === "OPTIONS") {
      return allowed ? new Response(null, { status: 204, headers: corsHeaders }) : new Response(null, { status: 403 });
    }
    if (origin && !allowed) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
    const url = new URL(request.url);

    try {
      if (url.pathname === "/health" && request.method === "GET") {
        return json({ ok: true, service: "secret-santa-2027-api", phase: 2 }, 200, corsHeaders);
      }
      if (url.pathname === "/auth/register" && request.method === "POST") return await handleRegister(request, env).then(response => withHeaders(response, corsHeaders));
      if (url.pathname === "/auth/login" && request.method === "POST") return await handleLogin(request, env).then(response => withHeaders(response, corsHeaders));
      if (url.pathname === "/auth/me" && request.method === "GET") return await handleMe(request, env).then(response => withHeaders(response, corsHeaders));
      if (url.pathname === "/auth/logout" && request.method === "POST") return await handleLogout(request, env).then(response => withHeaders(response, corsHeaders));
      return json({ error: "NOT_FOUND", message: "المسار غير موجود." }, 404, corsHeaders);
    } catch (error) {
      console.error("Request failed", { path: url.pathname, error: String(error) });
      return json({ error: "INTERNAL_ERROR", message: "حدث خطأ غير متوقع. حاول مرة أخرى." }, 500, corsHeaders);
    }
  }
};

function withHeaders(response: Response, headers: HeadersInit): Response {
  const merged = new Headers(response.headers);
  new Headers(headers).forEach((value, key) => merged.set(key, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
}
