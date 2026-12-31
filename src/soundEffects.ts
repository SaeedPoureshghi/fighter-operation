// Procedurally generated combat sounds played through the Web Audio API.

type SoundName =
  | "gun"
  | "rocket"
  | "explosion"
  | "crackle"
  | "thud"
  | "gearDown"
  | "touchdown"
  | "rollout"
  | "flarePop"
  | "flareBurn"
  | "lockBeep"
  | "alarm"
  | "flyby"
  | "vulcan"
  | "vulcanTail"
  | "missile"
  | "seeker"
  | "shellPop"
  | "boatGun"
  | "hullHit";

interface PlayOptions {
  volume?: number;
  rate?: number;
  pan?: number;
  delay?: number;
}

const SAMPLE_RATE = 44100;
const MASTER_VOLUME = 0.6;
const MAX_VOICES = 24;
const RESUME_GRACE_MS = 500;

const noise = () => Math.random() * 2 - 1;

// One-pole low-pass coefficient for a cutoff frequency.
const lowPass = (cutoff: number) => 1 - Math.exp((-2 * Math.PI * cutoff) / SAMPLE_RATE);

const render = (seconds: number, sample: (t: number) => number) => {
  const data = new Float32Array(Math.floor(seconds * SAMPLE_RATE));
  const fadeOut = Math.floor(0.03 * SAMPLE_RATE);
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const remaining = data.length - i;
    const value = sample(i / SAMPLE_RATE) * Math.min(1, remaining / fadeOut);
    data[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  if (peak > 0) {
    for (let i = 0; i < data.length; i++) data[i] /= peak;
  }
  return data;
};

// Sine oscillator whose pitch falls quickly, used for punch and boom.
const createThump = (start: number, end: number, sweep: number) => {
  let phase = 0;
  return (t: number) => {
    const frequency = end + (start - end) * Math.exp(-t / sweep);
    phase += (2 * Math.PI * frequency) / SAMPLE_RATE;
    return Math.sin(phase);
  };
};

const renderGun = () => {
  const thump = createThump(220, 70, 0.02);
  let body = 0;
  let tail = 0;
  return render(0.25, (t) => {
    const white = noise();
    body += lowPass(500 + 4500 * Math.exp(-t / 0.025)) * (white - body);
    tail += lowPass(700) * (white - tail);
    const crack = white * Math.exp(-t / 0.006) * 0.5;
    const blast = body * Math.exp(-t / 0.035) * 1.6;
    const punch = thump(t) * Math.exp(-t / 0.04) * 0.8;
    const echo = tail * Math.exp(-t / 0.08) * 0.8;
    return Math.tanh((crack + blast + punch + echo) * 1.8);
  });
};

const renderRocket = () => {
  const thump = createThump(140, 45, 0.06);
  let high = 0;
  let low = 0;
  let rumble = 0;
  return render(1.4, (t) => {
    const white = noise();
    const center = 500 + 2200 * Math.exp(-t / 0.35);
    high += lowPass(center * 1.8) * (white - high);
    low += lowPass(center * 0.5) * (high - low);
    rumble += lowPass(180) * (white - rumble);
    const whoosh = (high - low) * Math.min(1, t / 0.06) * Math.exp(-t / 0.45) * 2.2;
    const roar = rumble * Math.exp(-t / 0.4) * 3;
    const launch = thump(t) * Math.exp(-t / 0.12) * 0.9;
    const burst = white * Math.exp(-t / 0.02) * 0.4;
    return Math.tanh((whoosh + roar + launch + burst) * 1.3);
  });
};

const renderExplosion = () => {
  const thump = createThump(110, 32, 0.15);
  let blast = 0;
  let blast2 = 0;
  let rumble = 0;
  let debris = 0;
  return render(2.4, (t) => {
    const white = noise();
    const cutoff = lowPass(180 + 3000 * Math.exp(-t / 0.12));
    blast += cutoff * (white - blast);
    blast2 += cutoff * (blast - blast2);
    rumble += lowPass(120) * (white - rumble);
    if (Math.random() < 0.0012 * Math.exp(-t / 0.6)) debris = 0.6 + Math.random() * 0.4;
    debris *= 0.995;

    const attack = Math.min(1, t / 0.004);
    const roll = 0.75 + 0.25 * Math.sin(t * 17) * Math.sin(t * 7.3);
    const crack = white * Math.exp(-t / 0.03) * 0.6;
    const body = blast2 * Math.exp(-t / 0.4) * 5;
    const boom = thump(t) * Math.exp(-t / 0.35) * 1.1;
    const low = rumble * Math.exp(-t / 0.7) * roll * 6;
    const bits = white * debris * 0.12;
    return Math.tanh((crack + body + boom + low + bits) * attack * 1.4);
  });
};

const renderCrackle = () => {
  let roar = 0;
  let pop = 0;
  let previous = 0;
  return render(1.5, (t) => {
    const white = noise();
    roar += lowPass(350) * (white - roar);
    if (Math.random() < 0.0007) pop = 0.3 + Math.random() * 0.7;
    pop *= 0.985;
    const bright = white - previous;
    previous = white;
    const envelope = Math.min(1, t / 0.25) * Math.max(0, 1 - t / 1.5);
    return (roar * 1.5 + bright * pop * 0.5) * envelope;
  });
};

// Dull thump of a body landing in sand.
const renderThud = () => {
  const thump = createThump(130, 55, 0.04);
  let grit = 0;
  return render(0.35, (t) => {
    grit += lowPass(600) * (noise() - grit);
    const attack = Math.min(1, t / 0.005);
    return (thump(t) * Math.exp(-t / 0.07) + grit * 3 * Math.exp(-t / 0.06)) * attack;
  });
};

// Hollow pop of a flare cartridge leaving its tube, followed by a short fizz.
const renderFlarePop = () => {
  const thump = createThump(420, 110, 0.018);
  let body = 0;
  let low = 0;
  return render(0.5, (t) => {
    const white = noise();
    body += lowPass(2200) * (white - body);
    low += lowPass(1800) * (white - low);
    const pop = thump(t) * Math.exp(-t / 0.035) + body * Math.exp(-t / 0.02) * 1.4;
    const fizz = (white - low) * Math.min(1, t / 0.04) * Math.exp(-t / 0.16) * 0.35;
    return Math.tanh((pop + fizz) * 1.5);
  });
};

// Sizzling hiss of burning flares.
const renderFlareBurn = () => {
  let low = 0;
  let roar = 0;
  let spark = 0;
  return render(2.6, (t) => {
    const white = noise();
    low += lowPass(2500) * (white - low);
    roar += lowPass(500) * (white - roar);
    if (Math.random() < 0.002) spark = 0.4 + Math.random() * 0.6;
    spark *= 0.99;
    const envelope = Math.min(1, t / 0.15) * Math.pow(Math.max(0, 1 - t / 2.6), 1.5);
    const flutter = 0.8 + 0.2 * Math.sin(t * 47) * Math.sin(t * 13);
    return ((white - low) * (0.5 + spark) * flutter + roar * 1.2) * envelope;
  });
};

const tone = (t: number, freq: number) => Math.tanh(2.2 * Math.sin(2 * Math.PI * freq * t));

const renderLockBeep = () =>
  render(0.11, (t) => tone(t, 1150) * Math.min(1, t / 0.005));

// Fast two-tone warning for an incoming missile.
const renderAlarm = () =>
  render(0.4, (t) => {
    const half = t % 0.2;
    const gate = Math.min(1, half / 0.006, Math.max(0, (0.17 - half) / 0.01));
    return tone(t, t < 0.2 ? 1500 : 1050) * gate;
  });

// Rising and falling rush of a missile passing close by.
const renderFlyby = () => {
  let high = 0;
  let low = 0;
  return render(1.3, (t) => {
    const swell = Math.exp(-(((t - 0.45) / 0.25) ** 2));
    const center = 400 + 2200 * swell;
    high += lowPass(center * 1.6) * (noise() - high);
    low += lowPass(center * 0.5) * (high - low);
    return (high - low) * swell;
  });
};

// A resonant band, for the ring of the gun and the airframe around it.
const createResonator = (frequency: number, decay: number) => {
  const r = Math.exp(-1 / (decay * SAMPLE_RATE));
  const w = (2 * Math.PI * frequency) / SAMPLE_RATE;
  const a = 2 * r * Math.cos(w);
  // Scaled so the resonance itself has unity gain.
  const input = (1 - r) * 2 * Math.sin(w);
  let y1 = 0;
  let y2 = 0;
  return (x: number) => {
    const y = x * input + a * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
};

// Seamless one-second loop of a heavy rotary cannon, 70 rounds a second. Every round is a
// sharp crack and a deep thump, fused into a hard, growling "BRRRT".
const VULCAN_RATE = 70;
const renderVulcan = () => {
  const period = SAMPLE_RATE / VULCAN_RATE;
  const data = new Float32Array(SAMPLE_RATE);
  const chest = createResonator(150, 0.009);
  const receiver = createResonator(480, 0.003);
  const metal = createResonator(1400, 0.0013);
  let bright = 0;
  let edge = 0;
  let gas = 0;
  let level = 1;
  let peak = 0;
  // Run twice so the filters settle and the loop point is clean.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < data.length; i++) {
      const k = (i % period) / period;
      const tau = (i % period) / SAMPLE_RATE;
      if (i % period === 0) level = 0.85 + Math.random() * 0.15;
      const white = noise();
      const shot = white * Math.exp(-k * 9) * level;
      bright += lowPass(5200) * (shot - bright);
      edge += lowPass(900) * (bright - edge);
      gas += lowPass(320) * (white - gas);
      const kick = Math.sin(2 * Math.PI * 95 * tau) * Math.exp(-tau / 0.007) * level;
      // The first instant of each round carries the snap.
      const snap = Math.exp(-k * 28) * level;
      const ring = chest(shot + snap) * 9 + receiver(shot) * 16 + metal(shot) * 14;
      const roar = gas * (0.3 + Math.exp(-k * 3) * 0.8);
      // The hydraulic drive turning the barrels, only just audible.
      const drive = Math.sin((2 * Math.PI * 1300 * i) / SAMPLE_RATE) * 0.025;
      data[i] = Math.tanh(((bright - edge) * 3.2 + ring + kick * 0.45 + roar + snap * 0.6 + drive) * 0.9);
    }
  }
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < data.length; i++) data[i] *= 0.95 / peak;
  return data;
};

