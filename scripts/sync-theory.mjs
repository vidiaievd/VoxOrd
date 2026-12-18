#!/usr/bin/env node
/*
 * The pronunciation theory in the app (platform plan 91-pronunciation, phase 9, step 4 / T3).
 *
 * The web builds the pages (pronunciation-theory/scripts/build.py → ssz-platform-web/public/pronunciation-theory/<version>/);
 * the phone shows the same files in a WebView from its assets, offline. This copies the build into
 * `android/app/src/main/assets/pronunciation-theory/<version>/` (git-ignored, ≈ 3 MB of audio) and writes its
 * `index.json` (tabs, names, which tab explains which sound) to `src/lib/pronunciationTheory/theoryIndex.json`
 * (committed — the JS reads the tabs from it, it keeps no copy of its own). Run before every APK build:
 *
 *   npm run theory:sync            copy
 *   npm run theory:sync -- --check fail when the committed index is not the web's current build
 */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const source = process.env.THEORY_SOURCE ?? resolve(root, '../ssz-platform-web/public/pronunciation-theory');
const assets = join(root, 'android/app/src/main/assets/pronunciation-theory');
const indexOut = join(root, 'src/lib/pronunciationTheory/theoryIndex.json');
const check = process.argv.includes('--check');

if (!existsSync(source)) {
  console.error(`No theory build at ${source}. Build it first: pronunciation-theory/scripts/build.py (platform repo).`);
  process.exit(1);
}
// A build is a folder named by its version; with more than one the newest wins.
const builds = readdirSync(source)
  .map(name => join(source, name))
  .filter(dir => statSync(dir).isDirectory() && existsSync(join(dir, 'index.json')))
  .sort((a, b) => statSync(join(b, 'index.json')).mtimeMs - statSync(join(a, 'index.json')).mtimeMs);
if (builds.length === 0) {
  console.error(`No build (a folder with index.json) in ${source}.`);
  process.exit(1);
}
const build = builds[0];
const index = JSON.parse(readFileSync(join(build, 'index.json'), 'utf8'));
const text = JSON.stringify(index, null, 2) + '\n';

if (check) {
  const now = existsSync(indexOut) ? readFileSync(indexOut, 'utf8') : '';
  if (now !== text) {
    console.error(`theoryIndex.json is not the web's build ${index.version}: run npm run theory:sync`);
    process.exit(1);
  }
  console.log(`theory index in step with build ${index.version}`);
  process.exit(0);
}

rmSync(assets, { recursive: true, force: true });
mkdirSync(assets, { recursive: true });
cpSync(build, join(assets, index.version), { recursive: true });
mkdirSync(dirname(indexOut), { recursive: true });
writeFileSync(indexOut, text);
console.log(`theory ${index.version}: ${build} → ${assets}/${index.version}`);
