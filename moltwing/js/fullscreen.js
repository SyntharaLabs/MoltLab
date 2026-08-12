export async function exitFullscreenForWalletApproval(documentRoot = globalThis.document) {
  if (!documentRoot?.fullscreenElement) return false;
  if (typeof documentRoot.exitFullscreen !== "function")
    throw new Error("Exit full screen before approving the wallet transaction");
  await documentRoot.exitFullscreen();
  if (documentRoot.fullscreenElement)
    throw new Error("Exit full screen before approving the wallet transaction");
  return true;
}

export function installFullscreenControl(documentRoot = globalThis.document) {
  const button = documentRoot?.getElementById?.("fullscreen");
  const root = documentRoot?.documentElement;
  if (!button || !root || typeof root.requestFullscreen !== "function" || typeof documentRoot.exitFullscreen !== "function") {
    if (button) button.hidden = true;
    return null;
  }

  button.hidden = false;
  const sync = () => {
    const active = documentRoot.fullscreenElement === root;
    root.classList?.toggle?.("fullscreen-focus", active);
    button.textContent = active ? "EXIT" : "FULL SCREEN";
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
    button.setAttribute("title", active ? "Exit fullscreen" : "Enter fullscreen");
  };
  const toggle = async () => {
    try {
      if (documentRoot.fullscreenElement) await documentRoot.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      // Fullscreen can be denied by browser policy; leave gameplay unchanged.
    }
    sync();
  };
  button.addEventListener("click", toggle);

  documentRoot.addEventListener("fullscreenchange", sync);
  sync();
  return { sync, toggle };
}

if (typeof document !== "undefined") installFullscreenControl(document);