export type RadioCommandId =
  | "hostage-brief"
  | "hostage-alert"
  | "missile-launch"
  | "return"
  | "mission-brief"
  | "objective-soldiers"
  | "objective-vehicles"
  | "hostage-half"
  | "hostage-final"
  | "damaged"
  | "critical"
  | "heli-hunt"
  | "bandits"
  | "bandit-lock"
  | "bandit-down"
  | "bandits-clear"
  | "boats"
  | "boats-clear"
  | "rtb"
  | "cleared-land"
  | "abandon-warning"
  | "won"
  | "lost-hostage"
  | "lost-extracted"
  | "lost-crash"
  | "lost-abandon"
  | "soldiers-10"
  | "soldiers-25"
  | "soldiers-40"
  | "vehicles-3"
  | "vehicles-5"
  | "vehicles-8";

export interface RadioCommand {
  id: RadioCommandId;
  text: string;
  hint: string;
  tone?: "urgent" | "calm";
}

export const RADIO_COMMANDS: Record<RadioCommandId, RadioCommand> = {
  "soldiers-10": {
    id: "soldiers-10",
    text: "Ten hostiles down, Raptor. Keep it up.",
    hint: "Soldiers 10/50",
  },
  "soldiers-25": {
    id: "soldiers-25",
    text: "Twenty-five down. You're halfway through their infantry.",
    hint: "Soldiers 25/50",
  },
  "soldiers-40": {
    id: "soldiers-40",
    text: "Forty hostiles eliminated. Ten more to go!",
    hint: "Soldiers 40/50",
  },
  "vehicles-3": {
    id: "vehicles-3",
    text: "Three vehicles destroyed. Good shooting, Raptor.",
    hint: "Vehicles 3/10",
  },
  "vehicles-5": {
    id: "vehicles-5",
    text: "Five vehicles down. That's halfway on the convoys.",
    hint: "Vehicles 5/10",
  },
  "vehicles-8": {
    id: "vehicles-8",
    text: "Eight vehicles wrecked. Just two left!",
    hint: "Vehicles 8/10",
  },
  "mission-brief": {
    id: "mission-brief",
    text: "Raptor, this is Overlord. Take out fifty hostiles and ten convoy vehicles. The hostages are being moved to an enemy helicopter base. Finish the job before they get there!",
    hint: "Kill 50 soldiers and destroy 10 vehicles",
  },
  "objective-soldiers": {
    id: "objective-soldiers",
    text: "Good work, Raptor. Enemy infantry is down.",
    hint: "Infantry objective complete",
  },
  "objective-vehicles": {
    id: "objective-vehicles",
    text: "Raptor, the convoys are crippled.",
    hint: "Convoy objective complete",
  },
  "hostage-half": {
    id: "hostage-half",
    text: "Raptor, the hostages are halfway to the extraction point. Pick up the pace!",
    hint: "Hostages halfway to extraction",
  },
  "hostage-final": {
    id: "hostage-final",
    text: "Raptor, they're almost at the helicopter! Move, move!",
    hint: "Extraction imminent",
    tone: "urgent",
  },
  "damaged": {
    id: "damaged",
    text: "Raptor, you've been hit! Watch those missiles!",
    hint: "Use C for flares or break hard",
    tone: "urgent",
  },
  "critical": {
    id: "critical",
    text: "Raptor, you're badly damaged! One more hit and you're gone!",
    hint: "One hit remaining",
    tone: "urgent",
  },
  "heli-hunt": {
    id: "heli-hunt",
    text: "Outstanding work, Raptor. Ground forces have the hostages. One last target. Destroy the enemy helicopter at their base. Follow the waypoint.",
    hint: "Follow the green path to the helicopter base",
  },
  "bandits": {
    id: "bandits",
    text: "Raptor, Overlord! Bandits, bandits! Enemy Mirage fighters in sight near the base. Shoot them down before you go for that helicopter!",
    hint: "Shoot down the enemy fighters",
    tone: "urgent",
  },
  "bandit-lock": {
    id: "bandit-lock",
    text: "Raptor, a bandit has lock on you! Break! Break!",
    hint: "Turn hard, and be ready with C for flares",
    tone: "urgent",
  },
  "bandit-down": {
    id: "bandit-down",
    text: "Splash one! Good kill, Raptor. Stay sharp, there's still a bandit out there.",
    hint: "Enemy fighter down",
  },
  "bandits-clear": {
    id: "bandits-clear",
    text: "Nice shooting, Raptor. The skies are clear. Now finish the job. Take out that helicopter.",
    hint: "Destroy the helicopter",
    tone: "calm",
  },
  boats: {
    id: "boats",
    text: "Raptor, fast attack boats off the island! They are firing on you. Sink all three before you land!",
    hint: "Sink the attack boats",
    tone: "urgent",
  },
  "boats-clear": {
    id: "boats-clear",
    text: "All three boats sunk. Nice shooting, Raptor. The approach is yours.",
    hint: "Follow the green path to the airbase",
    tone: "calm",
  },
  "rtb": {
    id: "rtb",
    text: "Helicopter destroyed. Mission complete, Raptor. Return to base and land.",
    hint: "Follow the green path to the airbase",
  },
  "cleared-land": {
    id: "cleared-land",
    text: "Raptor, you're cleared to land.",
    hint: "Autopilot engaged",
    tone: "calm",
  },
  "abandon-warning": {
    id: "abandon-warning",
    text: "Raptor, the mission isn't over! Turn away from the runway!",
    hint: "Landing now fails the mission",
    tone: "urgent",
  },
  "won": {
    id: "won",
    text: "Welcome home, Raptor. Outstanding flying.",
    hint: "Mission accomplished",
    tone: "calm",
  },
  "lost-hostage": {
    id: "lost-hostage",
    text: "The hostages are gone, Raptor. Mission failed.",
    hint: "Mission failed",
    tone: "calm",
  },
  "lost-extracted": {
    id: "lost-extracted",
    text: "The helicopter is away with the hostages. We lost them.",
    hint: "Mission failed",
    tone: "calm",
  },
  "lost-crash": {
    id: "lost-crash",
    text: "Raptor is down! We've lost Raptor!",
    hint: "Mission failed",
    tone: "urgent",
  },
  "lost-abandon": {
    id: "lost-abandon",
    text: "Raptor, you abandoned the mission. Stand down.",
    hint: "Mission failed",
    tone: "calm",
  },
  "hostage-brief": {
    id: "hostage-brief",
    text: "Raptor, hostages in the marked convoy. Do not fire!",
    hint: "Do not fire on the marked convoy",
  },
  "hostage-alert": {
    id: "hostage-alert",
    text: "Cease fire! Cease fire! Raptor, stop shooting! There are hostages in that convoy! Hold your fire, now!",
    hint: "Stop firing at the hostage convoy",
    tone: "urgent",
  },
  "missile-launch": {
    id: "missile-launch",
    text: "Missile launch! Pop flares, Raptor! Flares now!",
    hint: "Press C for flares, or break hard",
    tone: "urgent",
  },
  return: {
    id: "return",
    text: "Raptor, you are leaving the combat zone! Turn back and follow the waypoint! Over!",
    hint: "Follow the green path back to the convoys",
  },
};

