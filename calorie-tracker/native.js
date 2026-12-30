// Fuel Up — app feel. Loaded first on every page.
// - "compact": the one-screen layout (slim header, tiles instead of the big gauge).
// - "native": running inside the Android app (Capacitor): no text selection or bounce,
//   a status bar that matches the header, and the back button moves between screens.
(function () {
  const root = document.documentElement;
  const cap = window.Capacitor;
  const isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const COMPACT = true; // one-screen layout everywhere
  if (COMPACT) root.classList.add("compact");
  if (!isNative) { window.fuelNative = { statusBar() {} }; return; }
  root.classList.add("native");
  const P = cap.Plugins || {};

  // Status bar colour follows the header colour.
  function statusBar(color, dark) {
    try {
      if (!P.StatusBar) return;
      P.StatusBar.setOverlaysWebView({ overlay: false });
      P.StatusBar.setBackgroundColor({ color });
      P.StatusBar.setStyle({ style: dark ? "DARK" : "LIGHT" }); // DARK = light text
    } catch (e) { /* plugin missing: fine */ }
  }
  window.fuelNative = { statusBar };

  // Back button: close an open sheet first, then go back a screen, then leave the app.
  try {
    if (P.App) P.App.addListener("backButton", ({ canGoBack }) => {
      const sheet = document.querySelector(".sheet:not([hidden])");
      if (sheet && window.closeSheets) return window.closeSheets();
      if (canGoBack) history.back(); else P.App.exitApp();
    });
  } catch (e) { /* ignore */ }
})();
