function providerCandidate(value) {
  if (!value || (typeof value !== "object" && typeof value !== "function")) {
    return null;
  }
  try {
    const capable = typeof value.connect === "function"
      || typeof value.request === "function"
      || typeof value.signTransaction === "function"
      || value.publicKey != null;
    return capable ? value : null;
  } catch {
    return null;
  }
}

export function resolveWalletProvider(root = globalThis) {
  const x1 =
    providerCandidate(root?.x1Wallet) ||
    providerCandidate(root?.x1wallet) ||
    providerCandidate(root?.x1) ||
    ((root?.solana?.isX1Wallet || root?.solana?.isX1)
      ? providerCandidate(root.solana)
      : null);
  if (x1) return { kind: "x1", provider: x1 };

  const backpack =
    providerCandidate(root?.backpack?.x1) ||
    providerCandidate(root?.backpack?.solana) ||
    providerCandidate(root?.backpack) ||
    providerCandidate(root?.xnft?.solana) ||
    (root?.solana?.isBackpack ? providerCandidate(root.solana) : null);
  if (backpack) return { kind: "backpack", provider: backpack };

  const legacy = providerCandidate(root?.solana);
  return legacy ? { kind: "legacy", provider: legacy } : null;
}

export async function waitForWalletProvider(
  root = globalThis,
  { timeoutMs = 2000, intervalMs = 50 } = {},
) {
  const deadline = Date.now() + Math.max(0, timeoutMs);
  let selection = resolveWalletProvider(root);
  let fallback = selection?.kind === "legacy" ? selection : null;
  if (selection && selection.kind !== "legacy") return selection;

  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, Math.max(1, intervalMs)));
    selection = resolveWalletProvider(root);
    if (selection?.kind === "legacy") {
      fallback = selection;
    } else if (selection) {
      return selection;
    }
  }
  return fallback;
}

function connectedAccount(result, provider) {
  return result?.publicKey ?? result?.address ?? provider?.publicKey ?? null;
}

function copyBytes(value) {
  const arrayBufferByteLength = Object.getOwnPropertyDescriptor(
    ArrayBuffer.prototype,
    "byteLength",
  )?.get;
  const copySlice = (buffer, byteOffset = 0, byteLength) => {
    arrayBufferByteLength?.call(buffer);
    return Uint8Array.from(new Uint8Array(buffer, byteOffset, byteLength));
  };

  if (ArrayBuffer.isView(value)) {
    const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
    try {
      const buffer = Object.getOwnPropertyDescriptor(typedArrayPrototype, "buffer")?.get?.call(value);
      const byteOffset = Object.getOwnPropertyDescriptor(typedArrayPrototype, "byteOffset")?.get?.call(value);
      const byteLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, "byteLength")?.get?.call(value);
      return copySlice(buffer, byteOffset, byteLength);
    } catch {}
    try {
      const buffer = Object.getOwnPropertyDescriptor(DataView.prototype, "buffer")?.get?.call(value);
      const byteOffset = Object.getOwnPropertyDescriptor(DataView.prototype, "byteOffset")?.get?.call(value);
      const byteLength = Object.getOwnPropertyDescriptor(DataView.prototype, "byteLength")?.get?.call(value);
      return copySlice(buffer, byteOffset, byteLength);
    } catch {}
    return null;
  }
  try {
    return copySlice(value);
  } catch {}
  return null;
}

function accountText(value) {
  if (value == null) return null;
  try {
    if (typeof value.toBase58 === "function") return String(value.toBase58());
    return String(value);
  } catch {
    return null;
  }
}

function isolatedTransaction(transaction) {
  const clone = Object.create(
    Object.getPrototypeOf(transaction),
    Object.getOwnPropertyDescriptors(transaction),
  );
  if (Array.isArray(transaction.signatures)) {
    clone.signatures = transaction.signatures.map((entry) => ({
      ...entry,
      signature: entry?.signature == null ? entry?.signature : copyBytes(entry.signature),
    }));
  }
  if (Array.isArray(transaction.instructions)) {
    clone.instructions = transaction.instructions.slice();
  }
  return clone;
}

function signedBytes(response) {
  const direct = copyBytes(response);
  if (direct) return direct;
  if (!response || typeof response !== "object") return null;
  for (const key of ["signedTransaction", "_signedBytes"]) {
    if (response[key] == null) continue;
    return copyBytes(response[key]);
  }
  if (typeof response.serialize === "function") {
    return copyBytes(response.serialize.call(response));
  }
  return null;
}

