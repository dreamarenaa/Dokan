import {useEffect, useState} from 'react';
import './dokan-notice.css';

/** Saved storefront toast design. Opt-in component; NOT mounted anywhere yet. */
export type DokanNoticeProps = {
  message: string;
  open: boolean;
  onClose: () => void;
  duration?: number; // 0 disables auto-dismiss. Original storefront notice had no timer.
  className?: string;
};
export function DokanNotice({message,open,onClose,duration=0,className=''}:DokanNoticeProps) {
  useEffect(()=>{
    if (!open || duration<=0) return;
    const timer=window.setTimeout(onClose,duration);
    return ()=>window.clearTimeout(timer);
  },[open,duration,onClose,message]);
  if (!open || !message) return null;
  return <div className={`dokan-notice ${className}`.trim()} role="status" aria-live="polite" onClick={onClose}>{message}</div>;
}

/** Optional state helper for future integration. */
export function useDokanNotice() {
  const [message,setMessage]=useState('');
  return {message,open:!!message,show:setMessage,close:()=>setMessage('')};
}
