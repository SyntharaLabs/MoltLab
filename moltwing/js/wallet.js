const CHANGE_WARNING =
  "Wallet account changed — switch back to the wallet that started this run";

export function findProvider(root, kind) {
  if (kind === "x1") {
    return (
      root.x1Wallet ||
      root.x1wallet ||
      root.x1 ||
      (root.solana?.isX1Wallet || root.solana?.isX1 ? root.solana : null)
    );
  }
  if (kind === "backpack") {
    return (
      root.backpack ||
      root.xnft?.solana ||
      (root.solana?.isBackpack ? root.solana : null)
    );
  }
  return null;
}

export function normalizeAddress(value) {
  const key = value?.publicKey ?? value;
  if (key == null) return "";
  try {
    const address =
      typeof key.toBase58 === "function"
        ? key.toBase58()
        : typeof key.toString === "function"
          ? key.toString()
          : "";
    return typeof address === "string" && address !== "[object Object]"
      ? address.trim()
      : "";
  } catch {
    return "";
  }
}

export function classifyWalletError(error) {
  const message = String(error?.message || error || "");
  if (/reject|declin|cancel|denied|4001/i.test(message)) return "rejected";
  if (/locked|site not connected|wallet not connected|not connected|disconnect|session|expired/i.test(message))
    return "session";
  return "unknown";
}

function networkLabel(value) {
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object")
    return String(value.name || value.network || value.chain || "").trim();
  return "";
}

export class WalletController {
  constructor({ root = globalThis, onChange = () => {}, retryDelay = 120 } = {}) {
    this.root = root;
    this.onChange = onChange;
    this.retryDelay = retryDelay;
    this.provider = null;
    this.state = {
      connected: false,
      kind: null,
      address: "",
      network: "VERIFY X1 IN WALLET",
      runAddress: "",
      warning: "",
      error: "",
    };
  }

  snapshot() {
    return Object.freeze({ ...this.state });
  }

  emit() {
    this.onChange(this.snapshot());
  }

  async connect(kind) {
    let provider = findProvider(this.root, kind);
    for (let attempt = 0; !provider && attempt < 3; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, this.retryDelay));
      provider = findProvider(this.root, kind);
    }
    if (!provider) {
      const error = new Error("Wallet provider not detected");
      error.code = "provider-missing";
      this.state.error =
        "Wallet provider not detected — open this page inside the wallet browser or install the extension";
      this.emit();
      throw error;
    }
    try {
      const result = provider.connect
        ? await provider.connect()
        : await provider.request({ method: "connect" });
      const address =
        normalizeAddress(provider.publicKey) ||
        normalizeAddress(result?.publicKey) ||
        normalizeAddress(result);
      if (!address) throw new Error("Wallet session expired: no account returned");
      let network =
        networkLabel(result?.network) ||
        networkLabel(result?.chain) ||
        networkLabel(provider.network) ||
        networkLabel(provider.chain);
      if (!network && typeof provider.getNetwork === "function") {
        try {
          network = networkLabel(await provider.getNetwork());
        } catch {}
      }
      this.detach();
      this.provider = provider;
      this.state = {
        ...this.state,
        connected: true,
        kind,
        address,
        network: network || "VERIFY X1 IN WALLET",
        warning:
          this.state.runAddress && address !== this.state.runAddress
            ? CHANGE_WARNING
            : "",
        error: "",
      };
      this.accountListener = (account) => this.accountChanged(account);
      this.disconnectListener = () => this.disconnected();
      this.networkListener = (network) => this.networkChanged(network);
      provider.on?.("accountChanged", this.accountListener);
      provider.on?.("disconnect", this.disconnectListener);
      for (const event of ["networkChanged", "network-changed", "chainChanged", "chain-changed"])
        provider.on?.(event, this.networkListener);
      this.emit();
      return this.snapshot();
    } catch (error) {
      const type = classifyWalletError(error);
      this.state.error =
        type === "rejected"
          ? "Connection request rejected"
          : type === "session"
            ? "Wallet locked, disconnected, or session expired — unlock and reconnect"
            : error?.message || "Unable to connect wallet";
      this.emit();
      throw error;
    }
  }

  accountChanged(account) {
    const address = normalizeAddress(account);
    if (!address) return this.disconnected();
    this.state.address = address;
    this.state.connected = true;
    this.state.warning =
      this.state.runAddress && address !== this.state.runAddress
        ? CHANGE_WARNING
        : "";
    this.state.error = "";
    this.emit();
  }

  disconnected() {
    this.state.connected = false;
    this.state.address = "";
    this.state.warning = "";
    this.state.error = "Wallet disconnected — reconnect when ready";
    this.emit();
  }

  networkChanged(network) {
    this.state.network = networkLabel(network) || "VERIFY X1 IN WALLET";
    this.emit();
  }

  pinRunAddress() {
    if (this.state.connected && !this.state.runAddress)
      this.state.runAddress = this.state.address;
    this.emit();
    return this.state.runAddress;
  }

  detach() {
    if (!this.provider) return;
    this.provider.off?.("accountChanged", this.accountListener);
    this.provider.off?.("disconnect", this.disconnectListener);
    for (const event of ["networkChanged", "network-changed", "chainChanged", "chain-changed"])
      this.provider.off?.(event, this.networkListener);
  }
}

