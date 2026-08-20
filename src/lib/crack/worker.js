/**
 * Cracking runs on a worker thread. The annealers happily burn several seconds
 * of CPU, and the main thread has a progress bar to keep moving.
 */
import { crack, autoCrack } from './index.js';
import { setCustomCiphers } from '../ciphers/index.js';
import { compile } from '../forge.js';

self.onmessage = async (event) => {
  const { id, action, text, cipherId, options = {}, custom = [] } = event.data || {};
  // The worker has its own module registry, so forged ciphers have to be
  // rebuilt here before a stage can reference one.
  setCustomCiphers(custom.map(compile));
  const post = (payload) => self.postMessage({ id, ...payload });

  try {
    if (action === 'auto') {
      const result = await autoCrack(text, {
        ...options,
        onProgress: (p) => post({ type: 'progress', progress: p }),
        onCandidate: (c) => post({ type: 'candidate', candidate: c }),
      });
      post({ type: 'done', result });
    } else {
      const result = await crack(cipherId, text, options, (fraction) =>
        post({ type: 'progress', progress: { stage: cipherId, fraction } }),
      );
      post({ type: 'done', result });
    }
  } catch (err) {
    post({ type: 'error', message: err?.message || String(err) });
  }
};
