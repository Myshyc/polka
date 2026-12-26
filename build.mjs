// node build.mjs → docs/ (сайт с живым поиском и обложками) и claude/ (примерочная внутри Claude)
import { readFileSync as r, writeFileSync as w, mkdirSync } from 'node:fs';
const page = r('src/page.html', 'utf8').replace('/*SEARCH*/', () => r('src/search.js', 'utf8')).replace('/*APP*/', () => r('src/app.js', 'utf8'));
mkdirSync('docs', { recursive: true }); mkdirSync('claude', { recursive: true });
w('docs/index.html', page.replace(/<!--\/?web-->\n/g, ''));
w('claude/index.html', page.replace(/<!--web-->[\s\S]*?<!--\/web-->\n/g, ''));