// The barrels winding down while the report of the burst rolls back off the ground.
const renderVulcanTail = () => {
  let phase = 0;
  let low = 0;
  let far = 0;
  let spin = 0;
  return render(1.1, (t) => {
    const white = noise();
    low += lowPass(420) * (white - low);
    far += lowPass(160) * (white - far);
    phase += (VULCAN_RATE * Math.exp(-t / 0.12)) / SAMPLE_RATE;
    spin += (2 * Math.PI * (250 + 1050 * Math.exp(-t / 0.2))) / SAMPLE_RATE;
    const last = Math.exp(-(phase % 1) * 6) * Math.exp(-t / 0.07);
    const echo = far * Math.min(1, t / 0.08) * Math.exp(-t / 0.35) * 5;
    const whine = Math.sin(spin) * Math.exp(-t / 0.18) * 0.06;
    return Math.tanh((low * last * 5 + echo + whine) * 1.4);
  });
};

// Bay release clunk, then the crack and sustained roar of a missile motor.
const MISSILE_IGNITION = 0.18;
const renderMissile = () => {
  const clunk = createThump(260, 90, 0.02);
  const thump = createThump(160, 50, 0.08);
  let high = 0;
  let low = 0;
  let rumble = 0;
  let crackle = 0;
  return render(2.4, (t) => {
    const white = noise();
    const release = (clunk(t) * 0.6 + white * 0.25) * Math.exp(-t / 0.03);
    const u = t - MISSILE_IGNITION;
    if (u < 0) return release;
    const center = 900 + 2600 * Math.exp(-u / 0.5);
    high += lowPass(center * 2) * (white - high);
    low += lowPass(center * 0.4) * (high - low);
    rumble += lowPass(250) * (white - rumble);
    if (Math.random() < 0.004) crackle = 0.5 + Math.random() * 0.5;
    crackle *= 0.97;
    const envelope = Math.min(1, u / 0.015) * Math.exp(-u / 0.7);
    const roar = ((high - low) * 2.4 + rumble * 3.5 + white * crackle * 0.5) * envelope;
    const crack = white * Math.exp(-u / 0.025) * 0.8 + thump(u) * Math.exp(-u / 0.12);
    return Math.tanh((release + roar + crack) * 1.4);
  });
};

