// 180 display decimals cover the bounded raw/price precision without dropping positive dust.
export const USD_SCALE=10n**180n;
export function usdAtoms(raw,decimals,price){
 if(typeof raw!=='string'||!/^\d{1,78}$/.test(raw)||!Number.isInteger(decimals)||decimals<0||decimals>80||typeof price!=='string'||!/^\d+(\.\d+)?$/.test(price)||price.length>90)return null;
 const [whole,fraction='']=price.split('.');return BigInt(raw)*BigInt(whole+fraction)*USD_SCALE/(10n**BigInt(decimals+fraction.length));
}
export function displayUsd(atoms){if(typeof atoms!=='bigint'||atoms<0n)return 'Unavailable';if(atoms===0n)return '$0.00';const cents=atoms*100n/USD_SCALE;if(cents===0n)return '<$0.01';return '$'+(cents/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+(cents%100n).toString().padStart(2,'0')}
export function portfolioValuation(holdings,observations,now=Date.now()){
 const prices=new Map((observations||[]).filter(p=>p?.chainId===25&&typeof p.address==='string').map(p=>[p.address.toLowerCase(),p]));let total=0n;const seen=new Set(),items=[];
 for(const h of holdings||[]){const key=h.address?.toLowerCase();if(!/^0x[a-f0-9]{40}$/.test(key||'')||seen.has(key))continue;seen.add(key);const p=prices.get(key),valid=p&&Number.isFinite(Date.parse(p.observedAt))&&Date.parse(p.observedAt)<=now+5000&&Date.parse(p.expiresAt)>now&&Date.parse(p.expiresAt)-Date.parse(p.observedAt)<=30000&&Date.parse(p.expiresAt)>Date.parse(p.observedAt);const value=valid&&h.verified===true?usdAtoms(h.rawBalance,h.decimals,p.usdPrice):null;if(value!==null)total+=value;items.push({...h,priced:value!==null,usdAtoms:value?.toString()??null,display:value===null?'Unpriced':displayUsd(value),price:p||null})}
 return {items,pricedCount:items.filter(i=>i.priced).length,unpricedCount:items.filter(i=>!i.priced).length,subtotalAtoms:total.toString(),subtotal:displayUsd(total),scope:'Loaded fungible holdings only. Unpriced/unverified, unloaded, NFT, staking and escrow assets are not valued. Not net worth, sale proceeds or P&L.'};
}
export function boundedNativeAmount(balanceRaw,percent,{gasBoundWei=null,otherCostWei='0'}={}){
 if(!/^\d{1,78}$/.test(balanceRaw||'')||!Number.isInteger(percent)||percent<1||percent>100)throw Error('Invalid balance or percentage');
 // No heuristic reserve becomes spending authority. Known bounds are mandatory even for MAX.
 if(!/^\d{1,78}$/.test(gasBoundWei||'')||!/^\d{1,78}$/.test(otherCostWei||''))throw Error('MAX unavailable until gas and other costs have reviewed bounds');
 const reserve=BigInt(gasBoundWei)+BigInt(otherCostWei),balance=BigInt(balanceRaw),ceiling=10n**18n;if(reserve>=balance||reserve>=ceiling)return '0';const spendable=(balance<ceiling?balance:ceiling)-reserve;return (spendable*BigInt(percent)/100n).toString();
}
