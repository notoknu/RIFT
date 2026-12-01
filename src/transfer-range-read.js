import{Interface}from'ethers';import{createReadRpc}from'./read-rpc.js';import{reconcileTransferRange}from'../shared/transfer-reconciliation.js';
const abi=new Interface(['function balanceOf(address) view returns(uint256)']);
const hex=n=>'0x'+n.toString(16);
export async function readTransferReconciliation({token,wallet,archive,events,rpc=createReadRpc(),signal}={}){
 const abort=()=>rpc.pause?.();const check=()=>{if(signal?.aborted)throw Error('Historical balance comparison cancelled')};signal?.addEventListener('abort',abort,{once:true});const request=async q=>{check();const result=await rpc.request(q);check();return result};
 try{check();
  // Pure validation before sending a wallet/address to an RPC provider.
  const options={token,wallet,fromBlock:archive?.coverage?.fromBlock,toBlock:archive?.coverage?.toBlock,headHash:archive?.status?.head_hash,storedEvents:archive?.storedEvents,events};reconcileTransferRange({...options,openingBalanceRaw:'0',closingBalanceRaw:'0'});
  if(await request({method:'eth_chainId',params:[]})!=='0x19')throw Error('Reconciliation wrong chain');
  const start=options.fromBlock-1,end=options.toBlock,headers=[];
  for(const n of[start,end]){const b=await request({method:'eth_getBlockByNumber',params:[hex(n),false]});if(b?.number!==hex(n)||!/^0x[\da-f]{64}$/.test(b.hash||''))throw Error('Historical balance anchor unavailable');headers.push(b)}
  if(headers[1].hash!==options.headHash)throw Error('Archive head no longer matches RPC; reindex before reconciliation');
  const data=abi.encodeFunctionData('balanceOf',[wallet]),balances=[];
  for(const n of[start,end]){const r=await request({method:'eth_call',params:[{to:token,data},hex(n)]});if(!/^0x[\da-f]{64}$/i.test(r||''))throw Error('Historical token balance unavailable');balances.push(abi.decodeFunctionResult('balanceOf',r)[0].toString())}
  for(let i=0;i<2;i++){const b=await request({method:'eth_getBlockByNumber',params:[hex(i===0?start:end),false]});if(b?.hash!==headers[i].hash)throw Error('Balance anchor changed during reconciliation')}
  return reconcileTransferRange({...options,openingBalanceRaw:balances[0],closingBalanceRaw:balances[1]});
 }finally{signal?.removeEventListener('abort',abort);rpc.pause?.()}
}
