/**
 * Transposition ciphers keep every letter and rearrange the order. The
 * giveaway is that the letter frequencies stay perfectly English while the
 * text reads as gibberish — exactly the signature the identifier looks for.
 */
import { onlyLetters, keyOrder } from '../support.js';

export const reverse = {
  id: 'reverse',
  name: 'Reverse',
  aka: ['Backwards writing'],
  category: 'Transposition',
  era: 'Ancient',
  year: 'Antiquity',
  inventor: 'Folk cipher',
  strength: 'broken',
  summary: 'Writes the message backwards.',
  detail:
    'The simplest possible transposition, and a favourite of Leonardo da Vinci, whose notebooks are written in mirror script. It is a fixed permutation with no key, so it is only ever a component in something larger.',
  keys: [],
  sample: 'READ THIS BACKWARDS',
  encode: (text) => [...(text || '')].reverse().join(''),
  decode: (text) => [...(text || '')].reverse().join(''),
};

export const railFence = {
  id: 'rail-fence',
  name: 'Rail fence',
  aka: ['Zigzag cipher'],
  category: 'Transposition',
  era: 'Classical',
  year: '19th century',
  inventor: 'Unknown',
  strength: 'broken',
  summary: 'Writes the text in a zigzag across n rails and reads the rails off in turn.',
  detail:
    'Used by both sides in the American Civil War for short field messages. With only a handful of plausible rail counts and an offset, exhaustive search over the key space takes microseconds.',
  keys: [
    { name: 'rails', label: 'Rails', type: 'number', default: 3, min: 2, max: 20 },
    { name: 'offset', label: 'Starting offset', type: 'number', default: 0, min: 0, max: 40, help: 'Start partway down the zigzag.' },
  ],
  sample: 'WE ARE DISCOVERED FLEE AT ONCE',
  encode: (text, k) => {
    const letters = onlyLetters(text);
    const pattern = railPattern(letters.length, k);
    const rails = Array.from({ length: railCount(k) }, () => '');
    letters.split('').forEach((ch, i) => {
      rails[pattern[i]] += ch;
    });
    return rails.join('');
  },
  decode: (text, k) => {
    const letters = onlyLetters(text);
    const pattern = railPattern(letters.length, k);
    const counts = new Array(railCount(k)).fill(0);
    for (const r of pattern) counts[r]++;
    const rails = [];
    let pos = 0;
    for (const c of counts) {
      rails.push(letters.slice(pos, pos + c));
      pos += c;
    }
    const cursors = new Array(rails.length).fill(0);
    return pattern.map((r) => rails[r][cursors[r]++]).join('');
  },
};

const railCount = (k) => Math.max(2, Math.min(40, Number(k.rails) || 2));

function railPattern(length, k) {
  const rails = railCount(k);
  const cycle = 2 * rails - 2;
  const offset = Math.max(0, Number(k.offset) || 0);
  const out = [];
  for (let i = 0; i < length; i++) {
    const pos = (i + offset) % cycle;
    out.push(pos < rails ? pos : cycle - pos);
  }
  return out;
}

export const columnar = {
  id: 'columnar',
  name: 'Columnar transposition',
  aka: ['Keyword transposition'],
  category: 'Transposition',
  era: 'Classical',
  year: '19th century',
  inventor: 'Unknown',
  strength: 'weak',
  summary: 'Writes the text in rows under a keyword, then reads the columns in key order.',
  detail:
    'The workhorse transposition of the 19th and 20th centuries. Applied twice with different keywords (double transposition) it was strong enough that the Allies used it for field traffic well into the Second World War. Solvable by anagramming columns and scoring the result with n-gram statistics.',
  keys: [
    { name: 'key', label: 'Keyword', type: 'text', default: 'ZEBRAS' },
    { name: 'pad', label: 'Pad incomplete rows', type: 'toggle', default: false, help: 'Fill the last row with X so all columns are equal.' },
  ],
  sample: 'WE ARE DISCOVERED FLEE AT ONCE',
  encode: (text, k) => columnarEncode(onlyLetters(text), k.key, k.pad),
  decode: (text, k) => columnarDecode(onlyLetters(text), k.key),
};

export function columnarEncode(letters, key, pad = false) {
  const order = keyOrder(key);
  const width = order.length;
  if (!width) throw new Error('Columnar transposition needs a keyword.');
  let body = letters;
  if (pad) while (body.length % width) body += 'X';
  const columns = Array.from({ length: width }, () => '');
  [...body].forEach((ch, i) => {
    columns[i % width] += ch;
  });
  return order.map((i) => columns[i]).join('');
}

