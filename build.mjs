import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
const assets = {};
for (const file of await readdir('src/assets')) {
  assets[file] = (await readFile('src/assets/' + file)).toString('base64');
}
const css = await readFile('src/style.css', 'utf8');
const js = await readFile('src/app.js', 'utf8');
await mkdir('dist/server', { recursive: true });
await writeFile('dist/server/auth.js', await readFile('src/auth.js'));
await writeFile('dist/server/index.js', 'const assets = '+JSON.stringify(assets)+';\nconst css = '+JSON.stringify(css)+';\n'+js);
