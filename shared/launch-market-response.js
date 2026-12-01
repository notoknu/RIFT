import{normalizeLaunchMarket}from'./launch-market.js';
export function validateLaunchMarketResponse(value,{address,now=Date.now()}={}){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Number.isSafeInteger(now)||value.schema!==1||value.chainId!==25||value.address!==address||value.executionEnabled!==false||!Array.isArray(value.points)||value.points.length>300||!Array.isArray(value.trades)||value.trades.length>100||!Array.isArray(value.holders)||value.holders.length>100)throw Error('Launch response identity/schema mismatch');
 const stamp=s=>typeof s==='string'&&s.length<=40?Date.parse(s):NaN,observed=stamp(value.observedAt),expires=stamp(value.expiresAt),indexed=stamp(value.indexedAt);
 if(!Number.isSafeInteger(observed)||!Number.isSafeInteger(expires)||!Number.isSafeInteger(indexed)||indexed%1000!==0||observed>now+5000||expires<=observed||expires-observed>30000)throw Error('Launch response observation/index/expiry mismatch');
 const micros=time=>{if(!Number.isSafeInteger(time)||time<=0)throw Error('Invalid launch response timestamp');return String(BigInt(time)*1000n)};
 const checked=normalizeLaunchMarket({data:{_meta:{hasIndexingErrors:false,block:{number:value.indexBlock,timestamp:indexed/1000}},bondings:[{tokenAddress:value.address,pairAddress:value.pair,graduated:value.graduated,price:value.currentPriceCRO,totalTransactions:value.totalTransactions}],minuteSnapshots:value.points.map(p=>({timestamp:micros(p.time),price:p.price})),swaps:value.trades.map(t=>({...t,timestamp:micros(t.time)})),holders:value.holders.map(h=>({address:h.address,balance:h.balanceRaw}))}},{address,now:observed});
 if(checked.holders.length!==value.holders.length)throw Error('Launch response contains excluded holder rows');
 // Only reconstructed observation fields enter the UI; remote coverage/approval text is not trusted.
 return{...checked,expiresAt:new Date(expires).toISOString()};
}
