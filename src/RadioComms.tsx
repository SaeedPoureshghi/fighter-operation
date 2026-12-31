import { useEffect, useState } from "react";
import { combatState } from "./combatState";
import { isPaused, pausedTime } from "./gamePhase";
import { threat } from "./airDefense";
import { returnGuide } from "./returnGuide";
import { mission } from "./mission";
import { touchText } from "./touch";
import { RADIO_COMMANDS, RadioCommand, RadioCommandId, loadRadioCommand } from "./radioVoice";
import { getSoundSettings, playRadio, stopRadio, unlockAudio } from "./soundEffects";

const FIRST_DELAY_MS = 2500;
const LINGER_MS = 1200;

// Calls that cut in immediately. Everything else waits for the current call to finish.
const INTERRUPTS = new Set<RadioCommandId>(["hostage-alert", "missile-launch", "damaged", "critical", "rtb", "heli-hunt", "abandon-warning", "bandits", "bandit-down", "bandits-clear", "boats", "boats-clear"]);

// Every line is spoken at most once per mission, except the missile warning.
const RadioComms = () => {
  const [active, setActive] = useState<RadioCommand | null>(null);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const spoken = new Set<RadioCommandId>();
    // The radio clock stops while the map pauses the game.
    const clock = () => performance.now() - pausedTime();
    const startedAt = clock();
    let nextAt = startedAt + FIRST_DELAY_MS;
    let current: RadioCommandId | null = null;
    let endsAt = 0;
    let hideAt = 0;
    let token = 0;

    let briefed = mission.stage !== "combat";
    let warnedLaunchAt = threat.launchAt;
    let warnedLockAt = threat.lockAt;
    threat.holdFire = true;

    (Object.keys(RADIO_COMMANDS) as RadioCommandId[]).forEach((id) =>
      loadRadioCommand(id).catch(() => undefined)
    );
    // Some browsers allow audio without a gesture.
    unlockAudio();

    // Starts a transmission, cutting off whatever is playing.
    const transmit = async (id: RadioCommandId, canWait = false) => {
      const mine = ++token;
      spoken.add(id);
      current = id;
      endsAt = Infinity;
      hideAt = Infinity;
      let duration = 5000;
      try {
        const buffer = await loadRadioCommand(id);
        if (cancelled || mine !== token) return;
        duration = buffer.duration * 1000;
        // Give the player a moment to unlock audio before falling back to subtitles.
        if (!playRadio(buffer) && canWait && clock() - startedAt < FIRST_DELAY_MS + 6000) {
          current = null;
          hideAt = 0;
          nextAt = clock() + 1000;
          briefed = false;
          return;
        }
      } catch {
        // Still show the subtitle if the audio can't load.
      }
      if (cancelled || mine !== token) return;
      endsAt = clock() + duration;
      hideAt = endsAt + LINGER_MS;
      setActive(RADIO_COMMANDS[id]);
      setSpeaking(true);
    };

    const once = (id: RadioCommandId) => {
      if (spoken.has(id)) return false;
      transmit(id);
      return true;
    };

    const tick = () => {
      const now = clock();
      if (current && now >= endsAt) {
        current = null;
        setSpeaking(false);
      }
      if (!current && hideAt && now >= hideAt) {
        hideAt = 0;
        setActive(null);
      }
      // Let the opening briefing finish before launchers engage.
      threat.holdFire =
        getSoundSettings().radio && (!briefed || current === "mission-brief") && now - startedAt < 30000;
      if (document.hidden || isPaused()) return;
      if (!getSoundSettings().radio) {
        mission.radio.length = 0;
        return;
      }

      while (mission.radio.length && spoken.has(mission.radio[0])) mission.radio.shift();
      const queued = mission.radio[0];
      if (queued) {
        const over = mission.stage === "won" || mission.stage === "lost";
        if (over || (briefed && (!current || INTERRUPTS.has(queued)))) {
          briefed = true;
          mission.radio.shift();
          transmit(queued);
          return;
        }
      }
      if (!briefed && !current && now >= nextAt) {
        briefed = true;
        transmit("mission-brief", true);
        return;
      }
      if ((mission.stage !== "combat" && mission.stage !== "hunt") || !briefed) return;

      if (performance.now() - combatState.hostageFireAt < 1000 && once("hostage-alert")) return;
      // A fighter's lock is called every time; ground radar only shows on screen.
      if (threat.lockAt !== warnedLockAt) {
        warnedLockAt = threat.lockAt;
        if (threat.source === "bandit" && threat.phase === "lock") {
          transmit("bandit-lock");
          return;
        }
      }
      if (threat.launchAt !== warnedLaunchAt) {
        warnedLaunchAt = threat.launchAt;
        if (threat.phase === "inbound") {
          transmit("missile-launch");
          return;
        }
      }
      if (current) return;
      if (returnGuide.active && returnGuide.mode === "return") once("return");
    };

    const timer = window.setInterval(tick, 150);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      threat.holdFire = false;
      stopRadio();
    };
  }, []);

  if (!active) return null;

  return (
    <div
      className={`radio-comms${speaking ? " speaking" : ""}${active.tone === "urgent" ? " urgent" : ""}`}
      role="status"
    >
      <div className="radio-header">
        <span className="radio-wave" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <strong>OVERLORD</strong>
        <span className="radio-channel">CH 07</span>
      </div>
      <div className="radio-text">{active.text}</div>
      <div className="radio-hint">
        {touchText(active.hint)}
      </div>
    </div>
  );
};

export default RadioComms;
