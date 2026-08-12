// MoltGunner — Config
export const CONFIG = {
  mode: "live",  // "mock" | "live" — LIVE on X1 Mainnet
  rpcUrl: "https://rpc.mainnet.x1.xyz",
  // Real AGI token on X1 Mainnet
  agiMint: "7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER",
  // X1X token on X1 Mainnet
  x1xMint: "7z2PRr3SXJsVpvpqSnvMphjbwpWgigFXpXoozqjc3N46",
  // MoltRunner program (shared — same claim_wave instruction)
  gameProgramId: "BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4",
  // Wave rewards (linear scaling: L1=100/1000, L2=200/2000 ... L5=500/5000)
  waveAgiBurn: w => w * 100,   // Wave N burns N*100 AGI
  waveX1xMint: w => w * 1000,  // Wave N mints N*1000 X1X
  // Continue cost (microtransaction — burn AGI to keep playing)
  continueAgiBurn: 50,  // 50 AGI to continue
  // Gameplay
  canvasWidth: 1600,
  canvasHeight: 900,
  gravity: 980,
  playerSpeed: 200,       // base walk speed
  playerRunSpeed: 310,    // shift-run speed
  jumpVelocity: -420,
  bulletSpeed: 400,
  enemySpeed: 60,
  spawnInterval: 1.4,
  maxEnemies: 12,
  playerLives: 3,
  playerMaxHp: 3, // hits before losing a life
};
