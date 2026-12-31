// The installed app plays in fullscreen. The manifest asks for it, but desktop
// Chrome and Edge open a window anyway, and a page may only go fullscreen in
// answer to a click or a key press.
const installed = () => window.matchMedia("(display-mode: standalone)").matches;

const enter = (event: Event) => {
  // Escape has to stay a way out.
  if (event instanceof KeyboardEvent && (event.key === "Escape" || event.key === "F11")) return;
  if (!installed() || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: "hide" })?.catch(() => {
    // The game plays in its window instead.
  });
};

export const keepAppFullscreen = () => {
  // Captured, so that the game can't swallow the event first.
  window.addEventListener("click", enter, true);
  window.addEventListener("keydown", enter, true);
};
