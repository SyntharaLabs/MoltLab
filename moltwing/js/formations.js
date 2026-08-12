import { LEVEL_EVENTS } from "./logic.js";
import { generateLevelSchedule } from "./waves.js";

const LIGHT_TYPES = ["dart", "interceptor", "orb", "skimmer", "weaver"];
const DIRECTIONAL_LIGHT_TYPES = ["dart", "interceptor", "skimmer", "weaver"];
const SPECIALIST_PAYLOADS = {
  "arc-lancer": "lance-slug", bulwark: "guard-burst", "coil-viper": "coil-pulse",
  "fork-hunter": "fork-slug", "null-sower": "void-seed", "orbit-razor": "orbit-blade",
  "phase-halo": "halo-pair", "rift-manta": "rift-pair", splitter: "splitter-burst",
  "warden-anchor": "warden-pulse", "x1x-leech": "leech-pulse",
};
const SHAPES = ["row", "chevron", "paired-lanes", "pincer", "crossfire", "gauntlet"];
const SLOT_GEOMETRY = {
  row: [[0, 0], [86, -104], [172, 104]],
  chevron: [[0, 0], [82, -82], [82, 82]],
  "paired-lanes": [[0, -92], [0, 92], [104, 0]],
  pincer: [[0, -126], [0, 126], [112, 0]],
  crossfire: [[0, -112], [0, 112], [128, 0]],
  gauntlet: [[0, -132], [72, 0], [144, 132]],
};
const COPIED_EVENT_IDS = [
  "scouts", "chevron", "weave", "turretGate", "minefield", "crossfire",
  "ramPair", "trenchGate", "hunterWing", "elite", "pincer", "gauntlet",
];
const LEVEL_ONE_BASE_TYPES = ["dart", "orb", "mine", "turret", "rammer", "skimmer", "elite"];
const REINFORCEMENT_LANES = [126, 194, 270, 346, 414];
const RUSH_LEVEL = 4, MAX_REINFORCEMENTS = 8;

function reinforcementCount(level) {
  return Math.max(0, Math.min(MAX_REINFORCEMENTS, Math.ceil((level - 1) * 0.6)));
}

const STREAM_LANES = [118, 172, 226, 278, 330, 384, 430];

function pressureStreamInterval(level) {
  return Math.max(0.55, 2.1 - Math.max(0, level - 2) * 0.12);
}

function pressureStreamCap(level) {
  return Math.min(24, 12 + Math.floor(Math.max(0, level - 1) / 3));
}

function advancePressureStream(state, dt, level, activeCount = 0) {
  const released = [];
  if (!state || level < 2) return released;
  const interval = pressureStreamInterval(level), cap = pressureStreamCap(level);
  state.clock = (Number(state.clock) || 0) + Math.max(0, Number(dt) || 0);
  while (state.clock >= interval) {
    state.clock -= interval;
    if (activeCount + released.length >= cap) continue;
    const sequence = (state.sequence = (Number(state.sequence) || 0) + 1),
      diver = level >= 4 && sequence % 4 === 0,
      extra = level >= 14 && sequence % 4 === 1 ? 2 : level >= 6 && sequence % 3 === 0 ? 1 : 0;
    for (let slot = 0; slot <= extra; slot++)
      released.push({
        type: diver ? "rammer" : sequence % 2 ? "skimmer" : "dart",
        pattern: diver ? "ram" : sequence % 2 ? "skim" : "sine",
        y: STREAM_LANES[(sequence * 3 + slot * 4) % STREAM_LANES.length],
        x: 1000 + slot * 86,
      });
  }
  return released;
}

function reinforcementEntries(eventId, level) {
  const count = reinforcementCount(level), entries = [];
  for (let index = 0; index < count; index++) {
    const diver = level >= RUSH_LEVEL
        && (index % 3 === 2 || (level >= 12 && index % 2 === 1)),
      lane = REINFORCEMENT_LANES[(index * 2 + eventId.length) % REINFORCEMENT_LANES.length];
    entries.push({
      baseType: diver ? "rammer" : "skimmer",
      type: diver ? "rammer" : "skimmer",
      x: 1150 + index * 104,
      y: lane,
      pattern: diver ? "ram" : "skim",
      reinforcement: true,
    });
  }
  return entries;
}


