const DEFAULT_CONFIG=Object.freeze({
  enabled:false,
  killSwitch:true,
  productionOrigin:'',
  verifierOrigin:'',
  wrapperSyncEnabled:false,
});

const textEncoder=new TextEncoder();
const PUBLIC_PHASES=new Set([
  'idle','starting-session','authenticating-wallet','challenge-ready','verifying-wave',
  'verified-ready','preparing-settlement','simulating','awaiting-review','signing-detached',
  'signed','submitted','confirmed','unresolved','finalized','blocked',
]);

function isHttpsOrigin(value){
  try{const parsed=new URL(value);return parsed.protocol==='https:'&&parsed.origin===value}catch{return false}
}
function exactWallet(state){
  if(!state?.connected||typeof state.address!=='string'||!state.address)throw new Error('Wallet is not connected');
  if(!/^(x1:mainnet|X1 Mainnet)$/i.test(String(state.network||'')))throw new Error('Wallet must be on X1 Mainnet');
  return {address:state.address,network:state.network};
}
function sameWallet(actual,pinned){
  const next=actual?.connected===undefined&&actual?.address
    ? actual
    : exactWallet(actual);
  if(next.address!==pinned.address)throw new Error('Wallet changed during the settlement lifecycle');
  return next;
}
function sameVoucher(left,right){
  return left?.identity===right?.identity&&left?.kind===right?.kind&&left?.wave===right?.wave&&
    typeof left?.fingerprint==='string'&&left.fingerprint!==''&&left.fingerprint===right?.fingerprint;
}
function diagnosticJson(value){
  try{return JSON.stringify(value??null)}catch{return String(value??'unknown simulation error')}
}
export function formatSimulationFailure(result){
  const error=diagnosticJson(result?.error),logs=Object.freeze(
    (Array.isArray(result?.logs)?result.logs:[]).filter(value=>typeof value==='string').slice(-64).map(value=>value.slice(0,1_000))
  );
  const unitsConsumed=Number.isSafeInteger(result?.unitsConsumed)?result.unitsConsumed:null;
  const tail=logs.at(-1)||'';
  const message=`Transaction simulation failed: ${error}${tail?` · ${tail}`:''}${unitsConsumed===null?'':` · ${unitsConsumed} CU`}`;
  return Object.freeze({error,logs,unitsConsumed,message});
}
function requireSimulation(result){
  if(result?.ok===true)return;
  const failure=formatSimulationFailure(result),error=new Error(failure.message);
  error.name='NovaGridSimulationError';
  error.simulation=Object.freeze({error:result?.error??null,logs:failure.logs,unitsConsumed:failure.unitsConsumed});
  throw error;
}
function requireFinalized(result,signature){
  if(result?.status!=='finalized'||result.signature!==signature)throw new Error('Finalized confirmation did not match the submitted signature');
  return result;
}
function safeError(error){return String(error?.message||error||'Settlement failed').slice(0,160)}
function normalizeMessageSignature(value){
  const candidate=value instanceof Uint8Array||typeof value==='string'?value:value?.signature;
  if(candidate instanceof Uint8Array&&candidate.length===64)return new Uint8Array(candidate);
  const encoded=typeof candidate==='string'?candidate:'';
  if(!/^[A-Za-z0-9+/]{86}==$/.test(encoded))throw new Error('Wallet returned an invalid message signature');
  let binary;try{binary=atob(encoded)}catch{throw new Error('Wallet returned an invalid message signature')}
  if(binary.length!==64)throw new Error('Wallet returned an invalid message signature');
  const bytes=Uint8Array.from(binary,char=>char.charCodeAt(0));
  let canonical='';for(let offset=0;offset<bytes.length;offset+=0x8000)canonical+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
  if(btoa(canonical)!==encoded)throw new Error('Wallet returned an invalid message signature');
  return bytes;
}

export function runtimeCapabilityEnabled(root=globalThis,capability=DEFAULT_CONFIG){
  if(capability?.enabled!==true||capability?.killSwitch!==false)return false;
  if(!isHttpsOrigin(capability.productionOrigin)||!isHttpsOrigin(capability.verifierOrigin))return false;
  return root?.location?.protocol==='https:'&&root?.location?.origin===capability.productionOrigin;
}

