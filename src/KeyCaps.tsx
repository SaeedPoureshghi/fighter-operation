const MOUSE_KEYS = ["LMB", "MOUSE", "WHEEL"];

const KeyCaps = ({ keys }: { keys: string[] }) => (
  <span className="keys">
    {keys.map((k) => (
      <kbd key={k} className={MOUSE_KEYS.includes(k) ? "mouse" : undefined}>
        {k === "LMB" ? "LEFT CLICK" : k}
      </kbd>
    ))}
  </span>
);

export default KeyCaps;
