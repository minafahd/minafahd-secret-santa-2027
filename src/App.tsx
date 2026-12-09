import { useEffect, useState, type FormEvent, type InputHTMLAttributes } from "react";
import {
  Gift, ShieldCheck, Users, MessageCircle, Bell, ArrowLeft,
  Snowflake, LogIn, UserPlus, LogOut, Clock3, CheckCircle2, CircleAlert, Send, Shield, Trash2, GripVertical, KeyRound
} from "lucide-react";
import {
  getCurrentParticipant, loginParticipant, logoutParticipant, registerParticipant, getAdminParticipants, updateParticipantStatus, deleteAdminParticipant,
  getAdminCircles, getEligibleCircleParticipants, createAdminCircle, changeAdminCircleMember, drawAdminCircle, getMySecretAssignments,
  getAdminRoleUsers, getSupportUsers, changeAdminRole, deleteAdminCircle, getAdminCircleAssignments, swapAdminCircleAssignments, publishAdminCircleDraw,
  getMyChatThreads, getChatMessages, sendChatMessage, resetAdminParticipantPassword, changeOwnPassword,
  getAdminChatThreads, getAdminChatMessages, sendAdminChatMessage,
  getNotifications, markNotificationRead, markAllNotificationsRead, savePushSubscription, removePushSubscription,
  createAdminAnnouncement, getAdminAnnouncements, detachCurrentPushSubscription,
  type ParticipantProfile, type AdminRole, type AdminParticipant, type AdminParticipantStatus, type AdminParticipantSummary, type SupportUser,
  type AdminCircle, type MySecretAssignment, type CircleEligibleParticipant, type AdminCircleAssignment, type AdminRoleUser,
  type SecretChatThread, type SecretChatMessage, type AdminChatThread, type NotificationItem, type AdminAnnouncement
} from "./lib/api";

type Screen = "home" | "login" | "register" | "admin";
type Gender = "male" | "female";

const APP_TITLE = import.meta.env.VITE_APP_TITLE || "Secret Santa";
const ORGANIZATION_NAME = import.meta.env.VITE_ORGANIZATION_NAME || "Your organization";
const EVENT_YEAR = import.meta.env.VITE_EVENT_YEAR || "2027";

const features = [
  { icon: Gift, title: "قائمة الأمنيات", desc: "جهّز قائمة الهدايا التي تحبها." },
  { icon: Users, title: "دوائر المشاركة", desc: "دوائر منفصلة للأولاد والبنات." },
  { icon: MessageCircle, title: "المحادثة السرية", desc: "تواصل نصي خاص بعد اعتماد القرعة." },
  { icon: Bell, title: "الإشعارات", desc: "استقبل تحديثات التسجيل والقرعة والرسائل الجديدة وإعلانات الإدارة داخل الموقع أو على المتصفح." },
  { icon: ShieldCheck, title: "الخصوصية", desc: "نتيجة كل مشارك لا تظهر إلا لصاحبها." }
];



const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || "";

function decodeVapidPublicKey(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

function arrayBufferToBase64Url(value: ArrayBuffer | null): string {
  if (!value) return "";
  const bytes = new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function NotificationCenter({ profile }: { profile: ParticipantProfile }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [pushReady, setPushReady] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const unreadCount = items.filter(item => !item.readAt).length;

  useEffect(() => {
    let active = true;
    const refreshNotifications = async () => {
      try {
        const result = await getNotifications();
        if (active) {
          setItems(result.notifications || []);
          setLoadError("");
        }
      } catch (reason) {
        if (active) setLoadError(reason instanceof Error ? reason.message : "تعذر تحميل الإشعارات.");
      }
    };
    void refreshNotifications();
    const poll = window.setInterval(() => { void refreshNotifications(); }, 30_000);

    const checkPush = async () => {
      if (!window.isSecureContext || !("serviceWorker" in navigator) ||
          !("PushManager" in window) || !("Notification" in window)) {
        if (active) setMessage("إشعارات المتصفح تحتاج HTTPS ومتصفحًا يدعم Push.");
        return;
      }
      if (!VAPID_PUBLIC_KEY) {
        if (active) setMessage("إشعارات المتصفح غير مفعّلة في إعدادات النسخة المنشورة.");
        return;
      }
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration) {
          if (active) setMessage("خدمة الموقع لم تجهز بعد. حدّث الصفحة ثم حاول مرة أخرى.");
          return;
        }
        const subscription = await registration.pushManager.getSubscription();
        if (!active) return;
        setPushReady(true);
        setPushEnabled(Boolean(subscription));
        if (subscription) {
          const json = subscription.toJSON();
          const p256dh = json.keys?.p256dh || arrayBufferToBase64Url(subscription.getKey("p256dh"));
          const auth = json.keys?.auth || arrayBufferToBase64Url(subscription.getKey("auth"));
          if (p256dh && auth) {
            await savePushSubscription({ endpoint: subscription.endpoint, keys: { p256dh, auth } });
          }
        }
        if (Notification.permission === "denied") {
          setMessage("إذن إشعارات المتصفح مرفوض من إعدادات المتصفح.");
        } else {
          setMessage("");
        }
      } catch (reason) {
        if (active) setMessage(reason instanceof Error ? reason.message : "تعذر فحص إعدادات إشعارات المتصفح.");
      }
    };
    void checkPush();

    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, [profile.uid]);

  async function enablePush() {
    setBusy(true);
    setMessage("");
    try {
      if (Notification.permission === "denied") {
        setMessage("اسمح بالإشعارات من إعدادات الموقع في المتصفح أولاً.");
        return;
      }
      const permission = Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("لم يتم منح إذن إشعارات المتصفح.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidPublicKey(VAPID_PUBLIC_KEY)
      });
      const p256dh = arrayBufferToBase64Url(subscription.getKey("p256dh"));
      const auth = arrayBufferToBase64Url(subscription.getKey("auth"));
      if (!p256dh || !auth) throw new Error("المتصفح لم يُرجع مفاتيح اشتراك الإشعارات.");
      await savePushSubscription({ endpoint: subscription.endpoint, keys: { p256dh, auth } });
      setPushEnabled(true);
      setMessage("تم تفعيل إشعارات المتصفح على هذا الجهاز.");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "تعذر تفعيل إشعارات المتصفح.");
    } finally {
      setBusy(false);
    }
  }

  async function disablePush() {
    setBusy(true);
    setMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setPushEnabled(false);
      setMessage("تم إيقاف إشعارات المتصفح على هذا الجهاز.");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "تعذر إيقاف إشعارات المتصفح.");
    } finally {
      setBusy(false);
    }
  }

  async function openNotification(item: NotificationItem) {
    if (!item.readAt) {
      try { await markNotificationRead(item.id); } catch { /* keep the notification visible */ }
      setItems(current => current.map(value =>
        value.id === item.id ? { ...value, readAt: Math.floor(Date.now() / 1000) } : value
      ));
    }
    if (item.href && item.href.startsWith("/") && item.href !== "/") window.location.assign(item.href);
  }

  async function markAllRead() {
    setBusy(true);
    try {
      await markAllNotificationsRead();
      const now = Math.floor(Date.now() / 1000);
      setItems(current => current.map(item => ({ ...item, readAt: item.readAt || now })));
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "تعذر تحديث حالة الإشعارات.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="notification-center" dir="rtl">
    <button
      className="secondary-button notification-trigger"
      type="button"
      aria-label="فتح الإشعارات"
      aria-expanded={open}
      onClick={() => setOpen(value => !value)}
    >
      <Bell size={17}/>
      {unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
    </button>
    {open && <div className="notification-dropdown">
      <div className="notification-dropdown-heading">
        <div><b>الإشعارات</b><small>{unreadCount} غير مقروء</small></div>
        <button type="button" onClick={() => void markAllRead()} disabled={!unreadCount || busy}>تحديد الكل كمقروء</button>
      </div>
      <div className="notification-list">
        {loadError && <p className="notification-empty">{loadError}</p>}
        {!loadError && items.length === 0 && <p className="notification-empty">لا توجد إشعارات حتى الآن.</p>}
        {items.map(item => <button
          key={item.id}
          type="button"
          className={item.readAt ? "notification-item" : "notification-item notification-item-unread"}
          onClick={() => void openNotification(item)}
        >
          <span className="notification-item-heading"><b>{item.title}</b><time>{new Date(item.createdAt * 1000).toLocaleString("ar-EG")}</time></span>
          <span className="notification-item-body">{item.body}</span>
        </button>)}
      </div>
      <div className="notification-push-settings">
        <div><b>إشعارات المتصفح</b><small>{message || (pushEnabled ? "مفعّلة على هذا الجهاز" : "اختيارية، وتعمل حتى عند إغلاق الموقع")}</small></div>
        {pushEnabled
          ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void disablePush()}>{busy ? "..." : "إيقاف"}</button>
          : <button type="button" className="primary-button" disabled={busy || !pushReady || (typeof Notification !== "undefined" && Notification.permission === "denied")} onClick={() => void enablePush()}>{busy ? "..." : "تفعيل"}</button>}
      </div>
    </div>}
  </div>;
}

function AnnouncementsPanel() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadAnnouncements() {
    try {
      const result = await getAdminAnnouncements();
      setAnnouncements(result.announcements || []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر تحميل سجل الإعلانات.");
    }
  }

  useEffect(() => { void loadAnnouncements(); }, []);

  async function submitAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm("سيتم إرسال هذا الإعلان إلى كل الحسابات المقبولة والطلبات المنتظرة. هل تريد المتابعة؟")) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const result = await createAdminAnnouncement(title, body);
      setNotice("تم إرسال الإعلان وحفظه. عدد المستلمين: " + result.recipientCount +
        ". محاولات إشعارات المتصفح: " + result.pushAttempts + ".");
      setTitle("");
      setBody("");
      await loadAnnouncements();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر إرسال الإعلان.");
    } finally {
      setWorking(false);
    }
  }

  return <section className="announcement-workspace" dir="rtl">
    <div className="announcement-intro">
      <h2>إعلانات الحدث</h2>
      <p>اكتب إعلانًا ليظهر في صندوق الإشعارات داخل حسابات المشاركين، ويصل كإشعار متصفح للأجهزة التي فعّلت Push.</p>
    </div>
    <form className="announcement-form" onSubmit={submitAnnouncement}>
      <label className="field-label"><span>عنوان الإعلان</span>
        <input className="form-input" value={title} onChange={event => setTitle(event.target.value)} required minLength={4} maxLength={100} placeholder="مثال: موعد الاحتفال" />
      </label>
      <label className="field-label"><span>نص الإعلان</span>
        <textarea className="form-input min-h-32" value={body} onChange={event => setBody(event.target.value)} required minLength={5} maxLength={1200} placeholder="اكتب تفاصيل الإعلان للمشاركين..." />
      </label>
      <button className="primary-button" disabled={working} type="submit">{working ? "جاري الإرسال..." : "إرسال الإعلان"}</button>
    </form>
    {error && <div className="notice-error"><CircleAlert size={18}/>{error}</div>}
    {notice && <div className="notice-success"><CheckCircle2 size={18}/>{notice}</div>}
    <div className="announcement-history">
      <h3>سجل الإعلانات السابقة</h3>
      {announcements.length === 0
        ? <p className="notification-empty">لا توجد إعلانات سابقة.</p>
        : announcements.map(item => <article className="announcement-history-item" key={item.id}>
          <div><b>{item.title}</b><time>{new Date(item.createdAt * 1000).toLocaleString("ar-EG")}</time></div>
          <p>{item.body}</p>
          <small>تم حفظ الإشعار لـ {item.recipientCount} حسابًا</small>
        </article>)}
    </div>
  </section>;
}

