# راهنمای تست پروژه Leitner Box

این پروژه دو لایه تست دارد:

- **Unit tests (Vitest):** منطق پنج جعبه، تاریخ‌بندی مرور، تشخیص سررسید، Cloze و ذخیره‌سازی/اعتبارسنجی JSON.
- **End-to-end tests (Playwright):** ایجاد/ویرایش/حذف داده‌ها، ماندگاری پس از Refresh، جلسه مطالعه، تایمر و دوبارکلیک، بازیابی جلسه، داده خراب، ورود JSON، جست‌وجو و فیلتر هم‌زمان، آزمون نوشتاری، Undo/Redo و نمایش موبایل.

## نصب اولیه ابزار تست در Windows PowerShell

```powershell
pnpm.cmd install
pnpm.cmd exec playwright install chromium
```

## اجرای تست‌ها

```powershell
# تست‌های منطق و اعتبارسنجی
pnpm.cmd test

# تست‌های مرورگر و رفتار واقعی رابط کاربری
pnpm.cmd test:e2e

# اجرای تست مرورگر با پنجره قابل مشاهده
pnpm.cmd test:e2e:headed

# اجرای همه بررسی‌ها: lint، typecheck، unit، e2e و build
pnpm.cmd test:all
```

دستور `test:all` علاوه بر اجرای تست‌ها، فایل‌های تست را نیز typecheck می‌کند و وجود `any` و دستورهای `@ts-ignore` و `@ts-nocheck` را نیز در پوشه `src` بررسی می‌کند.

برای اجرای جداگانه بررسی نوع و ساخت:

```powershell
pnpm.cmd typecheck
pnpm.cmd typecheck:tests
pnpm.cmd build
```

## خروجی تست‌ها

- نتیجه تست‌ها در ترمینال نشان داده می‌شود.
- گزارش HTML تست مرورگر در `playwright-report/` ساخته می‌شود.
- در صورت شکست تست مرورگر، screenshot، video و trace در `test-results/` ذخیره می‌شوند.

تست‌های Playwright یک سرور Vite آزمایشی روی `127.0.0.1:5173` اجرا می‌کنند. اگر سرور دیگری روی این پورت فعال است، آن را متوقف کن یا پورت را در `playwright.config.ts` و `baseURL` تغییر بده.
