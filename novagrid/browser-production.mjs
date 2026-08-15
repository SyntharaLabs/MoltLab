const textEncoder=new TextEncoder(),textDecoder=new TextDecoder();
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const SYSTEM='11111111111111111111111111111111';
const ASSOCIATED_TOKEN='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const WXNT='So11111111111111111111111111111111111111112';
const XNT_VAULT='FSxoLLMasBzDnqPDU7VzKXDmfp34cKJxXQsoXQEvwECf';
const AGI_VAULT='ELG1JmpJETYxZCwFBesCrpJDukfrMmND3gKtVnsKtMgi';
const GOVERNANCE='oKaj53cTHEXWwraNim86KQMxaHmTCHxUoCkG7kC7vrJ';
const STORAGE_KEY='nova-grid-pending-settlement-v1';
const QUARANTINE_KEY='nova-grid-pending-settlement-quarantine-v1';

export const PRODUCTION_CONFIG=Object.freeze({
  enabled:true,killSwitch:false,
  productionOrigin:'https://moltlab.vercel.app',
  verifierOrigin:'https://novagridx1.vercel.app',
  wrapperSyncEnabled:false,
  apiBase:'https://novagridx1.vercel.app/api/novagrid/v1',rpcUrl:'https://rpc.mainnet.x1.xyz',
});
export const CHAIN=Object.freeze({
  program:'EDbb88hG7UB8FvxcPqevjEA8yxQYGzjELLfBEDnVjNFd',
  rewardProgram:'BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4',
  rewardState:'5Har2Phjkr4geSchiQLcMMw7Y913srUwnfN8Ks3v41Sv',
  agiMint:'7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER',
  x1xMint:'7z2PRr3SXJsVpvpqSnvMphjbwpWgigFXpXoozqjc3N46',
  tokenProgram:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  instructions:'Sysvar1nstructions1111111111111111111111111',
  systemProgram:SYSTEM,
  associatedTokenProgram:ASSOCIATED_TOKEN,
  wxntMint:WXNT,
  xdexProgram:'sEsYH97wqmfnkzHedjNcw3zyJdPvUmsa9AixhS4b4fN',
  xdexAuthoritySeed:'vault_and_lp_mint_auth_seed',
  ammConfig:'2eFPWosizV6nSAGeSvi5tRgXLoqhjnSesra23ALA248c',
  pool:'4sn8oCQWPikDxBkyRdd1S6bJ24oYjGF16aR7ZqCSXy4v',xntVault:XNT_VAULT,agiVault:AGI_VAULT,
  observation:'CHobHjvibk3Tja3MfWEkVdzbJg8pDxFqh8qJ7WSUUXM4',
});

function equalBytes(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0}
function bytesToBase64(bytes){let out='';for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(out)}
function base64ToBytes(value,length,name){
  if(typeof value!=='string')throw new TypeError(`${name} invalid`);let raw;
  try{raw=atob(value)}catch{throw new TypeError(`${name} invalid`)}
  const out=Uint8Array.from(raw,c=>c.charCodeAt(0));
  if((length!==undefined&&out.length!==length)||bytesToBase64(out)!==value)throw new TypeError(`${name} invalid`);
  return out;
}
function base58ToBytes(value){
  if(typeof value!=='string'||!value)throw new TypeError('address invalid');
  let n=0n;for(const ch of value){const i=B58.indexOf(ch);if(i<0)throw new TypeError('address invalid');n=n*58n+BigInt(i)}
  const body=[];while(n){body.push(Number(n&255n));n>>=8n}body.reverse();
  let zeroes=0;while(value[zeroes]==='1')zeroes++;
  const out=new Uint8Array(zeroes+body.length);out.set(body,zeroes);
  if(out.length!==32)throw new TypeError('address invalid');return out;
}
function bytesToBase58(bytes){
  let n=0n;for(const byte of bytes)n=(n<<8n)|BigInt(byte);
  let out='';while(n){out=B58[Number(n%58n)]+out;n/=58n}
  for(const byte of bytes){if(byte!==0)break;out='1'+out}return out||'1';
}
function u64(data,offset){return new DataView(data.buffer,data.byteOffset+offset,8).getBigUint64(0,true)}
function hex(bytes){return [...bytes].map(x=>x.toString(16).padStart(2,'0')).join('')}
function asBytes(data){return data instanceof Uint8Array?data:new Uint8Array(data)}
const arrayBufferByteLength=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;
const typedArrayPrototype=Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayBuffer=Object.getOwnPropertyDescriptor(typedArrayPrototype,'buffer').get;
const typedArrayByteOffset=Object.getOwnPropertyDescriptor(typedArrayPrototype,'byteOffset').get;
const typedArrayByteLength=Object.getOwnPropertyDescriptor(typedArrayPrototype,'byteLength').get;
const dataViewBuffer=Object.getOwnPropertyDescriptor(DataView.prototype,'buffer').get;
const dataViewByteOffset=Object.getOwnPropertyDescriptor(DataView.prototype,'byteOffset').get;
const dataViewByteLength=Object.getOwnPropertyDescriptor(DataView.prototype,'byteLength').get;
function intrinsicView(value){
  if(!ArrayBuffer.isView(value))return null;
  for(const [readBuffer,readOffset,readLength] of [[typedArrayBuffer,typedArrayByteOffset,typedArrayByteLength],[dataViewBuffer,dataViewByteOffset,dataViewByteLength]]){
    try{const buffer=readBuffer.call(value);arrayBufferByteLength.call(buffer);return {buffer,byteOffset:readOffset.call(value),byteLength:readLength.call(value)}}catch{}
  }
  return null;
}
function appBinaryCopy(value){
  const view=intrinsicView(value);
  if(view?.byteLength)return Uint8Array.from(new Uint8Array(view.buffer,view.byteOffset,view.byteLength));
  try{const byteLength=arrayBufferByteLength.call(value);if(byteLength)return Uint8Array.from(new Uint8Array(value,0,byteLength))}catch{}
  return null;
}
function isolatedSigningTransaction(transaction){
  const clone=Object.create(Object.getPrototypeOf(transaction),Object.getOwnPropertyDescriptors(transaction));
  const signatures=Object.getOwnPropertyDescriptor(transaction,'signatures');
  if(signatures)Object.defineProperty(clone,'signatures',{...signatures,value:Array.isArray(signatures.value)?signatures.value.map(entry=>({...entry,signature:entry?.signature==null?entry?.signature:appBinaryCopy(entry.signature)})):signatures.value});
  const instructions=Object.getOwnPropertyDescriptor(transaction,'instructions');
  if(instructions&&Array.isArray(instructions.value))Object.defineProperty(clone,'instructions',{...instructions,value:instructions.value.slice()});
  return clone;
}
function serializeX1SigningPayload(transaction){
  if(!transaction||typeof transaction.serialize!=='function')throw new Error('X1 Wallet signing requires a serializable transaction');
  const payload=appBinaryCopy(isolatedSigningTransaction(transaction).serialize({requireAllSignatures:false,verifySignatures:false}));
  if(!payload)throw new Error('X1 Wallet signing requires non-empty transaction bytes');
  return payload;
}
function normalizeWalletSignedResponse(root,response){
  const Transaction=root?.solanaWeb3?.Transaction;
  if(typeof Transaction==='function'&&response instanceof Transaction)return response;
  const direct=appBinaryCopy(response);if(direct)return {_signedBytes:direct};
  if(!response||typeof response!=='object')return response;
  for(const property of ['signedTransaction','_signedBytes']){
    const payload=response[property];if(payload==null)continue;if(typeof payload==='string')return response;
    if(typeof Transaction==='function'&&payload instanceof Transaction)return response;
    const copied=appBinaryCopy(payload);if(copied)return {[property]:copied};
    return response;
  }
  if(typeof response.serialize!=='function')return response;
  const copied=appBinaryCopy(response.serialize.call(response));
  if(!copied)throw new Error('X1 Wallet returned a malformed signed transaction');
  return {_signedBytes:copied};
}
export function createWalletSigningProviderFacade({root=globalThis,provider,kind}={}){
  if(!provider||(typeof provider!=='object'&&typeof provider!=='function'))return provider;
  if(kind!=='x1')throw new Error('Wallet kind is unavailable for transaction signing');
  const boundMethods=new Map();
  return new Proxy(Object.create(null),{
    get(_surface,property){
      const value=Reflect.get(provider,property,provider);if(typeof value!=='function')return value;
      const cached=boundMethods.get(property);if(cached?.source===value)return cached.bound;
      const bound=property==='signTransaction'?async(transaction,...args)=>normalizeWalletSignedResponse(root,await value.call(provider,serializeX1SigningPayload(transaction),...args)):value.bind(provider);
      boundMethods.set(property,{source:value,bound});return bound;
    },
    has(_surface,property){return property in provider},
  });
}
const PLAYER_SESSION_DISCRIMINATOR=Uint8Array.of(0x59,0x5f,0x33,0x2d,0x7f,0x2a,0xad,0xdf);
export function decodeLowerLaneSession(value,expectedPlayer){
  const data=asBytes(value),player=asBytes(expectedPlayer);
  if(data.length!==58||player.length!==32)throw new Error('Canonical lower-lane session layout mismatch');
  if(!equalBytes(data.slice(0,8),PLAYER_SESSION_DISCRIMINATOR))throw new Error('Canonical lower-lane session discriminator mismatch');
  if(!equalBytes(data.slice(8,40),player))throw new Error('Canonical lower-lane session player mismatch');
  if(data[56]!==0&&data[56]!==1)throw new Error('Canonical lower-lane session claimed flag invalid');
  return Object.freeze({startSlot:u64(data,40),lastClaimSlot:u64(data,48),claimed:data[56]===1,bump:data[57]});
}
async function digest(bytes){return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))}
async function anchorDiscriminator(namespace,name){return (await digest(textEncoder.encode(`${namespace}:${name}`))).slice(0,8)}
function key(web3,value){return value instanceof web3.PublicKey?value:new web3.PublicKey(value)}
function pda(web3,program,seeds){return web3.PublicKey.findProgramAddressSync(seeds.map(seed=>typeof seed==='string'?textEncoder.encode(seed):seed),key(web3,program))[0]}
function ata(web3,owner,mint){return pda(web3,ASSOCIATED_TOKEN,[key(web3,owner).toBuffer(),key(web3,CHAIN.tokenProgram).toBuffer(),key(web3,mint).toBuffer()])}
function le64(value){const out=new Uint8Array(8);new DataView(out.buffer).setBigUint64(0,BigInt(value),true);return out}

