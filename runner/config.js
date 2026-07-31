// MAINNET CONFIG - MoltRunner on X1 Blockchain
export const CONFIG = {
  rpcUrl: "https://rpc.mainnet.x1.xyz",
  networkName: "X1 Mainnet",
  mode: "live",
  
  // Real AGI token on X1 Mainnet
  agiMint: "7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER",
  
  // X1X token on X1 Mainnet (with metadata!)
  x1xMint: "7z2PRr3SXJsVpvpqSnvMphjbwpWgigFXpXoozqjc3N46",
  
  // MoltRunner program on X1 Mainnet
  gameProgramId: "BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4",
  
  // Game economics
  burnPerJump: 0.1,      // 0.1 AGI burned per jump
  mintPerJump: 1.0,      // 1 X1X minted per jump
  curveStartAgi: 100000, // Anti-whale kicks in after 100k AGI burned
  minRateFloor: 0.3,     // Minimum 0.3x rate for whales
};
