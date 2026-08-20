/**
 * The Forge: user-defined ciphers.
 *
 * A custom cipher is a pipeline of stages, and each stage is any cipher already
 * on the shelf. Encoding runs the stages in order; decoding runs their inverses
 * in reverse. That is the whole model, and it is enough to build the historical
 * composites — ADFGVX is a fractionating substitution followed by a columnar
 * transposition, and you can rebuild it here from those two parts.
 *
 * Stage key values may reference a parameter the custom cipher exposes, written
 * as `$name`, so one keyword can drive several stages.
 */
import { findCipher, BUILT_IN, defaultKeys } from './ciphers/index.js';
import { uid } from './support.js';

export const TEMPLATES = [
  {
    id: 'blank',
    name: 'Blank',
    description: 'Start from nothing and add stages yourself.',
    build: () => ({ params: [], stages: [] }),
  },
  {
    id: 'substitute-then-transpose',
    name: 'Substitute, then transpose',
    description:
      'The classic two-layer construction: hide which letter is which, then hide where it was. Each layer defeats the attack that beats the other.',
    build: () => ({
      params: [
        { name: 'keyword', label: 'Substitution keyword', type: 'text', default: 'MERCURY' },
        { name: 'route', label: 'Transposition keyword', type: 'text', default: 'ZEBRAS' },
      ],
      stages: [
        { cipherId: 'keyword', keys: { keyword: '$keyword' } },
        { cipherId: 'columnar', keys: { key: '$route', pad: false } },
      ],
    }),
  },
  {
    id: 'vigenere-fence',
    name: 'Vigenère over a rail fence',
    description: 'A repeating key first, then a zigzag — the period survives, but Kasiski no longer finds it in the right places.',
    build: () => ({
      params: [
        { name: 'key', label: 'Vigenère key', type: 'text', default: 'ORCHID' },
        { name: 'rails', label: 'Rails', type: 'number', default: 4 },
      ],
      stages: [
        { cipherId: 'vigenere', keys: { key: '$key' } },
        { cipherId: 'rail-fence', keys: { rails: '$rails', offset: 0 } },
      ],
    }),
  },
  {
    id: 'fractionate',
    name: 'Fractionate and scramble',
    description: 'Rebuild the shape of ADFGVX: split every letter into coordinates, then transpose the coordinate stream.',
    build: () => ({
      params: [
        { name: 'square', label: 'Square keyword', type: 'text', default: 'PRIVACY' },
        { name: 'route', label: 'Transposition keyword', type: 'text', default: 'GERMAN' },
      ],
      stages: [
        { cipherId: 'polybius', keys: { keyword: '$square', labels: 'ADFGX' } },
        { cipherId: 'columnar', keys: { key: '$route', pad: false } },
      ],
    }),
  },
  {
    id: 'layered-modern',
    name: 'Classical under modern',
    description: 'Run a classical cipher, then wrap the result in a modern stream cipher so the classical layer never faces an analyst.',
    build: () => ({
      params: [
        { name: 'classicKey', label: 'Playfair keyword', type: 'text', default: 'LANTERN' },
        { name: 'streamKey', label: 'Stream key', type: 'text', default: 'correct horse battery staple' },
      ],
      stages: [
        { cipherId: 'playfair', keys: { keyword: '$classicKey', omit: 'J', filler: 'X' } },
        { cipherId: 'chacha20', keys: { key: '$streamKey', keyHex: false, nonce: '000000000000000000000000', counter: 1, output: 'base64' } },
      ],
    }),
  },
];

/** The ciphers that can be used as pipeline stages, grouped for the picker. */
export const stageOptions = () =>
  BUILT_IN.filter((c) => !c.oneWay).map((c) => ({ id: c.id, name: c.name, category: c.category }));

export function newCustom(templateId = 'blank') {
  const template = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];
  const { params, stages } = template.build();
  return {
    id: uid('custom'),
    name: template.id === 'blank' ? 'New cipher' : template.name,
    summary: template.description,
    detail: '',
    params,
    stages,
    sample: 'ATTACK AT DAWN',
    created: new Date().toISOString(),
  };
}

/** Substitutes `$param` references in a stage's key values. */
function resolveKeys(stage, params, values) {
  const cipher = findCipher(stage.cipherId);
  const out = { ...defaultKeys(cipher), ...(stage.keys || {}) };
  for (const [name, value] of Object.entries(out)) {
    if (typeof value === 'string' && value.startsWith('$')) {
      const paramName = value.slice(1);
      const spec = params.find((p) => p.name === paramName);
      out[name] = values?.[paramName] ?? spec?.default ?? '';
    }
  }
  return out;
}

/**
 * Turns a custom definition into a cipher object the rest of the app can use
 * exactly like a built-in one.
 */
export function compile(def) {
  const params = def.params || [];
  const stages = (def.stages || []).map((stage) => ({ ...stage, cipher: findCipher(stage.cipherId) }));
  const missing = stages.filter((s) => !s.cipher).map((s) => s.cipherId);

  const runStages = async (text, values, direction) => {
    if (missing.length) throw new Error(`Unknown stage cipher: ${missing.join(', ')}.`);
    if (!stages.length) throw new Error('This cipher has no stages yet — add at least one in the Forge.');
    const ordered = direction === 'decode' ? [...stages].reverse() : stages;
    let current = text;
    for (const stage of ordered) {
      const keys = resolveKeys(stage, params, values);
      const problem = stage.cipher.validate?.(keys);
      if (problem) throw new Error(`${stage.cipher.name}: ${problem}`);
      const fn = direction === 'decode' ? stage.cipher.decode : stage.cipher.encode;
      current = await fn(current ?? '', keys, {});
    }
    return current;
  };

  return {
    id: def.id,
    name: def.name || 'Untitled cipher',
    aka: [],
    category: 'Custom',
    era: 'Forged',
    year: (def.created || '').slice(0, 10),
    inventor: 'You',
    strength: 'weak',
    custom: true,
    definition: def,
    summary: def.summary || `${stages.length} stage${stages.length === 1 ? '' : 's'}: ${stages.map((s) => s.cipher?.name || s.cipherId).join(' → ')}`,
    detail:
      def.detail ||
      `A forged cipher. Encoding runs ${stages.map((s) => s.cipher?.name || s.cipherId).join(', then ')}; decoding reverses that order. A composite is only as strong as what an analyst can peel off one layer at a time — stages that hide different things (which letter, and where it sits) work better together than two of the same kind.`,
    keys: params.map((p) => ({ ...p })),
    sample: def.sample || 'ATTACK AT DAWN',
    async: true,
    encode: (text, keys) => runStages(text, keys, 'encode'),
    decode: (text, keys) => runStages(text, keys, 'decode'),
  };
}

/** Round-trips the sample text so the Forge can show a pass/fail badge. */
export async function selfTest(def) {
  const cipher = compile(def);
  const values = {};
  for (const p of def.params || []) values[p.name] = p.default;
  const sample = def.sample || 'ATTACK AT DAWN';
  try {
    const encoded = await cipher.encode(sample, values);
    const decoded = await cipher.decode(encoded, values);
    const normalise = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const lossless = normalise(decoded) === normalise(sample);
    return {
      ok: true,
      lossless,
      encoded,
      decoded,
      note: lossless
        ? 'Round-trips cleanly.'
        : 'Runs, but does not round-trip exactly — a stage is dropping or padding characters.',
    };
  } catch (err) {
    return { ok: false, lossless: false, note: err.message };
  }
}
