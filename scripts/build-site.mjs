#!/usr/bin/env node
// Render site/src/index.html with the library catalogue from registry.json into site/dist/.
// Published versions are looked up live on npm and PyPI; set SITE_OFFLINE=1 to skip that and
// fall back to registry.json status plus local package versions.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).libs;
const dev = cfg.developer;
const { libs } = JSON.parse(readFileSync(join(root, 'registry.json'), 'utf8'));
const repoUrl = `https://github.com/${cfg.githubOwner}/${cfg.githubRepo}`;
const offline = process.env.SITE_OFFLINE === '1';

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

// Minimum runtime declared by the package itself, e.g. "Node 18+" or "Python 3.9+".
function runtimeOf(lang, name) {
  if (lang === 'js') {
    const p = join(root, 'packages/js', name, 'package.json');
    const range = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).engines?.node : null;
    const min = range?.match(/>=\s*([\d.]+)/)?.[1];
    return min ? `Node ${min}+` : null;
  }
  const p = join(root, 'packages/py', name, 'pyproject.toml');
  const min = existsSync(p)
    ? readFileSync(p, 'utf8').match(/^requires-python\s*=\s*">=\s*([\d.]+)"/m)?.[1]
    : null;
  return min ? `Python ${min}+` : null;
}

// Runtime versions CI actually tests against, read from the workflow matrix.
function ciMatrix(key) {
  const p = join(root, '.github/workflows/ci.yml');
  if (!existsSync(p)) return [];
  const list = readFileSync(p, 'utf8').match(
    new RegExp(`^\\s*${key}:\\s*\\[([^\\]]*)\\]`, 'm'),
  )?.[1];
  return list
    ? list
        .split(',')
        .map((v) => v.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    : [];
}
const testedNode = ciMatrix('node');
const testedPython = ciMatrix('python');

const npmNameOf = (name) => `${cfg.npmScope}/${name}`;
const pyNameOf = (name) => `${cfg.pypiPrefix}${name}`;

// Link to the developer site root, tagged so visits from hsworks show up in its analytics.
function devLink(campaign, content = '') {
  const u = new URL(dev.url);
  u.searchParams.set('utm_source', 'hsworks');
  u.searchParams.set('utm_medium', 'referral');
  u.searchParams.set('utm_campaign', campaign);
  if (content) u.searchParams.set('utm_content', content);
  return u.toString();
}

// Returns the latest published version, null if not published, or undefined if the lookup failed.
async function fetchVersion(url, pick, headers) {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    return pick(await res.json()) ?? null;
  } catch {
    return undefined;
  }
}

async function mapPool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

const lookups = libs.flatMap((lib) => lib.langs.map((lang) => ({ lib, lang })));
let failed = 0;
const versions = await mapPool(lookups, 8, async ({ lib, lang }) => {
  const fallback = lib.status === 'released' ? versionOf(lang, lib.name) : null;
  if (offline) return fallback;
  const v =
    lang === 'js'
      ? await fetchVersion(
          `https://registry.npmjs.org/${npmNameOf(lib.name).replace('/', '%2F')}`,
          (d) => d['dist-tags']?.latest,
          { accept: 'application/vnd.npm.install-v1+json' },
        )
      : await fetchVersion(
          `https://pypi.org/pypi/${pyNameOf(lib.name)}/json`,
          (d) => d.info?.version,
        );
  if (v === undefined) failed++;
  return v === undefined ? fallback : v;
});
const published = new Map(lookups.map(({ lib, lang }, i) => [`${lang}:${lib.name}`, versions[i]]));
const pub = (lang, name) => published.get(`${lang}:${name}`) ?? null;

const cmd = (text) =>
  `<div class="cmd"><code>${esc(text)}</code><button class="copy" type="button" data-copy="${esc(text)}">Copy</button></div>`;
const soon = (text, where) =>
  `<div class="cmd soon"><code>${esc(text)}</code><span class="soon-tag">${esc(where)} soon</span></div>`;

