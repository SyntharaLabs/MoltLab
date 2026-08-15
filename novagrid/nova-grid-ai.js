(function(root){
  "use strict";
  function seededRng(seedBytes){
    if(!(seedBytes instanceof Uint8Array)||seedBytes.length!==32)throw new TypeError('AI seed must be 32 bytes');
    let a=0x9e3779b9,b=0x243f6a88,c=0xb7e15162,d=0xdeadbeef;
    for(let i=0;i<32;i++){
      const v=seedBytes[i];
      a=(a^((v+i)<<((i&3)*8)))>>>0;
      b=Math.imul(b^v,0x85ebca6b)>>>0;
      c=(c+Math.imul(v+i,0xc2b2ae35))>>>0;
      d=(d^((v+1)*(i+17)))>>>0;
    }
    return ()=>{
      const t=(a+b+d)>>>0;
      d=(d+1)>>>0;a=(b^(b>>>9))>>>0;b=(c+(c<<3))>>>0;
      c=((c<<21)|(c>>>11))>>>0;c=(c+t)>>>0;
      return t/0x100000000;
    };
  }
  function difficultyForWave(wave){
    if(!Number.isSafeInteger(wave)||wave<1)throw new RangeError('invalid wave');
    const progress=wave-1;
    if(progress===0)return Object.freeze({depth:1,fumbleChance:.8,blockChance:.25,winChance:.45});
    return Object.freeze({
      depth:Math.min(5,1+Math.floor(progress/5)),
      fumbleChance:.08+.72*Math.exp(-progress/18),
      blockChance:.25+.73*(1-Math.exp(-progress/18)),
      winChance:.45+.54*(1-Math.exp(-progress/18)),
    });
  }
  root.NovaGridAi=Object.freeze({seededRng,difficultyForWave});
})(typeof globalThis==='object'?globalThis:window);
