import { CHAIN, RewardChainClient, classifySigningContext } from "./reward.js";
import { exitFullscreenForWalletApproval } from "./fullscreen.js";

export const CONTINUE = Object.freeze({
  xntLamports: 50_000_000n,
  gasBufferLamports: 5_000_000n,
  feeBps: 25n,
  slippageBps: 500n,
  xdexProgram: "sEsYH97wqmfnkzHedjNcw3zyJdPvUmsa9AixhS4b4fN",
  pool: "4sn8oCQWPikDxBkyRdd1S6bJ24oYjGF16aR7ZqCSXy4v",
  amm: "2eFPWosizV6nSAGeSvi5tRgXLoqhjnSesra23ALA248c",
  xntVault: "FSxoLLMasBzDnqPDU7VzKXDmfp34cKJxXQsoXQEvwECf",
  agiVault: "ELG1JmpJETYxZCwFBesCrpJDukfrMmND3gKtVnsKtMgi",
  observation: "CHobHjvibk3Tja3MfWEkVdzbJg8pDxFqh8qJ7WSUUXM4",
  wxntMint: "So11111111111111111111111111111111111111112",
});

const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const SWAP_DISCRIMINATOR = Object.freeze([143, 190, 90, 218, 196, 30, 51, 222]);
const asKey = (web3, value) => value instanceof web3.PublicKey ? value : new web3.PublicKey(value);

export function continuePolicy(level) {
  if (!Number.isInteger(level) || level < 1) throw new TypeError("Continue level must be a positive integer");
  return level === 1
    ? { level, kind: "free", xntLamports: 0n, gasBufferLamports: 0n }
    : { level, kind: "paid", xntLamports: CONTINUE.xntLamports, gasBufferLamports: CONTINUE.gasBufferLamports };
}

export function quoteContinue({ reserveIn, reserveOut }) {
  if (typeof reserveIn !== "bigint" || typeof reserveOut !== "bigint" || reserveIn <= 0n || reserveOut <= 0n)
    throw new TypeError("XDEX reserves must be positive integers");
  const amountIn = CONTINUE.xntLamports;
  const amountInAfterFee = amountIn * (10_000n - CONTINUE.feeBps) / 10_000n;
  const expectedOut = reserveOut * amountInAfterFee / (reserveIn + amountInAfterFee);
  const minOut = expectedOut * (10_000n - CONTINUE.slippageBps) / 10_000n;
  if (expectedOut <= 0n || minOut <= 0n) throw new Error("XDEX quote produced no AGI output");
  return { amountIn, amountInAfterFee, expectedOut, minOut };
}

function deriveAta(web3, owner, mint, tokenProgram, associatedTokenProgram) {
  return web3.PublicKey.findProgramAddressSync(
    [owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()],
    associatedTokenProgram,
  )[0];
}

export function deriveContinueAccounts({ web3, walletAddress, agiMint = CHAIN.agiMint }) {
  const wallet = asKey(web3, walletAddress);
  const xdexProgram = asKey(web3, CONTINUE.xdexProgram);
  const tokenProgram = asKey(web3, CHAIN.tokenProgram);
  const associatedTokenProgram = asKey(web3, CHAIN.associatedTokenProgram);
  const wxntMint = asKey(web3, CONTINUE.wxntMint);
  const agiMintKey = asKey(web3, agiMint);
  return {
    wallet,
    xdexProgram,
    pool: asKey(web3, CONTINUE.pool),
    amm: asKey(web3, CONTINUE.amm),
    xntVault: asKey(web3, CONTINUE.xntVault),
    agiVault: asKey(web3, CONTINUE.agiVault),
    observation: asKey(web3, CONTINUE.observation),
    wxntMint,
    agiMint: agiMintKey,
    tokenProgram,
    associatedTokenProgram,
    memoProgram: asKey(web3, CHAIN.memoProgram),
    systemProgram: asKey(web3, SYSTEM_PROGRAM),
    authority: web3.PublicKey.findProgramAddressSync(
      [new TextEncoder().encode("vault_and_lp_mint_auth_seed")],
      xdexProgram,
    )[0],
    wxntAta: deriveAta(web3, wallet, wxntMint, tokenProgram, associatedTokenProgram),
    agiAta: deriveAta(web3, wallet, agiMintKey, tokenProgram, associatedTokenProgram),
  };
}

