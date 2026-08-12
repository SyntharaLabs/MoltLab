import { exitFullscreenForWalletApproval } from "./fullscreen.js";

export const CHAIN = Object.freeze({
  rpcUrl: "https://rpc.mainnet.x1.xyz",
  agiMint: "7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER",
  x1xMint: "7z2PRr3SXJsVpvpqSnvMphjbwpWgigFXpXoozqjc3N46",
  gameProgram: "BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4",
  tokenProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  token2022Program: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  associatedTokenProgram: "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  memoProgram: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
});
export const START_SESSION_DISCRIMINATOR = Object.freeze([178, 91, 163, 60, 179, 148, 235, 199]);
export const CLAIM_WAVE_DISCRIMINATOR = Object.freeze([215, 35, 176, 137, 172, 176, 45, 228]);
const TOKEN_ACCOUNT_SIZE = 165;
const INSUFFICIENT_XNT_MESSAGE = "Not enough XNT for network fees. Add XNT to this wallet, then try again. No reward transaction was sent.";

const asKey = (web3, value) => value instanceof web3.PublicKey ? value : new web3.PublicKey(value);

function bytes(value) {
  if (!(value instanceof Uint8Array)) throw new Error("Malformed account data");
  return value;
}

function keyBytes(key) {
  const value = key?.toBuffer?.();
  if (!ArrayBuffer.isView(value) || value.BYTES_PER_ELEMENT !== 1 || value.byteLength !== 32)
    throw new Error("Malformed public key");
  return Uint8Array.from(value);
}

function bytesEqual(left, right) {
  if (!(left instanceof Uint8Array) || !(right instanceof Uint8Array) || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false;
  return true;
}

function keyEqual(left, right) {
  try { return bytesEqual(keyBytes(left), keyBytes(right)); } catch { return false; }
}

function base58Encode(input) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = 0n;
  for (const byte of input) value = value * 256n + BigInt(byte);
  let encoded = "";
  while (value) { encoded = alphabet[Number(value % 58n)] + encoded; value /= 58n; }
  for (const byte of input) { if (byte) break; encoded = `1${encoded}`; }
  return encoded || "1";
}

function decodeBase64(value) {
  const encoded = String(value || "").trim();
  if (!encoded || encoded.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))
    throw new Error("Wallet returned invalid signed transaction encoding");
  let binary;
  try { binary = globalThis.atob(encoded); } catch { throw new Error("Wallet returned invalid signed transaction encoding"); }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function normalizeSignedTransaction(web3, response) {
  if (response instanceof web3.Transaction) {
    const raw = new Uint8Array(response.serialize());
    return { transaction: response, raw };
  }
  const payload = response?.signedTransaction ?? response?._signedBytes;
  const raw = typeof payload === "string"
    ? decodeBase64(payload)
    : ArrayBuffer.isView(payload)
      ? new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength)
      : payload instanceof ArrayBuffer
        ? new Uint8Array(payload)
        : null;
  if (!raw?.length || typeof web3.Transaction.from !== "function")
    throw new Error("Wallet returned a malformed signed transaction");
  let transaction;
  try { transaction = web3.Transaction.from(raw); } catch { throw new Error("Wallet returned an unreadable signed transaction"); }
  if (!(transaction instanceof web3.Transaction) || !bytesEqual(raw, new Uint8Array(transaction.serialize())))
    throw new Error("Wallet returned non-canonical signed transaction bytes");
  return { transaction, raw };
}

function requireOwner(web3, info, expected, label) {
  if (!info?.owner || !keyEqual(info.owner, asKey(web3, expected))) throw new Error(`${label} has an unexpected owner program`);
}

function validateMint(web3, info) {
  const supported = [CHAIN.tokenProgram, CHAIN.token2022Program].find((program) => info?.owner && keyEqual(info.owner, asKey(web3, program)));
  if (!supported) throw new Error("AGI mint owner is not a supported SPL Token program");
  const data = bytes(info.data);
  if (data.length < 82) throw new Error("AGI mint data is malformed");
  if (data[45] !== 1) throw new Error("AGI mint is not initialized");
  if (!Number.isInteger(data[44]) || data[44] > 18) throw new Error("AGI mint decimals are not sane");
  return { tokenProgram: supported, decimals: data[44] };
}

function validateTokenAccount(web3, info, { ownerProgram, mint, authority, label }) {
  requireOwner(web3, info, ownerProgram, label);
  const data = bytes(info.data);
  if (data.length < 165) throw new Error(`${label} data is malformed`);
  if (!bytesEqual(data.subarray(0, 32), keyBytes(mint))) throw new Error(`${label} mint does not match`);
  if (!bytesEqual(data.subarray(32, 64), keyBytes(authority))) throw new Error(`${label} authority does not match`);
  if (data[108] !== 1) throw new Error(`${label} is uninitialized or frozen`);
  return data;
}

function deriveAta(web3, owner, mint, tokenProgram) {
  return web3.PublicKey.findProgramAddressSync(
    [owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()],
    asKey(web3, CHAIN.associatedTokenProgram),
  )[0];
}

