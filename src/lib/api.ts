const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const SESSION_KEY = "secretSanta2027Session";

export type AdminRole = "participant" | "super_admin" | "event_admin" | "registration_admin" | "circle_admin" | "chat_moderator" | "support_admin";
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
  publishedAt: number | null;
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
export type AdminCircleAssignment = {
  giverUid: string;
  giverUsername: string;
  giverName: string;
  receiverUid: string;
  receiverUsername: string;
  receiverName: string;
};
export type SupportUser = {
  uid: string;
  username: string;
  fullName: string;
  registrationStatus: AdminParticipantStatus;
};

export type AdminRoleEntry = {
  uid: string;
  username: string;
  fullName: string;
  role: Exclude<AdminRole, "participant">;
  isActive: boolean;
  grantedAt: number;
};
export type AdminRoleUser = {
  uid: string;
  username: string;
  fullName: string;
  gender: "male" | "female";
  registrationStatus: AdminParticipantStatus;
  role: Exclude<AdminRole, "participant"> | null;
  isActive: boolean;
};
export type SecretChatThread = {
  circleId: string;
  giverUid: string;
  receiverUid: string;
  threadId: string;
  circleName: string;
  isTest: boolean;
  threadType: "outgoing" | "incoming";
  partnerName: string;
  lastMessage: string;
  lastMessageAt: number | null;
};
export type SecretChatMessage = {
  id: string;
  senderLabel: string;
  body: string;
  createdAt: number;
};
export type AdminChatThread = {
  circleId: string;
  giverUid: string;
  receiverUid: string;
  threadId: string;
  circleName: string;
  giverName: string;
  giverUsername: string;
  receiverName: string;
  receiverUsername: string;
  lastMessage: string;
  lastMessageAt: number | null;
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

export async function resetAdminParticipantPassword(uid: string): Promise<{
  ok: boolean;
  participant: { uid: string; username: string; fullName: string };
  temporaryPassword: string;
}> {
  return request("/admin/participants/reset-password", {
    method: "POST",
    body: JSON.stringify({ uid })
  });
}

export async function changeOwnPassword(currentPassword: string, newPassword: string): Promise<{
  ok: boolean;
  currentSessionPreserved: boolean;
  message: string;
}> {
  return request("/auth/password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword })
  });
}

export async function deleteAdminParticipant(uid: string): Promise<{
  ok: boolean;
  deletedParticipant: { uid: string; username: string; fullName: string; previousStatus: AdminParticipantStatus };
  resetCircles: number;
  firestoreProfileDeleted: boolean;
  authAccountDeleted: boolean;
  appAccessRevoked: boolean;
}> {
  return request("/admin/participants/delete", {
    method: "POST",
    body: JSON.stringify({ uid })
  });
}

export async function getAdminRoles(): Promise<{ ok: boolean; admins: AdminRoleEntry[] }> {
  return request<{ ok: boolean; admins: AdminRoleEntry[] }>("/admin/roles");
}

export async function getAdminRoleUsers(search = "", status: "all" | AdminParticipantStatus = "all"): Promise<{ ok: boolean; users: AdminRoleUser[] }> {
  const params = new URLSearchParams({ search, status });
  return request<{ ok: boolean; users: AdminRoleUser[] }>("/admin/roles/users?" + params.toString());
}

export async function getSupportUsers(search = ""): Promise<{ ok: boolean; users: SupportUser[] }> {
  const params = new URLSearchParams({ search });
  return request<{ ok: boolean; users: SupportUser[] }>("/admin/support/users?" + params.toString());
}

export async function changeAdminRole(data: {
  action: "grant" | "revoke";
  username?: string;
  role?: "super_admin" | "event_admin" | "registration_admin" | "circle_admin" | "chat_moderator" | "support_admin";
  uid?: string;
}): Promise<{ ok: boolean; admin?: AdminRoleEntry }> {
  return request<{ ok: boolean; admin?: AdminRoleEntry }>("/admin/roles", {
    method: "POST",
    body: JSON.stringify(data)
  });
}

export async function getAdminCircleAssignments(circleId: string): Promise<{
  ok: boolean;
  circle: { id: string; name: string; publishedAt: number | null };
  assignments: AdminCircleAssignment[];
}> {
  const params = new URLSearchParams({ circleId });
  return request<{ ok: boolean; circle: { id: string; name: string; publishedAt: number | null }; assignments: AdminCircleAssignment[] }>("/admin/circles/assignments?" + params.toString());
}

