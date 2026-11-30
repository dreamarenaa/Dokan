# مرجع فیلترهای صفحهٔ محصول برای استفاده در شاپ

این فایل، نسخهٔ قابل‌انتقال فیلترهای صفحهٔ محصول است. فعلاً فقط مرجع نگهداری است و روی صفحهٔ شاپ وارد نشده؛ وقتی به شاپ رسیدیم، همین رفتار و ظاهر را روی ساختار کلاس‌های آن صفحه می‌گذاریم.

## نقشهٔ رنگ و رفتار

| بخش | لایت | نایت |
|---|---|---|
| زمینهٔ پنل کامل فیلتر | `#f1f1f182` | `#1f1f1fb8` |
| زمینهٔ کارت گزینه‌های باز | `#fff` | `#151515` |
| بوردر پایین گزینه‌ها | `#f1f1f182` | `#1f1f1fb8` |
| پس‌زمینهٔ گزینهٔ انتخاب‌شده | `#f1f1f1` | `#1f1f1f` |
| دکمهٔ پاکسازی | `#f1f1f1` | `#1f1f1f` |

همهٔ متن‌ها و گزینه‌های فیلتر ۱۲ پیکسل هستند. گزینه‌های باز تمام‌عرض و به هم چسبیده‌اند. در فیلترهای توکار صفحهٔ محصول گوشه‌ها صاف‌اند. پاکسازی بوردر بالا ندارد. بوردر جداکنندهٔ سرچ روی نوار تمام‌عرض است و خود input بوردر پایین ندارد.

## CSS مرجع

