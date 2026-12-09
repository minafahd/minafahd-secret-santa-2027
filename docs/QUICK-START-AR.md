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
- صندوق إشعارات داخل حساب كل مشارك، مع إشعارات تلقائية عند تحديث حالة التسجيل ونشر القرعة ووصول رسائل المحادثة.
- إشعارات متصفح اختيارية بعد موافقة المستخدم، وإعلانات عامة يرسلها Super Admin أو Event Admin.
- لوحة مسؤولين لمراجعة المحادثات وإرسال رسائل باسم بابانويل.
- صلاحيات منفصلة للتسجيلات والدوائر والمحادثات والدعم الفني.
- حساب Super Admin افتراضي يتم إنشاؤه بأداة إعداد محمية لمرة واحدة.
- دور Support Admin لمساعدة المشاركين في كلمات المرور فقط.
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

لإعداد Push Notifications، أنشئ مفاتيح VAPID مرة واحدة من مجلد المشروع:

```bash
npm run vapid:generate
```

احتفظ بالمفتاح الخاص في مكان آمن. سنضع المفتاح العام في إعدادات Worker والواجهة، والمفتاح الخاص في Worker Secret فقط. تقدر تأجل الإعداد ده؛ صندوق الإشعارات الداخلي سيعمل بدونه، لكن Push للمتصفح لن يعمل.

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

سنضيف أسرار Worker بعد نشره لأول مرة؛ لأن أمر `wrangler secret put` ينشئ إصدارًا جديدًا وينشره فورًا.

## 6. نشر الـ Worker والموقع

انشر الـ Worker أول مرة:

```bash
npm run worker:deploy
```

احتفظ بعنوان Worker الذي يظهر بعد النشر، وضعه في ملف `.env.production`:

```bash
VITE_API_BASE_URL=https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev
```

أضف أسرار Worker الآن. لكل أمر سيطلب Wrangler القيمة ويقوم بنشر نسخة جديدة من Worker:

```bash
npx wrangler secret put FIREBASE_API_KEY
openssl rand -base64 32
npx wrangler secret put INDEX_PEPPER

openssl rand -base64 32
npx wrangler secret put SESSION_ENCRYPTION_KEY

# احتفظ بنسخة من القيمة لاستخدامها في npm run bootstrap:admin
openssl rand -hex 32
npx wrangler secret put INITIAL_ADMIN_SETUP_KEY
```

احتفظ بالأسرار في مكان آمن ولا ترفعها إلى GitHub. لإكمال Push Notifications، ضع المفتاح العام الناتج من `npm run vapid:generate` في `VAPID_PUBLIC_KEY` داخل `[vars]` في `wrangler.toml`، ونفسه في `VITE_VAPID_PUBLIC_KEY` داخل `.env.production`. ثم أضف المفتاح الخاص كـ Worker Secret:

```bash
npx wrangler secret put VAPID_PRIVATE_KEY
```

اجعل `VAPID_SUBJECT` عنوان تواصل حقيقيًا بصيغة `mailto:...` في `wrangler.toml`. لا ترفع المفتاح الخاص إلى GitHub، ولا تشارك ملف `.dev.vars`.

ثم انشر قواعد Firestore وابنِ الواجهة وانشرها:

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project YOUR_FIREBASE_PROJECT_ID
npm run build
npx firebase-tools deploy --only hosting --project YOUR_FIREBASE_PROJECT_ID
```

استبدل `YOUR_FIREBASE_PROJECT_ID` بمعرف مشروعك، وتأكد أن `APP_ORIGINS` يحتوي على رابط Firebase Hosting الصحيح.

## 7. إنشاء أول Super Admin

بيانات الدخول الافتراضية للنسخة الجديدة:

- Username: `superadmin`
- Password: `admin12345678`

هذه البيانات معلنة في المستودع العام بناءً على طلب صاحب المشروع؛ أي شخص يستطيع قراءة GitHub سيعرفها. غيّر كلمة المرور قبل مشاركة رابط الموقع مع المشاركين.

بعد نشر Worker وHosting وضبط `.env.production` بعنوان Worker الجديد:

1. تأكد أنك أضفت Secret باسم `INITIAL_ADMIN_SETUP_KEY` في Cloudflare باستخدام قيمة عشوائية خاصة بالنسخة الجديدة.
2. افتح Cloud Shell من مجلد المشروع ونفّذ:

```bash
npm run bootstrap:admin
```

3. أدخل مفتاح الإعداد وبيانات صاحب حساب الإدارة، ثم وافق على شروط الخصوصية.
4. سيُنشئ الأمر حساب Firebase الأول، ثم يشغّل سكريبت D1.
5. أدخل اسم قاعدة D1 وEvent ID ثم `superadmin`.
6. تأكد من ظهور `approved`, `super_admin`, و`is_active = 1` في النتيجة.
7. سجّل الدخول بالبيانات الافتراضية، ويمكنك الاحتفاظ بكلمة المرور أو تغييرها من زر **تغيير كلمة المرور**.

المستخدم العادي لا يستطيع تسجيل اسم `superadmin`؛ الاسم محجوز لأداة الإعداد التي تتطلب مفتاح Worker السري. ولا يمكن تشغيل الإعداد الأول إذا كان هناك Super Admin نشط بالفعل.

## 8. إضافة باقي المسؤولين

بعد الدخول كـ Super Admin افتح لوحة الإدارة ثم **إدارة المشرفين**. اختر حسابًا مقبولًا وحدد الصلاحية المناسبة:

| الصلاحية | المسؤولية |
|---|---|
| Event Admin | التسجيلات والدوائر والقرعة والمحادثات |
| Registration Admin | مراجعة تسجيلات المشاركين |
| Circle Admin | الدوائر والقرعة |
| Chat Moderator | مراجعة المحادثات والرد باسم بابانويل |
| Support Admin | البحث الأساسي عن المستخدمين وإعادة تعيين كلمات مرورهم فقط |

لا تمنح صلاحيات إدارية إلا للأشخاص الموثوقين؛ بعض المسؤولين يمكنهم رؤية بيانات المشاركين أو المحادثات الخاصة.

## ملاحظات الأمان

- كلمة المرور الافتراضية معلنة في GitHub؛ غيّرها قبل نشر الموقع للمشاركين.
- لا ترفع ملفات JSON الخاصة بـ Service Account إلى GitHub.
- لا تضع كلمات المرور أو مفاتيح Firebase أو Cloudflare في ملفات الواجهة.
- ملف `.dev.vars` مخصص لأسرار التطوير المحلي، وهو مستثنى من Git.
- لا تغيّر Firestore Rules إلى سماح عام حتى تعمل الواجهة.
- لا تنشر نتائج القرعة الكاملة للمشاركين.
- إعادة تعيين كلمة المرور إداريًا تحتاج Service Account اختياريًا بصلاحية Firebase Authentication Admin؛ الوظائف الأساسية لا تحتاج هذا الإعداد.
