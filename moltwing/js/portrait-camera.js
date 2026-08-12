import { playerArsenalStatus } from "./logic.js?v=arcade-combo-v20";

const WORLD_WIDTH = 1138;
const PORTRAIT_VISIBLE_WORLD_WIDTH = 640;
const PLAYER_ANCHOR_X = 120;
const HUD_WIDTH = 390;
const HUD_HEIGHT = 84;

const clamp01 = (value) => Math.max(0, Math.min(1, Number(value) || 0));

export function portraitCameraLeft(playerX) {
  const x = Number(playerX);
  if (!Number.isFinite(x)) return 0;
  return Math.max(
    0,
    Math.min(WORLD_WIDTH - PORTRAIT_VISIBLE_WORLD_WIDTH, x - PLAYER_ANCHOR_X),
  );
}

export function syncPortraitCamera(canvas, player, view = globalThis.window) {
  if (!canvas) return 0;
  const portrait = Boolean(
    view?.matchMedia?.("(pointer: coarse), (max-width: 700px)")?.matches,
  );
  canvas.toggleAttribute("data-portrait-camera", portrait);
  if (!portrait) {
    canvas.style.removeProperty("--portrait-camera-x");
    return 0;
  }

  const left = portraitCameraLeft(player?.x);
  const viewportWidth = canvas.parentElement?.clientWidth || view?.innerWidth || 0;
  const cssScale = viewportWidth / PORTRAIT_VISIBLE_WORLD_WIDTH;
  const offset = Number.isFinite(cssScale) ? -(left * cssScale) : 0;
  const value = `${offset.toFixed(2)}px`;
  if (canvas.style.getPropertyValue("--portrait-camera-x") !== value) {
    canvas.style.setProperty("--portrait-camera-x", value);
  }
  return left;
}

export function portraitHudData(state) {
  const player = state?.player || {};
  const arsenal = playerArsenalStatus(player);
  const hp = Math.max(0, Math.floor(Number(player.hp) || 0));
  const maxHp = Math.max(1, Math.floor(Number(player.maxHp) || 1));
  const boostRatio = clamp01(player.boostEnergy);
  const cores = Math.max(0, Math.floor(Number(state?.x1xLevel?.collected) || 0));
  const coreGoal = Math.max(1, Math.floor(Number(state?.x1xLevel?.threshold) || 30));
  const boss = state?.boss;
  const bossMaxHp = Math.max(1, Math.floor(Number(boss?.maxHp) || 1));
  const bossHp = Math.max(0, Math.floor(Number(boss?.hp) || 0));
  const bossRatio = clamp01(bossHp / bossMaxHp);
  return {
    score: String(Math.max(0, Math.floor(Number(state?.score) || 0))).padStart(6, "0"),
    wave: String(Math.max(1, Math.floor(Number(state?.progression?.level) || 1))),
    hull: `${hp}/${maxHp}`,
    hullRatio: clamp01(hp / maxHp),
    ships: String(Math.max(0, Math.floor(Number(player.lives) || 0))),
    cores: `${cores}/${coreGoal}`,
    boost: `${Math.round(boostRatio * 100)}%`,
    boostRatio,
    weapon: arsenal.primary,
    missiles: arsenal.missiles
      ? `M ${arsenal.missileAmmo}`
      : arsenal.missileOwned
        ? "M EMPTY"
        : "M LOCKED",
    dash: state?.dash?.charge > 0 ? "READY" : "EMPTY",
    ...(boss ? {
      boss: {
        name: String(boss.name || "BOSS"),
        hp: `${bossHp}/${bossMaxHp}`,
        percent: `${Math.round(bossRatio * 100)}%`,
        ratio: bossRatio,
        phase: Math.max(1, Math.floor(Number(boss.phase) || 1)),
      },
    } : {}),
  };
}