function card(lib) {
  const npmName = npmNameOf(lib.name);
  const pyName = pyNameOf(lib.name);
  const npmV = lib.langs.includes('js') ? pub('js', lib.name) : null;
  const pyV = lib.langs.includes('py') ? pub('py', lib.name) : null;
  const [cls, label] = npmV || pyV ? STATE.released : (STATE[lib.status] ?? STATE.idea);
  const parts = [];
  if (lib.status !== 'idea' || npmV || pyV) {
    if (lib.langs.includes('js'))
      parts.push(npmV ? cmd(`npm install ${npmName}`) : soon(`npm install ${npmName}`, 'npm'));
    if (lib.langs.includes('py'))
      parts.push(pyV ? cmd(`pip install ${pyName}`) : soon(`pip install ${pyName}`, 'PyPI'));
  }
  const links = [];
  if (npmV) links.push(`<a href="https://www.npmjs.com/package/${npmName}">npm</a>`);
  if (pyV) links.push(`<a href="https://pypi.org/project/${pyName}/">PyPI</a>`);
  if (lib.status !== 'idea') {
    for (const l of lib.langs) {
      links.push(
        `<a href="${repoUrl}/tree/main/packages/${l}/${lib.name}">${l === 'js' ? 'JS source' : 'Python source'}</a>`,
      );
    }
  }
  const avail = lib.langs
    .map((l) => {
      const v = l === 'js' ? npmV : pyV;
      const where = l === 'js' ? 'npm' : 'PyPI';
      if (v) return `<span class="pill ok" title="Published on ${where}">${where} ${esc(v)}</span>`;
      if (lib.status === 'idea') return `<span class="pill plan">${where} planned</span>`;
      return `<span class="pill soon" title="Not published on ${where} yet">${where} soon</span>`;
    })
    .join('');
  const meta = [lib.category, ...lib.langs.map((l) => runtimeOf(l, lib.name)).filter(Boolean)].join(
    ' · ',
  );
  const search = `${lib.name} ${lib.description} ${lib.category}`.toLowerCase();
  return `      <article class="card" id="${esc(lib.name)}" data-cat="${esc(lib.category)}" data-search="${esc(search)}">
        <h3><a href="#${esc(lib.name)}">${esc(lib.name)}</a><span class="badge ${cls}">${label}</span></h3>
        <p>${esc(lib.description)}</p>
        ${parts.join('\n        ')}
        <div class="avail">${avail}</div>
        <div class="meta">${esc(meta)}</div>
        ${links.length ? `<div class="links">${links.join('')}</div>` : ''}
      </article>`;
}

const promo = `      <aside class="promo">
        <span class="eyebrow">Hire the author</span>
        <h3>Need a custom library, integration or full app?</h3>
        <p>The developer behind hsworks builds web apps, AI features and serverless backends, with tests and CI/CD from day one.</p>
        <a class="btn" href="${esc(devLink('grid-promo'))}">Work with ${esc(dev.name.split(' ')[0])}</a>
      </aside>`;

const order = { released: 0, reviewed: 1, implemented: 1, scaffolded: 1, idea: 2 };
const rank = (l) => (pub('js', l.name) || pub('py', l.name) ? 0 : (order[l.status] ?? 3));
const sorted = [...libs].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
const cards = sorted.map(card);
cards.splice(Math.min(6, cards.length), 0, promo);
const categories = [...new Set(libs.map((l) => l.category))];
const chips = ['all', ...categories]
  .map(
    (c) =>
      `<button class="chip" type="button" data-cat="${esc(c)}" aria-pressed="${c === 'all'}">${esc(c)}</button>`,
  )
  .join('');

const onNpm = libs.filter((l) => pub('js', l.name)).length;
const onPypi = libs.filter((l) => pub('py', l.name)).length;
const stat = (n, label) => `<div><strong>${esc(n)}</strong>${esc(label)}</div>`;
const stats = [
  stat(libs.length, 'libraries'),
  stat(onNpm, 'on npm'),
  onPypi ? stat(onPypi, 'on PyPI') : stat('Soon', 'on PyPI'),
  stat(0, 'runtime dependencies'),
].join('\n      ');

const versionChips = (list) => list.map((v) => `<span class="ver">${esc(v)}</span>`).join('');
const range = (list) => (list.length > 1 ? `${list[0]}–${list[list.length - 1]}` : (list[0] ?? ''));
const pct = (n) => `${Math.round((n / Math.max(libs.length, 1)) * 100)}%`;
const nodeRange = range(testedNode);
const pyRange = range(testedPython);

