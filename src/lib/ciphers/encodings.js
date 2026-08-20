/**
 * Encodings are not ciphers — they keep no secret — but a workbench needs
 * them, because real puzzles layer them over ciphers and the cracker has to
 * recognise and peel them off before anything else can work.
 */
import { ALPHABET, bytesToHex, hexToBytes, textToBytes, bytesToText, bytesToBase64, base64ToBytes } from '../support.js';

const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
  5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-',
  ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.',
  '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.',
  '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.',
  '$': '...-..-', '@': '.--.-.',
};
const MORSE_REVERSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

export const morse = {
  id: 'morse',
  name: 'Morse code',
  aka: ['International Morse'],
  category: 'Encoding',
  era: 'Classical',
  year: '1844',
  inventor: 'Samuel Morse and Alfred Vail',
  strength: 'broken',
  summary: 'Letters as dots and dashes, sized by how often English uses them.',
  detail:
    'Vail set the code lengths by counting type in a printer\'s case, which is why E is a single dot. It is a transmission code, not a cipher, but it hides text well enough to be a favourite puzzle layer — and its variable length makes it a genuine obstacle when the separators are stripped.',
  keys: [
    { name: 'dot', label: 'Dot', type: 'text', default: '.' },
    { name: 'dash', label: 'Dash', type: 'text', default: '-' },
    { name: 'sep', label: 'Letter separator', type: 'text', default: ' ' },
    { name: 'wordSep', label: 'Word separator', type: 'text', default: ' / ' },
  ],
  sample: 'SOS FROM THE SHIP',
  encode: (text, k) => {
    const dot = k.dot || '.';
    const dash = k.dash || '-';
    return (text || '')
      .toUpperCase()
      .split(/\s+/)
      .filter(Boolean)
      .map((word) =>
        [...word]
          .map((ch) => MORSE[ch])
          .filter(Boolean)
          .map((code) => code.replace(/\./g, dot).replace(/-/g, dash))
          .join(k.sep ?? ' '),
      )
      .join(k.wordSep ?? ' / ');
  },
  decode: (text, k) => {
    const dot = k.dot || '.';
    const dash = k.dash || '-';
    const wordSep = (k.wordSep ?? ' / ').trim() || '/';
    return (text || '')
      .split(new RegExp(`\\s*${escapeRe(wordSep)}\\s*`))
      .map((word) =>
        word
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((code) => MORSE_REVERSE[code.split(dot).join('.').split(dash).join('-')] || '')
          .join(''),
      )
      .join(' ')
      .trim();
  },
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

export const tapCode = {
  id: 'tap-code',
  name: 'Tap code',
  aka: ['Knock code', 'Smitty code'],
  category: 'Encoding',
  era: 'Modern',
  year: '1960s',
  inventor: 'Prisoners of war',
  strength: 'broken',
  summary: 'Polybius coordinates tapped out on a wall: taps, pause, taps.',
  detail:
    'Carried into the Hanoa Hilton by American POWs in Vietnam, where it let prisoners in isolation hold conversations through cell walls for years. C is tapped as K. Its virtue is that it needs nothing but a knuckle.',
  keys: [{ name: 'mark', label: 'Tap symbol', type: 'text', default: '.' }],
  sample: 'HELLO',
  encode: (text, k) => {
    const mark = k.mark || '.';
    const square = ALPHABET.replace('K', '');
    return (text || '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .replace(/K/g, 'C')
      .split('')
      .map((ch) => {
        const i = square.indexOf(ch);
        if (i < 0) return '';
        return `${mark.repeat(Math.floor(i / 5) + 1)} ${mark.repeat((i % 5) + 1)}`;
      })
      .join('  ');
  },
  decode: (text, k) => {
    const mark = k.mark || '.';
    const square = ALPHABET.replace('K', '');
    const groups = (text || '').trim().split(/\s+/).map((g) => g.split(mark).length - 1).filter((n) => n > 0);
    let out = '';
    for (let i = 0; i + 1 < groups.length; i += 2) out += square[(groups[i] - 1) * 5 + groups[i + 1] - 1] || '?';
    return out;
  },
};

const NATO = ['Alfa','Bravo','Charlie','Delta','Echo','Foxtrot','Golf','Hotel','India','Juliett','Kilo','Lima','Mike','November','Oscar','Papa','Quebec','Romeo','Sierra','Tango','Uniform','Victor','Whiskey','Xray','Yankee','Zulu'];

export const nato = {
  id: 'nato',
  name: 'NATO phonetic',
  aka: ['ICAO spelling alphabet'],
  category: 'Encoding',
  era: 'Modern',
  year: '1956',
  inventor: 'ICAO / NATO',
  strength: 'broken',
  summary: 'Spells each letter as an unmistakable word.',
  detail:
    'Chosen by listening tests across English, French and Spanish speakers so no two words sound alike over a bad radio link. It is a clarity code, included here because it turns up constantly as a puzzle layer.',
  keys: [],
  sample: 'CIPHER',
  encode: (text) =>
    (text || '')
      .toUpperCase()
      .split('')
      .map((ch) => (ch >= 'A' && ch <= 'Z' ? NATO[ch.charCodeAt(0) - 65] : ch))
      .join(' '),
  decode: (text) =>
    (text || '')
      .split(/\s+/)
      .map((word) => {
        const i = NATO.findIndex((n) => n.toUpperCase() === word.toUpperCase());
        return i < 0 ? word : ALPHABET[i];
      })
      .join(''),
};

const BRAILLE = '⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵';

export const braille = {
  id: 'braille',
  name: 'Braille',
  aka: ['Grade 1 Braille'],
  category: 'Encoding',
  era: 'Classical',
  year: '1824',
  inventor: 'Louis Braille',
  strength: 'broken',
  summary: 'Letters as six-dot cells, rendered here as Unicode Braille patterns.',
  detail:
    'Braille adapted Charles Barbier\'s military night writing — a code for reading messages in the dark without a lamp — into a six-dot system a fingertip can take in at once. Grade 1 maps one cell to one letter.',
  keys: [],
  sample: 'READ BY TOUCH',
  encode: (text) =>
    (text || '')
      .toUpperCase()
      .split('')
      .map((ch) => (ch >= 'A' && ch <= 'Z' ? BRAILLE[ch.charCodeAt(0) - 65] : ch))
      .join(''),
  decode: (text) =>
    (text || '')
      .split('')
      .map((ch) => {
        const i = BRAILLE.indexOf(ch);
        return i < 0 ? ch : ALPHABET[i];
      })
      .join(''),
};

export const rot47 = {
  id: 'rot47',
  name: 'ROT47',
  aka: [],
  category: 'Encoding',
  era: 'Modern',
  year: '1990s',
  inventor: 'Unknown',
  strength: 'broken',
  summary: 'Rotates the 94 printable ASCII characters, punctuation and digits included.',
  detail:
    'Where ROT13 leaves numbers and symbols untouched, ROT47 scrambles everything from ! to ~. Like ROT13 it is its own inverse at the default rotation of 47.',
  keys: [{ name: 'shift', label: 'Rotation', type: 'number', default: 47, min: 1, max: 93 }],
  sample: 'Cipherworks v1.0 (2026)',
  encode: (text, k) => rot47Run(text, Number(k.shift) || 47),
  decode: (text, k) => rot47Run(text, 94 - ((Number(k.shift) || 47) % 94)),
};

const rot47Run = (text, shift) =>
  (text || '')
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 33 && code <= 126 ? String.fromCharCode(33 + ((code - 33 + shift) % 94)) : ch;
    })
    .join('');