function hudText(context, text, x, y, size, color, align = "left") {
  context.fillStyle = color;
  context.font = `900 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  context.textAlign = align;
  context.textBaseline = "alphabetic";
  context.fillText(text, x, y);
}

function hudDivider(context, x, y, height) {
  context.fillStyle = "#66f7e82b";
  context.fillRect(x, y, 1, height);
}

export function syncPortraitHud(state, hud, view = globalThis.window) {
  if (!state || !hud) return false;
  const portrait = Boolean(
    view?.matchMedia?.("(pointer: coarse), (max-width: 700px)")?.matches,
  );
  if (!portrait) return false;
  const context = hud.getContext?.("2d");
  if (!context) return false;

  const data = portraitHudData(state);
  const scaleX = hud.width / HUD_WIDTH;
  const scaleY = hud.height / HUD_HEIGHT;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, hud.width, hud.height);
  context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  context.fillStyle = "#050415";
  context.fillRect(0, 0, HUD_WIDTH, HUD_HEIGHT);
  context.fillStyle = "#ff476f";
  context.fillRect(0, 0, HUD_WIDTH, 2);
  context.fillStyle = "#66f7e829";
  context.fillRect(0, 40, HUD_WIDTH, 1);

  hudText(context, "SCORE", 8, 11, 8, "#66f7e8");
  hudText(context, data.score, 8, 34, 18, "#efffff");
  hudDivider(context, 97, 4, 32);

  hudText(context, data.boss ? `BOSS W${data.wave}` : "WAVE", 106, 11, 8,
    data.boss ? "#ffd05b" : "#66f7e8");
  hudText(context, data.boss ? data.boss.percent : data.wave, 106, 34, 20,
    data.boss?.phase === 3 ? "#ff7898" : "#efffff");
  hudDivider(context, 157, 4, 32);

  hudText(context, "HULL", 166, 11, 8, "#ff7898");
  hudText(context, data.hull, 166, 34, 17, data.hullRatio <= 0.4 ? "#ff476f" : "#efffff");
  context.fillStyle = "#301728";
  context.fillRect(210, 21, 83, 9);
  context.fillStyle = data.hullRatio <= 0.4 ? "#ff476f" : "#ff7898";
  context.fillRect(212, 23, 79 * data.hullRatio, 5);
  hudDivider(context, 302, 4, 32);

  hudText(context, "SHIPS", 311, 11, 8, "#ffd05b");
  hudText(context, `×${data.ships}`, 311, 34, 18, "#ffd05b");

  hudText(context, "X1X CORES", 8, 51, 8, "#ffd05b");
  hudText(context, data.cores, 8, 76, 16, "#fff39a");
  hudDivider(context, 81, 45, 33);

  hudText(context, "BOOST", 90, 51, 8, "#66f7e8");
  hudText(context, data.boost, 90, 76, 14, "#efffff");
  context.fillStyle = "#1b2540";
  context.fillRect(129, 65, 31, 8);
  context.fillStyle = "#66f7e8";
  context.fillRect(131, 67, 27 * data.boostRatio, 4);
  hudDivider(context, 168, 45, 33);

  hudText(context, "WEAPON / MISSILES", 177, 51, 8, "#66f7e8");
  hudText(context, `${data.weapon} · ${data.missiles}`, 177, 76, 13, "#efffff");
  hudDivider(context, 307, 45, 33);

  const dashReady = data.dash === "READY";
  hudText(context, "DASH", 316, 51, 8, dashReady ? "#ffe45b" : "#8654b8");
  hudText(context, data.dash, 316, 76, 14, dashReady ? "#fff39a" : "#a77bc9");
  if (data.boss) {
    context.fillStyle = "#301728";
    context.fillRect(0, 80, HUD_WIDTH, 4);
    context.fillStyle = data.boss.phase === 3 ? "#ff7898" : "#ffd05b";
    context.fillRect(0, 80, HUD_WIDTH * data.boss.ratio, 4);
  }
  return true;
}
