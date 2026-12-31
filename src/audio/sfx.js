let context;
let muted = false;

function audio() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!context && AudioContext) context = new AudioContext();
  if (context?.state === "suspended") context.resume();
  return context;
}

function tone(frequency, duration, { type = "sine", volume = 0.08, endFrequency = frequency, delay = 0 } = {}) {
  if (muted) return;
  const ctx = audio();
  if (!ctx) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + delay;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

export const click = () => tone(780, 0.035, { type: "triangle", volume: 0.035, endFrequency: 520 });
export const flag = () => {
  tone(520, 0.08, { type: "square", volume: 0.035, endFrequency: 760 });
  tone(1040, 0.07, { type: "sine", volume: 0.025, delay: 0.025, endFrequency: 1280 });
};
export const error = () => {
  tone(150, 0.32, { type: "sawtooth", volume: 0.12, endFrequency: 42 });
  tone(90, 0.4, { type: "triangle", volume: 0.08, delay: 0.04, endFrequency: 28 });
};
export const celebrate = () => [523, 659, 784, 1046].forEach((frequency, index) =>
  tone(frequency, 0.24, { type: "triangle", volume: 0.045, delay: index * 0.09, endFrequency: frequency * 1.08 })
);

export function setMuted(value) {
  muted = value;
}
