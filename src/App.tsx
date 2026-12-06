import { useEffect, useState, type FormEvent, type InputHTMLAttributes } from "react";
import {
  Gift, ShieldCheck, Users, MessageCircle, Camera, Bell, ArrowLeft,
  Snowflake, LogIn, UserPlus, LogOut, Clock3, CheckCircle2, CircleAlert
} from "lucide-react";
import {
  getCurrentParticipant, loginParticipant, logoutParticipant, registerParticipant,
  type ParticipantProfile
} from "./lib/api";

type Screen = "home" | "login" | "register";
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
      .then(setProfile)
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
      setScreen("home");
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
          <button className="secondary-button" onClick={handleLogout} disabled={loading} type="button"><LogOut size={16} /> خروج</button>
        </> : <>
          <button className="secondary-button" onClick={() => openScreen("login")} type="button"><LogIn size={16} /> دخول</button>
          <button className="primary-button !px-4 !py-2.5" onClick={() => openScreen("register")} type="button"><UserPlus size={16} /> تسجيل</button>
        </>}
      </div>
    </header>

    {notice && <div className="mx-auto max-w-6xl px-5"><div className="notice-success"><CheckCircle2 size={18} />{notice}<button onClick={() => setNotice("")} type="button" aria-label="إغلاق">×</button></div></div>}
    {error && <div className="mx-auto max-w-6xl px-5"><div className="notice-error"><CircleAlert size={18} />{error}<button onClick={() => setError("")} type="button" aria-label="إغلاق">×</button></div></div>}

    {profile ? <section className="mx-auto max-w-5xl px-5 py-12">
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