// Short rising seeker tone when a missile locks on.
const renderSeeker = () => {
  let phase = 0;
  return render(0.32, (t) => {
    phase += (2 * Math.PI * (t < 0.1 ? 900 : 1350)) / SAMPLE_RATE;
    const gate = t > 0.08 && t < 0.1 ? 0 : Math.min(1, t / 0.005);
    return Math.tanh(1.8 * Math.sin(phase)) * gate * Math.min(1, (0.32 - t) / 0.1);
  });
};

// Distant pop of a 20mm shell bursting.
const renderShellPop = () => {
  const thump = createThump(180, 60, 0.03);
  let low = 0;
  return render(0.3, (t) => {
    low += lowPass(300 + 2000 * Math.exp(-t / 0.03)) * (noise() - low);
    return Math.tanh((low * 3 + thump(t) * 0.7) * Math.exp(-t / 0.07) * 1.5);
  });
};

// A heavy machine gun fired from a boat, heard across the water.
const renderBoatGun = () => {
  const thump = createThump(150, 55, 0.02);
  let low = 0;
  return render(0.22, (t) => {
    low += lowPass(400 + 2600 * Math.exp(-t / 0.012)) * (noise() - low);
    return Math.tanh((low * 3.2 * Math.exp(-t / 0.035) + thump(t) * Math.exp(-t / 0.05)) * 1.6);
  });
};