export function deriveRewardAccounts({ web3, walletAddress, agiTokenProgram = CHAIN.tokenProgram }) {
  const wallet = asKey(web3, walletAddress);
  const agiMint = asKey(web3, CHAIN.agiMint);
  const x1xMint = asKey(web3, CHAIN.x1xMint);
  const program = asKey(web3, CHAIN.gameProgram);
  const agiProgram = asKey(web3, agiTokenProgram);
  const tokenProgram = asKey(web3, CHAIN.tokenProgram);
  const [statePda] = web3.PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("state"), agiMint.toBuffer(), x1xMint.toBuffer()],
    program,
  );
  const [sessionPda] = web3.PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("gunner_session"), statePda.toBuffer(), wallet.toBuffer()],
    program,
  );
  return {
    wallet, agiMint, x1xMint, program, agiTokenProgram: agiProgram,
    statePda, sessionPda,
    agiAta: deriveAta(web3, wallet, agiMint, agiProgram),
    x1xAta: deriveAta(web3, wallet, x1xMint, tokenProgram),
  };
}

function instruction(web3, value) {
  return new web3.TransactionInstruction(value);
}

export function buildStartSessionTransaction({ web3, accounts, blockhash }) {
  const tx = new web3.Transaction();
  tx.add(instruction(web3, {
    programId: accounts.program,
    keys: [
      { pubkey: accounts.statePda, isSigner: false, isWritable: false },
      { pubkey: accounts.sessionPda, isSigner: false, isWritable: true },
      { pubkey: accounts.wallet, isSigner: true, isWritable: true },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: new Uint8Array(START_SESSION_DISCRIMINATOR),
  }));
  tx.feePayer = accounts.wallet;
  tx.recentBlockhash = blockhash;
  return tx;
}

export function memoForLevel(level) {
  const reward = rewardForLevel(level);
  return `MoltWing Level ${level} Clear\nBurn ${reward.agi} AGI → Mint ${reward.x1x} X1X\nDeflationary game rewards on X1 Blockchain`;
}

function createAtaInstruction(web3, accounts) {
  return instruction(web3, {
    programId: asKey(web3, CHAIN.associatedTokenProgram),
    keys: [
      { pubkey: accounts.wallet, isSigner: true, isWritable: true },
      { pubkey: accounts.x1xAta, isSigner: false, isWritable: true },
      { pubkey: accounts.wallet, isSigner: false, isWritable: false },
      { pubkey: accounts.x1xMint, isSigner: false, isWritable: false },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: asKey(web3, CHAIN.tokenProgram), isSigner: false, isWritable: false },
    ],
    data: new Uint8Array(),
  });
}

