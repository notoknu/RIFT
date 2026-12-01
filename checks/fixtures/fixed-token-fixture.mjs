import{Interface}from'ethers';import{buildFixedSupplyPlan,FIXED_TOKEN_ARTIFACT as artifact,FIXED_TOKEN_FACTORY_ABI as factoryAbi,expectedFixedTokenRuntime}from'../../shared/fixed-token-plan.js';
export const tokenAbi=new Interface(artifact.token.abi),W='0x'+'1'.repeat(40),F='0x'+'2'.repeat(40),T='0x'+'3'.repeat(40),TX='0x'+'5'.repeat(64),H=n=>'0x'+BigInt(n).toString(16).padStart(64,'0'),X=n=>'0x'+n.toString(16);
export const identity={schema:1,kind:'fungible-token',chainId:25,name:'Original Token',symbol:'ORIG',description:'Fixture identity',links:{}},fixturePlan=()=>buildFixedSupplyPlan({identity,supply:'1000',creator:W,factory:F});
export function fixedTokenRpcResult(q,plan=fixturePlan()){
 const receiptIdentity={blockHash:H(100),blockNumber:X(100),transactionHash:TX,transactionIndex:'0x0',removed:false},mint=tokenAbi.encodeEventLog(tokenAbi.getEvent('Transfer'),['0x'+'0'.repeat(40),W,plan.supplyRaw]),event=factoryAbi.encodeEventLog(factoryAbi.getEvent('TokenCreated'),[T,W,plan.configurationHash,plan.supplyRaw,plan.identityHash,1]);
 if(q.method==='eth_chainId')return'0x19';if(q.method==='eth_blockNumber')return X(112);
 if(q.method==='eth_getBlockByNumber'){const n=q.params[0]==='latest'?112:Number(BigInt(q.params[0]));return{number:X(n),hash:H(n),parentHash:H(n-1),timestamp:X(1700000000+n)}}
 if(q.method==='eth_getCode')return q.params[0].toLowerCase()===F?artifact.factory.runtimeBytecode:expectedFixedTokenRuntime(plan.identityHash);
 if(q.method==='eth_getTransactionReceipt')return{transactionHash:TX,blockHash:H(100),blockNumber:X(100),transactionIndex:'0x0',status:'0x1',logs:[{...mint,...receiptIdentity,address:T,logIndex:'0x0'},{...event,...receiptIdentity,address:F,logIndex:'0x1'}]};
 if(q.method==='eth_getTransactionByHash')return{hash:TX,from:W,to:F,value:'0x0',input:plan.transaction.data,blockHash:H(100),blockNumber:X(100),transactionIndex:'0x0'};
 if(q.method==='eth_estimateGas')return X(1000000);if(q.method==='eth_gasPrice')return'0x'+(400000000000n).toString(16);if(q.method==='eth_getBalance')return'0x'+(10n**18n).toString(16);
 if(q.method==='eth_call'){
  const isFactory=q.params[0].to.toLowerCase()===F,abi=isFactory?factoryAbi:tokenAbi,name=abi.parseTransaction({data:q.params[0].data}).name;
  const values={create:T,creatorOf:W,configurationOf:plan.configurationHash,name:plan.identity.name,symbol:plan.identity.symbol,decimals:18,totalSupply:plan.supplyRaw,identityHash:plan.identityHash};
  if(!(name in values))throw Error('Unexpected fixture call '+name);return abi.encodeFunctionResult(name,[values[name]]);
 }
 throw Error('Forbidden fixture RPC '+q.method);
}
export function fixedTokenRpc({plan=fixturePlan(),mutate=(q,v)=>v}={}){const calls=[];let paused=false;return{calls,get paused(){return paused},pause(){paused=true},async request(q){calls.push(structuredClone(q));return mutate(q,structuredClone(fixedTokenRpcResult(q,plan)))}}}
