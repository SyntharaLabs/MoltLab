function safeMessage(error){
  const value=String(error?.message||error||'Rewarded run could not start').replace(/\s+/g,' ').trim();
  return value.slice(0,140)||'Rewarded run could not start';
}

export function createRewardedRunLauncher({
  getRuntime,
  getWallet,
  getIdentityVersion,
  resetRun,
  applyRecovered=async()=>false,
  armChallenge,
  onPhase=()=>{},
}={}){
  if([getRuntime,getWallet,getIdentityVersion,resetRun,applyRecovered,armChallenge,onPhase].some(value=>typeof value!=='function'))throw new TypeError('Complete rewarded-run launch adapters are required');
  let task=null;
  const notify=(phase,detail={})=>{try{onPhase(phase,Object.freeze({...detail}))}catch{}};
  const blocked=message=>{notify('blocked',{message});return Object.freeze({ok:false,outcome:'retryable',message,challenge:null})};

  async function startOnce(){
    const wallet=getWallet();
    if(!wallet?.connected||!wallet.address)return blocked('Connect a wallet before starting rewarded play');
    const runtime=getRuntime();
    if(!runtime)return blocked('Reward runtime is still loading · try Start Rewarded Run again');
    const identityVersion=getIdentityVersion();
    notify('preparing');
    try{
      const recovered=await runtime.recoverPending?.();
      if(getIdentityVersion()!==identityVersion)return blocked('Wallet identity changed · start a new rewarded run');
      if(await applyRecovered(recovered)){
        notify('recovered');
        return Object.freeze({ok:true,outcome:'recovered',message:'Finalized settlement restored',challenge:null});
      }
      if(recovered){
        const message='A submitted settlement is still confirming on X1 · no transaction was rebroadcast';
        notify('uncertain',{message});
        return Object.freeze({ok:false,outcome:'uncertain',message,challenge:null});
      }
      const context=resetRun();
      if(!context||!Number.isSafeInteger(context.wave)||context.wave<1)throw new Error('Fresh rewarded wave context is invalid');
      notify('authenticating',{wave:context.wave});
      const state=await runtime.activate(context);
      if(getIdentityVersion()!==identityVersion)return blocked('Wallet identity changed · start a new rewarded run');
      const challenge=state?.challenge;
      if(!challenge||challenge.wave!==context.wave)throw new Error('Authenticated challenge did not match the requested wave');
      armChallenge(challenge);
      const message=`Rewarded Wave ${challenge.wave} ready · play`;
      notify('ready',{message,challenge});
      return Object.freeze({ok:true,outcome:'ready',message,challenge});
    }catch(error){
      return blocked(`Rewarded play blocked: ${safeMessage(error)}`);
    }
  }

  function start(){
    if(task)return task;
    task=startOnce().finally(()=>{task=null});
    return task;
  }
  return Object.freeze({start,isBusy:()=>Boolean(task)});
}
