// Поиск фильмов и книг: русская Википедия (обложка, описание) + Open Library (обложки и книги, которых в Википедии нет).
// Ключи не нужны, оба сервиса отвечают браузеру напрямую.
const WIKI = 'https://ru.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&';
const L = '(?<![а-яё])';
const KINDS = [
  ['skip', L + '(персонаж|героин|главный герой|актёр|актрис|режиссёр|писател|поэт(?!ич)|драматург|сценарист|продюсер|композитор|певи?ц|певец|групп|песн|сингл|альбом|саундтрек|видеоигр|компьютерн|игра(?! престолов)|преми|список|значени|франшиз|вселенн|кинотеатр|канал|журнал|газет|студи|компани|издательств|мюзикл|опер[аыу](?!тив)|балет|спектакл|эпизод|серия (?:теле|американского|мульт)|сезон|город|сел[оа]|деревн|река|имя|фамили|термин|понят)'],
  ['film', '(фильм|сериал|' + L + '(аниме|ситком|дорам|кинокомеди|кинокартин|кинолент|киносказк|киноадаптац|экранизац|мультипликацион))'],
  ['book', L + '(роман|повест|рассказ|книг|пьес|новелл|поэм|сказк|манг|комикс|графическ|автобиограф|мемуар|биографи|сборник|трилоги|цикл|эпос|антиутопи|бестселлер|литературн|произведени|эссе|трактат|учебник)'],
].map(([k, r]) => [k, new RegExp(r, 'i')]);

