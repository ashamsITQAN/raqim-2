// Brings in the typeface of the Marqoom docs, Thmanyah Sans, for the build.
//
// The typeface is Thmanyah's, under Thmanyah's own licence
// (https://font.thmanyah.com/licenses-en), which does not allow its files to be
// uploaded or offered for download. So the files are not in this repository.
// This script takes them from where Marqoom already keeps them and writes one
// stylesheet with the typeface inside it, which the build compiles into the
// app. The stylesheet is not committed either.
//
// Without it Raqim works the same and is drawn in the system's own typeface.
//
//   node scripts/fetch-fonts.mjs               fetch and write src/app/fonts/fonts.css
//   node scripts/fetch-fonts.mjs --if-missing  do nothing when it is already there
//   node scripts/fetch-fonts.mjs --required    fail when the typeface cannot be fetched
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'src/app/fonts/fonts.css');
const args = process.argv.slice(2);

if (args.includes('--if-missing') && existsSync(out)) process.exit(0);

const lock = JSON.parse(await readFile(join(root, 'standard.lock.json'), 'utf8'));
const weights = [
  { weight: 400, file: 'thmanyahsans-Regular.woff2', sha256: '5bb4fa412273ca31d5c7a165191568b099069cb74bf1fc1dfcdc6a3c2a97552e' },
  { weight: 500, file: 'thmanyahsans-Medium.woff2', sha256: '490bf85c58c82b5989a557ed18cd6c6e5a7518b8a440032acf946b5cb7de2850' },
  { weight: 700, file: 'thmanyahsans-Bold.woff2', sha256: '90f7c5b4c796e102eee70e20a9346fe680c8bfe38289932b5e94290d9f150fb7' },
];

try {
  const rules = [];
  for (const { weight, file, sha256 } of weights) {
    const url = `https://raw.githubusercontent.com/${lock.repository}/${lock.commit}/app/fonts/${file}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const found = createHash('sha256').update(bytes).digest('hex');
    if (found !== sha256) throw new Error(`${file} is not the file this script expects (sha256 ${found})`);
    rules.push(
      `@font-face{font-family:'Thmanyah Sans';font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2')}`,
    );
  }
  await mkdir(join(root, 'src/app/fonts'), { recursive: true });
  await writeFile(out, `/* Thmanyah Sans, © Thmanyah. Written by scripts/fetch-fonts.mjs; not committed. */\n${rules.join('\n')}\n`);
  console.log(`Thmanyah Sans: ${weights.length} weights written to src/app/fonts/fonts.css`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (args.includes('--required')) {
    console.error(`The typeface could not be fetched: ${message}`);
    process.exit(1);
  }
  console.warn(`The typeface could not be fetched (${message}). Raqim will be drawn in the system's typeface.`);
}
