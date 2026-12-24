/**
 * Public Persian legal pages served by the Worker for app-store compliance.
 * Self-contained RTL HTML with zero external scripts, styles, fonts, or trackers.
 */

export type LegalPageId = 'privacy' | 'terms';

export const LEGAL_LAST_UPDATED_FA = 'دی ۱۴۰۵';
export const LEGAL_LAST_UPDATED_EN = 'دسامبر ۲۰۲۶';
export const SUPPORT_HANDLE = '@ghestmbot';

export const LEGAL_PAGE_HEADERS: Record<string, string> = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'public, max-age=3600',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

interface LegalPageContent {
  title: string;
  heading: string;
  intro: string;
  sections: Array<{ heading: string; body: string }>;
  footerNote: string;
  active: LegalPageId;
}

const PRIVACY_CONTENT: LegalPageContent = {
  title: 'سیاست حریم خصوصی قسطم',
  heading: 'سیاست حریم خصوصی قسطم',
  intro:
    'قسطم فقط برای نگهداری و یادآوری اطلاعات اقساط شما طراحی شده است. این صفحه توضیح می‌دهد چه داده‌هایی ذخیره می‌شود، از چه ابزارهایی استفاده نمی‌کنیم و چگونه می‌توانید حذف کامل داده‌های خود را درخواست کنید.',
  sections: [
    {
      heading: 'چه داده‌هایی ذخیره می‌شود؟',
      body:
        'فقط داده‌هایی که خودتان وارد می‌کنید ذخیره می‌شوند: طرح‌ها (عنوان، نوع تعهد، مبلغ، سررسید، یادداشت و اطلاعات پرداخت)، اقساط و وضعیت پرداخت آن‌ها، تنظیمات یادآوری و نمایش، و شناسه حساب تلگرام یا شناسه کاربری شما برای ورود و همگام‌سازی. نام نمایشی و اطلاعات حساب نیز تنها برای نمایش و اشتراک‌گذاری طرح‌ها استفاده می‌شود.',
    },
    {
      heading: 'تبلیغات و ردیابی',
      body:
        'قسطم هیچ شبکه تبلیغاتی، SDK تبلیغاتی، ابزار تحلیل رفتار شخص ثالث، پیکسل ردیابی یا فروش داده به دیگران ندارد و هیچ داده‌ای را برای تبلیغات جمع‌آوری نمی‌کند.',
    },
    {
      heading: 'دسترسی‌های دستگاه',
      body:
        'قسطم هیچ دسترسی غیرضروری درخواست نمی‌کند. برنامه به مخاطبین، موقعیت مکانی، دوربین یا پیامک‌ها دسترسی ندارد. تنها دسترسی‌های ضروری برای همگام‌سازی (اینترنت)، یادآوری اقساط (اعلان) و قفل امنیتی برنامه (احراز هویت دستگاه) استفاده می‌شوند.',
    },
    {
      heading: 'نشست و کوکی‌ها',
      body:
        'از کوکی‌ها یا توکن‌های نشست فقط برای احراز هویت و نگه‌داشتن ورود شما استفاده می‌شود. هیچ کوکی تبلیغاتی، تحلیلی یا ردیابی بین‌سایتی در قسطم وجود ندارد.',
    },
    {
      heading: 'درخواست حذف کامل داده‌ها',
      body:
        'برای حذف کامل حساب و همه داده‌های خود، ابتدا از بخش تنظیمات برنامه از حساب خارج شوید تا اطلاعات محلی دستگاه پاک شود؛ سپس در تلگرام به @ghestmbot پیام دهید و عبارت «حذف کامل داده‌ها» را همراه با نام نمایشی یا شناسه حساب خود ارسال کنید. درخواست شما در کوتاه‌ترین زمان ممکن پردازش می‌شود و پس از آن اطلاعات طرح‌ها، اقساط، تنظیمات و حساب کاربری حذف خواهد شد.',
    },
    {
      heading: 'پشتیبانی و تماس',
      body:
        'برای هر پرسش درباره حریم خصوصی یا داده‌های خود می‌توانید از طریق تلگرام به @ghestmbot پیام دهید. این سیاست ممکن است برای بهبود شفافیت به‌روزرسانی شود و تاریخ آخرین به‌روزرسانی در بالای همین صفحه ذکر می‌شود.',
    },
  ],
  footerNote: 'قسطم هیچ داده‌ای را نمی‌فروشد و هیچ ردیاب شخص ثالثی ندارد.',
  active: 'privacy',
};

