import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

// Never use the repository root as the static output directory.
mkdirSync('public', { recursive: true });
const assets = {};
for (const file of ['index.html', 'app.js', 'icon.svg', 'style.css']) {
  assets[file === 'index.html' ? '/' : '/' + file] = readFileSync('web/' + file, 'utf8');
}
writeFileSync('build/assets.mjs', 'export default ' + JSON.stringify(assets) + ';\n');
writeFileSync('public/robots.txt', 'User-agent: *\nDisallow: /\n');