// A bullet striking the airframe: a hard tick, a knock through the structure and ringing metal.
const renderHullHit = () => {
  const knock = createThump(420, 140, 0.012);
  return render(0.32, (t) => {
    const tick = noise() * Math.exp(-t / 0.004);
    const ring =
      Math.sin(2 * Math.PI * 1730 * t) * 0.5 + Math.sin(2 * Math.PI * 2890 * t) * 0.3 + Math.sin(2 * Math.PI * 4410 * t) * 0.2;
    return Math.tanh((tick * 1.4 + knock(t) * Math.exp(-t / 0.03) + ring * Math.exp(-t / 0.07) * 0.8) * 1.4);
  });
};

// Hydraulics pushing the landing gear out, ending with the clunk of the locks.
const GEAR_LOCK = 1.5;
const renderGearDown = () => {
  const clunk = createThump(190, 60, 0.04);
  let low = 0;
  let phase = 0;
  return render(2, (t) => {
    const white = noise();
    low += lowPass(900) * (white - low);
    phase += (2 * Math.PI * (380 + 140 * Math.min(1, t / 0.5))) / SAMPLE_RATE;
    const running = Math.min(1, t / 0.15) * (t < GEAR_LOCK ? 1 : Math.exp(-(t - GEAR_LOCK) / 0.05));
    const motor = (Math.sin(phase) * 0.12 + Math.sin(phase * 2.01) * 0.05 + low * 0.6) * running;
    const u = t - GEAR_LOCK;
    const lock = u < 0 ? 0 : (clunk(u) * 1.2 + white * 0.4 * Math.exp(-u / 0.012)) * Math.exp(-u / 0.09);
    return Math.tanh((motor + lock) * 1.3);
  });
};

// The main wheels bite one after the other with a screech, then the nose wheel follows.
const NOSE_TOUCH = 1.3;
const WHEELS = [
  { at: 0, strength: 1, pitch: 1500 },
  { at: 0.11, strength: 0.85, pitch: 1750 },
  { at: NOSE_TOUCH, strength: 0.5, pitch: 2100 },
];
const renderTouchdown = () => {
  const wheels = WHEELS.map((w) => ({
    ...w,
    thump: createThump(130, 42, 0.05),
    tone: createResonator(w.pitch, 0.004),
    phase: 0,
  }));
  return render(2.2, (t) => {
    const white = noise();
    let sum = 0;
    for (const w of wheels) {
      const u = t - w.at;
      if (u < 0) continue;
      // Rubber spinning up to speed: a squeal that falls in pitch as the tyre grips.
      w.phase += (2 * Math.PI * w.pitch * (0.7 + 0.3 * Math.exp(-u / 0.08)) * (1 + white * 0.04)) / SAMPLE_RATE;
      const screech = (w.tone(white) * 9 + Math.sin(w.phase) * 0.35) * Math.min(1, u / 0.008) * Math.exp(-u / 0.13);
      const impact = w.thump(u) * Math.exp(-u / 0.11) * 1.3;
      sum += (screech + impact) * w.strength;
    }
    return Math.tanh(sum * 1.4);
  });
};

// Tyres drumming along the runway, the joints slowing down as the jet brakes to a stop.
const ROLL_SECONDS = 5.6;
const renderRollout = () => {
  const joint = createThump(95, 45, 0.02);
  let low = 0;
  let grain = 0;
  let travelled = 0;
  let since = 1;
  return render(ROLL_SECONDS, (t) => {
    const white = noise();
    low += lowPass(170) * (white - low);
    grain += lowPass(1100) * (white - grain);
    const speed = Math.max(0, 1 - t / ROLL_SECONDS);
    travelled += (speed * 8) / SAMPLE_RATE;
    since += 1 / SAMPLE_RATE;
    if (travelled >= 1) {
      travelled -= 1;
      since = 0;
    }
    const bump = joint(since) * Math.exp(-since / 0.035) * 0.7;
    const roll = (low * 4 + grain * 0.35) * Math.pow(speed, 0.7) + bump * Math.min(1, speed * 4);
    return Math.tanh(roll * Math.min(1, t / 0.2) * 1.2);
  });
};