const clean = s => (s || '').replace(/\u0301/g, '').replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, m => /[а-яё]+\.\s|\d{4}\)$|[A-Za-z]{3}/i.test(m) && !/^\s*\(\d{4}\)$/.test(m) ? '' : m).replace(/\s+/g, ' ').trim();
const norm = s => (s || '').toLowerCase().replace(/\u0301/g, '').replace(/ё/g, 'е').replace(/\s*\([^)]*\)$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function kindOf(text) {                       // побеждает слово, которое стоит раньше: «роман, по которому снят фильм» — книга
  let best = null, at = 1e9;
  for (const [k, re] of KINDS) { const m = re.exec(text); if (m && m.index < at) { at = m.index; best = k; } }
  // «комедия режиссёра Х» это кино, «комедия Грибоедова» это пьеса
  const g = /(?<![а-яё])(драма|комедия|трагедия|триллер|боевик|мелодрама|детектив)(?![а-яё])/i.exec(text);
  if (g && g.index < at) { if (/режисс/i.test(text)) best = 'film'; else if (!best) best = 'genre'; }
  return best;
}
function labelOf(kind, t) {
  if (kind === 'book') return 'Книга';
  if (/аниме/i.test(t)) return 'Аниме';
  const show = t.search(/сериал|ситком|дорам/i), film = t.search(/фильм/i);   // «фильм, продолжение телесериала» это фильм
  const live = t.search(/реалити-?шоу|телешоу|ток-шоу/i);
  if (live >= 0 && (show < 0 || live < show) && (film < 0 || live < film)) return 'Шоу';
  if (show >= 0 && (film < 0 || show < film)) return 'Сериал';
  if (/мульт|анимацион/i.test(t)) return 'Мультфильм';
  return 'Фильм';
}
async function getJSON(url, signal) {
  let r = await fetch(url, { signal });
  if (r.status === 429) { await new Promise(ok => setTimeout(ok, 1500)); r = await fetch(url, { signal }); }   // Википедия просит притормозить
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const PROPS = 'redirects=1&prop=pageimages|description|extracts|langlinks&lllang=en&lllimit=50&piprop=thumbnail&pithumbsize=330&pilicense=any&pilimit=20&exintro=1&explaintext=1&exsentences=3&exlimit=20&';

// «Клан Сопрано» (англ. The Sopranos) → The Sopranos
const original = t => (/\((?:[^()]*?[\s;,(])?англ\.\s*([^,;()\n]+)/.exec((t || '').slice(0, 400)) || [])[1]?.trim() || '';
// название английской статьи точнее: у корейских и японских сериалов «англ.» в тексте часто нет
const english = p => (p?.langlinks?.[0]?.title || '').replace(/\s*\([^)]*\)$/, '').replace(/\s+season \d+$/i, '') || original(p?.extract);
const SHOW = /сериал|аниме|шоу/i;
// Сериал на TVmaze вместе с сезонами. Название и год должны совпасть.
const shows = new Map();
function tvShow(it, signal) {
  if (!shows.has(it.id)) { const p = findShow(it, signal); shows.set(it.id, p); p.catch(() => shows.delete(it.id)); }
  return shows.get(it.id);
}
async function findShow(it, signal) {
  let name = it.orig;
  if (!name && it.id[0] === 'w') {
    const d = await getJSON(WIKI + 'prop=extracts|langlinks&lllang=en&exintro=1&explaintext=1&exsentences=2&pageids=' + parseInt(it.id.slice(1)), signal);
    name = english(d.query?.pages?.[0]);
  }
  if (!name) return null;
  const r = await fetch('https://api.tvmaze.com/singlesearch/shows?embed=seasons&q=' + encodeURIComponent(name), { signal });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const s = await r.json(), year = (s.premiered || '').slice(0, 4);
  return dice(norm(s.name), norm(name)) < 0.8 || it.year && year && Math.abs(it.year - year) > 1 ? null : s;
}
// Постер сериала: в Википедии у сериалов часто только логотип, поэтому берём с TVmaze
async function tvPoster(it, signal) {
  const s = await tvShow(it, signal);
  return s && { cover: s.image?.original || '', year: (s.premiered || '').slice(0, 4), coverUrl: s.url };
}
// Сезоны сериала как отдельные вещи для полки: свой постер, год и статус
const seasonId = /s\d+$/;
async function seasonsOf(it, signal) {
  const s = await tvShow(it, signal), list = (s?._embedded?.seasons || []).filter(x => x.number && x.premiereDate);
  if (list.length < 2) return [];
  const { id, kind, label, title, year, by, text, cover, url, orig } = it, of = { id, kind, label, title, year, by, text: (text || '').slice(0, 400), cover, url, orig };
  return list.map(x => ({ id: id + 's' + x.number, n: x.number, of, kind, label, title: title + '. Сезон\u00a0' + x.number, year: x.premiereDate.slice(0, 4), by: '', text: (x.episodeOrder ? `Серий: ${x.episodeOrder}. ` : '') + (text || ''),
    cover: x.image?.original || s.image?.original || cover || '', coverUrl: x.image ? x.url : s.url, url }));
}
// у известных сериалов в Википедии есть статья про каждый сезон, описание берём из неё
async function seasonText(x, signal) {
  const d = await getJSON(WIKI + 'redirects=1&prop=extracts&exintro=1&explaintext=1&exsentences=3&exlimit=2&titles=' + encodeURIComponent(`${x.of.title} (${x.n}-й сезон)|${x.of.title} (сезон ${x.n})`), signal);
  const p = (d.query?.pages || []).find(p => p.extract);
  if (p) { x.text = clean(p.extract); x.page = p.pageid; x.url = 'https://ru.wikipedia.org/?curid=' + p.pageid; }
  return x;
}
// «Игра в кальмара 2», «… 2 сезон», «… сезон 2», «… вторая часть» → название и номер
const ORD = ['перв', 'втор', 'трет', 'четв', 'пят', 'шест', 'седьм', 'восьм', 'девят', 'десят'];
function splitSeason(q) {
  const t = q.trim(), W = '(?:сезон|част|season|part)[а-яё]*';
  let m = new RegExp('^(.+?)[\\s,.:]+(?:(\\d{1,2})(?:-?[а-яё]{1,2})?\\s+' + W + '|' + W + '\\s+(\\d{1,2}))$', 'i').exec(t);
  const word = /сезон|season/i.test(t);                // «Дюна часть 2» ищем как написано: это может быть и фильм
  if (m) return { name: m[1], n: +(m[2] || m[3]), word };
  m = new RegExp('^(.+?)[\\s,.:]+(' + ORD.join('|') + ')[а-яё]*\\s+' + W + '$', 'i').exec(t);
  if (m) return { name: m[1], n: ORD.indexOf(m[2].toLowerCase()) + 1, word };
  m = /^(.+?)[\s,.:]+(\d{1,2})$/.exec(t);
  return m && +m[2] ? { name: m[1], n: +m[2] } : null;
}
function fromWiki(p) {
  const paren = (/\(([^)]*)\)$/.exec(p.title) || [])[1] || '';
  const first = clean(p.extract).replace(/^.*?\s[—–-]\s/, '').slice(0, 220);
  const desc = p.description || '';
  if (/disambig|значения/i.test(paren + desc)) return null;
  const season = /сезон/i.test(paren);                          // статья о сезоне годится, если о самом сериале ничего не нашлось
  const kinds = [season ? '' : paren, desc, first].map(kindOf).filter(Boolean);
  const kind = kinds.find(k => k !== 'genre') || (kinds.length ? 'book' : null);   // одно слово «драма» ничего не решает, смотрим дальше
  if (kind !== 'film' && kind !== 'book') return null;
  const name = p.title.replace(/\s*\([^)]*\)$/, ''), drop = t => (t || '').split(name).join(' '), max = new Date().getFullYear() + 3;
  const years = [...(paren + ' ' + drop(desc)).matchAll(/(?<!\d)(1[0-9]\d\d|20\d\d)(?!\d)/g), ...drop(p.extract).matchAll(/(?<!\d)(1[5-9]\d\d|20\d\d)(?= год)/g)].map(m => m[1]);
  const year = years.find(y => +y <= max) || '';
  const th = p.thumbnail, wide = !!th && th.width > th.height * 1.15;
  const logo = wide && /\.(png|svg)/i.test(th.source);          // широкая png почти всегда логотип, а не обложка
  return {
    id: 'w' + p.pageid, kind, label: labelOf(kind, (season ? desc : paren + ' ' + desc).trim() || first), title: name,
    year, by: clean((desc || first.split(/[.,;]/)[0]).replace(/\s*\(\d{4}[^)]*\)/g, '')).replace(/^./, c => c.toUpperCase()),
    text: clean(p.extract), season, raw: norm((p.extract || '').split(/\s[—–]\s/)[0].slice(0, 320) + ' .'), cover: th && !logo ? th.source.split('?')[0] : '',
    url: 'https://ru.wikipedia.org/?curid=' + p.pageid, wide, orig: english(p),
  };
}
async function wiki(q, signal, quick) {
  const e = encodeURIComponent, w = q.replace(/["\\]/g, ' ').trim();
  const urls = [
    'generator=prefixsearch&gpslimit=15&gpssearch=' + e(w),
    'generator=search&gsrlimit=15&gsrenablerewrites=1&gsrsearch=' + e(w + ' (фильм OR сериал OR мультфильм)'),
    'generator=search&gsrlimit=15&gsrenablerewrites=1&gsrsearch=' + e(w + ' (роман OR повесть OR книга OR рассказ)'),
  ].slice(0, quick ? 1 : 3).map(u => WIKI + PROPS + u);
  const got = await Promise.allSettled(urls.map(u => getJSON(u, signal)));
  if (got.every(g => g.status === 'rejected')) throw got[0].reason;
  const seen = new Map();
  got.forEach((g, i) => (g.value?.query?.pages || []).forEach(p => {
    const pos = (p.index || 20) + (i ? 4 : 0);
    if (!seen.has(p.pageid) || seen.get(p.pageid).pos > pos) seen.set(p.pageid, { p, pos });
  }));
  return [...seen.values()].flatMap(({ p, pos }) => {
    const it = fromWiki(p); if (!it) return [];
    it.pos = pos;
    // у манги с экранизацией в Википедии одна статья на двоих: даём и книгу, и аниме
    if (it.kind === 'book' && /манг/i.test(it.by + it.text.slice(0, 160)) && /аниме/i.test(p.extract)) return [{ ...it, id: it.id + 'a', kind: 'film', label: 'Аниме', by: 'Аниме по манге' }, { ...it, label: 'Манга' }];
    return [it];
  });
}
async function openLibrary(q, signal) {
  const w = q.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase(), ru = /[а-яё]/.test(w);
  if (!w) return [];
  // звёздочка нужна, чтобы недописанное последнее слово тоже находилось: «atomic hab» → Atomic Habits
  const d = await getJSON('https://openlibrary.org/search.json?limit=12&lang=' + (ru ? 'ru' : 'en') + '&fields=key,title,author_name,cover_i,first_publish_year,readinglog_count,editions,editions.title,editions.cover_i,editions.language&q=' + encodeURIComponent(`(${w}) OR title:(${w}*)`), signal);
  const docs = d.docs || [], log = b => b.readinglog_count || 0;
  // конспекты и рабочие тетради к известной книге не нужны: то же название внутри, а читают в десятки раз реже
  const copy = b => docs.some(o => o !== b && norm(o.title).includes(' ') && (' ' + norm(b.title) + ' ').includes(' ' + norm(o.title) + ' ') && log(o) > 50 * Math.max(1, log(b)));
  return docs.filter(b => !copy(b)).map(b => {
    const ed = b.editions?.docs?.[0] || {};
    const title = /[а-яё]/i.test(ed.title || '') ? ed.title : b.title, cover = ed.cover_i || b.cover_i;
    return { id: 'o' + b.key.split('/').pop(), kind: 'book', label: 'Книга', title, alt: b.title, year: String(b.first_publish_year || ''), by: (b.author_name || []).slice(0, 2).join(', '),
      text: '', cover: cover ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : '', url: 'https://openlibrary.org' + b.key };
  });
}
// Google Книги: русские книги, которых нет в Википедии. Ходим через свою функцию, ключ остаётся на сервере.
const BOOKS = '/*PROJECT_URL*/', ANON = '/*PROJECT_ANON*/';
const RETELL = /(?<![а-яё])(кратк|саммари|пересказ|конспект|выжимк|шпаргалк|по мотивам|рабочая тетрадь)|summary|workbook/i;
const PRAISE = /^(?:(?:Бестселлер|Лучш[а-яё]+)(?: [^.!?]{0,90}?)?(?:Times|Today|Company|Insider|Journal|Amazon|Forbes)\s+)+/;   // рекламная шапка перед описанием
async function googleBooks(q, signal) {
  if (!BOOKS.startsWith('https')) return [];
  const r = await fetch(BOOKS + '/functions/v1/books?q=' + encodeURIComponent(q.toLowerCase()), { signal, headers: { Authorization: 'Bearer ' + ANON } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const best = new Map();
  for (const b of (await r.json()).items || []) {
    const head = b.title.split(/[.:]\s/)[0].trim(), title = head.length > 3 ? head : b.title, by = b.by.join(', ');
    if (!by || !RETELL.test(q) && RETELL.test(b.title + ' ' + b.sub + ' ' + b.text.slice(0, 200))) continue;
    // одна книга в разных изданиях: берём то, у которого есть оценки, а автор похож на человека
    const w = b.rated * 10 + (b.by.some(a => /\s/.test(a)) ? 5 : 0) + (b.text ? 2 : 0) + (b.cover ? 20 : 0), k = norm(title);
    if (best.has(k) && best.get(k).w >= w) continue;
    best.set(k, { w, id: 'g' + b.id, kind: 'book', label: 'Книга', title, alt: b.title, year: b.year, by, text: clean(b.text).replace(PRAISE, '').replace(/\s\S*$/, m => b.text.length >= 700 ? '…' : m),
      cover: b.cover && `https://books.google.com/books/content?id=${encodeURIComponent(b.id)}&printsec=frontcover&img=1&zoom=1` || '', url: 'https://books.google.com/books?id=' + encodeURIComponent(b.id) });
  }
  return [...best.values()].map(({ w, ...b }) => b);
}
function dice(a, b) {                         // похожесть по парам букв, чтобы прощать опечатки
  const g = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const x = g(a), y = g(b); let n = 0;
  x.forEach((c, k) => { n += Math.min(c, y.get(k) || 0); });
  return 2 * n / Math.max(1, a.length + b.length - 2);
}
function base(it, q) {
  const t = norm(it.title), n = norm(q);
  if (t === n) return 0;
  if (it.raw && (/[a-z]{3}/.test(n) || n.includes(' ')) && (' ' + it.raw + ' ').includes(' ' + n + ' ')) return 3;   // оригинальное или второе название
  if (t.startsWith(n)) return 6;
  if ((' ' + t + ' ').includes(' ' + n + ' ')) return 9;
  const all = 'og'.includes(it.id[0]) ? t + ' ' + norm(it.by) : t;    // «atomic habits clear»: название вместе с автором
  if (n.split(' ').every(x => all.includes(x))) return 11;
  // другие окончания: «грамм на удачу» и «девять граммов на удачу», «привычка» и «привычки»
  const words = all.split(' ');
  if (n.includes(' ') && n.split(' ').every(x => words.some(w => w === x || x.length > 3 && w.length > 3 && Math.abs(w.length - x.length) < 4 && w.slice(0, Math.max(4, x.length - 2)) === x.slice(0, Math.max(4, x.length - 2))))) return 12;
  return dice(t, n) >= 0.55 ? 12 : 99;
}
async function search(q0, signal, onMore) {
  if (!norm(q0)) return [];
  const part = splitSeason(q0), q = part?.word ? part.name : q0;    // «… 2 сезон»: ищем сам сериал, а сезон ставим первым
  let season = null;
  const front = l => { if (!season) return l; const i = part.word ? 0 : l.filter(x => norm(x.title) === norm(q0)).length; return [...l.slice(0, i), season, ...l.slice(i)]; };
  // Open Library иногда думает 5–8 секунд: ждём честно, а найденное в Википедии показываем сразу
  let olErr = false;
  const late = new Promise((_, no) => setTimeout(no, 15000, new Error('timeout')));
  const ru = /[а-яё]/i.test(q);
  const olP = Promise.race([openLibrary(q, signal), late]).catch(() => { olErr = true; return []; });
  const gP = ru ? Promise.race([googleBooks(q, signal), late]).catch(() => []) : [];
  const rank = a => a.map(it => ({ it, b: base(it, q) })).filter(x => x.b < 99)
    .map(x => ({ it: x.it, s: x.b + x.it.pos * 0.5 + (x.it.cover ? 0 : 3) + ({ o: 8, g: 9 }[x.it.id[0]] || 0) }))
    .sort((x, y) => x.s - y.s).map(x => x.it)
    .filter((x, i, all) => !x.season || !all.some((y, j) => y !== x && y.kind === 'film' && norm(y.title) === norm(x.title) && (!y.season || j < i))).slice(0, 14);
  let items = [], err;
  try { items = await wiki(q, signal); } catch (e) { if (e.name === 'AbortError') throw e; err = e; }
  const seasonP = part && (async () => {
    if (!part.word) for (const x of await wiki(part.name, signal, true)) if (SHOW.test(x.label) && !items.some(y => y.id === x.id)) items.push(x);
    const show = items.filter(x => x.kind === 'film' && !x.season && SHOW.test(x.label)).map(x => [base(x, part.name), x]).filter(x => x[0] <= 3).sort((a, b) => a[0] - b[0])[0]?.[1];
    const x = show && (await seasonsOf(show, signal)).find(x => x.n === part.n);
    if (x) season = await seasonText(x, signal).catch(() => x);
  })().catch(() => {});
  if (seasonP) await Promise.race([seasonP, new Promise(ok => setTimeout(ok, 2500))]);
  if (onMore && front(rank(items)).length) onMore(front(rank(items)));
  const [ol, g] = await Promise.all([olP, gP, seasonP]);
  if (err && !ol.length) throw err;
  let extra = 0;
  ol.forEach((b, i) => {
    b.pos = i;
    const same = items.find(w => w.kind === 'book' && [norm(b.title), norm(b.alt)].includes(norm(w.title)));
    if (same) { if ((!same.cover || same.wide) && b.cover) { same.cover = b.cover; same.wide = false; } return; }
    if (b.cover && b.by && base(b, q) <= 11 && !items.some(x => x.id[0] === 'o' && norm(x.title) === norm(b.title)) && extra++ < 4) items.push(b);
  });
  let more = 0;
  g.forEach((b, i) => {
    b.pos = i;
    const same = items.find(x => x.kind === 'book' && norm(x.title) === norm(b.title));
    if (same) { if (same.id[0] === 'o' && !same.text) same.text = b.text; if (!same.cover || same.wide) { same.cover = b.cover; same.wide = false; } return; }
    if (base(b, q) <= 12 && more++ < 4) items.push(b);
  });
  const out = front(rank(items));
  if (!out.length && olErr) throw new Error('books');       // книги не ответили: это не «ничего не нашлось»
  return out;
}
// «О чём»: первые фразы раздела «Сюжет», если он есть
async function plot(it) {
  if (it.id[0] === 'o') {
    const b = await getJSON('https://openlibrary.org/works/' + it.id.slice(1) + '.json'), t = b.description?.value || b.description || '';
    return short(String(t).split(/\n?-{4,}|\(\[source/i)[0].replace(/\[([^\]]+)\](?:\([^)]*\)|\[\d+\])/g, '$1').replace(/[*_#]+/g, '').replace(/\s+/g, ' ').trim());
  }
  if (it.id[0] !== 'w') return '';
  const page = seasonId.test(it.id) ? it.page : parseInt(it.id.slice(1));
  if (!page) return '';
  const d = await getJSON(WIKI + 'prop=extracts&explaintext=1&exsectionformat=wiki&pageids=' + page);
  const x = d.query?.pages?.[0]?.extract || '';
  const m = /\n==+ *(?:Сюжет|Краткое содержание|Содержание|Содержание книги|Синопсис|Аннотация|Фабула|Описание сюжета|Краткий сюжет|О книге)[^=\n]*==+\n([\s\S]*?)(?=\n==[^=]|$)/i.exec(x);
  if (!m) return '';
  return short(clean(m[1].replace(/\n==+[^\n]*==+/g, ' ').replace(/\n+/g, ' ')));
}
function short(body) {                        // несколько первых фраз целиком
  let out = '';
  for (const s of body.match(/[^.!?…]+(?:[.!?…]+[»")]*|$)(?=\s|$)/g) || [body]) { if (out && (out + s).length > 340) break; out += s; }
  return out.trim().slice(0, 460);
}
