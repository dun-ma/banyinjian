/* SPDX-License-Identifier: GPL-2.0-or-later */
"use strict";
const clipCache = new Map();
const clipPlayer = el("clipPlayer");
let clipWorker, clipURL, activeMode = null, clipToken = 0;
let clipTitle = "";
let clipSeconds = 30;
const clockText = sec => Math.floor(sec/60) + ":" + String(Math.floor(sec%60)).padStart(2, "0");
const clipStatus = message => { el("clipState").textContent = message; };

function stopPreview() {
  ++clipToken;
  clipWorker?.terminate();
  clipWorker = null;
  clipPlayer.pause();
  if (clipURL) {
    clipPlayer.removeAttribute("src");
    clipPlayer.load();
    URL.revokeObjectURL(clipURL);
    clipURL = null;
  }
  clipPlayer.hidden = true;
  activeMode = null;
  el("hearSource").setAttribute("aria-pressed","false");
  el("hearPitch").setAttribute("aria-pressed","false");
  el("stopPreview").hidden = true;
  clipStatus("");
}
function resetPreview() {
  stopPreview();
  clipCache.clear();
  el("previewPanel").hidden = true;
}
function clipBounds() {
  const start = Math.round(Number(el("clipStart").value) * decoded.sampleRate);
  return {start, end:Math.min(decoded.length, start + clipSeconds * decoded.sampleRate)};
}
function updateClipWindow() {
  const {start, end} = clipBounds();
  const range = clockText(start/decoded.sampleRate) + " – " + clockText(end/decoded.sampleRate);
  el("clipTime").textContent = range;
  el("clipStart").setAttribute("aria-valuetext",range);
  el("selection").style.left = 100*start/decoded.length + "%";
  el("selection").style.width = 100*(end-start)/decoded.length + "%";
}
function setupPreview() {
  const slider = el("clipStart");
  slider.value = "0";
  slider.max = Math.max(0,Math.ceil(decoded.duration)-1);
  slider.disabled = Number(slider.max) === 0;
  const canvas = el("waveform");
  const ctx = canvas.getContext("2d");
  const samples = decoded.getChannelData(0);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = "#84957b";
  const bars = 160;
  const peaks = new Float32Array(bars);
  let highest = 0.001;
  for (let i = 0; i < bars; i++) {
    const left = Math.floor(samples.length * i/bars);
    const right = Math.floor(samples.length * (i+1)/bars);
    const stride = Math.max(1,Math.floor((right-left)/240));
    for (let s=left; s<right; s+=stride) peaks[i] = Math.max(peaks[i], Math.abs(samples[s]));
    highest = Math.max(highest,peaks[i]);
  }
  peaks.forEach((peak,i) => {
    const height = Math.max(2, peak/highest * (canvas.height-7));
    ctx.fillRect(5*i, (canvas.height-height)/2, 3, height);
  });
  updateClipWindow();
  el("previewPanel").hidden = false;
  updatePreviewLabel();
}
function updatePreviewLabel() {
  const step = Number(el("pitch").value);
  el("hearPitch").textContent = step ? "试听" + label(step).replaceAll(" ", "") : "试听片段";
  el("hearSource").hidden = !step;
}
function previewPitchChanged() {
  updatePreviewLabel();
  if (activeMode === "pitch" && (clipWorker || !clipPlayer.paused)) {
    startPreview("pitch");
  } else if (activeMode === "pitch" || (activeMode === "source" && !Number(el("pitch").value))) {
    stopPreview();
  }
}
function rememberClip(key, wav) {
  clipCache.set(key, wav);
  let bytes = 0;
  for (const item of clipCache.values()) bytes += item.size;
  while (clipCache.size > 1 && (bytes > 56*1024*1024 || clipCache.size > 4)) {
    const [oldest,item] = clipCache.entries().next().value;
    bytes -= item.size;
    clipCache.delete(oldest);
  }
}
function startPreview(mode) {
  stopPreview();
  if (!decoded) return;
  player.pause();
  const token = clipToken;
  const {start,end} = clipBounds();
  const rate = decoded.sampleRate;
  const steps = mode === "source" ? 0 : Number(el("pitch").value);
  const preserveVoice = steps !== 0 && el("preserveVoice").checked;
  const key = [start,end,steps,preserveVoice].join("/");
  activeMode = mode;
  clipTitle = label(steps);
  el("stopPreview").hidden = false;
  el(mode === "source" ? "hearSource" : "hearPitch").setAttribute("aria-pressed","true");
  function fail() {
    if (token !== clipToken) return;
    stopPreview();
    clipStatus("片段未能生成，请重新点试听。");
  }
  function play(wav) {
    if (token !== clipToken) return;
    clipURL = URL.createObjectURL(wav);
    clipPlayer.src = clipURL;
    clipPlayer.loop = el("loopClip").checked;
    clipPlayer.hidden = false;
    clipStatus("片段已就绪 · " + clipTitle);
    // Some mobile browsers require a fresh tap after the worker completes.
    // Keep the native play control available even if automatic playback fails.
    clipPlayer.play().catch(error => {
      if (token !== clipToken) return;
      if (error.name === "AbortError") return;
      clipStatus(error.name === "NotAllowedError" ? "片段已就绪，点播放器的播放键。" : "未能开始播放，请点播放器的播放键重试。");
    });
  }
  try {
    if (clipCache.has(key)) return play(clipCache.get(key));
    clipStatus("正在准备片段…");
    const padding = steps ? Math.ceil(rate/4) : 0;
    const from = Math.max(0,start-padding);
    const to = Math.min(decoded.length,end+padding);
    const channels = Array.from({length:decoded.numberOfChannels}, (_,c) => decoded.getChannelData(c).slice(from,to));
    clipWorker = new Worker("process.js?v=7");
    clipWorker.onerror = fail;
    clipWorker.onmessage = ({data}) => {
      if (token !== clipToken) return;
      if ("percent" in data) {
        if (data.percent % 10 === 0) clipStatus("正在准备片段 · " + data.percent + "%");
        return;
      }
      if (!data.wav) return fail();
      clipWorker.terminate();
      clipWorker = null;
      rememberClip(key,data.wav);
      play(data.wav);
    };
    clipWorker.postMessage({preview:true,channels,rate,steps,preserveVoice,trimStart:start-from,trimEnd:end-from},channels.map(ch=>ch.buffer));
  } catch { fail(); }
}
el("clipStart").oninput = () => { stopPreview(); updateClipWindow(); };
document.querySelectorAll("[data-length]").forEach(button => {
  button.onclick = () => {
    stopPreview();
    clipSeconds = Number(button.dataset.length);
    document.querySelectorAll("[data-length]").forEach(b => b.setAttribute("aria-pressed",String(b===button)));
    updateClipWindow();
  };
});
el("hearSource").onclick = () => startPreview("source");
el("hearPitch").onclick = () => startPreview("pitch");
el("stopPreview").onclick = stopPreview;
el("loopClip").onchange = () => { clipPlayer.loop = el("loopClip").checked; };
clipPlayer.addEventListener("playing", () => {
  if (clipURL && !clipPlayer.paused) {
    player.pause();
    clipStatus("正在试听 · " + clipTitle);
  }
});
clipPlayer.addEventListener("pause", () => {
  if (clipURL && clipPlayer.paused && !clipPlayer.ended) clipStatus("已暂停 · " + clipTitle);
});
clipPlayer.addEventListener("ended", () => {
  if (clipURL && clipPlayer.ended) clipStatus("试听结束 · " + clipTitle);
});
clipPlayer.addEventListener("error", () => {
  if (clipURL && clipPlayer.error) clipStatus("浏览器无法播放这个片段，请重新点试听。");
});
player.addEventListener("play", () => { if (!player.paused) stopPreview(); });
function stopPageAudio() {
  player.pause();
  stopPreview();
}
window.addEventListener("pagehide", stopPageAudio);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopPageAudio(); });