export function buildClaimTransaction({ web3, accounts, level, blockhash, x1xAtaExists, objective = {} }) {
  const tx = new web3.Transaction();
  tx.add(instruction(web3, {
    programId: asKey(web3, CHAIN.memoProgram),
    keys: [{ pubkey: accounts.wallet, isSigner: true, isWritable: false }],
    data: new TextEncoder().encode(memoForLevel(level, objective)),
  }));
  if (!x1xAtaExists) tx.add(createAtaInstruction(web3, accounts));
  tx.add(instruction(web3, {
    programId: accounts.program,
    keys: [
      { pubkey: accounts.statePda, isSigner: false, isWritable: true },
      { pubkey: accounts.sessionPda, isSigner: false, isWritable: true },
      { pubkey: accounts.wallet, isSigner: true, isWritable: true },
      { pubkey: accounts.agiMint, isSigner: false, isWritable: true },
      { pubkey: accounts.agiAta, isSigner: false, isWritable: true },
      { pubkey: accounts.x1xMint, isSigner: false, isWritable: true },
      { pubkey: accounts.x1xAta, isSigner: false, isWritable: true },
      { pubkey: accounts.agiTokenProgram, isSigner: false, isWritable: false },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: buildClaimWaveData(level),
  }));
  tx.feePayer = accounts.wallet;
  tx.recentBlockhash = blockhash;
  return tx;
}

export function rewardForLevel(level) {
  if (!Number.isInteger(level) || level < 1)
    throw new TypeError("Reward level must be a positive integer");
  return { level, agi: level * 100, x1x: level * 1000 };
}

export function buildClaimWaveData(level) {
  rewardForLevel(level);
  const data = new Uint8Array(16);
  data.set(CLAIM_WAVE_DISCRIMINATOR);
  let value = BigInt(level);
  for (let index = 8; index < 16; index += 1) {
    data[index] = Number(value & 0xffn);
    value >>= 8n;
  }
  return data;
}

export function classifySigningContext({ connected, address, runAddress, network } = {}) {
  if (!connected)
    return { ok: false, code: "disconnected", message: "Reconnect the wallet that started this run" };
  if (!address || !runAddress || address !== runAddress)
    return { ok: false, code: "account-changed", message: "Switch back to the wallet that enabled rewards" };
  if (!/^(X1 Mainnet|x1:mainnet)$/i.test(String(network || "").trim()))
    return { ok: false, code: "wrong-network", message: "Switch the connected wallet to X1 Mainnet" };
  return { ok: true, address };
}

function errorText(error) {
  return String(error?.message || error || "unknown").slice(0, 120);
}

export function classifyClaimException({ phase, error, sig = null }) {
  if (error?.code === "INSUFFICIENT_XNT")
    return { ok: false, outcome: "retryable", message: INSUFFICIENT_XNT_MESSAGE, sig: null };
  if (phase === "submitted")
    return { ok: false, outcome: "uncertain", message: "Transaction submitted, but confirmation status is unknown. Check the existing transaction before retrying.", sig: sig || null };
  if (phase === "signed")
    return { ok: false, outcome: "uncertain", message: sig ? "Transaction signed, but confirmation status is unknown. Check the existing transaction before retrying." : "Wallet signed, but submission status is unknown. Check X1 Wallet activity before trying again.", sig: sig || null };
  const detail = errorText(error);
  return {
    ok: false,
    outcome: "retryable",
    message: /reject|denied|cancel/i.test(detail)
      ? "Transaction cancelled — no reward transaction was sent"
      : `Transaction not sent: ${detail}`,
    sig: null,
  };
}

export function recoveryForResult(result) {
  if (!result || result.ok) return null;
  if (result.outcome === "uncertain") return result.sig ? "check" : null;
  return result.outcome === "retryable" ? "retry" : null;
}

export function operationForRecovery(recovery) {
  if (recovery === "check") return "reconcile";
  if (recovery === "retry") return "submit";
  return null;
}

export function onChainFailureResult(error, sig) {
  const detail = Array.isArray(error?.InstructionError) ? error.InstructionError[1] : null;
  if (detail && typeof detail === "object" && detail.Custom === 6008)
    return { ok: false, outcome: "retryable", message: "The on-chain play-time reward timer has not elapsed. Wait a moment, then try again; no AGI was burned and no X1X was minted.", sig: sig || null };
  let encoded = "unknown on-chain error";
  try { encoded = JSON.stringify(error).slice(0, 90); } catch {}
  return { ok: false, outcome: "retryable", message: `Transaction failed on-chain: ${encoded} — no burn or mint occurred; try again`, sig: sig || null };
}

export function classifySignatureStatus(status, sig = null) {
  const ownsErr = status != null && typeof status === "object" && Object.prototype.hasOwnProperty.call(status, "err");
  if (ownsErr && status.err != null) return onChainFailureResult(status.err, sig);
  if (ownsErr && status.err === null && ["confirmed", "finalized"].includes(status.confirmationStatus))
    return { ok: true, outcome: "confirmed", message: "Transaction confirmed", sig: sig || null };
  return { ok: false, outcome: "uncertain", message: "Transaction is still pending or not visible yet. Check again before retrying.", sig: sig || null };
}

export class RewardChainClient {
  constructor({ web3, connection, provider, getProvider = () => provider, getWalletState = () => null, onPhase = () => {}, onPending = () => {}, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), maxPolls = 20 }) {
    this.web3 = web3;
    this.connection = connection;
    this.provider = provider;
    this.getProvider = getProvider;
    this.getWalletState = getWalletState;
    this.onPhase = onPhase;
    this.onPending = onPending;
    this.sleep = sleep;
    this.maxPolls = maxPolls;
  }

  phase(value) {
    this.onPhase(value);
  }

  blocked(walletState) {
    const context = classifySigningContext(walletState);
    return context.ok ? null : { ...context, outcome: "retryable", sig: null };
  }

  requireFresh(expectedState) {
    const provider = this.getProvider();
    if (provider !== this.provider) throw new Error("Wallet provider changed while preparing transaction");
    const state = this.getWalletState();
    if (!state) throw new Error("Unable to re-read wallet state before signing");
    const blocked = classifySigningContext({ ...state, runAddress: expectedState.runAddress });
    if (!blocked.ok || state.address !== expectedState.address)
      throw new Error(blocked.message || "Wallet context changed while preparing transaction");
    if (!provider?.publicKey || !keyEqual(provider.publicKey, asKey(this.web3, expectedState.address)))
      throw new Error("Wallet provider account does not match the pinned run account");
    return provider;
  }

  async ensureGas(wallet) {
    if (await this.connection.getBalance(wallet) < 1_000_000)
      throw new Error("Not enough XNT for transaction fees");
  }

  async ensureTransactionFunding(wallet, tx, additionalLamports = 0) {
    if (!(tx instanceof this.web3.Transaction) || typeof tx.compileMessage !== "function")
      throw new Error("Unable to calculate the XNT transaction fee");
    const fee = (await this.connection.getFeeForMessage(tx.compileMessage()))?.value;
    if (!Number.isSafeInteger(fee) || fee < 0 || !Number.isSafeInteger(additionalLamports) || additionalLamports < 0)
      throw new Error("Unable to calculate the XNT transaction fee");
    const balance = await this.connection.getBalance(wallet);
    if (balance < fee + additionalLamports) {
      const error = new Error(INSUFFICIENT_XNT_MESSAGE);
      error.code = "INSUFFICIENT_XNT";
      throw error;
    }
  }

  async confirm(sig) {
    for (let attempt = 0; attempt < this.maxPolls; attempt += 1) {
      try {
        const { value } = await this.connection.getSignatureStatuses([sig]);
        const result = classifySignatureStatus(value?.[0], sig);
        if (result.outcome !== "uncertain") return result;
      } catch {}
      if (attempt + 1 < this.maxPolls) await this.sleep(800);
    }
    return classifySignatureStatus(null, sig);
  }

  async submit(tx, expectedState, identity) {
    let phase = "signing";
    let sig = null;
    try {
      const provider = this.requireFresh(expectedState);
      if (!(tx instanceof this.web3.Transaction) || typeof tx.serializeMessage !== "function")
        throw new Error("Malformed unsigned transaction");
      const canonicalMessage = new Uint8Array(tx.serializeMessage());
      this.phase(phase);
      const signedResponse = await provider.signTransaction(tx);
      const { transaction: signed, raw: signedBytes } = normalizeSignedTransaction(this.web3, signedResponse);
      if (typeof signed.serializeMessage !== "function")
        throw new Error("Wallet returned a malformed signed transaction");
      if (!bytesEqual(canonicalMessage, new Uint8Array(signed.serializeMessage())))
        throw new Error("Wallet changed the transaction message");
      const feeSignature = Array.isArray(signed.signatures)
        ? signed.signatures.find((entry) => entry?.publicKey && keyEqual(entry.publicKey, tx.feePayer))?.signature
        : null;
      if (!(feeSignature instanceof Uint8Array) || feeSignature.length !== 64)
        throw new Error("Wallet did not provide the expected 64-byte fee-payer signature");
      sig = base58Encode(feeSignature);
      phase = "signed";
      this.phase(phase);
      this.onPending({ version: 1, ...identity, signature: sig });
      const rpcSig = await this.connection.sendRawTransaction(signedBytes, { skipPreflight: true });
      phase = "submitted";
      this.phase(phase);
      if (rpcSig !== sig) throw new Error("RPC returned a different transaction signature");
      const result = await this.confirm(sig);
      this.phase(result.outcome === "confirmed" ? "confirmed" : result.outcome);
      return result;
    } catch (error) {
      const result = classifyClaimException({ phase, error, sig });
      this.phase(result.outcome);
      return result;
    }
  }

  async startSession(walletState) {
    const blocked = this.blocked(walletState);
    if (blocked) return blocked;
    this.phase("preparing");
    try {
      const accounts = deriveRewardAccounts({ web3: this.web3, walletAddress: walletState.address });
      const existingSession = await this.connection.getAccountInfo(accounts.sessionPda);
      if (existingSession) {
        requireOwner(this.web3, existingSession, CHAIN.gameProgram, "Existing reward session");
        if (bytes(existingSession.data).length === 0) throw new Error("Existing reward session is malformed");
        const result = {
          ok: true,
          outcome: "confirmed",
          message: "Existing on-chain reward session found",
          sig: null,
        };
        this.phase("confirmed");
        return result;
      }
      await this.ensureGas(accounts.wallet);
      const { blockhash } = await this.connection.getLatestBlockhash("processed");
      return await this.submit(
        buildStartSessionTransaction({ web3: this.web3, accounts, blockhash }),
        walletState,
        { kind: "session", address: walletState.address },
      );
    } catch (error) {
      const result = classifyClaimException({ phase: "preparing", error });
      this.phase(result.outcome);
      return result;
    }
  }

  async claim(walletState, level, objective = {}) {
    rewardForLevel(level);
    const blocked = this.blocked(walletState);
    if (blocked) return blocked;
    this.phase("preparing");
    try {
      const agiMint = asKey(this.web3, CHAIN.agiMint);
      const mintInfo = await this.connection.getAccountInfo(agiMint);
      const { tokenProgram: agiTokenProgram, decimals } = validateMint(this.web3, mintInfo);
      const accounts = deriveRewardAccounts({
        web3: this.web3,
        walletAddress: walletState.address,
        agiTokenProgram,
      });
      const agiInfo = await this.connection.getAccountInfo(accounts.agiAta);
      if (!agiInfo)
        throw new Error("No AGI token account found; acquire AGI separately before claiming");
      const agiData = validateTokenAccount(this.web3, agiInfo, {
        ownerProgram: accounts.agiTokenProgram,
        mint: accounts.agiMint,
        authority: accounts.wallet,
        label: "AGI token account",
      });
      const rawBalance = new DataView(agiData.buffer, agiData.byteOffset, agiData.byteLength).getBigUint64(64, true);
      const required = BigInt(rewardForLevel(level).agi) * (10n ** BigInt(decimals));
      if (rawBalance < required)
        throw new Error(`Insufficient AGI balance; ${rewardForLevel(level).agi} AGI is required`);
      const x1xInfo = await this.connection.getAccountInfo(accounts.x1xAta);
      if (x1xInfo) validateTokenAccount(this.web3, x1xInfo, {
        ownerProgram: CHAIN.tokenProgram,
        mint: accounts.x1xMint,
        authority: accounts.wallet,
        label: "Existing X1X token account",
      });
      const x1xAtaExists = Boolean(x1xInfo);
      const x1xAccountRent = x1xAtaExists
        ? 0
        : await this.connection.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_SIZE);
      const { blockhash } = await this.connection.getLatestBlockhash("processed");
      const reward = rewardForLevel(level);
      const tx = buildClaimTransaction({ web3: this.web3, accounts, level, blockhash, x1xAtaExists, objective });
      await this.ensureTransactionFunding(accounts.wallet, tx, x1xAccountRent);
      return await this.submit(
        tx,
        walletState,
        { kind: "claim", address: walletState.address, level, agi: reward.agi, x1x: reward.x1x },
      );
    } catch (error) {
      const result = classifyClaimException({ phase: "preparing", error });
      this.phase(result.outcome);
      return result;
    }
  }

  async reconcile(sig) {
    try {
      const { value } = await this.connection.getSignatureStatuses([sig], { searchTransactionHistory: true });
      const result = classifySignatureStatus(value?.[0], sig);
      this.phase(result.outcome === "confirmed" ? "confirmed" : result.outcome);
      return result;
    } catch {
      const result = classifySignatureStatus(null, sig);
      this.phase("uncertain");
      return result;
    }
  }
}

