export function detectLandscape(view = globalThis.window) {
  if (!view) return false;
  const viewport = view.visualViewport;
  if (viewport && Number(viewport.width) > Number(viewport.height)) return true;
  if (Number(view.innerWidth) > Number(view.innerHeight)) return true;

  const orientation = view.screen?.orientation;
  const type = String(orientation?.type || "").toLowerCase();
  if (type.startsWith("landscape")) return true;
  if (Number.isFinite(Number(orientation?.angle)) && Math.abs(Number(orientation.angle)) % 180 === 90) return true;
  if (Number.isFinite(Number(view.orientation)) && Math.abs(Number(view.orientation)) % 180 === 90) return true;
  return false;
}

export function detectDeviceTiltLandscape(event) {
  const gamma = Number(event?.gamma);
  return Number.isFinite(gamma) && Math.abs(gamma) >= 45;
}

export function mountOrientationGate({ windowRef = window, documentRef = document } = {}) {
  const root = documentRef.documentElement;
  const override = documentRef.getElementById("landscape-override");
  let forced = false;
  let sensorLandscape = false;
  try {
    forced = windowRef.sessionStorage?.getItem("moltwing-landscape-override") === "1";
  } catch {}

  const update = () => {
    root.classList.add("orientation-ready");
    root.classList.toggle("mobile-landscape", forced || sensorLandscape || detectLandscape(windowRef));
  };

  override?.addEventListener("click", () => {
    forced = true;
    try {
      windowRef.sessionStorage?.setItem("moltwing-landscape-override", "1");
    } catch {}
    update();
    Promise.resolve(documentRef.documentElement.requestFullscreen?.()).then(
      () => windowRef.screen?.orientation?.lock?.("landscape"),
    ).catch(() => {});
  });

  windowRef.addEventListener("deviceorientation", (event) => {
    const gamma = Number(event?.gamma);
    if (!Number.isFinite(gamma)) return;
    if (Math.abs(gamma) >= 45) sensorLandscape = true;
    else if (Math.abs(gamma) <= 30) sensorLandscape = false;
    update();
  }, { passive: true });

  for (const event of ["resize", "orientationchange", "pageshow"]) {
    windowRef.addEventListener(event, update, { passive: true });
  }
  windowRef.visualViewport?.addEventListener("resize", update, { passive: true });
  windowRef.screen?.orientation?.addEventListener?.("change", update);

  update();
  for (const delay of [80, 250, 700, 1500]) windowRef.setTimeout(update, delay);
  return { update };
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  mountOrientationGate();
}
