import { Store, ShoppingBag, UserRound } from 'lucide-react';
import './dokan-bottom-nav.css';

type Tab = 'store' | 'cart' | 'profile';
type Props = { active: Tab; onStore: () => void; onCart: () => void; onProfile: () => void };
export default function DokanBottomNav({ active, onStore, onCart, onProfile }: Props) {
  // RTL: first item is on the right, last item on the left.
  const items = [
    { id: 'cart' as const, label: 'سبد خرید', Icon: ShoppingBag, action: onCart },
    { id: 'store' as const, label: 'ویترین', Icon: Store, action: onStore },
    { id: 'profile' as const, label: 'پروفایل', Icon: UserRound, action: onProfile },
  ];
  return <nav className="dokan-bottom-nav" aria-label="ناوبری فروشگاه" dir="rtl">
    <span className={`dokan-bottom-nav__indicator dokan-bottom-nav__indicator--${active}`} aria-hidden="true" />
    {items.map(({ id, label, Icon, action }) =>
      <button key={id} type="button" aria-label={label} title={label}
        aria-current={active === id ? 'page' : undefined}
        className={'dokan-bottom-nav__item' + (active === id ? ' is-active' : '')}
        onClick={action}><Icon size={23} strokeWidth={active === id ? 2.5 : 2.1} aria-hidden="true" /></button>
    )}
  </nav>;
}
