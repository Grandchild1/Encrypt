/**
 * Main-thread handle on the cracking worker.
 *
 * Falls back to running in-process when workers are unavailable (server-side
 * rendering, tests), so callers never have to branch on it.
 */
import { crack as crackDirect, autoCrack as autoDirect } from './index.js';

let worker = null;
let sequence = 0;
const pending = new Map();

function ensureWorker() {
  if (worker || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => {
      const { id, type, ...rest } = event.data || {};
      const handlers = pending.get(id);
      if (!handlers) return;
      if (type === 'progress') handlers.onProgress?.(rest.progress);
      else if (type === 'candidate') handlers.onCandidate?.(rest.candidate);
      else if (type === 'done') {
        pending.delete(id);
        handlers.resolve(rest.result);
      } else if (type === 'error') {
        pending.delete(id);
        handlers.reject(new Error(rest.message));
      }
    };
    worker.onerror = (event) => {
      for (const [, handlers] of pending) handlers.reject(new Error(event.message || 'Worker failed.'));
      pending.clear();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** Abandons the current worker, which is the only way to stop an annealer. */
export function cancelAll() {
  if (!worker) return;
  worker.terminate();
  for (const [, handlers] of pending) handlers.reject(new Error('cancelled'));
  pending.clear();
  worker = null;
}

function dispatch(message, { onProgress, onCandidate } = {}) {
  const w = ensureWorker();
  if (!w) {
    return message.action === 'auto'
      ? autoDirect(message.text, { ...message.options, onProgress, onCandidate })
      : crackDirect(message.cipherId, message.text, message.options, (f) => onProgress?.({ fraction: f }));
  }
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress, onCandidate });
    w.postMessage({ id, ...message });
  });
}

export const autoCrack = (text, custom, handlers, options = {}) =>
  dispatch({ action: 'auto', text, custom, options }, handlers);

export const crack = (cipherId, text, custom, handlers, options = {}) =>
  dispatch({ action: 'one', cipherId, text, custom, options }, handlers);
