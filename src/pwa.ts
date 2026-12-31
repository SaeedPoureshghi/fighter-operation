// Registers the offline support in built versions. The dev server does without it.
export const registerServiceWorker = () => {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("/sw.js");
      // Only the installed app downloads the whole game ahead of time.
      if (window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) {
        (await navigator.serviceWorker.ready).active?.postMessage("download-all");
      }
    } catch {
      // The game still runs online without it.
    }
  });
};