const TERMS_CONTENT: LegalPageContent = {
  title: 'قوانین استفاده و سلب مسئولیت مالی قسطم',
  heading: 'قوانین استفاده و سلب مسئولیت مالی قسطم',
  intro:
    'با استفاده از قسطم، شرایط زیر را می‌پذیرید. لطفاً پیش از ثبت اطلاعات مالی، این صفحه را کامل مطالعه کنید.',
  sections: [
    {
      heading: 'ماهیت ابزار',
      body:
        'قسطم یک ابزار شخصی برای یادآوری و پیگیری اقساط، وام‌ها، چک‌ها و خریدهای اقساطی است. قسطم هیچ خدمت مالی، اعتباری، بانکی، بیمه‌ای یا مشاوره سرمایه‌گذاری ارائه نمی‌کند و هیچ تراکنش مالی انجام نمی‌دهد.',
    },
    {
      heading: 'سلب مسئولیت مالی و عدم وابستگی رسمی',
      body:
        'قسطم هیچ ارتباط رسمی، وابستگی، نمایندگی یا تأییدیه‌ای از بانک مرکزی جمهوری اسلامی ایران، سامانه صیاد، بانک‌ها یا مؤسسات اعتباری ندارد. نام‌ها و مفاهیم بانکی تنها برای توصیف عمومی انواع تعهدات استفاده می‌شوند. مسئولیت صحت مبالغ، تاریخ‌ها و اطلاعات واردشده، مهلت پرداخت‌های بانکی، ثبت پرداخت‌ها و هرگونه جریمه دیرکرد یا خسارت ناشی از اطلاعات نادرست یا تأخیر در پرداخت صرفاً بر عهده خود کاربر است. پیش از هر پرداخت، اطلاعات را با مستندات و اپلیکیشن بانکی خود تطبیق دهید.',
    },
    {
      heading: 'مخاطب و استفاده مجاز',
      body:
        'قسطم برای بزرگسالان (۱۸ سال و بالاتر) طراحی شده است که امور مالی شخصی خود را مدیریت می‌کنند. این برنامه برای کودکان طراحی نشده و استفاده از آن برای فعالیت‌های غیرقانونی ممنوع است.',
    },
    {
      heading: 'یادآوری‌ها و در دسترس‌بودن سرویس',
      body:
        'یادآوری‌ها ابزار کمکی هستند و ممکن است به دلیل محدودیت‌های سیستم‌عامل، تنظیمات دستگاه، قطعی اینترنت یا اختلال سرویس‌دهنده با تأخیر یا بدون ارسال باشند. قسطم تضمینی برای ارسال همیشگی یا بدون خطای یادآوری‌ها ارائه نمی‌کند.',
    },
    {
      heading: 'تغییر شرایط',
      body:
        'ممکن است این قوانین برای بهبود امنیت یا شفافیت به‌روزرسانی شود؛ نسخه معتبر همیشه در همین صفحه در دسترس است. ادامه استفاده از قسطم پس از به‌روزرسانی به معنای پذیرش نسخه جدید است.',
    },
    {
      heading: 'پشتیبانی',
      body:
        'برای پرسش، گزارش خطا یا درخواست حذف داده‌ها می‌توانید از طریق تلگرام به @ghestmbot پیام دهید.',
    },
  ],
  footerNote: 'قسطم ابزار شخصی یادآوری است و مسئولیت پرداخت‌های بانکی با خود شماست.',
  active: 'terms',
};

function renderSection(section: { heading: string; body: string }): string {
  return `<section class="card">
        <h2>${section.heading}</h2>
        <p>${section.body}</p>
      </section>`;
}