```css
/* کل پنل فیلتر */
.chcm-page:not(.chcm-dark) .chcm-filters.chcm-showcase-panel {
  background: #f1f1f182 !important;
}
.chcm-page.chcm-dark .chcm-filters.chcm-showcase-panel {
  background: #1f1f1fb8 !important;
}

/* کارت گزینه‌های مرتب‌سازی، پرسش‌ها و امتیاز */
.chcm-page:not(.chcm-dark) .chcm-filters.chcm-showcase-panel :is(
  .chcm-sort-options button,
  .chcm-choice button,
  .chcm-rating-grid button
) {
  background: #fff !important;
  color: #151515 !important;
  border-bottom: 1px solid #f1f1f182 !important;
}
.chcm-page.chcm-dark .chcm-filters.chcm-showcase-panel :is(
  .chcm-sort-options button,
  .chcm-choice button,
  .chcm-rating-grid button
) {
  background: #151515 !important;
  color: #fff !important;
  border-bottom: 1px solid #1f1f1fb8 !important;
}

/* حالت انتخاب‌شده */
.chcm-page:not(.chcm-dark) .chcm-filters.chcm-showcase-panel :is(
  .chcm-sort-options button.selected,
  .chcm-choice button.selected,
  .chcm-rating-grid button.selected
) {
  background: #f1f1f1 !important;
  background-color: #f1f1f1 !important;
  color: #151515 !important;
}
.chcm-page.chcm-dark .chcm-filters.chcm-showcase-panel :is(
  .chcm-sort-options button.selected,
  .chcm-choice button.selected,
  .chcm-rating-grid button.selected
) {
  background: #1f1f1f !important;
  background-color: #1f1f1f !important;
  color: #fff !important;
}

/* گزینه‌های امتیاز: تک‌ستونه، تمام‌عرض و جداشده از هم با بوردر پایین */
.chcm-page .chcm-filters.chcm-showcase-panel .chcm-rating-grid {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) !important;
  gap: 0 !important;
  padding: 0 !important;
}
.chcm-page .chcm-filters.chcm-showcase-panel .chcm-rating-grid > button {
  box-sizing: border-box !important;
  width: 100% !important;
  min-height: 40px !important;
  height: auto !important;
  margin: 0 !important;
  padding: 8px 11px !important;
  border: 0 !important;
  border-bottom: 1px solid #f1f1f182 !important;
  border-radius: 0 !important;
  font-size: 12px !important;
}
.chcm-page.chcm-dark .chcm-filters.chcm-showcase-panel .chcm-rating-grid > button {
  border-bottom-color: #1f1f1fb8 !important;
}

/* فونت کنترل‌های فیلتر */
.chcm-page .chcm-filters.chcm-showcase-panel :is(
  .chcm-sort-select,
  .chcm-sort-options button,
  .chcm-filter-accordion-head,
  .chcm-choice button,
  .chcm-rating-grid button,
  .chcm-filter-toggle,
  .chcm-filter-clear
) {
  font-size: 12px !important;
}

/* پاکسازی */
.chcm-page:not(.chcm-dark) .chcm-filters.chcm-showcase-panel .chcm-filter-clear {
  background: #f1f1f1 !important;
  background-color: #f1f1f1 !important;
}
.chcm-page.chcm-dark .chcm-filters.chcm-showcase-panel .chcm-filter-clear {
  background: #1f1f1f !important;
  background-color: #1f1f1f !important;
}
.chcm-page .chcm-filters.chcm-showcase-panel .chcm-filter-clear {
  border-top: 0 !important;
}

/* سرچ: خط جداکننده روی تمام نوار، نه روی input */
.chcm-page .chcm-showcase-tools {
  width: 100% !important;
  border-bottom: 1px solid #f1f1f182 !important;
}
.chcm-page.chcm-dark .chcm-showcase-tools {
  border-bottom-color: #1f1f1fb8 !important;
}
.chcm-page .chcm-showcase-tools .chcm-search {
  border-bottom: 0 !important;
}

/* توی محصول، پنل و همهٔ گزینه‌ها تمام‌عرض، بدون فاصله و گوشهٔ صاف */
.chpd .chcm-embedded .chcm-filters.chcm-showcase-panel {
  display: flex !important;
  flex-direction: column !important;
  gap: 0 !important;
  width: 100% !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
}
.chpd .chcm-embedded .chcm-filters.chcm-showcase-panel :is(
  .chcm-sort-options,
  .chcm-rating-grid,
  .chcm-choice
) {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) !important;
  gap: 0 !important;
  width: 100% !important;
  padding: 0 !important;
}
.chpd .chcm-embedded .chcm-filters.chcm-showcase-panel :is(
  .chcm-sort-options,
  .chcm-rating-grid,
  .chcm-choice
) button {
  width: 100% !important;
  max-width: none !important;
  margin: 0 !important;
  border-radius: 0 !important;
}
```

## رفتارهای JSX که باید همراه ظاهر منتقل شوند

در صفحهٔ محصول، CSS به‌تنهایی رنگ گزینهٔ انتخاب‌شده و پاکسازی را اعمال نمی‌کرد؛ کامپوننت این رنگ‌ها را هم مستقیماً با اولویت `important` روی دکمه می‌گذارد. همین کار بوردر پایین گزینه‌های امتیاز را در هر تم مستقیم تنظیم می‌کند:

```tsx
const color = dark ? '#1f1f1f' : '#f1f1f1';
const divider = dark
  ? '1px solid #1f1f1fb8'
  : '1px solid #f1f1f182';

selectedButtons.forEach(button => {
  button.style.setProperty('background', color, 'important');
  button.style.setProperty('background-color', color, 'important');
});

ratingButtons.forEach(button => {
  button.style.setProperty('border-bottom', divider, 'important');
});

clearButton?.style.setProperty('background', color, 'important');
clearButton?.style.setProperty('background-color', color, 'important');
```

- کلیک روی مرتب‌سازی، گزینه را انتخاب و منو را می‌بندد.
- کلیک روی امتیاز، امتیاز را انتخاب و منو را می‌بندد.
- کلیک روی گزینه‌های پرسش، گزینه را انتخاب و منو را می‌بندد.
- دکمهٔ پاکسازی مرتب‌سازی، امتیاز، وضعیت پرسش، دو سوییچ و عبارت جست‌وجو را پاک می‌کند.