const radix = (id, name, base, pad, year, detail) => ({
  id,
  name,
  aka: [],
  category: 'Encoding',
  era: 'Modern',
  year,
  inventor: 'Computing convention',
  strength: 'broken',
  summary: `Each byte written in base ${base}.`,
  detail,
  keys: [{ name: 'sep', label: 'Separator', type: 'text', default: ' ' }],
  sample: 'Bytes on the wire',
  encode: (text, k) => [...textToBytes(text)].map((b) => b.toString(base).padStart(pad, '0')).join(k.sep ?? ' '),
  decode: (text, k) => {
    const sep = k.sep ?? ' ';
    const tokens = sep === ''
      ? (text || '').replace(/\s/g, '').match(new RegExp(`.{1,${pad}}`, 'g')) || []
      : (text || '').split(/[\s,]+/).filter(Boolean);
    return bytesToText(tokens.map((t) => parseInt(t, base)).filter((n) => !Number.isNaN(n)));
  },
});

export const binary = radix('binary', 'Binary', 2, 8, '1940s', 'Eight bits per byte, the substrate everything else in this list eventually rides on.');
export const octal = radix('octal', 'Octal', 8, 3, '1950s', 'Base 8, a natural fit for machines with 12-, 24- or 36-bit words, and still the notation for Unix file permissions.');
export const decimalBytes = radix('decimal', 'Decimal bytes', 10, 3, '1960s', 'Byte values written in plain decimal — the form ASCII tables are usually printed in.');

export const hex = {
  id: 'hex',
  name: 'Hexadecimal',
  aka: ['Base16'],
  category: 'Encoding',
  era: 'Modern',
  year: '1950s',
  inventor: 'Computing convention',
  strength: 'broken',
  summary: 'Two hex digits per byte.',
  detail:
    'Base 16 lines up exactly with four bits, so a byte is always two characters and nibble boundaries stay visible. It is the default way binary keys and ciphertexts are written down.',
  keys: [{ name: 'sep', label: 'Separator', type: 'text', default: '' }],
  sample: 'Hex me',
  encode: (text, k) => {
    const h = bytesToHex(textToBytes(text));
    const sep = k.sep ?? '';
    return sep ? (h.match(/../g) || []).join(sep) : h;
  },
  decode: (text) => bytesToText(hexToBytes(text)),
};