export function rewardPreview(level) {
  const reward = rewardForLevel(level);
  return `Level ${level}: Burn ${reward.agi.toLocaleString("en-US")} AGI → Mint ${reward.x1x.toLocaleString("en-US")} X1X`;
}

const PENDING_REWARD_KEY = "moltwing-pending-reward-v1";
function readPendingReward(storage) {
  try {
    const value = JSON.parse(storage?.getItem(PENDING_REWARD_KEY) || "null");
    if (!value || value.version !== 1 || !["session", "claim"].includes(value.kind) || typeof value.address !== "string") return null;
    if (value.signature !== null && typeof value.signature !== "string") return null;
    if (value.kind === "claim" && (!Number.isInteger(value.level) || value.level < 1)) return null;
    return value;
  } catch { return null; }
}
function writePendingReward(storage, value) {
  try { storage?.setItem(PENDING_REWARD_KEY, JSON.stringify(value)); } catch {}
}
function clearPendingReward(storage) {
  try { storage?.removeItem(PENDING_REWARD_KEY); } catch {}
}

export class RewardController {
  constructor({ doc, root, wallet, makeClient }) {
    this.doc = doc;
    this.root = root;
    this.wallet = wallet;
    this.makeClient = makeClient;
    this.storage = root.localStorage;
    this.enableButton = doc.querySelector("#reward-enable");
    this.dismissPendingButton = doc.querySelector("#reward-dismiss-pending");
    this.rewardState = doc.querySelector("#wallet-reward-state");
    this.panel = doc.querySelector("#level-reward");
    this.preview = doc.querySelector("#reward-preview");
    this.result = doc.querySelector("#reward-result");
    this.claimButton = doc.querySelector("#reward-claim");
    this.bench = doc.querySelector("#reward-bench");
    this.nextButton = doc.querySelector("#next-level");
    this.restartButton = doc.querySelector("#restart");
    this.session = { active: false, address: "", sig: null, recovery: null };
    this.claimContext = null;
    this.skipArmed = false;
    this.busy = false;
    this.dismissiblePending = false;
    this.pending = readPendingReward(this.storage);
    if (this.pending && !this.pending.signature) {
      clearPendingReward(this.storage);
      this.pending = null;
    }
    const initialWallet = this.wallet.getState();
    this.walletKey = initialWallet.connected ? `${initialWallet.kind || "wallet"}:${initialWallet.address}` : "";
    if (this.pending?.kind === "session") {
      this.session = { active: false, address: this.pending.address, sig: this.pending.signature, recovery: this.pending.signature ? "check" : null };
      this.enableButton.textContent = this.pending.signature ? "CHECK SESSION TRANSACTION" : "CHECK X1 WALLET ACTIVITY";
      this.enableButton.disabled = !this.pending.signature;
    }
    this.enableButton?.addEventListener("click", () => this.enable());
    this.dismissPendingButton?.addEventListener("click", () => this.dismissUnresolvedPending());
    this.claimButton?.addEventListener("click", () => this.claim());
    this.nextButton?.addEventListener("click", (event) => this.captureNavigation(event), true);
    this.restartButton?.addEventListener("click", (event) => this.captureNavigation(event), true);
    root.addEventListener("keydown", (event) => this.captureNavigation(event), true);
    this.nextButton?.addEventListener("click", () => this.dismissReward());
    this.restartButton?.addEventListener("click", () => this.dismissReward());
    root.addEventListener("moltwing:wallet-state", (event) => this.walletChanged(event.detail));
    root.addEventListener("moltwing:level-cleared", (event) => this.levelCleared(event.detail));
    this.refreshWallet();
    this.updateNavigationLock();
  }

