import { WalletController as MobileWalletController } from "./wallet.js?v=desktop-launch-v2";

const mobileProviderFacades = new WeakMap();
const installedMobileProviderFacades = new WeakSet();
const mobileX1InstallationKey = Symbol.for("moltwing.mobileWalletCompatibility.v5");
const mobileWalletApiInstallationKey = Symbol.for("moltwing.mobileWalletApiCompatibility.v1");
const mobileControllerInstallationKey = Symbol.for("moltwing.mobileWalletControllerCompatibility.v1");

function isMobileWalletEnvironment(root) {
  const width = Number(root?.innerWidth || root?.document?.documentElement?.clientWidth || 0);
  const narrow = width > 0 && width <= 900;
  const coarse = Boolean(root?.matchMedia?.("(pointer: coarse)")?.matches);
  const touch = Number(root?.navigator?.maxTouchPoints || 0) > 0;
  const userAgent = String(root?.navigator?.userAgent || "");
  const platform = String(root?.navigator?.platform || "");
  const windows = /Windows/i.test(userAgent) || /^Win/i.test(platform);
  return !windows && narrow && (coarse || touch);
}

function findMobileX1Provider(root) {
  return (
    root?.x1Wallet ||
    root?.x1wallet ||
    root?.x1 ||
    (root?.solana?.isX1Wallet || root?.solana?.isX1 ? root.solana : null)
  );
}

function findMobileBackpackProvider(root) {
  return (
    root?.backpack ||
    root?.xnft?.solana ||
    (root?.solana?.isBackpack ? root.solana : null)
  );
}

function networkLabels(...sources) {
  const labels = [];
  const add = (value) => {
    if (value === null || value === undefined || value === "") return;
    if (typeof value === "object") {
      for (const key of ["network", "chain", "chainId", "networkId", "name"])
        add(value[key]);
      return;
    }
    const label = String(value ?? "").trim();
    if (label && !labels.includes(label)) labels.push(label);
  };
  for (const source of sources) add(source);
  return labels;
}

function providerNetworkMetadata(provider) {
  return {
    network: provider?.network,
    chain: provider?.chain,
    chainId: provider?.chainId,
    networkId: provider?.networkId,
  };
}

function isGenericMainnet(label) {
  return /^(mainnet|mainnet-beta)$/i.test(label);
}

function isExactX1Mainnet(label) {
  return /^(x1:mainnet|x1 mainnet)$/i.test(label);
}

function withRequestedX1Mainnet(result, account, acceptGenericMainnet = false, ...metadata) {
  const labels = networkLabels(result, ...metadata);
  const genericMainnet = labels.some(isGenericMainnet);
  const explicitConflict = labels.some(
    (label) => !isGenericMainnet(label) && !isExactX1Mainnet(label),
  );
  const canonicalizeGenericMainnet =
    acceptGenericMainnet && genericMainnet && !explicitConflict;
  if (explicitConflict)
    return result && typeof result === "object"
      ? {
          ...result,
          publicKey: account || result.publicKey,
          network: `NETWORK CONFLICT: ${labels.join(" | ")}`,
        }
      : result;
  if (labels.length && !canonicalizeGenericMainnet)
    return result && typeof result === "object"
      ? { ...result, publicKey: account || result.publicKey }
      : result;
  if (result && typeof result === "object" && (result.publicKey || result.address))
    return {
      ...result,
      publicKey: account || result.publicKey || result.address,
      ...(canonicalizeGenericMainnet ? { network: "x1:mainnet" } : {}),
      chain: "x1:mainnet",
    };
  return { publicKey: account || null, chain: "x1:mainnet" };
}

function isRequestedOrReportedX1Mainnet(result) {
  const labels = networkLabels(result);
  return !labels.length || labels.some(isExactX1Mainnet);
}

function accountLabel(value) {
  try {
    return String(value?.toBase58?.() || value?.toString?.() || value || "");
  } catch {
    return "";
  }
}

