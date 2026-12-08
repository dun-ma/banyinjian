// SPDX-License-Identifier: GPL-2.0-or-later
// Run the shipped browser worker with local assets and a synthetic A4 tone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const site = path.resolve(process.argv[2] || '.');
const rate = 44100;
const length = rate * 2;
async function check() {
  let output;
  const scope = vm.createContext({
    Blob, WebAssembly, TextDecoder, TextEncoder, console, performance,
    fetch: async (name) => new Response(fs.readFileSync(path.join(site, name)), {
      headers: { 'Content-Type': 'application/wasm' },
    }),
    postMessage: message => { if (!('percent' in message)) output = message; },
  });
  function load(name) {
    vm.runInContext(fs.readFileSync(path.join(site, name), 'utf8'), scope, {filename:name});
  }
  scope.self = scope;
  scope.importScripts = (...names) => names.forEach(load);
  load('process.js');
  const samples = Float32Array.from({length}, (_, i) => 0.2 * Math.sin(2 * Math.PI * 440 * i / rate));
  await scope.onmessage({data:{channels:[samples], rate, steps:-2}});
  assert.ok(output?.wav && output?.mp3, output?.error || 'missing output');
  const wav = Buffer.from(await output.wav.arrayBuffer());
  assert.equal(wav.readUInt32LE(40), length * 3);
  let crossings = 0;
  for (let i = rate / 2; i < 3 * rate / 2; i++) {
    const at = 44 + i * 3;
    if (wav.readIntLE(at - 3, 3) <= 0 && wav.readIntLE(at, 3) > 0) crossings++;
  }
  assert.ok(Math.abs(crossings - 392) <= 1, 'unexpected frequency ' + crossings);
  const mp3 = Buffer.from(await output.mp3.arrayBuffer());
  assert.ok(mp3.length > 70000 && mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0);
  console.log('PASS: 2 s WAV,', crossings, 'Hz,', mp3.length, 'MP3 bytes');
}
check().catch(error => { console.error(error); process.exitCode = 1; });
