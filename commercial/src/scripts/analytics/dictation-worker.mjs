import { env, pipeline } from './transformers.min.js';

const revision = '64da57285918e20ea79ea5c88eed7197933abaa8';
// Executable dependencies are served by Backoffice. Only public, immutable model files come from the Hub.
env.allowLocalModels = false;
// Transformers.js 4 discovers the pipeline's files before forwarding the revision option.
env.remotePathTemplate = `{model}/resolve/${revision}/`;
env.useWasmCache = false; // Load the same-origin module directly instead of importing it from a blob URL.
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL('./ort-wasm-simd-threaded.mjs', import.meta.url).href,
  wasm: new URL('./ort-wasm-simd-threaded.wasm', import.meta.url).href,
};
env.backends.onnx.wasm.numThreads = 1;
let transcriber;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      transcriber = await pipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
        revision, dtype: 'q8', device: 'wasm',
      });
      self.postMessage({ type: 'ready' });
      return;
    }
    if (data.type !== 'transcribe' || !transcriber) return;
    // Boney records 16-bit, 16 kHz, mono PCM with a 44-byte WAV header.
    const samples = new Int16Array(data.wav, 44);
    const signal = Float32Array.from(samples, sample => sample / 32768);
    const result = await transcriber(signal, { language: 'danish', task: 'transcribe', max_new_tokens: 96, do_sample: false });
    const text = result.text.trim();
    self.postMessage({ type: 'transcript', text: text.slice(0, 500), truncated: text.length > 500, id: data.id });
  } catch {
    self.postMessage({ type: 'error', id: data.id });
  }
};
