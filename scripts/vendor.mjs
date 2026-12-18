// Copies the Tailwind browser build into public/vendor for the sandboxed `html` component.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const src = join(dirname(require.resolve('@tailwindcss/browser/package.json')), 'dist', 'index.global.js');
const dest = join(import.meta.dirname, '..', 'public', 'vendor', 'tailwind-browser.js');
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log('[vendor] tailwind browser build ->', dest);
