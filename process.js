/* SPDX-License-Identifier: GPL-2.0-or-later */
importScripts("vendor/rubberband.js", "vendor/mp3-encoder.js");
let lastPercent = -1;
function report(value) {
  const percent = Math.floor(value);
  if (percent !== lastPercent) postMessage({percent});
  lastPercent = percent;
}

async function transpose(input, rate, steps, preserveVoice) {
  if (!steps) return input;
  const response = await fetch("vendor/rubberband.wasm");
  if (!response.ok) throw Error("音频处理组件加载失败，请刷新网页后重试。");
  const api = await rubberband.RubberBandInterface.initialize(await WebAssembly.compile(await response.arrayBuffer()));
  const options = rubberband.RubberBandOption;
  let mode = options.RubberBandOptionEngineFiner | options.RubberBandOptionThreadingNever;
  if (preserveVoice) mode |= options.RubberBandOptionFormantPreserved;
  if (input.length === 2) mode |= options.RubberBandOptionChannelsTogether;
  const state = api.rubberband_new(rate, input.length, mode, 1, 2 ** (steps / 12));
  const block = 4096;
  const frames = input[0].length;
  const out = input.map(() => new Float32Array(frames));
  const table = api.malloc(4 * input.length);
  const pointers = input.map((_, channel) => {
    const ptr = api.malloc(block * 4);
    api.memWritePtr(table + 4 * channel, ptr);
    return ptr;
  });
  let written = 0;
  function drain() {
    let available;
    while ((available = api.rubberband_available(state)) > 0) {
      const count = api.rubberband_retrieve(state, table, Math.min(block, available));
      if (count <= 0) throw Error("处理意外中断，请重新生成。");
      const copy = Math.min(count, frames - written);
      for (let c = 0; c < input.length; c++) out[c].set(api.memReadF32(pointers[c], copy), written);
      written += copy;
    }
  }
  try {
    api.rubberband_set_expected_input_duration(state, frames);
    api.rubberband_set_max_process_size(state, block);
    for (const study of [true, false]) {
      for (let i = 0; i < frames; i += block) {
        const end = Math.min(i + block, frames);
        input.forEach((ch, c) => api.memWrite(pointers[c], ch.subarray(i, end)));
        if (study) api.rubberband_study(state, table, end - i, Number(end === frames));
        else {
          api.rubberband_process(state, table, end - i, Number(end === frames));
          drain();
        }
        report(study ? 10 * end / frames : 10 + 56 * end / frames);
      }
    }
    if (frames - written > block || !written) throw Error("未能生成完整音频，请重试。");
    return out;
  } finally {
    pointers.forEach(ptr => api.free(ptr));
    api.free(table);
    api.rubberband_delete(state);
  }
}

// Estimate the waveform between samples at four phases before choosing a
// single shared gain. A constant gain preserves transients and stereo balance.
function estimatePeak(channels) {
  const taps = 16;
  const filters = [0.25, 0.5, 0.75].map(phase => {
    const kernel = Float64Array.from({length:taps}, (_, k) => {
      const d = k - 7 - phase;
      const sinc = Math.sin(Math.PI * d) / (Math.PI * d);
      return sinc * (0.42 + 0.5 * Math.cos(Math.PI*d/8) + 0.08 * Math.cos(Math.PI*d/4));
    });
    const sum = kernel.reduce((a,b) => a+b);
    return kernel.map(x => x/sum);
  });
  let peak = 0;
  for (const ch of channels) {
    // Padding by a filter length also covers the start and final ringing.
    const padded = new Float32Array(ch.length + 2 * taps);
    padded.set(ch, taps);
    for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
    for (const kernel of filters) {
      for (let i = 1; i <= padded.length-taps; i++) {
        let sample = 0;
        for (let k = 0; k < taps; k++) sample += padded[i+k] * kernel[k];
        peak = Math.max(peak, Math.abs(sample));
      }
    }
  }
  return peak;
}

async function encode(channels, rate, reuseMp3, reuseWav) {
  const n = channels.length;
  const frames = channels[0].length;
  const pcmBytes = frames * n * 3;
  const wav = new Uint8Array(reuseWav ? 44 : 44 + pcmBytes + (pcmBytes % 2));
  const header = new DataView(wav.buffer);
  function tag(pos, str) {
    for (let i = 0; i < str.length; i++) wav[pos+i] = str.charCodeAt(i);
  }
  tag(0, "RIFF"); header.setUint32(4, wav.length - 8, true); tag(8, "WAVE");
  tag(12, "fmt "); header.setUint32(16, 16, true); header.setUint16(20, 1, true);
  header.setUint16(22, n, true); header.setUint32(24, rate, true);
  header.setUint32(28, rate*n*3, true); header.setUint16(32, n*3, true);
  header.setUint16(34, 24, true); tag(36, "data"); header.setUint32(40, pcmBytes, true);
  const peak = estimatePeak(channels);
  const wavGain = 1 / Math.max(1, peak);
  // MP3 reconstruction can overshoot its PCM input. Leave 1 dB for the
  // codec on loud material, keeping quieter recordings at their own level.
  const mp3Gain = 1 / Math.max(1, peak / 10 ** (-1 / 20));
  let offset = 44;
  const mp3 = reuseMp3 ? null : await WasmMediaEncoder.createEncoder("audio/mpeg", "vendor/mp3.wasm");
  if (mp3) {
    const outputSampleRate = rate <= 32000 ? 32000 : rate <= 44100 ? 44100 : 48000;
    mp3.configure({channels:n, sampleRate:rate, outputSampleRate, bitrate:320});
  }
  const chunks = [];
  const blockSize = 8192;
  for (let start = 0; start < frames; start += blockSize) {
    const count = Math.min(blockSize, frames - start);
    const block = channels.map(ch => ch.subarray(start, start + count));
    for (let j = 0; j < count; j++) {
      for (let c = 0; c < n; c++) {
        const sample = block[c][j];
        if (!reuseWav) {
          const pcm = Math.min(8388607, Math.round(sample * wavGain * 8388608));
          wav[offset++] = pcm;
          wav[offset++] = pcm >> 8;
          wav[offset++] = pcm >> 16;
        }
        if (mp3) block[c][j] = sample * mp3Gain;
      }
    }
    if (mp3) chunks.push(mp3.encode(block).slice());
    report(67 + 32 * (start+count) / frames);
  }
  if (mp3) chunks.push(mp3.finalize().slice());
  return {wav:reuseWav ? null : new Blob([wav], {type:"audio/wav"}),mp3:mp3 ? new Blob(chunks, {type:"audio/mpeg"}) : null};
}
onmessage = async ({data}) => {
  try {
    const shifted = await transpose(data.channels, data.rate, data.steps, data.preserveVoice);
    if (data.preview) {
      const clip = shifted.map(channel => channel.subarray(data.trimStart, data.trimEnd));
      const {wav} = await encode(clip, data.rate, true, false);
      postMessage({wav});
    } else {
      postMessage(await encode(shifted, data.rate, data.reuseMp3, data.reuseWav));
    }
  } catch (error) {
    console.error(error);
    postMessage({error:"处理失败，请重新生成，或改用较短的 MP3、WAV 文件。"});
  }
};
