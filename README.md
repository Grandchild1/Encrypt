# Cipherworks

A workbench for ciphers: run them, break them, read about them, and build your own.

Everything happens in the browser — no server, no network calls, no telemetry. The
statistics that drive the cracking are built into the bundle, so the whole thing works
offline.

```
npm install
npm run dev       # development server
npm run build     # production bundle into dist/
npm test          # 129 tests: round-trips, historical vectors, solvers, vault
```

## The five rooms

**Workbench** — pick any cipher, set its key, and watch text transform as you type. It
shows the letter histogram against the English expectation, the index of coincidence and
an "how much does this read as English" score, so you can see what a cipher does to the
statistics as well as to the letters. Keys can be saved straight to the vault, and any
output can be thrown at the cracker in one click.

**Cracker** — paste a ciphertext and it tells you what it is before it tells you what it
says. Identification reasons from the alphabet in use and from the index of coincidence:
0.067 with English letter counts means the letters were only rearranged; 0.067 with the
wrong letters on top means one fixed alphabet; anything flatter means a repeating key,
which the period search then measures directly. Automatic mode runs the attacks that fit,
cheapest first, and falls back to a wider sweep if nothing reads. Candidates are ranked,
each showing the key it recovered, and one click loads it into the Workbench.

**Library** — all 59 ciphers with their history, key specification, a worked example
generated live, and an honest note on how each one falls. Any cipher with an automated
attack can encipher its own sample and hand it to the cracker, so you can watch it break.

**Forge** — build a cipher from a pipeline of other ciphers. Encoding runs the stages top
to bottom; decoding reverses them. Parameters declared at the top level can be referenced
from any stage as `$name`, so one keyword can drive several layers. A self test
round-trips the sample after every edit, so a broken pipeline says so immediately. Forged
ciphers join the shelf and work everywhere a built-in does.

**Vault** — stored keys, with a real lock: set a passphrase and what sits in local
storage is an AES-256-GCM blob under a PBKDF2-SHA256 key, not a hidden field. Export and
import move a vault between machines.

## What is on the shelf

**Substitution** (9) — Affine, Atbash, Caesar, Keyword substitution, Nihilist, Pigpen,
Polybius square, ROT13, Simple substitution

**Polyalphabetic** (9) — Alberti disk, Autokey, Beaufort, Gronsfeld, Porta, Running key,
Trithemius, Variant Beaufort, Vigenère

**Polygraphic** (4) — Four-square, Hill, Playfair, Two-square

**Fractionating** (5) — ADFGVX, ADFGX, Bifid, Straddling checkerboard, Trifid

**Transposition** (8) — Caesar box, Columnar, Double columnar, Myszkowski, Rail fence,
Reverse, Route, Scytale

**Machine** (3) — Chaocipher, Enigma I, Solitaire

**Stream** (4) — ChaCha20, One-time pad, RC4, XOR

**Modern** (2) — AES-256-GCM, SHA-256

**Encoding** (14) — A1Z26, Ascii85, Base32, Base64, Binary, Braille, Decimal, Hex, Morse,
NATO phonetic, Octal, Percent encoding, ROT47, Tap code

**Steganographic** (1) — Baconian

The machine ciphers are the real thing, not sketches: Enigma I uses the historical rotor
wirings, notches and reflectors and reproduces the standard `AAAAA → BDZGO` test vector;
Solitaire reproduces Schneier's published keystreams; Chaocipher reproduces Byrne's
exhibit. The test suite pins these and a dozen more published vectors, because a
round-trip only proves encode and decode agree with each other.

## What it can break

22 automated attacks and 19 decoders:

| Attack | Method |
| --- | --- |
| Caesar, ROT13, Atbash, Affine | Exhaust the key space, rank by chi-squared against English |
| Keyword substitution | Dictionary of 8,000 keywords |
| Simple substitution | Simulated annealing over 26! keys, scored on quadgrams |
| Vigenère, Beaufort, Variant, Gronsfeld | Kasiski and index-of-coincidence period search, then chi-squared per column |
| Porta | Period search over the thirteen reciprocal alphabets |
| Autokey | Coordinate ascent on the primer, restarted |
| Playfair | Simulated annealing on the 5×5 square with row and column swaps |
| Hill (2×2) | Exhaust all 157,248 invertible matrices mod 26 |
| Columnar, Rail fence, Scytale, Caesar box | Exhaustive for narrow grids, column anagramming above that |
| XOR | Hamming-distance key-size search, then per-byte likelihood under two case models |
| Enigma I | Rotor-order and start-position sweep with no plugboard, ranked by IC, then ring refinement |

And it says so plainly when there is nothing to run: a correctly used one-time pad,
AES-GCM, ChaCha20 and a hash have no attack, and the Cracker reports that rather than
pretending to work.

Attacks run on a worker thread with live progress, so the annealers can take their
seconds without freezing the interface.

## How the statistics are made

Cracking needs a model of English, and the repo contains no corpus. Instead
`scripts/build-ngrams.mjs` synthesises one: it samples a Zipf-weighted stream of words
from two published word lists, concatenates them without spaces — which is what gives
cross-word n-grams, the ones that matter once a cipher has thrown the word boundaries
away — and counts the letter n-grams of the result. The output is
`src/lib/analysis/english-stats.js`: letter frequencies, a bigram table, the top 60,000
quadgrams and 12,000 trigrams packed as fixed-width base-36 records, and a
frequency-ordered word list. The sampler is seeded, so `npm run ngrams` reproduces the
tables exactly.

On this build, ordinary English scores about −4.1 mean log quadgram probability and
random letters about −8.8, which is the gap every solver hill-climbs.

## Layout

```
src/
  lib/
    support.js            shared alphabet, modular arithmetic and byte helpers
    analysis/             frequency, IC, chi², n-gram fitness, English scoring
    ciphers/              the shelf, one file per family
    crack/                solvers, identification, the worker and its client
    forge.js              custom cipher pipelines
    vault.js              key storage and the encrypted-at-rest vault
  components/             window chrome and shared controls
  panels/                 Workbench, Cracker, Library, Forge, Vault
  styles/industry.css     the whole visual language, driven by tokens
scripts/build-ngrams.mjs  regenerates the English statistics
tests/                    round-trips, historical vectors, solvers, forge, vault
```

## A note on scope

This is a study instrument. The classical ciphers here are broken — that is the point of
being able to break them in the panel next door. For real secrets use AES-GCM or
ChaCha20, which are on the shelf precisely so the contrast is visible, and understand
that a passphrase typed into a web page is only as private as the machine it is typed on.
