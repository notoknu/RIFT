import {formatUnits} from 'ethers';
// Truncate display only; exact integers remain authoritative in review/validation.
export function swapAmount(raw,decimals,places=6){
 const full=formatUnits(raw,decimals),[whole,fraction='']=full.split('.');
 if(BigInt(raw)===0n)return '0';
 if(whole==='0'&&fraction.slice(0,places).split('').every(c=>c==='0'))return '<0.'+'0'.repeat(places-1)+'1';
 return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction.slice(0,places).replace(/0+$/,'')?'.'+fraction.slice(0,places).replace(/0+$/,''):'');
}
export function quoteIsCurrent(quote,{to,amountRaw,slippageBps},now){
 try{return !!quote&&quote.chainId===25&&quote.from==='CRO'&&quote.to?.toLowerCase()===to?.toLowerCase()&&quote.inputRaw===amountRaw&&BigInt(quote.minimumRaw)===BigInt(quote.outputRaw)*BigInt(10000-slippageBps)/10000n&&Number.isInteger(slippageBps)&&slippageBps>=1&&slippageBps<=500&&now<quote.expiresAt}catch{return false}
}
