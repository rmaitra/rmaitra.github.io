// audio.js — a small built-in synthesizer for the Learning Engine's keyboard.
// No samples or libraries: each note is a triangle wave plus a quiet sine an
// octave up, through a soft low-pass filter and a piano-like envelope (fast
// attack, decay to a low sustain, short release). Browsers only allow audio
// after a user gesture, so the AudioContext is created on the first note.

const Synth = (() => {
  let ctx = null;
  let master = null;
  const voices = new Map(); // midi -> { oscs, gain }

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.32;
      const comp = ctx.createDynamicsCompressor(); // keeps chords from clipping
      master.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  const freq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  // Start a note (held until noteOff). velocity 0..1.
  function noteOn(midi, velocity) {
    if (!ensureContext()) return;
    noteOff(midi, true);
    const v = Math.max(0.15, Math.min(1, velocity == null ? 0.8 : velocity));
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.006); // attack
    gain.gain.exponentialRampToValueAtTime(v * 0.28, t + 0.9); // decay to sustain
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(9000, freq(midi) * 6);
    filter.connect(gain);
    gain.connect(master);
    const main = ctx.createOscillator();
    main.type = 'triangle';
    main.frequency.value = freq(midi);
    main.connect(filter);
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.18;
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.value = freq(midi) * 2;
    shimmer.connect(shimmerGain);
    shimmerGain.connect(filter);
    main.start(t);
    shimmer.start(t);
    voices.set(midi, { oscs: [main, shimmer], gain });
  }

  // Release a held note. `quick` cuts it almost immediately (re-striking).
  function noteOff(midi, quick) {
    const voice = voices.get(midi);
    if (!voice || !ctx) return;
    voices.delete(midi);
    const t = ctx.currentTime;
    const release = quick ? 0.02 : 0.3;
    voice.gain.gain.cancelScheduledValues(t);
    voice.gain.gain.setValueAtTime(Math.max(voice.gain.gain.value, 0.0001), t);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, t + release);
    voice.oscs.forEach((o) => o.stop(t + release + 0.02));
  }

  // A complete note of fixed length (e.g. demonstrating a pitch).
  function play(midi, seconds) {
    noteOn(midi, 0.7);
    setTimeout(() => noteOff(midi), (seconds || 0.6) * 1000);
  }

  let muted = false;
  function setMuted(m) {
    muted = m;
    if (master) master.gain.value = m ? 0 : 0.32;
  }

  return { noteOn, noteOff, play, setMuted, isMuted: () => muted };
})();
