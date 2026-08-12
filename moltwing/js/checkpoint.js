function copyCheckpoint(value) {
  return {
    score: value.score,
    enemiesDestroyed: value.enemiesDestroyed,
    damageTaken: value.damageTaken,
    livesLost: value.livesLost,
    encounteredTypes: [...value.encounteredTypes],
    progression: {
      level: value.progression.level,
      bossesDefeated: value.progression.bossesDefeated,
      furthestLevel: value.progression.furthestLevel,
    },
    player: {
      upgrades: [...value.player.upgrades],
      shards: value.player.shards,
      maxHp: value.player.maxHp,
      hp: value.player.hp,
      lives: value.player.lives,
      shieldCell: value.player.shieldCell,
      weaponBoost: value.player.weaponBoost,
      weaponBoostTime: value.player.weaponBoostTime,
    },
    chain: { ...value.chain },
  };
}

export function createLevelCheckpoint(state) {
  return copyCheckpoint(state);
}

export function restoreLevelCheckpoint(checkpoint) {
  return copyCheckpoint(checkpoint);
}