const statusLabels: Record<string, string> = {
  incomplete: "لم يستكمل البيانات",
  pending: "في انتظار موافقة الإدارة",
  approved: "تم قبول اشتراكك",
  rejected: "لم تتم الموافقة على الاشتراك",
  suspended: "الحساب موقوف مؤقتاً"
};

function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="field-label">
    <span>{label}</span>
    <input className="form-input" {...props} />
  </label>;
}



function isAdminRole(role?: AdminRole): boolean {
  return Boolean(role && role !== "participant");
}

const adminStatusLabels: Record<string, string> = {
  pending: "في انتظار المراجعة",
  approved: "مقبول",
  rejected: "مرفوض",
  suspended: "موقوف"
};

function AdminDashboard({ onBack, role, currentUid }: { onBack: () => void; role: AdminRole; currentUid: string }) {
  const canSeeParticipants = ["super_admin", "event_admin", "registration_admin"].includes(role);
  const canSeeCircles = ["super_admin", "event_admin", "circle_admin"].includes(role);
  const canSeeChats = ["super_admin", "event_admin", "chat_moderator"].includes(role);
  const canSeeSupport = ["super_admin", "support_admin"].includes(role);
  const canManageAnnouncements = ["super_admin", "event_admin"].includes(role);
  const isSuperAdmin = role === "super_admin";
  const [activeTab, setActiveTab] = useState<"registrations" | "circles" | "admins" | "chats" | "support" | "announcements">(canSeeParticipants ? "registrations" : canSeeCircles ? "circles" : canSeeChats ? "chats" : canSeeSupport ? "support" : "admins");
  const [items, setItems] = useState<AdminParticipant[]>([]);
  const [summary, setSummary] = useState<AdminParticipantSummary>({
    total: 0, pending: 0, approved: 0, rejected: 0, suspended: 0
  });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"all" | AdminParticipantStatus>("all");
  const [genderFilter, setGenderFilter] = useState<"all" | Gender>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [workingUid, setWorkingUid] = useState("");
  const [adminError, setAdminError] = useState("");
  const [adminNotice, setAdminNotice] = useState("");
  const [resetPasswordDetails, setResetPasswordDetails] = useState<{ fullName: string; password: string } | null>(null);
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!canSeeParticipants) { setLoadingList(false); return; }
    let active = true;
    setLoadingList(true);
    setAdminError("");
    setAdminNotice("");
    getAdminParticipants({ page, status: statusFilter, gender: genderFilter, search })
      .then(result => {
        if (!active) return;
        setItems(result.items || []);
        setSummary(result.summary || { total: 0, pending: 0, approved: 0, rejected: 0, suspended: 0 });
        setTotal(result.total || 0);
      })
      .catch(error => {
        if (active) setAdminError(error instanceof Error ? error.message : "تعذر تحميل التسجيلات.");
      })
      .finally(() => { if (active) setLoadingList(false); });
    return () => { active = false; };
  }, [page, statusFilter, genderFilter, search, refresh, canSeeParticipants]);

  async function changeStatus(participant: AdminParticipant, nextStatus: AdminParticipantStatus) {
    const label = adminStatusLabels[nextStatus];
    if (!window.confirm(`هل أنت متأكد من تغيير حالة ${participant.fullName} إلى «${label}»؟`)) return;
    const reason = window.prompt("سبب القرار (اختياري):", label);
    if (reason === null) return;
    setWorkingUid(participant.uid);
    setAdminError("");
    try {
      await updateParticipantStatus(participant.uid, nextStatus, reason);
      setRefresh(value => value + 1);
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "تعذر تحديث حالة التسجيل.");
    } finally {
      setWorkingUid("");
    }
  }

  async function resetParticipantPassword(participant: AdminParticipant) {
    if (!window.confirm(
      "سيتم إنشاء كلمة مرور مؤقتة جديدة لحساب «" + participant.fullName +
      "»، وستُغلق كل جلسات دخوله الحالية. تأكد أنك ستوصل كلمة المرور للمشترك بشكل خاص. هل تريد المتابعة؟"
    )) return;
    setWorkingUid(participant.uid);
    setAdminError("");
    setAdminNotice("");
    try {
      const result = await resetAdminParticipantPassword(participant.uid);
      setResetPasswordDetails({
        fullName: result.participant.fullName,
        password: result.temporaryPassword
      });
      setAdminNotice("تم تعيين كلمة مرور مؤقتة لـ «" + result.participant.fullName + "» وإغلاق جلساته السابقة.");
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "تعذر إعادة تعيين كلمة المرور.");
    } finally {
      setWorkingUid("");
    }
  }

  async function removeParticipant(participant: AdminParticipant) {
    const statusText = adminStatusLabels[participant.registrationStatus] || participant.registrationStatus;
    if (!window.confirm(
      "سيتم حذف حساب «" + participant.fullName + "» نهائيًا من المنصة. الحالة الحالية: " + statusText +
      ". إذا كان عضوًا في قرعة غير منشورة، سيتم إلغاء توزيع الدائرة وإعادتها للمراجعة. هل تريد المتابعة؟"
    )) return;
    const confirmation = window.prompt("لتأكيد الحذف النهائي، اكتب كلمة «حذف».");
    if (confirmation !== "حذف") return;

    setWorkingUid(participant.uid);
    setAdminError("");
    setAdminNotice("");
    try {
      const result = await deleteAdminParticipant(participant.uid);
      const circlesNote = result.resetCircles > 0
        ? " وتمت إعادة " + result.resetCircles + " دائرة غير منشورة إلى مرحلة تجهيز القرعة."
        : "";
      const cleanupNote = result.firestoreProfileDeleted && result.authAccountDeleted
        ? " وتم حذف ملفه وحساب المصادقة من Firebase."
        : " تم حذف بياناته من سجلات المنصة وإيقاف دخوله، لكن تعذر تنظيف ملف Firestore أو حساب Firebase Authentication آليًا؛ قد يلزم حذفه يدويًا من Firebase Console.";
      setAdminNotice("تم حذف المشارك «" + result.deletedParticipant.fullName + "»." + circlesNote + cleanupNote);
      setRefresh(value => value + 1);
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "تعذر حذف المشارك.");
    } finally {
      setWorkingUid("");
    }
  }

  const statCards: Array<{ key: keyof AdminParticipantSummary; label: string }> = [
    { key: "total", label: "إجمالي المسجلين" },
    { key: "pending", label: "في انتظار الموافقة" },
    { key: "approved", label: "تمت الموافقة" },
    { key: "rejected", label: "مرفوض" },
    { key: "suspended", label: "موقوف" }
  ];

  return <section className="mx-auto max-w-6xl px-5 py-10" dir="rtl">
    <div className="admin-page">
      <div className="admin-heading">
        <div>
          <p className="text-sm font-bold text-forest">إدارة الحدث</p>
          <h1 className="mt-1 text-3xl font-black text-navy">لوحة الإدارة</h1>
          <p className="mt-2 text-sm text-slate-500">{role === "support_admin" ? "مساعدة المشاركين في مشاكل الدخول وكلمات المرور." : "إدارة طلبات الاشتراك والدوائر والقرعة والمحادثات."}</p>
        </div>
        <button className="secondary-button" type="button" onClick={onBack}>العودة لحسابي</button>
      </div>

      {resetPasswordDetails && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="reset-password-title">
        <div className="auth-card w-full max-w-md">
          <div className="auth-heading">
            <div className="feature-icon"><KeyRound size={22}/></div>
            <h2 id="reset-password-title">كلمة المرور المؤقتة</h2>
            <p>تم تعيين كلمة مرور جديدة لـ {resetPasswordDetails.fullName}. انسخها وشاركها معه بشكل خاص.</p>
          </div>
          <input className="form-input text-center font-bold tracking-wider" dir="ltr" value={resetPasswordDetails.password} readOnly onFocus={event => event.currentTarget.select()} onClick={event => event.currentTarget.select()}/>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button className="secondary-button" type="button" onClick={() => setResetPasswordDetails(null)}>إغلاق</button>
            <button className="primary-button" type="button" onClick={() => {
              if (navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(resetPasswordDetails.password)
                  .then(() => setAdminNotice("تم نسخ كلمة المرور المؤقتة. أرسلها للمشترك بشكل خاص."))
                  .catch(() => setAdminNotice("حدد كلمة المرور من الحقل وانسخها يدويًا."));
              } else {
                setAdminNotice("حدد كلمة المرور من الحقل وانسخها يدويًا.");
              }
            }}>نسخ كلمة المرور</button>
          </div>
          <p className="circle-helper mt-3">لن تُعرض كلمة المرور مرة أخرى بعد إغلاق هذه النافذة. يستطيع المشترك تغييرها بعد تسجيل الدخول.</p>
        </div>
      </div>}

      <div className="admin-tabs">
        {canSeeParticipants && <button type="button" className={activeTab === "registrations" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("registrations")}>المشاركون والتسجيلات</button>}
        {canSeeCircles && <button type="button" className={activeTab === "circles" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("circles")}>الدوائر والقرعة</button>}
        {canSeeChats && <button type="button" className={activeTab === "chats" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("chats")}>المحادثات</button>}
        {canSeeSupport && <button type="button" className={activeTab === "support" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("support")}>مساعدة المستخدمين</button>}
        {canManageAnnouncements && <button type="button" className={activeTab === "announcements" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("announcements")}>الإعلانات والإشعارات</button>}
        {isSuperAdmin && <button type="button" className={activeTab === "admins" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("admins")}>إدارة المشرفين</button>}
      </div>

      {activeTab === "announcements" && canManageAnnouncements ? <AnnouncementsPanel /> : activeTab === "support" && canSeeSupport ? <SupportPanel /> : activeTab === "chats" && canSeeChats ? <AdminChats /> : activeTab === "circles" && canSeeCircles ? <AdminCircles /> : activeTab === "admins" && isSuperAdmin ? <AdminRoles currentUid={currentUid} /> : canSeeParticipants ? <>
        <div className="admin-stats">
          {statCards.map(card => <div className="admin-stat" key={card.key}>
            <span>{card.label}</span>
            <strong>{summary[card.key]}</strong>
          </div>)}
        </div>

        <form className="admin-filters" onSubmit={event => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}>
          <label className="admin-search">
            <span>بحث</span>
            <input value={searchInput} onChange={event => setSearchInput(event.target.value)} placeholder="الاسم أو اسم المستخدم أو رقم الموبايل" />
          </label>
          <label>
            <span>حالة التسجيل</span>
            <select value={statusFilter} onChange={event => { setPage(1); setStatusFilter(event.target.value as "all" | AdminParticipantStatus); }}>
              <option value="pending">في انتظار الموافقة</option>
              <option value="approved">مقبول</option>
              <option value="rejected">مرفوض</option>
              <option value="suspended">موقوف</option>
              <option value="all">كل الحالات</option>
            </select>
          </label>
          <label>
            <span>النوع</span>
            <select value={genderFilter} onChange={event => { setPage(1); setGenderFilter(event.target.value as "all" | Gender); }}>
              <option value="all">الكل</option>
              <option value="male">أولاد</option>
              <option value="female">بنات</option>
            </select>
          </label>
          <button className="primary-button admin-search-button" type="submit">بحث</button>
          <button className="secondary-button" type="button" onClick={() => { setSearchInput(""); setSearch(""); setStatusFilter("all"); setGenderFilter("all"); setPage(1); setRefresh(value => value + 1); }}>إعادة ضبط</button>
        </form>

        {adminError && <div className="notice-error"><CircleAlert size={18}/>{adminError}</div>}
        {adminNotice && <div className="notice-success"><CheckCircle2 size={18}/>{adminNotice}<button type="button" onClick={() => setAdminNotice("")} aria-label="إغلاق">×</button></div>}

        <div className="admin-table-header">
          <h2>قائمة المشاركين</h2>
          <span>{total} نتيجة</span>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr>
              <th>المشترك</th><th>بيانات التواصل</th><th>النوع / الميلاد</th><th>الأمنيات</th><th>الحالة</th><th>الإجراءات</th>
            </tr></thead>
            <tbody>
              {loadingList ? <tr><td colSpan={6} className="admin-empty">جاري تحميل التسجيلات...</td></tr> :
                items.length === 0 ? <tr><td colSpan={6} className="admin-empty">لا توجد تسجيلات مطابقة للفلاتر الحالية.</td></tr> :
                items.map(participant => <tr key={participant.uid}>
                  <td><b>{participant.fullName}</b><small dir="ltr">@{participant.username}</small><small>{participant.createdAt ? new Date(participant.createdAt).toLocaleDateString("ar-EG") : "—"}</small></td>
                  <td><span dir="ltr">{participant.phone}</span></td>
                  <td>{participant.gender === "male" ? "ولد" : "بنت"}<small dir="ltr">{participant.birthDate}</small></td>
                  <td><div className="admin-wishlist" title={participant.initialWishlist}>{participant.initialWishlist}</div></td>
                  <td><span className={"admin-status admin-status-" + participant.registrationStatus}>{adminStatusLabels[participant.registrationStatus] || participant.registrationStatus}</span></td>
                  <td><div className="admin-actions">
                    {(["approved", "rejected", "suspended"] as AdminParticipantStatus[])
                      .filter(status => status !== participant.registrationStatus)
                      .map(status => <button key={status} className={"admin-action admin-action-" + status} type="button" disabled={workingUid === participant.uid} onClick={() => void changeStatus(participant, status)}>
                        {status === "approved" ? "موافقة" : status === "rejected" ? "رفض" : "إيقاف"}
                      </button>)}
                    <button className="admin-action admin-action-approved" type="button" disabled={workingUid === participant.uid || participant.uid === currentUid} onClick={() => void resetParticipantPassword(participant)} title="إعادة تعيين كلمة المرور">
                      <KeyRound size={13}/> كلمة مرور جديدة
                    </button>
                    <button className="admin-action admin-action-rejected" type="button" disabled={workingUid === participant.uid} onClick={() => void removeParticipant(participant)} title="حذف حساب المشارك">
                      <Trash2 size={13}/> حذف
                    </button>
                    {workingUid === participant.uid && <small>جاري الحفظ...</small>}
                  </div></td>
                </tr>)}
            </tbody>
          </table>
        </div>
        <div className="admin-pagination">
          <span>صفحة {page} من {pageCount}</span>
          <div>
            <button className="secondary-button" type="button" disabled={page <= 1 || loadingList} onClick={() => setPage(value => Math.max(1, value - 1))}>السابق</button>
            <button className="secondary-button" type="button" disabled={page >= pageCount || loadingList} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>التالي</button>
          </div>
        </div>
      </> : <div className="pending-card"><Shield size={22}/><div><h3 className="font-bold">لا توجد لوحة متاحة لهذا الدور</h3><p className="mt-1 text-sm leading-7">اطلب من الأدمن الرئيسي تحديد الصلاحية المناسبة لحسابك.</p></div></div>}
    </div>
  </section>;
}

