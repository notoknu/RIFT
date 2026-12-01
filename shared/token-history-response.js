import{normalizeTokenHistory}from'./token-history.js';
export function validateTokenHistoryResponse(value,{address,pool,now=Date.now()}={}){
 if(!Number.isSafeInteger(now)||!value||typeof value!=='object'||Array.isArray(value)||value.schema!==1||value.chainId!==25||value.address!==address||value.pool!==pool||value.currency!=='USD'||value.intervalSeconds!==3600||!Array.isArray(value.candles)||value.candles.length>120)throw Error('History response identity/schema mismatch');
 const time=s=>typeof s==='string'&&s.length<=40?Date.parse(s):NaN,observed=time(value.observedAt),expires=time(value.expiresAt);
 if(!Number.isSafeInteger(observed)||!Number.isSafeInteger(expires)||observed>now+5000||expires<=observed||expires-observed>60000)throw Error('History response observation/expiry mismatch');
 const checked=normalizeTokenHistory({meta:{base:{address}},data:{attributes:{ohlcv_list:value.candles.map(c=>[c.time,c.open,c.high,c.low,c.close,c.volume])}}},{address,pool,now:observed});
 if(checked.candles.length!==value.candles.length)throw Error('Only closed historical intervals may be displayed');
 // Do not forward provider-supplied coverage/approval text or an unbounded TTL.
 // Older snapshots may be displayed only under the UI's explicit cached label.
 return{...checked,observedAt:new Date(observed).toISOString(),expiresAt:new Date(expires).toISOString()};
}