const instruction = (web3, value) => new web3.TransactionInstruction(value);
function createAtaInstruction(web3, accounts, mint, ata) {
  return instruction(web3, {
    programId: accounts.associatedTokenProgram,
    keys: [
      { pubkey: accounts.wallet, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: accounts.wallet, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: accounts.systemProgram, isSigner: false, isWritable: false },
      { pubkey: accounts.tokenProgram, isSigner: false, isWritable: false },
    ],
    data: new Uint8Array(),
  });
}

export function buildContinueTransaction({ web3, accounts, level, blockhash, minOut, wxntAtaExists, agiAtaExists }) {
  if (continuePolicy(level).kind !== "paid") throw new Error("Level 1 retry does not require a paid transaction");
  if (typeof minOut !== "bigint" || minOut <= 0n) throw new TypeError("Continue minimum AGI output must be positive");
  const tx = new web3.Transaction();
  tx.add(instruction(web3, {
    programId: accounts.memoProgram,
    keys: [{ pubkey: accounts.wallet, isSigner: true, isWritable: false }],
    data: new TextEncoder().encode(`MoltWing Continue Level ${level}\nBuy & burn 0.05 XNT of AGI\nX1 Blockchain`),
  }));
  if (!wxntAtaExists) tx.add(createAtaInstruction(web3, accounts, accounts.wxntMint, accounts.wxntAta));
  if (!agiAtaExists) tx.add(createAtaInstruction(web3, accounts, accounts.agiMint, accounts.agiAta));

  const transferData = new Uint8Array(12);
  const transferView = new DataView(transferData.buffer);
  transferView.setUint32(0, 2, true);
  transferView.setBigUint64(4, CONTINUE.xntLamports, true);
  tx.add(instruction(web3, {
    programId: accounts.systemProgram,
    keys: [
      { pubkey: accounts.wallet, isSigner: true, isWritable: true },
      { pubkey: accounts.wxntAta, isSigner: false, isWritable: true },
    ],
    data: transferData,
  }));
  tx.add(instruction(web3, {
    programId: accounts.tokenProgram,
    keys: [{ pubkey: accounts.wxntAta, isSigner: false, isWritable: true }],
    data: new Uint8Array([17]),
  }));

  const swapData = new Uint8Array(24);
  swapData.set(SWAP_DISCRIMINATOR);
  const swapView = new DataView(swapData.buffer);
  swapView.setBigUint64(8, CONTINUE.xntLamports, true);
  swapView.setBigUint64(16, minOut, true);
  tx.add(instruction(web3, {
    programId: accounts.xdexProgram,
    keys: [
      { pubkey: accounts.wallet, isSigner: true, isWritable: false },
      { pubkey: accounts.authority, isSigner: false, isWritable: false },
      { pubkey: accounts.amm, isSigner: false, isWritable: false },
      { pubkey: accounts.pool, isSigner: false, isWritable: true },
      { pubkey: accounts.wxntAta, isSigner: false, isWritable: true },
      { pubkey: accounts.agiAta, isSigner: false, isWritable: true },
      { pubkey: accounts.xntVault, isSigner: false, isWritable: true },
      { pubkey: accounts.agiVault, isSigner: false, isWritable: true },
      { pubkey: accounts.tokenProgram, isSigner: false, isWritable: false },
      { pubkey: accounts.tokenProgram, isSigner: false, isWritable: false },
      { pubkey: accounts.wxntMint, isSigner: false, isWritable: false },
      { pubkey: accounts.agiMint, isSigner: false, isWritable: false },
      { pubkey: accounts.observation, isSigner: false, isWritable: true },
    ],
    data: swapData,
  }));

  const burnData = new Uint8Array(9);
  burnData[0] = 8;
  new DataView(burnData.buffer).setBigUint64(1, minOut, true);
  tx.add(instruction(web3, {
    programId: accounts.tokenProgram,
    keys: [
      { pubkey: accounts.agiAta, isSigner: false, isWritable: true },
      { pubkey: accounts.agiMint, isSigner: false, isWritable: true },
      { pubkey: accounts.wallet, isSigner: true, isWritable: false },
    ],
    data: burnData,
  }));
  tx.feePayer = accounts.wallet;
  tx.recentBlockhash = blockhash;
  return tx;
}