const RATE = 24000;
const LEAD_IN = 0.4;
const TAIL = 0.5;
const MAX_PAUSE = 0.16;

const noise = () => Math.random() * 2 - 1;
const samples = (seconds: number) => Math.floor(seconds * RATE);
const rand = (min: number, max: number) => min + Math.random() * (max - min);

type FilterType = "highpass" | "lowpass" | "peak";

// RBJ biquad filter applied in place.
const biquad = (data: Float32Array, type: FilterType, freq: number, q = 0.707, gainDb = 0) => {
  const w = (2 * Math.PI * freq) / RATE;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (type === "peak") {
    const a = Math.pow(10, gainDb / 40);
    [b0, b1, b2, a0, a1, a2] = [1 + alpha * a, -2 * cos, 1 - alpha * a, 1 + alpha / a, -2 * cos, 1 - alpha / a];
  } else {
    const k = type === "lowpass" ? 1 - cos : 1 + cos;
    [b0, b1, b2] = type === "lowpass" ? [k / 2, k, k / 2] : [k / 2, -k, k / 2];
    [a0, a1, a2] = [1 + alpha, -2 * cos, 1 - alpha];
  }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
};

const bandLimit = (data: Float32Array, low = 380, high = 3200) => {
  biquad(data, "highpass", low);
  biquad(data, "highpass", low);
  biquad(data, "lowpass", high, 1.2);
  biquad(data, "lowpass", high * 1.15);
};

