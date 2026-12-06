export interface Env { API_ALLOWED_ORIGIN: string; }

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const allowedOrigin = env.API_ALLOWED_ORIGIN;

    if (request.method === 'OPTIONS') {
      if (origin !== allowedOrigin) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: {
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
      }});
    }

    const cors: HeadersInit = origin === allowedOrigin
      ? { 'Access-Control-Allow-Origin': allowedOrigin, 'Vary': 'Origin' } : {};
    const url = new URL(request.url);

    if (url.pathname === '/health' && request.method === 'GET') {
      return json({ ok: true, service: 'secret-santa-2027-api', phase: 1 }, 200, cors);
    }
    return json({ error: 'NOT_FOUND', message: 'المسار غير موجود' }, 404, cors);
  }
};