function AdminRoles({ currentUid }: { currentUid: string }) {
  const [users, setUsers] = useState<AdminRoleUser[]>([]);
  type AssignableRole = "super_admin" | "event_admin" | "registration_admin" | "circle_admin" | "chat_moderator" | "support_admin";
  const [roleSelections, setRoleSelections] = useState<Record<string, AssignableRole>>({});
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | AdminParticipantStatus>("all");
  const [loading, setLoading] = useState(true);
  const [workingUid, setWorkingUid] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getAdminRoleUsers(search, statusFilter)
      .then(result => { if (active) setUsers(result.users || []); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل المستخدمين."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, statusFilter, refresh]);

  async function assignRole(user: AdminRoleUser) {
    const currentAssignableRole: AssignableRole = user.isActive && user.role && ["super_admin", "event_admin", "registration_admin", "circle_admin", "chat_moderator", "support_admin"].includes(user.role) ? user.role as AssignableRole : "event_admin";
    const nextRole = roleSelections[user.uid] || currentAssignableRole;
    if (user.registrationStatus !== "approved") {
      setError("لا يمكن منح صلاحية إدارية إلا لمستخدم تم قبول اشتراكه.");
      return;
    }
    setWorkingUid(user.uid); setError(""); setNotice("");
    try {
      await changeAdminRole({ action: "grant", username: user.username, role: nextRole });
      setNotice("تم تحديث صلاحيات " + user.fullName + " بنجاح.");
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر منح الصلاحية.");
    } finally { setWorkingUid(""); }
  }

  async function revokeRole(user: AdminRoleUser) {
    if (!user.role || !user.isActive || user.uid === currentUid) return;
    if (!window.confirm("هل تريد سحب صلاحية الإدارة من " + user.fullName + "؟")) return;
    setWorkingUid(user.uid); setError(""); setNotice("");
    try {
      await changeAdminRole({ action: "revoke", uid: user.uid });
      setNotice("تم سحب صلاحية " + user.fullName + ".");
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر سحب الصلاحية.");
    } finally { setWorkingUid(""); }
  }

  const roleName = (value: string | null) => value === "super_admin" ? "الأدمن الرئيسي" : value === "event_admin" ? "مساعد إدارة الحدث" : value === "registration_admin" ? "إدارة التسجيلات" : value === "circle_admin" ? "إدارة الدوائر والقرعة" : value === "chat_moderator" ? "مسؤول المحادثات" : value === "support_admin" ? "مساعدة المستخدمين وكلمات المرور" : value || "مشارك بدون صلاحية إدارية";

  return <div className="admin-page">
    <div className="admin-table-header"><div><h2>اختيار المشرفين من المستخدمين</h2><p className="mt-1 text-sm text-slate-500">كل الحسابات المسجلة تظهر هنا. اختر مسؤولية المستخدم من نفس الصف؛ منح الصلاحيات متاح للحسابات المقبولة فقط.</p></div><span>{users.length} مستخدم</span></div>
    <form className="admin-filters" onSubmit={event => { event.preventDefault(); setSearch(searchInput.trim()); }}>
      <label className="admin-search"><span>بحث بالاسم أو اسم المستخدم</span><input value={searchInput} onChange={event => setSearchInput(event.target.value)} placeholder="اكتب اسم المستخدم أو الاسم بالكامل"/></label>
      <label><span>حالة الاشتراك</span><select value={statusFilter} onChange={event => setStatusFilter(event.target.value as typeof statusFilter)}>
        <option value="all">كل المستخدمين</option>
        <option value="pending">في انتظار الموافقة</option>
        <option value="approved">مقبول</option>
        <option value="rejected">مرفوض</option>
        <option value="suspended">موقوف</option>
      </select></label>
      <button className="primary-button admin-search-button" type="submit">بحث</button>
      <button className="secondary-button" type="button" onClick={() => { setSearchInput(""); setSearch(""); setStatusFilter("all"); }}>عرض الكل</button>
    </form>
    {error && <div className="notice-error"><CircleAlert size={18}/>{error}</div>}
    {notice && <div className="notice-success"><CheckCircle2 size={18}/>{notice}</div>}
    <div className="admin-table-wrap">
      <table className="admin-table admin-user-roles-table">
        <thead><tr><th>المستخدم</th><th>النوع</th><th>حالة الاشتراك</th><th>الصلاحية الحالية</th><th>اختيار المسؤولية</th><th>الإجراء</th></tr></thead>
        <tbody>
          {loading ? <tr><td colSpan={6} className="admin-empty">جاري تحميل المستخدمين...</td></tr> :
            users.length === 0 ? <tr><td colSpan={6} className="admin-empty">لا يوجد مستخدمون مطابقون للبحث.</td></tr> :
            users.map(user => <tr key={user.uid}>
              <td><b>{user.fullName}</b><small dir="ltr">@{user.username}</small></td>
              <td>{user.gender === "male" ? "ولد" : "بنت"}</td>
              <td><span className={"admin-status admin-status-" + user.registrationStatus}>{adminStatusLabels[user.registrationStatus] || user.registrationStatus}</span></td>
              <td>{roleName(user.isActive ? user.role : null)}</td>
              <td>
                <select className="role-row-select" value={roleSelections[user.uid] || (user.isActive && user.role && ["super_admin", "event_admin", "registration_admin", "circle_admin", "chat_moderator", "support_admin"].includes(user.role) ? user.role as AssignableRole : "event_admin")} disabled={(user.role === "super_admin" && user.isActive) || user.uid === currentUid} onChange={event => setRoleSelections(current => ({ ...current, [user.uid]: event.target.value as AssignableRole }))}>
                  <option value="event_admin">مساعد إدارة الحدث</option>
                  <option value="registration_admin">إدارة التسجيلات</option>
                  <option value="circle_admin">إدارة الدوائر والقرعة</option>
                  <option value="chat_moderator">مسؤول المحادثات</option>
                  <option value="support_admin">مساعدة المستخدمين وكلمات المرور</option>
                  <option value="super_admin">Super Admin إضافي</option>
                </select>
              </td>
              <td>
                <div className="admin-actions">
                  {!(user.role === "super_admin" && user.isActive) && user.uid !== currentUid && <button className="admin-action admin-action-approved" type="button" disabled={workingUid === user.uid || user.registrationStatus !== "approved"} onClick={() => void assignRole(user)}>{workingUid === user.uid ? "حفظ..." : user.isActive ? "حفظ المسؤولية" : "تعيينه كمشرف"}</button>}
                  {user.role && user.isActive && user.uid !== currentUid && <button className="admin-action admin-action-rejected" type="button" disabled={workingUid === user.uid} onClick={() => void revokeRole(user)}>سحب</button>}
                  {user.registrationStatus !== "approved" && <small>بعد الموافقة يمكن تعيينه</small>}
                  {user.role === "super_admin" && <small>صلاحية محمية</small>}
                </div>
              </td>
            </tr>)}
        </tbody>
      </table>
    </div>
    <p className="circle-helper">يمكن منح Super Admin إضافي أو تعيين مسؤول دعم محدود لإعادة تعيين كلمات مرور المشاركين. لا يمكن سحب صلاحيتك الحالية، ولا يمكن سحب صلاحية آخر Super Admin نشط.</p>
  </div>;
}

function SupportPanel() {
  const [users, setUsers] = useState<SupportUser[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [workingUid, setWorkingUid] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resetDetails, setResetDetails] = useState<{ fullName: string; password: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getSupportUsers(search)
      .then(result => { if (active) setUsers(result.users || []); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل المستخدمين."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search]);

  async function resetPassword(user: SupportUser) {
    if (!window.confirm("سيتم إنشاء كلمة مرور مؤقتة جديدة لـ " + user.fullName + " وإغلاق جلساته الحالية. شارك كلمة المرور معه بشكل خاص. هل تريد المتابعة؟")) return;
    setWorkingUid(user.uid);
    setError("");
    setNotice("");
    try {
      const result = await resetAdminParticipantPassword(user.uid);
      setResetDetails({ fullName: result.participant.fullName, password: result.temporaryPassword });
      setNotice("تم إنشاء كلمة مرور مؤقتة للحساب.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر إعادة تعيين كلمة المرور.");
    } finally {
      setWorkingUid("");
    }
  }

  return <div className="admin-page">
    <div className="admin-table-header">
      <div><h2>مساعدة المستخدمين</h2><p className="mt-1 text-sm text-slate-500">ابحث عن المشارك وأنشئ كلمة مرور مؤقتة عند الحاجة. لا يستطيع مسؤول الدعم تغيير صلاحيات أو بيانات الحساب.</p></div>
      <span>{users.length} نتيجة</span>
    </div>
    <form className="admin-filters" onSubmit={event => { event.preventDefault(); setSearch(searchInput.trim()); }}>
      <label className="admin-search"><span>بحث بالاسم أو اسم المستخدم</span><input value={searchInput} onChange={event => setSearchInput(event.target.value)} placeholder="اكتب الاسم أو اسم المستخدم"/></label>
      <button className="primary-button admin-search-button" type="submit">بحث</button>
      <button className="secondary-button" type="button" onClick={() => { setSearchInput(""); setSearch(""); }}>عرض الكل</button>
    </form>
    {error && <div className="notice-error"><CircleAlert size={18}/>{error}</div>}
    {notice && <div className="notice-success"><CheckCircle2 size={18}/>{notice}</div>}
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>المشارك</th><th>حالة الاشتراك</th><th>الإجراء</th></tr></thead>
        <tbody>
          {loading ? <tr><td colSpan={3} className="admin-empty">جاري تحميل المستخدمين...</td></tr> :
            users.length === 0 ? <tr><td colSpan={3} className="admin-empty">لا توجد نتائج مطابقة.</td></tr> :
            users.map(user => <tr key={user.uid}>
              <td><b>{user.fullName}</b><small dir="ltr">@{user.username}</small></td>
              <td><span className={"admin-status admin-status-" + user.registrationStatus}>{adminStatusLabels[user.registrationStatus] || user.registrationStatus}</span></td>
              <td><button className="admin-action admin-action-approved" type="button" disabled={workingUid === user.uid} onClick={() => void resetPassword(user)}>{workingUid === user.uid ? "جاري الإنشاء..." : "إعادة تعيين كلمة المرور"}</button></td>
            </tr>)}
        </tbody>
      </table>
    </div>
    {resetDetails && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="support-reset-title">
      <div className="auth-card w-full max-w-md">
        <div className="auth-heading"><div className="feature-icon"><KeyRound size={22}/></div><h2 id="support-reset-title">كلمة المرور المؤقتة</h2><p>تم تغيير كلمة مرور {resetDetails.fullName}. انسخها وأرسلها له بشكل خاص.</p></div>
        <input className="form-input text-center font-bold tracking-wider" dir="ltr" value={resetDetails.password} readOnly onFocus={event => event.currentTarget.select()} onClick={event => event.currentTarget.select()}/>
        <div className="mt-4 flex justify-end gap-2">
          <button className="secondary-button" type="button" onClick={() => setResetDetails(null)}>إغلاق</button>
          <button className="primary-button" type="button" onClick={() => {
            if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(resetDetails.password).then(() => setNotice("تم نسخ كلمة المرور المؤقتة.")).catch(() => setNotice("حدد كلمة المرور وانسخها يدويًا."));
            else setNotice("حدد كلمة المرور وانسخها يدويًا.");
          }}>نسخ كلمة المرور</button>
        </div>
        <p className="circle-helper mt-3">لن تظهر كلمة المرور مرة أخرى بعد إغلاق هذه النافذة. يستطيع المشارك تغييرها بعد الدخول.</p>
      </div>
    </div>}
  </div>;
}

function AdminCircles() {
  const [circles, setCircles] = useState<AdminCircle[]>([]);
  const [people, setPeople] = useState<CircleEligibleParticipant[]>([]);
  const [assignments, setAssignments] = useState<AdminCircleAssignment[]>([]);
  const [selectedGivers, setSelectedGivers] = useState<string[]>([]);
  const [draggingGiver, setDraggingGiver] = useState("");
  const [dragOverGiver, setDragOverGiver] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [selectedCircleId, setSelectedCircleId] = useState("");
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [circleName, setCircleName] = useState("دائرة شباب");
  const [gender, setGender] = useState<Gender>("male");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selectedCircle = circles.find(circle => circle.id === selectedCircleId) || null;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      getAdminCircles(),
      getEligibleCircleParticipants()
    ]).then(([circleResult, peopleResult]) => {
      if (!active) return;
      const nextCircles = circleResult.circles || [];
      setCircles(nextCircles);
      setPeople(peopleResult.participants || []);
      setSelectedCircleId(current => current || nextCircles[0]?.id || "");
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل الدوائر والمشتركين.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    setSelectedUids(selectedCircle?.members.map(member => member.uid) || []);
    setSelectedGivers([]);
  }, [selectedCircleId, circles]);

  useEffect(() => {
    if (!selectedCircle || selectedCircle.status !== "drawn") {
      setAssignments([]);
      setSelectedGivers([]);
      setPreviewError("");
      return;
    }
    let active = true;
    setPreviewLoading(true);
    setPreviewError("");
    getAdminCircleAssignments(selectedCircle.id)
      .then(result => { if (active) setAssignments(result.assignments || []); })
      .catch(reason => { if (active) setPreviewError(reason instanceof Error ? reason.message : "تعذر تحميل معاينة القرعة."); })
      .finally(() => { if (active) setPreviewLoading(false); });
    return () => { active = false; };
  }, [selectedCircleId, selectedCircle?.status, refresh]);

  async function handleCreateCircle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const result = await createAdminCircle({ name: circleName.trim(), gender });
      setSelectedCircleId(result.circle.id);
      setCircleName("");
      setNotice("تم إنشاء الدائرة. اختر الأعضاء ثم احفظ العضوية.");
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر إنشاء الدائرة.");
    } finally {
      setWorking(false);
    }
  }

  function toggleMember(uid: string) {
    setSelectedUids(current => current.includes(uid) ? current.filter(value => value !== uid) : [...current, uid]);
  }

  async function saveMembers() {
    if (!selectedCircle) return;
    const existing = new Set(selectedCircle.members.map(member => member.uid));
    const desired = new Set(selectedUids);
    const operations: Array<Promise<{ ok: boolean }>> = [];
    for (const uid of desired) if (!existing.has(uid)) operations.push(changeAdminCircleMember(selectedCircle.id, uid, "add"));
    for (const uid of existing) if (!desired.has(uid)) operations.push(changeAdminCircleMember(selectedCircle.id, uid, "remove"));
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await Promise.all(operations);
      setNotice("تم حفظ أعضاء الدائرة بنجاح.");
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر حفظ أعضاء الدائرة. راجع حالة الدائرة وحاول مرة أخرى.");
      setRefresh(value => value + 1);
    } finally {
      setWorking(false);
    }
  }

  async function removeCircle() {
    if (!selectedCircle) return;
    if (selectedCircle.publishedAt !== null && !selectedCircle.isTest) {
      setError("لا يمكن حذف دائرة رسمية تم نشر قرعتها.");
      return;
    }
    const publishedTestWarning = selectedCircle.isTest && selectedCircle.publishedAt !== null
      ? "تنبيه: هذه دائرة تجريبية منشورة بالفعل. حذفها سيزيل نتيجة القرعة من حسابات المشاركين ويمسح محادثاتها ورسائلها. "
      : "";
    if (!window.confirm(publishedTestWarning + "سيتم حذف دائرة «" + selectedCircle.name + "» وجميع أعضائها وتوزيعها ورسائلها. سيتمكن الأعضاء من الانضمام إلى دوائر أخرى. هل تريد المتابعة؟")) return;
    setWorking(true); setError(""); setNotice("");
    try {
      const result = await deleteAdminCircle(selectedCircle.id);
      setSelectedCircleId("");
      setSelectedUids([]);
      setNotice(result.deletedCircle.wasPublished
        ? "تم حذف الدائرة التجريبية المنشورة «" + result.deletedCircle.name + "» وإزالة نتائجها ومحادثاتها."
        : "تم حذف دائرة «" + result.deletedCircle.name + "» بنجاح.");
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر حذف الدائرة.");
    } finally { setWorking(false); }
  }

  async function runDraw() {
    if (!selectedCircle) return;
    if (!window.confirm(`سيتم إجراء قرعة سرية لدائرة «${selectedCircle.name}» تضم ${selectedCircle.memberCount} مشتركاً. لا يمكن إعادة القرعة لهذه الدائرة. هل تريد المتابعة؟`)) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const result = await drawAdminCircle(selectedCircle.id);
      setNotice("تم تجهيز قرعة " + result.circle.participantCount + " مشتركاً. راجع جدول التوزيع وبدّل بين أي شخصين قبل النشر.");
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر إجراء القرعة.");
    } finally {
      setWorking(false);
    }
  }


  async function swapAssignmentPair(giverA: string, giverB: string) {
    if (!selectedCircle || giverA === giverB || selectedCircle.publishedAt) return;
    setWorking(true); setError(""); setNotice("");
    try {
      await swapAdminCircleAssignments(selectedCircle.id, giverA, giverB);
      setSelectedGivers([]);
      setDraggingGiver("");
      setDragOverGiver("");
      const result = await getAdminCircleAssignments(selectedCircle.id);
      setAssignments(result.assignments || []);
      setNotice("تم تبديل المستلمين بنجاح. راجع الجدول قبل النشر.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر تبديل المستلمين. تأكد أن التبديل لا يجعل أي شخص يهدي لنفسه.");
    } finally { setWorking(false); }
  }

  async function swapSelectedAssignments() {
    if (selectedGivers.length !== 2) return;
    await swapAssignmentPair(selectedGivers[0], selectedGivers[1]);
  }

  async function publishDraw() {
    if (!selectedCircle) return;
    if (!window.confirm("سيتم نشر قرعة «" + selectedCircle.name + "» وفتح الشات للمشاركين. بعد النشر لن يمكن تغيير التوزيع. هل تريد المتابعة؟")) return;
    setWorking(true); setError(""); setNotice("");
    try {
      const result = await publishAdminCircleDraw(selectedCircle.id);
      setNotice("تم نشر القرعة وفتح المحادثات لـ " + result.participantCount + " مشاركاً.");
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر نشر القرعة.");
    } finally { setWorking(false); }
  }

  const assignedToAnotherCircle = new Set(
    circles.filter(circle => circle.status !== "cancelled" && circle.id !== selectedCircle?.id)
      .flatMap(circle => circle.members.map(member => member.uid))
  );
  const eligiblePeople = selectedCircle
    ? people.filter(person => person.gender === selectedCircle.gender &&
      (selectedUids.includes(person.uid) || !assignedToAnotherCircle.has(person.uid)))
    : [];

  return <div className="circles-admin">
    <div className="circles-intro">
      <div><h2>إدارة الدوائر والقرعة</h2><p>أنشئ دائرة، أضف المشاركين المقبولين، ثم جهّز القرعة وراجعها قبل النشر.</p></div>
    </div>

    <form className="circle-create-form" onSubmit={handleCreateCircle}>
      <h3>إنشاء دائرة جديدة</h3>
      <label className="circle-field circle-name-field"><span>اسم الدائرة</span><input value={circleName} onChange={event => setCircleName(event.target.value)} required minLength={3} maxLength={60} placeholder="مثال: دائرة شباب"/></label>
      <label className="circle-field"><span>النوع</span><select value={gender} onChange={event => setGender(event.target.value as Gender)}><option value="male">أولاد</option><option value="female">بنات</option></select></label>
      <button className="primary-button" type="submit" disabled={working || circleName.trim().length < 3}>{working ? "جاري الإنشاء..." : "إنشاء الدائرة"}</button>
    </form>

    {error && <div className="notice-error"><CircleAlert size={18}/>{error}</div>}
    {notice && <div className="notice-success"><CheckCircle2 size={18}/>{notice}</div>}

    <div className="circle-workspace">
      <aside className="circle-list-panel">
        <h3>الدوائر الحالية</h3>
        {loading ? <p className="text-sm text-slate-500">جاري التحميل...</p> :
          circles.length === 0 ? <p className="text-sm text-slate-500">لم يتم إنشاء دوائر بعد.</p> :
          circles.map(circle => <button type="button" key={circle.id} className={"circle-list-item " + (circle.id === selectedCircleId ? "circle-list-item-active" : "")} onClick={() => setSelectedCircleId(circle.id)}>
            <b>{circle.name}</b>
            <span>{circle.gender === "male" ? "أولاد" : "بنات"} · {circle.isTest ? "قديمة (تجريبية)" : "رسمية"}</span>
            <small>{circle.memberCount} أعضاء · {circle.status === "open" ? "مفتوحة" : circle.status === "drawn" ? (circle.publishedAt ? "منشورة" : "جاهزة للنشر") : circle.status === "drawing" ? "جارٍ تجهيز القرعة" : "مغلقة"}</small>
          </button>)}
      </aside>

      <section className="circle-detail-panel">
        {!selectedCircle ? <div className="admin-empty">أنشئ دائرة جديدة لبدء التجربة.</div> : <>
          <div className="circle-detail-heading">
            <div><h3>{selectedCircle.name}</h3><p>{selectedCircle.isTest ? "دائرة قديمة من الاختبارات السابقة" : "دائرة رسمية"} · {selectedCircle.gender === "male" ? "أولاد" : "بنات"}</p></div>
            <span className={"admin-status " + (selectedCircle.publishedAt ? "admin-status-approved" : "admin-status-pending")}>{selectedCircle.status === "drawn" ? (selectedCircle.publishedAt ? "منشورة" : "جاهزة للنشر") : selectedCircle.status === "open" ? "مفتوحة للتعديل" : "مقفولة"}</span>
          </div>
          <div className="circle-member-toolbar">
            <span>الأعضاء المختارون: <b>{selectedUids.length}</b></span>
            <span>المتاحون من نفس النوع: {people.filter(person => person.gender === selectedCircle.gender).length}</span>
          </div>
          <div className="circle-members-grid">
            {eligiblePeople.length === 0 ? <p className="admin-empty">لا يوجد مشاركون مقبولون من هذا النوع حالياً.</p> :
              eligiblePeople.map(person => <label className={"circle-member-option " + (selectedCircle.status !== "open" ? "circle-member-option-locked" : "")} key={person.uid}>
                <input type="checkbox" checked={selectedUids.includes(person.uid)} disabled={selectedCircle.status !== "open" || working} onChange={() => toggleMember(person.uid)}/>
                <span><b>{person.fullName}</b><small dir="ltr">@{person.username}</small></span>
              </label>)}
          </div>
          <div className="circle-actions">
            {selectedCircle.status === "open" && <button className="secondary-button" type="button" disabled={working} onClick={() => void saveMembers()}>{working ? "جاري الحفظ..." : "حفظ الأعضاء"}</button>}
            <button className="primary-button" type="button" disabled={working || selectedCircle.status !== "open" || selectedCircle.memberCount < 2} onClick={() => void runDraw()}>
              {working ? "جاري التنفيذ..." : "تجهيز معاينة القرعة"}
            </button>
          </div>
          <div className="circle-delete-row">
            <button className="admin-action admin-action-rejected" type="button" disabled={working || (selectedCircle.publishedAt !== null && !selectedCircle.isTest) || selectedCircle.status === "drawing"} onClick={() => void removeCircle()}>
              حذف الدائرة القديمة
            </button>
            {selectedCircle.publishedAt !== null && !selectedCircle.isTest && <small>الدائرة الرسمية المنشورة لا يمكن حذفها.</small>}
            {selectedCircle.publishedAt !== null && selectedCircle.isTest && <small>دائرة تجريبية منشورة: الحذف سيمسح النتائج والمحادثات المرتبطة بها.</small>}
          </div>
          {selectedCircle.memberCount < 2 && selectedCircle.status === "open" && <p className="circle-helper">أضف مشتركين مقبولين اثنين على الأقل قبل إجراء القرعة.</p>}
          {selectedCircle.status === "drawn" && <div className="draw-preview">
            <div className="draw-preview-heading">
              <div><h4>معاينة توزيع القرعة</h4><p>راجع التوزيع بالكامل. اختر شخصين لتبديل المستلمين بينهما قبل النشر.</p></div>
              <span className={"admin-status " + (selectedCircle.publishedAt ? "admin-status-approved" : "admin-status-pending")}>{selectedCircle.publishedAt ? "تم النشر" : "غير منشورة"}</span>
            </div>
            {previewError && <div className="notice-error"><CircleAlert size={18}/>{previewError}</div>}
            {previewLoading ? <p className="circle-helper">جاري تحميل التوزيع...</p> : assignments.length === 0 ? <p className="admin-empty">لا يوجد توزيع محفوظ لهذه الدائرة.</p> :
              <>
                <p className="swap-instructions">طريقة سهلة: اسحب صف الشخص وأسقطه على صف الشخص الآخر للتبديل فورًا. ويمكنك بدلًا من ذلك تحديد صفّين من مربعات الاختيار والضغط على زر التبديل.</p>
                <div className="admin-table-wrap draw-preview-table"><table className="admin-table">
                  <thead><tr><th>اختيار للتبديل</th><th>الشخص الذي سيهدي</th><th>الشخص الذي سيستلم الهدية</th></tr></thead>
                  <tbody>{assignments.map(assignment => <tr key={assignment.giverUid} draggable={!selectedCircle.publishedAt && !working} onDragStart={event => { setDraggingGiver(assignment.giverUid); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", assignment.giverUid); }} onDragOver={event => { if (!selectedCircle.publishedAt && !working && draggingGiver && draggingGiver !== assignment.giverUid) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDragOverGiver(assignment.giverUid); } }} onDragLeave={() => setDragOverGiver(current => current === assignment.giverUid ? "" : current)} onDrop={event => { event.preventDefault(); const sourceUid = draggingGiver || event.dataTransfer.getData("text/plain"); setDragOverGiver(""); if (sourceUid && sourceUid !== assignment.giverUid) void swapAssignmentPair(sourceUid, assignment.giverUid); }} onDragEnd={() => { setDraggingGiver(""); setDragOverGiver(""); }} className={dragOverGiver === assignment.giverUid ? "bg-emerald-50 ring-2 ring-inset ring-emerald-300" : draggingGiver === assignment.giverUid ? "opacity-50" : "cursor-grab"}>
                    <td><span className="inline-flex items-center gap-1 text-slate-400" title="اسحب الصف وضعه على صف آخر"><GripVertical size={16}/></span> <input type="checkbox" checked={selectedGivers.includes(assignment.giverUid)} disabled={Boolean(selectedCircle.publishedAt) || working} onChange={() => setSelectedGivers(current => current.includes(assignment.giverUid) ? current.filter(uid => uid !== assignment.giverUid) : current.length < 2 ? [...current, assignment.giverUid] : [current[1], assignment.giverUid])}/></td>
                    <td><b>{assignment.giverName}</b><small dir="ltr">@{assignment.giverUsername}</small></td>
                    <td><b>{assignment.receiverName}</b><small dir="ltr">@{assignment.receiverUsername}</small></td>
                  </tr>)}</tbody>
                </table></div>
              </>}
            {selectedCircle.publishedAt ? <p className="circle-helper">تم نشر النتيجة. ظهرت لكل مشارك نتيجته الخاصة وأصبحت المحادثات متاحة.</p> :
              <div className="circle-actions">
                <button className="secondary-button swap-draw-button" type="button" disabled={working || selectedGivers.length !== 2} onClick={() => void swapSelectedAssignments()}>بدّل المستلمين للشخصين المختارين ({selectedGivers.length}/2)</button>
                <button className="primary-button" type="button" disabled={working || assignments.length !== selectedCircle.memberCount || assignments.length < 2} onClick={() => void publishDraw()}>{working ? "جاري النشر..." : "نشر القرعة وفتح الشات"}</button>
              </div>}
          </div>}
        </>}
      </section>
    </div>
  </div>;
}


function AdminChats() {
  const [threads, setThreads] = useState<AdminChatThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState("");
  const [messages, setMessages] = useState<SecretChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const selectedThread = threads.find(thread => thread.threadId === selectedThreadId) || null;

  useEffect(() => {
    let active = true;
    const load = () => getAdminChatThreads()
      .then(result => {
        if (!active) return;
        const next = result.threads || [];
        setThreads(next);
        setSelectedThreadId(current => current && next.some(thread => thread.threadId === current) ? current : next[0]?.threadId || "");
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل محادثات المشاركين."); })
      .finally(() => { if (active) setLoadingThreads(false); });
    void load();
    const timer = window.setInterval(() => { void load(); }, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!selectedThread) { setMessages([]); return; }
    let active = true;
    const load = () => getAdminChatMessages(selectedThread.circleId, selectedThread.giverUid)
      .then(result => { if (active) setMessages(result.messages || []); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل رسائل المحادثة."); })
      .finally(() => { if (active) setLoadingMessages(false); });
    setLoadingMessages(true);
    void load();
    const timer = window.setInterval(() => { void load(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedThread?.circleId, selectedThread?.giverUid]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedThread || !draft.trim()) return;
    setSending(true); setError("");
    try {
      await sendAdminChatMessage(selectedThread.circleId, selectedThread.giverUid, draft.trim());
      setDraft("");
      const result = await getAdminChatMessages(selectedThread.circleId, selectedThread.giverUid);
      setMessages(result.messages || []);
      setThreads(current => current.map(thread => thread.threadId === selectedThread.threadId
        ? { ...thread, lastMessage: draft.trim(), lastMessageAt: Math.floor(Date.now() / 1000) }
        : thread));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر إرسال رسالة بابانويل.");
    } finally { setSending(false); }
  }

  return <section className="mt-4 secret-chat-panel">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-black text-navy">محادثات المشاركين</h2>
        <p className="mt-1 text-sm text-slate-500">يمكنك مراجعة المحادثات والرد على الطرفين باسم بابانويل. لن يظهر اسم المسؤول الحقيقي للمشاركين.</p>
      </div>
      <span className="assignment-label">{threads.length} محادثة</span>
    </div>
    {error && <div className="notice-error"><CircleAlert size={18}/>{error}</div>}
    {loadingThreads ? <div className="pending-card"><Clock3 size={22}/><p>جاري تحميل المحادثات...</p></div> :
      threads.length === 0 ? <div className="pending-card"><MessageCircle size={24}/><div><h3 className="font-bold">لا توجد محادثات منشورة</h3><p className="mt-1 text-sm leading-7">ستظهر هنا محادثات الدوائر بعد نشر القرعة.</p></div></div> :
      <div className="secret-chat-layout">
        <aside className="secret-chat-threads">
          {threads.map(thread => <button type="button" key={thread.threadId} className={"secret-chat-thread " + (thread.threadId === selectedThreadId ? "secret-chat-thread-active" : "")} onClick={() => setSelectedThreadId(thread.threadId)}>
            <b>{thread.giverName} ← {thread.receiverName}</b>
            <span>Secret Santa: {thread.giverName}</span>
            <small>{thread.circleName}</small>
            <small dir="ltr">@{thread.giverUsername} → @{thread.receiverUsername}</small>
            {thread.lastMessage && <small className="secret-chat-last">{thread.lastMessage}</small>}
          </button>)}
        </aside>
        <div className="secret-chat-conversation">
          {selectedThread && <>
            <div className="secret-chat-conversation-heading">
              <b>{selectedThread.giverName} ↔ {selectedThread.receiverName}</b>
              <span>{selectedThread.circleName} · عرض إداري</span>
            </div>
            <div className="secret-chat-messages">
              {loadingMessages ? <p className="circle-helper">جاري تحميل الرسائل...</p> : messages.length === 0 ? <p className="circle-helper">لا توجد رسائل بعد في هذه المحادثة.</p> :
                messages.map(message => <div className={"secret-chat-message " + (message.senderLabel === "بابانويل" ? "secret-chat-message-me" : "")} key={message.id}>
                  <small>{message.senderLabel}</small><p>{message.body}</p><time>{new Date(message.createdAt * 1000).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</time>
                </div>)}
            </div>
            <form className="secret-chat-compose" onSubmit={sendMessage}>
              <textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} rows={2} placeholder="اكتب رسالة باسم بابانويل..." required />
              <button className="primary-button" type="submit" disabled={sending || !draft.trim()}>{sending ? "إرسال..." : "إرسال باسم بابانويل"} <Send size={16}/></button>
            </form>
          </>}
        </div>
      </div>}
  </section>;
}

function MyAssignments() {
  const [assignments, setAssignments] = useState<MySecretAssignment[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [assignmentError, setAssignmentError] = useState("");

  useEffect(() => {
    let active = true;
    const load = () => getMySecretAssignments()
      .then(result => { if (active) setAssignments(result.assignments || []); })
      .catch(error => { if (active) setAssignmentError(error instanceof Error ? error.message : "تعذر تحميل نتيجة القرعة."); })
      .finally(() => { if (active) setLoadingAssignments(false); });
    void load();
    const timer = window.setInterval(() => { void load(); }, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return <div className="mt-8">
    <h2 className="mb-3 text-xl font-black text-navy">نتيجة القرعة</h2>
    {loadingAssignments ? <div className="pending-card"><Clock3 size={22}/><p>جاري تحميل نتيجتك...</p></div> :
      assignmentError ? <div className="notice-error"><CircleAlert size={18}/>{assignmentError}</div> :
      assignments.length === 0 ? <div className="pending-card"><Clock3 size={22}/><div><h3 className="font-bold">لم تتم القرعة بعد</h3><p className="mt-1 text-sm leading-7">بعد ضمك إلى دائرة واعتماد القرعة، ستظهر هنا بيانات الشخص الذي ستجهز له الهدية فقط.</p></div></div> :
      <div className="grid gap-4">
        {assignments.map(assignment => <div className="assignment-card" key={assignment.circleId}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="assignment-label">{assignment.isTest ? "نتيجة تجربة" : "نتيجة القرعة الرسمية"}</span>
            <span className="text-xs text-slate-500">{assignment.circleName}</span>
          </div>
          <p className="mt-4 text-sm text-slate-500">أنت Secret Santa الخاص بـ</p>
          <h3 className="mt-1 text-2xl font-black text-navy">{assignment.recipient.fullName}</h3>
          <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50 p-4">
            <p className="text-xs font-bold text-amber-900">قائمة الأمنيات</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-amber-950">{assignment.recipient.initialWishlist}</p>
          </div>
          <p className="mt-3 text-xs text-slate-400">النتيجة سرية؛ لن يظهر لك الشخص الذي سيهديك.</p>
        </div>)}
      </div>}
  </div>;
}


function SecretChat() {
  const [threads, setThreads] = useState<SecretChatThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState("");
  const [messages, setMessages] = useState<SecretChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const selectedThread = threads.find(thread => thread.threadId === selectedThreadId) || null;

  useEffect(() => {
    let active = true;
    const load = () => getMyChatThreads()
      .then(result => {
        if (!active) return;
        const next = result.threads || [];
        setThreads(next);
        setSelectedThreadId(current => current && next.some(thread => thread.threadId === current) ? current : next[0]?.threadId || "");
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل المحادثات."); })
      .finally(() => { if (active) setLoadingThreads(false); });
    void load();
    const timer = window.setInterval(() => { void load(); }, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!selectedThread) { setMessages([]); return; }
    let active = true;
    const load = () => getChatMessages(selectedThread.circleId, selectedThread.giverUid)
      .then(result => { if (active) setMessages(result.messages || []); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل رسائل المحادثة."); })
      .finally(() => { if (active) setLoadingMessages(false); });
    setLoadingMessages(true);
    void load();
    const timer = window.setInterval(() => { void load(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedThread?.circleId, selectedThread?.giverUid]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedThread || !draft.trim()) return;
    setSending(true); setError("");
    try {
      await sendChatMessage(selectedThread.circleId, selectedThread.giverUid, draft.trim());
      setDraft("");
      const result = await getChatMessages(selectedThread.circleId, selectedThread.giverUid);
      setMessages(result.messages || []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر إرسال الرسالة.");
    } finally { setSending(false); }
  }

  return <section className="mt-8 secret-chat-panel">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-black text-navy">المحادثات السرية</h2><p className="mt-1 text-sm text-slate-500">تظهر المحادثات بعد نشر القرعة. يمكن للمشرفين المصرح لهم مراجعتها عند الحاجة، وتظهر رسائل الإدارة باسم بابانويل.</p></div>
      <span className="assignment-label">{threads.length} محادثة</span>
    </div>
    {error && <div className="notice-error"><CircleAlert size={18}/>{error}</div>}
    {loadingThreads ? <div className="pending-card"><Clock3 size={22}/><p>جاري تحميل المحادثات...</p></div> :
      threads.length === 0 ? <div className="pending-card"><MessageCircle size={24}/><div><h3 className="font-bold">الشات لم يُفتح بعد</h3><p className="mt-1 text-sm leading-7">ستظهر محادثاتك هنا تلقائياً بعد أن تنشر الإدارة قرعة الدائرة التي تشارك فيها.</p></div></div> :
      <div className="secret-chat-layout">
        <aside className="secret-chat-threads">
          {threads.map(thread => <button type="button" key={thread.threadId} className={"secret-chat-thread " + (thread.threadId === selectedThreadId ? "secret-chat-thread-active" : "")} onClick={() => setSelectedThreadId(thread.threadId)}>
            <b>{thread.threadType === "outgoing" ? thread.partnerName : "Secret Santa"}</b>
            <span>{thread.threadType === "outgoing" ? "الشخص الذي ستهديه" : "الشخص الذي سيهديك"}</span>
            <small>{thread.circleName}{thread.isTest ? " · تجربة" : ""}</small>
            {thread.lastMessage && <small className="secret-chat-last">{thread.lastMessage}</small>}
          </button>)}
        </aside>
        <div className="secret-chat-conversation">
          {selectedThread && <>
            <div className="secret-chat-conversation-heading"><b>{selectedThread.threadType === "outgoing" ? selectedThread.partnerName : "Secret Santa"}</b><span>{selectedThread.circleName}</span></div>
            <div className="secret-chat-messages">
              {loadingMessages ? <p className="circle-helper">جاري تحميل الرسائل...</p> : messages.length === 0 ? <p className="circle-helper">ابدأ المحادثة برسالة لطيفة 🎁</p> :
                messages.map(message => <div className={"secret-chat-message " + (message.senderLabel === "أنت" ? "secret-chat-message-me" : "")} key={message.id}>
                  <small>{message.senderLabel}</small><p>{message.body}</p><time>{new Date(message.createdAt * 1000).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</time>
                </div>)}
            </div>
            <form className="secret-chat-compose" onSubmit={sendMessage}>
              <textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} rows={2} placeholder="اكتب رسالتك..." required />
              <button className="primary-button" type="submit" disabled={sending || !draft.trim()}>{sending ? "إرسال..." : "إرسال"} <Send size={16}/></button>
            </form>
          </>}
        </div>
      </div>}
  </section>;
}


function PasswordChangeDialog({ onClose }: { onClose: () => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (newPassword.length < 10) {
      setError("كلمة المرور الجديدة يجب ألا تقل عن 10 أحرف.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    setLoading(true);
    try {
      const result = await changeOwnPassword(currentPassword, newPassword);
      setSuccess(result.message || "تم تغيير كلمة المرور بنجاح.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر تغيير كلمة المرور.");
    } finally {
      setLoading(false);
    }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="password-dialog-title">
    <div className="auth-card w-full max-w-md">
      <div className="auth-heading">
        <div className="feature-icon"><KeyRound size={22}/></div>
        <h2 id="password-dialog-title">تغيير كلمة المرور</h2>
        <p>أدخل كلمة المرور الحالية، ثم اختر كلمة مرور جديدة لا تقل عن 10 أحرف.</p>
      </div>
      {error && <div className="notice-error"><CircleAlert size={18}/>{error}</div>}
      {success && <div className="notice-success"><CheckCircle2 size={18}/>{success}</div>}
      <form onSubmit={submit} className="grid gap-4">
        <Field label="كلمة المرور الحالية" type="password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} autoComplete="current-password" required minLength={1} dir="ltr"/>
        <Field label="كلمة المرور الجديدة" type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} autoComplete="new-password" required minLength={10} maxLength={128} dir="ltr"/>
        <Field label="تأكيد كلمة المرور الجديدة" type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" required minLength={10} maxLength={128} dir="ltr"/>
        <div className="flex flex-wrap justify-end gap-2">
          <button className="secondary-button" type="button" onClick={onClose}>إغلاق</button>
          <button className="primary-button" type="submit" disabled={loading || !currentPassword || newPassword.length < 10 || !confirmPassword}>
            {loading ? "جاري التغيير..." : "حفظ كلمة المرور"}
          </button>
        </div>
      </form>
    </div>
  </div>;
}

function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [profile, setProfile] = useState<ParticipantProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const [login, setLogin] = useState({ username: "", password: "" });
  const [registration, setRegistration] = useState({
    username: "", password: "", confirmPassword: "", fullName: "", phone: "",
    birthDate: "", gender: "male" as Gender, initialWishlist: "", consentAccepted: false
  });

  useEffect(() => {
    getCurrentParticipant()
      .then(current => { setProfile(current); if (isAdminRole(current.role)) setScreen("admin"); })
      .catch(() => sessionStorage.removeItem("secretSanta2027Session"))
      .finally(() => setChecking(false));
  }, []);

  function openScreen(next: Screen) {
    setError("");
    setNotice("");
    setScreen(next);
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const current = await loginParticipant(login.username, login.password);
      setProfile(current);
      setScreen(isAdminRole(current.role) ? "admin" : "home");
      setNotice("تم تسجيل الدخول بنجاح.");
      setLogin({ username: "", password: "" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تسجيل الدخول.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    if (registration.password !== registration.confirmPassword) {
      setError("كلمتا المرور غير متطابقتين.");
      setLoading(false);
      return;
    }
    try {
      const current = await registerParticipant({
        username: registration.username,
        password: registration.password,
        fullName: registration.fullName,
        phone: registration.phone,
        birthDate: registration.birthDate,
        gender: registration.gender,
        initialWishlist: registration.initialWishlist,
        consentAccepted: registration.consentAccepted
      });
      setProfile(current);
      setScreen("home");
      setNotice("تم إنشاء حسابك بنجاح. طلب اشتراكك في انتظار موافقة الإدارة.");
      setRegistration({
        username: "", password: "", confirmPassword: "", fullName: "", phone: "",
        birthDate: "", gender: "male", initialWishlist: "", consentAccepted: false
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إتمام التسجيل.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    await detachCurrentPushSubscription();
    await logoutParticipant();
    setProfile(null);
    setNotice("تم تسجيل الخروج.");
    setLoading(false);
    setScreen("home");
  }

  if (checking) {
    return <main className="min-h-screen grid place-items-center">
      <div className="text-center text-slate-500"><Gift className="mx-auto mb-3" size={34} /><p>جاري تحميل حسابك...</p></div>
    </main>;
  }

  return <main className="min-h-screen overflow-hidden">
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-5">
      <button className="flex items-center gap-3 text-right" onClick={() => openScreen("home")} type="button">
        <div className="brand-mark"><Gift size={23} /></div>
        <div>
          <p className="font-bold tracking-wide">{APP_TITLE.toUpperCase()} {EVENT_YEAR}</p>
          <p className="text-xs text-slate-500">{ORGANIZATION_NAME}</p>
        </div>
      </button>
      <div className="flex items-center gap-2">
        {profile ? <>
          <span className="hidden text-sm font-semibold text-slate-600 sm:inline">أهلاً، {profile.fullName}</span>
          <NotificationCenter key={profile.uid} profile={profile}/>
          <button className="secondary-button" onClick={() => setPasswordDialogOpen(true)} type="button"><KeyRound size={16}/> تغيير كلمة المرور</button>
          {isAdminRole(profile.role) && <button className="secondary-button" onClick={() => setScreen("admin")} type="button"><ShieldCheck size={16}/> لوحة الإدارة</button>}
          <button className="secondary-button" onClick={handleLogout} disabled={loading} type="button"><LogOut size={16} /> خروج</button>
        </> : <>
          <button className="secondary-button" onClick={() => openScreen("login")} type="button"><LogIn size={16} /> دخول</button>
          <button className="primary-button !px-4 !py-2.5" onClick={() => openScreen("register")} type="button"><UserPlus size={16} /> تسجيل</button>
        </>}
      </div>
    </header>

    {passwordDialogOpen && <PasswordChangeDialog onClose={() => setPasswordDialogOpen(false)}/>}

    {notice && <div className="mx-auto max-w-6xl px-5"><div className="notice-success"><CheckCircle2 size={18} />{notice}<button onClick={() => setNotice("")} type="button" aria-label="إغلاق">×</button></div></div>}
    {error && <div className="mx-auto max-w-6xl px-5"><div className="notice-error"><CircleAlert size={18} />{error}<button onClick={() => setError("")} type="button" aria-label="إغلاق">×</button></div></div>}

    {profile ? screen === "admin" && isAdminRole(profile.role) ? <AdminDashboard onBack={() => setScreen("home")} role={profile.role as AdminRole} currentUid={profile.uid} /> : <section className="mx-auto max-w-5xl px-5 py-12">
      <div className="dashboard-panel">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-forest">مساحة المشترك</p>
            <h1 className="mt-2 text-3xl font-black text-navy">أهلاً بيك يا {profile.fullName}</h1>
            <p className="mt-2 text-slate-500">اسم المستخدم: <b dir="ltr">{profile.username}</b></p>
          </div>
          <div className={"status-pill " + (profile.registrationStatus === "approved" ? "status-approved" : "status-pending")}>
            {profile.registrationStatus === "approved" ? <CheckCircle2 size={17} /> : <Clock3 size={17} />}
            {statusLabels[profile.registrationStatus] || "حالة الحساب"}
          </div>
        </div>
        {profile.registrationStatus === "pending" ? <div className="pending-card mt-8">
          <Clock3 size={26} />
          <div><h2 className="font-bold">طلب اشتراكك وصل للإدارة</h2><p className="mt-1 text-sm leading-7">تقدر تدخل حسابك لمتابعة الحالة، لكن مميزات الحدث والدوائر والقرعة هتكون متاحة بعد موافقة الإدارة.</p></div>
        </div> : profile.registrationStatus === "approved" ? <div className="pending-card mt-8"><CheckCircle2 size={26}/><div><h2 className="font-bold">تم قبول اشتراكك</h2><p className="mt-1 text-sm leading-7">نتيجة القرعة والمحادثات هتظهر هنا بعد نشر الإدارة للقرعة.</p></div></div> : <div className="pending-card mt-8"><CircleAlert size={26}/><div><h2 className="font-bold">{statusLabels[profile.registrationStatus] || "حالة الحساب"}</h2><p className="mt-1 text-sm leading-7">راجع إدارة الحدث لمعرفة التفاصيل.</p></div></div>}
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="profile-data"><span>رقم الموبايل</span><b dir="ltr">{profile.phone}</b></div>
          <div className="profile-data"><span>تاريخ الميلاد</span><b dir="ltr">{profile.birthDate}</b></div>
          <div className="profile-data"><span>النوع</span><b>{profile.gender === "male" ? "ولد" : "بنت"}</b></div>
          <div className="profile-data"><span>قائمة الأمنيات الأولية</span><b>{profile.initialWishlist}</b></div>
        </div>
        {profile.registrationStatus === "approved" && <><MyAssignments /><SecretChat /></>}
      </div>
    </section> : screen === "login" ? <section className="mx-auto max-w-xl px-5 py-12">
      <form className="auth-card" onSubmit={handleLogin}>
        <div className="auth-heading"><div className="feature-icon"><LogIn size={22}/></div><h1>تسجيل الدخول</h1><p>استخدم اسم المستخدم وكلمة المرور.</p></div>
        <Field label="اسم المستخدم" value={login.username} onChange={e => setLogin({...login,username:e.target.value})} autoComplete="username" required minLength={3} maxLength={24} dir="ltr" placeholder="username" />
        <Field label="كلمة المرور" type="password" value={login.password} onChange={e => setLogin({...login,password:e.target.value})} autoComplete="current-password" required minLength={10} placeholder="••••••••••" dir="ltr" />
        <button className="primary-button w-full justify-center" disabled={loading} type="submit">{loading ? "جاري تسجيل الدخول..." : "دخول إلى حسابي"} <ArrowLeft size={17}/></button>
        <p className="text-center text-sm text-slate-500">ليس لديك حساب؟ <button className="text-santa font-bold" type="button" onClick={() => openScreen("register")}>سجّل الآن</button></p>
      </form>
    </section> : screen === "register" ? <section className="mx-auto max-w-2xl px-5 py-12">
      <form className="auth-card" onSubmit={handleRegister}>
        <div className="auth-heading"><div className="feature-icon"><UserPlus size={22}/></div><h1>إنشاء حساب جديد</h1><p>التسجيل متاح للمشاركين من عمر 18 سنة فأكثر.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="اسم المستخدم" value={registration.username} onChange={e => setRegistration({...registration,username:e.target.value})} autoComplete="username" required minLength={3} maxLength={24} dir="ltr" placeholder="mina2027" />
          <Field label="الاسم بالكامل" value={registration.fullName} onChange={e => setRegistration({...registration,fullName:e.target.value})} autoComplete="name" required maxLength={100} placeholder="الاسم باللغة العربية" />
          <Field label="رقم الموبايل" value={registration.phone} onChange={e => setRegistration({...registration,phone:e.target.value})} autoComplete="tel" required dir="ltr" inputMode="tel" placeholder="01012345678" />
          <Field label="تاريخ الميلاد" type="date" value={registration.birthDate} onChange={e => setRegistration({...registration,birthDate:e.target.value})} required />
          <Field label="كلمة المرور" type="password" value={registration.password} onChange={e => setRegistration({...registration,password:e.target.value})} autoComplete="new-password" required minLength={10} dir="ltr" placeholder="10 أحرف على الأقل" />
          <Field label="تأكيد كلمة المرور" type="password" value={registration.confirmPassword} onChange={e => setRegistration({...registration,confirmPassword:e.target.value})} autoComplete="new-password" required minLength={10} dir="ltr" placeholder="أعد كتابة كلمة المرور" />
        </div>
        <label className="field-label"><span>النوع</span><select className="form-input" value={registration.gender} onChange={e => setRegistration({...registration,gender:e.target.value as Gender})}><option value="male">ولد</option><option value="female">بنت</option></select></label>
        <label className="field-label"><span>قائمة الأمنيات الأولية</span><textarea className="form-input min-h-28" value={registration.initialWishlist} onChange={e => setRegistration({...registration,initialWishlist:e.target.value})} required minLength={3} maxLength={2000} placeholder="اكتب الهدايا أو الأشياء التي تحبها..." /></label>
        <label className="consent-row"><input type="checkbox" checked={registration.consentAccepted} onChange={e => setRegistration({...registration,consentAccepted:e.target.checked})} required /><span>أوافق على شروط المشاركة وسياسة الخصوصية، وأقر بأن عمري 18 سنة أو أكثر، وأعلم أن المحادثات قد يراجعها المشرفون المصرح لهم.</span></label>
        <button className="primary-button w-full justify-center" disabled={loading} type="submit">{loading ? "جاري إنشاء الحساب..." : "إنشاء الحساب"} <ArrowLeft size={17}/></button>
        <p className="text-center text-sm text-slate-500">لديك حساب بالفعل؟ <button className="text-santa font-bold" type="button" onClick={() => openScreen("login")}>تسجيل الدخول</button></p>
      </form>
    </section> : <section className="hero mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2 md:py-24">
      <div>
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900"><Snowflake size={16}/> موسم المحبة والعطاء</div>
        <h1 className="max-w-xl text-4xl font-black leading-tight text-navy md:text-6xl">هدية صغيرة… <span className="text-santa">وفرحة كبيرة</span></h1>
        <p className="mt-6 max-w-lg text-lg leading-9 text-slate-600">أهلاً بيكم في منصة {APP_TITLE} {EVENT_YEAR}. مساحة تجمعنا للمشاركة، المفاجآت، وصناعة ذكريات جميلة مع بعض.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button className="primary-button" onClick={() => openScreen("register")} type="button">ابدأ التسجيل <ArrowLeft size={17}/></button>
          <button className="secondary-button" onClick={() => openScreen("login")} type="button">لدي حساب بالفعل</button>
        </div>
      </div>
      <div className="hero-art"><div className="snow snow-one">✦</div><div className="snow snow-two">✧</div><div className="gift-box"><div className="gift-ribbon-v"/><div className="gift-ribbon-h"/><div className="gift-bow">∞</div></div><div className="hero-caption">{APP_TITLE} <b>{EVENT_YEAR}</b></div></div>
    </section>}

    {!profile && screen === "home" && <section className="mx-auto max-w-6xl px-5 pb-20">
      <div className="mb-8 text-center"><p className="text-sm font-bold text-forest">مميزات المنصة</p><h2 className="mt-2 text-3xl font-black text-navy">كل تفاصيل الاحتفال في مكان واحد</h2></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{features.map(({icon:Icon,title,desc})=><article className="feature-card" key={title}><div className="feature-icon"><Icon size={22}/></div><h3 className="mt-4 font-bold text-navy">{title}</h3><p className="mt-2 text-sm leading-7 text-slate-500">{desc}</p></article>)}</div>
    </section>}
    <footer className="border-t border-slate-200 bg-white/70 px-5 py-7 text-center text-sm text-slate-500">© {EVENT_YEAR} {APP_TITLE} – {ORGANIZATION_NAME}</footer>
  </main>;
}

export default App;