const renderers: Record<SoundName, () => Float32Array> = {
  gearDown: renderGearDown,
  touchdown: renderTouchdown,
  rollout: renderRollout,
  vulcan: renderVulcan,
  vulcanTail: renderVulcanTail,
  missile: renderMissile,
  seeker: renderSeeker,
  shellPop: renderShellPop,
  boatGun: renderBoatGun,
  hullHit: renderHullHit,
  flarePop: renderFlarePop,
  flareBurn: renderFlareBurn,
  lockBeep: renderLockBeep,
  alarm: renderAlarm,
  flyby: renderFlyby,
  thud: renderThud,
  gun: renderGun,
  rocket: renderRocket,
  explosion: renderExplosion,
  crackle: renderCrackle,
};

export type SoundChannel = "drone" | "effects" | "radio";
export type SoundSettings = Record<SoundChannel, boolean>;

const SETTINGS_KEY = "dronewars.sound";
const JET_VOLUME = 0.18;
const JET_UPDATE_SECONDS = 0.08;

interface JetLayer {
  filter: BiquadFilterNode;
  gain: GainNode;
}

interface JetEngine {
  rumble: JetLayer;
  roar: JetLayer;
  hiss: JetLayer;
  crackle: JetLayer;
  turbines: OscillatorNode[];
  turbineGain: GainNode;
  level: GainNode;
  lastUpdate: number;
}
const loadSettings = (): SoundSettings => {
  const settings = { drone: true, effects: true, radio: true };
  try {
    const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}");
    if (typeof saved?.drone === "boolean") settings.drone = saved.drone;
    if (typeof saved?.effects === "boolean") settings.effects = saved.effects;
    if (typeof saved?.radio === "boolean") settings.radio = saved.radio;
  } catch {
    // Storage can be unavailable; fall back to defaults.
  }
  return settings;
};

let settings = loadSettings();
const listeners = new Set<() => void>();

let context: AudioContext | null = null;
let output: GainNode | null = null;
let droneOutput: GainNode | null = null;
let radioOutput: GainNode | null = null;
let radioSource: AudioBufferSourceNode | null = null;
const RADIO_VOLUME = 0.9;
const RADIO_DUCKING = 0.45;

const effectsLevel = () => (settings.effects ? (radioSource ? RADIO_DUCKING : 1) : 0);
let engine: JetEngine | null = null;
let buffers: Partial<Record<SoundName, AudioBuffer>> = {};
let voices = 0;
let unlockedAt = 0;

export const getSoundSettings = () => settings;

export const subscribeSoundSettings = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// Looping noise whose end is crossfaded into its start.
const noiseLoop = (ctx: AudioContext, seconds: number, sample: () => number) => {
  const length = Math.floor(seconds * SAMPLE_RATE);
  const fade = Math.floor(0.25 * SAMPLE_RATE);
  const raw = new Float32Array(length + fade);
  for (let i = 0; i < raw.length; i++) raw[i] = sample();
  const buffer = ctx.createBuffer(1, length, SAMPLE_RATE);
  const data = buffer.getChannelData(0);
  let sum = 0;
  for (let i = 0; i < length; i++) {
    const k = i < fade ? i / fade : 1;
    data[i] = i < fade ? raw[i] * Math.sqrt(k) + raw[length + i] * Math.sqrt(1 - k) : raw[i];
    sum += data[i] * data[i];
  }
  const scale = 0.3 / Math.sqrt(sum / length || 1);
  for (let i = 0; i < length; i++) data[i] *= scale;
  return buffer;
};

