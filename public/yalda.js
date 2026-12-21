'use strict';
(() => {
  const params = new URLSearchParams(location.search);
  let promo = params.get('promo');
  let ref = params.get('ref');
  if (ref && !/^\d+$/.test(ref)) ref = null;
  try {
    if (promo) sessionStorage.setItem('dokan_promo', promo);
    if (ref) sessionStorage.setItem('dokan_ref', ref);
    promo = promo || sessionStorage.getItem('dokan_promo');
    ref = ref || sessionStorage.getItem('dokan_ref');
  } catch { /* Keep links working in private or storage-restricted browsers. */ }
  for (const link of document.querySelectorAll('.seller-link')) {
    const url = new URL(link.href);
    if (promo) url.searchParams.set('promo', promo);
    if (ref && /^\d+$/.test(ref)) url.searchParams.set('ref', ref);
    link.href = url.href;
  }
  const discount = document.getElementById('discount');
  const sales = document.getElementById('sales');
  const format = (n) => n.toLocaleString('fa-IR');
  const money = (n) => format(n) + ' تومان';
  const update = () => {
    const base = 4980000;
    const d = Number(discount.value);
    const count = Number(sales.value);
    const buyer = Math.round(base * d / 100);
    const fee = Math.round(base * (50 - d) / 100);
    for (const [id, value] of Object.entries({
      'discount-label': format(d) + '٪',
      'sales-label': format(count),
      'buyer': money(buyer),
      'pay': money(base - buyer),
      'fee': money(fee),
      'total': money(fee * count),
    })) document.getElementById(id).textContent = value;
  };
  discount.addEventListener('input', update);
  sales.addEventListener('input', update);
  update();
})();