function chooseReplacement(candidates, baseType, index) {
  const choices = candidates.filter((type) => type !== baseType);
  return choices[index % choices.length] || baseType;
}

function copiedAttackOffset(level, eventId, entryIndex, pattern) {
  if (level <= 2 || !["sine", "aim", "skim", "elite"].includes(pattern)) return 0;
  let hash = 2166136261;
  for (const char of `${level}:${eventId}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const style = (hash >>> 0) % 3;
  if (style === 0) return entryIndex % 2 ? 0.055 : -0.055;
  if (style === 1) return ((entryIndex % 3) - 1) * 0.05;
  return (entryIndex + eventId.length) % 4 < 2 ? -0.06 : 0.06;
}

function copiedHealthPhase(eventId, entryIndex) {
  let hash = 2166136261;
  for (const char of eventId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = (hash ^ Math.imul(entryIndex + 1, 2654435761)) >>> 0;
  return ((hash % 997) + 0.5) / 997;
}

function preserveLevelOneEvent(event, level) {
  return {
    ...event,
    variant: "exact-level-one",
    entries: event.entries.map((entry, entryIndex) => ({
      ...entry,
      templateX: entry.x,
      templateY: entry.y,
      templatePattern: entry.pattern,
      enemyId: `${level}:${event.id}:${entryIndex}`,
      healthPhase: copiedHealthPhase(event.id, entryIndex),
      ...(copiedAttackOffset(level, event.id, entryIndex, entry.pattern)
        ? { attackOffset: copiedAttackOffset(level, event.id, entryIndex, entry.pattern) }
        : {}),
    })),
  };
}

function buildLevelOneChoreographySchedule(level) {
  const legacy = generateLevelSchedule(level),
    roster = [...new Set(legacy.waves.flatMap((wave) => wave.entries.map((entry) => entry.type)))],
    lightRoster = [
      ...roster.filter((type) => LIGHT_TYPES.includes(type) && !LEVEL_ONE_BASE_TYPES.includes(type)),
      ...roster.filter((type) => LIGHT_TYPES.includes(type) && LEVEL_ONE_BASE_TYPES.includes(type)),
    ],
    directionalRoster = lightRoster.filter((type) => DIRECTIONAL_LIGHT_TYPES.includes(type)),
    specialistRoster = roster.filter((type) => !LIGHT_TYPES.includes(type)),
    replacements = {
      dart: chooseReplacement(lightRoster, "dart", 0),
      orb: chooseReplacement(lightRoster, "orb", 1),
      skimmer: chooseReplacement(directionalRoster, "skimmer", 2),
      mine: "mine",
      turret: "turret",
      rammer: "rammer",
      elite: "elite",
    },
    entry = (baseType, x, y, options) => ({
      baseType,
      type: options?.surface ? baseType : replacements[baseType],
      x,
      y,
      ...options,
    }),
    row = (baseType, count, y, spacing, options) =>
      Array.from({ length: count }, (_, index) => entry(baseType, 1000 + index * spacing, y, options)),
    entriesFor = (id) => {
      if (id === "scouts") return row("dart", 5, 170, 52, { pattern: "sine" });
      if (id === "chevron") return [105, 185, 270, 355, 435].map((y, index) =>
        entry("dart", 990 + Math.abs(index - 2) * 58, y, { pattern: "sine" }));
      if (id === "weave") return [
        ...row("orb", 5, 205, 64, { pattern: "aim" }),
        ...row("orb", 5, 335, 64, { pattern: "aim", delay: 1 }),
      ];
      if (id === "turretGate") return [
        entry("orb", 1040, 92, { pattern: "sentinel", surface: "air" }),
        entry("turret", 1100, 458, { pattern: "turret", surface: "floor" }),
        ...row("dart", 4, 270, 55, { pattern: "sine" }),
      ];
      if (id === "minefield") return Array.from({ length: 8 }, (_, index) =>
        entry("mine", 990 + index * 88, 95 + (index % 4) * 112, { pattern: "mine" }));
      if (id === "crossfire") return [
        entry("orb", 1020, 95, { pattern: "sentinel", surface: "air" }),
        entry("turret", 1020, 445, { pattern: "turret", surface: "floor" }),
        ...row("orb", 4, 270, 60, { pattern: "aim" }),
      ];
      if (id === "ramPair") return [
        entry("rammer", 1040, 175, { pattern: "ram" }),
        entry("rammer", 1160, 365, { pattern: "ram" }),
      ];
      if (id === "trenchGate") return [
        ...row("skimmer", 4, 130, 90, { pattern: "skim" }),
        ...row("skimmer", 4, 410, 90, { pattern: "skim" }),
      ];
      if (id === "hunterWing") return [
        ...row("rammer", 3, 130, 100, { pattern: "ram" }),
        ...row("orb", 4, 370, 70, { pattern: "aim" }),
      ];
      if (id === "elite") return [entry("elite", 1060, 270, { pattern: "elite" })];
      if (id === "pincer") return [
        ...row("dart", 5, 120, 62, { pattern: "sine" }),
        ...row("rammer", 3, 410, 115, { pattern: "ram" }),
      ];
      if (id === "gauntlet") return [
        ...row("skimmer", 5, 115, 76, { pattern: "skim" }),
        ...row("orb", 4, 270, 76, { pattern: "aim" }),
        entry("turret", 1160, 450, { pattern: "turret", surface: "floor" }),
      ];
      return [];
    },
    events = LEVEL_EVENTS.filter((event) => COPIED_EVENT_IDS.includes(event.id))
      .map((event) => preserveLevelOneEvent(
        {
          at: event.time,
          id: event.id,
          entries: [...entriesFor(event.id), ...reinforcementEntries(event.id, legacy.level)],
        },
        legacy.level,
      )),
    sideEvents = LEVEL_EVENTS.filter((event) =>
      !COPIED_EVENT_IDS.includes(event.id)
      && !["preboss", "bossWarning", "boss"].includes(event.id))
      .map((event) => ({ at: event.time, id: event.id, sideEvent: true }));
  const prebossAt = LEVEL_EVENTS.find((event) => event.id === "preboss")?.time ?? 90.57,
    warningAt = LEVEL_EVENTS.find((event) => event.id === "bossWarning")?.time ?? 93.73,
    bossAt = LEVEL_EVENTS.find((event) => event.id === "boss")?.time ?? 95;
  return {
    ...legacy,
    events,
    sideEvents,
    choreography: "level-one-copy",
    variation: { seed: legacy.seed, source: "level-one-template" },
    prebossAt,
    boss: { ...legacy.boss, warningAt, bossAt },
  };
}

function createCopiedTimeline(schedule) {
  return {
    events: [...schedule.events, ...(schedule.sideEvents || [])]
      .sort((left, right) => left.at - right.at),
    cursor: 0,
  };
}

function advanceCopiedTimeline(timeline, time) {
  const released = [];
  while (timeline.cursor < timeline.events.length && timeline.events[timeline.cursor].at <= time)
    released.push(timeline.events[timeline.cursor++]);
  return released;
}

const CAMPAIGN_HANDOFF_BASE = 5, CAMPAIGN_HANDOFF_X = 980;

function campaignHandoffResidue(level) {
  return CAMPAIGN_HANDOFF_BASE + Math.min(5, Math.floor(Math.max(0, level - 1) / 4));
}

function campaignHandoffClock({ level, levelTime, timeline, enemies = [], exhaustedAt = Infinity }) {
  const time = Math.max(0, Number(levelTime) || 0);
  if (level <= 1) return time;
  const next = timeline?.events?.[timeline.cursor],
    nextAt = next ? next.at : Number(exhaustedAt);
  if (!Number.isFinite(nextAt) || nextAt <= time) return time;
  const residue = campaignHandoffResidue(level);
  let activeCount = 0;
  for (const enemy of enemies) {
    if (Number(enemy.x) < -100 || (enemy.hp ?? 1) <= 0) continue;
    activeCount += 1;
    if (activeCount > residue || Number(enemy.x) > CAMPAIGN_HANDOFF_X) return time;
  }
  return nextAt;
}

function campaignEntryX(authoredX, authoredWidth = 960, worldWidth = 1138) {
  return Number(authoredX) + worldWidth - authoredWidth;
}

function compatibleEscort(lead, level, index) {
  return LIGHT_TYPES.includes(lead) ? lead : LIGHT_TYPES[(level + index) % LIGHT_TYPES.length];
}

function safeFormationYs(rawOffsets, safeLane, safeGap) {
  const top = 104, bottom = 404;
  const bands = [
    [top, Math.min(bottom, safeLane - safeGap)],
    [Math.max(top, safeLane + safeGap), bottom],
  ].filter(([start, end]) => end >= start);
  const [start, end] = bands.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0] || [top, bottom];
  const center = (start + end) / 2;
  const min = Math.min(...rawOffsets), max = Math.max(...rawOffsets);
  const span = max - min;
  if (span === 0) return rawOffsets.map(() => Number(center.toFixed(2)));
  const scale = Math.min(1, (end - start) / span);
  const rawCenter = (min + max) / 2;
  return rawOffsets.map((offset) => Number((center + (offset - rawCenter) * scale).toFixed(2)));
}

function buildFormationSchedule(legacy) {
  const waves = legacy.waves.map((source, index) => {
    const at = Number((3 + index * 12.5).toFixed(2));
    const shape = SHAPES[(legacy.level + index) % SHAPES.length];
    const lead = source.dominantFamily, escort = compatibleEscort(lead, legacy.level, index);
    const geometry = SLOT_GEOMETRY[shape], entries = [];
    for (let phase = 0; phase < 2; phase++) {
      for (let slot = 0; slot < 3; slot++) {
        const type = phase === 0 && slot === 0 ? lead : escort;
        const template = source.entries.find((entry) => entry.type === type)
          || source.entries.find((entry) => entry.type === escort) || source.entries[0];
        const [offsetX] = geometry[slot];
        const formationYs = safeFormationYs(geometry.map((point) => point[1]), source.safeLane, source.safeGap);
        const authoredY = formationYs[slot];
        const startOffset = Number((phase * 5.8 + slot * 0.34).toFixed(2));
        const releaseSlots = phase === 0 ? [1, 2, 0] : [0, 2, 1];
        entries.push({
          ...template, type,
          soloPattern: type === "orb" ? "aim" : type === "skimmer" ? "skim" : type,
          pattern: "formation",
          role: LIGHT_TYPES.includes(type) ? (slot === 1 ? "flanker" : "pressure") : template.role,
          threatCost: LIGHT_TYPES.includes(type) ? 1 : 2,
          phase, at: Number((at + startOffset).toFixed(2)), startOffset,
          y: authoredY, formationSlotY: authoredY,
          entryOffset: 0,
          attackDelay: Number(((phase === 0 ? 1.85 : 1.95) + releaseSlots.indexOf(slot) * 0.42 - slot * 0.34).toFixed(2)),
          attackStyle: "formation-release", soloAttackStyle: template.attackStyle,
          behavior: "formation-owned",
          wingId: `${legacy.level}:${index + 1}:${phase}`, wingSlot: slot,
          wingOffsetX: offsetX, wingOffsetY: authoredY - formationYs[0], formationOwned: true,
          formationBreakAt: 6.2, reentryPasses: 0, launchEdge: null, anchorEdge: null,
        });
      }
    }
    return {
      ...source, at, verb: shape, shape, requiresClear: false, phaseCount: 2,
      maxConcurrent: 7, threatBudget: 7, maximumInterval: 6.2, readableGapMax: 3.1,
      encounterMode: "formation-director", wingStyle: shape, entries,
      attackPlan: {
        kind: index % 2 ? "alternating-lanes" : "mirrored-pair-then-leader",
        phases: [
          { at: 1.85, interval: 0.42, slots: [1, 2, 0] },
          { at: 1.95, interval: 0.42, slots: [0, 2, 1] },
        ],
      },
      maneuver: {
        clock: "formation", path: index % 3 === 0 ? "level-drift" : index % 3 === 1 ? "shallow-arc" : "lane-sweep",
        speed: 125, amplitude: index % 3 === 0 ? 0 : 22, frequency: 0.72,
      },
    };
  });
  return { ...legacy, waves, formationGrammar: "readable-packets-v1" };
}

function generateFormationLevelSchedule(level) {
  return buildFormationSchedule(generateLevelSchedule(level));
}

function formationMemberPose(beat, entry, age) {
  const safeAge = Math.max(0, Number(age) || 0), plan = beat.maneuver;
  const sharedY = plan.path === "level-drift" ? 0 : Math.sin(safeAge * plan.frequency) * plan.amplitude;
  const slotY = Number(entry.formationSlotY ?? entry.y);
  return { x: 1000 - safeAge * plan.speed + entry.wingOffsetX, y: slotY + sharedY,
    state: safeAge < entry.formationBreakAt ? "attached" : "break" };
}

function formationAttackReleases(beat, phase, duration = Infinity) {
  const plan = beat.attackPlan.phases[phase];
  if (!plan) return [];
  return plan.slots.map((slot, index) => ({
    slot, at: Number((beat.at + phase * 5.8 + plan.at + index * plan.interval).toFixed(3)),
  })).filter((release) => release.at <= beat.at + phase * 5.8 + duration);
}

function formationReleaseEligibleAt(formationStartedAt, plan, state) {
  const scheduledAt = formationStartedAt + plan.at + state.cursor * plan.interval,
    cadenceAt = Number.isFinite(state.lastAt) ? state.lastAt + plan.interval : Number.NEGATIVE_INFINITY;
  return Number(Math.max(scheduledAt, cadenceAt).toFixed(3));
}

function inheritFormationProjectileOwner(projectile, parent, createdAt) {
  return { ...projectile,
    ownerEnemyId: parent.ownerEnemyId ?? parent.enemyId ?? null,
    wingId: parent.wingId ?? null,
    createdAt,
  };
}

function formationSpecialistPayload(type) {
  return SPECIALIST_PAYLOADS[type] || null;
}

function createFormationDirector(schedule) {
  const pending = schedule.waves.flatMap((beat) => beat.entries.map((entry) => ({ beat, entry })))
    .sort((a, b) => a.entry.at - b.entry.at || a.entry.wingSlot - b.entry.wingSlot);
  return { schedule, pending, cursor: 0, dispatched: 0, lastTime: 0, done: false,
    releaseStates: new Map() };
}

function advanceFormationDirector(director, time, state = {}) {
  const released = [];
  let active = Math.max(0, Number(state.active) || 0);
  let threat = Math.max(0, Number(state.activeThreat) || 0);
  while (director.cursor < director.pending.length) {
    const next = director.pending[director.cursor];
    if (next.entry.at > time) break;
    if (active + 1 > next.beat.maxConcurrent || threat + next.entry.threatCost > next.beat.threatBudget) break;
    released.push({ ...next.entry, beat: next.beat }); director.cursor++; director.dispatched++; active++; threat += next.entry.threatCost;
  }
  director.lastTime = time; director.done = director.cursor >= director.pending.length;
  return released;
}

function simulateFormationSchedule(schedule, options = {}) {
  const dt = options.dt || 1 / 60, lifetime = options.enemyLifetime || 8.5;
  const director = createFormationDirector(schedule), active = [];
  let maxActive = 0, maxThreat = 0, overlapSeconds = 0, longestTargetlessGap = 0, targetless = 0;
  for (let time = 0; time <= schedule.boss.warningAt; time += dt) {
    for (let index = active.length - 1; index >= 0; index--) if (active[index].until <= time) active.splice(index, 1);
    const activeThreat = active.reduce((sum, item) => sum + item.threat, 0);
    for (const release of advanceFormationDirector(director, time, { active: active.length, activeThreat }))
      active.push({ until: time + lifetime, threat: release.threatCost, wingId: release.wingId });
    const threat = active.reduce((sum, item) => sum + item.threat, 0);
    maxActive = Math.max(maxActive, active.length); maxThreat = Math.max(maxThreat, threat);
    if (new Set(active.map((item) => item.wingId)).size > 1) overlapSeconds += dt;
    if (active.length === 0) { targetless += dt; longestTargetlessGap = Math.max(longestTargetlessGap, targetless); }
    else targetless = 0;
  }
  return { maxActive, maxThreat, overlapSeconds: Number(overlapSeconds.toFixed(3)),
    longestTargetlessGap: Number(longestTargetlessGap.toFixed(3)), dispatched: director.dispatched };
}

export { advanceCopiedTimeline, advancePressureStream, campaignHandoffResidue,
  pressureStreamCap, pressureStreamInterval, reinforcementCount, advanceFormationDirector, buildFormationSchedule,
  buildLevelOneChoreographySchedule, campaignEntryX, campaignHandoffClock,
  createCopiedTimeline, createFormationDirector,
  formationAttackReleases, formationMemberPose, formationReleaseEligibleAt,
  formationSpecialistPayload, generateFormationLevelSchedule, inheritFormationProjectileOwner,
  simulateFormationSchedule };
