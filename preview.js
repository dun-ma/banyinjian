"use strict";
const clipCache = new Map();
let audioContext, clipNode, clipWorker, activeMode = null, clipToken = 0;
let clipSeconds = 30;
const clockText = sec => Math.floor(sec/60) + ":" + String(Math.floor(sec%60)).padStart(2, "0");
const clipStatus = message => { el("clipState").textContent = message; };

function stopPreview() {
  ++clipToken;
  clipWorker?.terminate();
  clipWorker = null;
  if (clipNode) {
    clipNode.onended = null;
    clipNode.stop();
    clipNode.disconnect();
    clipNode = null;
  }
  activeMode = null;
  el("hearSource").setAttribute("aria-pressed","false");
  el("hearPitch").setAttribute("aria-pressed","false");
  el("stopPreview").disabled = true;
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
  el("hearPitch").textContent = step ? "听" + label(step).replaceAll(" ","") : "听当前调";
  el("hearPitch").disabled = !step;
}
function previewPitchChanged() {
  updatePreviewLabel();
  if (activeMode === "pitch") startPreview(Number(el("pitch").value) ? "pitch" : "source");
}
function rememberClip(key, buffer) {
  clipCache.set(key, buffer);
  let bytes = 0;
  for (const b of clipCache.values()) bytes += b.length * b.numberOfChannels * 4;
  while (clipCache.size > 1 && (bytes > 56*1024*1024 || clipCache.size > 4)) {
    const [oldest,b] = clipCache.entries().next().value;
    bytes -= b.length * b.numberOfChannels * 4;
    clipCache.delete(oldest);
  }
}
async function startPreview(mode) {
  stopPreview();
  if (!decoded) return;
  player.pause();
  const token = clipToken;
  activeMode = mode;
  el("stopPreview").disabled = false;
  el(mode === "source" ? "hearSource" : "hearPitch").setAttribute("aria-pressed","true");
  const {start,end} = clipBounds();
  const rate = decoded.sampleRate;
  const steps = mode === "source" ? 0 : Number(el("pitch").value);
  const key = [start,end,steps,el("preserveVoice").checked].join("/");
  const title = label(steps);
  function fail() {
    if (token !== clipToken) return;
    stopPreview();
    clipStatus("片段未能播放，请重试或选择较短的片段。");
  }
  function play(buffer,offset) {
    if (token !== clipToken) return;
    clipNode = audioContext.createBufferSource();
    clipNode.buffer = buffer;
    clipNode.connect(audioContext.destination);
    clipNode.onended = () => {
      if (token !== clipToken) return;
      clipNode.disconnect();
      clipNode = null;
      stopPreview();
    };
    const duration = (end-start)/rate;
    if (el("loopClip").checked) {
      clipNode.loop = true;
      clipNode.loopStart = offset;
      clipNode.loopEnd = offset + duration;
      clipNode.start(0,offset);
    } else {
      clipNode.start(0,offset,duration);
    }
    clipStatus("正在试听 · " + title);
  }
  try {
    audioContext ??= new AudioContext();
    await audioContext.resume();
    if (token !== clipToken) return;
    if (!steps) return play(decoded,start/rate);
    if (clipCache.has(key)) return play(clipCache.get(key),0);
    clipStatus("正在准备片段…");
    // Include surrounding audio so the analysis window sees the original attack.
    const padding = Math.ceil(rate/4);
    const from = Math.max(0,start-padding);
    const to = Math.min(decoded.length,end+padding);
    const channels = Array.from({length:decoded.numberOfChannels}, (_,c) => decoded.getChannelData(c).slice(from,to));
    clipWorker = new Worker("process.js");
    clipWorker.onerror = fail;
    clipWorker.onmessage = ({data}) => {
      if (token !== clipToken || "percent" in data) return;
      if (data.error) return fail();
      clipWorker.terminate();
      clipWorker = null;
      try {
        const clip = audioContext.createBuffer(data.channels.length,end-start,rate);
        const slices = data.channels.map(ch=>ch.subarray(start-from,end-from));
        let peak = 1;
        for (const ch of slices) for (let i=0;i<ch.length;i++) peak=Math.max(peak,Math.abs(ch[i]));
        slices.forEach((ch,c)=>{
          if(peak>1) for(let i=0;i<ch.length;i++) ch[i]/=peak;
          clip.copyToChannel(ch,c);
        });
        rememberClip(key,clip);
        play(clip,0);
      } catch { fail(); }
    };
    clipWorker.postMessage({preview:true,channels,rate,steps,preserveVoice:el("preserveVoice").checked},channels.map(ch=>ch.buffer));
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
el("loopClip").onchange = () => { if (activeMode) startPreview(activeMode); };
player.addEventListener("play",stopPreview);