  persistPending(value) {
    this.pending = value;
    writePendingReward(this.storage, value);
    this.updateNavigationLock();
  }

  clearPending() {
    this.pending = null;
    clearPendingReward(this.storage);
    this.dismissiblePending = false;
    if (this.dismissPendingButton) this.dismissPendingButton.hidden = true;
    this.updateNavigationLock();
  }

  offerPendingDismiss(result) {
    this.dismissiblePending = Boolean(
      this.pending?.kind === "claim"
      && this.pending.signature
      && result?.outcome === "uncertain",
    );
    if (!this.dismissPendingButton) return;
    this.dismissPendingButton.hidden = !this.dismissiblePending;
    if (this.dismissiblePending)
      this.dismissPendingButton.textContent = "DISMISS UNRESOLVED LOCAL RECORD";
  }

  dismissUnresolvedPending() {
    if (!this.dismissiblePending || this.pending?.kind !== "claim" || !this.pending.signature) return false;
    const approved = this.root.confirm?.(
      "X1 Mainnet cannot currently find this prior reward transaction. Dismissing removes only this browser's local recovery record. It does not cancel, reverse, or rebroadcast any transaction. Continue?",
    ) === true;
    if (!approved) return false;
    this.clearPending();
    this.enableButton.textContent = "ENABLE LEVEL REWARDS";
    this.enableButton.title = "";
    if (this.rewardState) this.rewardState.textContent = "REWARDS APPROVAL";
    const visibleStatus = this.doc.querySelector("#asset-error");
    if (visibleStatus)
      visibleStatus.textContent = "LOCAL RECOVERY RECORD DISMISSED. CLICK LAUNCH TO PREPARE A NEW REWARD SESSION.";
    return true;
  }