export function columnarDecode(letters, key) {
  const order = keyOrder(key);
  const width = order.length;
  if (!width) throw new Error('Columnar transposition needs a keyword.');
  const lengths = new Array(width).fill(0);
  for (let i = 0; i < letters.length; i++) lengths[i % width]++;
  const columns = new Array(width);
  let pos = 0;
  for (const i of order) {
    columns[i] = letters.slice(pos, pos + lengths[i]);
    pos += lengths[i];
  }
  const rows = Math.ceil(letters.length / width);
  let out = '';
  for (let r = 0; r < rows; r++) for (let c = 0; c < width; c++) if (columns[c][r]) out += columns[c][r];
  return out;
}

export const doubleColumnar = {
  id: 'double-columnar',
  name: 'Double columnar',
  aka: ['Double transposition'],
  category: 'Transposition',
  era: 'Modern',
  year: 'WWI-WWII',
  inventor: 'Military practice',
  strength: 'moderate',
  summary: 'Columnar transposition applied twice with two different keywords.',
  detail:
    'Two passes destroy the neat column structure a single pass leaves behind, and for decades this was the standard hand cipher for agents and field units. It is breakable with multiple messages of the same length, which is why operators were drilled never to send them.',
  keys: [
    { name: 'key1', label: 'First keyword', type: 'text', default: 'ZEBRAS' },
    { name: 'key2', label: 'Second keyword', type: 'text', default: 'STRIPE' },
  ],
  sample: 'WE ARE DISCOVERED FLEE AT ONCE',
  encode: (text, k) => columnarEncode(columnarEncode(onlyLetters(text), k.key1), k.key2),
  decode: (text, k) => columnarDecode(columnarDecode(onlyLetters(text), k.key2), k.key1),
};

export const myszkowski = {
  id: 'myszkowski',
  name: 'Myszkowski',
  aka: ['Repeated-key transposition'],
  category: 'Transposition',
  era: 'Modern',
  year: '1902',
  inventor: 'Émile Victor Théodore Myszkowski',
  strength: 'weak',
  summary: 'Columnar transposition where repeated key letters share a rank and interleave.',
  detail:
    'Columns whose key letters are equal are read off together, left to right, row by row. The repeated letters mix the columns instead of ordering them, which breaks the clean column boundaries a solver would otherwise exploit.',
  keys: [{ name: 'key', label: 'Keyword', type: 'text', default: 'TOMATO', help: 'Repeated letters are the point.' }],
  sample: 'WE ARE DISCOVERED FLEE AT ONCE',
  encode: (text, k) => {
    const letters = onlyLetters(text);
    const key = (k.key || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!key) throw new Error('Myszkowski needs a keyword.');
    const width = key.length;
    const ranks = myszkowskiRanks(key);
    const rows = Math.ceil(letters.length / width);
    let out = '';
    for (const rank of [...new Set([...ranks].sort((a, b) => a - b))]) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < width; c++) {
          if (ranks[c] === rank && letters[r * width + c]) out += letters[r * width + c];
        }
      }
    }
    return out;
  },
  decode: (text, k) => {
    const letters = onlyLetters(text);
    const key = (k.key || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!key) throw new Error('Myszkowski needs a keyword.');
    const width = key.length;
    const ranks = myszkowskiRanks(key);
    const rows = Math.ceil(letters.length / width);
    const grid = new Array(rows * width).fill('');
    let pos = 0;
    for (const rank of [...new Set([...ranks].sort((a, b) => a - b))]) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < width; c++) {
          const cell = r * width + c;
          if (ranks[c] === rank && cell < letters.length) grid[cell] = letters[pos++] || '';
        }
      }
    }
    return grid.join('');
  },
};

function myszkowskiRanks(key) {
  const unique = [...new Set([...key])].sort();
  return [...key].map((ch) => unique.indexOf(ch));
}

export const scytale = {
  id: 'scytale',
  name: 'Scytale',
  aka: ['Spartan staff'],
  category: 'Transposition',
  era: 'Ancient',
  year: 'c. 700 BC',
  inventor: 'Spartan military',
  strength: 'broken',
  summary: 'A strip wound round a rod of a given diameter; the key is the number of turns.',
  detail:
    'Plutarch describes Spartan generals carrying matched rods so a courier could wear the strip as a belt. Mathematically it is a plain rectangular transposition, and the key space is the length of the message.',
  keys: [{ name: 'diameter', label: 'Diameter (letters per turn)', type: 'number', default: 4, min: 2, max: 40 }],
  sample: 'IAMHURTVERYBADLYHELP',
  encode: (text, k) => {
    const letters = onlyLetters(text);
    const d = Math.max(2, Number(k.diameter) || 2);
    let out = '';
    for (let start = 0; start < d; start++) for (let i = start; i < letters.length; i += d) out += letters[i];
    return out;
  },
  decode: (text, k) => {
    const letters = onlyLetters(text);
    const d = Math.max(2, Number(k.diameter) || 2);
    const rows = Math.ceil(letters.length / d);
    const lengths = new Array(d).fill(0);
    for (let i = 0; i < letters.length; i++) lengths[i % d]++;
    const strips = [];
    let pos = 0;
    for (const len of lengths) {
      strips.push(letters.slice(pos, pos + len));
      pos += len;
    }
    let out = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < d; c++) if (strips[c][r]) out += strips[c][r];
    return out;
  },
};

