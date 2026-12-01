import{createHash}from'node:crypto';
import{createReadRpc}from'../src/read-rpc.js';
import{ledgerHash,rpcInteger}from'../shared/transfer-ledger.js';
const fail=code=>{throw Object.assign(Error(code),{code})},hex=n=>'0x'+n.toString(16);
const bytes=(v,max)=>{if(typeof v!=='string'||!/^0x(?:[a-f\d]{2})*$/i.test(v)||v.length>max*2+2)fail('TRANSFER_RPC_INVALID_BYTES');return v.toLowerCase()};
const hash=v=>ledgerHash(typeof v==='string'?v.toLowerCase():v);
const address=v=>{if(typeof v!=='string'||!/^0x[a-f\d]{40}$/i.test(v))fail('TRANSFER_RPC_INVALID_ADDRESS');return v.toLowerCase()};
export function canonicalTransferResponse(method,value){
 if(method==='eth_chainId'){if(value!=='0x19')fail('TRANSFER_RPC_WRONG_CHAIN');return value}
 if(method==='eth_blockNumber')return rpcInteger(value);
 if(method==='eth_getBlockByNumber'){
  if(!value||!Array.isArray(value.transactions)||value.transactions.length>8192)fail('TRANSFER_RPC_INVALID_BLOCK');
  const transactions=value.transactions.map(hash);if(new Set(transactions).size!==transactions.length)fail('TRANSFER_RPC_DUPLICATE_TRANSACTION');
  return{number:rpcInteger(value.number),hash:hash(value.hash),parentHash:hash(value.parentHash),timestamp:rpcInteger(value.timestamp),transactions};
 }
 if(method==='eth_getTransactionReceipt'){
  if(!value||!Array.isArray(value.logs)||value.logs.length>10000||!['0x0','0x1'].includes(value.status))fail('TRANSFER_RPC_INVALID_RECEIPT');
  if(value.status==='0x0'&&value.logs.length)fail('TRANSFER_RPC_FAILED_LOGS');
  return{transactionHash:hash(value.transactionHash),transactionIndex:rpcInteger(value.transactionIndex),blockHash:hash(value.blockHash),blockNumber:rpcInteger(value.blockNumber),status:value.status,logs:value.logs.map(l=>{if(!l||l.removed===true||!Array.isArray(l.topics)||l.topics.length>4)fail('TRANSFER_RPC_INVALID_LOG');return{address:address(l.address),topics:l.topics.map(hash),data:bytes(l.data,65536),blockHash:hash(l.blockHash),blockNumber:rpcInteger(l.blockNumber),transactionHash:hash(l.transactionHash),transactionIndex:rpcInteger(l.transactionIndex),logIndex:rpcInteger(l.logIndex)}})};
 }
 fail('TRANSFER_AGREEMENT_METHOD_FORBIDDEN');
}
export const transferDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** All configured endpoints must agree; one endpoint is never silently used as a quorum. */
export function createTransferAgreementRpc({providers,makeRpc=createReadRpc,maxHeadLag=24}={}){
 if(!Array.isArray(providers)||providers.length<2||providers.length>3||!Number.isInteger(maxHeadLag)||maxHeadLag<0||maxHeadLag>128)fail('TRANSFER_AGREEMENT_CONFIG');
 const ids=new Set(),domains=new Set(),hosts=new Set(),transports=new Set();
 const members=providers.map(p=>{
  if(!p||!/^[-a-z\d_]{1,64}$/i.test(p.id||'')||!/^[-a-z\d_.]{1,100}$/i.test(p.failureDomain||'')||ids.has(p.id)||domains.has(p.failureDomain))fail('TRANSFER_AGREEMENT_PROVIDER_CONFIG');
  const u=new URL(p.url);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||hosts.has(u.hostname.toLowerCase()))fail('TRANSFER_AGREEMENT_DISTINCT_HTTPS_HOSTS_REQUIRED');
  ids.add(p.id);domains.add(p.failureDomain);hosts.add(u.hostname.toLowerCase());const rpc=makeRpc({endpoints:[u.href],timeoutMs:6000,maxBytes:4194304});
  if(!rpc||typeof rpc.request!=='function'||transports.has(rpc))fail('TRANSFER_AGREEMENT_DISTINCT_TRANSPORTS_REQUIRED');transports.add(rpc);
  return{id:p.id,failureDomain:p.failureDomain,rpc};
 });
 const identity=Object.freeze(members.map(({id,failureDomain})=>Object.freeze({id,failureDomain})));let paused=false;
 return{
  agreement:()=>({mode:'all-configured-endpoints',providers:identity.map(p=>({...p})),providerSetDigest:transferDigest(providers.map(p=>({id:p.id,failureDomain:p.failureDomain,url:new URL(p.url).href}))),trust:'Declared distinct failure domains and endpoint-response comparison; not independent operator attestation or cryptographic consensus proof'}),
  pause(){paused=true;for(const m of members)m.rpc.pause?.()},
  async request(q){
   if(paused)fail('TRANSFER_AGREEMENT_PAUSED');
   if(!q||!['eth_chainId','eth_blockNumber','eth_getBlockByNumber','eth_getTransactionReceipt'].includes(q.method)||!Array.isArray(q.params))fail('TRANSFER_AGREEMENT_METHOD_FORBIDDEN');
   if(['eth_chainId','eth_blockNumber'].includes(q.method)&&q.params.length!==0)fail('TRANSFER_AGREEMENT_PARAMS');
   if(q.method==='eth_getBlockByNumber'&&(q.params.length!==2||q.params[1]!==false||!/^0x(?:0|[1-9a-f][\da-f]*)$/.test(q.params[0]||'')))fail('TRANSFER_AGREEMENT_PINNED_BLOCK_REQUIRED');
   if(q.method==='eth_getTransactionReceipt'&&(q.params.length!==1||!/^0x[a-f\d]{64}$/.test(q.params[0]||'')))fail('TRANSFER_AGREEMENT_RECEIPT_HASH_REQUIRED');
   const values=await Promise.all(members.map(async m=>{try{const raw=await m.rpc.request(structuredClone(q));return{raw,canonical:canonicalTransferResponse(q.method,raw)}}catch{fail('TRANSFER_AGREEMENT_UNAVAILABLE')}}));
   if(paused)fail('TRANSFER_AGREEMENT_PAUSED');
   if(q.method==='eth_blockNumber'){const heights=values.map(v=>v.canonical);if(Math.max(...heights)-Math.min(...heights)>maxHeadLag)fail('TRANSFER_AGREEMENT_STALE_HEAD');return hex(Math.min(...heights))}
   if(new Set(values.map(v=>transferDigest(v.canonical))).size!==1)fail('TRANSFER_AGREEMENT_DISAGREEMENT');
   return structuredClone(values[0].raw);
  },
 };
}
export const DEFAULT_TRANSFER_PROVIDERS=Object.freeze([
 Object.freeze({id:'cronos-public',failureDomain:'cronos-public',url:'https://evm.cronos.org'}),
 Object.freeze({id:'publicnode',failureDomain:'publicnode',url:'https://cronos-evm-rpc.publicnode.com'}),
]);
