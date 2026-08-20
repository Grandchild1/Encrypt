/**
 * Cipher identification: what is this thing, before we try to break it.
 *
 * The reasoning is the same an analyst does by eye. Look at the alphabet in
 * use — an all-digit text cannot be a Playfair. Then look at the index of
 * coincidence, which measures how lumpy the letter distribution is: a
 * transposition leaves it at English's 0.067, a monoalphabetic substitution
 * also leaves it there but with the wrong letters on top, and a polyalphabetic
 * cipher flattens it towards random's 0.038.
 */
import { onlyLetters } from '../support.js';
import { profile, chiSquared, periodIC } from '../analysis/index.js';

const guess = (cipherId, confidence, reason) => ({ cipherId, confidence, reason });

export function identify(text) {
  const raw = (text || '').trim();
  if (!raw) return [];
  const p = profile(raw);
  const out = [];
  const upper = raw.toUpperCase();
  const stripped = raw.replace(/\s/g, '');
  const strippedUpper = upper.replace(/\s/g, '');

  if (p.english > 75 && p.letters > 12) {
    out.push(guess('plaintext', 0.95, 'Already reads as English — nothing to break.'));
  }

  /* ---- alphabet-shaped tells, strongest signals first ---- */
  if (/^[01\s]+$/.test(raw) && stripped.length >= 8) {
    out.push(guess('binary', 0.95, 'Only 0 and 1 — binary bytes.'));
  }
  if (/^[.\-\s/|]+$/.test(raw) && /[.\-]/.test(raw)) {
    out.push(guess('morse', 0.95, 'Only dots, dashes and separators.'));
  }
  if (/^[⠀-⣿\s]+$/.test(raw)) out.push(guess('braille', 0.95, 'Unicode Braille cells.'));
  if (/^[ADFGVX\s]+$/.test(upper) && strippedUpper.length > 10) {
    out.push(
      /[VX]/.test(upper)
        ? guess('adfgvx', 0.9, 'Only the six ADFGVX letters.')
        : guess('adfgx', 0.85, 'Only the five ADFGX letters.'),
    );
  }
  if (/^[AB\s]+$/.test(upper) && strippedUpper.length % 5 === 0 && strippedUpper.length >= 10) {
    out.push(guess('baconian', 0.9, 'Two symbols in groups of five — Baconian.'));
  }
  if (/^[0-9a-fA-F\s]+$/.test(raw) && stripped.length % 2 === 0 && stripped.length >= 8 && /[a-fA-F]/.test(raw)) {
    out.push(guess('hex', 0.7, 'Hexadecimal digits, even length.'));
    out.push(guess('xor', 0.55, 'Hex payload — often XOR or a stream cipher.'));
  }
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(stripped) && stripped.length % 4 === 0 && stripped.length >= 8 && /[a-z]/.test(stripped) && /[A-Z]/.test(stripped)) {
    out.push(guess('base64', 0.8, 'Base64 alphabet, length a multiple of four.'));
  }
  if (/^[A-Z2-7]+=*$/.test(stripped) && stripped.length % 8 === 0 && /[2-7]/.test(stripped)) {
    out.push(guess('base32', 0.7, 'Base32 alphabet with padding.'));
  }
  if (/^[0-9\s.,;:-]+$/.test(raw) && p.digits >= 6) {
    const tokens = raw.split(/[^0-9]+/).filter(Boolean);
    const twoDigit = tokens.every((t) => t.length === 2);
    if (twoDigit) out.push(guess('polybius', 0.7, 'Two-digit groups — Polybius coordinates.'));
    if (tokens.some((t) => Number(t) > 26 && Number(t) < 100) && !twoDigit) {
      out.push(guess('nihilist', 0.55, 'Numbers above 26 — an additive over Polybius.'));
    }
    if (tokens.every((t) => Number(t) >= 1 && Number(t) <= 26)) {
      out.push(guess('a1z26', 0.75, 'Every number lands in 1-26.'));
    }
    if (tokens.every((t) => Number(t) < 256) && tokens.length > 4) {
      out.push(guess('decimal', 0.4, 'Byte-sized numbers.'));
    }
    if (!tokens.length || raw.replace(/[^0-9]/g, '').length > 20) {
      out.push(guess('straddling', 0.35, 'A long digit stream with no fixed grouping.'));
    }
  }
  if (/^[A-Za-z]+(\s+[A-Za-z]+)*$/.test(raw) && /\b(Alfa|Bravo|Charlie|Delta|Echo|Foxtrot|Zulu|Tango)\b/i.test(raw)) {
    out.push(guess('nato', 0.9, 'NATO phonetic words.'));
  }
  if (/^[!-~\s]+$/.test(raw) && p.nonAlnum > raw.length * 0.25 && p.letters < raw.length * 0.5) {
    out.push(guess('rot47', 0.4, 'Heavy punctuation across printable ASCII.'));
  }

  /* ---- statistical tells for letter-only ciphertext ---- */
  // If the text is clearly an encoded payload (hex, Base64, binary), letter
  // statistics are meaningless: "1t0e0069" is not a substitution cipher, it is
  // hex that happens to contain a-f. Skip the statistical pass entirely.
  const encodedGuess = out.some((g) => g.confidence >= 0.7 && g.cipherId !== 'plaintext');
  const letters = onlyLetters(raw);
  if (!encodedGuess && letters.length >= 25 && p.english < 70) {
    const ic = p.ic;
    const chi = chiSquared(letters) / letters.length;
    // Short samples make the IC noisy, so widen the bands when there is
    // little text and offer the neighbouring band as a fallback.
    const slack = letters.length < 120 ? 0.006 : 0.002;
    const looksSingleAlphabet = ic > 0.058 - slack;
    const looksShortPeriod = ic > 0.042 - slack;

    if (looksSingleAlphabet) {
      if (chi < 0.5) {
        out.push(guess('columnar', 0.8, `IC ${ic.toFixed(3)} with English letter counts — the letters are only rearranged.`));
        out.push(guess('rail-fence', 0.6, 'Transposition family — try the simple geometric routes too.'));
        out.push(guess('scytale', 0.45, 'Transposition family — a rectangular route.'));
        out.push(guess('double-columnar', 0.3, 'Transposition family — possibly two passes.'));
      } else {
        out.push(guess('substitution', 0.8, `IC ${ic.toFixed(3)} is English-like but the wrong letters are common — one fixed alphabet.`));
        out.push(guess('caesar', 0.65, 'Monoalphabetic — start with the 25 shifts.'));
        out.push(guess('affine', 0.5, 'Monoalphabetic — 312 keys, exhaustible.'));
        out.push(guess('keyword', 0.45, 'Monoalphabetic — try dictionary keywords.'));
        out.push(guess('atbash', 0.3, 'Monoalphabetic — the mirrored alphabet is free to test.'));
      }
    } else if (looksShortPeriod) {
      out.push(guess('vigenere', 0.75, `IC ${ic.toFixed(3)} sits between English and random — a short repeating key.`));
      out.push(guess('beaufort', 0.55, 'Same period structure, reciprocal variant.'));
      out.push(guess('variant-beaufort', 0.4, 'Same period structure, operations swapped.'));
      out.push(guess('porta', 0.35, 'Same period structure, thirteen alphabets.'));
      out.push(guess('gronsfeld', 0.3, 'Same period structure, digit key.'));
      out.push(guess('autokey', 0.25, 'An autokey primer can masquerade as a short period.'));
    } else {
      // A flat overall IC does not rule out a repeating key: split the text by
      // each candidate period and see whether any column set looks English.
      // A short key hides from the whole-text IC but never from this test.
      const best = periodIC(letters, 20)
        .filter((x) => x.period > 1)
        .sort((a, b) => b.ic - a.ic)[0];
      if (best && best.ic > 0.058) {
        const why = `column IC ${best.ic.toFixed(3)} at period ${best.period} — a repeating key of about that length.`;
        out.push(guess('vigenere', 0.7, why));
        out.push(guess('beaufort', 0.6, why));
        out.push(guess('variant-beaufort', 0.5, why));
        out.push(guess('porta', 0.4, why));
        out.push(guess('gronsfeld', 0.35, why));
      out.push(guess('autokey', 0.25, 'A primer-extended key can still show a false period.'));
      } else {
        out.push(guess('vigenere', 0.45, `IC ${ic.toFixed(3)} is near random — a long key, or a machine cipher.`));
        out.push(guess('autokey', 0.35, 'Flat distribution with no period — a non-repeating key such as an autokey.'));
        out.push(guess('enigma', 0.3, 'Flat distribution with no repeats — consistent with a rotor machine.'));
        out.push(guess('one-time-pad', 0.2, 'Flat distribution — possibly an unbreakable pad.'));
      }
    }

    // Playfair leaves an unmistakable set of fingerprints.
    const hasJ = /J/.test(letters);
    const doubledPairs = p.doubledPairs;
    if (letters.length % 2 === 0 && !hasJ && doubledPairs === 0) {
      out.push(guess('playfair', 0.55, 'Even length, no J, and no doubled pair — Playfair digraphs.'));
    }
    if (letters.length % 2 === 0 && p.distinctLetters >= 24) {
      out.push(guess('hill', 0.25, 'Even length with a flat alphabet — could be a 2x2 Hill.'));
    }
  }

  const seen = new Set();
  return out
    .filter((g) => (seen.has(g.cipherId) ? false : seen.add(g.cipherId)))
    .sort((a, b) => b.confidence - a.confidence);
}