export function requirePinnedVerifierApiBase(root,apiBase,capability=PRODUCTION_CONFIG){
  if(root?.location?.origin!==capability?.productionOrigin)throw new Error('Nova Grid host origin mismatch');
  if(typeof apiBase!=='string')throw new Error('Verifier API must be pinned');
  let parsed;try{parsed=new URL(apiBase)}catch{throw new Error('Verifier API must be pinned')}
  if(parsed.protocol!=='https:'||parsed.origin!==capability?.verifierOrigin||parsed.pathname!=='/api/novagrid/v1'||parsed.search||parsed.hash||parsed.username||parsed.password)throw new Error('Verifier API must be pinned');
  return parsed.href;
}
export function decodeCanonicalPlayerTranscript(transcript){
  let value;try{value=JSON.parse(transcript)}catch{throw new Error('Canonical player transcript is invalid')}
  if(!Array.isArray(value))throw new Error('Canonical player transcript must be an array');
  if(value.length>21||value.some(column=>!Number.isInteger(column)||column<0||column>6))throw new Error('Canonical player column is invalid');
  if(JSON.stringify(value)!==transcript)throw new Error('Canonical player transcript encoding mismatch');
  return value;
}
export function decodeNovaGridConfig(value){
  const data=asBytes(value);if(data.length!==182)throw new Error('NovaGridConfig must be exactly 182 bytes');
  if(data[180]!==0)throw new Error('NovaGridConfig is paused');
  return Object.freeze({
    state:bytesToBase58(data.slice(8,40)),authority:bytesToBase58(data.slice(40,72)),verifier:bytesToBase58(data.slice(72,104)),
    rulesetHash:data.slice(104,136),buildHash:data.slice(136,168),maxVoucherTtlSlots:u64(data,168),
    version:new DataView(data.buffer,data.byteOffset+176,4).getUint32(0,true),paused:false,bump:data[181],
  });
}

