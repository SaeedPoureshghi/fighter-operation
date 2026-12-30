// Procedural war march for the opening screen: taiko drums, snare cadence,
// driving low strings and a brass theme in D minor.

const SAMPLE_RATE = 32000;
const BPM = 96;
const BEAT = 60 / BPM;
const BARS = 8;
// Rendered in short segments so playback can begin quickly.
const SEGMENT_BARS = 2;
const SEGMENTS = BARS / SEGMENT_BARS;
const SEGMENT_SECONDS = SEGMENT_BARS * 4 * BEAT;
const TAIL_SECONDS = 2;
const MUSIC_VOLUME = 0.6;

const midi = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

// Root note of each bar: Dm Dm Bb C Dm Dm Bb A
const ROOTS = [38, 38, 34, 36, 38, 38, 34, 33];
const CHORDS = [
  [50, 53, 57],
  [50, 53, 57],
  [50, 53, 58],
  [48, 52, 55],
  [50, 53, 57],
  [50, 53, 57],
  [50, 53, 58],
  [49, 52, 57],
];

// [beat, length in beats, midi note]
const THEME: [number, number, number][] = [
  [0, 1.5, 62], [1.5, 0.5, 62], [2, 2, 69],
  [4, 1, 67], [5, 1, 65], [6, 2, 64],
  [8, 1.5, 65], [9.5, 0.5, 65], [10, 2, 70],
  [12, 1, 69], [13, 1, 67], [14, 2, 64],
  [16, 1.5, 62], [17.5, 0.5, 65], [18, 2, 69],
  [20, 1.5, 74], [21.5, 0.5, 72], [22, 2, 69],
  [24, 1, 70], [25, 1, 69], [26, 2, 65],
  [28, 1, 64], [29, 1, 67], [30, 2, 69],
];

const createNoise = (ctx: BaseAudioContext, seconds: number) => {
  const buffer = ctx.createBuffer(1, Math.floor(seconds * SAMPLE_RATE), SAMPLE_RATE);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
};

const createReverb = (ctx: BaseAudioContext) => {
  const length = Math.floor(1.8 * SAMPLE_RATE);
  const impulse = ctx.createBuffer(2, length, SAMPLE_RATE);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
  }
  const convolver = ctx.createConvolver();
  convolver.buffer = impulse;
  return convolver;
};

const envelope = (ctx: BaseAudioContext, t: number, peak: number, attack: number, decay: number) => {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return gain;
};