function renderLegalHtml(content: LegalPageContent): string {
  const sections = content.sections.map(renderSection).join('\n      ');
  const privacyCurrent = content.active === 'privacy' ? ' aria-current="page"' : '';
  const termsCurrent = content.active === 'terms' ? ' aria-current="page"' : '';
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#2A4365">
  <meta name="robots" content="index,follow">
  <title>${content.title} | قسطم</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #F5F3EE;
      --bg-soft: #EEECE5;
      --surface: #FFFFFF;
      --border: #E3DFD5;
      --text: #1B2430;
      --muted: #5C6674;
      --accent: #2A4365;
      --accent-soft: #E7EDF5;
      --accent-contrast: #FFFFFF;
      --shadow: 0 12px 32px -18px rgb(27 36 48 / 0.28);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #12161D;
        --bg-soft: #171C24;
        --surface: #1A2029;
        --border: #2C3441;
        --text: #ECEEF2;
        --muted: #A3ADBB;
        --accent: #7FA3D1;
        --accent-soft: #1D2836;
        --accent-contrast: #0C1219;
        --shadow: 0 18px 40px -20px rgb(0 0 0 / 0.65);
      }
    }
    * { box-sizing: border-box; }
    html { -webkit-text-size-adjust: 100%; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg);
      color: var(--text);
      font-family: "Vazirmatn", "Vazirmatn Variable", "Segoe UI", Tahoma, system-ui, -apple-system, sans-serif;
      line-height: 1.9;
      font-size: 15px;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .wrap { max-width: 820px; margin: 0 auto; padding: 24px 16px 48px; }
    header.top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 24px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-weight: 800;
      font-size: 19px;
      color: var(--text);
    }
    .brand-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 13px;
      background: var(--accent);
      color: var(--accent-contrast);
      font-size: 20px;
      font-weight: 800;
    }
    nav.pills { display: flex; flex-wrap: wrap; gap: 8px; }
    nav.pills a {
      padding: 7px 13px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
    }
    nav.pills a[aria-current="page"] {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-contrast);
    }
    .hero {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 24px 22px;
      box-shadow: var(--shadow);
      margin-bottom: 16px;
    }
    .hero h1 {
      margin: 0 0 8px;
      font-size: clamp(21px, 4vw, 27px);
      line-height: 1.5;
      color: var(--accent);
    }
    .updated {
      display: inline-block;
      margin: 0 0 12px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 12px;
      font-weight: 700;
    }
    .hero p { margin: 0; color: var(--muted); }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px 20px;
      margin-bottom: 12px;
    }
    .card h2 {
      margin: 0 0 8px;
      font-size: 16px;
      line-height: 1.6;
      color: var(--accent);
    }
    .card p { margin: 0; color: var(--text); }
    .note {
      margin: 16px 0 0;
      padding: 12px 14px;
      border-radius: 14px;
      background: var(--accent-soft);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
    }
    footer.bottom {
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 13px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      align-items: center;
      justify-content: space-between;
    }
    footer.bottom a { font-weight: 700; }
    .ltr { direction: ltr; unicode-bidi: embed; display: inline-block; }
    @media (max-width: 480px) {
      .wrap { padding: 16px 12px 36px; }
      .hero { padding: 18px 16px; }
      .card { padding: 15px 15px; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="top">
      <a class="brand" href="/" aria-label="بازگشت به قسطم">
        <span class="brand-mark" aria-hidden="true">ق</span>
        <span>قسطم</span>
      </a>
      <nav class="pills" aria-label="صفحات حقوقی">
        <a href="/">برنامه</a>
        <a href="/privacy"${privacyCurrent}>حریم خصوصی</a>
        <a href="/terms"${termsCurrent}>قوانین و سلب مسئولیت</a>
      </nav>
    </header>

    <main>
      <div class="hero">
        <h1>${content.heading}</h1>
        <p class="updated">آخرین به‌روزرسانی: ${LEGAL_LAST_UPDATED_FA} (${LEGAL_LAST_UPDATED_EN})</p>
        <p>${content.intro}</p>
      </div>
      ${sections}
      <p class="note">${content.footerNote} پشتیبانی تلگرام: <span class="ltr">${SUPPORT_HANDLE}</span></p>
    </main>

    <footer class="bottom">
      <span>قسطم — مدیریت اقساط شخصی با تقویم شمسی</span>
      <span>
        <a href="/">بازگشت به برنامه</a>
        &middot;
        <a href="/privacy">حریم خصوصی</a>
        &middot;
        <a href="/terms">قوانین استفاده</a>
      </span>
    </footer>
  </div>
</body>
</html>`;
}

export function renderPrivacyPage(): string {
  return renderLegalHtml(PRIVACY_CONTENT);
}

export function renderTermsPage(): string {
  return renderLegalHtml(TERMS_CONTENT);
}

export function renderLegalPage(page: LegalPageId): string {
  return page === 'privacy' ? renderPrivacyPage() : renderTermsPage();
}
