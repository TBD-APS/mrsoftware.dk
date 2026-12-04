import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { DictationControl } from '@mr-software/voice/react';
import workletUrl from '@mr-software/voice/worklet?url&no-inline';
import '@mr-software/voice/styles.css';

export function mountAnalyticsVoice({ container, scope, onText }) {
  const button = container.querySelector('[data-start-voice]');
  const message = container.querySelector('[data-voice-message]');
  const target = container.querySelector('[data-microphone]');
  let worker, root, loadingTimer;
  let id = 0;
  const stop = () => {
    clearTimeout(loadingTimer);
    root?.unmount(); root = null;
    worker?.terminate(); worker = null;
    button.disabled = false; button.hidden = false;
  };
  const failed = () => { stop(); message.textContent = 'Talemodellen kunne ikke starte. Prøv igen, eller skriv spørgsmålet.'; };
  const transcribe = async (audio, signal) => {
    const wav = await audio.arrayBuffer();
    signal.throwIfAborted();
    const active = worker;
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        active.removeEventListener('message', receive);
        active.removeEventListener('error', unavailable);
        signal.removeEventListener('abort', abort);
      };
      function abort() { cleanup(); reject(signal.reason); }
      function unavailable() { cleanup(); reject(new Error('Transcription failed')); }
      function receive({ data }) {
        if (data.id !== requestId) return;
        cleanup();
        if (data.type === 'transcript' && data.text) resolve({ text: data.text, truncated: data.truncated });
        else reject(new Error('No transcript'));
      }
      active.addEventListener('message', receive);
      active.addEventListener('error', unavailable, { once: true });
      signal.addEventListener('abort', abort, { once: true });
      active.postMessage({ type: 'transcribe', id: requestId, wav }, [wav]);
    });
  };
  const start = () => {
    if (worker) return;
    button.disabled = true;
    message.textContent = 'Henter og åbner talemodellen på denne enhed …';
    try {
      worker = new Worker('/backoffice/analytics-runtime/dictation-worker.mjs', { type: 'module' });
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (data.type === 'error' && !data.id) { failed(); return; }
        if (data.type !== 'ready') return;
        clearTimeout(loadingTimer);
        button.hidden = true;
        message.textContent = 'Diktér spørgsmålet, ret teksten, og vælg Spørg.';
        root = createRoot(target);
        root.render(createElement(DictationControl, {
          scopeKey: scope, workletUrl, languageLabel: 'dansk', checkAvailability: async () => ({ enabled: true }),
          transcribe, onText, describeError: () => 'Talen kunne ikke læses. Prøv igen, eller skriv spørgsmålet.',
        }));
      };
      loadingTimer = setTimeout(failed, 180000);
      worker.postMessage({ type: 'load' });
    } catch { failed(); }
  };
  button.addEventListener('click', start);
  return () => { button.removeEventListener('click', start); stop(); message.textContent = ''; };
}
