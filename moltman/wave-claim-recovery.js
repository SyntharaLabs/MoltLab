(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.MoltManClaimRecovery=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  function errorText(error){
    return String(error&&error.message||error||'unknown').slice(0,80);
  }

  function classifyClaimException({phase,error,sig=null}){
    if(phase==='submitted'){
      return{
        ok:false,
        outcome:'uncertain',
        message:'Transaction submitted, but confirmation status is unknown. Check the existing transaction before retrying.',
        sig:sig||null,
      };
    }
    if(phase==='signed'){
      return{
        ok:false,
        outcome:'uncertain',
        message:sig
          ?'Transaction signed, but confirmation status is unknown. Check the existing transaction before retrying.'
          :'Wallet signed, but submission status is unknown. Check X1 Wallet activity before trying again.',
        sig:sig||null,
      };
    }
    const detail=errorText(error);
    if(/rejected|denied|cancelled/i.test(detail)){
      return{ok:false,outcome:'retryable',message:'Transaction cancelled — no reward transaction was sent',sig:null};
    }
    return{ok:false,outcome:'retryable',message:'Claim not sent: '+detail,sig:null};
  }

  function recoveryForResult(result){
    if(!result||result.ok)return null;
    if(result.outcome==='uncertain')return result.sig?'check':null;
    if(result.outcome==='retryable')return'retry';
    return null;
  }

  function operationForRecovery(recovery){
    if(recovery==='check')return'reconcile';
    if(recovery==='retry')return'submit';
    return null;
  }

  function onChainFailureResult(error,sig){
    const instructionError=error&&error.InstructionError;
    const detail=Array.isArray(instructionError)?instructionError[1]:null;
    const custom=detail&&typeof detail==='object'?detail.Custom:null;
    if(custom===6008){
      return{
        ok:false,
        outcome:'retryable',
        message:'Wave completed too quickly for the on-chain reward timer. Wait a moment, then try claim again.',
        sig:sig||null,
      };
    }
    let encoded='unknown on-chain error';
    try{encoded=JSON.stringify(error).slice(0,70);}catch{}
    return{ok:false,outcome:'retryable',message:'Transaction failed on-chain: '+encoded+' — try claim again',sig:sig||null};
  }

  function settleConfirmedOnce(context,onConfirmed){
    if(!context||context.settled)return false;
    context.settled=true;
    onConfirmed();
    return true;
  }

  return{classifyClaimException,recoveryForResult,operationForRecovery,onChainFailureResult,settleConfirmedOnce};
});