// Twin turbofans: deep exhaust rumble, a broad roar, rushing air, turbine whine
// and the tearing crackle of afterburner.
const createJetEngine = (ctx: AudioContext, destination: AudioNode): JetEngine => {
  const level = ctx.createGain();
  level.gain.value = 0;
  level.connect(destination);

  let brown = 0;
  const brownNoise = noiseLoop(ctx, 5, () => (brown = (brown + 0.03 * noise()) / 1.03));
  let b0 = 0, b1 = 0, b2 = 0;
  const pinkNoise = noiseLoop(ctx, 4, () => {
    const w = noise();
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.95 * b2 + w * 0.048;
    return b0 + b1 + b2 + w * 0.02;
  });
  let pop = 0;
  let sign = 1;
  const crackleNoise = noiseLoop(ctx, 3.5, () => {
    if (Math.random() < 0.006) {
      pop = 0.3 + Math.random() * 0.7;
      sign = Math.random() < 0.5 ? -1 : 1;
    }
    pop *= 0.992;
    return sign * pop * (0.6 + 0.4 * Math.random()) + noise() * 0.05;
  });

  const layer = (buffer: AudioBuffer, type: BiquadFilterType, frequency: number, q: number, pan: number) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    if (pan && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(level);
    } else {
      gain.connect(level);
    }
    source.start(0, Math.random() * buffer.duration);
    return { filter, gain };
  };

  const turbineGain = ctx.createGain();
  turbineGain.gain.value = 0;
  turbineGain.connect(level);
  // One slightly detuned whine per engine.
  const turbines = [0, 1].map((i) => {
    const oscillator = ctx.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.value = 2400 + i * 37;
    oscillator.connect(turbineGain);
    oscillator.start();
    return oscillator;
  });

  return {
    rumble: layer(brownNoise, "lowpass", 220, 0.7, 0),
    roar: layer(pinkNoise, "bandpass", 700, 0.5, -0.15),
    hiss: layer(pinkNoise, "highpass", 2500, 0.5, 0.15),
    crackle: layer(crackleNoise, "bandpass", 900, 0.6, 0),
    turbines,
    turbineGain,
    level,
    lastUpdate: 0,
  };
};

const createContext = () => {
  const AudioContextClass =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;

  const ctx = new AudioContextClass();
  const master = ctx.createGain();
  master.gain.value = MASTER_VOLUME;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 8;
  master.connect(limiter);
  limiter.connect(ctx.destination);

  const effectsBus = ctx.createGain();
  effectsBus.gain.value = settings.effects ? 1 : 0;
  effectsBus.connect(master);
  const droneBus = ctx.createGain();
  droneBus.gain.value = settings.drone ? 1 : 0;
  droneBus.connect(master);
  // The radio bypasses the shared limiter so gunfire can't drown it out.
  const radioBus = ctx.createGain();
  radioBus.gain.value = settings.radio ? RADIO_VOLUME : 0;
  radioBus.connect(ctx.destination);

  buffers = {};
  (Object.keys(renderers) as SoundName[]).forEach((name) => {
    const data = renderers[name]();
    const buffer = ctx.createBuffer(1, data.length, SAMPLE_RATE);
    buffer.getChannelData(0).set(data);
    buffers[name] = buffer;
  });

  engine = createJetEngine(ctx, droneBus);
  context = ctx;
  output = effectsBus;
  droneOutput = droneBus;
  radioOutput = radioBus;
  voices = 0;
};

// Browsers only allow audio after a user gesture, so call this from an input handler.
// Held while the game itself is paused, so input can't wake the audio.
let audioHeld = false;

export const unlockAudio = () => {
  if (audioHeld) return;
  try {
    if (!context) createContext();
    if (context && context.state !== "running") {
      unlockedAt = performance.now();
      context.resume().catch(() => undefined);
    }
  } catch {
    disposeAudio();
  }
};

let vulcan: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

let rotor: GainNode | null = null;

// Thumping of the helicopter rotor; level runs from 0 to 1.
export const updateRotorSound = (level: number) => {
  if (!context || !output) return;
  if (!rotor) {
    if (level <= 0.01) return;
    let brown = 0;
    const buffer = noiseLoop(context, 2, () => (brown = (brown + 0.05 * noise()) / 1.05));
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const ph = ((i / SAMPLE_RATE) * 11) % 1;
      data[i] *= 0.15 + Math.exp(-ph * 7) * 1.6;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 600;
    rotor = context.createGain();
    rotor.gain.value = 0;
    source.connect(filter);
    filter.connect(rotor);
    rotor.connect(output);
    source.start();
  }
  rotor.gain.setTargetAtTime(level * 0.5, context.currentTime, 0.2);
};

export const disposeAudio = () => {
  vulcan = null;
  rotor = null;
  context?.close().catch(() => undefined);
  context = null;
  output = null;
  droneOutput = null;
  radioOutput = null;
  radioSource = null;
  engine = null;
  buffers = {};
  voices = 0;
};

