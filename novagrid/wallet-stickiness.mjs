export const WALLET_PREFERENCE_KEY='nova-grid-wallet-preference-v1';
const SUPPORTED_WALLET_KINDS=new Set(['x1']);

function requireStorage(storage){
  if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function'||typeof storage.removeItem!=='function')throw new TypeError('Wallet preference storage is unavailable');
  return storage;
}

export function readWalletPreference(storage){
  try{
    const value=JSON.parse(requireStorage(storage).getItem(WALLET_PREFERENCE_KEY)||'null');
    return value?.version===1&&SUPPORTED_WALLET_KINDS.has(value.kind)?value.kind:'';
  }catch{return ''}
}

export function rememberWalletPreference(storage,kind){
  if(!SUPPORTED_WALLET_KINDS.has(kind))throw new TypeError('Unsupported wallet preference');
  requireStorage(storage).setItem(WALLET_PREFERENCE_KEY,JSON.stringify({version:1,kind}));
}

export function forgetWalletPreference(storage){
  try{requireStorage(storage).removeItem(WALLET_PREFERENCE_KEY)}catch{}
}

function providerAddress(provider){
  const key=provider?.publicKey;
  if(!key)return '';
  const value=typeof key.toBase58==='function'?key.toBase58():String(key);
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)?value:'';
}

export function passiveWalletIdentity({kind,provider}={}){
  if(!provider||!SUPPORTED_WALLET_KINDS.has(kind))return null;
  if(kind==='x1'&&provider.isX1Wallet!==true)return null;

  if(provider.isConnected!==true&&provider.connected!==true)return null;
  const address=providerAddress(provider);if(!address)return null;
  const labels=[];
  for(const field of ['network','chain','chainId','networkId']){
    const value=provider[field];if(value!==undefined&&value!==null&&String(value).trim())labels.push(String(value).trim().toLowerCase());
  }
  const accepted=new Set(['x1:mainnet','x1 mainnet','mainnet','mainnet-beta']);
  if(labels.some(value=>!accepted.has(value)))return null;

  return Object.freeze({kind,provider,address,network:'x1:mainnet'});
}

export async function restoreRememberedWallet({
  storage,getProvider,apply,embedded=false,timeoutMs=2_000,pollMs=50,
  delay=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds)),
}={}){
  if(embedded)return null;
  const kind=readWalletPreference(storage);if(!kind)return null;
  if(typeof getProvider!=='function'||typeof apply!=='function')throw new TypeError('Wallet restoration hooks are unavailable');
  const started=Date.now();let identity=null;
  do{
    identity=passiveWalletIdentity({kind,provider:getProvider(kind)});
    if(identity)break;
    if(Date.now()-started>=timeoutMs)break;
    await delay(pollMs);
  }while(true);
  if(!identity){forgetWalletPreference(storage);return null}
  try{const applied=await apply(identity);return applied===false?null:identity}
  catch{forgetWalletPreference(storage);return null}
}
