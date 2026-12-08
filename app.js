/* SPDX-License-Identifier: GPL-2.0-or-later */
"use strict";
const el = id => document.getElementById(id);
const player = el("player");
let decoded, sourceURL, wavURL, mp3URL, worker;
let baseName = "";
let originalMp3, originalWav;
let revision = 0;
let viewRevision = 0;
function label(step) {
  if (!step) return "原调";
  return (step > 0 ? "升 " : "降 ") + Math.abs(step) + " 个半音";
}
function notice(message) { el("notice").textContent = message; }
function listen(adjusted) {
  const url = adjusted ? wavURL : sourceURL;
  el("original").setAttribute("aria-pressed", String(!adjusted));
  el("shifted").setAttribute("aria-pressed", String(adjusted));
  if (!url || player.src === url) return;
  const token = ++viewRevision;
  const time = player.currentTime || 0;
  const playing = !player.paused;
  player.src = url;
  player.addEventListener("loadedmetadata", () => {
    if (token !== viewRevision) return;
    player.currentTime = Math.min(time, player.duration || 0);
    if (playing) player.play().catch(() => {});
  }, {once:true});
}
function invalidate() {
  worker?.terminate(); worker = null;
  if (wavURL) listen(false);
  for (const url of [wavURL, mp3URL]) if (url) URL.revokeObjectURL(url);
  wavURL = mp3URL = null;
  el("exports").hidden = el("switch").hidden = el("progress").hidden = true;
  el("generate").textContent = "生成整首伴奏";
  el("generate").disabled = !decoded;
}
function changePitch(step) {
  const value = Math.min(12, Math.max(-12, step));
  invalidate();
  el("pitch").value = value;
  el("pitch").setAttribute("aria-valuetext", label(value));
  el("value").textContent = label(value);
  el("reset").disabled = value === 0;
  el("minus").disabled = value === -12;
  el("plus").disabled = value === 12;
  if (decoded) notice("");
  previewPitchChanged();
}
el("minus").onclick = () => changePitch(+el("pitch").value - 1);
el("plus").onclick = () => changePitch(+el("pitch").value + 1);
el("reset").onclick = () => changePitch(0);
el("pitch").oninput = () => changePitch(+el("pitch").value);
el("original").onclick = () => listen(false);
el("shifted").onclick = () => listen(true);
el("preserveVoice").onchange = () => { invalidate(); if (decoded) notice(""); previewPitchChanged(); };

