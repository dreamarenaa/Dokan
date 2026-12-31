import http from 'k6/http';
import { check, sleep } from 'k6';
const base=__ENV.DA_STAGING_URL;
if(!base || !base.startsWith('https://') || base==='https://dreamarena.one') throw new Error('Dedicated staging HTTPS URL required');
export const options={vus:10,duration:'1m',thresholds:{http_req_failed:['rate<0.01'],http_req_duration:['p(95)<2000']}};
export default function(){ const r=http.get(`${base}/api/health-check`,{timeout:'10s'}); check(r,{'health endpoint responds':x=>x.status===200||x.status===503}); sleep(1); }