const normalize = (data: Float32Array, target = 1) => {
  let peak = 1e-6;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  for (let i = 0; i < data.length; i++) data[i] *= target / peak;
  return data;
};

// Trims silence and shortens long pauses for a clipped, urgent delivery.
const tighten = (data: Float32Array) => {
  const frame = samples(0.01);
  const frames = Math.floor(data.length / frame);
  const loud: boolean[] = [];
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = 0; i < frame; i++) sum += data[f * frame + i] ** 2;
    loud.push(Math.sqrt(sum / frame) > 0.008);
  }
  const first = Math.max(0, loud.indexOf(true) - 2);
  const last = Math.min(frames - 1, loud.lastIndexOf(true) + 4);
  const maxGap = Math.round(MAX_PAUSE * 100);
  const out = new Float32Array(data.length);
  let length = 0;
  let f = first;
  while (f <= last) {
    let end = f;
    while (end <= last && loud[end] === loud[f]) end++;
    const count = end - f;
    const keep = loud[f] ? count : Math.min(count, maxGap);
    const head = Math.ceil(keep / 2);
    for (let k = 0; k < keep; k++) {
      const source = k < head || keep === count ? f + k : end - (keep - k);
      out.set(data.subarray(source * frame, (source + 1) * frame), length);
      length += frame;
    }
    f = end;
  }
  return out.slice(0, length);
};

type Tone = RadioCommand["tone"];

const shapeVoice = (voice: Float32Array, tone: Tone) => {
  const drive = tone === "urgent" ? 7 : tone === "calm" ? 2.6 : 4.5;
  bandLimit(voice, 320, 3600);
  // Chest and bite so the delivery sounds forceful.
  biquad(voice, "peak", 650, 1, 4);
  biquad(voice, "peak", 1900, 0.9, 8);
  normalize(voice);

  let env = 0;
  for (let i = 0; i < voice.length; i++) {
    const v = voice[i];
    const level = Math.abs(v);
    env += (level - env) * (level > env ? 0.02 : 0.0008);
    const gain = Math.min(10, 0.35 / Math.max(env, 0.03));
    const driven = v * gain * drive;
    // Asymmetric clipping adds grit.
    voice[i] = driven > 0 ? Math.tanh(driven) : Math.tanh(driven * 1.4) * 0.8;
  }

  // Blend in a crushed copy for digital radio texture.
  let held = 0;
  for (let i = 0; i < voice.length; i++) {
    if (i % 3 === 0) held = Math.round(voice[i] * 10) / 10;
    voice[i] = voice[i] * 0.78 + held * 0.22;
  }

  // Short comb resonance of a small speaker.
  const delay = samples(0.0023);
  for (let i = delay; i < voice.length; i++) voice[i] += voice[i - delay] * 0.25;

  bandLimit(voice);
  return normalize(voice, tone === "urgent" ? 0.95 : 0.75);
};

const makeStatic = (length: number) => {
  const hiss = new Float32Array(length);
  let crackle = 0;
  for (let i = 0; i < length; i++) {
    if (Math.random() < 0.0012) crackle = rand(0.5, 1);
    crackle *= 0.992;
    hiss[i] = noise() * (1 + crackle * 4);
  }
  bandLimit(hiss, 500, 3800);
  // Fixed loudness keeps the static clearly audible but under the voice.
  let sum = 0;
  for (let i = 0; i < length; i++) sum += hiss[i] * hiss[i];
  const scale = 0.2 / Math.sqrt(sum / Math.max(length, 1) || 1);
  for (let i = 0; i < length; i++) hiss[i] *= scale;
  return hiss;
};

