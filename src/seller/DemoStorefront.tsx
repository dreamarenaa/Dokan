import {useEffect,useState} from 'react';
import './demo-storefront.css';
import {demoProducts,demoStore,demoRules,demoFaqs} from './demo-catalog';
import StorefrontLanding from '../storefront/StorefrontLanding';
import StorefrontProductDetail from '../storefront/StorefrontProductDetail';
import StorefrontCart,{type CartLine} from '../storefront/StorefrontCart';
type DemoProduct=typeof demoProducts[number];
export default function DemoStorefront(){
 const findProduct=()=>demoProducts.find(p=>p.public_id===new URLSearchParams(location.search).get('product'))||null;
 const [product,setProduct]=useState<DemoProduct|null>(findProduct);
 const [cart,setCart]=useState<CartLine[]>([]),[cartOpen,setCartOpen]=useState(false),[notice,setNotice]=useState('');
 const variant=product?{id:product.id,sale_price:product.sale_price,stock:product.stock,is_active:true,unlimited_stock:false,vals:[]}:null;
 const count=product?cart.find(p=>p.id===product.public_id)?.quantity||0:0;
 const setProductQty=(quantity:number)=>{
  if(!product)return;
  const n=Math.max(0,Math.min(product.stock,quantity));
  setCart(old=>[...old.filter(x=>x.id!==product.public_id),...(n?[{id:product.public_id,publicId:product.public_id,variantId:product.id,name:product.name,price:product.sale_price,image:product.demo_image_url,stock:product.stock,quantity:n,variants:[]}]:[])]);
 };
 const updateUrl=(p:DemoProduct|null)=>{const u=new URL(location.href);u.searchParams.set('demo','1');if(p)u.searchParams.set('product',p.public_id);else u.searchParams.delete('product');history.replaceState(null,'',u);setProduct(p);setCartOpen(false)};
 useEffect(()=>{const pop=()=>{setProduct(findProduct());setCartOpen(false)};window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[]);
 if(cartOpen)return <><StorefrontCart initialGroups={[{id:'demo-dokan',name:demoStore.name,slug:'dokan',items:cart}]} onClose={()=>{setCartOpen(false);setNotice('')}} onStore={()=>updateUrl(null)} onChange={groups=>setCart(groups[0]?.items||[])} onCheckout={()=>setNotice('این فروشگاه آزمایشی است؛ پرداخت واقعی انجام نمی‌شود.')} onProduct={item=>{const p=demoProducts.find(x=>x.public_id===item.publicId);if(p)updateUrl(p)}} darkMode={localStorage.getItem('sc_theme')==='dark'}/>{notice&&<button className="demoShopToast" type="button" onClick={()=>setNotice('')}>{notice}</button>}</>;
 return <><StorefrontLanding demoMode data={{store:demoStore,products:demoProducts,rules:demoRules,faqs:demoFaqs}} productOpen={!!product} onProduct={item=>{const p=demoProducts.find(x=>x.public_id===item.public_id);if(p)updateUrl(p)}} onCart={()=>setCartOpen(true)}/>{product&&variant&&<StorefrontProductDetail key={product.public_id} demoMode data={{product,variants:[variant],shipping:[{id:-1,name:'پست نمونه',price:59000,delivery_time:'۲ تا ۴ روز کاری',is_active:true}],rules:demoRules,faqs:demoFaqs}} store={demoStore} imageCount={1} variant={variant} onVariant={()=>{}} qty={count} onQty={setProductQty} onBuy={()=>setProductQty(Math.max(1,count+1))} onClose={()=>updateUrl(null)} onStoreClick={()=>updateUrl(null)} onCart={()=>setCartOpen(true)} reviews={null} questions={null}/>}</>;
}
