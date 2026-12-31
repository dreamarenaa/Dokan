import http from 'k6/http';
import { check, sleep } from 'k6';

const base = __ENV.DA_STAGING_URL;
if (!base || !base.startsWith('https://') || base.includes('dreamarena.one') || base.includes('dokan.one')) {
  throw new Error('A dedicated, isolated HTTPS staging URL is required; production and Dokan are forbidden.');
}

export const options = {
  vus: Number(__ENV.DA_VUS || 10),
  duration: __ENV.DA_DURATION || '1m',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000'],
    checks: ['rate==1'],
  },
};

export default function () {
  const response = http.get(base + '/api/health-check', { timeout: '10s' });
  check(response, { 'health endpoint returns HTTP 200': (r) => r.status === 200 });
  sleep(1);
}