function canonicalAccount(root, result, provider) {
  const raw = result?.publicKey ?? result?.address ?? result ?? provider?.publicKey ?? null;
  const label = accountLabel(raw);
  const PublicKey = root?.solanaWeb3?.PublicKey;
  if (!label || typeof PublicKey !== "function") return raw;
  try {
    return new PublicKey(label);
  } catch {
    return raw;
  }
}

function canonicalStateAccount(root, state, provider) {
  const label = String(state?.address || accountLabel(provider?.publicKey) || "").trim();
  const PublicKey = root?.solanaWeb3?.PublicKey;
  if (!label || typeof PublicKey !== "function") return null;
  try { return new PublicKey(label); } catch { return null; }
}

function normalizedMobileState(state) {
  return state;
}

const arrayBufferByteLength = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength").get;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayBuffer = Object.getOwnPropertyDescriptor(typedArrayPrototype, "buffer").get;
const typedArrayByteOffset = Object.getOwnPropertyDescriptor(typedArrayPrototype, "byteOffset").get;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, "byteLength").get;
const dataViewBuffer = Object.getOwnPropertyDescriptor(DataView.prototype, "buffer").get;
const dataViewByteOffset = Object.getOwnPropertyDescriptor(DataView.prototype, "byteOffset").get;
const dataViewByteLength = Object.getOwnPropertyDescriptor(DataView.prototype, "byteLength").get;

function intrinsicView(value) {
  if (!ArrayBuffer.isView(value)) return null;
  for (const [readBuffer, readOffset, readLength] of [
    [typedArrayBuffer, typedArrayByteOffset, typedArrayByteLength],
    [dataViewBuffer, dataViewByteOffset, dataViewByteLength],
  ]) {
    try {
      const buffer = readBuffer.call(value);
      arrayBufferByteLength.call(buffer);
      return {
        buffer,
        byteOffset: readOffset.call(value),
        byteLength: readLength.call(value),
      };
    } catch {}
  }
  return null;
}

function appBinaryCopy(value) {
  const view = intrinsicView(value);
  if (view?.byteLength)
    return Uint8Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  try {
    const byteLength = arrayBufferByteLength.call(value);
    if (byteLength) return Uint8Array.from(new Uint8Array(value, 0, byteLength));
  } catch {}
  return null;
}

function isolatedSigningTransaction(transaction) {
  const clone = Object.create(
    Object.getPrototypeOf(transaction),
    Object.getOwnPropertyDescriptors(transaction),
  );
  const signatures = Object.getOwnPropertyDescriptor(transaction, "signatures");
  if (signatures) {
    Object.defineProperty(clone, "signatures", {
      ...signatures,
      value: Array.isArray(signatures.value)
        ? signatures.value.map((entry) => ({
            ...entry,
            signature: entry?.signature == null
              ? entry?.signature
              : appBinaryCopy(entry.signature),
          }))
        : signatures.value,
    });
  }
  const instructions = Object.getOwnPropertyDescriptor(transaction, "instructions");
  if (instructions && Array.isArray(instructions.value)) {
    Object.defineProperty(clone, "instructions", {
      ...instructions,
      value: instructions.value.slice(),
    });
  }
  return clone;
}

function serializeX1SigningPayload(transaction) {
  if (!transaction || typeof transaction.serialize !== "function")
    throw new Error("X1 Wallet signing requires a serializable transaction");
  const isolated = isolatedSigningTransaction(transaction);
  const payload = appBinaryCopy(isolated.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  }));
  if (!payload)
    throw new Error("X1 Wallet signing requires non-empty transaction bytes");
  return payload;
}