  navigationBlocked() {
    return this.busy || Boolean(this.pending) || this.session.recovery === "check" || this.claimContext?.recovery === "check";
  }

  updateNavigationLock() {
    const blocked = this.navigationBlocked();
    if (this.nextButton) this.nextButton.disabled = blocked;
    if (this.restartButton) this.restartButton.disabled = blocked;
  }

  captureNavigation(event = {}) {
    const keyBlocked = event.type === "keydown" && ["Enter", "Space", "KeyR"].includes(event.code);
    const controlBlocked = event.type === "click" && [this.nextButton, this.restartButton].includes(event.target);
    if (this.navigationBlocked() && (keyBlocked || controlBlocked)) {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      return true;
    }
    const unclaimedSkip = event.type === "click"
      && event.target === this.nextButton
      && this.claimContext
      && !this.claimContext.settled
      && !this.panel?.hidden;
    if (!unclaimedSkip) return false;
    if (this.skipArmed) {
      this.skipArmed = false;
      return false;
    }
    this.skipArmed = true;
    this.nextButton.textContent = "CONFIRM SKIP REWARD";
    this.result.textContent = "Reward not claimed. Press again to skip it and start the next level.";
    event.preventDefault?.();
    event.stopImmediatePropagation?.();
    return true;
  }

  client(onPhase = () => {}) {
    return this.makeClient({
      provider: this.wallet.getProvider(),
      onPhase,
      onPending: (pending) => this.persistPending(pending),
    });
  }

  walletChanged(state = this.wallet.getState()) {
    this.walletKey = state?.connected ? `${state.kind || "wallet"}:${state.address}` : "";
    this.refreshWallet();
  }

  refreshWallet() {
    const state = this.wallet.getState();
    if (!this.enableButton) return;
    if (this.session.active && state.address !== this.session.address) {
      this.session.active = false;
      this.enableButton.classList.remove("session-active");
      this.enableButton.textContent = "ENABLE LEVEL REWARDS";
    }
    this.enableButton.hidden = !state.connected || this.session.active;
    if (this.rewardState) this.rewardState.textContent = state.connected ? this.session.active ? "REWARDS READY" : "REWARDS APPROVAL" : "CONNECT TO PLAY";
  }

  enable() {
    if (this.enableTask) return this.enableTask;
    this.enableTask = this.enableOnce().finally(() => { this.enableTask = null; });
    return this.enableTask;
  }

