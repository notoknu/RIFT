import{createReadRpc}from'../src/read-rpc.js';
import{ledgerAddress,ledgerBlock,ledgerHash,rpcInteger,transferFromLog}from'../shared/transfer-ledger.js';
const hex=n=>'0x'+n.toString(16);
async function header(rpc,number){const b=await rpc.request({method:'eth_getBlockByNumber',params:[hex(number),false]});if(!b||rpcInteger(b.number)!==number)throw Error('Block unavailable or wrong height');ledgerHash(b.hash);ledgerHash(b.parentHash);return b}
// Full transaction enumeration avoids mistaking an empty/truncated eth_getLogs response for coverage.
// RPC honesty is still an explicit trust boundary: receiptsRoot is NOT independently verified here.
export async function scanTransferLedger({store,token,rpc=createReadRpc(),maxBlocks=2,maxTransactions=128,confirmations=12,reorgDepth=32}={}){
 try{
  ledgerAddress(token);if(!Number.isInteger(maxBlocks)||maxBlocks<1||maxBlocks>8||!Number.isInteger(maxTransactions)||maxTransactions<1||maxTransactions>256||!Number.isInteger(confirmations)||confirmations<1||confirmations>10000||!Number.isInteger(reorgDepth)||reorgDepth<1||reorgDepth>128)throw Error('Invalid transfer scan budget');
  let s=store.status(token);if(!s)throw Error('Configure an explicit transfer start block before scanning');
  if(await rpc.request({method:'eth_chainId',params:[]})!=='0x19')throw Error('Transfer scan wrong chain');
  const latest=rpcInteger(await rpc.request({method:'eth_blockNumber',params:[]})),safe=latest-confirmations;
  if(s.head!==null){
   if(s.head>safe)throw Error('Stored head is ahead of confirmed provider view; no checkpoint changed');
   const observed=await header(rpc,s.head);
   if(observed.hash!==s.head_hash){
    // Find a bounded common ancestor; a deep/start-anchor mismatch requires explicit rebuild.
    for(let n=s.head-1;n>=Math.max(s.start_block,s.head-reorgDepth);n--){const a=store.anchor(token,n),b=await header(rpc,n);if(a?.hash===b.hash){const rechecked=await header(rpc,n);if(rechecked.hash!==b.hash)throw Error('Rollback anchor changed during recheck');s=store.rollback(token,{toBlock:n,expectedHash:b.hash,expectedRevision:s.revision});return{status:'reorg-rolled-back',state:s,scannedBlocks:0,notice:'Old events above the observed common anchor were removed; rescan is a separate bounded cycle'}}}
    throw Error('No retained common ancestor within budget; explicit rebuild required');
   }
  }
  const start=s.head===null?s.start_block:s.head+1;if(start>safe)return{status:'caught-up-to-confirmation-target',state:s,scannedBlocks:0};
  const end=Math.min(safe,start+maxBlocks-1),blocks=[];let txCount=0,previousHash=s.head_hash;
  for(let n=start;n<=end;n++){
   const b=await header(rpc,n);if(previousHash!==null&&b.parentHash!==previousHash)throw Error('Block parent changed; checkpoint not advanced');
   if(!Array.isArray(b.transactions)||b.transactions.length>maxTransactions-txCount||new Set(b.transactions).size!==b.transactions.length)throw Error('Block transaction capacity or duplicate; checkpoint not advanced');
   const transfers=[];let previousLog=-1;
   for(let i=0;i<b.transactions.length;i++){
    const hash=ledgerHash(b.transactions[i]),r=await rpc.request({method:'eth_getTransactionReceipt',params:[hash]});
    if(!r||r.transactionHash?.toLowerCase()!==hash||r.blockHash?.toLowerCase()!==b.hash||rpcInteger(r.blockNumber)!==n||rpcInteger(r.transactionIndex)!==i||!['0x0','0x1'].includes(r.status)||!Array.isArray(r.logs)||r.logs.length>10000||(r.status==='0x0'&&r.logs.length))throw Error('Missing/mismatched/invalid transaction receipt');
    for(const l of r.logs){
     // Validate log identity/order for every receipt, not just the selected token.
     if(!l||l.removed===true||l.blockHash?.toLowerCase()!==b.hash||l.transactionHash?.toLowerCase()!==hash||rpcInteger(l.blockNumber)!==n||rpcInteger(l.transactionIndex)!==i)throw Error('Receipt log identity mismatch');
     const index=rpcInteger(l.logIndex);if(index<=previousLog)throw Error('Duplicate/out-of-order receipt log');previousLog=index;
     const t=transferFromLog(l,{token,block:n,blockHash:b.hash,transactionHash:hash,transactionIndex:i});if(t)transfers.push(t);
    }
    txCount++;
   }
   blocks.push({chainId:25,number:n,hash:b.hash,parentHash:b.parentHash,timestamp:rpcInteger(b.timestamp),transactionCount:b.transactions.length,transfers});previousHash=b.hash;
  }
  // Recheck the whole staged header chain before atomic publication, including the existing head.
  if(s.head!==null&&(await header(rpc,s.head)).hash!==s.head_hash)throw Error('Existing anchor reorged during scan');
  for(const b of blocks){const after=await header(rpc,b.number);if(after.hash!==b.hash||after.parentHash!==b.parentHash)throw Error('Block changed during scan; checkpoint not advanced')}
  const state=store.commit(token,blocks,{expectedRevision:s.revision});return{status:'range-published',state,scannedBlocks:blocks.length,transactionReceipts:txCount,transfers:blocks.reduce((n,b)=>n+b.transfers.length,0),assurance:'RPC-reported receipt enumeration for configured range, not consensus verification or complete wallet history'};
 }finally{rpc.pause?.()}
}