export async function swapAdminCircleAssignments(circleId: string, giverA: string, giverB: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/admin/circles/swap", {
    method: "POST",
    body: JSON.stringify({ circleId, giverA, giverB })
  });
}

export async function publishAdminCircleDraw(circleId: string): Promise<{ ok: boolean; publishedAt: number; participantCount: number }> {
  return request<{ ok: boolean; publishedAt: number; participantCount: number }>("/admin/circles/publish", {
    method: "POST",
    body: JSON.stringify({ circleId })
  });
}

export async function getAdminChatThreads(): Promise<{ ok: boolean; threads: AdminChatThread[] }> {
  return request<{ ok: boolean; threads: AdminChatThread[] }>("/admin/chat/threads");
}

export async function getAdminChatMessages(circleId: string, giverUid: string): Promise<{ ok: boolean; messages: SecretChatMessage[] }> {
  const params = new URLSearchParams({ circleId, giverUid });
  return request<{ ok: boolean; messages: SecretChatMessage[] }>("/admin/chat/messages?" + params.toString());
}

export async function sendAdminChatMessage(circleId: string, giverUid: string, message: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/admin/chat/messages", {
    method: "POST",
    body: JSON.stringify({ circleId, giverUid, message })
  });
}

export async function getMyChatThreads(): Promise<{ ok: boolean; threads: SecretChatThread[] }> {
  return request<{ ok: boolean; threads: SecretChatThread[] }>("/chat/threads");
}

export async function getChatMessages(circleId: string, giverUid: string): Promise<{ ok: boolean; messages: SecretChatMessage[] }> {
  const params = new URLSearchParams({ circleId, giverUid });
  return request<{ ok: boolean; messages: SecretChatMessage[] }>("/chat/messages?" + params.toString());
}

export async function sendChatMessage(circleId: string, giverUid: string, message: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/chat/messages", {
    method: "POST",
    body: JSON.stringify({ circleId, giverUid, message })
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

export async function deleteAdminCircle(circleId: string): Promise<{ ok: boolean; deletedCircle: { id: string; name: string; wasTest: boolean; wasPublished: boolean } }> {
  return request<{ ok: boolean; deletedCircle: { id: string; name: string; wasTest: boolean; wasPublished: boolean } }>("/admin/circles/delete", {
    method: "POST",
    body: JSON.stringify({ circleId })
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


export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string;
  createdAt: number;
  readAt: number | null;
};

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type AdminAnnouncement = {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  recipientCount: number;
};

export async function getNotifications(): Promise<{
  ok: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  return request<{ ok: boolean; notifications: NotificationItem[]; unreadCount: number }>("/notifications");
}

export async function markNotificationRead(id: string): Promise<{ ok: boolean }> {
  return request("/notifications/read", {
    method: "POST",
    body: JSON.stringify({ id })
  });
}

export async function markAllNotificationsRead(): Promise<{ ok: boolean }> {
  return request("/notifications/read-all", {
    method: "POST",
    body: "{}"
  });
}

export async function savePushSubscription(subscription: PushSubscriptionInput): Promise<{ ok: boolean }> {
  return request("/notifications/subscriptions", {
    method: "POST",
    body: JSON.stringify({ subscription })
  });
}

export async function removePushSubscription(endpoint: string): Promise<{ ok: boolean }> {
  return request("/notifications/subscriptions/delete", {
    method: "POST",
    body: JSON.stringify({ endpoint })
  });
}

export async function createAdminAnnouncement(title: string, body: string): Promise<{
  ok: boolean;
  announcement: AdminAnnouncement;
  recipientCount: number;
  pushAttempts: number;
}> {
  return request<{ ok: boolean; announcement: AdminAnnouncement; recipientCount: number; pushAttempts: number }>("/admin/announcements", {
    method: "POST",
    body: JSON.stringify({ title, body })
  });
}

export async function getAdminAnnouncements(): Promise<{
  ok: boolean;
  announcements: AdminAnnouncement[];
}> {
  return request<{ ok: boolean; announcements: AdminAnnouncement[] }>("/admin/announcements");
}

export async function detachCurrentPushSubscription(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    try {
      await removePushSubscription(subscription.endpoint);
    } finally {
      await subscription.unsubscribe();
    }
  } catch {
    // Logging out must still work when the browser push service is unavailable.
  }
}
