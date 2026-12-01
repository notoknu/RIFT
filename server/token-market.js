import {boundedBytes} from '../shared/creator-service.js';
const ADDRESS=/^0x[a-fA-F0-9]{40}$/;
export const NATIVE='0x'+'0'.repeat(40),WCRO='0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23';
export function marketObservation(rows,address,now){
 const eligible=rows.filter(p=>p&&p.chainId==='cronos'&&p.baseToken?.address?.toLowerCase()===address&&ADDRESS.test(p.pairAddress||'')&&typeof p.priceUsd==='string'&&/^\d+(\.\d+)?$/.test(p.priceUsd)&&p.priceUsd.length<=90&&Number(p.priceUsd)>0&&Number.isFinite(Number(p.priceUsd))&&Number.isFinite(p.liquidity?.usd)&&p.liquidity.usd>=10000).sort((a,b)=>b.liquidity.usd-a.liquidity.usd||a.pairAddress.localeCompare(b.pairAddress));const p=eligible[0];
 return {schema:1,chainId:25,address,usdPrice:p?.priceUsd||null,pairAddress:p?.pairAddress.toLowerCase()||null,liquidityUsd:p?.liquidity.usd??null,source:'DEX Screener · Cronos base-token pair snapshots',observedAt:new Date(now).toISOString(),expiresAt:new Date(now+30000).toISOString(),reason:p?'Highest reported liquidity among returned base-token pools above $10,000; reference only, not an oracle or executable quote.':'No eligible returned base-token pool above $10,000; price unavailable, not zero.',sourceTimestamp:null,coverage:'Returned provider pairs only. Fetch time is not pool update time. Liquidity threshold does not establish manipulation resistance or token safety.'};
}
export function createTokenMarketReader({fetcher=fetch,now=Date.now}={}){
 const cache=new Map(),pending=new Map();let windowStart=0,count=0,cooldown=0,active=0;
 async function batch(input){
  if(!Array.isArray(input)||!input.length||input.length>24||input.some(a=>!ADDRESS.test(a)))throw Object.assign(Error('Use 1–24 valid token addresses'),{status:400});
  const requested=[...new Set(input.map(a=>a.toLowerCase()))],addresses=[...new Set(requested.map(a=>a===NATIVE?WCRO:a))];const missing=addresses.filter(a=>!(cache.get(a)?.until>now())&&!pending.has(a));
  if(missing.length){if(now()<cooldown)throw Object.assign(Error('Market source cooling down'),{status:429});if(now()-windowStart>=60000){windowStart=now();count=0}if(count>=40||active>=3)throw Object.assign(Error('Market read capacity reached'),{status:429});count++;active++;
   const job=Promise.resolve().then(async()=>{try{const path=missing.length===1?'/token-pairs/v1/cronos/'+missing[0]:'/tokens/v1/cronos/'+missing.join(',');const r=await fetcher('https://api.dexscreener.com'+path,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(10000)});if(r.status===429){cooldown=now()+60000;throw Object.assign(Error('Market source cooling down'),{status:429})}if(!r.ok)throw Error();const rows=JSON.parse(new TextDecoder().decode(await boundedBytes(r,2097152)));if(!Array.isArray(rows)||rows.length>2000)throw Error();for(const a of missing){const value=marketObservation(rows,a,now());if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(a,{until:now()+30000,value})}}catch(e){if(e.status)throw e;cooldown=Math.max(cooldown,now()+10000);throw Object.assign(Error('Market snapshot unavailable'),{status:503})}finally{active--;for(const a of missing)pending.delete(a)}});for(const a of missing)pending.set(a,job);
  }
  await Promise.all([...new Set(addresses.map(a=>pending.get(a)).filter(Boolean))]);return requested.map(a=>{const priceAsset=a===NATIVE?WCRO:a,j=cache.get(priceAsset)?.value;if(!j)throw Object.assign(Error('Market snapshot unavailable'),{status:503});return a===NATIVE?{...j,address:a,priceAsset,valuationMethod:'Native CRO uses WCRO market reference as an explicitly labelled indicative proxy. Native/wrapped balances remain separate.',reason:'WCRO reference proxy for native CRO. '+j.reason}:j});
 }
 async function market(address){if(!ADDRESS.test(address))throw Object.assign(Error('Invalid token address'),{status:400});return (await batch([address]))[0]}
 market.batch=batch;return market;
}