function bytesEqual(left, right) {
  if (!(left instanceof Uint8Array) || !(right instanceof Uint8Array) || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false;
  return true;
}
function keyEqual(left, right) {
  try { return bytesEqual(left.toBuffer(), right.toBuffer()); } catch { return false; }
}
function requireOwner(info, owner, label) {
  if (!info?.owner || !keyEqual(info.owner, owner)) throw new Error(`${label} has an unexpected owner`);
}
function requireMint(info, tokenProgram, label) {
  requireOwner(info, tokenProgram, label);
  const data = info?.data;
  if (!(data instanceof Uint8Array) || data.length < 82) throw new Error(`${label} is malformed`);
  if (data[44] !== 9 || data[45] !== 1) throw new Error(`${label} is not the initialized 9-decimal mint`);
}
function readTokenAccount(info, { tokenProgram, mint, authority, label }) {
  requireOwner(info, tokenProgram, label);
  const data = info?.data;
  if (!(data instanceof Uint8Array) || data.length < 165) throw new Error(`${label} is malformed`);
  if (!bytesEqual(data.subarray(0, 32), mint.toBuffer())) throw new Error(`${label} mint does not match`);
  if (!bytesEqual(data.subarray(32, 64), authority.toBuffer())) throw new Error(`${label} authority does not match`);
  if (data[108] !== 1) throw new Error(`${label} is uninitialized or frozen`);
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(64, true);
}

export class ContinueChainClient {
  constructor({ web3, connection, provider, getProvider = () => provider, getWalletState = () => null, submitter = null, onPhase = () => {}, onPending = () => {}, sleep, maxPolls } = {}) {
    this.web3 = web3;
    this.connection = connection;
    this.onPhase = onPhase;
    this.submitter = submitter || new RewardChainClient({ web3, connection, provider, getProvider, getWalletState, onPhase, onPending, sleep, maxPolls });
  }
  phase(value) { this.onPhase(value); }
  async reconcile(signature) { return this.submitter.reconcile(signature); }
  async continue(walletState, level) {
    if (continuePolicy(level).kind !== "paid") return { ok: true, outcome: "confirmed", message: "Level 1 retry is free", sig: null };
    const context = classifySigningContext(walletState);
    if (!context.ok) return { ...context, outcome: "retryable", sig: null };
    this.phase("preparing");
    try {
      const accounts = deriveContinueAccounts({ web3: this.web3, walletAddress: walletState.address });
      const balance = await this.connection.getBalance(accounts.wallet);
      if (balance < Number(CONTINUE.xntLamports + CONTINUE.gasBufferLamports))
        throw new Error("Not enough XNT; 0.055 XNT is required for the 0.05 XNT Continue plus fees");
      const [programInfo, poolInfo, ammInfo, observationInfo, wxntMintInfo, agiMintInfo, xntVaultInfo, agiVaultInfo, wxntAtaInfo, agiAtaInfo] = await Promise.all([
        this.connection.getAccountInfo(accounts.xdexProgram),
        this.connection.getAccountInfo(accounts.pool),
        this.connection.getAccountInfo(accounts.amm),
        this.connection.getAccountInfo(accounts.observation),
        this.connection.getAccountInfo(accounts.wxntMint),
        this.connection.getAccountInfo(accounts.agiMint),
        this.connection.getAccountInfo(accounts.xntVault),
        this.connection.getAccountInfo(accounts.agiVault),
        this.connection.getAccountInfo(accounts.wxntAta),
        this.connection.getAccountInfo(accounts.agiAta),
      ]);
      if (!programInfo?.executable) throw new Error("Pinned XDEX program is not executable");
      requireOwner(poolInfo, accounts.xdexProgram, "XDEX pool");
      requireOwner(ammInfo, accounts.xdexProgram, "XDEX AMM");
      requireOwner(observationInfo, accounts.xdexProgram, "XDEX observation account");
      requireMint(wxntMintInfo, accounts.tokenProgram, "WXNT mint");
      requireMint(agiMintInfo, accounts.tokenProgram, "AGI mint");
      const reserveIn = readTokenAccount(xntVaultInfo, { tokenProgram: accounts.tokenProgram, mint: accounts.wxntMint, authority: accounts.authority, label: "XDEX XNT vault" });
      const reserveOut = readTokenAccount(agiVaultInfo, { tokenProgram: accounts.tokenProgram, mint: accounts.agiMint, authority: accounts.authority, label: "XDEX AGI vault" });
      if (wxntAtaInfo) readTokenAccount(wxntAtaInfo, { tokenProgram: accounts.tokenProgram, mint: accounts.wxntMint, authority: accounts.wallet, label: "Existing WXNT account" });
      if (agiAtaInfo) readTokenAccount(agiAtaInfo, { tokenProgram: accounts.tokenProgram, mint: accounts.agiMint, authority: accounts.wallet, label: "Existing AGI account" });
      const quote = quoteContinue({ reserveIn, reserveOut });
      const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash("confirmed");
      const tx = buildContinueTransaction({
        web3: this.web3,
        accounts,
        level,
        blockhash,
        minOut: quote.minOut,
        wxntAtaExists: Boolean(wxntAtaInfo),
        agiAtaExists: Boolean(agiAtaInfo),
      });
      this.phase("simulating");
      const simulationTx = new this.web3.VersionedTransaction(tx.compileMessage());
      const simulation = await this.connection.simulateTransaction(simulationTx, {
        sigVerify: false,
        replaceRecentBlockhash: false,
        commitment: "confirmed",
      });
      if (!simulation?.value || simulation.value.err !== null)
        throw new Error(`Continue simulation failed: ${JSON.stringify(simulation?.value?.err ?? "invalid RPC response")}`);
      return await this.submitter.submit(
        tx,
        walletState,
        {
          kind: "continue",
          address: walletState.address,
          level,
          xntLamports: CONTINUE.xntLamports.toString(),
          minOut: quote.minOut.toString(),
          reserveIn: reserveIn.toString(),
          reserveOut: reserveOut.toString(),
          expectedOut: quote.expectedOut.toString(),
          blockhash,
          lastValidBlockHeight,
          route: `${CONTINUE.xdexProgram}:${CONTINUE.pool}:${CONTINUE.xntVault}:${CONTINUE.agiVault}`,
        },
      );
    } catch (error) {
      const result = { ok: false, outcome: "retryable", message: String(error?.message || error || "Continue preparation failed").slice(0, 160), sig: null };
      this.phase("retryable");
      return result;
    }
  }
}

const CONTINUE_STORAGE_KEY = "moltwing:continue:v1";
export class ContinueController {
  constructor({ chain, storage = globalThis.localStorage, beforeWalletApproval = async () => {}, onContinued = () => {}, onChange = () => {} } = {}) {
    this.chain = chain;
    this.storage = storage;
    this.beforeWalletApproval = beforeWalletApproval;
    this.onContinued = onContinued;
    this.onChange = onChange;
    this.busy = false;
  }
  pending() {
    try { return JSON.parse(this.storage?.getItem?.(CONTINUE_STORAGE_KEY) || "null"); } catch { return null; }
  }
  preserve(value) {
    try { value ? this.storage?.setItem?.(CONTINUE_STORAGE_KEY, JSON.stringify(value)) : this.storage?.removeItem?.(CONTINUE_STORAGE_KEY); } catch {}
  }
  async continue(walletState, level) {
    if (this.busy) return { ok: false, outcome: "busy", message: "Continue already in progress", sig: null };
    if (continuePolicy(level).kind === "free") {
      this.onContinued({ level, paid: false, sig: null });
      return { ok: true, outcome: "confirmed", message: "Free Level 1 retry", sig: null };
    }
    this.busy = true;
    this.onChange({ phase: "preparing", busy: true });
    try {
      const pending = this.pending();
      let result;
      if (pending) {
        if (pending.address !== walletState?.address || pending.level !== level) {
          result = { ok: false, outcome: "uncertain", message: "A different paid Continue transaction still needs reconciliation", sig: pending.signature || null };
        } else {
          result = await this.chain.reconcile(pending.signature);
          if (result.outcome === "retryable") this.preserve(null);
        }
      } else {
        await this.beforeWalletApproval();
        result = await this.chain.continue(walletState, level);
        if (result.outcome === "uncertain" && result.sig)
          this.preserve({ ...(this.pending() || {}), kind: "continue", address: walletState.address, level, signature: result.sig });
      }
      if (result.outcome === "confirmed") {
        this.preserve(null);
        this.onContinued({ level, paid: true, sig: result.sig || null });
      }
      this.onChange({ phase: result.outcome, busy: false, result });
      return result;
    } finally {
      this.busy = false;
    }
  }
}

export function mountContinueUI(doc = document, root = window) {
  const panel = doc.querySelector("#continue-purchase");
  const status = doc.querySelector("#continue-status");
  const bench = doc.querySelector("#continue-bench");
  const continueButton = doc.querySelector("#next-level");
  const restartButton = doc.querySelector("#restart");
  if (!panel || !status || !bench || !continueButton || !restartButton) return null;
  let controller = null, chainProvider = null;
  const phaseCopy = {
    preparing: "Checking XNT balance and XDEX quote…",
    simulating: "Validating the atomic swap and burn before wallet approval…",
    signing: "Approve the 0.05 XNT Continue in X1 Wallet…",
    signed: "Signed — submitting the atomic swap and burn…",
    submitted: "Submitted — waiting for X1 confirmation…",
    uncertain: "Confirmation is uncertain. Check the existing transaction; it will not be sent twice.",
    retryable: "Continue was not completed. Review the message and try again.",
    confirmed: "Confirmed — resuming this level with three lives.",
  };
  const setBusy = (busy) => {
    continueButton.disabled = busy;
    restartButton.disabled = busy;
    continueButton.setAttribute("aria-busy", String(busy));
  };
  const setReceipt = (signature) => {
    bench.hidden = !signature;
    if (signature) bench.href = `https://x1bench.vercel.app/#${encodeURIComponent(signature)}`;
  };
  function ensureController() {
    const web3 = root.solanaWeb3;
    const wallet = root.__moltwingWallet;
    const provider = wallet?.getProvider?.();
    if (!web3?.Connection || !provider) throw new Error("Connect and unlock X1 Wallet before continuing");
    if (controller && chainProvider === provider) return controller;
    chainProvider = provider;
    const connection = new web3.Connection(CHAIN.rpcUrl, "confirmed");
    let nextController;
    const chain = new ContinueChainClient({
      web3,
      connection,
      provider,
      getProvider: () => root.__moltwingWallet?.getProvider?.(),
      getWalletState: () => root.__moltwingWallet?.getState?.(),
      onPhase: (phase) => { status.textContent = phaseCopy[phase] || phase; },
      onPending: (pending) => nextController?.preserve(pending),
    });
    nextController = new ContinueController({
      chain,
      storage: root.localStorage,
      beforeWalletApproval: async () => {
        if (!doc.fullscreenElement) return;
        status.textContent = "Exiting full screen for wallet approval…";
        await exitFullscreenForWalletApproval(doc);
        status.textContent = "Opening wallet approval…";
      },
      onChange: ({ phase, busy, result }) => {
        setBusy(Boolean(busy));
        status.textContent = result?.message || phaseCopy[phase] || status.textContent;
        setReceipt(result?.sig || nextController.pending()?.signature || null);
      },
    });
    controller = nextController;
    return controller;
  }
  const api = Object.freeze({
    present(level) {
      const paid = continuePolicy(level).kind === "paid";
      panel.hidden = !paid;
      continueButton.textContent = paid ? "CONTINUE · 0.05 XNT" : "CONTINUE LEVEL · FREE";
      if (paid) {
        const pending = (() => { try { return ensureController().pending(); } catch { return null; } })();
        status.textContent = pending?.signature ? "Existing Continue transaction found — choose Continue to check it." : "One wallet approval swaps 0.05 XNT to AGI and burns the guaranteed output.";
        setReceipt(pending?.signature || null);
      } else {
        setReceipt(null);
      }
    },
    async purchase(level) {
      if (continuePolicy(level).kind === "free") return { ok: true, outcome: "confirmed", message: "Free Level 1 retry", sig: null };
      const wallet = root.__moltwingWallet;
      const state = wallet?.getState?.();
      const context = classifySigningContext(state);
      if (!context.ok) {
        panel.hidden = false;
        status.textContent = context.message;
        wallet?.open?.();
        return { ...context, outcome: "retryable", sig: null };
      }
      try {
        const result = await ensureController().continue(state, level);
        status.textContent = result.message;
        setReceipt(result.sig || controller.pending()?.signature || null);
        return result;
      } catch (error) {
        const result = { ok: false, outcome: "retryable", message: String(error?.message || error), sig: null };
        status.textContent = result.message;
        setBusy(false);
        return result;
      }
    },
    isBusy: () => Boolean(controller?.busy),
    pending: () => controller?.pending?.() || null,
  });
  root.__moltwingContinue = api;
  return api;
}

if (typeof document !== "undefined" && typeof window !== "undefined") mountContinueUI();
