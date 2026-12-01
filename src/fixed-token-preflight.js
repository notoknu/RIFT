import{keccak256}from'ethers';import{createReadRpc}from'./read-rpc.js';
import{validateFixedSupplyPlan,boundFixedSupplyGas,FIXED_TOKEN_FACTORY_ABI}from'../shared/fixed-token-plan.js';
const quantity=v=>{if(typeof v!=='string'||!/^0x(?:0|[1-9a-f][\da-f]*)$/i.test(v))throw Error('Invalid preflight RPC quantity');return BigInt(v)};
export async function readFixedSupplyPreflight({plan,rpc=createReadRpc(),signal,now=Date.now}={}){
 const abort=()=>rpc.pause?.(),check=()=>{if(signal?.aborted)throw Error('Fixed-supply preflight cancelled')},request=async q=>{check();const value=await rpc.request(q);check();return value};signal?.addEventListener('abort',abort,{once:true});
 try{
  check();const clean=validateFixedSupplyPlan(plan);if(!clean.factory||!clean.transaction)throw Error('An explicit candidate factory address is required for public-RPC simulation');
  const started=now();if(!Number.isSafeInteger(started)||started<0)throw Error('Invalid preflight clock');if(await request({method:'eth_chainId',params:[]})!=='0x19')throw Error('Fixed-supply preflight requires Cronos 25');
  const head=await request({method:'eth_getBlockByNumber',params:['latest',false]});if(!head||!/^0x[\da-f]{64}$/.test(head.hash||'')||quantity(head.number)>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Preflight block unavailable');
  const tag=head.number,code=await request({method:'eth_getCode',params:[clean.factory,tag]});if(typeof code!=='string'||!/^0x(?:[\da-f]{2})+$/i.test(code)||code.length>49154||keccak256(code)!==clean.templateRuntimeHash)throw Error('Candidate factory runtime does not match this exact compiled template');
  const transaction={...clean.transaction,value:'0x0'},returned=await request({method:'eth_call',params:[transaction,tag]});
  if(!/^0x0{24}[\da-f]{40}$/i.test(returned||''))throw Error('Factory simulation returned an invalid token address');
  const simulatedToken=FIXED_TOKEN_FACTORY_ABI.decodeFunctionResult('create',returned)[0].toLowerCase();if(/^0x0{40}$/.test(simulatedToken))throw Error('Factory simulation returned zero token');
  const gasEstimate=quantity(await request({method:'eth_estimateGas',params:[transaction,tag]})),gasPrice=quantity(await request({method:'eth_gasPrice',params:[]})),balanceWei=quantity(await request({method:'eth_getBalance',params:[clean.creator,tag]}));
  const funding=boundFixedSupplyGas({gasEstimate,gasPrice,balanceWei}),anchor=await request({method:'eth_getBlockByNumber',params:[tag,false]}),finished=now();
  if(anchor?.hash!==head.hash)throw Error('Preflight block changed during reads');if(!Number.isSafeInteger(finished)||finished-started>30000||finished<started)throw Error('Preflight expired while reading; retry explicitly');
  return{format:'rift-fixed-supply-preflight',schema:1,chainId:25,planId:clean.planId,creator:clean.creator,factory:clean.factory,block:Number(quantity(tag)),blockHash:head.hash,observedAt:finished,expiresAt:finished+30000,simulatedToken,funding,reviewed:false,executionEnabled:false,notice:'Public-RPC simulation only. The returned address is hypothetical and may change with factory nonce/state. No token was deployed, no transaction was signed, and matching candidate bytecode is not independent security or production-release approval.'};
 }finally{signal?.removeEventListener('abort',abort);rpc.pause?.()}
}
