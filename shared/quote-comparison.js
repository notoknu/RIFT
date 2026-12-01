import {validateNormalizedQuote} from './product-domain.js';
// Display-only comparison of independently timed indications. Never transaction preparation.
const uint=v=>typeof v==='string'&&/^[1-9]\d{0,77}$/.test(v);
export function comparisonInput({to,amount,slippage}){
 if(!/^0x[a-fA-F0-9]{40}$/.test(to||'')||['0x'+'0'.repeat(40),'0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23'].includes(to.toLowerCase()))throw Error('Choose a distinct output contract');
 if(typeof amount!=='string'||!/^\d{1,18}(\.\d{1,18})?$/.test(amount))throw Error('Enter a positive CRO amount');const [whole,fraction='']=amount.split('.'),raw=BigInt(whole)*10n**18n+BigInt(fraction.padEnd(18,'0'));if(raw<=0n||raw>10n**18n)throw Error('Comparison requires a positive input within 1 CRO; gas remains unreviewed');
 const bps=Number(slippage);if(!Number.isInteger(bps)||bps<1||bps>500)throw Error('Unsupported slippage');return {chainId:25,from:'CRO',to:to.toLowerCase(),amountRaw:raw.toString(),slippageBps:bps};
}
export function directComparisonQuote(q,request){
 if(!q||!uint(q.outputRaw)||!Number.isInteger(q.outputDecimals)||q.outputDecimals<0||q.outputDecimals>36||!Number.isSafeInteger(q.block)||q.block<0||!Number.isSafeInteger(q.createdAt)||q.createdAt<0||q.inputRaw!==request.amountRaw||q.inputDecimals!==18||q.path?.length!==2||q.path[0]!=='0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23'||q.path[1]?.toLowerCase()!==request.to)throw Error('Direct quote identity or precision mismatch');
 return {provider:'vvs-v2-direct',...request,outputRaw:q.outputRaw,outputDecimals:q.outputDecimals,expiresAt:q.createdAt+30000,observedAt:q.createdAt,blockNumber:q.block,gasIncluded:false,executionEnabled:false};
}
export function compareQuoteOutputs(provider,direct,request,now=Date.now()){
 const unavailable=reason=>({comparable:false,reason,executionEnabled:false});
 if(!provider||!direct)return unavailable('Both indications are required; no unavailable route is assigned zero output.');
 try{validateNormalizedQuote(provider,request,now)}catch{return unavailable('Provider quote integrity, request binding or freshness is invalid.')}
 provider={...provider,amountRaw:provider.inputRaw,slippageBps:request.slippageBps};
 if(!Number.isFinite(now))return unavailable('Comparison clock unavailable.');
 for(const q of [provider,direct]){if(q.chainId!==25||q.from!=='CRO'||q.to?.toLowerCase()!==request.to||q.amountRaw!==request.amountRaw||q.slippageBps!==request.slippageBps)return unavailable('Input identities, amounts or slippage differ.');if(!Number.isFinite(q.expiresAt)||q.expiresAt<=now||q.expiresAt>now+30000)return unavailable('An indication is expired or has an unsupported validity window.');if(!uint(q.outputRaw)||!Number.isInteger(q.outputDecimals)||q.outputDecimals<0||q.outputDecimals>36)return unavailable('Output amount or precision is invalid.');}
 if(provider.outputDecimals!==direct.outputDecimals)return unavailable('Providers disagree on output precision; raw amounts are not compared.');
 const a=BigInt(provider.outputRaw),b=BigInt(direct.outputRaw),difference=a>b?a-b:b-a,base=a<b?a:b;
 return {comparable:true,largerDisplayedOutput:a===b?'equal':a>b?'obsidian':'vvs-v2-direct',differenceRaw:difference.toString(),differenceBps:(difference*10000n/base).toString(),executionEnabled:false,reason:'Displayed output only, independently timed with potentially different fee bases. Not best execution or gas-, tax-, risk- or latency-adjusted proceeds.'};
}