// Web Audio decodes to the context's rate. Read the container first to avoid
// silently resampling a WAV or MP3 before pitch processing.
function sourceInfo(bytes) {
  const view = new DataView(bytes);
  if (view.byteLength >= 12 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57415645) {
    for (let offset = 12; offset + 8 <= bytes.byteLength;) {
      const size = view.getUint32(offset + 4, true);
      if (view.getUint32(offset) === 0x666d7420 && size >= 16 && offset + 24 <= bytes.byteLength) {
        return {rate:view.getUint32(offset + 12, true), wav:true};
      }
      offset += 8 + size + (size % 2);
    }
  }
  // The first native FLAC metadata block is STREAMINFO. Its 20-bit rate
  // starts ten bytes into the block payload, independent of the bit depth.
  if (view.byteLength >= 42 && view.getUint32(0) === 0x664c6143 &&
      (view.getUint8(4) & 127) === 0 && view.getUint32(4) % 0x1000000 === 34) {
    return {rate:view.getUint32(18) >>> 12};
  }
  const b = new Uint8Array(bytes);
  let i = 0;
  if (b.length >= 10 && b[0] === 73 && b[1] === 68 && b[2] === 51) {
    i = 10 + ((b[6]&127)<<21) + ((b[7]&127)<<14) + ((b[8]&127)<<7) + (b[9]&127);
  }
  const end = Math.min(i + 4096, b.length - 3);
  for (; i < end; i++) {
    if (b[i] !== 255 || (b[i+1] & 0xe6) !== 0xe2) continue;
    const version = (b[i+1] >> 3) & 3;
    const rate = [44100, 48000, 32000][(b[i+2] >> 2) & 3];
    if (!rate || version === 1 || (b[i+2] >> 4) === 15) continue;
    return {rate:rate / (version === 3 ? 1 : version === 2 ? 2 : 4), mp3:true};
  }
  return {rate:44100};
}
el("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const token = ++revision;
  resetPreview();
  decoded = null;
  originalMp3 = originalWav = null;
  invalidate();
  ++viewRevision;
  player.pause(); player.removeAttribute("src"); player.load();
  if (sourceURL) URL.revokeObjectURL(sourceURL);
  sourceURL = null;
  el("listen").hidden = true;
  el("filename").textContent = file.name;
  el("choose").textContent = "更换";
  el("fileinfo").textContent = "MP3、WAV 或 FLAC · 最长 10 分钟";
  notice("正在读取音频…");
  try {
    if (file.size > 160 * 1024 * 1024) throw Error("文件过大，请选择 160 MB 以内的音频。");
    const bytes = await file.arrayBuffer();
    const info = sourceInfo(bytes);
    const rate = info.rate >= 8000 && info.rate <= 192000 ? info.rate : 44100;
    const decoder = new OfflineAudioContext(2, 1, rate);
    const buffer = await decoder.decodeAudioData(bytes);
    if (token !== revision) return;
    if (buffer.duration > 600 || !buffer.length) throw Error("请选择 10 分钟以内、有声音轨道的伴奏。");
    if (buffer.numberOfChannels > 2) throw Error("请选择单声道或立体声伴奏。");
    decoded = buffer;
    setupPreview();
    originalWav = info.wav ? file : null;
    originalMp3 = info.mp3 ? file : null;
    baseName = file.name.replace(/\.[^.]+$/, "");
    sourceURL = URL.createObjectURL(file);
    el("fileinfo").textContent = Math.floor(buffer.duration/60) + ":" + String(Math.floor(buffer.duration % 60)).padStart(2, "0") + " · " + (buffer.numberOfChannels === 2 ? "立体声" : "单声道");
    el("listen").hidden = false;
    listen(false);
    el("generate").disabled = false;
    notice("");
  } catch (err) {
    if (token === revision) notice(err.name === "Error" ? err.message : "无法读取这个文件，请换一个可以播放的 WAV 或 MP3。");
  }
};
el("generate").onclick = () => {
  if (!decoded || worker) return;
  stopPreview();
  const steps = +el("pitch").value;
  function fail(message) { invalidate(); notice(message); }
  try {
    worker = new Worker("process.js?v=7");
    const current = worker;
    el("generate").disabled = true;
    el("generate").textContent = "正在生成…";
    el("progress").hidden = false;
    el("progress").value = 0;
    notice("请保持网页打开。");
    worker.onerror = () => { if (current === worker) fail("处理组件未能运行，请刷新网页后重试。"); };
    worker.onmessage = ({data}) => {
      if (current !== worker) return;
      if (data.error) return fail(data.error);
      if ("percent" in data) { el("progress").value = data.percent; return; }
      worker.terminate(); worker = null;
      wavURL = URL.createObjectURL(data.wav || originalWav);
      mp3URL = URL.createObjectURL(data.mp3 || originalMp3);
      const name = baseName + "（" + label(steps).replaceAll(" ", "") + "）";
      for (const [id, url] of [["wav",wavURL],["mp3",mp3URL]]) {
        el(id).href = url; el(id).download = name + "." + id;
      }
      el("switch").hidden = el("exports").hidden = false;
      el("progress").hidden = true;
      el("generate").textContent = "已生成";
      notice("可以试听，也可以直接下载。");
      listen(true);
    };
    const channels = Array.from({length:decoded.numberOfChannels}, (_, c) => decoded.getChannelData(c).slice());
    worker.postMessage({channels, rate:decoded.sampleRate, steps, preserveVoice:el("preserveVoice").checked, reuseMp3:!steps && !!originalMp3, reuseWav:!steps && !!originalWav}, channels.map(ch => ch.buffer));
  } catch { fail("设备暂时无法处理这首伴奏，请尝试较短的文件。"); }
};
