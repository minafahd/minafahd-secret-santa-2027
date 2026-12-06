import { useEffect, useState, type FormEvent, type InputHTMLAttributes } from "react";
import {
  Gift, ShieldCheck, Users, MessageCircle, Camera, Bell, ArrowLeft,
  Snowflake, LogIn, UserPlus, LogOut, Clock3, CheckCircle2, CircleAlert
} from "lucide-react";
import {
  getCurrentParticipant, loginParticipant, logoutParticipant, registerParticipant, getAdminParticipants, updateParticipantStatus,
  getAdminCircles, createAdminCircle, changeAdminCircleMember, drawAdminCircle, getMySecretAssignments,
  type ParticipantProfile, type AdminParticipant, type AdminParticipantStatus, type AdminParticipantSummary,
  type AdminCircle, type MySecretAssignment
} from "./lib/api";

type Screen = "home" | "login" | "register" | "admin";
type Gender = "male" | "female";

const features = [
  { icon: Gift, title: "قائمة الأمنيات", desc: "جهّز قائمة الهدايا التي تحبها." },
  { icon: Users, title: "دوائر المشاركة", desc: "دوائر منفصلة للأولاد والبنات." },
  { icon: MessageCircle, title: "المحادثة السرية", desc: "تواصل نصي خاص بعد اعتماد القرعة." },
  { icon: Camera, title: "Photo Booth", desc: "التقط صوراً واصنع ذكريات الاحتفال." },
  { icon: Bell, title: "الإشعارات", desc: "تابع موافقات التسجيل وإعلانات الحدث." },
  { icon: ShieldCheck, title: "الخصوصية", desc: "نتيجة كل مشارك لا تظهر إلا لصاحبها." }
];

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



const adminStatusLabels: Record<string, string> = {
  pending: "في انتظار المراجعة",
  approved: "مقبول",
  rejected: "مرفوض",
  suspended: "موقوف"
};

function AdminDashboard({ onBack }: { onBack: () => void }) {
  const [activeTab, setActiveTab] = useState<"registrations" | "circles">("registrations");
  const [items, setItems] = useState<AdminParticipant[]>([]);
  const [summary, setSummary] = useState<AdminParticipantSummary>({
    total: 0, pending: 0, approved: 0, rejected: 0, suspended: 0
  });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"all" | AdminParticipantStatus>("pending");
  const [genderFilter, setGenderFilter] = useState<"all" | Gender>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [workingUid, setWorkingUid] = useState("");
  const [adminError, setAdminError] = useState("");
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    let active = true;
    setLoadingList(true);
    setAdminError("");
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
  }, [page, statusFilter, genderFilter, search, refresh]);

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
          <p className="mt-2 text-sm text-slate-500">إدارة طلبات الاشتراك والدوائر التجريبية والقرعة.</p>
        </div>
        <button className="secondary-button" type="button" onClick={onBack}>العودة لحسابي</button>
      </div>

      <div className="admin-tabs">
        <button type="button" className={activeTab === "registrations" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("registrations")}>طلبات التسجيل</button>
        <button type="button" className={activeTab === "circles" ? "admin-tab admin-tab-active" : "admin-tab"} onClick={() => setActiveTab("circles")}>الدوائر والقرعة</button>
      </div>

      {activeTab === "circles" ? <AdminCircles /> : <>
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
          <button className="secondary-button" type="button" onClick={() => { setSearchInput(""); setSearch(""); setStatusFilter("pending"); setGenderFilter("all"); setPage(1); setRefresh(value => value + 1); }}>إعادة ضبط</button>
        </form>

        {adminError && <div className="notice-error"><CircleAlert size={18}/>{adminError}</div>}

        <div className="admin-table-header">
          <h2>طلبات الاشتراك</h2>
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
      </>}
    </div>
  </section>;
}

