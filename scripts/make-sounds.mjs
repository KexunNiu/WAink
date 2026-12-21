// 生成 assets/sounds 里的音效（自己合成，没有版权问题）。改完参数后运行：node scripts/make-sounds.mjs
import { writeFileSync } from 'node:fs';

const RATE = 22050;

/** 每个音：start 秒开始，持续 length 秒，频率从 from 滑到 to */
function render(seconds, notes) {
  const samples = new Float32Array(Math.round(seconds * RATE));
  for (const { start, length, from, to = from, volume = 0.3 } of notes) {
    let phase = 0;
    for (let i = 0; i < length * RATE; i++) {
      const t = i / (length * RATE);
      phase += (2 * Math.PI * from * (to / from) ** t) / RATE;
      const envelope = Math.min(1, i / (0.004 * RATE)) * (1 - t) ** 2;
      const index = Math.round(start * RATE) + i;
      // 加一点泛音，听起来像合成器
      if (index < samples.length) samples[index] += volume * envelope * (Math.sin(phase) + 0.25 * Math.sin(2 * phase));
    }
  }
  return samples;
}

function save(name, samples) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); // PCM
  data.writeUInt16LE(1, 22); // 单声道
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  writeFileSync(new URL(`../assets/sounds/${name}.wav`, import.meta.url), data);
}

save('scan', render(0.25, [
  { start: 0, length: 0.12, from: 700, to: 1800 },
  { start: 0.09, length: 0.15, from: 1800, volume: 0.2 },
]));
save('found', render(0.5, [
  { start: 0, length: 0.2, from: 660 },
  { start: 0.1, length: 0.4, from: 990 },
]));
save('new-car', render(1, [
  { start: 0, length: 0.25, from: 523 },
  { start: 0.09, length: 0.25, from: 659 },
  { start: 0.18, length: 0.25, from: 784 },
  { start: 0.27, length: 0.7, from: 1047 },
  { start: 0.27, length: 0.7, from: 1568, volume: 0.12 },
]));
save('fail', render(0.4, [
  { start: 0, length: 0.18, from: 330 },
  { start: 0.14, length: 0.25, from: 220 },
]));