  async enableOnce() {
    if (this.busy)
      return { ok: false, outcome: "retryable", message: "A wallet action is already in progress", sig: null };
    const current = this.wallet.getState();
    if (!current.connected) {
      this.wallet.open();
      return { ok: false, outcome: "retryable", message: "Connect X1 Wallet before launching MoltWing", sig: null };
    }
    if (this.pending?.kind === "claim") {
      if (current.address !== this.pending.address) {
        const result = { ok: false, outcome: "retryable", message: "Switch back to the wallet with the pending reward transaction", sig: this.pending.signature };
        this.enableButton.textContent = result.message.toUpperCase();
        this.enableButton.title = result.message;
        return result;
      }
      const prior = await this.client().reconcile(this.pending.signature);
      if (prior.outcome === "uncertain") {
        this.offerPendingDismiss(prior);
        this.enableButton.textContent = "CHECK PRIOR REWARD TRANSACTION";
        this.enableButton.title = prior.message;
        if (this.rewardState) this.rewardState.textContent = "CHECK TRANSACTION";
        return prior;
      }
      this.clearPending();
    }
    if (this.pending?.kind === "session" && !this.pending.signature) {
      this.clearPending();
    }
    if (this.pending?.kind === "session" && current.address !== this.pending.address) {
      const result = { ok: false, outcome: "retryable", message: "Switch back to the wallet with the pending reward session", sig: this.pending.signature };
      this.enableButton.textContent = result.message.toUpperCase();
      this.enableButton.title = result.message;
      return result;
    }
    const candidate = { ...current, runAddress: this.pending?.kind === "session" ? this.pending.address : current.runAddress || current.address };
    const blocked = classifySigningContext(candidate);
    if (!blocked.ok) {
      this.enableButton.textContent = blocked.message.toUpperCase();
      this.enableButton.title = blocked.message;
      return { ...blocked, outcome: "retryable", sig: null };
    }
    this.busy = true;
    this.enableButton.disabled = true;
    this.updateNavigationLock();
    const client = this.client((phase) => {
      this.enableButton.textContent = phase === "signing" ? "APPROVE SESSION IN WALLET" : phase === "submitted" ? "CONFIRMING SESSION…" : "PREPARING SESSION…";
      if (this.rewardState) this.rewardState.textContent = phase === "signing" ? "APPROVE IN WALLET" : phase === "submitted" ? "CONFIRMING…" : "PREPARING REWARDS…";
    });
    let result;
    if (this.session.recovery === "check" && this.session.sig)
      result = await client.reconcile(this.session.sig);
    else {
      this.wallet.pinRunAddress();
      result = await client.startSession({ ...this.wallet.getState(), runAddress: candidate.address });
    }
    this.busy = false;
    this.session.sig = result.sig;
    this.session.recovery = recoveryForResult(result);
    if (result.outcome === "confirmed") {
      this.clearPending();
      this.session = { active: true, address: candidate.address, sig: result.sig, recovery: null };
      this.enableButton.textContent = "LEVEL REWARDS ENABLED";
      if (this.rewardState) this.rewardState.textContent = "REWARDS READY";
      this.enableButton.classList.add("session-active");
      this.enableButton.disabled = false;
      this.enableButton.hidden = true;
    } else if (result.outcome === "uncertain") {
      this.persistPending({ version: 1, kind: "session", signature: result.sig || null, address: candidate.address });
      this.enableButton.textContent = result.sig ? "CHECK SESSION TRANSACTION" : "TRY ENABLE REWARDS AGAIN";
      if (this.rewardState) this.rewardState.textContent = result.sig ? "CHECK TRANSACTION" : "APPROVAL NEEDED";
      this.enableButton.disabled = false;
      this.enableButton.title = result.message;
    } else {
      this.clearPending();
      this.enableButton.textContent = "TRY ENABLE REWARDS AGAIN";
      if (this.rewardState) this.rewardState.textContent = "APPROVAL NEEDED";
      this.enableButton.disabled = false;
      this.enableButton.title = result.message;
    }
    this.updateNavigationLock();
    return result;
  }

  levelCleared(detail = {}) {
    if (this.busy || this.claimContext?.recovery === "check") return;
    let reward;
    try { reward = rewardForLevel(detail.level); } catch { return; }
    const pending = this.pending?.kind === "claim" ? this.pending : null;
    if (pending && (pending.level !== reward.level || pending.address !== this.wallet.getState().address)) return;
    this.skipArmed = false;
    this.claimContext = {
      ...reward,
      score: detail.score,
      objective: {
        collected: detail.x1xCollected,
        required: detail.x1xRequired,
        available: detail.x1xAvailable,
      },
      settled: false,
      sig: pending?.signature || null,
      recovery: pending?.signature ? "check" : null,
    };
    this.panel.hidden = false;
    this.preview.textContent = rewardPreview(reward.level);
    this.result.textContent = pending
      ? pending.signature ? "A prior reward transaction is unresolved. Check that transaction before continuing." : "A signed wallet action has unresolved status. Check X1 Wallet activity before continuing."
      : this.session.active
        ? "Session confirmed. Claim only when you are ready to approve the atomic reward transaction."
        : "Connect X1 Wallet before launch to prepare level rewards automatically.";
    this.claimButton.hidden = false;
    this.claimButton.disabled = !this.session.active || Boolean(pending && !pending.signature);
    this.claimButton.textContent = pending ? pending.signature ? "CHECK TRANSACTION" : "CHECK X1 WALLET ACTIVITY" : "CLAIM REWARD";
    this.bench.hidden = !pending?.signature;
    if (pending?.signature) this.bench.href = `https://x1bench.vercel.app/#${encodeURIComponent(pending.signature)}`;
    this.nextButton.textContent = "SKIP REWARD · NEXT LEVEL";
    this.updateNavigationLock();
  }