function normalizeMobileSignedResponse(root, response) {
  const Transaction = root?.solanaWeb3?.Transaction;
  if (typeof Transaction === "function" && response instanceof Transaction) return response;
  const direct = appBinaryCopy(response);
  if (direct) return { _signedBytes: direct };
  if (!response || typeof response !== "object") return response;
  for (const property of ["signedTransaction", "_signedBytes"]) {
    const payload = response[property];
    if (payload == null) continue;
    if (typeof payload === "string") return response;
    const copied = appBinaryCopy(payload);
    return copied ? { [property]: copied } : response;
  }
  const serialize = response.serialize;
  if (typeof serialize !== "function") return response;
  const copied = appBinaryCopy(serialize.call(response));
  if (!copied) throw new Error("Mobile wallet returned a malformed signed transaction");
  return { _signedBytes: copied };
}

function installCanonicalSignatureBoundary(transaction, PublicKey) {
  const methods = ["addSignature", "_addSignature"]
    .filter((property) => typeof transaction?.[property] === "function")
    .map((property) => ({
      property,
      original: transaction[property],
      descriptor: Object.getOwnPropertyDescriptor(transaction, property),
    }));
  if (!methods.length)
    throw new Error("Mobile wallet transaction signature boundary is unavailable");
  const restore = () => {
    for (const { property, descriptor } of methods) {
      if (descriptor) Object.defineProperty(transaction, property, descriptor);
      else delete transaction[property];
    }
  };
  try {
    for (const { property, original } of methods) {
      Object.defineProperty(transaction, property, {
        configurable: true,
        writable: true,
        value(publicKey, signature) {
          const label = accountLabel(publicKey);
          let canonical;
          try { canonical = new PublicKey(label); }
          catch { throw new Error("Mobile wallet returned an invalid signature public key"); }
          return original.call(this, canonical, signature);
        },
      });
    }
  } catch {
    try { restore(); } catch {}
    throw new Error("Mobile wallet transaction signature boundary is unavailable");
  }
  return restore;
}

function createSigningProviderFacade(root, provider, getState) {
  if (!provider || (typeof provider !== "object" && typeof provider !== "function"))
    return provider;
  const boundMethods = new Map();
  return new Proxy(Object.create(null), {
    get(_surface, property) {
      if (property === "publicKey")
        return canonicalStateAccount(root, getState(), provider);
      const value = Reflect.get(provider, property, provider);
      if (typeof value !== "function") return value;
      const cached = boundMethods.get(property);
      if (cached?.source === value) return cached.bound;
      const bound = property === "signTransaction"
        ? async (transaction, ...args) => {
            const state = getState();
            if (state?.kind === "x1") {
              const payload = serializeX1SigningPayload(transaction);
              const response = await value.call(provider, payload, ...args);
              return normalizeMobileSignedResponse(root, response);
            }
            const PublicKey = root?.solanaWeb3?.PublicKey;
            if (typeof PublicKey !== "function")
              throw new Error("Mobile wallet signing requires the app PublicKey implementation");
            const restore = installCanonicalSignatureBoundary(transaction, PublicKey);
            let response;
            try {
              response = await value.call(provider, transaction, ...args);
            } finally {
              restore();
            }
            return normalizeMobileSignedResponse(root, response);
          }
        : value.bind(provider);
      boundMethods.set(property, { source: value, bound });
      return bound;
    },
    has(_surface, property) { return property === "publicKey" || property in provider; },
  });
}

export function installMobileWalletApiFacade({ root = globalThis } = {}) {
  if (!isMobileWalletEnvironment(root)) return false;
  if (root?.[mobileWalletApiInstallationKey]) return true;
  const descriptor = Object.getOwnPropertyDescriptor(root, "__moltwingWallet");
  if (descriptor && descriptor.configurable === false) return false;
  let source = root.__moltwingWallet || null;
  let nativeProvider = null;
  let signingProvider = null;
  const api = Object.freeze({
    getState() { return normalizedMobileState(source?.getState?.()); },
    getProvider() {
      const next = source?.getProvider?.() || null;
      if (next !== nativeProvider) {
        nativeProvider = next;
        signingProvider = createSigningProviderFacade(root, next, () => api.getState());
      }
      return signingProvider;
    },
    pinRunAddress: (...args) => source?.pinRunAddress?.(...args),
    open: (...args) => source?.open?.(...args),
  });
  try {
    Object.defineProperty(root, "__moltwingWallet", {
      configurable: true,
      get: () => source ? api : null,
      set: (value) => { if (value !== api) source = value || null; },
    });
    Object.defineProperty(root, mobileWalletApiInstallationKey, {
      value: true,
      configurable: true,
    });
    return true;
  } catch {
    return false;
  }
}

