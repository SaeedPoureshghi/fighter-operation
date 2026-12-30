import { useEffect, useSyncExternalStore } from "react";
import {
  SoundChannel,
  getSoundSettings,
  setSoundSettings,
  subscribeSoundSettings,
  unlockAudio,
} from "./soundEffects";
import { setMenuOpen } from "./gamePhase";

const channels: { id: SoundChannel; label: string; title: string }[] = [
  { id: "drone", label: "ENGINE", title: "Engine sound" },
  { id: "effects", label: "EFFECTS", title: "Weapon and explosion sounds" },
  { id: "radio", label: "RADIO", title: "Radio voice commands" },
];

const SpeakerIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z" />
    <path
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      d={on ? "M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" : "M16 9l5 6M21 9l-5 6"}
    />
  </svg>
);

const SoundControls = ({ menu = false }: { menu?: boolean }) => {
  const settings = useSyncExternalStore(subscribeSoundSettings, getSoundSettings);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "KeyM" || event.repeat) return;
      const current = getSoundSettings();
      const enabled = !(current.drone || current.effects || current.radio);
      setSoundSettings({ drone: enabled, effects: enabled, radio: enabled });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="sound-controls" data-hud-control role="group" aria-label="Sound controls">
      {channels.map(({ id, label, title }) => {
        const on = settings[id];
        return (
          <button
            key={id}
            type="button"
            className={`sound-toggle${on ? "" : " off"}`}
            aria-pressed={on}
            aria-label={title}
            title={`${title}: ${on ? "on" : "off"} (M toggles all sound)`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              unlockAudio();
              setSoundSettings({ ...getSoundSettings(), [id]: !on });
              // Release focus so Space keeps firing and doesn't press this again.
              event.currentTarget.blur();
            }}
          >
            <SpeakerIcon on={on} />
            <span>{label}</span>
          </button>
        );
      })}
      {menu && (
        <button
          type="button"
          className="sound-toggle"
          title="Pause menu (Esc or P)"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setMenuOpen(true)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path fill="currentColor" d="M6 4h4v16H6zM14 4h4v16h-4z" />
          </svg>
          <span>MENU</span>
        </button>
      )}
    </div>
  );
};

export default SoundControls;