async function postJson(fetchImpl,url,body,accessToken){
  const response=await fetchImpl(url,{method:'POST',headers:{'content-type':'application/json',...(accessToken?{authorization:`Bearer ${accessToken}`}:{})},cache:'no-store',credentials:'same-origin',body:JSON.stringify(body)});
  if(!response?.ok){let code='';try{code=(await response.json())?.code||''}catch{}throw new Error(code==='upgrade_required'?'Nova Grid verifier upgrade required':code==='replay_conflict'?'Challenge replay conflicts with an earlier attempt':'Nova Grid verifier request rejected')}
  const value=await response.json();if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Nova Grid verifier response invalid');return value;
}
function publicKeyBase64(player){return bytesToBase64(base58ToBytes(player))}
function mapIssuance(value,expectedKind,challengeId,wave){
  if(value.status==='free_retry')return {...value,kind:'continue',challengeId,fingerprint:'free-retry'};
  if(value.status!=='issued'||value.kind!==expectedKind||typeof value.identity!=='string'||!/^[0-9a-f]{64}$/.test(value.identity)||typeof value.digest!=='string')throw new Error('Verifier issuance invalid');
  return Object.freeze({...value,wave,challengeId,fingerprint:value.digest});
}
export function createVerifierHttpAdapter({root=globalThis,fetchImpl=root.fetch?.bind(root),apiBase=PRODUCTION_CONFIG.apiBase,config=PRODUCTION_CONFIG}={}){
  if(typeof fetchImpl!=='function')throw new Error('Fetch is unavailable');
  const base=requirePinnedVerifierApiBase(root,apiBase,config);let nonce=null,challenge=null;
  return Object.freeze({
    async requestMessage({player,wave,runId}){
      const value=await postJson(fetchImpl,base,{route:'createAuthNonce',player:publicKeyBase64(player)});
      if(!Number.isSafeInteger(value.wave)||value.wave!==wave||typeof value.nonceId!=='string')throw new Error('Authentication nonce mismatch');
      const messageBytes=base64ToBytes(value.message,undefined,'auth message');
      nonce=Object.freeze({...value,player,messageBytes,expiresAt:Date.now()+60_000});return nonce;
    },
    async exchange({player,signature}){
      if(!nonce||nonce.player!==player)throw new Error('Authentication nonce missing');
      const value=await postJson(fetchImpl,base,{route:'authenticateChallenge',nonceId:nonce.nonceId,signature:bytesToBase64(signature)});
      if(value.wave!==nonce.wave||typeof value.challengeId!=='string'||base64ToBytes(value.aiSeed,32,'AI seed').length!==32)throw new Error('Challenge mismatch');
      if(typeof value.accessToken!=='string'||!value.accessToken)throw new Error('Run access token missing');challenge=Object.freeze({...value,player,expiresAt:Date.now()+60_000});return challenge;
    },
    async createWaveChallenge({wave,previousChallengeId,abandon=false}){if(!challenge?.accessToken)throw new Error('Authenticated run missing');const value=await postJson(fetchImpl,base,{route:'createWaveChallenge',wave,previousChallengeId,abandon},challenge.accessToken);if(typeof value.accessToken!=='string'||!value.accessToken)throw new Error('Renewed run access token missing');challenge=Object.freeze({...value,player:challenge.player,expiresAt:Date.now()+60_000});return challenge},
    async issueClaim({accessToken,challengeId,wave,transcript}){const playerMoves=decodeCanonicalPlayerTranscript(transcript);return Object.freeze({...mapIssuance(await postJson(fetchImpl,base,{route:'issue',challengeId,playerMoves},accessToken),'claim',challengeId,wave),playerMoves})},
    async issueContinue({accessToken,challengeId,wave,transcript}){const playerMoves=decodeCanonicalPlayerTranscript(transcript);return Object.freeze({...mapIssuance(await postJson(fetchImpl,base,{route:'issue',challengeId,playerMoves},accessToken),'continue',challengeId,wave),playerMoves})},
    async rereadVoucher(issuance,{accessToken}={}){const playerMoves=issuance.playerMoves;if(!Array.isArray(playerMoves))throw new Error('Issued transcript missing');return Object.freeze({...mapIssuance(await postJson(fetchImpl,base,{route:'rereadVoucher',challengeId:issuance.challengeId,playerMoves},accessToken),issuance.kind,issuance.challengeId,issuance.wave),playerMoves})},
    async getChallenge({accessToken,challengeId}={}){return postJson(fetchImpl,base,{route:'getChallenge',challengeId},accessToken)},
  });
}

function claimVoucher(issuance){
  const b=base64ToBytes(issuance.voucher,413,'claim voucher');
  return {player:bytesToBase58(b.slice(81,113)),runId:b.slice(209,241),wave:u64(b,245),agiBurn:u64(b,253),x1xMintAmount:u64(b,261),claimId:b.slice(365,397)};
}
function continueVoucher(issuance){
  const b=base64ToBytes(issuance.voucher,464,'Continue voucher');
  return {run:bytesToBase58(b.slice(84,116)),player:bytesToBase58(b.slice(116,148)),runId:b.slice(308,340),wave:u64(b,344),continueIndex:u64(b,352),xntIn:u64(b,360),agiBurn:u64(b,376),continueId:b.slice(416,448)};
}
export function deriveSettlementAccounts({web3,issuance}){
  const program=key(web3,CHAIN.program),state=key(web3,CHAIN.rewardState),config=pda(web3,program,['novagrid_config',state.toBuffer()]);
  if(issuance.kind==='claim'){
    const v=claimVoucher(issuance),player=key(web3,v.player),run=pda(web3,program,['novagrid_run',state.toBuffer(),player.toBuffer(),v.runId]);
    return {novagridConfig:config.toString(),run:run.toString(),receipt:pda(web3,program,['novagrid_wave',run.toBuffer(),le64(v.wave)]).toString(),
      claimReceipt:pda(web3,program,['novagrid_claim',state.toBuffer(),v.claimId]).toString(),rewardState:CHAIN.rewardState,
      rewardSession:pda(web3,CHAIN.rewardProgram,['session',state.toBuffer(),player.toBuffer()]).toString(),player:v.player,
      agiMint:CHAIN.agiMint,agiFrom:ata(web3,player,CHAIN.agiMint).toString(),x1xMint:CHAIN.x1xMint,x1xTo:ata(web3,player,CHAIN.x1xMint).toString(),
      rewardProgram:CHAIN.rewardProgram,tokenProgram:CHAIN.tokenProgram,instructions:CHAIN.instructions,systemProgram:SYSTEM};
  }
  const v=continueVoucher(issuance),player=key(web3,v.player),run=key(web3,v.run);
  return {rewardState:CHAIN.rewardState,novagridConfig:config.toString(),run:v.run,
    continueState:pda(web3,program,['novagrid_continue_state',run.toBuffer()]).toString(),receipt:pda(web3,program,['novagrid_continue',run.toBuffer(),le64(v.continueIndex)]).toString(),
    claimReceipt:pda(web3,program,['novagrid_continue_claim',state.toBuffer(),v.continueId]).toString(),player:v.player,wxntMint:WXNT,agiMint:CHAIN.agiMint,
    userWxnt:ata(web3,player,WXNT).toString(),userAgi:ata(web3,player,CHAIN.agiMint).toString(),xdexProgram:CHAIN.xdexProgram,
    xdexAuthority:pda(web3,CHAIN.xdexProgram,[CHAIN.xdexAuthoritySeed]).toString(),ammConfig:CHAIN.ammConfig,pool:CHAIN.pool,xntVault:XNT_VAULT,agiVault:AGI_VAULT,
    observation:CHAIN.observation,tokenProgram:CHAIN.tokenProgram,instructions:CHAIN.instructions,systemProgram:SYSTEM};
}

