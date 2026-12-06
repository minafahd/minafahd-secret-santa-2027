const API_BASE = (import.meta.env.VITE_API_BASE_URL || "https://secret-santa-2027-api.secret-santa-2027-badf8.workers.dev").replace(/\/$/, "");
const SESSION_KEY = "secretSanta2027Session";

export type AdminRole = "participant" | "super_admin" | "registration_admin" | "circle_admin" | "chat_moderator" | "photo_admin";
export type RegistrationStatus = "incomplete" | "pending" | "approved" | "rejected" | "suspended";
export type AdminParticipantStatus = Exclude<RegistrationStatus, "incomplete">;

export type ParticipantProfile = {
  uid: string;
  eventId: string;
  username: string;
  fullName: string;
  phone: string;
  birthDate: string;
  gender: "male" | "female";
  registrationStatus: RegistrationStatus;
  initialWishlist: string;
  createdAt: string;
  role?: AdminRole;
};

export type AdminParticipant = {
  uid: string;
  username: string;
  fullName: string;
  phone: string;
  birthDate: string;
  gender: "male" | "female";
  registrationStatus: AdminParticipantStatus;
  initialWishlist: string;
  createdAt: string;
};

export type AdminParticipantSummary = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  suspended: number;
};

export type AdminCircleMember = { uid: string; username: string; fullName: string };
export type CircleEligibleParticipant = { uid: string; username: string; fullName: string; gender: "male" | "female" };
export type AdminCircle = {
  id: string;
  name: string;
  gender: "male" | "female";
  isTest: boolean;
  status: "open" | "drawing" | "drawn" | "cancelled";
  createdAt: number;
  drawnAt: number | null;
  memberCount: number;
  members: AdminCircleMember[];
};
export type MySecretAssignment = {
  circleId: string;
  circleName: string;
  isTest: boolean;
  drawnAt: number;
  recipient: { fullName: string; initialWishlist: string };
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

export async function getAdminParticipants(filters: {
  page: number;
  status: "all" | AdminParticipantStatus;
  gender: "all" | "male" | "female";
  search: string;
  limit?: number;
}): Promise<{
  ok: boolean;
  items: AdminParticipant[];
  total: number;
  page: number;
  pageSize: number;
  summary: AdminParticipantSummary;
}> {
  const params = new URLSearchParams({
    page: String(filters.page),
    limit: String(filters.limit || 20),
    status: filters.status,
    gender: filters.gender,
    search: filters.search
  });
  return request<{ ok: boolean; items: AdminParticipant[]; total: number; page: number; pageSize: number; summary: AdminParticipantSummary }>("/admin/participants?" + params.toString());
}

export async function updateParticipantStatus(
  uid: string,
  status: AdminParticipantStatus,
  reason: string
): Promise<{ ok: boolean; participant: AdminParticipant }> {
  return request<{ ok: boolean; participant: AdminParticipant }>("/admin/participants/status", {
    method: "POST",
    body: JSON.stringify({ uid, status, reason })
  });
}


export async function getEligibleCircleParticipants(): Promise<{ ok: boolean; participants: CircleEligibleParticipant[] }> {
  return request<{ ok: boolean; participants: CircleEligibleParticipant[] }>("/admin/circles/eligible");
}

export async function getAdminCircles(): Promise<{ ok: boolean; circles: AdminCircle[] }> {
  return request<{ ok: boolean; circles: AdminCircle[] }>("/admin/circles");
}

export async function createAdminCircle(data: {
  name: string;
  gender: "male" | "female";
  isTest: boolean;
}): Promise<{ ok: boolean; circle: AdminCircle }> {
  return request<{ ok: boolean; circle: AdminCircle }>("/admin/circles", {
    method: "POST",
    body: JSON.stringify(data)
  });
}

export async function changeAdminCircleMember(
  circleId: string,
  uid: string,
  action: "add" | "remove"
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/admin/circles/members", {
    method: "POST",
    body: JSON.stringify({ circleId, uid, action })
  });
}

export async function drawAdminCircle(circleId: string): Promise<{
  ok: boolean;
  circle: { id: string; name: string; status: "drawn"; participantCount: number; isTest: boolean };
}> {
  return request<{ ok: boolean; circle: { id: string; name: string; status: "drawn"; participantCount: number; isTest: boolean } }>("/admin/circles/draw", {
    method: "POST",
    body: JSON.stringify({ circleId })
  });
}

export async function getMySecretAssignments(): Promise<{ ok: boolean; assignments: MySecretAssignment[] }> {
  return request<{ ok: boolean; assignments: MySecretAssignment[] }>("/matches/me");
}

export async function logoutParticipant(): Promise<void> {
  try {
    await request<{ ok: boolean }>("/auth/logout", { method: "POST", body: "{}" });
  } finally {
    sessionStorage.removeItem(SESSION_KEY);
  }
}
