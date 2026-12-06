import { Gift, ShieldCheck, Users, MessageCircle, Camera, Bell, ArrowLeft, Snowflake } from 'lucide-react';

const features = [
 {icon:Gift,title:'قائمة الأمنيات',desc:'جهّز قائمة الهدايا التي تحبها.'},
 {icon:Users,title:'دوائر المشاركة',desc:'دوائر منفصلة للأولاد والبنات.'},
 {icon:MessageCircle,title:'المحادثة السرية',desc:'تواصل نصي خاص بعد اعتماد القرعة.'},
 {icon:Camera,title:'Photo Booth',desc:'التقط صوراً واصنع ذكريات الاحتفال.'},
 {icon:Bell,title:'الإشعارات',desc:'تابع موافقات التسجيل وإعلانات الحدث.'},
 {icon:ShieldCheck,title:'الخصوصية',desc:'نتيجة كل مشارك لا تظهر إلا لصاحبها.'}
];

export default function App() {
 return <main className="min-h-screen overflow-hidden">
  <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
   <div className="flex items-center gap-3"><div className="brand-mark"><Gift size={23}/></div><div><p className="font-bold tracking-wide">SECRET SANTA 2027</p><p className="text-xs text-slate-500">كنيسة مارمينا – شبين الكوم</p></div></div>
   <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">قريباً</span>
  </header>
  <section className="hero mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2 md:py-24">
   <div><div className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900"><Snowflake size={16}/> موسم المحبة والعطاء</div>
    <h1 className="max-w-xl text-4xl font-black leading-tight text-navy md:text-6xl">هدية صغيرة… <span className="text-santa">وفرحة كبيرة</span></h1>
    <p className="mt-6 max-w-lg text-lg leading-9 text-slate-600">أهلاً بيكم في منصة Secret Santa 2027. مساحة تجمعنا للمشاركة، المفاجآت، وصناعة ذكريات جميلة مع بعض.</p>
    <div className="mt-8 flex flex-wrap gap-3"><button className="primary-button" type="button" disabled>التسجيل سيتاح قريباً <ArrowLeft size={17}/></button><span className="self-center text-xs text-slate-500">نسخة تأسيسية – Phase 1</span></div>
   </div>
   <div className="hero-art"><div className="snow snow-one">✦</div><div className="snow snow-two">✧</div><div className="gift-box"><div className="gift-ribbon-v"/><div className="gift-ribbon-h"/><div className="gift-bow">∞</div></div><div className="hero-caption">Secret Santa <b>2027</b></div></div>
  </section>
  <section className="mx-auto max-w-6xl px-5 pb-20"><div className="mb-8 text-center"><p className="text-sm font-bold text-forest">مميزات المنصة</p><h2 className="mt-2 text-3xl font-black text-navy">كل تفاصيل الاحتفال في مكان واحد</h2></div>
   <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{features.map(({icon:Icon,title,desc})=><article className="feature-card" key={title}><div className="feature-icon"><Icon size={22}/></div><h3 className="mt-4 font-bold text-navy">{title}</h3><p className="mt-2 text-sm leading-7 text-slate-500">{desc}</p></article>)}</div>
  </section>
  <footer className="border-t border-slate-200 bg-white/70 px-5 py-7 text-center text-sm text-slate-500">© 2027 Secret Santa – St. Mina Church, Shebin El Kom</footer>
 </main>;
}