// FAQ answers are HTML for the page; JSON-LD gets the same text with tags stripped.
const devHome = (campaign) => `<a href="${esc(devLink(campaign))}">harshasuraweera.com</a>`;
const devMail = `<a href="mailto:${esc(dev.email)}?subject=Project%20enquiry%20via%20hsworks">${esc(dev.email)}</a>`;
const faq = [
  [
    'Who builds hsworks?',
    `hsworks is built and maintained by ${esc(dev.name)}, a ${esc(dev.title.toLowerCase())} based in ${esc(dev.location)}. He builds full-stack web apps, AI features and AWS serverless backends for startups and teams in ${esc(dev.countryName)} and worldwide.`,
  ],
  [
    `Can I hire ${esc(dev.name.split(' ')[0])} for a project?`,
    `Yes. ${esc(dev.name.split(' ')[0])} takes on project-based work: MVPs and web apps (React, Next.js, Node.js, Python), AI features such as LLM integrations, agents and MCP tools, AWS serverless backends, and the test automation and CI/CD around them. Start at ${devHome('faq-hire')} or email ${devMail} to book a free 30-minute call.`,
  ],
  [
    `Looking for a software engineer or AI engineer in ${esc(dev.countryName)}?`,
    `${esc(dev.name)} is a full stack and AI-native software engineer in ${esc(dev.locality)}, ${esc(dev.countryName)}, with 7+ years building for the web, 25+ products shipped and quality ownership on enterprise platforms serving 200K+ requests a day. He's an AWS Community Builder and a two-time hackathon champion.`,
  ],
  [
    'Do you work with international clients?',
    `Yes. ${esc(dev.name.split(' ')[0])} works with teams worldwide and started out delivering websites and online stores for international clients on Fiverr and Upwork. Working hours are 6 PM to 12 AM IST, which overlaps with 7:30 AM to 1:30 PM EST in the US and with UK and EU afternoons. Day-to-day communication is async, and calls are scheduled at times that suit you.`,
  ],
  [
    'Are hsworks libraries free for commercial use?',
    'Yes. Every library is MIT licensed, has zero runtime dependencies and can be used in commercial and closed-source projects.',
  ],
  [
    'Which Node.js and Python versions are supported?',
    `Every library is tested in CI on Node.js ${esc(testedNode.join(', '))} and Python ${esc(testedPython.join(', '))}. JavaScript packages ship ESM, CommonJS and TypeScript types; Python packages are fully typed with <code>py.typed</code>.`,
  ],
  [
    'Are the libraries on PyPI?',
    onPypi === libs.length
      ? `Yes. All ${libs.length} libraries are on PyPI as <code>${esc(cfg.pypiPrefix)}&lt;name&gt;</code>.`
      : `${onPypi ? `${onPypi} of ${libs.length} are on PyPI so far, and the rest are coming soon.` : 'Python packages are coming to PyPI soon.'} All ${onNpm} JavaScript packages are already on npm as <code>${esc(cfg.npmScope)}/&lt;name&gt;</code>.`,
  ],
  [
    'How do I report a bug or ask about a library?',
    `Open an issue on <a href="${esc(repoUrl)}/issues">GitHub</a> or email <a href="mailto:${esc(cfg.contactEmail)}?subject=hsworks%20question">${esc(cfg.contactEmail)}</a>.`,
  ],
];
const faqHtml = faq
  .map(
    ([q, a], i) =>
      `      <details${i === 0 ? ' open' : ''}><summary>${q}</summary><p>${a}</p></details>`,
  )
  .join('\n');
const plain = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

const personId = `${dev.url}#person`;
const jsonLd = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${cfg.siteUrl}/#website`,
      name: 'hsworks',
      url: cfg.siteUrl,
      inLanguage: 'en',
      description: `${libs.length} open-source, zero-dependency JavaScript/TypeScript and Python libraries by ${dev.name}.`,
      author: { '@id': personId },
      publisher: { '@id': personId },
    },
    {
      '@type': 'Person',
      '@id': personId,
      name: dev.name,
      jobTitle: dev.title,
      description: `${dev.title} in ${dev.location}, building web apps, AI features and AWS serverless backends for teams worldwide.`,
      url: dev.url,
      email: `mailto:${dev.email}`,
      image: dev.image,
      address: {
        '@type': 'PostalAddress',
        addressLocality: dev.locality,
        addressCountry: dev.countryCode,
      },
      knowsAbout: dev.knowsAbout,
      award: dev.awards,
      sameAs: [dev.url, dev.github, dev.linkedin, dev.medium].filter(Boolean),
    },
    {
      '@type': 'ProfessionalService',
      '@id': `${dev.url}#service`,
      name: `${dev.name} · Software & AI Engineering`,
      url: dev.url,
      email: dev.email,
      image: dev.image,
      founder: { '@id': personId },
      address: {
        '@type': 'PostalAddress',
        addressLocality: dev.locality,
        addressCountry: dev.countryCode,
      },
      areaServed: [{ '@type': 'Country', name: dev.countryName }, 'Worldwide'],
      serviceType: [
        'AI-native product development',
        'Full-stack web development',
        'AI features, agents and automation',
        'Cloud, serverless and DevOps',
        'Test automation and quality engineering',
        'AI-native team enablement',
      ],
    },
    {
      '@type': 'ItemList',
      name: 'hsworks libraries',
      numberOfItems: libs.length,
      itemListElement: sorted.map((lib, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'SoftwareSourceCode',
          name: lib.name,
          description: lib.description,
          url: `${cfg.siteUrl}/#${lib.name}`,
          codeRepository: `${repoUrl}/tree/main/packages`,
          programmingLanguage: lib.langs.map((l) => (l === 'js' ? 'TypeScript' : 'Python')),
          license: 'https://opensource.org/licenses/MIT',
          author: { '@id': personId },
        },
      })),
    },
    {
      '@type': 'FAQPage',
      mainEntity: faq.map(([q, a]) => ({
        '@type': 'Question',
        name: plain(q),
        acceptedAnswer: { '@type': 'Answer', text: plain(a) },
      })),
    },
  ],
}).replace(/</g, '\\u003c');

