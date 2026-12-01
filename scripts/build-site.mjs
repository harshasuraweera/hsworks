#!/usr/bin/env node
// Render site/src/index.html with the library catalogue from registry.json into site/dist/.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).libs;
const { libs } = JSON.parse(readFileSync(join(root, 'registry.json'), 'utf8'));
const repoUrl = `https://github.com/${cfg.githubOwner}/${cfg.githubRepo}`;

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const STATE = {
  idea: ['planned', 'Planned'],
  scaffolded: ['progress', 'In progress'],
  implemented: ['progress', 'In progress'],
  reviewed: ['progress', 'In review'],
  released: ['available', 'Available'],
};

function versionOf(lang, name) {
  if (lang === 'js') {
    const p = join(root, 'packages/js', name, 'package.json');
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).version : null;
  }
  const p = join(root, 'packages/py', name, 'pyproject.toml');
  return existsSync(p)
    ? (readFileSync(p, 'utf8').match(/^version\s*=\s*"([^"]+)"/m)?.[1] ?? null)
    : null;
}

const cmd = (text) =>
  `<div class="cmd"><code>${esc(text)}</code><button class="copy" type="button" data-copy="${esc(text)}">Copy</button></div>`;

function card(lib) {
  const [cls, label] = STATE[lib.status] ?? STATE.idea;
  const npmName = `${cfg.npmScope}/${lib.name}`;
  const pyName = `${cfg.pypiPrefix}${lib.name}`;
  const released = lib.status === 'released';
  const parts = [];
  if (lib.status !== 'idea') {
    if (lib.langs.includes('js')) parts.push(cmd(`npm install ${npmName}`));
    if (lib.langs.includes('py')) parts.push(cmd(`pip install ${pyName}`));
  }
  const links = [];
  if (lib.status !== 'idea') {
    for (const l of lib.langs) {
      links.push(
        `<a href="${repoUrl}/tree/main/packages/${l}/${lib.name}">${l === 'js' ? 'JS source' : 'Python source'}</a>`,
      );
    }
  }
  if (released && lib.langs.includes('js'))
    links.push(`<a href="https://www.npmjs.com/package/${npmName}">npm</a>`);
  if (released && lib.langs.includes('py'))
    links.push(`<a href="https://pypi.org/project/${pyName}/">PyPI</a>`);
  const versions = released
    ? lib.langs
        .map((l) => `${l === 'js' ? 'npm' : 'PyPI'} ${versionOf(l, lib.name) ?? '?'}`)
        .join(' · ')
    : lib.langs.map((l) => (l === 'js' ? 'JavaScript' : 'Python')).join(' + ');
  const search = `${lib.name} ${lib.description} ${lib.category}`.toLowerCase();
  return `      <article class="card" id="${esc(lib.name)}" data-cat="${esc(lib.category)}" data-search="${esc(search)}">
        <h3><a href="#${esc(lib.name)}">${esc(lib.name)}</a><span class="badge ${cls}">${label}</span></h3>
        <p>${esc(lib.description)}</p>
        ${parts.join('\n        ')}
        <div class="meta">${esc(lib.category)} · ${esc(versions)}</div>
        ${links.length ? `<div class="links">${links.join('')}</div>` : ''}
      </article>`;
}

const order = { released: 0, reviewed: 1, implemented: 1, scaffolded: 1, idea: 2 };
const sorted = [...libs].sort(
  (a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || a.name.localeCompare(b.name),
);
const categories = [...new Set(libs.map((l) => l.category))];
const chips = ['all', ...categories]
  .map(
    (c) =>
      `<button class="chip" type="button" data-cat="${esc(c)}" aria-pressed="${c === 'all'}">${esc(c)}</button>`,
  )
  .join('');

const vars = {
  SITE_URL: cfg.siteUrl,
  REPO_URL: repoUrl,
  COUNT_TOTAL: String(libs.length),
  COUNT_AVAILABLE: String(libs.filter((l) => l.status === 'released').length),
  CHIPS: chips,
  CARDS: sorted.map(card).join('\n'),
  UPDATED: new Date().toISOString().slice(0, 10),
};

const out = join(root, 'site/dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const html = readFileSync(join(root, 'site/src/index.html'), 'utf8').replace(
  /\{\{([A-Z_]+)\}\}/g,
  (m, k) => vars[k] ?? m,
);
writeFileSync(join(out, 'index.html'), html);
cpSync(join(root, 'site/public'), out, { recursive: true });
console.log(`Built site/dist with ${libs.length} libraries`);
