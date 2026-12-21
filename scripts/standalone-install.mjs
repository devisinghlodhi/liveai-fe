// Installs this repo outside the pnpm workspace (Vercel's install command, see vercel.json).
// npm does not know `workspace:*`, so those dependencies are pointed at the committed copies in vendor/.
// This rewrites package.json: it is meant for a throwaway checkout, and refuses to run inside the workspace.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
if (existsSync(join(root, '..', 'pnpm-workspace.yaml'))) {
  console.error('This is the workspace: run `pnpm install` in the parent folder instead.');
  process.exit(1);
}
const file = join(root, 'package.json');
const pkg = JSON.parse(readFileSync(file, 'utf8'));
for (const [name, version] of Object.entries(pkg.dependencies)) {
  if (version.startsWith('workspace:')) pkg.dependencies[name] = `file:./vendor/${name.replace('@liveai/', '')}`;
}
writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
// --install-links copies the packages into node_modules instead of linking them
execFileSync('npm', ['install', '--install-links', '--no-audit', '--no-fund'], { cwd: root, stdio: 'inherit' });