export function settlementDisclosure(kind,wave){
  if(!Number.isSafeInteger(wave)||wave<1)throw new TypeError('Wave must be a positive safe integer');
  if(kind==='claim')return Object.freeze({
    kind,wave,title:`Claim Wave ${wave} reward`,
    detail:`Burn ${10*wave} AGI → mint ${100*wave} X1X in one atomic Nova Grid transaction.`,
  });
  if(kind==='continue'){
    if(wave===1)return Object.freeze({kind,wave,title:'Continue Wave 1',detail:'Wave 1 Continue is free. No wallet transaction or token movement.'});
    return Object.freeze({
      kind,wave,title:`Continue Wave ${wave}`,
      detail:'Spend exactly 0.05 XNT through the pinned XDEX pool, then burn the guaranteed AGI output atomically.',
    });
  }
  if(kind==='start_session')return Object.freeze({
    kind,wave:0,title:'Start Nova Grid reward session',
    detail:'Start or reset the canonical lower-lane session. This moves no reward tokens.',
  });
  throw new TypeError('Unknown settlement kind');
}

export function createNovaGridSettlementRuntime({root=globalThis,config=DEFAULT_CONFIG,adapters={}}={}){
  const capability=Object.freeze({...DEFAULT_CONFIG,...config});
  const state={phase:'idle',wallet:'',wave:null,kind:null,disclosure:null,error:null,signature:null,challenge:null};
  let pinnedWallet=null,pinnedProvider=null,auth=null,issuance=null,settlementTask=null,activationTask=null;
  const finalizedVoucherIds=new Set();
  const now=typeof adapters.now==='function'?adapters.now:Date.now;

  function snapshot(){
    const phase=PUBLIC_PHASES.has(state.phase)?state.phase:'blocked';
    return Object.freeze({phase,wallet:state.wallet,wave:state.wave,kind:state.kind,disclosure:state.disclosure,error:state.error,signature:state.signature,challenge:state.challenge});
  }
  function publish(phase,patch={}){
    state.phase=phase;Object.assign(state,patch);
    try{adapters.onState?.(snapshot())}catch{}
  }
  function requireEnabled(){
    if(!runtimeCapabilityEnabled(root,capability))throw new Error('Nova Grid production settlement capability is disabled');
  }
  async function withLock(label,operation){
    requireEnabled();
    const locks=Object.prototype.hasOwnProperty.call(adapters,'lockManager')
      ? adapters.lockManager
      : root?.navigator?.locks;
    if(typeof locks?.request!=='function')throw new Error('Web Locks are required for cross-tab settlement serialization');
    return locks.request(`nova-grid:${pinnedWallet?.address||'activation'}:${label}`,operation);
  }
  function currentWallet(){
    const wallet=exactWallet(adapters.wallet?.getState?.());
    const provider=adapters.wallet?.getProvider?.();
    if(!provider)throw new Error('Wallet provider is unavailable');
    if(pinnedWallet){sameWallet(wallet,pinnedWallet);if(provider!==pinnedProvider)throw new Error('Wallet provider changed during the settlement lifecycle')}
    return {wallet,provider};
  }
  function requireCanonicalSigned(inspected,expectedSignature){
    if(!inspected||inspected.messageMatches!==true||typeof inspected.signature!=='string'||!inspected.signature)throw new Error('Wallet returned non-canonical signed transaction bytes');
    if(!(inspected.signedBytes instanceof Uint8Array)||!inspected.signedBytes.length)throw new Error('Wallet returned no signed transaction bytes');
    if(expectedSignature&&inspected.signature!==expectedSignature)throw new Error('Signed transaction signature mismatch');
    return inspected;
  }

  async function executePrepared(kind,transaction,disclosure,identity){
    publish(kind==='start_session'?'starting-session':'simulating',{kind,wave:disclosure.wave,disclosure,error:null});
    requireSimulation(await adapters.chain.simulate(transaction));
    publish('awaiting-review');
    if(await adapters.review?.(disclosure,transaction)!==true)throw new Error('Wallet review cancelled before signing');
    const {provider}=currentWallet();
    if(typeof provider.signTransaction!=='function')throw new Error('Wallet does not support detached transaction signing');
    const expectedMessage=adapters.chain.captureUnsigned?.(transaction);
    publish('signing-detached');
    const signedResponse=await provider.signTransaction(transaction);
    currentWallet();
    const inspected=requireCanonicalSigned(await adapters.chain.inspectSigned(signedResponse,transaction,expectedMessage));
    const pending={version:1,phase:'signed',kind,identity,address:pinnedWallet.address,signature:inspected.signature,signedBytes:inspected.signedBytes,...(inspected.verification?{verification:inspected.verification}:{})};
    adapters.recovery?.write?.(pending);
    publish('signed',{signature:inspected.signature});
    let rpcSignature;
    try{
      rpcSignature=await adapters.chain.sendOnce(inspected.signedBytes,{signature:inspected.signature,identity});
    }catch(error){
      publish('unresolved',{signature:inspected.signature,error:'Signed transaction status is unresolved; use status recovery without rebroadcast.'});
      throw new Error(`Signed transaction unresolved: ${safeError(error)}`);
    }
    if(rpcSignature!==inspected.signature){
      publish('unresolved',{signature:inspected.signature,error:'RPC signature did not match the preserved signed transaction.'});
      throw new Error('Signed transaction unresolved: RPC signature mismatch');
    }
    adapters.recovery?.write?.({...pending,phase:'submitted'});
    publish('submitted',{signature:inspected.signature});
    let finalized,lastProgress='submitted';
    try{
      finalized=requireFinalized(await adapters.chain.finalized(inspected.signature,{verification:inspected.verification,onProgress:status=>{
        if(status==='confirmed'&&lastProgress!=='confirmed'){lastProgress='confirmed';publish('confirmed',{signature:inspected.signature,error:null});}
      }}),inspected.signature);
    }catch(error){
      publish('unresolved',{signature:inspected.signature,error:'Submitted transaction verification is pending; check the preserved signature without rebroadcasting.'});
      throw new Error(`Submitted transaction verification pending: ${safeError(error)}`);
    }
    if(['claim','continue'].includes(kind))adapters.recovery?.write?.({...pending,phase:'finalized'});
    else adapters.recovery?.clear?.();
    publish('finalized',{signature:inspected.signature,error:null});
    return finalized;
  }

  async function activateOnce({wave,runId}={}){
    if(!Number.isSafeInteger(wave)||wave<1)throw new Error('A positive wave is required before requesting a challenge');
    if(runId!==undefined&&(typeof runId!=='string'||!/^[0-9a-f]{64}$/.test(runId)))throw new Error('Existing run ID is invalid');
    return withLock('activate',async()=>{
      const context=currentWallet();
      pinnedWallet=context.wallet;pinnedProvider=context.provider;state.wallet=context.wallet.address;
      const existing=await adapters.session?.readCanonical?.({player:pinnedWallet.address});
      if(!existing){
        const transaction=await adapters.session?.prepareStart?.({player:pinnedWallet.address});
        if(!transaction)throw new Error('Canonical lower-lane session preparation failed');
        await executePrepared('start_session',transaction,settlementDisclosure('start_session',1),'canonical-session');
      }
      currentWallet();
      publish('authenticating-wallet',{signature:null,disclosure:null,kind:null,wave:null});
      const challenge=await adapters.auth?.requestMessage?.({player:pinnedWallet.address,wave,...(runId?{runId}:{})});
      const authoritativeWave=challenge?.wave;
      if(!challenge||challenge.player!==pinnedWallet.address||challenge.wave!==wave||!(challenge.messageBytes instanceof Uint8Array)||!challenge.messageBytes.length||!Number.isSafeInteger(challenge.expiresAt)||challenge.expiresAt<=now())throw new Error('Wallet authentication challenge is invalid');
      if(typeof pinnedProvider.signMessage!=='function')throw new Error('Wallet does not support message authentication');
      const authSignature=normalizeMessageSignature(await pinnedProvider.signMessage(challenge.messageBytes));
      currentWallet();
      const exchanged=await adapters.auth.exchange({player:pinnedWallet.address,nonceId:challenge.nonceId,signature:authSignature});
      if(!exchanged||exchanged.player!==pinnedWallet.address||exchanged.wave!==authoritativeWave||typeof exchanged.accessToken!=='string'||!exchanged.accessToken||typeof exchanged.challengeId!=='string'||!exchanged.challengeId||typeof exchanged.aiSeed!=='string'||!exchanged.aiSeed||!Number.isSafeInteger(exchanged.expiresAt)||exchanged.expiresAt<=now())throw new Error('Wallet authentication response is invalid');
      auth=exchanged;
      publish('challenge-ready',{error:null,wave:authoritativeWave,challenge:Object.freeze({challengeId:exchanged.challengeId,runId:exchanged.runId||'',aiSeed:exchanged.aiSeed,wave:authoritativeWave})});
      return snapshot();
    });
  }

  function activate(context){
    if(activationTask)return activationTask;
    activationTask=activateOnce(context).catch(error=>{publish('blocked',{error:safeError(error)});throw error}).finally(()=>{activationTask=null});
    return activationTask;
  }
  async function createWaveChallenge({wave,abandon=false}={}){
    if(!auth?.accessToken||!auth.challengeId)throw new Error('Authenticated run is required');
    const next=await adapters.verifier?.createWaveChallenge?.({accessToken:auth.accessToken,wave,previousChallengeId:auth.challengeId,abandon});
    if(!next||next.wave!==wave||typeof next.challengeId!=='string'||typeof next.aiSeed!=='string'||typeof next.accessToken!=='string'||!next.accessToken)throw new Error('Wave challenge rotation failed');
    auth=Object.freeze({...next,player:pinnedWallet.address,expiresAt:now()+60_000});issuance=null;
    publish('challenge-ready',{error:null,wave,kind:null,challenge:Object.freeze({challengeId:next.challengeId,runId:next.runId||'',aiSeed:next.aiSeed,wave})});return snapshot();
  }
  async function freeRetry({wave,transcript}={}){
    if(!Number.isSafeInteger(wave)||wave<1||!auth)throw new Error('Current wave challenge required');const issued=await adapters.verifier?.issueContinue?.({accessToken:auth.accessToken,challengeId:auth.challengeId,player:pinnedWallet.address,wave,transcript});
    if(issued?.status!=='free_retry'||issued.wave!==wave)throw new Error('Free retry was not authorized');return createWaveChallenge({wave});
  }
  async function verify(kind,{wave,transcript}={}){
    if(!auth||state.phase!=='challenge-ready'&&state.phase!=='finalized')throw new Error('Authenticated challenge is required before verification');
    if(!Number.isSafeInteger(wave)||wave<1||typeof transcript!=='string'||!transcript)throw new Error('Canonical wave transcript is required');
    return withLock(`verify:${kind}:${wave}`,async()=>{
      currentWallet();publish('verifying-wave',{kind,wave,disclosure:null,error:null,signature:null});
      try{
        const method=kind==='claim'?'issueClaim':'issueContinue';
        const issued=await adapters.verifier?.[method]?.({accessToken:auth.accessToken,challengeId:auth.challengeId,player:pinnedWallet.address,wave,transcript});
        if(!issued||issued.status!=='issued'||issued.kind!==kind||issued.wave!==wave||typeof issued.identity!=='string'||!issued.identity||typeof issued.fingerprint!=='string'||!issued.fingerprint)throw new Error('Verifier issuance is invalid');
        if(finalizedVoucherIds.has(issued.identity))throw new Error('Settlement replay rejected');
        issuance=issued;publish('verified-ready');return snapshot();
      }catch(error){
        publish('challenge-ready',{kind:null,disclosure:null,signature:null,error:safeError(error)});throw error;
      }
    });
  }
  async function settleDirectContinue(wave){
    if(settlementTask)return settlementTask;
    settlementTask=withLock(`continue:${wave}`,async()=>{
      if(!auth?.challengeId||auth.wave!==wave)throw new Error('Current same-wave challenge is required before Continue');
      if(!Number.isSafeInteger(wave)||wave<2)throw new Error('Paid Continue requires Wave 2 or later');
      const identity=`continue:${auth.challengeId}`;if(finalizedVoucherIds.has(identity))throw new Error('Continue replay rejected');
      currentWallet();publish('preparing-settlement',{kind:'continue',wave,error:null,signature:null});
      const transaction=await adapters.preparer?.prepareDirectContinueTransaction?.({player:pinnedWallet.address,wave,identity});
      if(!transaction||transaction.kind!=='continue')throw new Error('Exact direct Continue transaction preparation failed');
      const result=await executePrepared('continue',transaction,settlementDisclosure('continue',wave),identity);
      finalizedVoucherIds.add(identity);return result;
    }).catch(error=>{if(state.phase!=='unresolved')publish('challenge-ready',{kind:null,error:safeError(error)});throw error}).finally(()=>{settlementTask=null});
    return settlementTask;
  }
  async function settle(kind,wave){
    if(settlementTask)return settlementTask;
    settlementTask=withLock(`${kind}:${wave}`,async()=>{
      if(!issuance||issuance.kind!==kind||issuance.wave!==wave)throw new Error('Verified voucher is required');
      if(finalizedVoucherIds.has(issuance.identity))throw new Error('Settlement replay rejected');
      currentWallet();
      publish('preparing-settlement',{kind,wave,error:null,signature:null});
      let transaction;
      if(kind==='claim'&&typeof adapters.preparer?.prepareDirectClaimTransaction==='function'){
        currentWallet();transaction=await adapters.preparer.prepareDirectClaimTransaction({player:pinnedWallet.address,wave,identity:issuance.identity,runId:auth?.runId,wrapperSyncEnabled:config.wrapperSyncEnabled===true});
      }else{
        const fresh=await adapters.verifier.rereadVoucher(issuance,{accessToken:auth.accessToken});
        if(!sameVoucher(issuance,fresh))throw new Error('Stale voucher rejected');
        const trustedContext=await adapters.trusted?.reread?.({kind,wave,player:pinnedWallet.address});
        if(!trustedContext)throw new Error('Trusted settlement configuration is unavailable');
        currentWallet();const method=kind==='claim'?'prepareClaimTransaction':'prepareContinueTransaction';transaction=await adapters.preparer?.[method]?.({issuance:fresh,trustedContext,player:pinnedWallet.address});
      }
      if(!transaction||transaction.kind!==kind)throw new Error('Exact transaction preparation failed');
      const result=await executePrepared(kind,transaction,settlementDisclosure(kind,wave),issuance.identity);
      finalizedVoucherIds.add(issuance.identity);return result;
    }).catch(error=>{if(state.phase!=='unresolved')publish('verified-ready',{error:safeError(error)});throw error}).finally(()=>{settlementTask=null});
    return settlementTask;
  }
  async function recoverPending(){
    return withLock('recover',async()=>{
      if(!pinnedWallet){
        const context=currentWallet();
        pinnedWallet=context.wallet;pinnedProvider=context.provider;state.wallet=context.wallet.address;
      }
      const pending=adapters.recovery?.read?.();
      if(!pending)return null;
      const quarantine=(reason)=>{
        if(typeof adapters.recovery?.quarantine!=='function')throw new Error('Pending settlement recovery record is invalid');
        adapters.recovery.quarantine(pending,reason);return null;
      };
      if(pending.version!==1||!['signed','submitted','finalized'].includes(pending.phase)||typeof pending.address!=='string'||!pending.address||typeof pending.signature!=='string'||!pending.signature)return quarantine('invalid-record');
      if(pending.address!==pinnedWallet?.address)return quarantine('wallet-mismatch');
      if(pending.phase==='finalized'){
        const recoveredWave=pending.verification?.wave??state.wave;
        if(!['claim','continue'].includes(pending.kind)||!Number.isSafeInteger(recoveredWave)||recoveredWave<1||recoveredWave>100)return quarantine('invalid-finalized-context');
      }
      currentWallet();
      if(pending.phase==='finalized'){
        publish('finalized',{kind:pending.kind,wave:pending.verification?.wave??state.wave,signature:pending.signature,error:null});
        return Object.freeze({status:'finalized',signature:pending.signature,kind:pending.kind,wave:pending.verification?.wave??state.wave,runId:pending.verification?.runId||''});
      }
      const status=await adapters.chain.status(pending.signature,{identity:pending.identity});
      if(status?.signature!==pending.signature)throw new Error('Pending settlement status signature mismatch');
      if(status.status==='finalized'){
        if(['claim','continue'].includes(pending.kind)){
          if(!pending.verification)throw new Error('Pending settlement receipt verification context is missing');
          await adapters.chain.verifyFinalized?.(pending.verification);
          adapters.recovery.write?.({...pending,phase:'finalized'});
        }else adapters.recovery.clear?.();
        finalizedVoucherIds.add(pending.identity);publish('finalized',{kind:pending.kind,wave:pending.verification?.wave??state.wave,signature:pending.signature,error:null});
      }
      else if(pending.phase==='submitted'){
        const recoveredWave=pending.verification?.wave??state.wave;
        if(status.status==='confirmed')publish('confirmed',{kind:pending.kind,wave:recoveredWave,signature:pending.signature,error:null});
        else publish('submitted',{kind:pending.kind,wave:recoveredWave,signature:pending.signature,error:null});
        try{
          const finalized=requireFinalized(await adapters.chain.finalized(pending.signature,{verification:pending.verification,onProgress:progress=>{
            if(progress==='confirmed')publish('confirmed',{kind:pending.kind,wave:recoveredWave,signature:pending.signature,error:null});
          }}),pending.signature);
          adapters.recovery.write?.({...pending,phase:'finalized'});
          finalizedVoucherIds.add(pending.identity);publish('finalized',{kind:pending.kind,wave:recoveredWave,signature:pending.signature,error:null});
          return Object.freeze({...finalized,kind:pending.kind,wave:recoveredWave,runId:pending.verification?.runId||''});
        }catch(error){
          publish('unresolved',{kind:pending.kind,wave:recoveredWave,signature:pending.signature,error:'Submitted transaction verification is still pending; automatic status checks can continue without rebroadcasting.'});
          throw new Error(`Submitted transaction verification pending: ${safeError(error)}`);
        }
      }
      else publish('unresolved',{kind:pending.kind,wave:pending.verification?.wave??state.wave,signature:pending.signature,error:'Existing signed transaction remains unresolved; it was not rebroadcast.'});
      return Object.freeze({...status,kind:pending.kind,wave:pending.verification?.wave??state.wave,runId:pending.verification?.runId||''});
    });
  }
  function ackFinalized(signature){
    const pending=adapters.recovery?.read?.();
    if(pending?.phase!=='finalized'||pending.signature!==signature||pending.address!==pinnedWallet?.address)return false;
    adapters.recovery.clear?.();return true;
  }

  function invalidateWalletIdentity(){
    pinnedWallet=null;pinnedProvider=null;auth=null;issuance=null;finalizedVoucherIds.clear();
    publish('idle',{wallet:'',wave:null,kind:null,disclosure:null,error:null,signature:null,challenge:null});
    return snapshot();
  }

  return Object.freeze({
    snapshot,activate,createWaveChallenge,freeRetry,
    verifyClaim:context=>verify('claim',context),
    verifyContinue:context=>verify('continue',context),
    claim:()=>settle('claim',issuance?.wave),
    async continueWave(wave){if(wave===1){state.disclosure=settlementDisclosure('continue',1);return {status:'free',wave:1}}return settleDirectContinue(wave)},
    recoverPending,ackFinalized,invalidateWalletIdentity,
  });
}

export function bootstrapNovaGridSettlement(root=globalThis,options={}){
  const config=Object.freeze({...DEFAULT_CONFIG,...(root.__NOVA_GRID_RUNTIME__||{}),...(options.config||{})});
  if(!runtimeCapabilityEnabled(root,config))return null;
  if(!options.adapters)return null;
  const runtime=createNovaGridSettlementRuntime({root,config,adapters:options.adapters});
  root.__novaGridSettlement=Object.freeze({
    snapshot:runtime.snapshot,
    activate:runtime.activate,createWaveChallenge:runtime.createWaveChallenge,freeRetry:runtime.freeRetry,
    verifyClaim:runtime.verifyClaim,
    verifyContinue:runtime.verifyContinue,
    claim:runtime.claim,
    continueWave:runtime.continueWave,
    recoverPending:runtime.recoverPending,
    ackFinalized:runtime.ackFinalized,
    invalidateWalletIdentity:runtime.invalidateWalletIdentity,
  });
  return runtime;
}
