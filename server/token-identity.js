import{ADDRESS,fault,observeTokenIdentity}from'../shared/token-identity-observation.js';
export{observeTokenIdentity}from'../shared/token-identity-observation.js';
import{loadPublicChainProvider}from'./public-chain-access.js';
const ZERO='0x'+'0'.repeat(40);
export function createTokenIdentityReader({providerFactory=loadPublicChainProvider,now=Date.now,timeoutMs=12000}={}){
 const cache=new Map(),pending=new Map();let count=0,start=0,cooldown=0;
 return async function resolve(address){if(!ADDRESS.test(address||'')||address.toLowerCase()===ZERO)throw fault('A non-native contract address is required',400);address=address.toLowerCase();const hit=cache.get(address);if(hit?.until>now()){if(hit.error)throw fault(hit.error.message,hit.error.status);return hit.value}if(pending.has(address))return pending.get(address);
 if(now()-start>=60000){start=now();count=0}if(count>=20||pending.size>=2||now()<cooldown)throw fault('Identity read capacity reached; retry later',429);count++;
 const job=Promise.resolve().then(async()=>{let p,timer,closed=false;const abort=new AbortController();try{const task=(async()=>{p=await providerFactory();if(closed){p.destroy?.();throw Error('Closed identity read')}return observeTokenIdentity(p,{address,now,signal:abort.signal})})();const value=await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(fault('Identity read timed out')),timeoutMs)})]);if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(address,{value,until:now()+300000});return value}catch(e){const error=e.status?e:fault('Token identity unavailable; no metadata guessed');if([404,422].includes(error.status)){if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(address,{error:{message:error.message,status:error.status},until:now()+30000})}else if(error.status===503)cooldown=now()+10000;throw error}finally{closed=true;abort.abort();clearTimeout(timer);p?.destroy?.();pending.delete(address)}});pending.set(address,job);return job;
 };
}
