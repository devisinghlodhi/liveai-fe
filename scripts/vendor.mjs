// 1. Copies the Tailwind browser build into public/vendor for the sandboxed `html` component.
// 2. In the workspace, refreshes vendor/: the built @liveai packages, committed so that this repo can be
//    installed on its own (Vercel only gets this folder; see scripts/standalone-install.mjs).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const src = join(dirname(require.resolve('@tailwindcss/browser/package.json')), 'dist', 'index.global.js');
const dest = join(import.meta.dirname, '..', 'public', 'vendor', 'tailwind-browser.js');
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log('[vendor] tailwind browser build ->', dest);

for (const name of ['protocol', 'fixtures']) {
  const from = join(import.meta.dirname, '..', '..', 'packages', name);
  if (!existsSync(join(from, 'dist', 'index.js'))) continue; // not in the workspace, or not built yet
  const to = join(import.meta.dirname, '..', 'vendor', name);
  const files = readdirSync(join(from, 'dist')).filter((f) => /\.(js|d\.ts)$/.test(f));
  mkdirSync(join(to, 'dist'), { recursive: true });
  for (const old of readdirSync(join(to, 'dist'))) if (!files.includes(old)) rmSync(join(to, 'dist', old));
  for (const f of files) copyFileSync(join(from, 'dist', f), join(to, 'dist', f));
  const { devDependencies: _dev, scripts: _scripts, ...pkg } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
  writeFileSync(join(to, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  console.log(`[vendor] @liveai/${name} -> vendor/${name}`);
}