  async claim() {
    const context = this.claimContext;
    if (!context || context.settled || this.busy || (this.pending?.kind === "claim" && !this.pending.signature)) return;
    const state = this.wallet.getState();
    if (!this.session.active || state.address !== this.session.address) {
      this.result.textContent = "Reconnect the wallet that enabled this run, or enable rewards before launch.";
      return;
    }
    this.skipArmed = false;
    this.nextButton.textContent = "SKIP REWARD · NEXT LEVEL";
    this.busy = true;
    this.claimButton.disabled = true;
    this.updateNavigationLock();
    try {
      if (this.doc.fullscreenElement) {
        this.result.textContent = "Exiting full screen for wallet approval…";
        await exitFullscreenForWalletApproval(this.doc);
        this.result.textContent = "Opening wallet approval…";
      }
    } catch (error) {
      this.busy = false;
      this.claimButton.disabled = false;
      this.result.textContent = error?.message || "Exit full screen before approving the wallet transaction.";
      this.updateNavigationLock();
      return;
    }
    const client = this.client((phase) => {
      const copy = { preparing: "Checking XNT gas and AGI balance…", signing: "Approve the reward in your wallet…", signed: "Signed. Submitting once…", submitted: "Submitted. Waiting for confirmation…" };
      if (copy[phase]) this.result.textContent = copy[phase];
    });
    const operation = operationForRecovery(context.recovery);
    const result = operation === "reconcile" && context.sig
      ? await client.reconcile(context.sig)
      : await client.claim(state, context.level, context.objective);
    this.busy = false;
    if (this.claimContext !== context) {
      if (result.outcome === "uncertain") this.persistPending({ version: 1, kind: "claim", signature: result.sig || null, address: state.address, level: context.level, agi: context.agi, x1x: context.x1x });
      this.updateNavigationLock();
      return;
    }
    context.sig = result.sig;
    context.recovery = recoveryForResult(result);
    if (result.outcome === "confirmed" || result.outcome === "retryable") this.clearPending();
    else if (result.outcome === "uncertain") this.persistPending({ version: 1, kind: "claim", signature: result.sig || null, address: state.address, level: context.level, agi: context.agi, x1x: context.x1x });
    this.result.textContent = result.message;
    if (result.sig) {
      this.bench.href = `https://x1bench.vercel.app/#${encodeURIComponent(result.sig)}`;
      this.bench.hidden = false;
    }
    if (result.outcome === "confirmed") {
      settleConfirmedOnce(context, () => {
        this.result.textContent = `✓ Burned ${context.agi.toLocaleString("en-US")} AGI → Minted ${context.x1x.toLocaleString("en-US")} X1X`;
        this.claimButton.textContent = "REWARD CLAIMED";
        this.claimButton.disabled = true;
        this.nextButton.textContent = "NEXT LEVEL";
        const detail = {
          confirmed: true,
          x1xReceived: true,
          signature: result.sig,
          player: state.address,
          level: context.level,
        };
        const event = typeof CustomEvent === "function"
          ? new CustomEvent("moltwing:normal-reward-confirmed", { detail })
          : new Event("moltwing:normal-reward-confirmed");
        if (!("detail" in event)) Object.defineProperty(event, "detail", { value: detail });
        this.root.dispatchEvent(event);
      });
      this.updateNavigationLock();
      return;
    }
    this.nextButton.textContent = "SKIP REWARD · NEXT LEVEL";
    this.claimButton.disabled = !context.recovery;
    this.claimButton.textContent = context.recovery === "check" ? "CHECK TRANSACTION" : context.recovery === "retry" ? "TRY AGAIN" : "CHECK X1 WALLET ACTIVITY";
    this.updateNavigationLock();
  }

  dismissReward() {
    if (!this.claimContext || this.panel?.hidden) return false;
    if (this.navigationBlocked()) return false;
    if (this.panel) this.panel.hidden = true;
    if (this.nextButton) this.nextButton.textContent = "NEXT LEVEL";
    this.skipArmed = false;
    this.claimContext = null;
    return true;
  }
}

export function mountRewardUI(doc = document, root = window) {
  const params = new URLSearchParams(root.location?.search || "");
  if (params.get("perfectCoreTest") === "1") return null;
  const wallet = root.__moltwingWallet;
  const web3 = root.solanaWeb3;
  if (!wallet || !web3 || !doc.querySelector("#reward-enable")) return null;
  const connection = new web3.Connection(CHAIN.rpcUrl, "confirmed");
  const controller = new RewardController({
    doc,
    root,
    wallet,
    makeClient: ({ provider, onPhase, onPending }) => new RewardChainClient({
      web3,
      connection,
      provider,
      getProvider: () => wallet.getProvider(),
      getWalletState: () => wallet.getState(),
      onPhase,
      onPending,
    }),
  });
  root.__moltwingReward = Object.freeze({
    isReady: () => controller.session.active,
    enable: () => controller.enable(),
  });
  return controller;
}

export function settleConfirmedOnce(context, onConfirmed) {
  if (!context || context.settled) return false;
  context.settled = true;
  onConfirmed();
  return true;
}