const vars = {
  SITE_URL: esc(cfg.siteUrl),
  REPO_URL: esc(repoUrl),
  CI_URL: esc(`${repoUrl}/actions/workflows/ci.yml`),
  CI_BADGE: esc(`${repoUrl}/actions/workflows/ci.yml/badge.svg?branch=main`),
  COUNT_TOTAL: String(libs.length),
  COUNT_NPM: String(onNpm),
  COUNT_PYPI: String(onPypi),
  NPM_PCT: pct(onNpm),
  PYPI_PCT: pct(onPypi),
  NPM_STATUS: onNpm === libs.length ? 'All published' : `${onNpm} of ${libs.length} published`,
  PYPI_STATUS: onPypi
    ? onPypi === libs.length
      ? 'All published'
      : `${onPypi} of ${libs.length} published`
    : 'Coming soon',
  HERO_BADGE: esc(
    onNpm === libs.length && onPypi === libs.length
      ? `All ${libs.length} libraries live on npm and PyPI`
      : `${onNpm} libraries live on npm · PyPI ${onPypi ? `${onPypi} live, more soon` : 'coming soon'}`,
  ),
  PYPI_CLASS: onPypi === libs.length ? 'ok' : 'soon',
  NPM_CLASS: onNpm === libs.length ? 'ok' : 'soon',
  TESTED_NODE: versionChips(testedNode),
  TESTED_PY: versionChips(testedPython),
  NODE_RANGE: esc(nodeRange),
  PY_RANGE: esc(pyRange),
  STATS: stats,
  PIP_NOTE: onPypi ? '' : '<span class="soon-tag">PyPI soon</span>',
  CHIPS: chips,
  CARDS: cards.join('\n'),
  UPDATED: new Date().toISOString().slice(0, 10),
  DEV_NAME: esc(dev.name),
  DEV_FIRST: esc(dev.name.split(' ')[0]),
  DEV_TITLE: esc(dev.title),
  DEV_LOCATION: esc(dev.location),
  DEV_COUNTRY: esc(dev.countryName),
  DEV_LOCALITY: esc(dev.locality),
  FAQ: faqHtml,
  DEV_IMAGE: esc(dev.image),
  DEV_EMAIL: esc(dev.email),
  HSWORKS_EMAIL: esc(cfg.contactEmail),
  DEV_GITHUB: esc(dev.github),
  DEV_LINKEDIN: esc(dev.linkedin),
  DEV_MEDIUM: esc(dev.medium),
  JSON_LD: jsonLd,
};

// {{NAME}} inserts a var; {{DEV_LINK:campaign}} inserts a tagged link to the developer site root.
const render = (src) =>
  src.replace(/\{\{([A-Z_]+)(?::([a-z0-9-]+))?\}\}/g, (m, k, campaign) => {
    if (k === 'DEV_LINK' && campaign) return esc(devLink(campaign));
    return vars[k] ?? m;
  });

const out = join(root, 'site/dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, 'index.html'),
  render(readFileSync(join(root, 'site/src/index.html'), 'utf8')),
);
cpSync(join(root, 'site/public'), out, { recursive: true });
writeFileSync(
  join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${esc(`${cfg.siteUrl}/`)}</loc><lastmod>${vars.UPDATED}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>
</urlset>
`,
);
writeFileSync(
  join(out, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${cfg.siteUrl}/sitemap.xml\n`,
);
const note = offline
  ? ' (offline: used registry.json status)'
  : failed
    ? ` (${failed} registry lookups failed, used registry.json status for those)`
    : '';
console.log(
  `Built site/dist with ${libs.length} libraries, ${onNpm} on npm, ${onPypi} on PyPI${note}`,
);
