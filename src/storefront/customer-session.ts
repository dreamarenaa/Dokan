import type { PersianBirthday } from '../core/persian-birthday';

export type CustomerAccount = {phone:string;name:string;birthdate:PersianBirthday|null};
const tokenKey='dokan_customer_token';
const accountKey='dokan_verified_customer';
export const customerSignedIn=()=>Boolean(localStorage.getItem(tokenKey) && localStorage.getItem(accountKey));

export class CustomerApiError extends Error {
  constructor(public readonly status:number,message:string) { super(message); }
}
export async function customerRequest<T=void>(path='',options:RequestInit={}) {
  const token=localStorage.getItem(tokenKey);
  const headers=new Headers(options.headers);
  if(token)headers.set('Authorization','Bearer '+token);
  if(options.body)headers.set('Content-Type','application/json');
  const response=await fetch('/api/storefront/account'+path,{...options,headers});
  const body=response.status===204?undefined:await response.json().catch(()=>undefined);
  if(!response.ok)throw new CustomerApiError(response.status,body?.error||'ارتباط با حساب دکان برقرار نشد.');
  return body as T;
}
export function saveCustomerSession(token:string) {
  localStorage.setItem(tokenKey,token);
  localStorage.setItem(accountKey,'1');
  window.dispatchEvent(new Event('dokan-customer-session'));
}
export function clearCustomerSession() {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(accountKey);
  localStorage.removeItem('dokan_checkout_birth_demo_v1');
  window.dispatchEvent(new Event('dokan-customer-session'));
}
export async function logoutCustomer() {
  try { await customerRequest('/logout',{method:'POST'}); }
  catch (error) { if(!(error instanceof CustomerApiError) || error.status!==401)throw error; }
  clearCustomerSession();
}
