// Copies what Raqim needs from the Marqoom standards into src/standard/data.
//
// Raqim does not keep its own lists of reciters, riwayahs, wajhs or surahs. It
// reads them from the standards' repository at the commit in
// standard.lock.json, so a name Raqim writes is a name the standard publishes.
//
//   node scripts/sync-standard.mjs                  write the data files
//   node scripts/sync-standard.mjs --check          fail if they are out of date
//   node scripts/sync-standard.mjs --commit <sha>   move to another commit
//   node scripts/sync-standard.mjs --from <dir>     read a local checkout instead
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const check = args.includes('--check');

const lockPath = join(root, 'standard.lock.json');
const lock = JSON.parse(await readFile(lockPath, 'utf8'));
const commit = option('--commit') ?? lock.commit;
const from = option('--from');

async function source(path) {
  if (from) return readFile(join(from, path), 'utf8');
  const url = `https://raw.githubusercontent.com/${lock.repository}/${commit}/${path}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response.text();
}

// Arabic as it is written in a name or a tag: no vowel marks, no tatweel.
const plain = (arabic) => arabic.replace(/[ً-ْٰـ]/g, '');
const list = (cell) =>
  cell
    ? cell
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
const unquote = (cell) => cell.replace(/^`|`$/g, '');

/** The rows of the first Markdown table under a heading that carries `[#anchor]`. */
function table(markdown, anchor) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.startsWith('#') && line.includes(`[#${anchor}]`));
  if (start < 0) throw new Error(`no heading [#${anchor}]`);
  const head = lines.findIndex((line, index) => index > start && line.startsWith('|'));
  const cells = (line) =>
    line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
  const columns = cells(lines[head]).map(unquote);
  const rows = [];
  for (let index = head + 2; lines[index]?.startsWith('|'); index++) {
    const values = cells(lines[index]);
    rows.push(Object.fromEntries(columns.map((column, at) => [column, values[at] ?? ''])));
  }
  if (!rows.length) throw new Error(`no rows under [#${anchor}]`);
  return rows;
}

/** The rows of a TSV whose `#` lines are commentary and whose last `#` line is the header. */
function tsv(text) {
  const lines = text.split('\n').filter(Boolean);
  const comments = lines.filter((line) => line.startsWith('#'));
  const rows = lines.filter((line) => !line.startsWith('#'));
  let columns = comments.at(-1).replace(/^#\s*/, '').split('\t');
  if (columns.length < 2) columns = rows.shift().split('\t');
  return rows.map((line) => {
    const values = line.split('\t');
    return Object.fromEntries(columns.map((column, at) => [column, values[at] ?? '']));
  });
}

const [audioRegistries, termRegistries, wajhTsv, recitersTsv, versions] = await Promise.all([
  source('content/docs/audio/registries.mdx'),
  source('content/docs/terms/registries.md'),
  source('scripts/registries/wajh.tsv'),
  source('scripts/audio/reciters.tsv'),
  source('lib/versions.ts'),
]);

const version = versions.match(/audioVersion = '([^']+)'/)?.[1];
if (!version) throw new Error('no audioVersion in lib/versions.ts');

// Reciters: the registry of the audio standard.
const reciters = tsv(recitersTsv).map((row) => ({ code: row.code, ar: row.arabic, en: row.english || null }));
if (reciters.some((reciter) => !/^[a-z]+(-[a-z]+)+$/.test(reciter.code) || !reciter.ar)) {
  throw new Error('a reciter row is not a code and an Arabic name');
}

// Riwayahs: the file name codes of the audio standard, each with its qiraah from the terminology registry.
// The registry is asked for by the name the standard gives it, so this line is left out of the terminology check.
const riwayahTerms = new Map(table(termRegistries, 'qiraat').map((row) => [row.code, row])); // terminology: ignore
const riwayahs = table(audioRegistries, 'riwayah-codes').map((row) => {
  const fullCode = unquote(row['Full code']);
  const term = riwayahTerms.get(fullCode.replaceAll('-', '_'));
  if (term?.kind !== 'riwayah') throw new Error(`${fullCode} is not a riwayah in the terminology registry`);
  return {
    code: term.code,
    short_code: unquote(row['Short code']),
    file_code: fullCode,
    qiraah: term.parent,
    rawi: term.rawi,
    ar: row.Riwayah,
    en: term.display,
  };
});
if (riwayahs.length !== 20) throw new Error(`expected 20 riwayahs, found ${riwayahs.length}`);

// Wajhs: the file name codes again, with what each excludes from the terminology registry.
const wajhTerms = new Map(tsv(wajhTsv).map((row) => [row.code, row]));
const wajhs = table(audioRegistries, 'wajh-codes').map((row) => {
  const fullCode = unquote(row['Full code']);
  const term = wajhTerms.get(fullCode.replaceAll('-', '_'));
  if (!term) throw new Error(`${fullCode} is not in the wajh registry`);
  return {
    code: term.code,
    short_code: unquote(row['Short code']),
    file_code: fullCode,
    kind: term.kind,
    excludes: list(term.excludes),
    ar: row.Arabic,
    en: row.English,
  };
});

// Surahs: the 114 names of the terminology registry, with the spellings it records.
const surahs = table(termRegistries, 'surahs').map((row) => ({
  number: Number(row.number),
  code: row.code,
  ar: plain(row.arabic),
  en: row.display,
  other_ar: list(row.other_arabic_names).map(plain),
  spellings: list(row.alternative_spellings),
}));
if (surahs.length !== 114 || surahs.some((surah, index) => surah.number !== index + 1)) {
  throw new Error('the surah registry is not 114 surahs in order');
}

const files = {
  'standard.json': { name: 'Quranic audio data standard', version, repository: lock.repository, commit },
  'reciters.json': reciters,
  'riwayahs.json': riwayahs,
  'wajhs.json': wajhs,
  'surahs.json': surahs,
};

let stale = 0;
for (const [name, value] of Object.entries(files)) {
  const path = join(root, 'src/standard/data', name);
  // One record per line: a change to one reciter is one line in a diff.
  const text = Array.isArray(value)
    ? `[\n${value.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`
    : `${JSON.stringify(value, null, 2)}\n`;
  if (check) {
    const current = await readFile(path, 'utf8').catch(() => '');
    if (current !== text) {
      stale++;
      console.error(`out of date: src/standard/data/${name}`);
    }
  } else {
    await writeFile(path, text);
  }
}

if (check) {
  if (stale) process.exit(1);
  console.log(`src/standard/data matches ${lock.repository} at ${commit.slice(0, 7)} (${version}).`);
} else {
  if (commit !== lock.commit) await writeFile(lockPath, `${JSON.stringify({ ...lock, commit }, null, 2)}\n`);
  console.log(`${reciters.length} reciters, ${riwayahs.length} riwayahs, ${wajhs.length} wajh codes, ${surahs.length} surahs`);
  console.log(`from ${lock.repository} at ${commit.slice(0, 7)} (${version}).`);
}
