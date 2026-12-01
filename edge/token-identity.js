import{observeTokenIdentity,ADDRESS,fault}from'../shared/token-identity-observation.js';
import{edgeRPC}from'./market-sync.js';import{cachedJSON}from'./public-upstream.js';
const hex=n=>'0x'+BigInt(n).toString(16),number=value=>{if(typeof value!=='string'||!/^0x[\da-f]+$/i.test(value)||BigInt(value)>BigInt(Number.MAX_SAFE_INTEGER))throw fault('Invalid identity RPC quantity');return Number(BigInt(value))};
export async function edgeTokenIdentity(env,address,{rpc=(method,params)=>edgeRPC(env,method,params),signal,timeoutMs=12000}={}){
 if(signal?.aborted)throw fault('Identity read cancelled');
 if(!ADDRESS.test(address||'')||/^0x0{40}$/i.test(address))throw fault('A non-native contract address is required',400);if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>12000)throw fault('Invalid identity deadline');address=address.toLowerCase();
 return cachedJSON(env,'token-identity:anchored-v2:official:'+address,async()=>{
  const owner=crypto.randomUUID();let slot=null;for(let i=0;i<2;i++){const key='identity:slot:'+i,acquired=await env.DB.prepare('INSERT INTO edge_json_leases VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET lease=excluded.lease,expires=excluded.expires WHERE expires<? RETURNING lease').bind(key,owner,Date.now()+30000,Date.now()).first();if(acquired){slot=key;break}}
  if(slot===null)throw fault('Worker identity capacity reached; retry later',429);
  const abort=new AbortController(),cancel=()=>abort.abort();if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});let timer,released=false;const inflight=new Set();
  async function release(){if(released)return;released=true;await env.DB.prepare('DELETE FROM edge_json_leases WHERE key=? AND lease=?').bind(slot,owner).run()}
  const call=async(method,params)=>{if(abort.signal.aborted)throw fault('Identity read cancelled');const pending=Promise.resolve().then(()=>rpc(method,params));inflight.add(pending);try{const result=await pending;if(abort.signal.aborted)throw fault('Identity read cancelled');return result}finally{inflight.delete(pending)}};
  const provider={getNetwork:async()=>({chainId:BigInt(await call('eth_chainId',[]))}),getBlockNumber:async()=>number(await call('eth_blockNumber',[])),getBlock:async n=>{const b=await call('eth_getBlockByNumber',[hex(n),false]);return b?{number:number(b.number),hash:b.hash}:null},getCode:(a,n)=>call('eth_getCode',[a,hex(n)]),call:tx=>call('eth_call',[{to:tx.to,data:tx.data,gas:hex(tx.gasLimit)},hex(tx.blockTag)])};
  const task=observeTokenIdentity(provider,{address,signal:abort.signal});
  try{return await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>{abort.abort();reject(fault('Worker identity read timed out'))},timeoutMs)})])}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);abort.abort();if(!inflight.size)await release();else Promise.allSettled([...inflight]).then(release).catch(()=>{});/* Late or cancelled work holds its owned slot until settle or conservative expiry. */}
 },{ttl:300000,stale:false}).then(value=>{if(signal?.aborted)throw fault('Identity read cancelled');if(value?.address!==address||value.anchorRechecked!==true||!/^0x[\da-f]{64}$/.test(value.blockHash||'')||Date.parse(value.expiresAt)<=Date.now())throw fault('Worker identity snapshot invalid or expired');return value});
}