function transactionMessageBytes(transaction) {
  if (!transaction || typeof transaction.serializeMessage !== "function") {
    throw new Error("X1 Wallet requires a verifiable transaction message");
  }
  const message = copyBytes(transaction.serializeMessage());
  if (!message?.byteLength) {
    throw new Error("X1 Wallet requires a non-empty transaction message");
  }
  return message;
}

function equalBytes(left, right) {
  if (left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

export function createWalletAdapter(selection, { Transaction } = {}) {
  if (!selection?.provider) return null;
  const { kind, provider } = selection;
  let account = provider.publicKey ?? null;
  let providerAccountWasObservable = accountText(provider.publicKey) != null;
  const boundMethods = new Map();

  const assertCurrentAccount = () => {
    const expected = accountText(account);
    const current = accountText(provider.publicKey);
    if (expected && !current && providerAccountWasObservable) {
      throw new Error("Wallet account became unavailable during the active session");
    }
    if (expected && current && expected !== current) {
      throw new Error("Wallet account changed during the active session");
    }
    if (current) providerAccountWasObservable = true;
    return true;
  };

  const connect = async () => {
    let result;
    if (typeof provider.connect === "function") {
      result = kind === "x1"
        ? await provider.connect.call(provider, { chain: "x1:mainnet" })
        : await provider.connect.call(provider);
    } else if (typeof provider.request === "function") {
      result = await provider.request.call(
        provider,
        kind === "x1"
          ? { method: "connect", params: { chain: "x1:mainnet" } }
          : { method: "connect" },
      );
    } else {
      throw new Error("Wallet provider does not support connection");
    }

    account = connectedAccount(result, provider);
    if (!account) throw new Error("Wallet did not return a public address");
    if (accountText(provider.publicKey)) providerAccountWasObservable = true;
    return result && typeof result === "object"
      ? { ...result, publicKey: account }
      : { publicKey: account };
  };

  const signX1Transaction = async (transaction, ...args) => {
    assertCurrentAccount();
    if (typeof provider.signTransaction !== "function") {
      throw new Error("X1 Wallet does not support transaction signing");
    }
    if (!transaction || typeof transaction.serialize !== "function") {
      throw new Error("X1 Wallet requires a serializable transaction");
    }
    if (typeof Transaction?.from !== "function") {
      throw new Error("X1 Wallet requires the app transaction implementation");
    }
    const isolated = isolatedTransaction(transaction);
    const expectedMessage = transactionMessageBytes(isolated);
    const unsigned = copyBytes(isolated.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    }));
    if (!unsigned?.byteLength) {
      throw new Error("X1 Wallet requires non-empty transaction bytes");
    }
    const response = await provider.signTransaction.call(provider, unsigned, ...args);
    const signed = signedBytes(response);
    if (!signed?.byteLength) {
      throw new Error("X1 Wallet returned a malformed signed transaction");
    }
    const signedTransaction = Transaction.from(signed);
    const returnedMessage = transactionMessageBytes(signedTransaction);
    if (!equalBytes(expectedMessage, returnedMessage)) {
      throw new Error("X1 Wallet changed the transaction message");
    }
    const expectedSigner = accountText(account ?? provider.publicKey);
    const signedByConnectedAccount = expectedSigner
      && Array.isArray(signedTransaction.signatures)
      && signedTransaction.signatures.some((entry) => (
        accountText(entry?.publicKey) === expectedSigner
        && Boolean(copyBytes(entry?.signature)?.byteLength)
      ));
    if (!signedByConnectedAccount) {
      throw new Error("X1 Wallet did not sign for the connected account");
    }
    return signedTransaction;
  };

  return new Proxy(Object.create(null), {
    get(_surface, property) {
      if (property === "publicKey") return account ?? provider.publicKey ?? null;
      if (property === "connect") return connect;
      if (property === "assertCurrentAccount") return assertCurrentAccount;
      if (property === "signTransaction" && kind === "x1") return signX1Transaction;
      const value = Reflect.get(provider, property, provider);
      if (typeof value !== "function") return value;
      const cached = boundMethods.get(property);
      if (cached?.source === value) return cached.bound;
      const bound = value.bind(provider);
      boundMethods.set(property, { source: value, bound });
      return bound;
    },
    has(_surface, property) {
      return property === "publicKey"
        || property === "connect"
        || property === "assertCurrentAccount"
        || property in provider;
    },
  });
}