function AdminCircles() {
  const [circles, setCircles] = useState<AdminCircle[]>([]);
  const [people, setPeople] = useState<AdminParticipant[]>([]);
  const [selectedCircleId, setSelectedCircleId] = useState("");
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [circleName, setCircleName] = useState("دائرة تجريبية - شباب");
  const [gender, setGender] = useState<Gender>("male");
  const [isTest, setIsTest] = useState(true);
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
      getAdminParticipants({ page: 1, limit: 50, status: "approved", gender: "all", search: "" })
    ]).then(([circleResult, peopleResult]) => {
      if (!active) return;
      const nextCircles = circleResult.circles || [];
      setCircles(nextCircles);
      setPeople(peopleResult.items || []);
      setSelectedCircleId(current => current || nextCircles[0]?.id || "");
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل الدوائر والمشتركين.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    setSelectedUids(selectedCircle?.members.map(member => member.uid) || []);
  }, [selectedCircleId, circles]);

  async function handleCreateCircle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const result = await createAdminCircle({ name: circleName.trim(), gender, isTest });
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

  async function runDraw() {
    if (!selectedCircle) return;
    if (!window.confirm(`سيتم إجراء قرعة سرية لدائرة «${selectedCircle.name}» تضم ${selectedCircle.memberCount} مشتركاً. لا يمكن إعادة القرعة لهذه الدائرة. هل تريد المتابعة؟`)) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const result = await drawAdminCircle(selectedCircle.id);
      setNotice(`تمت القرعة بنجاح لـ ${result.circle.participantCount} مشتركين. كل مشترك سيشاهد الشخص الذي سيهديه فقط عند تسجيل الدخول.`);
      setRefresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر إجراء القرعة.");
    } finally {
      setWorking(false);
    }
  }

  const assignedOfficialElsewhere = new Set(
    circles.filter(circle => !circle.isTest && circle.id !== selectedCircle?.id)
      .flatMap(circle => circle.members.map(member => member.uid))
  );
  const eligiblePeople = selectedCircle
    ? people.filter(person => person.gender === selectedCircle.gender &&
      (selectedUids.includes(person.uid) || selectedCircle.isTest || !assignedOfficialElsewhere.has(person.uid)))
    : [];

  return <div className="circles-admin">
    <div className="circles-intro">
      <div><h2>إدارة الدوائر والقرعة</h2><p>أنشئ دائرة تجريبية، أضف المشاركين المقبولين، ثم نفّذ القرعة مرة واحدة.</p></div>
      <span className="test-mode-badge">التجربة منفصلة عن الدوائر الرسمية</span>
    </div>

    <form className="circle-create-form" onSubmit={handleCreateCircle}>
      <h3>إنشاء دائرة جديدة</h3>
      <label className="circle-field circle-name-field"><span>اسم الدائرة</span><input value={circleName} onChange={event => setCircleName(event.target.value)} required minLength={3} maxLength={60} placeholder="مثال: دائرة تجريبية - شباب"/></label>
      <label className="circle-field"><span>النوع</span><select value={gender} onChange={event => setGender(event.target.value as Gender)}><option value="male">أولاد</option><option value="female">بنات</option></select></label>
      <label className="circle-test-toggle"><input type="checkbox" checked={isTest} onChange={event => setIsTest(event.target.checked)}/><span>دائرة تجريبية</span></label>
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
            <span>{circle.gender === "male" ? "أولاد" : "بنات"} · {circle.isTest ? "تجريبية" : "رسمية"}</span>
            <small>{circle.memberCount} أعضاء · {circle.status === "open" ? "مفتوحة" : circle.status === "drawn" ? "تمت القرعة" : circle.status === "drawing" ? "جارٍ إجراء القرعة" : "مغلقة"}</small>
          </button>)}
      </aside>

      <section className="circle-detail-panel">
        {!selectedCircle ? <div className="admin-empty">أنشئ دائرة جديدة لبدء التجربة.</div> : <>
          <div className="circle-detail-heading">
            <div><h3>{selectedCircle.name}</h3><p>{selectedCircle.isTest ? "دائرة تجريبية" : "دائرة رسمية"} · {selectedCircle.gender === "male" ? "أولاد" : "بنات"}</p></div>
            <span className={"admin-status " + (selectedCircle.status === "drawn" ? "admin-status-approved" : "admin-status-pending")}>{selectedCircle.status === "drawn" ? "تمت القرعة" : selectedCircle.status === "open" ? "مفتوحة للتعديل" : "مقفولة"}</span>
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
              {working ? "جاري التنفيذ..." : "إجراء القرعة"}
            </button>
          </div>
          {selectedCircle.memberCount < 2 && selectedCircle.status === "open" && <p className="circle-helper">أضف مشتركين مقبولين اثنين على الأقل قبل إجراء القرعة.</p>}
          {selectedCircle.status === "drawn" && <p className="circle-helper">تم إغلاق هذه الدائرة بعد القرعة. لإعادة التجربة، أنشئ دائرة تجريبية جديدة.</p>}
        </>}
      </section>
    </div>
  </div>;
}