// Muffled booms and gunfire picked up behind the speaker.
const makeBattlefield = (length: number) => {
  const bed = new Float32Array(length);
  const seconds = length / RATE;
  const add = (start: number, duration: number, level: number) => {
    const from = samples(start);
    const count = samples(duration);
    for (let i = 0; i < count && from + i < length; i++) {
      bed[from + i] += noise() * level * Math.exp((-5 * i) / count);
    }
  };
  for (let t = rand(0.3, 1.2); t < seconds; t += rand(1.5, 2.8)) add(t, 1.2, 1.6);
  for (let t = rand(0.5, 1.5); t < seconds; t += rand(1.4, 2.5)) {
    const shots = Math.floor(rand(3, 7));
    for (let s = 0; s < shots; s++) add(t + s * 0.09, 0.08, 0.7);
  }
  biquad(bed, "lowpass", 1100);
  biquad(bed, "highpass", 250);
  return normalize(bed, 1);
};

const addTone = (out: Float32Array, start: number, duration: number, freq: number, level: number) => {
  const from = samples(start);
  const count = samples(duration);
  for (let i = 0; i < count && from + i < out.length; i++) {
    const fade = Math.min(1, i / 80, (count - i) / 80);
    out[from + i] += Math.tanh(2 * Math.sin((2 * Math.PI * freq * i) / RATE)) * level * fade;
  }
};

// Turns clean speech into a gritty, film-style battlefield radio transmission.
const toRadio = (speech: Float32Array, tone: Tone) => {
  const voice = shapeVoice(tighten(speech), tone);
  const battleLevel = tone === "urgent" ? 0.5 : tone === "calm" ? 0.15 : 0.35;
  const lead = samples(LEAD_IN);
  const tail = samples(TAIL);
  const length = lead + voice.length + tail;
  const out = new Float32Array(length);
  const hiss = makeStatic(length);
  const battle = makeBattlefield(length);

  let env = 0;
  let fade = 1;
  let fadeTarget = 1;
  let whistle = 0;
  const whistleBase = rand(1100, 1700);

  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    if (i < lead) {
      // Key-up click and burst of static.
      out[i] = hiss[i] * (0.15 + 0.5 * Math.exp(-t / 0.07)) + (t < 0.004 ? 0.4 : 0);
    } else if (i < lead + voice.length) {
      const v = voice[i - lead];
      env = Math.max(Math.abs(v), env * 0.999);
      // Signal strength wanders, with the occasional brief dropout.
      if (i % samples(0.12) === 0) fadeTarget = Math.random() < 0.05 ? 0.45 : rand(0.85, 1);
      fade += (fadeTarget - fade) * 0.004;
      whistle += (2 * Math.PI * (whistleBase + 250 * Math.sin(t * 2.1))) / RATE;
      const interference = Math.sin(whistle) * 0.012 * Math.max(0, Math.sin(t * 1.3));
      const staticLevel = 0.14 + env * 0.14 + (1 - fade) * 0.3;
      out[i] = v * fade + hiss[i] * staticLevel + battle[i] * battleLevel + interference;
    } else {
      // Squelch tail when the transmitter is released.
      const u = (i - lead - voice.length) / RATE;
      out[i] = u < 0.14 ? hiss[i] * 0.14 : u < 0.42 ? hiss[i] * 0.5 * Math.min(1, (0.42 - u) / 0.04) : 0;
    }
  }

  // Encrypted-channel chirp on key-up and a roger beep on release.
  [1250, 1650, 1250, 1900].forEach((freq, i) => addTone(out, 0.1 + i * 0.05, 0.04, freq, 0.12));
  addTone(out, (lead + voice.length) / RATE + 0.02, 0.1, 1000, 0.14);

  for (let i = 0; i < length; i++) out[i] = Math.tanh(out[i] * 1.3) * 0.9;
  return out;
};

const cache = new Map<RadioCommandId, Promise<AudioBuffer>>();

export const loadRadioCommand = (id: RadioCommandId) => {
  let pending = cache.get(id);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(`${import.meta.env.BASE_URL}audio/radio-${id}.mp3`);
      if (!response.ok) throw new Error(`Missing radio line ${id}`);
      const decoder = new OfflineAudioContext(1, 1, RATE);
      const decoded = await decoder.decodeAudioData(await response.arrayBuffer());
      const data = toRadio(decoded.getChannelData(0), RADIO_COMMANDS[id].tone);
      const buffer = new AudioBuffer({ length: data.length, sampleRate: RATE, numberOfChannels: 1 });
      buffer.getChannelData(0).set(data);
      return buffer;
    })();
    pending.catch(() => cache.delete(id));
    cache.set(id, pending);
  }
  return pending;
};