export const route = {
  id: 'route',
  name: 'Route transposition',
  aka: ['Spiral cipher'],
  category: 'Transposition',
  era: 'Classical',
  year: '19th century',
  inventor: 'Unknown',
  strength: 'weak',
  summary: 'Fills a grid row by row and reads it out along a geometric route.',
  detail:
    'The Union Army used elaborate route ciphers throughout the American Civil War, often on whole words rather than letters. The key is the grid width plus the route: an inward spiral, a boustrophedon snake, or a column sweep.',
  keys: [
    { name: 'width', label: 'Grid width', type: 'number', default: 5, min: 2, max: 30 },
    { name: 'route', label: 'Route', type: 'select', default: 'spiral', options: [ { value: 'spiral', label: 'Inward spiral (clockwise)' }, { value: 'snake', label: 'Snake (boustrophedon)' }, { value: 'columns', label: 'Down the columns' } ] },
    { name: 'pad', label: 'Padding letter', type: 'text', default: 'X' },
  ],
  sample: 'WE ARE DISCOVERED FLEE AT ONCE',
  encode: (text, k) => {
    const { letters, order } = routeGrid(text, k);
    return order.map((i) => letters[i]).join('');
  },
  decode: (text, k) => {
    const { letters, order } = routeGrid(text, k);
    const out = new Array(letters.length).fill('');
    order.forEach((cell, i) => {
      out[cell] = letters[i];
    });
    return out.join('');
  },
};

function routeGrid(text, k) {
  const width = Math.max(2, Number(k.width) || 2);
  const pad = ((k.pad || 'X').toUpperCase().replace(/[^A-Z]/g, '') || 'X')[0];
  let letters = onlyLetters(text);
  while (letters.length % width) letters += pad;
  const rows = letters.length / width;
  const order = [];
  if (k.route === 'columns') {
    for (let c = 0; c < width; c++) for (let r = 0; r < rows; r++) order.push(r * width + c);
  } else if (k.route === 'snake') {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < width; c++) order.push(r * width + (r % 2 ? width - 1 - c : c));
    }
  } else {
    let top = 0;
    let bottom = rows - 1;
    let left = 0;
    let right = width - 1;
    while (top <= bottom && left <= right) {
      for (let c = left; c <= right; c++) order.push(top * width + c);
      top++;
      for (let r = top; r <= bottom; r++) order.push(r * width + right);
      right--;
      if (top <= bottom) {
        for (let c = right; c >= left; c--) order.push(bottom * width + c);
        bottom--;
      }
      if (left <= right) {
        for (let r = bottom; r >= top; r--) order.push(r * width + left);
        left++;
      }
    }
  }
  return { letters, order };
}

export const caesarBox = {
  id: 'caesar-box',
  name: 'Caesar box',
  aka: ['Square transposition'],
  category: 'Transposition',
  era: 'Ancient',
  year: 'Antiquity',
  inventor: 'Roman practice',
  strength: 'broken',
  summary: 'Writes the message into a square grid and reads it down the columns.',
  detail:
    'A scytale whose diameter is fixed by the message length: the text goes into the smallest square that holds it and comes out column-wise. With no key beyond the length itself, recognising the shape is the whole solution.',
  keys: [],
  sample: 'CAESAR BOX CIPHER TEXT',
  encode: (text) => {
    const letters = onlyLetters(text);
    const { side, rows } = boxShape(letters.length);
    let out = '';
    for (let c = 0; c < side; c++) for (let r = 0; r < rows; r++) if (letters[r * side + c]) out += letters[r * side + c];
    return out;
  },
  decode: (text) => {
    const letters = onlyLetters(text);
    const { side, rows } = boxShape(letters.length);
    const columns = [];
    let pos = 0;
    for (let c = 0; c < side; c++) {
      let len = 0;
      for (let r = 0; r < rows; r++) if (r * side + c < letters.length) len++;
      columns.push(letters.slice(pos, pos + len));
      pos += len;
    }
    let out = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < side; c++) if (columns[c][r]) out += columns[c][r];
    return out;
  },
};

/** The Caesar box grid: the smallest square that holds the message. */
function boxShape(length) {
  const side = Math.max(1, Math.ceil(Math.sqrt(length)));
  return { side, rows: Math.ceil(length / side) };
}

export default [reverse, railFence, columnar, doubleColumnar, myszkowski, scytale, route, caesarBox];
