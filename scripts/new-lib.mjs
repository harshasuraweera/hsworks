#!/usr/bin/env node
// Scaffold a library from templates/ and mark it in registry.json.
// Usage: npm run new -- <name> [--lang js|py|both] [--desc "One-line description"]
import { cpSync, existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
const opt = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
  console.error('Usage: npm run new -- <kebab-case-name> [--lang js|py|both] [--desc "..."]');
  process.exit(1);
}

const registryPath = join(root, 'registry.json');
const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
let entry = registry.libs.find((l) => l.name === name);
const lang = opt('--lang', entry?.langs?.length === 1 ? entry.langs[0] : 'both');
const desc = opt('--desc', entry?.description ?? 'TODO: one-line description.');
const langs = lang === 'both' ? ['js', 'py'] : [lang];

const cfg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).libs;
const vars = {
  __NAME__: name,
  __SNAKE__: name.replace(/-/g, '_'),
  __DESC__: desc,
  __OWNER__: cfg.githubOwner,
  __REPO__: cfg.githubRepo,
  __SCOPE__: cfg.npmScope,
  __PREFIX__: cfg.pypiPrefix,
  __AUTHOR__: cfg.author,
  __SITE__: cfg.siteUrl,
};
const fill = (s, quoted = false) =>
  s.replace(/__[A-Z]+__/g, (m) => {
    const v = vars[m];
    if (v === undefined) return m;
    // JSON and TOML basic strings share the same escaping for quotes and backslashes.
    return quoted ? JSON.stringify(v).slice(1, -1) : v;
  });

function walk(dir) {
  for (const item of readdirSync(dir)) {
    let p = join(dir, item);
    const renamed = join(dir, fill(item));
    if (renamed !== p) {
      renameSync(p, renamed);
      p = renamed;
    }
    if (statSync(p).isDirectory()) walk(p);
    else writeFileSync(p, fill(readFileSync(p, 'utf8'), /\.(json|toml)$/.test(p)));
  }
}

for (const l of langs) {
  const dest = join(root, 'packages', l, name);
  if (existsSync(dest)) {
    console.error(`Skipping ${l}: packages/${l}/${name} already exists`);
    continue;
  }
  cpSync(join(root, 'templates', l), dest, { recursive: true });
  cpSync(join(root, 'LICENSE'), join(dest, 'LICENSE'));
  walk(dest);
  console.log(`Created packages/${l}/${name}`);
}

if (!entry) {
  entry = { name, category: 'misc', description: desc, langs, status: 'idea' };
  registry.libs.push(entry);
}
if (entry.status === 'idea') entry.status = 'scaffolded';
writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`);
console.log('Next: implement it (see .claude/skills/implement-lib), then run the quality gate.');