export const base64 = {
  id: 'base64',
  name: 'Base64',
  aka: ['RFC 4648'],
  category: 'Encoding',
  era: 'Modern',
  year: '1987',
  inventor: 'MIME / PEM standards',
  strength: 'broken',
  summary: 'Packs three bytes into four printable characters.',
  detail:
    'Built so binary data survives systems that only pass text, such as early email. The trailing = padding and the 4/3 length ratio make it instantly recognisable, which is why the identifier scores it first.',
  keys: [{ name: 'urlSafe', label: 'URL-safe alphabet', type: 'toggle', default: false, help: 'Use - and _ instead of + and /.' }],
  sample: 'Encoded for transport',
  encode: (text, k) => {
    const b64 = bytesToBase64(textToBytes(text));
    return k.urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
  },
  decode: (text, k) => {
    let s = (text || '').trim();
    if (k.urlSafe) s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return bytesToText(base64ToBytes(s));
  },
};

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const base32 = {
  id: 'base32',
  name: 'Base32',
  aka: ['RFC 4648 base32'],
  category: 'Encoding',
  era: 'Modern',
  year: '2003',
  inventor: 'RFC 4648',
  strength: 'broken',
  summary: 'Five bytes into eight characters, using only capitals and digits 2-7.',
  detail:
    'Case-insensitive and free of easily confused characters, which is why it carries TOTP secrets and onion addresses — things humans have to read aloud or type from a screen.',
  keys: [],
  sample: 'Case insensitive',
  encode: (text) => {
    const bytes = textToBytes(text);
    let bits = '';
    for (const b of bytes) bits += b.toString(2).padStart(8, '0');
    let out = '';
    for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
    while (out.length % 8) out += '=';
    return out;
  },
  decode: (text) => {
    const clean = (text || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = '';
    for (const ch of clean) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
    return bytesToText(bytes);
  },
};

export const base85 = {
  id: 'base85',
  name: 'Ascii85',
  aka: ['Base85', 'btoa encoding'],
  category: 'Encoding',
  era: 'Modern',
  year: '1985',
  inventor: 'Paul Rutter',
  strength: 'broken',
  summary: 'Four bytes into five characters — denser than Base64.',
  detail:
    'Encodes each 32-bit group as five base-85 digits, giving a 25% expansion instead of Base64\'s 33%. PostScript and PDF use it for embedded binary streams.',
  keys: [],
  sample: 'Denser than base64',
  encode: (text) => {
    const bytes = textToBytes(text);
    let out = '';
    for (let i = 0; i < bytes.length; i += 4) {
      const slice = [...bytes.slice(i, i + 4)];
      const padding = 4 - slice.length;
      while (slice.length < 4) slice.push(0);
      let value = ((slice[0] * 256 + slice[1]) * 256 + slice[2]) * 256 + slice[3];
      const chars = new Array(5);
      for (let j = 4; j >= 0; j--) {
        chars[j] = String.fromCharCode(33 + (value % 85));
        value = Math.floor(value / 85);
      }
      out += chars.join('').slice(0, 5 - padding);
    }
    return out;
  },
  decode: (text) => {
    const clean = (text || '').replace(/\s|^<~|~>$/g, '');
    const bytes = [];
    for (let i = 0; i < clean.length; i += 5) {
      const slice = clean.slice(i, i + 5);
      const padding = 5 - slice.length;
      const padded = slice + 'u'.repeat(padding);
      let value = 0;
      for (const ch of padded) value = value * 85 + (ch.charCodeAt(0) - 33);
      const group = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
      bytes.push(...group.slice(0, 4 - padding));
    }
    return bytesToText(bytes);
  },
};

export const urlEncoding = {
  id: 'url',
  name: 'Percent encoding',
  aka: ['URL encoding'],
  category: 'Encoding',
  era: 'Modern',
  year: '1994',
  inventor: 'RFC 1738',
  strength: 'broken',
  summary: 'Escapes reserved characters as %XX.',
  detail:
    'Defined so arbitrary bytes can travel inside a URL. Useful in the workbench as a final wrapper when a ciphertext has to survive a query string.',
  keys: [],
  sample: 'a b&c=d',
  encode: (text) => encodeURIComponent(text || ''),
  decode: (text) => {
    try {
      return decodeURIComponent(text || '');
    } catch {
      throw new Error('Input is not valid percent-encoded text.');
    }
  },
};

export default [morse, tapCode, nato, braille, rot47, binary, octal, decimalBytes, hex, base64, base32, base85, urlEncoding];
