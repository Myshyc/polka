// Аккаунт: вход через Google (Supabase Auth) и общая полка на всех устройствах.
// Ключ ниже публичный: он только называет проект, чужие строки закрывает правило в базе (supabase/schema.sql).
import { GoTrueClient } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import { URL_, KEY_ } from './project.js';

const auth = new GoTrueClient({
  url: URL_ + '/auth/v1', headers: { apikey: KEY_ }, storageKey: 'polka.session',
  flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true,
});
const db = new PostgrestClient(URL_ + '/rest/v1', {
  headers: { apikey: KEY_ },
  fetch: async (u, o = {}) => {
    const { data } = await auth.getSession(), h = new Headers(o.headers);
    if (!data.session) throw new Error('signed out');
    h.set('Authorization', 'Bearer ' + data.session.access_token);
    return fetch(u, { ...o, headers: h });
  },
});
const ok = r => { if (r.error) throw new Error(r.error.message || 'db'); return r.data; };

export const user = async () => { const { data } = await auth.getSession(); return data.session ? { id: data.session.user.id, email: data.session.user.email } : null; };
export const onChange = cb => auth.onAuthStateChange((e, s) => setTimeout(cb, 0, e, s ? { id: s.user.id, email: s.user.email } : null));
export async function signIn(back) {
  const { error } = await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back, queryParams: { prompt: 'select_account' } } });
  if (error) throw error;
}
export const signOut = () => auth.signOut({ scope: 'local' });
export async function pull() {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const part = ok(await db.from('items').select('id,status,at,data').order('id').range(from, from + 999));
    all.push(...part);
    if (part.length < 1000) return all;
  }
}
export async function push(rows) {
  for (let i = 0; i < rows.length; i += 200) ok(await db.from('items').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,id' }));
}
