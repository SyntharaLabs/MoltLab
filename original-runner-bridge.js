(function attachOriginalRunnerBridge(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.MoltLabOriginalRunnerBridge = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createOriginalRunnerBridgeApi() {
  const BRIDGE_KEY = '__moltlabOriginalRunnerBridge';
  const RUNNER_PATH = '/original-runner/';
  const HostUint8Array = Uint8Array;
  const safeApply = Reflect.apply;
  const arrayMap = Array.prototype.map;
  const arraySlice = Array.prototype.slice;
  const isArray = Array.isArray;
  const typedArrayPrototype = Object.getPrototypeOf(HostUint8Array.prototype);
  const typedArrayTagGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, Symbol.toStringTag).get;
  const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'buffer').get;
  const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteOffset').get;
  const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteLength').get;
  const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength').get;
  const sharedArrayBufferByteLengthGetter = typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength').get
    : null;
  const typedArraySet = HostUint8Array.prototype.set;

  function childFor(frame) {
    try {
      return frame && frame.contentWindow ? frame.contentWindow : null;
    } catch {
      return null;
    }
  }

  function isExpectedChild(child, hostOrigin) {
    try {
      return child.location.origin === hostOrigin
        && String(child.location.pathname || '').startsWith(RUNNER_PATH);
    } catch {
      return false;
    }
  }

  function revokeOriginalRunnerBridge(frame) {
    const child = childFor(frame);
    if (!child) return false;
    try {
      const bridge = child[BRIDGE_KEY];
      if (!bridge) return false;
      if (child[bridge.kind] === bridge.facade) delete child[bridge.kind];
      delete child[BRIDGE_KEY];
      return true;
    } catch {
      return false;
    }
  }

  function installOriginalRunnerBridge({ frame, hostOrigin, provider, account, kind, connected, isCurrent }) {
    const child = childFor(frame);
    if (!child || !isExpectedChild(child, hostOrigin)) return false;
    revokeOriginalRunnerBridge(frame);
    if (!connected || !provider || !account || !['x1Wallet', 'backpack'].includes(kind)) return false;
    if (child[kind]) return false;

    const accountText = String(account.toString ? account.toString() : account);
    const copyX1BytesToHostRealm = value => {
      let typedArrayTag;
      try {
        typedArrayTag = safeApply(typedArrayTagGetter, value, []);
      } catch {
        return value;
      }
      if (typedArrayTag !== 'Uint8Array') return value;

      let buffer;
      let byteOffset;
      let byteLength;
      try {
        buffer = safeApply(typedArrayBufferGetter, value, []);
        byteOffset = safeApply(typedArrayByteOffsetGetter, value, []);
        byteLength = safeApply(typedArrayByteLengthGetter, value, []);
      } catch {
        throw new Error('X1 Wallet signing requires readable Uint8Array data');
      }

      let sharedMemory = false;
      if (sharedArrayBufferByteLengthGetter) {
        try {
          safeApply(sharedArrayBufferByteLengthGetter, buffer, []);
          sharedMemory = true;
        } catch {}
      }
      if (sharedMemory) {
        throw new Error('X1 Wallet signing rejects SharedArrayBuffer-backed data');
      }
      try {
        safeApply(arrayBufferByteLengthGetter, buffer, []);
      } catch {
        throw new Error('X1 Wallet signing requires ArrayBuffer-backed data');
      }

      const source = new HostUint8Array(buffer, byteOffset, byteLength);
      const copied = new HostUint8Array(byteLength);
      safeApply(typedArraySet, copied, [source]);
      return copied;
    };
    const nativeArgs = (method, args) => {
      if (kind !== 'x1Wallet' || !args.length) return args;
      if (method === 'signTransaction' || method === 'signMessage') {
        const converted = safeApply(arraySlice, args, [0]);
        converted[0] = copyX1BytesToHostRealm(args[0]);
        return converted;
      }
      if (method === 'signAllTransactions' && isArray(args[0])) {
        const converted = safeApply(arraySlice, args, [0]);
        converted[0] = safeApply(arrayMap, args[0], [copyX1BytesToHostRealm]);
        return converted;
      }
      return args;
    };
    const assertCurrent = () => {
      if (typeof isCurrent === 'function' && !isCurrent(provider, accountText)) {
        throw new Error('MoltLab wallet changed. Reconnect Runner before approving.');
      }
    };
    const callNative = (method, args) => {
      assertCurrent();
      const nativeMethod = provider[method];
      if (typeof nativeMethod !== 'function') throw new Error(`Wallet does not support ${method}`);
      const converted = nativeArgs(method, args);
      assertCurrent();
      return safeApply(nativeMethod, provider, converted);
    };

    const facade = {
      get publicKey() { assertCurrent(); return account; },
      get isConnected() { return true; },
      get isX1() { return kind === 'x1Wallet'; },
      get isX1Wallet() { return kind === 'x1Wallet'; },
      get isBackpack() { return kind === 'backpack'; },
      connect: async () => ({ publicKey: account }),
      disconnect: async () => undefined,
      signTransaction: function (...args) { return callNative('signTransaction', args); },
      signAllTransactions: function (...args) { return callNative('signAllTransactions', args); },
      signMessage: function (...args) { return callNative('signMessage', args); },
      request: function (params, ...rest) {
        if (params && params.method === 'connect') return Promise.resolve({ publicKey: account });
        return callNative('request', [params, ...rest]);
      },
      on: function (...args) { return typeof provider.on === 'function' ? safeApply(provider.on, provider, args) : undefined; },
      off: function (...args) { return typeof provider.off === 'function' ? safeApply(provider.off, provider, args) : undefined; },
      removeListener: function (...args) { return typeof provider.removeListener === 'function' ? safeApply(provider.removeListener, provider, args) : undefined; },
    };

    Object.defineProperty(child, kind, {
      configurable: true,
      enumerable: true,
      value: facade,
      writable: true,
    });
    Object.defineProperty(child, BRIDGE_KEY, {
      configurable: true,
      value: Object.freeze({ account: accountText, facade, kind, provider }),
      writable: false,
    });
    return true;
  }

  return Object.freeze({ installOriginalRunnerBridge, revokeOriginalRunnerBridge });
});
