// npm ci && node build.mjs → docs/ (сайт с живым поиском и обложками) и claude/ (примерочная внутри Claude)
import { readFileSync as r, writeFileSync as w, mkdirSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { URL_, KEY_, ANON_ } from './src/project.js';
const page = r('src/page.html', 'utf8').replace('/*SEARCH*/', () => r('src/search.js', 'utf8').replace('/*PROJECT_URL*/', URL_).replace('/*PROJECT_ANON*/', ANON_)).replace('/*APP*/', () => r('src/app.js', 'utf8').replace('/*PROJECT_URL*/', URL_).replace('/*PROJECT_KEY*/', KEY_));
mkdirSync('docs', { recursive: true }); mkdirSync('claude', { recursive: true });
w('docs/index.html', page.replace(/<!--\/?web-->\n/g, ''));
w('claude/index.html', page.replace(/<!--web-->[\s\S]*?<!--\/web-->\n/g, ''));
buildSync({ entryPoints: ['src/account.js'], bundle: true, minify: true, format: 'esm', target: 'es2021', outfile: 'docs/account.js' });