function shortAddress(address) {
  return address.length > 10
    ? `${address.slice(0, 4)}…${address.slice(-4)}`
    : address;
}

export async function launchWithWallet({
  wallet,
  rewards,
  requireWallet = true,
  requireRewards = true,
  onLaunch,
  onBlocked = () => {},
}) {
  if (requireWallet && !wallet?.getState?.().connected) {
    onBlocked("Connect X1 Wallet before launching MoltWing.");
    wallet?.open?.();
    return false;
  }
  if (requireRewards && !rewards?.isReady?.()) {
    const result = await rewards?.enable?.();
    if (!rewards?.isReady?.()) {
      onBlocked(result?.message || "Level rewards are not ready. Check X1 Wallet and try Launch again.");
      return false;
    }
  }
  await onLaunch();
  return true;
}

export function mountWalletUI(doc = document, root = window) {
  const openButton = doc.querySelector("#wallet-open");
  if (!openButton) return null;
  const dockState = doc.querySelector("#wallet-dock-state");
  const rewardState = doc.querySelector("#wallet-reward-state");
  const rail = doc.querySelector("#wallet-rail");
  const dialog = doc.querySelector("#wallet-dialog");
  const status = doc.querySelector("#wallet-status");
  const warning = doc.querySelector("#wallet-warning");
  const sessionAlert = doc.querySelector("#wallet-session-alert");
  const missing = doc.querySelector("#wallet-missing");
  let restoreFocus = openButton;
  const controller = new WalletController({
    root,
    onChange(state) {
      openButton.textContent = state.connected
        ? shortAddress(state.address)
        : "CONNECT WALLET";
      dockState.textContent = state.connected ? "Wallet connected" : "X1 WALLET";
      if (!state.connected) rewardState.textContent = "CONNECT TO PLAY";
      openButton.classList.toggle("connected", state.connected);
      rail.classList.toggle("connected", state.connected);
      status.textContent = state.error || (state.connected ? "Wallet connected" : "Choose a wallet to connect");
      warning.textContent = state.warning;
      warning.hidden = !state.warning;
      const runIssue = state.runAddress
        ? state.warning || (!state.connected ? state.error : "")
        : "";
      sessionAlert.textContent = runIssue;
      sessionAlert.hidden = !runIssue;
      root.dispatchEvent?.(new CustomEvent("moltwing:wallet-state", { detail: state }));
    },
  });
  function showDialog() {
    restoreFocus = doc.activeElement || openButton;
    dialog.hidden = false;
    dialog.querySelector("[data-wallet-kind]")?.focus();
  }
  function closeDialog() {
    dialog.hidden = true;
    missing.hidden = true;
    restoreFocus?.focus?.();
  }
  openButton.addEventListener("click", showDialog);
  dialog.querySelectorAll("[data-wallet-close]").forEach((button) =>
    button.addEventListener("click", closeDialog),
  );
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDialog();
  });
  dialog.querySelectorAll("[data-wallet-kind]").forEach((button) =>
    button.addEventListener("click", async () => {
      status.textContent = `Requesting ${button.textContent.trim()} approval…`;
      missing.hidden = true;
      try {
        await controller.connect(button.dataset.walletKind);
        closeDialog();
      } catch (error) {
        if (error.code === "provider-missing") missing.hidden = false;
      }
    }),
  );
  root.__moltwingWallet = Object.freeze({
    getState: () => controller.snapshot(),
    getProvider: () => controller.provider,
    pinRunAddress: () => controller.pinRunAddress(),
    open: showDialog,
  });
  return controller;
}

if (typeof document !== "undefined" && typeof window !== "undefined")
  mountWalletUI();
