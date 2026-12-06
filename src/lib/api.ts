const API_BASE = (import.meta.env.VITE_API_BASE_URL || "https://secret-santa-2027-api.secret-santa-2027-badf8.workers.dev").replace(/\/$/, "");
const SESSION_KEY = "secretSanta2027Session";

export type ParticipantProfile = {
  uid: string;
  eventId: string;
  username: string;
  fullName: string;
  phone: string;
  birthDate: string;
  gender: "male" | "female";
  registrationStatus: "incomplete" | "pending" | "approved" | "rejected" | "suspended";
  initialWishlist: string;
  createdAt: string;
};

type AuthResponse = { ok: boolean; sessionToken: string; profile: ParticipantProfile };
type ApiError = { message?: string; error?: string };

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const token = sessionStorage.getItem(SESSION_KEY);
  if (token) headers.set("Authorization", "Bearer " + token);

  let response: Response;
  try {
    response = await fetch(API_BASE + path, { ...init, headers, cache: "no-store" });
  } catch {
    throw new Error("تعذر الاتصال بالخادم. تأكد من اتصال الإنترنت وحاول مرة أخرى.");
  }

  const body = await response.json().catch(() => ({})) as ApiError & Record<string, unknown>;
  if (!response.ok) {
    if (response.status === 401) sessionStorage.removeItem(SESSION_KEY);
    throw new Error(body.message || "حدث خطأ أثناء تنفيذ الطلب.");
  }
  return body as T;
}

function saveSession(result: AuthResponse): ParticipantProfile {
  if (!result.sessionToken) throw new Error("لم يتم إنشاء جلسة الدخول.");
  sessionStorage.setItem(SESSION_KEY, result.sessionToken);
  return result.profile;
}

export async function registerParticipant(data: {
  username: string;
  password: string;
  fullName: string;
  phone: string;
  birthDate: string;
  gender: "male" | "female";
  initialWishlist: string;
  consentAccepted: boolean;
}): Promise<ParticipantProfile> {
  const result = await request<AuthResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(data)
  });
  return saveSession(result);
}

export async function loginParticipant(username: string, password: string): Promise<ParticipantProfile> {
  const result = await request<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
  return saveSession(result);
}

export async function getCurrentParticipant(): Promise<ParticipantProfile> {
  const result = await request<{ ok: boolean; profile: ParticipantProfile }>("/auth/me");
  return result.profile;
}

export async function logoutParticipant(): Promise<void> {
  try {
    await request<{ ok: boolean }>("/auth/logout", { method: "POST", body: "{}" });
  } finally {
    sessionStorage.removeItem(SESSION_KEY);
  }
}