export const setAudioPaused = (paused: boolean) => {
  if (!context) return;
  (paused || audioHeld ? context.suspend() : context.resume()).catch(() => undefined);
};

export const holdAudio = (held: boolean) => {
  audioHeld = held;
  if (held) setAudioPaused(true);
  else if (!document.hidden) unlockAudio();
};

export const setSoundSettings = (next: SoundSettings) => {
  settings = next;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // The choice still applies for this session.
  }
  if (context) {
    output?.gain.setTargetAtTime(effectsLevel(), context.currentTime, 0.03);
    radioOutput?.gain.setTargetAtTime(next.radio ? RADIO_VOLUME : 0, context.currentTime, 0.03);
    droneOutput?.gain.setTargetAtTime(next.drone ? 1 : 0, context.currentTime, 0.08);
  }
  listeners.forEach((listener) => listener());
};

export const stopRadio = () => {
  if (!radioSource) return;
  radioSource.stop();
  radioSource = null;
  if (context) output?.gain.setTargetAtTime(effectsLevel(), context.currentTime, 0.2);
};

// Returns false when audio isn't available yet.
export const playRadio = (buffer: AudioBuffer) => {
  if (!settings.radio) return true;
  if (!context || !radioOutput || context.state !== "running") return false;
  stopRadio();
  const ctx = context;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(radioOutput);
  radioSource = source;
  output?.gain.setTargetAtTime(effectsLevel(), ctx.currentTime, 0.1);
  source.onended = () => {
    source.disconnect();
    if (radioSource !== source) return;
    radioSource = null;
    output?.gain.setTargetAtTime(effectsLevel(), ctx.currentTime, 0.3);
  };
  source.start();
  return true;
};

// throttle runs from 0 (idle) to 1; burner is afterburner strength from 0 to 1.
export const updateEngineSound = (throttle: number, burner = 0) => {
  if (!context || !engine || !settings.drone) return;
  const now = context.currentTime;
  if (now - engine.lastUpdate < JET_UPDATE_SECONDS) return;
  engine.lastUpdate = now;

  const load = Math.min(1, Math.max(0, throttle) + burner * 0.4);
  // Slow, uneven surging of the exhaust.
  const surge = Math.sin(now * 0.7) * 0.5 + Math.sin(now * 1.9 + 1) * 0.3 + Math.sin(now * 4.3) * 0.2;
  // Turbines spool up and down gradually.
  const set = (param: AudioParam, value: number, time = 0.6) => param.setTargetAtTime(value, now, time);

  set(engine.rumble.filter.frequency, 160 + load * 220);
  set(engine.rumble.gain.gain, 1.1 + load * 0.9 + surge * 0.1);
  set(engine.roar.filter.frequency, 450 + load * 900 + surge * 60);
  set(engine.roar.gain.gain, 0.5 + load * 0.9 + surge * 0.08);
  set(engine.hiss.gain.gain, 0.15 + load * 0.5);
  set(engine.crackle.gain.gain, burner * 1.1, 0.15);
  engine.turbines.forEach((osc, i) => set(osc.frequency, 1800 + load * 1800 + i * 41, 1.2));
  set(engine.turbineGain.gain, 0.012 + load * 0.01);
  set(engine.level.gain, JET_VOLUME * (0.55 + load * 0.6 + burner * 0.5), 0.3);
};

const play = (name: SoundName, { volume = 1, rate = 1, pan = 0, delay = 0 }: PlayOptions = {}) => {
  const buffer = buffers[name];
  if (!settings.effects) return;
  if (!context || !output || !buffer || voices >= MAX_VOICES) return;
  // Avoid queueing sounds that would all burst out once audio resumes.
  if (context.state !== "running" && performance.now() - unlockedAt > RESUME_GRACE_MS) return;

  const ctx = context;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;

  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(gain);

  let last: AudioNode = gain;
  if (pan !== 0 && ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    gain.connect(panner);
    last = panner;
  }
  last.connect(output);

  voices++;
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    last.disconnect();
    if (context === ctx) voices--;
  };
  source.start(ctx.currentTime + delay);
};

const vary = (amount: number) => 1 + noise() * amount;

export const playGunSound = () => play("gun", { volume: 0.4, rate: vary(0.08) });

export const playRocketSound = () => play("rocket", { volume: 0.8, rate: vary(0.04) });

