import {boundedBytes} from '../shared/creator-service.js';
import {normalizeTokenHistory} from '../shared/token-history.js';
export function createTokenHistoryReader({fetcher=fetch,now=Date.now,mode=process.env.TOKEN_HISTORY_MODE||'disabled'}={}){
 const cache=new Map(),pending=new Map();let active=0,windowStart=0,count=0,cooldown=0;
 return async function history(address,pool){
 if(!/^0x[a-fA-F0-9]{40}$/.test(address||'')||!/^0x[a-fA-F0-9]{40}$/.test(pool||''))throw Object.assign(Error('Valid token and pool addresses required'),{status:400});address=address.toLowerCase();pool=pool.toLowerCase();
 if(mode!=='keyless-preview')throw Object.assign(Error('History source disabled. An explicitly selected preview or reviewed production history service is required.'),{status:503});
 const key=address+':'+pool;if(cache.get(key)?.until>now())return cache.get(key).value;if(pending.has(key))return pending.get(key);
 if(now()-windowStart>=60000){windowStart=now();count=0}if(now()<cooldown||count>=4||active>=1)throw Object.assign(Error('History preview capacity reached; retry after a minute'),{status:429});count++;active++;
 const job=Promise.resolve().then(async()=>{try{const url='https://api.geckoterminal.com/api/v2/networks/cro/pools/'+pool+'/ohlcv/hour?aggregate=1&limit=120&currency=usd&token='+address+'&include_empty_intervals=false';const r=await fetcher(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)});if(r.status===429){cooldown=now()+60000;throw Object.assign(Error('History source cooling down'),{status:429})}if(!r.ok)throw Error();const j=JSON.parse(new TextDecoder().decode(await boundedBytes(r,524288))),value=normalizeTokenHistory(j,{address,pool,now:now()});if(cache.size>=200)cache.delete(cache.keys().next().value);cache.set(key,{value,until:now()+60000});return value}catch(e){if(e.status)throw e;cooldown=now()+15000;throw Object.assign(Error('Historical candles unavailable or invalid; no synthetic history substituted'),{status:503})}finally{active--;pending.delete(key)}});pending.set(key,job);return job;
 };
}
