export function arenaFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (import.meta.env.VITE_ARENA_STATIC_DEMO === 'true') {
    return Promise.resolve(new Response(JSON.stringify({ ok: false, error: 'Live API unavailable in demo.' }), {
      status: 503, headers: { 'Content-Type': 'application/json' }
    }));
  }
  return fetch(input, init);
}