// Starts or stops the continuous roar of the fighter's rotary cannon.
export const setVulcanFiring = (firing: boolean) => {
  if (firing === !!vulcan) return;
  if (!context || !output) return;
  const now = context.currentTime;
  if (firing) {
    const buffer = buffers.vulcan;
    if (!buffer || !settings.effects || context.state !== "running") return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    // The barrels take a moment to spin up to full rate.
    source.playbackRate.setValueAtTime(0.75, now);
    source.playbackRate.linearRampToValueAtTime(1, now + 0.1);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.55, now + 0.015);
    source.connect(gain);
    gain.connect(output);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start(now, Math.random() * 0.9);
    vulcan = { source, gain };
    return;
  }
  if (!vulcan) return;
  vulcan.gain.gain.cancelScheduledValues(now);
  vulcan.gain.gain.setTargetAtTime(0, now, 0.02);
  vulcan.source.stop(now + 0.12);
  vulcan = null;
  play("vulcanTail", { volume: 0.4 });
};

export const playGearSound = () => play("gearDown", { volume: 0.55 });

export const playTouchdownSound = () => {
  play("touchdown", { volume: 0.9 });
  play("rollout", { volume: 0.6, delay: 0.1 });
};

export const playMissileLaunchSound = () => play("missile", { volume: 0.85, rate: vary(0.04) });

export const playSeekerSound = () => play("seeker", { volume: 0.12 });

let lastShellPop = 0;
export const playShellPopSound = (distance: number) => {
  const now = performance.now();
  if (now - lastShellPop < 110) return;
  lastShellPop = now;
  const falloff = Math.max(0.3, 1 / (1 + Math.max(0, distance - 100) / 500));
  play("shellPop", { volume: 0.3 * falloff, rate: vary(0.2), pan: noise() * 0.3 });
};

let lastBoatGun = 0;
export const playBoatGunSound = (distance: number) => {
  const now = performance.now();
  if (now - lastBoatGun < 90) return;
  lastBoatGun = now;
  const falloff = Math.max(0.3, 1 / (1 + Math.max(0, distance - 200) / 600));
  play("boatGun", { volume: 0.28 * falloff, rate: vary(0.1), pan: noise() * 0.3 });
};

let lastHullHit = 0;
export const playHullHitSound = (pan: number) => {
  const now = performance.now();
  if (now - lastHullHit < 70) return;
  lastHullHit = now;
  play("hullHit", { volume: 0.65, rate: vary(0.25), pan });
};

// `count` pairs of flares, one to each side, `interval` seconds apart.
export const playFlareSound = (count: number, interval: number) => {
  for (let i = 0; i < count; i++) {
    play("flarePop", { volume: 0.7, rate: vary(0.12), pan: i % 2 ? 0.5 : -0.5, delay: i * interval });
  }
  play("flareBurn", { volume: 0.35, delay: 0.05 });
};

export const playLockBeep = (progress: number) =>
  play("lockBeep", { volume: 0.22, rate: 1 + progress * 0.25 });

export const playMissileAlarm = () => play("alarm", { volume: 0.2 });

export const playEnemyLaunchSound = (pan: number) =>
  play("rocket", { volume: 0.7, rate: 0.7, pan });

export const playManeuverSound = () => play("flyby", { volume: 0.5, rate: 0.7 });

export const playFlybySound = (pan: number) => play("flyby", { volume: 0.9, pan });

export const playAirburstSound = (distance: number, pan: number) => {
  const falloff = Math.max(0.35, 1 / (1 + Math.max(0, distance - 60) / 300));
  play("explosion", { volume: falloff * 0.8, rate: 1.25 * vary(0.06), pan });
};

export const playBodyFallSound = (distance: number, pan: number, delay = 0.95) => {
  const falloff = Math.max(0.35, 1 / (1 + Math.max(0, distance - 100) / 600));
  play("thud", { volume: falloff * 0.6, rate: vary(0.1), pan, delay });
};

export const playVehicleBlastSound = (distance: number, pan: number) => {
  const falloff = Math.max(0.4, 1 / (1 + Math.max(0, distance - 100) / 600));
  play("explosion", { volume: falloff * 0.9, rate: 1.05 * vary(0.06), pan });
};

export const playBlastSound = (distance: number, pan: number) => {
  const falloff = Math.max(0.5, 1 / (1 + Math.max(0, distance - 150) / 900));
  play("explosion", { volume: falloff * 1.2, rate: 0.75 * vary(0.05), pan });
  play("explosion", { volume: falloff * 0.8, rate: 0.5 * vary(0.05), pan });
  play("crackle", { volume: falloff * 0.4, rate: 0.7, pan });
};