const renderSegment = (segment: number) => {
  const length = Math.floor((SEGMENT_SECONDS + TAIL_SECONDS) * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);
  const noise = createNoise(ctx, 1);
  const firstBar = segment * SEGMENT_BARS;
  const offsetBeats = firstBar * 4;

  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -16;
  master.ratio.value = 4;
  master.connect(ctx.destination);
  const dry = ctx.createGain();
  dry.gain.value = 0.8;
  dry.connect(master);
  const reverb = createReverb(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  reverb.connect(wet);
  wet.connect(master);
  const bus = ctx.createGain();
  bus.connect(dry);
  bus.connect(reverb);

  const noiseHit = (t: number, type: BiquadFilterType, freq: number, peak: number, decay: number) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = envelope(ctx, t, peak, 0.002, decay);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    source.start(t, Math.random() * 0.4);
    source.stop(t + decay + 0.05);
  };

  const drum = (beat: number, pitch: number, level: number) => {
    const t = beat * BEAT;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(pitch * 2.2, t);
    osc.frequency.exponentialRampToValueAtTime(pitch, t + 0.08);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.7, t + 0.6);
    const gain = envelope(ctx, t, level, 0.004, 0.7);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + 0.8);
    noiseHit(t, "lowpass", 900, level * 0.6, 0.12);
  };

  const snare = (beat: number, level: number) => {
    const t = beat * BEAT;
    noiseHit(t, "bandpass", 2400, level, 0.16);
    noiseHit(t, "highpass", 5000, level * 0.4, 0.1);
  };

  const strings = (beat: number, note: number, level: number) => {
    const t = beat * BEAT;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.2);
    const gain = envelope(ctx, t, level, 0.015, 0.24);
    filter.connect(gain);
    gain.connect(bus);
    [-8, 8].forEach((detune) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = midi(note);
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  };

  const brass = (beat: number, beats: number, note: number, level: number, brightness: number) => {
    const t = beat * BEAT;
    const end = t + beats * BEAT * 0.95;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(200, t);
    filter.frequency.exponentialRampToValueAtTime(brightness, t + 0.12);
    filter.frequency.exponentialRampToValueAtTime(brightness * 0.55, end);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.08);
    gain.gain.linearRampToValueAtTime(level * 0.75, end);
    gain.gain.linearRampToValueAtTime(0.0001, end + 0.18);
    filter.connect(gain);
    gain.connect(bus);
    [-7, 0, 7].forEach((detune) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = midi(note);
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(t);
      osc.stop(end + 0.2);
    });
  };

  for (let bar = firstBar; bar < firstBar + SEGMENT_BARS; bar++) {
    const b = bar * 4 - offsetBeats;
    drum(b, 55, 0.9);
    drum(b + 1.5, 62, 0.55);
    drum(b + 2, 55, 0.8);
    drum(b + 3, 75, 0.5);
    drum(b + 3.5, 75, 0.55);
    if (bar % 4 === 3) {
      [2.5, 2.75, 3.25, 3.75].forEach((offset, i) => drum(b + offset, 90 - i * 8, 0.5));
    }

    [1, 3].forEach((offset) => snare(b + offset, 0.45));
    [0.75, 1.75, 2.5, 2.75, 3.75].forEach((offset) => snare(b + offset, 0.16));

    for (let i = 0; i < 8; i++) {
      const accent = i % 3 === 0 ? 0.16 : 0.1;
      strings(b + i * 0.5, ROOTS[bar] + (i % 4 === 3 ? 12 : 0), accent);
      strings(b + i * 0.5, ROOTS[bar] + 12, accent * 0.5);
    }

    CHORDS[bar].forEach((note) => brass(b, 4, note, 0.035, 900));
    brass(b, 4, ROOTS[bar], 0.07, 400);
  }

  THEME.forEach(([beat, beats, note]) => {
    const local = beat - offsetBeats;
    if (local < 0 || local >= SEGMENT_BARS * 4) return;
    brass(local, beats, note - 12, 0.07, 1800);
    brass(local, beats, note, 0.045, 2400);
  });

  return ctx.startRendering();
};

const segmentCache: Promise<AudioBuffer>[] = [];
const getSegment = (index: number) => {
  segmentCache[index] ??= renderSegment(index);
  return segmentCache[index];
};

export interface IntroMusic {
  resume: () => void;
  isBlocked: () => boolean;
  stop: (fadeSeconds: number) => void;
}

export const startIntroMusic = (onUnblocked: () => void): IntroMusic => {
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch {
    return { resume: () => undefined, isBlocked: () => false, stop: () => undefined };
  }

  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  let stopped = false;
  let timer = 0;

  ctx.onstatechange = () => {
    if (!stopped && ctx.state === "running") onUnblocked();
  };

  const resume = () => {
    if (!stopped && ctx.state !== "running") ctx.resume().catch(() => undefined);
  };
  resume();

  let index = 0;
  let nextTime = -1;
  let pending = false;

  const schedule = async () => {
    if (stopped || pending || (nextTime >= 0 && nextTime - ctx.currentTime > 2)) return;
    pending = true;
    try {
      const buffer = await getSegment(index % SEGMENTS);
      if (stopped) return;
      if (nextTime < 0) {
        nextTime = ctx.currentTime + 0.05;
        gain.gain.setTargetAtTime(MUSIC_VOLUME, ctx.currentTime, 0.1);
      }
      nextTime = Math.max(nextTime, ctx.currentTime);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.start(nextTime);
      nextTime += SEGMENT_SECONDS;
      index++;
      // Prepare the following segment ahead of time.
      getSegment(index % SEGMENTS).catch(() => undefined);
    } catch {
      window.clearInterval(timer);
    } finally {
      pending = false;
    }
  };
  schedule();
  timer = window.setInterval(schedule, 500);

  return {
    resume,
    isBlocked: () => !stopped && ctx.state !== "running",
    stop: (fadeSeconds) => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      ctx.onstatechange = null;
      if (ctx.state !== "running" || fadeSeconds <= 0) {
        ctx.close().catch(() => undefined);
        return;
      }
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeSeconds);
      window.setTimeout(() => ctx.close().catch(() => undefined), fadeSeconds * 1000 + 100);
    },
  };
};