function normalizeSigned(web3,response,originalTransaction){
  const candidates=[response?.transaction,response?.signedTransaction,response,response==null?originalTransaction:null];
  for(const signed of candidates){
    if(signed instanceof web3.Transaction)return {signed,bytes:appBinaryCopy(signed.serialize({requireAllSignatures:false,verifySignatures:false}))};
  }
  const payload=response?._signedBytes??response?.signedTransaction??response;
  const bytes=appBinaryCopy(payload);
  if(bytes)return {signed:web3.Transaction.from(bytes),bytes};
  throw new Error('Wallet returned a malformed signed transaction');
}
export function inspectDetachedSigned({web3,signedResponse,transaction,expectedMessage}){
  const captured=expectedMessage==null?appBinaryCopy(transaction.serializeMessage()):appBinaryCopy(expectedMessage);
  if(!captured?.length)throw new Error('Pre-sign transaction message snapshot is unavailable');
  const canonical=captured,{signed,bytes}=normalizeSigned(web3,signedResponse,transaction),actual=appBinaryCopy(signed.serializeMessage());
  if(!actual||!equalBytes(canonical,actual))throw new Error('Wallet changed the transaction message');
  const entry=signed.signatures.find(item=>item.publicKey.equals(transaction.feePayer));
  const signatureBytes=appBinaryCopy(entry?.signature);
  if(!signatureBytes||signatureBytes.length!==64)throw new Error('Wallet omitted the fee-payer signature');
  if(typeof signed.verifySignatures!=='function'||signed.verifySignatures(false)!==true)throw new Error('Wallet fee-payer signature verification failed');
  let verifiedBytes;
  try{verifiedBytes=appBinaryCopy(signed.serialize({requireAllSignatures:false,verifySignatures:true}))}catch{throw new Error('Wallet fee-payer signature verification failed')}
  if(!verifiedBytes||!equalBytes(verifiedBytes,bytes))throw new Error('Wallet returned non-canonical signed transaction bytes');
  return Object.freeze({messageMatches:true,signature:bytesToBase58(signatureBytes),signedBytes:verifiedBytes});
}

export async function simulateLegacyTransaction(connection,transaction){
  return connection.simulateTransaction(transaction);
}

async function trustedContext({web3,connection}){
  const program=key(web3,CHAIN.program),state=key(web3,CHAIN.rewardState),configAddress=pda(web3,program,['novagrid_config',state.toBuffer()]);
  const [account,currentSlot]=await Promise.all([connection.getAccountInfo(configAddress,'finalized'),connection.getSlot('finalized')]);
  if(!account||!account.owner.equals(program))throw new Error('Canonical NovaGridConfig owner mismatch');
  const data=asBytes(account.data),expected=await anchorDiscriminator('account','NovaGridConfig');
  if(!equalBytes(data.slice(0,8),expected))throw new Error('Canonical NovaGridConfig discriminator mismatch');
  const decoded=decodeNovaGridConfig(data);if(decoded.state!==CHAIN.rewardState)throw new Error('Canonical NovaGridConfig state mismatch');
  if(decoded.authority!==GOVERNANCE)throw new Error('Canonical NovaGridConfig authority mismatch');
  return Object.freeze({verifier:decoded.verifier,configVersion:BigInt(decoded.version),rulesetHash:decoded.rulesetHash,buildHash:decoded.buildHash,
    currentSlot:BigInt(currentSlot),maxVoucherTtlSlots:decoded.maxVoucherTtlSlots});
}
async function startSessionTransaction({web3,connection,player}){
  const wallet=key(web3,player),state=key(web3,CHAIN.rewardState),program=key(web3,CHAIN.rewardProgram);
  const session=pda(web3,program,['session',state.toBuffer(),wallet.toBuffer()]);
  const {blockhash,lastValidBlockHeight}=await connection.getLatestBlockhash('finalized');
  const instruction=new web3.TransactionInstruction({programId:program,keys:[{pubkey:state,isSigner:false,isWritable:false},{pubkey:session,isSigner:false,isWritable:true},{pubkey:wallet,isSigner:true,isWritable:true},{pubkey:key(web3,SYSTEM),isSigner:false,isWritable:false}],data:await anchorDiscriminator('global','start_session')});
  const tx=new web3.Transaction({feePayer:wallet,blockhash,lastValidBlockHeight}).add(instruction);tx.kind='start_session';return tx;
}

