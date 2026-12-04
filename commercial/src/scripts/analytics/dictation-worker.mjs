import { env, pipeline } from './transformers.min.js';

// Executable dependencies are served by Backoffice. Only public, immutable model files come from the Hub.
env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = new URL('./', import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;
let transcriber;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      transcriber = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        revision: '5332fcc35e32a33b86612b9a57a89be7906102b1', dtype: 'q8', device: 'wasm',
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
