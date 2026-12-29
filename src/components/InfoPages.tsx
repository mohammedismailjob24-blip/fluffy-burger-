import { AlertTriangle, BookOpen, Database, Lock, Server, ShieldAlert } from 'lucide-react';
import type { Language, StoreSettings } from '../types/menu';

export function AboutPage({ lang }: { lang: Language }) {
  return (
    <section
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8"
    >
      <div className="space-y-2 pb-6 border-b border-[#e3e7e6]">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#2d6a5c]">
          {lang === 'ar' ? 'عن المشروع التجريبي' : 'About this prototype'}
        </p>
        <h1 className="font-display text-3xl font-bold text-[#161d21]">
          {lang === 'ar'
            ? 'نموذج رقمي مستقل غير مصرح به رسمياً'
            : 'Independent experimental restaurant platform prototype'}
        </h1>
      </div>

      <div className="p-5 rounded-xl bg-[#fcf6e8] border border-[#ebd7a7] flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-[#946200] shrink-0 mt-0.5" />
        <div className="space-y-1 text-sm text-[#5c3e00] leading-relaxed">
          <p className="font-semibold">
            {lang === 'ar' ? 'إشعار عدم التبعية الرسمية' : 'Unofficial Demonstration Status'}
          </p>
          <p>
            {lang === 'ar'
              ? 'هذا التطبيق نموذج تجريبي مستقل مستوحى من صورة قائمة الطعام المرفقة لـ Fluffy Burger لأغراض العرض التقني فقط. لا يوجد تفويض أو شراكة رسمية حالياً، ولا تتم معالجة أي طلبات أو مدفوعات حقيقية.'
              : 'This web application is an independent, unofficial experimental prototype inspired by the attached Fluffy Burger menu poster for demonstration purposes only. There is no official authorization or partnership, and no real orders or payments are processed.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-2">
          <h2 className="text-base font-semibold text-[#161d21]">
            {lang === 'ar' ? 'دقة استخراج المنيو' : 'Menu extraction fidelity'}
          </h2>
          <p className="text-sm text-[#4a575c] leading-relaxed">
            {lang === 'ar'
              ? 'تم الحفاظ على جميع الأسعار المعلنة بالدينار الأردني (شاملة الضريبة)، مع الفصل التام بين سعر الساندويش وسعر الوجبة، وتعليم أي تفاصيل غير واضحة في الصورة بعبارة "يحتاج تأكيد المطعم" بدلاً من التخمين.'
              : 'All visible prices in Jordanian Dinar (JOD, incl. sales tax) preserve the exact Sandwich vs. Meal split from the poster. Any unclear printed text or visual ambiguity is flagged as "Needs Restaurant Confirmation" rather than guessed.'}
          </p>
        </div>

        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-2">
          <h2 className="text-base font-semibold text-[#161d21]">
            {lang === 'ar' ? 'جاهزية التبني التجاري' : 'Built for future adoption'}
          </h2>
          <p className="text-sm text-[#4a575c] leading-relaxed">
            {lang === 'ar'
              ? 'تم تصميم البنية بحيث يمكن تسليمها بالكامل للمطعم في حال اعتماده للمشروع: لوحة إدارة متعددة الصلاحيات (مالك/موظف/سائق)، محرك تسعير توصيل مرن، وطبقة دفع جاهزة للربط الآمن مع بوابات الأردن الرسمية.'
              : 'The architecture is designed so the restaurant can fully own and operate it upon approval: multi-role RBAC (Owner/Staff/Driver), configurable delivery pricing engine, and adapter-based payment workflows ready for Jordan PSPs.'}
          </p>
        </div>
      </div>
    </section>
  );
}

export function ContactPage({
  lang,
  settings,
}: {
  lang: Language;
  settings: StoreSettings;
}) {
  return (
    <section
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8"
    >
      <div className="space-y-2 pb-6 border-b border-[#e3e7e6]">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#2d6a5c]">
          {lang === 'ar' ? 'التواصل (بيانات تجريبية)' : 'Contact (Demo placeholders)'}
        </p>
        <h1 className="font-display text-3xl font-bold text-[#161d21]">
          {lang === 'ar' ? 'معلومات العرض التجريبي' : 'Prototype contact & test locations'}
        </h1>
      </div>

      <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-4 text-sm text-[#4a575c]">
        <p className="text-[#946200] bg-[#fcf6e8] border border-[#ebd7a7] rounded-lg px-4 py-3 text-xs leading-relaxed">
          {lang === 'ar'
            ? 'لا يعرض هذا النموذج أي أرقام هاتف أو حسابات رسمية للمطعم تجنباً لانتحال الهوية. جميع البيانات أدناه تجريبية قابلة للتعديل من لوحة الإدارة عند التبني الرسمي.'
            : 'No official restaurant phone numbers, emails, or verified street addresses are claimed here. All contact fields below are editable demo placeholders.'}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <p className="text-xs font-semibold text-[#5d6b70]">
              {lang === 'ar' ? 'الهاتف' : 'Phone'}
            </p>
            <p className="text-[#161d21] font-medium mt-0.5">{settings.phone}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#5d6b70]">
              {lang === 'ar' ? 'البريد التجريبي' : 'Demo email'}
            </p>
            <p className="text-[#161d21] font-medium mt-0.5">
              {settings.demoEmail || 'demo-prototype@example.com'}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#5d6b70]">
              {lang === 'ar' ? 'ساعات العمل التجريبية' : 'Demo hours'}
            </p>
            <p className="text-[#161d21] font-medium mt-0.5">
              {lang === 'ar' ? settings.openingHoursAr : settings.openingHoursEn}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#5d6b70]">
              {lang === 'ar' ? 'حساب التواصل (تجريبي)' : 'Social placeholder'}
            </p>
            <p className="text-[#161d21] font-medium mt-0.5">
              {settings.instagramHandle || '@demo-placeholder'}
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-[#eef1f0]">
          <p className="text-xs font-semibold text-[#5d6b70] mb-2">
            {lang === 'ar' ? 'نقاط الفروع التجريبية للخريطة' : 'Demo test branch pins (for map routing)'}
          </p>
          <ul className="space-y-1.5 text-sm text-[#2c383d]">
            {settings.branches.map((b, i) => (
              <li key={i}>• {b}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function HandoverDocsPage({ lang }: { lang: Language }) {
  return (
    <section
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8"
    >
      <div className="space-y-2 pb-6 border-b border-[#e3e7e6]">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#2d6a5c] flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5" />
          {lang === 'ar' ? 'دليل التسليم التجاري المستقبلي' : 'Future commercial handover guide'}
        </p>
        <h1 className="font-display text-3xl font-bold text-[#161d21]">
          {lang === 'ar'
            ? 'البنية التقنية، نقل الملكية، وخطة الإنتاج'
            : 'Architecture, ownership transfer & production checklist'}
        </h1>
        <p className="text-sm text-[#5d6b70]">
          {lang === 'ar'
            ? 'خارطة طريق واضحة في حال قرر المطعم اعتماد هذا النظام وتشغيله رسمياً.'
            : 'Step-by-step handover blueprint should the restaurant approve and adopt this platform.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#161d21] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#2d6a5c]" />
            1. Restaurant-Owned Accounts
          </h2>
          <ul className="text-sm text-[#4a575c] space-y-1.5 leading-relaxed">
            <li>• Domain & DNS (e.g., official restaurant domain owned directly by legal entity)</li>
            <li>• Hosting & TLS/SSL (Cloud Run / Vercel / Firebase Hosting)</li>
            <li>• Cloud Database & Auth project (transferred to owner Google Workspace)</li>
            <li>• Google Maps Platform billing account with HTTP referrer key restrictions</li>
            <li>• Official merchant accounts for MEPS / PayTabs Jordan & CliQ bank PSP</li>
          </ul>
        </div>

        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#161d21] flex items-center gap-2">
            <Server className="w-4 h-4 text-[#2d6a5c]" />
            2. Live Payment Webhook Spec
          </h2>
          <ul className="text-sm text-[#4a575c] space-y-1.5 leading-relaxed">
            <li>• Replace `src/lib/paymentSandbox.ts` stubs with server-side `/api/payments/*` routes</li>
            <li>• Keep all merchant keys & HMAC secrets in server Secret Manager (never `VITE_*`)</li>
            <li>• Use hosted checkout / tokenization — never touch raw PAN/CVV numbers</li>
            <li>• Verify webhook HMAC signatures + persist `idempotencyKey` uniquely in DB</li>
            <li>• Confirm CliQ settlement asynchronously before moving order to `confirmed`</li>
          </ul>
        </div>

        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#161d21] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#2d6a5c]" />
            3. Database & PostgreSQL Migration Path
          </h2>
          <p className="text-sm text-[#4a575c] leading-relaxed">
            The current prototype runs on Firebase Firestore with strict RBAC rules (`firestore.rules`).
            For high-volume reporting or SQL requirements, migrate collections 1-to-1 to PostgreSQL /
            Cloud SQL / Supabase tables: `categories`, `menu_items`, `promotions`, `promo_codes`,
            `delivery_zones`, `delivery_config`, `role_assignments`, `orders`, and `driver_locations`.
          </p>
        </div>

        <div className="bg-white border border-[#e3e7e6] rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#161d21] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#2d6a5c]" />
            4. Backup, Deployment & Admin Manual
          </h2>
          <ul className="text-sm text-[#4a575c] space-y-1.5 leading-relaxed">
            <li>• Enable daily automated Firestore/PostgreSQL exports to versioned storage</li>
            <li>• Rotate environment keys & verify `firestore.rules` with ESLint on every release</li>
            <li>• Staff workflow: accept orders manually with prep time (never auto-accept)</li>
            <li>• Driver workflow: opt-in GPS only during active transit; auto-cleared on delivery</li>
            <li>• Replace all `needs_confirmation` menu notes & test branch GPS pins before launch</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