const CLAIM_WAVE_DISCRIMINATOR=Uint8Array.of(0x61,0x00,0x47,0x9e,0x81,0x0f,0x18,0x88);
export async function buildDirectClaimTransaction({web3,connection,player,wave,identity,runId,wrapperSyncEnabled=false}){
  if(!Number.isSafeInteger(wave)||wave<1||wave>100)throw new Error('Direct Claim wave must be an integer from 1 to 100');
  if(typeof identity!=='string'||!identity)throw new Error('Verified wave identity is required');
  const wallet=key(web3,player),program=key(web3,CHAIN.rewardProgram),state=key(web3,CHAIN.rewardState);
  const session=pda(web3,program,['session',state.toBuffer(),wallet.toBuffer()]),agiFrom=ata(web3,wallet,CHAIN.agiMint),x1xTo=ata(web3,wallet,CHAIN.x1xMint);
  const [infos,currentSlot,latest]=await Promise.all([
    connection.getMultipleAccountsInfo([session,agiFrom,x1xTo],'finalized'),connection.getSlot('finalized'),connection.getLatestBlockhash('finalized'),
  ]);
  const sessionAccount=infos[0];if(!sessionAccount||!sessionAccount.owner.equals(program))throw new Error('Canonical lower-lane session missing or owner mismatch');
  const sessionBefore=decodeLowerLaneSession(sessionAccount.data,wallet.toBuffer());
  if(sessionBefore.claimed||sessionBefore.startSlot===0n)throw new Error('Canonical lower-lane session is not active');
  const minimumSlot=sessionBefore.startSlot+10n+5n*BigInt(wave);if(BigInt(currentSlot)<minimumSlot)throw new Error('Wave Claim is not yet eligible by the shared reward timing rule');
  const beforeAgi=tokenAmount(web3,infos[1],'AGI source'),beforeX1x=tokenAmount(web3,infos[2],'X1X destination');
  const agiBurn=10_000_000_000n*BigInt(wave),x1xMintAmount=100_000_000_000n*BigInt(wave);
  if(beforeAgi<agiBurn)throw new Error(`Insufficient AGI for Wave ${wave} Claim`);
  const data=new Uint8Array(16);data.set(CLAIM_WAVE_DISCRIMINATOR);data.set(le64(wave),8);
  const instruction=new web3.TransactionInstruction({programId:program,keys:[
    {pubkey:state,isSigner:false,isWritable:true},{pubkey:session,isSigner:false,isWritable:true},{pubkey:wallet,isSigner:true,isWritable:true},
    {pubkey:key(web3,CHAIN.agiMint),isSigner:false,isWritable:true},{pubkey:agiFrom,isSigner:false,isWritable:true},
    {pubkey:key(web3,CHAIN.x1xMint),isSigner:false,isWritable:true},{pubkey:x1xTo,isSigner:false,isWritable:true},
    {pubkey:key(web3,CHAIN.tokenProgram),isSigner:false,isWritable:false},{pubkey:key(web3,SYSTEM),isSigner:false,isWritable:false},
  ],data});
  const memo=new web3.TransactionInstruction({programId:key(web3,'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),keys:[],data:new TextEncoder().encode(`NOVA_GRID:CLAIM_WAVE:${wave}`)});
  const claimInstructions=[instruction];let wrapperRunAddress=null;
  if(wrapperSyncEnabled===true){
    if(typeof runId!=='string'||!/^[0-9a-f]{64}$/.test(runId)||/^0+$/.test(runId))throw new Error('Authenticated 32-byte run ID is required for wrapper synchronization');
    const runIdBytes=Uint8Array.from(runId.match(/../g),value=>Number.parseInt(value,16)),wrapper=key(web3,CHAIN.program);
    const config=pda(web3,wrapper,['novagrid_config',state.toBuffer()]),run=pda(web3,wrapper,['novagrid_run',state.toBuffer(),wallet.toBuffer(),runIdBytes]);wrapperRunAddress=run.toString();
    const syncData=new Uint8Array(48);syncData.set(Uint8Array.of(0xd1,0x9c,0xb4,0x9f,0xe0,0x2d,0x07,0xe0));syncData.set(runIdBytes,8);syncData.set(le64(wave),40);
    claimInstructions.push(new web3.TransactionInstruction({programId:wrapper,keys:[
      {pubkey:config,isSigner:false,isWritable:false},{pubkey:run,isSigner:false,isWritable:true},{pubkey:state,isSigner:false,isWritable:false},
      {pubkey:session,isSigner:false,isWritable:false},{pubkey:wallet,isSigner:true,isWritable:true},{pubkey:key(web3,CHAIN.agiMint),isSigner:false,isWritable:false},
      {pubkey:agiFrom,isSigner:false,isWritable:false},{pubkey:key(web3,CHAIN.x1xMint),isSigner:false,isWritable:false},{pubkey:x1xTo,isSigner:false,isWritable:false},
      {pubkey:key(web3,CHAIN.instructions),isSigner:false,isWritable:false},{pubkey:key(web3,SYSTEM),isSigner:false,isWritable:false},
    ],data:syncData}));
  }
  const transaction=new web3.Transaction({feePayer:wallet,blockhash:latest.blockhash,lastValidBlockHeight:latest.lastValidBlockHeight}).add(...claimInstructions,memo);transaction.kind='claim';
  const verification=Object.freeze({kind:'claim-direct',identity,player,session:session.toString(),first:agiFrom.toString(),second:x1xTo.toString(),beforeSessionLastClaim:String(sessionBefore.lastClaimSlot),beforeFirst:String(beforeAgi),beforeSecond:String(beforeX1x),agiBurn:String(agiBurn),x1xMintAmount:String(x1xMintAmount),...(wrapperRunAddress?{wrapperRun:wrapperRunAddress,runId,expectedNextWave:String(wave===100?1:wave+1)}:{})});
  return Object.freeze({transaction,verification});
}

const DIRECT_CONTINUE_XNT=50_000_000n,DIRECT_CONTINUE_FEE_BPS=25n,DIRECT_CONTINUE_SLIPPAGE_BPS=500n;
const XDEX_SWAP_DISCRIMINATOR=Uint8Array.of(143,190,90,218,196,30,51,222);
export function quoteDirectContinue({reserveIn,reserveOut}){
  if(typeof reserveIn!=='bigint'||typeof reserveOut!=='bigint'||reserveIn<=0n||reserveOut<=0n)throw new TypeError('XDEX reserves must be positive integers');
  const amountIn=DIRECT_CONTINUE_XNT,amountInAfterFee=amountIn*(10_000n-DIRECT_CONTINUE_FEE_BPS)/10_000n;
  const expectedOut=reserveOut*amountInAfterFee/(reserveIn+amountInAfterFee),minOut=expectedOut*(10_000n-DIRECT_CONTINUE_SLIPPAGE_BPS)/10_000n;
  if(expectedOut<=0n||minOut<=0n)throw new Error('XDEX quote produced no AGI output');
  return Object.freeze({amountIn,amountInAfterFee,expectedOut,minOut});
}
function exactOwnedAccount(account,owner,label){if(!account||!account.owner?.equals(owner))throw new Error(`${label} has an unexpected owner`)}
function exactMint(web3,account,label){
  exactOwnedAccount(account,key(web3,CHAIN.tokenProgram),label);const data=asBytes(account.data);
  if(data.length<82||data[44]!==9||data[45]!==1)throw new Error(`${label} is not an initialized 9-decimal mint`);return u64(data,36);
}
function exactTokenAccount(web3,account,{mint,authority,label}){
  exactOwnedAccount(account,key(web3,CHAIN.tokenProgram),label);const data=asBytes(account.data);
  if(data.length!==165||!equalBytes(data.slice(0,32),key(web3,mint).toBuffer())||!equalBytes(data.slice(32,64),key(web3,authority).toBuffer())||data[108]!==1)throw new Error(`${label} token layout mismatch`);
  return u64(data,64);
}
function createAtaInstruction(web3,{wallet,mint,address:destination}){
  return new web3.TransactionInstruction({programId:key(web3,ASSOCIATED_TOKEN),keys:[
    {pubkey:wallet,isSigner:true,isWritable:true},{pubkey:destination,isSigner:false,isWritable:true},{pubkey:wallet,isSigner:false,isWritable:false},
    {pubkey:mint,isSigner:false,isWritable:false},{pubkey:key(web3,SYSTEM),isSigner:false,isWritable:false},{pubkey:key(web3,CHAIN.tokenProgram),isSigner:false,isWritable:false},
  ],data:new Uint8Array()});
}
export async function buildDirectContinueTransaction({web3,connection,player,wave,identity}){
  if(!Number.isSafeInteger(wave)||wave<2)throw new Error('Paid Continue wave must be an integer of 2 or greater');
  if(typeof identity!=='string'||!identity)throw new Error('Current challenge identity is required for Continue');
  const wallet=key(web3,player),xdex=key(web3,CHAIN.xdexProgram),token=key(web3,CHAIN.tokenProgram),wxntMint=key(web3,CHAIN.wxntMint),agiMint=key(web3,CHAIN.agiMint);
  const authority=pda(web3,xdex,[CHAIN.xdexAuthoritySeed]),wxntAta=ata(web3,wallet,wxntMint),agiAta=ata(web3,wallet,agiMint);
  const addresses=[xdex,key(web3,CHAIN.pool),key(web3,CHAIN.ammConfig),key(web3,CHAIN.observation),wxntMint,agiMint,key(web3,CHAIN.xntVault),key(web3,CHAIN.agiVault),wxntAta,agiAta];
  const [balance,infos,latest]=await Promise.all([connection.getBalance(wallet,'finalized'),connection.getMultipleAccountsInfo(addresses,'finalized'),connection.getLatestBlockhash('finalized')]);
  if(!Number.isSafeInteger(balance)||BigInt(balance)<55_000_000n)throw new Error('Not enough XNT; 0.055 XNT is required for the 0.05 XNT Continue plus fees');
  if(!infos[0]?.executable)throw new Error('Pinned XDEX program is not executable');
  for(const [index,label] of [[1,'XDEX pool'],[2,'XDEX AMM'],[3,'XDEX observation account']])exactOwnedAccount(infos[index],xdex,label);
  exactMint(web3,infos[4],'WXNT mint');const beforeAgiSupply=exactMint(web3,infos[5],'AGI mint');
  const beforeXntVault=exactTokenAccount(web3,infos[6],{mint:wxntMint,authority,label:'XDEX XNT vault'}),beforeAgiVault=exactTokenAccount(web3,infos[7],{mint:agiMint,authority,label:'XDEX AGI vault'});
  if(infos[8])exactTokenAccount(web3,infos[8],{mint:wxntMint,authority:wallet,label:'Existing WXNT account'});
  if(infos[9])exactTokenAccount(web3,infos[9],{mint:agiMint,authority:wallet,label:'Existing AGI account'});
  const quote=quoteDirectContinue({reserveIn:beforeXntVault,reserveOut:beforeAgiVault});
  const transaction=new web3.Transaction({feePayer:wallet,blockhash:latest.blockhash,lastValidBlockHeight:latest.lastValidBlockHeight});
  transaction.add(new web3.TransactionInstruction({programId:key(web3,'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),keys:[{pubkey:wallet,isSigner:true,isWritable:false}],data:textEncoder.encode(`NOVA_GRID:CONTINUE_WAVE:${wave}\nBuy & burn 0.05 XNT of AGI\nX1 Blockchain`)}));
  if(!infos[8])transaction.add(createAtaInstruction(web3,{wallet,mint:wxntMint,address:wxntAta}));
  if(!infos[9])transaction.add(createAtaInstruction(web3,{wallet,mint:agiMint,address:agiAta}));
  const transferData=new Uint8Array(12);new DataView(transferData.buffer).setUint32(0,2,true);new DataView(transferData.buffer).setBigUint64(4,DIRECT_CONTINUE_XNT,true);
  transaction.add(new web3.TransactionInstruction({programId:key(web3,SYSTEM),keys:[{pubkey:wallet,isSigner:true,isWritable:true},{pubkey:wxntAta,isSigner:false,isWritable:true}],data:transferData}));
  transaction.add(new web3.TransactionInstruction({programId:token,keys:[{pubkey:wxntAta,isSigner:false,isWritable:true}],data:Uint8Array.of(17)}));
  const swapData=new Uint8Array(24);swapData.set(XDEX_SWAP_DISCRIMINATOR);new DataView(swapData.buffer).setBigUint64(8,DIRECT_CONTINUE_XNT,true);new DataView(swapData.buffer).setBigUint64(16,quote.minOut,true);
  transaction.add(new web3.TransactionInstruction({programId:xdex,keys:[
    {pubkey:wallet,isSigner:true,isWritable:false},{pubkey:authority,isSigner:false,isWritable:false},{pubkey:key(web3,CHAIN.ammConfig),isSigner:false,isWritable:false},
    {pubkey:key(web3,CHAIN.pool),isSigner:false,isWritable:true},{pubkey:wxntAta,isSigner:false,isWritable:true},{pubkey:agiAta,isSigner:false,isWritable:true},
    {pubkey:key(web3,CHAIN.xntVault),isSigner:false,isWritable:true},{pubkey:key(web3,CHAIN.agiVault),isSigner:false,isWritable:true},
    {pubkey:token,isSigner:false,isWritable:false},{pubkey:token,isSigner:false,isWritable:false},{pubkey:wxntMint,isSigner:false,isWritable:false},
    {pubkey:agiMint,isSigner:false,isWritable:false},{pubkey:key(web3,CHAIN.observation),isSigner:false,isWritable:true},
  ],data:swapData}));
  const burnData=new Uint8Array(9);burnData[0]=8;new DataView(burnData.buffer).setBigUint64(1,quote.minOut,true);
  transaction.add(new web3.TransactionInstruction({programId:token,keys:[{pubkey:agiAta,isSigner:false,isWritable:true},{pubkey:agiMint,isSigner:false,isWritable:true},{pubkey:wallet,isSigner:true,isWritable:false}],data:burnData}));
  transaction.kind='continue';
  const verification=Object.freeze({kind:'continue-direct',identity,player,wave,xntVault:CHAIN.xntVault,agiVault:CHAIN.agiVault,agiMint:CHAIN.agiMint,userWxnt:wxntAta.toString(),userAgi:agiAta.toString(),beforeXntVault:String(beforeXntVault),beforeAgiVault:String(beforeAgiVault),beforeAgiSupply:String(beforeAgiSupply),xntIn:String(DIRECT_CONTINUE_XNT),agiBurn:String(quote.minOut)});
  return Object.freeze({transaction,verification});
}
export function recoveryAdapter(storage){
  const encode=value=>({...value,signedBytes:value?.signedBytes?bytesToBase64(value.signedBytes):undefined});
  return {
    read(){try{const value=JSON.parse(storage.getItem(STORAGE_KEY)||'null');if(value?.signedBytes)value.signedBytes=base64ToBytes(value.signedBytes,undefined,'pending bytes');return value}catch{return null}},
    write(value){storage.setItem(STORAGE_KEY,JSON.stringify(encode(value)))},
    clear(){storage.removeItem(STORAGE_KEY)},
    quarantine(value,reason){
      let records=[];try{const parsed=JSON.parse(storage.getItem(QUARANTINE_KEY)||'[]');if(Array.isArray(parsed))records=parsed}catch{}
      records.push({version:1,reason:String(reason||'unknown'),quarantinedAt:Date.now(),record:encode(value)});
      storage.setItem(QUARANTINE_KEY,JSON.stringify(records.slice(-5)));
      storage.removeItem(STORAGE_KEY);
    },
  };
}

function tokenAmount(web3,account,name){
  if(!account||!account.owner?.equals(key(web3,CHAIN.tokenProgram)))throw new Error(`${name} token account missing or owner mismatch`);
  const data=asBytes(account.data);if(data.length!==165)throw new Error(`${name} token layout mismatch`);return u64(data,64);
}
function programReceipt(web3,account,identityHex,identityOffset,name){
  if(!account||!account.owner?.equals(key(web3,CHAIN.program)))throw new Error(`${name} missing or owner mismatch`);
  const data=asBytes(account.data),identity=Uint8Array.from(identityHex.match(/../g).map(x=>Number.parseInt(x,16)));
  if(data.length<identityOffset+32||!equalBytes(data.slice(identityOffset,identityOffset+32),identity))throw new Error(`${name} identity mismatch`);
}
function verifyWrapperRun(web3,account,verification){
  if(!account||!account.owner?.equals(key(web3,CHAIN.program)))throw new Error('Finalized wrapper run missing or owner mismatch');
  const data=asBytes(account.data),discriminator=Uint8Array.of(0x02,0x06,0x70,0x61,0x77,0x9f,0x00,0x8c);
  if(data.length!==214||!equalBytes(data.slice(0,8),discriminator))throw new Error('Finalized wrapper run layout mismatch');
  const runId=Uint8Array.from(verification.runId.match(/../g),value=>Number.parseInt(value,16));
  if(!equalBytes(data.slice(8,40),key(web3,CHAIN.rewardState).toBuffer())||!equalBytes(data.slice(40,72),key(web3,verification.player).toBuffer())||!equalBytes(data.slice(72,104),runId))throw new Error('Finalized wrapper run identity mismatch');
  if(data[212]!==1||u64(data,204)!==BigInt(verification.expectedNextWave))throw new Error('Finalized wrapper run did not advance');
}
export function verifyFinalizedDirectContinueTransaction({web3,verification,record}){
  if(verification?.kind!=='continue-direct'||!record?.meta||record.meta.err!==null)throw new Error('Finalized direct Continue transaction unavailable or failed');
  const message=record.transaction?.message,accountKeys=message?.accountKeys||message?.staticAccountKeys;
  if(!Array.isArray(accountKeys))throw new Error('Finalized direct Continue account keys unavailable');
  const wantedIndex=address=>accountKeys.findIndex(value=>key(web3,value).toString()===address);
  const amountMap=entries=>{const out=new Map();for(const entry of entries||[]){const amount=entry?.uiTokenAmount?.amount;if(Number.isSafeInteger(entry?.accountIndex)&&typeof entry?.mint==='string'&&/^\d+$/.test(amount||''))out.set(`${entry.accountIndex}:${entry.mint}`,BigInt(amount))}return out};
  const before=amountMap(record.meta.preTokenBalances),after=amountMap(record.meta.postTokenBalances);
  const delta=(address,mint)=>{const index=wantedIndex(address);if(index<0)throw new Error('Finalized direct Continue token account missing');const id=`${index}:${mint}`;return (after.get(id)||0n)-(before.get(id)||0n)};
  const xntDelta=delta(verification.xntVault,CHAIN.wxntMint),agiVaultDelta=delta(verification.agiVault,CHAIN.agiMint),userAgiDelta=delta(verification.userAgi,CHAIN.agiMint);
  const xntIn=BigInt(verification.xntIn),agiBurn=BigInt(verification.agiBurn),agiPurchased=-agiVaultDelta;
  if(xntDelta!==xntIn)throw new Error('Finalized direct Continue XNT input mismatch');
  if(agiPurchased<agiBurn)throw new Error('Finalized direct Continue AGI purchase mismatch');
  if(agiPurchased-userAgiDelta!==agiBurn)throw new Error('Finalized direct Continue AGI burn mismatch');
  return Object.freeze({status:'verified',kind:verification.kind,identity:verification.identity});
}
export function verifyFinalizedSettlementData({web3,verification,accounts}){
  if(verification?.kind==='continue-direct'){
    if(!Array.isArray(accounts)||accounts.length!==3)throw new Error('Finalized direct Continue verification context invalid');
    const authority=pda(web3,CHAIN.xdexProgram,[CHAIN.xdexAuthoritySeed]);
    const xntVault=exactTokenAccount(web3,accounts[0],{mint:CHAIN.wxntMint,authority,label:'Finalized XDEX XNT vault'});
    const agiVault=exactTokenAccount(web3,accounts[1],{mint:CHAIN.agiMint,authority,label:'Finalized XDEX AGI vault'}),agiSupply=exactMint(web3,accounts[2],'Finalized AGI mint');
    const xntIn=BigInt(verification.xntIn),agiBurn=BigInt(verification.agiBurn),beforeXnt=BigInt(verification.beforeXntVault),beforeAgiVault=BigInt(verification.beforeAgiVault),beforeSupply=BigInt(verification.beforeAgiSupply);
    if(xntVault!==beforeXnt+xntIn)throw new Error('Finalized direct Continue XNT input mismatch');
    if(beforeAgiVault-agiVault<agiBurn)throw new Error('Finalized direct Continue AGI purchase mismatch');
    if(agiSupply!==beforeSupply-agiBurn)throw new Error('Finalized direct Continue AGI burn mismatch');
    return Object.freeze({status:'verified',kind:verification.kind,identity:verification.identity});
  }
  if(verification?.kind==='claim-direct'){
    const synchronized=typeof verification.wrapperRun==='string';
    if(!Array.isArray(accounts)||accounts.length!==(synchronized?4:3))throw new Error('Finalized direct Claim verification context invalid');
    const sessionAccount=accounts[0],program=key(web3,CHAIN.rewardProgram),player=key(web3,verification.player);
    if(!sessionAccount||!sessionAccount.owner?.equals(program))throw new Error('Finalized reward session missing or owner mismatch');
    const session=decodeLowerLaneSession(sessionAccount.data,player.toBuffer()),beforeSessionLastClaim=BigInt(verification.beforeSessionLastClaim);
    if(session.claimed||session.lastClaimSlot<=beforeSessionLastClaim)throw new Error('Finalized reward session did not advance');
    const agi=tokenAmount(web3,accounts[1],'AGI source'),x1x=tokenAmount(web3,accounts[2],'X1X destination');
    if(agi!==BigInt(verification.beforeFirst)-BigInt(verification.agiBurn)||x1x!==BigInt(verification.beforeSecond)+BigInt(verification.x1xMintAmount))throw new Error('Finalized direct Claim token deltas mismatch');
    if(synchronized)verifyWrapperRun(web3,accounts[3],verification);
    return Object.freeze({status:'verified',kind:verification.kind,identity:verification.identity});
  }
  if(!verification||!['claim','continue'].includes(verification.kind)||!Array.isArray(accounts)||accounts.length!==4)throw new Error('Finalized settlement verification context invalid');
  programReceipt(web3,accounts[0],verification.identity,72,'Nova Grid receipt');
  programReceipt(web3,accounts[1],verification.identity,104,'Nova Grid replay receipt');
  const first=tokenAmount(web3,accounts[2],verification.kind==='claim'?'AGI source':'WXNT source'),second=tokenAmount(web3,accounts[3],verification.kind==='claim'?'X1X destination':'AGI destination');
  const beforeFirst=BigInt(verification.beforeFirst),beforeSecond=BigInt(verification.beforeSecond);
  if(verification.kind==='claim'){
    if(first!==beforeFirst-BigInt(verification.agiBurn)||second!==beforeSecond+BigInt(verification.x1xMintAmount))throw new Error('Finalized Claim token deltas mismatch');
  }else if(first!==beforeFirst||second<beforeSecond){throw new Error('Finalized Continue token balances mismatch')}
  return Object.freeze({status:'verified',kind:verification.kind,identity:verification.identity});
}

export function createProductionAdapters({root=globalThis,web3=root.solanaWeb3,preparer,connection,config=PRODUCTION_CONFIG,fetchImpl}={}){
  if(!web3||!preparer)throw new Error('Pinned browser transaction dependencies are unavailable');
  const rpc=connection||new web3.Connection(config.rpcUrl,'finalized');
  const verifier=createVerifierHttpAdapter({root,fetchImpl,apiBase:config.apiBase,config});let currentVerification=null;
  const walletIdentity=root.__novaGridWalletIdentity;
  let nativeWalletProvider=null,signingWalletProvider=null,signingWalletKind=null;
  const wallet=Object.freeze({
    getState:()=>walletIdentity?.getState?.(),
    getProvider(){
      const state=walletIdentity?.getState?.(),next=walletIdentity?.getProvider?.()||null,kind=state?.kind;
      if(next===nativeWalletProvider&&signingWalletProvider&&kind!==signingWalletKind)throw new Error('Wallet kind changed during the settlement lifecycle');
      if(next!==nativeWalletProvider){
        nativeWalletProvider=next;signingWalletKind=kind;
        signingWalletProvider=createWalletSigningProviderFacade({root,provider:next,kind});
      }
      return signingWalletProvider;
    },
  });
  const prepare=async(kind,{issuance,trustedContext:trusted})=>{
    const accounts=deriveSettlementAccounts({web3,issuance}),latest=await rpc.getLatestBlockhash('finalized');
    const tokenAddresses=kind==='claim'?[accounts.agiFrom,accounts.x1xTo]:[accounts.userWxnt,accounts.userAgi];
    const tokenInfos=await rpc.getMultipleAccountsInfo(tokenAddresses.map(value=>key(web3,value)),'finalized');
    const beforeFirst=tokenAmount(web3,tokenInfos[0],kind==='claim'?'AGI source':'WXNT source'),beforeSecond=tokenAmount(web3,tokenInfos[1],kind==='claim'?'X1X destination':'AGI destination');
    const voucher=kind==='claim'?claimVoucher(issuance):continueVoucher(issuance);
    currentVerification=Object.freeze({kind,identity:issuance.identity,receipt:accounts.receipt,claimReceipt:accounts.claimReceipt,first:tokenAddresses[0],second:tokenAddresses[1],beforeFirst:String(beforeFirst),beforeSecond:String(beforeSecond),...(kind==='claim'?{agiBurn:String(voucher.agiBurn),x1xMintAmount:String(voucher.x1xMintAmount)}:{xntIn:String(voucher.xntIn),agiBurn:String(voucher.agiBurn)})});
    const input={issuance,trustedContext:trusted,accounts,recentBlockhash:latest.blockhash,lastValidBlockHeight:BigInt(latest.lastValidBlockHeight)};
    if(kind==='continue'){
      const infos=await rpc.getMultipleAccountsInfo([key(web3,XNT_VAULT),key(web3,AGI_VAULT)],'finalized');
      if(!infos[0]||!infos[1])throw new Error('Finalized Continue reserves unavailable');
      input.reserves={xntVaultAmount:u64(asBytes(infos[0].data),64),agiVaultAmount:u64(asBytes(infos[1].data),64)};
    }
    const built=kind==='claim'?await preparer.prepareClaimTransaction(input):await preparer.prepareContinueTransaction(input);
    const tx=web3.Transaction.from(built.wireBytes);tx.kind=kind;return tx;
  };
  const status=async signature=>{
    const response=await rpc.getSignatureStatuses([signature],{searchTransactionHistory:true}),value=response?.value?.[0];
    if(value?.err)throw new Error('Finalized transaction failed');
    return {signature,status:value?.confirmationStatus==='finalized'?'finalized':value?.confirmationStatus==='confirmed'?'confirmed':value?'submitted':'unknown'};
  };
  const verifySettlement=async verification=>{
    if(!verification)return null;
    const addresses=verification.kind==='claim-direct'
      ?[verification.session,verification.first,verification.second,...(verification.wrapperRun?[verification.wrapperRun]:[])]
      :verification.kind==='continue-direct'
        ?[verification.xntVault,verification.agiVault,verification.agiMint]
        :[verification.receipt,verification.claimReceipt,verification.first,verification.second];
    const infos=await rpc.getMultipleAccountsInfo(addresses.map(value=>key(web3,value)),'finalized');
    return verifyFinalizedSettlementData({web3,verification,accounts:infos});
  };
  return Object.freeze({
    wallet,
    session:{
      async readCanonical({player}){
        const wallet=key(web3,player),session=pda(web3,CHAIN.rewardProgram,['session',key(web3,CHAIN.rewardState).toBuffer(),wallet.toBuffer()]);
        const account=await rpc.getAccountInfo(session,'finalized');
        if(!account)return null;
        if(!account.owner.equals(key(web3,CHAIN.rewardProgram)))throw new Error('Canonical lower-lane session owner mismatch');
        const decoded=decodeLowerLaneSession(account.data,wallet.toBuffer());
        if(decoded.startSlot===0n||decoded.claimed)return null;
        return Object.freeze({address:session.toString(),...decoded});
      },
      prepareStart:input=>startSessionTransaction({web3,connection:rpc,...input}),
    },
    auth:verifier,verifier,
    trusted:{reread:()=>trustedContext({web3,connection:rpc})},
    preparer:{
      async prepareDirectClaimTransaction(input){const built=await buildDirectClaimTransaction({web3,connection:rpc,...input});currentVerification=built.verification;return built.transaction},
      async prepareDirectContinueTransaction(input){const built=await buildDirectContinueTransaction({web3,connection:rpc,...input});currentVerification=built.verification;return built.transaction},
      prepareClaimTransaction:input=>prepare('claim',input),prepareContinueTransaction:input=>prepare('continue',input),
    },
    chain:{
      async simulate(tx){
        const result=await simulateLegacyTransaction(rpc,tx),diagnostic=Object.freeze({
          ok:!result.value.err,
          error:result.value.err??null,
          logs:Object.freeze(Array.isArray(result.value.logs)?[...result.value.logs]:[]),
          unitsConsumed:Number.isSafeInteger(result.value.unitsConsumed)?result.value.unitsConsumed:null,
        });
        root.__NOVA_GRID_LAST_SIMULATION__=diagnostic;
        return diagnostic;
      },
      captureUnsigned(tx){const message=appBinaryCopy(tx?.serializeMessage?.());if(!message?.length)throw new Error('Pre-sign transaction message snapshot is unavailable');return message},
      inspectSigned:(signed,tx,expectedMessage)=>Object.freeze({...inspectDetachedSigned({web3,signedResponse:signed,transaction:tx,expectedMessage}),verification:currentVerification}),
      sendOnce:(bytes)=>rpc.sendRawTransaction(bytes,{skipPreflight:true,maxRetries:0}),
      async finalized(signature,{verification,onProgress}={}){
        let lastError=null;
        for(let i=0;i<75;i++){
          try{
            const value=await status(signature);onProgress?.(value.status);
            if(value.status==='finalized'){
              if(verification?.kind==='continue-direct'){
                const record=await rpc.getTransaction(signature,{commitment:'finalized',maxSupportedTransactionVersion:0});
                if(!record)throw new Error('Finalized transaction record is still indexing');
                verifyFinalizedDirectContinueTransaction({web3,verification,record});
              }else await verifySettlement(verification);
              currentVerification=null;return value;
            }
          }catch(error){lastError=error}
          const delay=i<20?150:i<50?300:600;await new Promise(resolve=>setTimeout(resolve,delay));
        }
        throw new Error(`Finalized confirmation timed out${lastError?`: ${String(lastError?.message||lastError)}`:''}`);
      },
      verifyFinalized:verifySettlement,
      status,
    },
    recovery:recoveryAdapter(root.localStorage),
    review:async()=>true,
    onState:state=>root.__novaGridGameBridge?.settlementState?.(state),
  });
}
