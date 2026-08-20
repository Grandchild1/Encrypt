/**
 * Builds the English n-gram statistics Cipherworks uses to score candidate
 * plaintexts (chi-squared, quadgram fitness, dictionary hits).
 *
 * There is no corpus file in the repo: instead we synthesise one by sampling a
 * Zipf-weighted stream of words from two published word lists, then count the
 * letter n-grams of the space-stripped stream. Sampling (rather than counting
 * each word in isolation) is what gives us cross-word n-grams, which matter
 * because classical ciphertext has no word boundaries left in it.
 *
 * Deterministic: the PRNG is seeded, so `npm run ngrams` reproduces the tables.
 *
 *   node scripts/build-ngrams.mjs [--words 2500000] [--keep 60000]
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(argv[i + 1]);
};
const WORD_SAMPLES = argOf('words', 2_500_000);
const KEEP_QUADGRAMS = argOf('keep', 60_000);
const KEEP_TRIGRAMS = 12_000;

/** mulberry32 — small, fast, seeded. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const letters = (w) => w.toUpperCase().replace(/[^A-Z]/g, '');

// Rank-ordered common words carry the frequency signal; the long tail adds
// morphological variety so rare n-grams are not simply absent.
const commonPath = require.resolve('most-common-words-by-language/build/resources/english.txt');
const common = readFileSync(commonPath, 'utf8').split('\n').map(letters).filter(Boolean);
const tail = require('an-array-of-english-words').map(letters).filter((w) => w.length > 2);

console.log(`corpus inputs: ${common.length} ranked words, ${tail.length} dictionary words`);

// Zipf-Mandelbrot weights over the ranked list, with a flat slice of the tail
// mixed in at a fixed share of the mass.
const TAIL_SHARE = 0.08;
const cum = new Float64Array(common.length);
let total = 0;
for (let i = 0; i < common.length; i++) {
  total += 1 / Math.pow(i + 2.7, 1.07);
  cum[i] = total;
}
const pickCommon = (r) => {
  const target = r * total;
  let lo = 0;
  let hi = common.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return common[lo];
};

const rand = rng(0x0c17be12);
const chunks = [];
let buf = '';
for (let i = 0; i < WORD_SAMPLES; i++) {
  const word = rand() < TAIL_SHARE ? tail[(rand() * tail.length) | 0] : pickCommon(rand());
  buf += word;
  if (buf.length > 1 << 20) {
    chunks.push(buf);
    buf = '';
  }
}
chunks.push(buf);
const corpus = chunks.join('');
console.log(`synthetic corpus: ${(corpus.length / 1e6).toFixed(1)}M letters`);

const A = 65;
const counts = (n) => {
  const map = new Map();
  for (let i = 0; i + n <= corpus.length; i++) {
    const g = corpus.slice(i, i + n);
    map.set(g, (map.get(g) || 0) + 1);
  }
  return map;
};

const unigram = new Float64Array(26);
for (let i = 0; i < corpus.length; i++) unigram[corpus.charCodeAt(i) - A]++;
const unigramPct = Array.from(unigram, (c) => Number(((c / corpus.length) * 100).toFixed(4)));

const bigram = new Float64Array(676);
for (let i = 0; i + 1 < corpus.length; i++) {
  bigram[(corpus.charCodeAt(i) - A) * 26 + (corpus.charCodeAt(i + 1) - A)]++;
}
const bigramTotal = corpus.length - 1;
// log10 probability, quantised to 3 decimals; unseen pairs get a floor.
const bigramFloor = Math.log10(0.05 / bigramTotal);
const bigramLog = Array.from(bigram, (c) =>
  Number((c === 0 ? bigramFloor : Math.log10(c / bigramTotal)).toFixed(3)),
);

/**
 * Packs the top-`keep` n-grams as fixed-width records: the n letters followed
 * by a 3-char base36 quantised score. The runtime inflates this into a dense
 * Float32Array for O(1) lookup, so the wire format only has to be small.
 */
function pack(map, n, keep) {
  const entries = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, keep);
  const grand = entries.reduce((s, [, c]) => s + c, 0);
  const best = Math.log10(entries[0][1] / grand);
  const floor = Math.log10(0.01 / grand);
  const span = best - floor;
  const scale = 46655 / span; // 3 base36 chars => 0..46655
  let out = '';
  for (const [gram, c] of entries) {
    const logp = Math.log10(c / grand);
    const q = Math.max(0, Math.min(46655, Math.round((logp - floor) * scale)));
    out += gram + q.toString(36).padStart(3, '0');
  }
  return { n, keep: entries.length, floor: Number(floor.toFixed(4)), span: Number(span.toFixed(4)), data: out };
}

const quad = pack(counts(4), 4, KEEP_QUADGRAMS);
const tri = pack(counts(3), 3, KEEP_TRIGRAMS);
console.log(`packed: ${quad.keep} quadgrams (${(quad.data.length / 1024) | 0} KiB), ${tri.keep} trigrams`);

// A compact, frequency-ordered dictionary for key guessing and crib checks.
const words = common.filter((w) => w.length >= 2).slice(0, 8000);

const outDir = resolve(root, 'src/lib/analysis');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  resolve(outDir, 'english-stats.js'),
  `// GENERATED by scripts/build-ngrams.mjs — do not edit by hand.\n` +
    `// Run \`npm run ngrams\` to rebuild from the word lists in devDependencies.\n` +
    `export const LETTER_PCT = ${JSON.stringify(unigramPct)};\n\n` +
    `export const BIGRAM_LOG = ${JSON.stringify(bigramLog)};\n\n` +
    `export const QUADGRAMS = ${JSON.stringify({ ...quad, data: undefined })};\n` +
    `QUADGRAMS.data = ${JSON.stringify(quad.data)};\n\n` +
    `export const TRIGRAMS = ${JSON.stringify({ ...tri, data: undefined })};\n` +
    `TRIGRAMS.data = ${JSON.stringify(tri.data)};\n\n` +
    `export const COMMON_WORDS = ${JSON.stringify(words)};\n`,
);
console.log(`wrote ${resolve(outDir, 'english-stats.js')}`);
