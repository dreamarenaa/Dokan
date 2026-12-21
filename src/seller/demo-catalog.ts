/** Synthetic examples: IDs are never used as production store or variant IDs. */
const examples = [
 ['فانوس سرامیکی دست‌ساز',780000,8,'دکوراسیون'],
 ['گلدان سفالی طرح گل',490000,12,'دکوراسیون'],
 ['گلیم دستباف ایرانی',2850000,4,'صنایع دستی'],
 ['بشقاب سرامیکی نقاشی‌شده',620000,0,'صنایع دستی'],
 ['پیراهن جین آبی',1190000,15,'پوشاک'],
 ['پلیور بافت راه‌راه',980000,9,'پوشاک'],
 ['کاپشن دورنگ',1980000,5,'پوشاک'],
 ['شلوار راحتی کرم',690000,0,'پوشاک'],
] as const;
export const demoProducts=examples.map(([name,price,stock,tag],i)=>({
 id:-(i+1),public_id:'demo-dokan-'+(i+1),name,tag,description:'نمونه آزمایشی '+name+'؛ این کالا برای نمایش امکانات دکان است و امکان خرید واقعی ندارد.',
 stock,sale_price:price,min_sale_price:price,max_sale_price:price,avg_rating:4.5+(i%3)*.2,review_count:3+i,image_count:1,store_name:'دکان | فروشگاه نمونه',store_slug:'dokan',demo_image_url:'/storefront-products/showcase-'+String(i+1).padStart(2,'0')+'.webp'
}));
export const demoStore={id:-1,name:'دکان | فروشگاه نمونه',slug:'dokan',description:'ویترین آزمایشی دکان؛ محصولات و قیمت‌ها صرفاً نمونه هستند و پرداخت یا ارسال واقعی انجام نمی‌شود.',tagline:'فروشگاه‌ساز دکان',has_logo:false,has_cover:false,demo_logo_url:'/dokan.svg',rating:4.7};
export const demoRules=[{id:1,title:'خرید آزمایشی',description:'این فروشگاه برای آشنایی با امکانات دکان است. سفارش، پرداخت و ارسال واقعی ندارد.'}];
export const demoFaqs=[{id:1,question:'آیا محصولات واقعی هستند؟',answer:'خیر. تصاویر، قیمت و موجودی فقط نمونه‌های نمایش فروشگاه محسوب می‌شوند.'}];