function replaceProviderSlot(owner, key, provider, facade) {
  if (!owner || owner[key] !== provider) return false;
  try { owner[key] = facade; } catch {}
  if (owner[key] === facade) return true;
  try {
    Object.defineProperty(owner, key, {
      value: facade,
      writable: true,
      configurable: true,
    });
  } catch {}
  return owner[key] === facade;
}

function createMobileProviderFacade(root, provider, requestMainnet, kind) {
  let connectedAccount = canonicalAccount(root, null, provider);
  let disconnected = false;
  const boundMethods = new Map();
  const listenerWrappers = new Map();
  const networkEvents = new Set(["networkChanged", "network-changed", "chainChanged", "chain-changed"]);
  let acceptGenericMainnet = kind === "backpack";
  try {
    provider.on?.("accountChanged", (account) => {
      disconnected = !account;
      connectedAccount = account
        ? canonicalAccount(root, { publicKey: account }, provider)
        : null;
    });
    provider.on?.("disconnect", () => {
      disconnected = true;
      connectedAccount = null;
    });
  } catch {}
  const normalizeConnection = (result, allowGenericMainnet = acceptGenericMainnet) => {
    const account = canonicalAccount(root, result, provider);
    const normalized = withRequestedX1Mainnet(
      result,
      account,
      allowGenericMainnet,
      providerNetworkMetadata(provider),
    );
    if (isRequestedOrReportedX1Mainnet(result) && !normalized.publicKey)
      throw new Error("Mobile wallet did not expose the connected account consistently");
    disconnected = false;
    acceptGenericMainnet = allowGenericMainnet;
    connectedAccount = normalized.publicKey || connectedAccount;
    return normalized;
  };
  const connect = typeof provider.connect === "function"
    ? async function (options) {
        const result = requestMainnet
          ? await provider.connect.call(provider, {
              ...(options && typeof options === "object" ? options : {}),
              chain: "x1:mainnet",
            })
          : arguments.length
            ? await provider.connect.call(provider, options)
            : await provider.connect.call(provider);
        return normalizeConnection(result, kind === "backpack" || requestMainnet);
      }
    : null;
  const request = typeof provider.request === "function"
    ? async (payload, ...args) => {
        const result = await provider.request.call(provider, payload, ...args);
        return payload?.method === "connect"
          ? normalizeConnection(result, kind === "backpack")
          : result;
      }
    : null;
  const on = typeof provider.on === "function"
    ? (event, listener) => {
        if (!networkEvents.has(event) || typeof listener !== "function")
          return provider.on.call(provider, event, listener);
        let eventWrappers = listenerWrappers.get(event);
        if (!eventWrappers) {
          eventWrappers = new WeakMap();
          listenerWrappers.set(event, eventWrappers);
        }
        let wrapped = eventWrappers.get(listener);
        if (!wrapped) {
          wrapped = (payload) => {
            const normalized = withRequestedX1Mainnet(
              payload && typeof payload === "object" ? payload : { network: payload },
              null,
              acceptGenericMainnet,
              providerNetworkMetadata(provider),
            );
            const labels = networkLabels(normalized);
            const conflict = String(normalized?.network || "").startsWith("NETWORK CONFLICT:")
              ? normalized.network
              : "";
            const network = conflict || labels.find(isExactX1Mainnet) || labels[0] || "";
            return listener({ network });
          };
          eventWrappers.set(listener, wrapped);
        }
        return provider.on.call(provider, event, wrapped);
      }
    : null;
  const off = typeof provider.off === "function"
    ? (event, listener) => provider.off.call(
        provider,
        event,
        listenerWrappers.get(event)?.get(listener) || listener,
      )
    : null;
  const facade = new Proxy(Object.create(null), {
    get(_surface, property) {
      if (property === "publicKey")
        return disconnected ? null : connectedAccount || canonicalAccount(root, null, provider);
      if (property === "connect") return connect;
      if (property === "request" && request) return request;
      if (property === "on" && on) return on;
      if (property === "off" && off) return off;
      const value = Reflect.get(provider, property, provider);
      if (typeof value !== "function") return value;
      const cached = boundMethods.get(property);
      if (cached?.source === value) return cached.bound;
      const bound = value.bind(provider);
      boundMethods.set(property, { source: value, bound });
      return bound;
    },
    has(_surface, property) {
      if (property === "connect") return Boolean(connect);
      if (property === "request") return Boolean(request);
      return property in provider;
    },
  });
  return facade;
}

