// Поиск в Google Книгах. Ключ лежит в секретах Supabase (GOOGLE_BOOKS_KEY) и на страницу не попадает.
const SITE = 'https://myshyc.github.io';
const cors = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'authorization, apikey', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Vary': 'Origin' };
const reply = (body: unknown, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', ...extra } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'GET') return reply({ error: 'method' }, 405);
  const q = (new URL(req.url).searchParams.get('q') || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 100);
  if (q.length < 2) return reply({ items: [] });
  const key = Deno.env.get('GOOGLE_BOOKS_KEY');
  if (!key) return reply({ error: 'no key yet' }, 503);
  const p = new URLSearchParams({ q, maxResults: '20', printType: 'books', country: 'US', fields: 'items(id,volumeInfo(title,subtitle,authors,publishedDate,description,language,ratingsCount,imageLinks/thumbnail))' });
  if (/[а-яё]/i.test(q)) p.set('langRestrict', 'ru');
  const r = await fetch('https://www.googleapis.com/books/v1/volumes?' + p, { headers: { 'X-Goog-Api-Key': key } });
  if (!r.ok) { console.error('google books', r.status); return reply({ error: 'google', status: r.status }, 502); }
  const d = await r.json();
  const items = (d.items || []).map((b: any) => ({ id: b.id, title: b.volumeInfo?.title || '', sub: b.volumeInfo?.subtitle || '', by: (b.volumeInfo?.authors || []).slice(0, 2), year: (b.volumeInfo?.publishedDate || '').slice(0, 4), text: (b.volumeInfo?.description || '').slice(0, 700), rated: b.volumeInfo?.ratingsCount || 0, cover: !!b.volumeInfo?.imageLinks?.thumbnail }));
  return reply({ items }, 200, { 'Cache-Control': 'public, max-age=86400' });
});
