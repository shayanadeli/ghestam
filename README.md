**English** | **[نسخه فارسی](#persian-readme)**

# 💳 Ghestam (قسطم) — Personal Installment Manager

A lightweight, Persian-first (**Jalali / Solar Hijri**) installment, loan, and BNPL tracker running on **Cloudflare Workers** and **Cloudflare D1**. Use it seamlessly as a **Telegram Mini App** via [@ghestmbot](https://t.me/ghestmbot) or install it as a standalone **PWA** on mobile and desktop.

- **🤖 Telegram Bot:** [@ghestmbot](https://t.me/ghestmbot)
- **🌐 Live Web App / Worker:** [ghestam.wandering-queen-6be1.workers.dev](https://ghestam.wandering-queen-6be1.workers.dev/)

---

## 🚀 How to Use

### 1. Start the Telegram Bot
Open **[@ghestmbot](https://t.me/ghestmbot)** in Telegram and send `/start`.

### 2. Choose How You Want to Access Ghestam
- **Inside Telegram (Mini App):** Tap the **«📱 باز کردن قسطم»** button right in the bot chat.
- **Browser & Installable PWA (Android / iOS / Windows):**
  1. Send `/link` to **[@ghestmbot](https://t.me/ghestmbot)**.
  2. The bot will send you a **personal login link** (`/u/<your-token>`).
  3. Open the link in your browser (Chrome, Safari, Edge) and tap **Add to Home Screen / Install App** to use Ghestam like a native app.

> ⚠️ **Security Note:** Treat your `/link` URL like a password—anyone with that link can access your installments. You can revoke and regenerate it anytime from **Settings** inside the app.

---

## ✨ Features

- **📅 Native Jalali (Persian) Calendar:** Accurate Solar Hijri month lengths, leap years, and anchored monthly/multi-month due dates.
- **🏦 Built-in Provider Templates:** Quick presets for Bank Loans, Electronics/Store purchases, DigiPay, SnappPay, Car loans, and Custom plans.
- **⏩ In-Progress Plans:** Add ongoing installment plans by specifying how many installments are already paid.
- **💬 Natural-Language Quick Add in Telegram:** Just send a Persian message to `@ghestmbot` like:
  > `گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر`
  
  The bot parses the title, provider, count, amount, and Jalali start date, then lets you confirm with a single tap.
- **🔔 Smart Telegram Reminders & Weekly Summary:**
  - Hourly cron job synced to **Asia/Tehran** time.
  - Customizable reminder days (e.g., 3 days before, 1 day before, due day) and preferred hour.
  - Inline action buttons on every reminder: **✅ Paid** and **⏰ Snooze to Tomorrow**.
  - Optional Friday weekly summary of upcoming installments.
- **📆 Calendar Sync (ICS Feed):** Private `.ics` subscription feed compatible with Google Calendar and Apple Calendar, including 1-day-before alerts.
- **🎨 Personalization:** 4 color palettes (Navy, Green, Teal, Graphite) + Auto/Light/Dark mode, reflected dynamically in your personal PWA manifest.
- **💾 Backup & Restore:** One-click JSON export and import of your plans, installments, and settings.

---

## 🤖 Telegram Bot Commands

| Command | Description |
|---|---|
| `/start` | Welcome message & button to open the Telegram Mini App |
| `/month` | Summary and list of all installments due in the current Jalali month |
| `/next` | Shows the next 3 unpaid installments |
| `/link` | Generates your personal login URL for browser & PWA installation |

---

## 🛠️ Tech Stack

- **Edge Runtime:** Cloudflare Workers (with hourly Cron Triggers)
- **Backend Framework:** [Hono](https://hono.dev/) (TypeScript)
- **Database:** Cloudflare D1 (SQLite at the edge)
- **Calendar Engine:** `jalaali-js`
- **Authentication:** Telegram Mini App `initData` (HMAC-SHA256 verification), `HttpOnly` session cookies, and revocable personal login tokens
- **API & Integrations:** Telegram Bot API (Webhook), iCalendar (`.ics`) feed

---

<a id="persian-readme"></a>

<div dir="rtl">

# 💳 قسطم (Ghestam) — مدیریت هوشمند اقساط شخصی

یک اپلیکیشن سبک و کاملاً فارسی (با **تقویم شمسی**) برای مدیریت اقساط، وام‌ها و خریدهای قسطی که روی **Cloudflare Workers** و پایگاه داده **Cloudflare D1** اجرا می‌شود. می‌توانید هم به‌صورت مستقیم داخل تلگرام (**Telegram Mini App**) از آن استفاده کنید و هم آن را به شکل **PWA** روی گوشی یا کامپیوتر نصب نمایید.

- **🤖 ربات تلگرام:**
[@ghestmbot](https://t.me/ghestmbot)
- **🌐 آدرس وب‌اپ / ورکر:** 
[ghestam.wandering-queen-6be1.workers.dev](https://ghestam.wandering-queen-6be1.workers.dev/)

---

## 🚀 راهنمای شروع و نحوه استفاده

### ۱. استارت کردن ربات تلگرام
ابتدا وارد ربات **[@ghestmbot](https://t.me/ghestmbot)** در تلگرام شوید و دکمه **Start** (دستور `/start`) را بزنید.

### ۲. انتخاب روش استفاده (داخل تلگرام یا نصب روی گوشی/مرورگر)
- **استفاده داخل تلگرام (مینی‌اپ):** کافی است در پیام خوش‌آمدگویی ربات، روی دکمه **«📱 باز کردن قسطم»** بزنید.
- **استفاده در مرورگر و نصب نسخه PWA (اندروید، آیفون و ویندوز):**
  1. در ربات **[@ghestmbot](https://t.me/ghestmbot)** دستور `/link` را ارسال کنید.
  2. ربات یک **لینک ورود شخصی و دائمی** به شما می‌دهد.
  3. لینک را در مرورگر خود (کروم، سافاری یا اج) باز کنید و گزینه **Add to Home Screen / نصب اپلیکیشن** را بزنید تا «قسطم» مثل یک اپلیکیشن مستقل روی گوشی یا دسکتاپ شما نصب شود.

> ⚠️ **نکته امنیتی:** لینک دریافتی از دستور `/link` حکم رمز عبور شما را دارد؛ هر کسی این لینک را داشته باشد به اقساط شما دسترسی خواهد داشت. در صورت نیاز، هر زمان می‌توانید از بخش **تنظیمات (Settings)** داخل برنامه لینک قبلی را باطل و لینک جدید بسازید.

---

## ✨ امکانات کلیدی

- **📅 تقویم شمسی دقیق:** محاسبه دقیق طول ماه‌های شمسی، سال‌های کبیسه و سررسید اقساط ماهانه یا چندماهه.
- **🏦 قالب‌های آماده اقساط:** دسته‌بندی‌های آماده برای وام بانکی، خرید گوشی/لپ‌تاپ، دیجی‌پی، اسنپ‌پی، قسط خودرو و سایر موارد.
- **⏩ ثبت اقساط در حال پرداخت:** امکان ثبت وام‌ها و اقساطی که بخشی از آن‌ها قبلاً پرداخت شده است.
- **💬 ثبت سریع با پیام فارسی در تلگرام:** کافی است یک پیام ساده به ربات `@ghestmbot` بفرستید؛ مثلاً:
  > `گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر`
  
  ربات به‌صورت خودکار عنوان، نوع قسط، تعداد، مبلغ و تاریخ شروع شمسی را تشخیص می‌دهد و با یک کلیک ثبت می‌کند.
- **🔔 یادآورهای هوشمند و خلاصه هفتگی:**
  - اجرای خودکار ساعتی بر اساس ساعت رسمی **تهران**.
  - تنظیم دلخواه روزهای یادآوری (مثلاً ۳ روز قبل، ۱ روز قبل و روز سررسید) و ساعت ارسال پیام.
  - دکمه‌های شیشه‌ای زیر هر یادآور: **✅ پرداخت شد** و **⏰ فردا یادم بنداز**.
  - ارسال خلاصه هفتگی اقساط پیش‌رو در روزهای جمعه (اختیاری).
- **📆 همگام‌سازی با تقویم (فید ICS):** دریافت لینک اختصاصی `.ics` برای اتصال به Google Calendar یا Apple Calendar همراه با هشدار ۱ روز قبل از سررسید.
- **🎨 شخصی‌سازی ظاهر:** ۴ پالت رنگی (سرمه‌ای، سبز، فیروزه‌ای، گرافیت) به همراه حالت روشن، تاریک و خودکار.
- **💾 بکاپ و بازیابی:** خروجی گرفتن (Export) و وارد کردن (Import) کامل اطلاعات و تنظیمات در قالب فایل JSON.

---

## 🤖 دستورهای ربات تلگرام

| دستور | کاربرد |
|---|---|
| `/start` | پیام خوش‌آمدگویی و دکمه باز کردن مینی‌اپ قسطم |
| `/month` | نمایش لیست، جمع کل و باقیمانده اقساط ماه جاری شمسی |
| `/next` | نمایش ۳ قسط پرداخت‌نشده بعدی |
| `/link` | دریافت لینک ورود اختصاصی برای مرورگر و نصب نسخه PWA |

---

## 🛠️ تکنولوژی‌های استفاده‌شده

- **زیرساخت اجرا:** Cloudflare Workers (به همراه Cron Triggers ساعتی)
- **فریم‌ورک بک‌اند:** [Hono](https://hono.dev/) (TypeScript)
- **پایگاه داده:** Cloudflare D1 (SQLite)
- **موتور تقویم:** `jalaali-js`
- **احراز هویت:** اعتبارسنجی `initData` مینی‌اپ تلگرام (HMAC-SHA256)، کوکی سشن `HttpOnly` و توکن‌های ورود قابل ابطال
- **اتصالات:** Telegram Bot API (Webhook) و خروجی استاندارد iCalendar (`.ics`)

</div>
