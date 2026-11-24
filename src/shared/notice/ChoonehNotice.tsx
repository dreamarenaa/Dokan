import {useEffect, useState} from 'react';
import './chooneh-notice.css';

/** Saved storefront toast design. Opt-in component; NOT mounted anywhere yet. */
export type ChoonehNoticeProps = {
  message: string;
  open: boolean;
  onClose: () => void;
  duration?: number; // 0 disables auto-dismiss. Original storefront notice had no timer.
  className?: string;
};
export function ChoonehNotice({message,open,onClose,duration=0,className=''}:ChoonehNoticeProps) {
  useEffect(()=>{
    if (!open || duration<=0) return;
    const timer=window.setTimeout(onClose,duration);
    return ()=>window.clearTimeout(timer);
  },[open,duration,onClose,message]);
  if (!open || !message) return null;
  return <div className={`chooneh-notice ${className}`.trim()} role="status" aria-live="polite" onClick={onClose}>{message}</div>;
}

/** Optional state helper for future integration. */
export function useChoonehNotice() {
  const [message,setMessage]=useState('');
  return {message,open:!!message,show:setMessage,close:()=>setMessage('')};
}