function MyAssignments() {
  const [assignments, setAssignments] = useState<MySecretAssignment[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [assignmentError, setAssignmentError] = useState("");

  useEffect(() => {
    let active = true;
    getMySecretAssignments()
      .then(result => { if (active) setAssignments(result.assignments || []); })
      .catch(error => { if (active) setAssignmentError(error instanceof Error ? error.message : "تعذر تحميل نتيجة القرعة."); })
      .finally(() => { if (active) setLoadingAssignments(false); });
    return () => { active = false; };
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

function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [profile, setProfile] = useState<ParticipantProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [login, setLogin] = useState({ username: "", password: "" });
  const [registration, setRegistration] = useState({
    username: "", password: "", confirmPassword: "", fullName: "", phone: "",
    birthDate: "", gender: "male" as Gender, initialWishlist: "", consentAccepted: false
  });

  useEffect(() => {
    getCurrentParticipant()
      .then(current => { setProfile(current); if (current.role === "super_admin" || current.role === "registration_admin") setScreen("admin"); })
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
      setScreen(current.role === "super_admin" || current.role === "registration_admin" ? "admin" : "home");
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
          <p className="font-bold tracking-wide">SECRET SANTA 2027</p>
          <p className="text-xs text-slate-500">كنيسة مارمينا – شبين الكوم</p>
        </div>
      </button>
      <div className="flex items-center gap-2">
        {profile ? <>
          <span className="hidden text-sm font-semibold text-slate-600 sm:inline">أهلاً، {profile.fullName}</span>
          {(profile.role === "super_admin" || profile.role === "registration_admin") && <button className="secondary-button" onClick={() => setScreen("admin")} type="button"><ShieldCheck size={16}/> لوحة الإدارة</button>}
          <button className="secondary-button" onClick={handleLogout} disabled={loading} type="button"><LogOut size={16} /> خروج</button>
        </> : <>
          <button className="secondary-button" onClick={() => openScreen("login")} type="button"><LogIn size={16} /> دخول</button>
          <button className="primary-button !px-4 !py-2.5" onClick={() => openScreen("register")} type="button"><UserPlus size={16} /> تسجيل</button>
        </>}
      </div>
    </header>

    {notice && <div className="mx-auto max-w-6xl px-5"><div className="notice-success"><CheckCircle2 size={18} />{notice}<button onClick={() => setNotice("")} type="button" aria-label="إغلاق">×</button></div></div>}
    {error && <div className="mx-auto max-w-6xl px-5"><div className="notice-error"><CircleAlert size={18} />{error}<button onClick={() => setError("")} type="button" aria-label="إغلاق">×</button></div></div>}

    {profile ? screen === "admin" && (profile.role === "super_admin" || profile.role === "registration_admin") ? <AdminDashboard onBack={() => setScreen("home")} /> : <section className="mx-auto max-w-5xl px-5 py-12">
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
        </div> : profile.registrationStatus === "approved" ? <div className="pending-card mt-8"><CheckCircle2 size={26}/><div><h2 className="font-bold">تم قبول اشتراكك</h2><p className="mt-1 text-sm leading-7">هنفعّل مميزات الحدث في المرحلة التالية من التطوير.</p></div></div> : <div className="pending-card mt-8"><CircleAlert size={26}/><div><h2 className="font-bold">{statusLabels[profile.registrationStatus] || "حالة الحساب"}</h2><p className="mt-1 text-sm leading-7">راجع إدارة الحدث لمعرفة التفاصيل.</p></div></div>}
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="profile-data"><span>رقم الموبايل</span><b dir="ltr">{profile.phone}</b></div>
          <div className="profile-data"><span>تاريخ الميلاد</span><b dir="ltr">{profile.birthDate}</b></div>
          <div className="profile-data"><span>النوع</span><b>{profile.gender === "male" ? "ولد" : "بنت"}</b></div>
          <div className="profile-data"><span>قائمة الأمنيات الأولية</span><b>{profile.initialWishlist}</b></div>
        </div>
        {profile.registrationStatus === "approved" && <MyAssignments />}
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
        <p className="mt-6 max-w-lg text-lg leading-9 text-slate-600">أهلاً بيكم في منصة Secret Santa 2027. مساحة تجمعنا للمشاركة، المفاجآت، وصناعة ذكريات جميلة مع بعض.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button className="primary-button" onClick={() => openScreen("register")} type="button">ابدأ التسجيل <ArrowLeft size={17}/></button>
          <button className="secondary-button" onClick={() => openScreen("login")} type="button">لدي حساب بالفعل</button>
        </div>
      </div>
      <div className="hero-art"><div className="snow snow-one">✦</div><div className="snow snow-two">✧</div><div className="gift-box"><div className="gift-ribbon-v"/><div className="gift-ribbon-h"/><div className="gift-bow">∞</div></div><div className="hero-caption">Secret Santa <b>2027</b></div></div>
    </section>}

    {!profile && screen === "home" && <section className="mx-auto max-w-6xl px-5 pb-20">
      <div className="mb-8 text-center"><p className="text-sm font-bold text-forest">مميزات المنصة</p><h2 className="mt-2 text-3xl font-black text-navy">كل تفاصيل الاحتفال في مكان واحد</h2></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{features.map(({icon:Icon,title,desc})=><article className="feature-card" key={title}><div className="feature-icon"><Icon size={22}/></div><h3 className="mt-4 font-bold text-navy">{title}</h3><p className="mt-2 text-sm leading-7 text-slate-500">{desc}</p></article>)}</div>
    </section>}
    <footer className="border-t border-slate-200 bg-white/70 px-5 py-7 text-center text-sm text-slate-500">© 2027 Secret Santa – St. Mina Church, Shebin El Kom</footer>
  </main>;
}

export default App;
