const EXPECTED = {
  hero: 4,
  enemies: { dart: 2, orb: 2, turret: 2, mine: 2, skimmer: 2, elite: 2 },
  boss: 3,
  pickups: { core: 2, signal: 2, cache: 2, repair: 2 },
  ui: 1,
  landmarks: 9,
  corridor: 6,
  backgroundActs: 3,
};

const META = Symbol("moltwingAssetLoader");
let manifestPromise = null;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => image.naturalWidth && image.naturalHeight
      ? resolve(image)
      : reject(new Error(`zero-sized image: ${src}`));
    image.onerror = () => reject(new Error(`unable to load ${src}`));
    image.src = src;
  });
}

async function loadManifests() {
  if (!manifestPromise) {
    manifestPromise = Promise.all([
      fetch("assets/manifest.json", { cache: "no-store" }),
      fetch("assets/waves/manifest.json", { cache: "no-store" }),
    ]).then(async ([response, waveResponse]) => {
      if (!response.ok || !waveResponse.ok) {
        throw new Error(`manifest HTTP ${response.status}/${waveResponse.status}`);
      }
      const manifest = await response.json();
      const waveManifest = await waveResponse.json();
      validateManifests(manifest, waveManifest);
      return { manifest, waveManifest };
    }).catch((error) => {
      manifestPromise = null;
      throw error;
    });
  }
  return manifestPromise;
}

function validateManifests(manifest, waveManifest) {
  if (manifest.hero?.length !== EXPECTED.hero || manifest.boss?.length !== EXPECTED.boss) {
    throw new Error("manifest hero/boss frame count mismatch");
  }
  for (const [type, count] of Object.entries(EXPECTED.enemies)) {
    if (manifest.enemies?.[type]?.length !== count) throw new Error(`manifest ${type} frame count mismatch`);
  }
  for (const [type, count] of Object.entries(EXPECTED.pickups)) {
    if (manifest.pickups?.[type]?.length !== count) throw new Error(`manifest pickup ${type} frame count mismatch`);
  }
  if (Object.keys(manifest.ui || {}).length !== EXPECTED.ui || !manifest.ui?.x1xHud) {
    throw new Error("manifest UI asset mismatch");
  }
  if (manifest.landmarks?.length !== EXPECTED.landmarks || new Set(manifest.landmarks.map((r) => r.id)).size !== EXPECTED.landmarks) {
    throw new Error("manifest landmark count/id mismatch");
  }
  if (manifest.corridor?.length !== EXPECTED.corridor || new Set(manifest.corridor.map((r) => r.id)).size !== EXPECTED.corridor) {
    throw new Error("manifest corridor rail count/id mismatch");
  }
  if (manifest.background?.acts?.length !== EXPECTED.backgroundActs) throw new Error("manifest background act count mismatch");

  const records = [...baseRecords(manifest), ...waveRecords(waveManifest)];
  if (records.some((r) => !r?.src || !r.width || !r.height)) throw new Error("manifest contains an incomplete asset record");
}

function baseRecords(manifest) {
  return [
    ...manifest.hero,
    ...Object.values(manifest.enemies).flat(),
    ...manifest.boss,
    ...Object.values(manifest.pickups).flat(),
    ...Object.values(manifest.ui),
    ...manifest.landmarks,
    ...manifest.corridor,
    ...manifest.background.acts.map((act) => act.plate),
  ];
}

function waveRecords(waveManifest) {
  return [
    ...waveManifest.themes,
    ...Object.values(waveManifest.enemies).flat(),
    ...Object.values(waveManifest.pickups).flat(),
    ...Object.values(waveManifest.bosses).flat(),
  ];
}

async function loadRecords(records, images, concurrency = 8) {
  const pending = records.filter((record) => !images[record.src]);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, pending.length) }, async () => {
    while (cursor < pending.length) {
      const record = pending[cursor++];
      images[record.src] = await loadImage(record.src);
    }
  });
  await Promise.all(workers);
}

function assemble(target, manifest, waveManifest, images) {
  const loadedFrames = (records) => records.map((record) => images[record.src]).filter(Boolean);
  const hydrated = {
    manifest,
    images,
    hero: manifest.hero.map((r) => images[r.src]),
    enemies: {
      ...Object.fromEntries(Object.entries(manifest.enemies).map(([key, value]) => [key, loadedFrames(value)])),
      ...Object.fromEntries(Object.entries(waveManifest.enemies).map(([key, value]) => [key, loadedFrames(value)])),
    },
    boss: manifest.boss.map((r) => images[r.src]),
    waveBosses: Object.fromEntries(Object.entries(waveManifest.bosses).map(([key, value]) => [key, loadedFrames(value)])),
    pickups: {
      ...Object.fromEntries(Object.entries(manifest.pickups).map(([key, value]) => [key, loadedFrames(value)])),
      ...Object.fromEntries(Object.entries(waveManifest.pickups).map(([key, value]) => [key, loadedFrames(value)])),
    },
    ui:{x1xHud:images[manifest.ui.x1xHud.src]},
    landmarks: Object.fromEntries(manifest.landmarks.map((r) => [r.id, images[r.src]])),
    corridor: Object.fromEntries(manifest.corridor.map((r) => [r.id, images[r.src]])),
    background: {
      acts: manifest.background.acts.map((act) => ({ id: act.id, plate: images[act.plate.src] })),
      themes: Object.fromEntries(waveManifest.themes.filter((r) => images[r.src]).map((r) => [r.id, images[r.src]])),
    },
  };
  Object.assign(target, hydrated);
  return target;
}

export async function loadInitialAssets() {
  const { manifest, waveManifest } = await loadManifests();
  const images = {};
  await loadRecords(baseRecords(manifest), images);
  const assets = assemble({}, manifest, waveManifest, images);
  Object.defineProperty(assets, META, { value: { manifest, waveManifest, images } });
  return assets;
}

export async function loadDeferredAssets(assets) {
  const meta = assets?.[META];
  if (!meta) throw new Error("initial assets are required before deferred hydration");
  await loadRecords(waveRecords(meta.waveManifest), meta.images, 4);
  return assemble(assets, meta.manifest, meta.waveManifest, meta.images);
}

export async function loadAssets() {
  const assets = await loadInitialAssets();
  return loadDeferredAssets(assets);
}

export { EXPECTED };