function installShadowProvider(root, provider, facade, kind) {
  const shadow = Object.create(root);
  const keys = kind === "x1" ? ["x1Wallet", "x1wallet", "x1"] : ["backpack"];
  for (const key of keys)
    Object.defineProperty(shadow, key, { value: facade, configurable: true });
  if (root?.solana === provider)
    Object.defineProperty(shadow, "solana", { value: facade, configurable: true });
  return shadow;
}

export function installMobileWalletControllerFacade({
  root = globalThis,
  WalletController = MobileWalletController,
} = {}) {
  if (!isMobileWalletEnvironment(root)) return false;
  const prototype = WalletController?.prototype;
  if (!prototype || typeof prototype.connect !== "function") return false;
  if (prototype[mobileControllerInstallationKey]) return true;
  const originalConnect = prototype.connect;
  const inFlight = new WeakMap();
  const mobileConnect = async function (kind) {
    const pending = inFlight.get(this);
    if (pending) return pending;
    const task = (async () => {
      const activeRoot = this.root;
      if (!isMobileWalletEnvironment(activeRoot))
        return originalConnect.call(this, kind);
      const findProvider = () => kind === "x1"
        ? findMobileX1Provider(activeRoot)
        : kind === "backpack"
          ? findMobileBackpackProvider(activeRoot)
          : null;
      let provider = findProvider();
      if (!provider) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(this.retryDelay) || 0)));
        provider = findProvider();
      }
      if (!provider || (typeof provider.connect !== "function" && typeof provider.request !== "function"))
        return originalConnect.call(this, kind);
      const facade = mobileProviderFacades.get(provider) || createMobileProviderFacade(
        activeRoot,
        provider,
        kind === "x1",
        kind,
      );
      mobileProviderFacades.set(provider, facade);
      const shadow = installShadowProvider(activeRoot, provider, facade, kind);
      this.root = shadow;
      try {
        return await originalConnect.call(this, kind);
      } finally {
        this.root = activeRoot;
      }
    })();
    inFlight.set(this, task);
    try {
      return await task;
    } finally {
      if (inFlight.get(this) === task) inFlight.delete(this);
    }
  };
  try {
    Object.defineProperty(prototype, "connect", {
      value: mobileConnect,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(prototype, mobileControllerInstallationKey, {
      value: originalConnect,
      configurable: true,
    });
    return true;
  } catch {
    return false;
  }
}

function installProviderFacade(root, provider, facade, kind) {
  let installed = false;
  const rootKeys = kind === "x1"
    ? ["x1Wallet", "x1wallet", "x1"]
    : ["backpack"];
  for (const key of rootKeys)
    installed = replaceProviderSlot(root, key, provider, facade) || installed;
  if (root?.solana === provider)
    installed = replaceProviderSlot(root, "solana", provider, facade) || installed;
  if (kind === "backpack" && root?.xnft?.solana === provider)
    installed = replaceProviderSlot(root.xnft, "solana", provider, facade) || installed;
  return installed;
}

export function installMobileX1MainnetRequest({ root = globalThis, doc = root?.document } = {}) {
  if (!isMobileWalletEnvironment(root))
    return Object.freeze({ active: false, wrap: () => false, remove() {} });
  if (root?.[mobileX1InstallationKey]) return root[mobileX1InstallationKey];

  const wrap = () => {
    let available = false;
    const candidates = [
      { provider: findMobileX1Provider(root), requestMainnet: true, kind: "x1" },
      { provider: findMobileBackpackProvider(root), requestMainnet: false, kind: "backpack" },
    ];
    for (const { provider, requestMainnet, kind } of candidates) {
      if (!provider || typeof provider.connect !== "function") continue;
      available = true;
      if (installedMobileProviderFacades.has(provider)) continue;
      const facade = mobileProviderFacades.get(provider) ||
        createMobileProviderFacade(root, provider, requestMainnet, kind);
      mobileProviderFacades.set(provider, facade);
      if (!installProviderFacade(root, provider, facade, kind)) continue;
      installedMobileProviderFacades.add(facade);
    }
    return available;
  };

  wrap();
  doc?.addEventListener?.("pointerdown", wrap, true);
  const installation = Object.freeze({
    active: true,
    wrap,
    remove() { doc?.removeEventListener?.("pointerdown", wrap, true); },
  });
  try {
    Object.defineProperty(root, mobileX1InstallationKey, {
      value: installation,
      configurable: true,
    });
  } catch {}
  return installation;
}

export function installMobileRewardDeferral({ root = globalThis } = {}) {
  if (!isMobileWalletEnvironment(root)) return false;
  const key = Symbol.for("moltwing.mobileRewardDeferral.v1");
  if (root[key]) return true;
  let controller = root.__moltwingReward || null;
  let facade = null;
  const expose = (value) => {
    controller = value || null;
    facade = controller
      ? Object.freeze({
          isReady: (...args) => Boolean(controller.isReady?.(...args)),
          enable: (...args) => controller.enable?.(...args),
        })
      : null;
  };
  expose(controller);
  try {
    Object.defineProperty(root, "__moltwingReward", {
      configurable: true,
      get: () => facade,
      set: expose,
    });
  } catch {
    if (controller) root.__moltwingReward = facade;
  }
  try {
    Object.defineProperty(root, key, { value: true, configurable: true });
  } catch {}
  return true;
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  installMobileWalletControllerFacade({ root: window });
  installMobileWalletApiFacade({ root: window });
  installMobileRewardDeferral({ root: window });
}

export function createLaunchReadinessQueue({
  prime = () => {},
  launch,
  isStarted = () => false,
  render = () => {},
  onError = () => {},
}) {
  if (typeof launch !== "function") throw new TypeError("launch is required");

  let phase = "loading";
  let queued = false;
  let inFlight = null;
  let failure = null;

  const show = (next) => {
    phase = next;
    render(next, failure);
  };

  const start = () => {
    if (phase === "failed" || phase === "launched") return false;
    if (inFlight) return inFlight;
    queued = false;
    show("launching");
    try {
      inFlight = Promise.resolve(launch())
        .then((result) => {
          if (isStarted()) show("launched");
          else show("ready");
          return result === true;
        })
        .catch((error) => {
          onError(error);
          show("ready");
          return false;
        })
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    } catch (error) {
      onError(error);
      show("ready");
      return Promise.resolve(false);
    }
  };

  render(phase, failure);

  return Object.freeze({
    state: () => phase,
    request() {
      if (phase === "failed" || phase === "launched") return false;
      prime();
      if (phase === "loading" || phase === "queued") {
        if (!queued) {
          queued = true;
          show("queued");
        }
        return true;
      }
      return start();
    },
    ready() {
      if (phase === "failed") return Promise.resolve(false);
      if (phase === "launched") return Promise.resolve(true);
      if (queued) return Promise.resolve(start());
      show("ready");
      return Promise.resolve(true);
    },
    fail(error) {
      failure = error instanceof Error ? error : new Error(String(error));
      queued = false;
      show("failed");
      return false;
    },
  });
}
