let audio: AudioContext | null = null;
let primed = false;
const listeners = new Set<() => void>();

function context(): AudioContext {
  if (!audio) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) throw new Error("Audio is not available in this browser");
    audio = new Ctx();
  }
  return audio;
}

export function isAudioPrimed(): boolean {
  return primed;
}

export function onAudioPrimed(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function primeAudio(): void {
  try {
    const ctx = context();
    void ctx.resume();
    if (!primed) {
      primed = true;
      listeners.forEach((listener) => listener());
    }
  } catch {
    primed = false;
  }
}

export function playChime(): void {
  let ctx: AudioContext;
  try {
    ctx = context();
  } catch {
    return;
  }
  if (ctx.state === "suspended") {
    void ctx.resume();
  }
  const now = ctx.currentTime;
  const tones = [659.25, 523.25];
  tones.forEach((frequency, index) => {
    const start = now + index * 0.18;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.52);
  });
}
