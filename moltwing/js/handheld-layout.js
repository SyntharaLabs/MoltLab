function connectedGamepad(navigatorLike) {
  if (typeof navigatorLike?.getGamepads !== "function") return false;
  try {
    return Array.from(navigatorLike.getGamepads() || []).some(Boolean);
  } catch {
    return false;
  }
}

export function isHandheldLandscape(root = globalThis) {
  const width = Number(root.visualViewport?.width || root.innerWidth || 0);
  const height = Number(root.visualViewport?.height || root.innerHeight || 0);
  const screenWidth = Number(root.screen?.width || width);
  const screenHeight = Number(root.screen?.height || height);
  if (!(width >= 701 && height > 0 && width / height >= 4 / 3)) return false;

  const compactScreen = Math.min(screenWidth, screenHeight) <= 1200;
  const hasTouch = Number(root.navigator?.maxTouchPoints || 0) > 0;
  return compactScreen && (hasTouch || connectedGamepad(root.navigator));
}

export function installHandheldLayout(root = globalThis) {
  const html = root.document?.documentElement;
  if (!html?.classList) return { sync() {}, destroy() {} };

  const sync = () => html.classList.toggle("handheld-landscape", isHandheldLandscape(root));
  const subscriptions = [
    [root, "resize"],
    [root, "orientationchange"],
    [root, "gamepadconnected"],
    [root, "gamepaddisconnected"],
    [root.visualViewport, "resize"],
  ].filter(([target]) => typeof target?.addEventListener === "function");

  for (const [target, event] of subscriptions) target.addEventListener(event, sync);
  sync();

  return {
    sync,
    destroy() {
      for (const [target, event] of subscriptions) target.removeEventListener(event, sync);
    },
  };
}

if (typeof document !== "undefined") installHandheldLayout(globalThis);
