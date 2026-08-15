import {bootstrapNovaGridSettlement,runtimeCapabilityEnabled} from './wallet-settlement-runtime.mjs?v=direct-claim-run-v20';
import {createProductionAdapters,PRODUCTION_CONFIG} from './browser-production.mjs?v=direct-claim-run-v20';

function loadPinnedWeb3(root){
  if(root.solanaWeb3)return Promise.resolve(root.solanaWeb3);
  return new Promise((resolve,reject)=>{
    const script=root.document.createElement('script');
    script.src='./vendor/solana-web3-1.95.2.iife.min.js';script.async=true;
    script.onload=()=>root.solanaWeb3?resolve(root.solanaWeb3):reject(new Error('Pinned Solana browser library did not initialize'));
    script.onerror=()=>reject(new Error('Pinned Solana browser library failed to load'));
    root.document.head.appendChild(script);
  });
}

export async function bootstrapProduction(root=globalThis){
  const config=Object.freeze({...PRODUCTION_CONFIG,...(root.__NOVA_GRID_RUNTIME__||{})});
  if(!runtimeCapabilityEnabled(root,config))return null;
  root.__NOVA_GRID_RUNTIME__=config;
  const web3=await loadPinnedWeb3(root);
  const preparer=await import('./settlement-prepare.browser.mjs?v=direct-claim-run-v20');
  const adapters=createProductionAdapters({root,web3,preparer,config});
  const runtime=bootstrapNovaGridSettlement(root,{config,adapters});
  if(!runtime)throw new Error('Nova Grid production runtime failed closed');
  root.__novaGridGameBridge?.attachRuntime(runtime);
  return runtime;
}

bootstrapProduction(window).catch(error=>{
  console.error('Nova Grid production bootstrap blocked:',error);
  const note=document.querySelector('.sim-note');
  if(note)note.textContent=`Production reward runtime blocked: ${String(error?.message||error).slice(0,120)} · local simulation remains available only while the gate is disabled`;
});
