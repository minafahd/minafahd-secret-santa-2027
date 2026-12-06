# دليل تشغيل مشروع Secret Santa

هذا الدليل يشرح تشغيل نسخة مستقلة من المشروع على حسابات Firebase وCloudflare الخاصة بك، ثم إنشاء أول حساب **Super Admin**.

للتفاصيل التقنية الكاملة راجع [README الرئيسي](../README.md).

## 1. ما الذي يقدمه المشروع؟

- تسجيل المشاركين وتسجيل الدخول باسم المستخدم.
- مراجعة طلبات الاشتراك وقبولها أو رفضها أو إيقافها.
- دوائر منفصلة للأولاد والبنات.
- قرعة آمنة مع معاينة النتيجة والتبديل قبل النشر.
- إظهار نتيجة كل مشارك له وحده بعد نشر القرعة.
- محادثة سرية بين طرفي كل هدية.
- لوحة مسؤولين لمراجعة المحادثات وإرسال رسائل باسم بابانويل.
- صلاحيات منفصلة للتسجيلات والدوائر والمحادثات.
- تغيير كلمة المرور للمستخدم، وإعادة تعيينها إداريًا عند إعداد Firebase Admin الاختياري.

## 2. المتطلبات

تحتاج إلى:
- Node.js 20 أو أحدث و npm.
- حساب Firebase.
- حساب Cloudflare.
- Git وWrangler وFirebase CLI.

أنشئ نسخة Fork من المستودع أو نزّلها:

```bash
git clone https://github.com/minafahd/minafahd-secret-santa-2027.git my-secret-santa
cd my-secret-santa
npm install
```

## 3. إعداد Firebase

1. أنشئ Firebase Project جديدًا.
2. أضف Web App وخذ قيم إعدادات Firebase.
3. من Authentication → Sign-in method فعّل **Email/Password**.
4. أنشئ قاعدة Cloud Firestore الافتراضية في Native mode.
5. لا تحتاج إلى Firebase Storage أو Firebase Cloud Functions لتشغيل الوظائف الأساسية.

انسخ ملف الإعدادات:

```bash
cp .env.example .env.local
```

املأ قيم `VITE_FIREBASE_*` من إعدادات Web App. هذه قيم عامة خاصة بالواجهة، وليست مفتاح Service Account.

## 4. إعداد الحدث وCloudflare

اختر Event ID بسيطًا مثل:

`youth-secret-santa-2027`

ضع نفس القيمة في:
- `EVENT_ID` داخل `wrangler.toml`
- قيمة `request.resource.data.eventId` داخل `firestore.rules`

ثم سجل الدخول وأنشئ قاعدة D1:

```bash
npx wrangler login
npx wrangler d1 create secret-santa-auth
```

انسخ UUID الذي يظهر في النتيجة إلى `database_id` في `wrangler.toml`، وضع اسم قاعدة البيانات في `database_name`. حافظ على `binding = "AUTH_DB"` و`migrations_dir = "migrations"`.

تأكد من ضبط:
- `FIREBASE_PROJECT_ID`: معرف مشروع Firebase.
- `EVENT_ID`: معرف الحدث المختار.
- `APP_ORIGINS`: روابط الموقع المسموح لها بالاتصال بالـ Worker.
- `database_name` و`database_id`: قاعدة D1 الخاصة بك.

## 5. إنشاء جداول D1 وإضافة الأسرار

طبّق جميع migrations:

```bash
npx wrangler d1 migrations apply secret-santa-auth --remote
```

أضف API Key الخاص بـ Firebase كـ Worker Secret:

```bash
npx wrangler secret put FIREBASE_API_KEY
```

ولّد قيمتين عشوائيتين مختلفتين، كل واحدة على حدة:

```bash
openssl rand -base64 32
npx wrangler secret put INDEX_PEPPER

openssl rand -base64 32
npx wrangler secret put SESSION_ENCRYPTION_KEY
```

انسخ كل قيمة مولدة إلى طلب Wrangler المقابل. احتفظ بنسخة آمنة؛ لا تضع الأسرار داخل GitHub أو ملفات الواجهة.

## 6. نشر الـ Worker والموقع

انشر الـ Worker:

```bash
npm run worker:deploy
```

احتفظ بعنوان Worker الذي يظهر بعد النشر، وضعه في ملف `.env.production`:

```bash
VITE_API_BASE_URL=https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev
```

ثم انشر قواعد Firestore وابنِ الواجهة وانشرها:

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project YOUR_FIREBASE_PROJECT_ID
npm run build
npx firebase-tools deploy --only hosting --project YOUR_FIREBASE_PROJECT_ID
```

استبدل `YOUR_FIREBASE_PROJECT_ID` بمعرف مشروعك، وتأكد أن `APP_ORIGINS` يحتوي على رابط Firebase Hosting الصحيح.

## 7. إنشاء أول Super Admin

لا توجد طريقة عامة تسمح لأي مشترك بتحويل نفسه إلى مسؤول. أول مسؤول يتم إنشاؤه من D1 بواسطة مالك المشروع فقط.

1. افتح الموقع المنشور وسجّل حساب المالك من نموذج التسجيل الطبيعي.
2. احفظ اسم المستخدم وكلمة المرور في Password Manager.
3. افتح Cloud Shell أو Terminal مسجلًا على نفس حساب Cloudflare الذي يحتوي قاعدة D1.
4. من مجلد المشروع نفّذ:

```bash
bash scripts/bootstrap-super-admin.sh
```

5. أدخل اسم قاعدة D1، ثم Event ID، ثم اسم المستخدم الذي سجلت به.
6. راجع نتيجة الأمر. يجب أن ترى:
   - `registration_status = approved`
   - `role = super_admin`
   - `is_active = 1`
7. اخرج من الموقع ثم سجل الدخول مرة أخرى. ستظهر لوحة الإدارة.

السكريبت لا يطلب كلمة المرور ولا يقرأها أو يحفظها. كما أنه لن ينشئ أول Super Admin إذا كان هناك Super Admin نشط بالفعل لنفس الحدث.

## 8. إضافة باقي المسؤولين

بعد الدخول كـ Super Admin افتح لوحة الإدارة ثم **إدارة المشرفين**. اختر حسابًا مقبولًا وحدد الصلاحية المناسبة:

| الصلاحية | المسؤولية |
|---|---|
| Event Admin | التسجيلات والدوائر والقرعة والمحادثات |
| Registration Admin | مراجعة تسجيلات المشاركين |
| Circle Admin | الدوائر والقرعة |
| Chat Moderator | مراجعة المحادثات والرد باسم بابانويل |

لا تمنح صلاحيات إدارية إلا للأشخاص الموثوقين؛ بعض المسؤولين يمكنهم رؤية بيانات المشاركين أو المحادثات الخاصة.

## ملاحظات الأمان

- لا ترفع ملفات JSON الخاصة بـ Service Account إلى GitHub.
- لا تضع كلمات المرور أو مفاتيح Firebase أو Cloudflare في ملفات الواجهة.
- ملف `.dev.vars` مخصص لأسرار التطوير المحلي، وهو مستثنى من Git.
- لا تغيّر Firestore Rules إلى سماح عام حتى تعمل الواجهة.
- لا تنشر نتائج القرعة الكاملة للمشاركين.
- إعادة تعيين كلمة المرور إداريًا تحتاج Service Account اختياريًا بصلاحية Firebase Authentication Admin؛ الوظائف الأساسية لا تحتاج هذا الإعداد.
