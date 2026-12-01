import{ledgerAddress,rpcInteger,transferFromLog}from'../shared/transfer-ledger.js';
import{canonicalTransferResponse,createTransferAgreementRpc,DEFAULT_TRANSFER_PROVIDERS,transferDigest}from'./transfer-agreement-rpc.js';
import{TransferStageRepository}from'./transfer-ledger-stage.js';
const hex=n=>'0x'+n.toString(16);
async function header(rpc,n){const raw=await rpc.request({method:'eth_getBlockByNumber',params:[hex(n),false]}),b=canonicalTransferResponse('eth_getBlockByNumber',raw);if(b.number!==n)throw Error('TRANSFER_WRONG_BLOCK_HEIGHT');return b}
const identity=b=>({number:b.number,hash:b.hash,parentHash:b.parentHash,timestamp:b.timestamp,transactions:b.transactions});
/** One bounded durable chunk. Staging is never exposed as a published range. */
export async function ingestTransferChunk({store,token,rpc=createTransferAgreementRpc({providers:DEFAULT_TRANSFER_PROVIDERS}),maxReceipts=16,confirmations=12,reorgDepth=32,maxCycleMs=20000,now=Date.now}={}){
 try{
  ledgerAddress(token);if(!Number.isInteger(maxReceipts)||maxReceipts<1||maxReceipts>128||!Number.isInteger(confirmations)||confirmations<1||confirmations>10000||!Number.isInteger(reorgDepth)||reorgDepth<1||reorgDepth>128||!Number.isInteger(maxCycleMs)||maxCycleMs<1000||maxCycleMs>60000||typeof rpc.agreement!=='function')throw Error('TRANSFER_INGESTION_CONFIG');
  const deadline=now()+maxCycleMs,agreement=rpc.agreement(),stages=new TransferStageRepository(store);let state=store.status(token);if(!state)throw Error('TRANSFER_EXPLICIT_START_REQUIRED');
  if(await rpc.request({method:'eth_chainId',params:[]})!=='0x19')throw Error('TRANSFER_WRONG_CHAIN');
  const safe=rpcInteger(await rpc.request({method:'eth_blockNumber',params:[]}))-confirmations;
  if(state.head!==null){
   if(state.head>safe)throw Error('TRANSFER_PROVIDER_BEHIND_CONFIRMED_HEAD');
   const current=await header(rpc,state.head);
   if(current.hash!==state.head_hash){
    for(let n=state.head-1;n>=Math.max(state.start_block,state.head-reorgDepth);n--){const a=store.anchor(token,n),observed=await header(rpc,n);if(a?.hash===observed.hash){if((await header(rpc,n)).hash!==a.hash)throw Error('TRANSFER_ROLLBACK_ANCHOR_CHANGED');return{status:'reorg-rolled-back',state:store.rollback(token,{toBlock:n,expectedHash:a.hash,expectedRevision:state.revision}),publishedBlocks:0,processedReceipts:0}}}
    throw Error('TRANSFER_DEEP_REORG_REBUILD_REQUIRED');
   }
  }
  let stage=stages.get(token);const next=state.head===null?state.start_block:state.head+1;
  if(stage&&(stage.number!==next||stage.header.ledgerRevision!==state.revision))throw Error('TRANSFER_STAGE_LEDGER_CHANGED');
  if(next>safe)return{status:'caught-up-to-confirmation-target',state,publishedBlocks:0,processedReceipts:0};
  const observed=await header(rpc,next);
  if(stage){
   if(stage.agreement.providerSetDigest!==agreement.providerSetDigest)throw Error('TRANSFER_STAGE_PROVIDER_SET_CHANGED');
   if(transferDigest(identity(stage.header))!==transferDigest(observed)){stages.discard(token,{expectedRevision:stage.revision});return{status:'staged-reorg-discarded',state,publishedBlocks:0,processedReceipts:0}}
  }else{
   if(state.head_hash!==null&&observed.parentHash!==state.head_hash)throw Error('TRANSFER_PARENT_CHANGED');
   stage=stages.begin(token,observed,agreement,{expectedRevision:state.revision});
  }
  const transfers=[];let cursor=stage.next_tx,previousLog=stage.previous_log,digest=stage.digest,processed=0;
  while(cursor<stage.header.transactions.length&&processed<maxReceipts&&now()<deadline){
   const hash=stage.header.transactions[cursor],raw=await rpc.request({method:'eth_getTransactionReceipt',params:[hash]}),receipt=canonicalTransferResponse('eth_getTransactionReceipt',raw);
   if(receipt.blockNumber!==stage.number||receipt.blockHash!==stage.hash||receipt.transactionHash!==hash||receipt.transactionIndex!==cursor)throw Error('TRANSFER_RECEIPT_BINDING_MISMATCH');
   for(let i=0;i<receipt.logs.length;i++){
    const l=receipt.logs[i];if(l.blockNumber!==stage.number||l.blockHash!==stage.hash||l.transactionHash!==hash||l.transactionIndex!==cursor||l.logIndex!==previousLog+1)throw Error('TRANSFER_RECEIPT_LOG_SEQUENCE');previousLog=l.logIndex;
    const transfer=transferFromLog(raw.logs[i],{token,block:stage.number,blockHash:stage.hash,transactionHash:hash,transactionIndex:cursor});if(transfer)transfers.push(transfer);
   }
   digest=transferDigest({previous:digest,receipt});cursor++;processed++;
  }
  // An agreed header is checked again before durable staging and again on any resumed cycle.
  if(transferDigest(await header(rpc,stage.number))!==transferDigest(identity(stage.header)))throw Error('TRANSFER_STAGED_BLOCK_CHANGED_DURING_READ');
  if(state.head!==null&&(await header(rpc,state.head)).hash!==state.head_hash)throw Error('TRANSFER_HEAD_CHANGED_DURING_READ');
  if(processed)stage=stages.append(token,{expectedRevision:stage.revision,nextTransaction:cursor,previousLog,transfers,receiptsDigest:digest});
  if(stage.next_tx===stage.header.transactions.length){state=stages.finalize(token,{expectedRevision:stage.revision,expectedLedgerRevision:state.revision});return{status:'agreed-block-published',state,publishedBlocks:1,processedReceipts:processed,blockTransactions:stage.next_tx,agreement:agreement.mode}}
  return{status:'receipts-staged',state,publishedBlocks:0,processedReceipts:processed,staging:{block:stage.number,processedTransactions:stage.next_tx,totalTransactions:stage.header.transactions.length,published:false}};
 }finally{rpc.pause?.()}
}
