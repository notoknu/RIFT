import{matchesReviewedTransactionEnvelope}from'./reviewed-transaction-envelope.js';
import {transactionShape,recoverReplacement,sameTransaction} from './replacement-recovery.js';
import {Interface,isAddress} from 'ethers';
const factoryEvents=new Interface(['event DropCreated(address indexed drop,address indexed creator,uint8 mode,uint256 supply,uint256 templateVersion)']);
function deployedAddress(receipt,record){
 if(isAddress(receipt.contractAddress))return receipt.contractAddress;
 try{const context=JSON.parse(record.context||'{}');if(!isAddress(context.factory))return null;
 const matching=(receipt.logs||[]).filter(l=>l.address?.toLowerCase()===context.factory.toLowerCase()).map(l=>{try{return factoryEvents.parseLog(l)}catch{return null}}).filter(e=>e?.name==='DropCreated'&&e.args.creator.toLowerCase()===record.wallet);
 return matching.length===1?matching[0].args.drop:null;
 }catch{return null}
}
function validateReceipt(receipt,record){
 const hash=receipt?.hash||receipt?.transactionHash,status=receipt?.status;
 if(typeof hash!=='string'||hash.toLowerCase()!==record.hash.toLowerCase()||!/^0x[0-9a-f]{64}$/i.test(receipt?.blockHash||'')||!Number.isSafeInteger(receipt?.blockNumber)||receipt.blockNumber<0||![0,1].includes(status)||!isAddress(receipt?.from)||receipt.from.toLowerCase()!==record.wallet)throw Error('Receipt identity/status/block validation failed. No dependent action was sent.');
 return status;
}
const KEY='rift:transactions:v1',UPDATE='rift:transactions-updated';
export function readTransactions(storage=globalThis.localStorage){try{const raw=storage.getItem(KEY)||'[]';if(raw.length>2097152)return [];const data=JSON.parse(raw);return Array.isArray(data)?data.filter(v=>v&&v.chainId===25&&typeof v.id==='string'&&typeof v.wallet==='string').slice(0,50):[]}catch{return []}}
function persist(record,storage=globalThis.localStorage){
 record.updatedAt=new Date().toISOString();record.currentStep=record.status==='awaiting-wallet'?'wallet-prompt':['submitted','submitted-uncertain','reorg-uncertain'].includes(record.status)?'confirmation':['confirmed','confirmed-outside-review','reverted'].includes(record.status)?'complete':'review';record.confirmationStatus=record.status==='confirmed-outside-review'?'included-outside-review':record.status==='confirmed'?'included':record.status==='reverted'?'reverted':['submitted','submitted-uncertain'].includes(record.status)?'pending':'unknown';let stored;try{const raw=storage.getItem(KEY)||'[]';stored=JSON.parse(raw);if(raw.length>2097152||!Array.isArray(stored)||stored.length>50||stored.some(r=>!r||r.chainId!==25||typeof r.id!=='string'||!isAddress(r.wallet||'')))throw Error()}catch{throw Error('Transaction recovery journal is malformed/unavailable; no new transaction requested')}const records=readTransactions(storage),result=[record,...records.filter(v=>v.id!==record.id)];while(result.length>50){let index=-1;for(let i=result.length-1;i>0;i--)if(['confirmed','reverted','wallet-rejected','cancelled','replaced-different'].includes(result[i].status)){index=i;break}if(index<0)throw Error('Transaction recovery journal is full of unresolved records. No new transaction was requested.');result.splice(index,1)}storage.setItem(KEY,JSON.stringify(result));if(typeof dispatchEvent==='function')dispatchEvent(new Event(UPDATE));
}
export {UPDATE as TRANSACTION_UPDATE};
/** Never re-broadcasts or re-signs automatically. Save before the first wallet prompt. */
export async function trackedTransaction(action,signer,send,context={},storage=globalThis.localStorage){
 if(Number((await signer.provider.getNetwork()).chainId)!==25)throw Error('Transaction requires Cronos chain 25');
 const wallet=(await signer.getAddress()).toLowerCase(),record={id:crypto.randomUUID(),chainId:25,wallet,action:String(action).slice(0,80),context:JSON.stringify(context),status:'awaiting-wallet',createdAt:new Date().toISOString()};
 if(!isAddress(wallet))throw Error('Invalid signer address');if(record.context.length>16384)throw Error('Transaction context too large; no transaction requested');
 if(typeof signer.provider.getBlockNumber==='function'){try{const block=await signer.provider.getBlockNumber();if(Number.isSafeInteger(block)&&block>=0)record.startBlock=block}catch{}}
 try{persist(record,storage)}catch{throw Error('Transaction recovery storage is unavailable. No transaction was requested.')}
 let tx;
 try{
  tx=await send();if(!/^0x[\da-f]{64}$/i.test(tx.hash))throw Error('Wallet returned invalid transaction hash');record.hash=tx.hash;if(tx.from?.toLowerCase()===wallet&&Number.isSafeInteger(tx.nonce)&&tx.nonce>=0)record.nonce=tx.nonce;record.shape=transactionShape(tx);record.status='submitted';persist(record,storage);if(!isAddress(tx.from)||tx.from.toLowerCase()!==wallet||!Number.isSafeInteger(tx.nonce)||tx.nonce<0||(tx.chainId!==undefined&&Number(tx.chainId)!==25))throw Error('Wallet returned an inconsistent transaction. Verify it manually; no dependent step was sent.');if(context.reviewedEnvelope&&!matchesReviewedTransactionEnvelope(tx,context.reviewedEnvelope)){record.reviewedEnvelopeMismatch=true;record.recoveryNote='Submitted wallet transaction differs from reviewed target/data/value/fee envelope. Inspect the retained hash; no dependent action was sent.';throw Error('Wallet returned a transaction outside the reviewed envelope. Submitted hash retained; no dependent step was sent.');}
  let receipt;
  try{receipt=await tx.wait()}catch(e){
   if(e.code!=='TRANSACTION_REPLACED')throw e;
   record.replacedHash=record.hash;if(!/^0x[\da-f]{64}$/i.test(e.replacement?.hash||''))throw Error('Invalid replacement transaction hash');record.hash=e.replacement.hash;
   if(e.cancelled){record.status='cancelled';persist(record,storage);throw Error('Wallet replaced/cancelled this transaction. No dependent step was sent.')}
   if(!sameTransaction(record,e.replacement)){record.status='replaced-different';record.recoveryNote='Replacement semantics could not be verified as identical. No dependent step was sent.';persist(record,storage);throw Error(record.recoveryNote)}
   if(context.reviewedEnvelope&&!matchesReviewedTransactionEnvelope(e.replacement,context.reviewedEnvelope)){record.reviewedEnvelopeMismatch=true;record.recoveryNote='Replacement exceeds or differs from reviewed envelope. Inspect the retained replacement hash; no dependent action was sent.';throw Error('Replacement outside reviewed transaction envelope; no dependent step was sent.')}receipt=e.receipt||await e.replacement.wait();
  }
  record.status=validateReceipt(receipt,record)===1?'confirmed':'reverted';record.blockNumber=receipt.blockNumber;record.blockHash=receipt.blockHash;record.checkedAt=Date.now();record.contractAddress=record.status==='confirmed'?deployedAddress(receipt,record):null;persist(record,storage);
  if(record.status!=='confirmed')throw Error('Transaction reverted');return receipt;
 }catch(e){
  if(!['confirmed','reverted','cancelled','replaced-different'].includes(record.status)){
   if(record.hash)record.status='submitted-uncertain';
   else if(e?.code===4001||e?.code==='ACTION_REJECTED')record.status='wallet-rejected';
   else {record.status='submission-unknown';record.recoveryNote='No valid transaction hash reached RIFT. The wallet or RPC may have submitted it before the error. Inspect wallet activity and the explorer before repeating this value action. Automatic checks cannot find a hashless submission; no retry was sent.';}
  }
  record.error={code:record.status==='wallet-rejected'?'WALLET_REJECTED':record.status==='reverted'?'TRANSACTION_REVERTED':record.status==='cancelled'?'TRANSACTION_CANCELLED':record.status==='replaced-different'?'REPLACED_DIFFERENT':'TRANSACTION_OUTCOME_UNCERTAIN',message:record.status==='wallet-rejected'?'Wallet rejected the request.':record.status==='reverted'?'Transaction reverted.':'Check the recorded outcome before repeating this action.'};try{persist(record,storage)}catch{}throw e;
 }
}
export async function reconcileTransactions(provider,wallet,storage=globalThis.localStorage){
 if(Number((await provider.getNetwork()).chainId)!==25)throw Error('Recovery requires Cronos chain 25');
 if(!isAddress(wallet))throw Error('Invalid recovery wallet');wallet=wallet.toLowerCase();
 let checked=0;const budget={remaining:24},pending=['submitted','submitted-uncertain','reorg-uncertain'];
 const records=readTransactions(storage).filter(r=>r.wallet===wallet&&/^0x[\da-f]{64}$/i.test(r.hash||'')&&[...pending,'confirmed','confirmed-outside-review','reverted'].includes(r.status)).sort((a,b)=>(pending.includes(a.status)?0:1)-(pending.includes(b.status)?0:1)||(a.checkedAt||0)-(b.checkedAt||0));
 for(const record of records){
  if(checked>=10||budget.remaining<=0)break;checked++;budget.remaining--;record.checkedAt=Date.now();let receipt;
  try{receipt=await provider.getTransactionReceipt(record.hash)}catch{record.recoveryNote='Receipt RPC unavailable; no transaction was sent';persist(record,storage);continue}
  if(!receipt&&['confirmed','confirmed-outside-review','reverted'].includes(record.status)){record.status='reorg-uncertain';delete record.contractAddress;record.recoveryNote='Previously observed receipt is missing. Possible reorganization or provider inconsistency; do not repeat the value action blindly.';persist(record,storage);continue}
  if(!receipt){const replacement=await recoverReplacement(provider,record,budget);if(!replacement){persist(record,storage);continue}record.replacedHash=record.hash;record.hash=replacement.transaction.hash;record.replacementDiscovered=true;receipt=replacement.receipt;
   try{const expected=JSON.parse(record.context||'{}').reviewedEnvelope;if(expected&&!matchesReviewedTransactionEnvelope(replacement.transaction,expected))record.reviewedEnvelopeMismatch=true}catch{}
   if(!replacement.same){record.status=replacement.cancelled?'cancelled':'replaced-different';record.blockNumber=receipt.blockNumber;record.recoveryNote='Different transaction consumed this nonce. No dependent action was sent.';persist(record,storage);continue}
  }
  try{record.status=validateReceipt(receipt,record)===1?(record.reviewedEnvelopeMismatch?'confirmed-outside-review':'confirmed'):'reverted';record.blockNumber=receipt.blockNumber;record.blockHash=receipt.blockHash;record.contractAddress=record.status==='confirmed'?deployedAddress(receipt,record):null;delete record.nonceSearch;if(record.reviewedEnvelopeMismatch)record.recoveryNote='Observed receipt inclusion for a transaction outside the reviewed envelope. This is NOT successful reviewed-operation acceptance; no dependent action or replay authorized.';else delete record.recoveryNote;delete record.error;}
  catch{if(['confirmed','confirmed-outside-review','reverted'].includes(record.status))record.status='reorg-uncertain';delete record.contractAddress;record.recoveryNote='RPC receipt identity/status/block mismatch; observation not accepted. No transaction was sent.';}
  persist(record,storage);
 }
 return readTransactions(storage).filter(r=>r.wallet===wallet);
}

export function markTransactionRefresh(hash,ok,storage=globalThis.localStorage){if(!/^0x[\da-f]{64}$/i.test(hash||''))return;const r=readTransactions(storage).find(r=>r.hash?.toLowerCase()===hash?.toLowerCase());if(r?.status==='confirmed'){r.uiRefreshStatus=ok?'refreshed':'refresh-pending';persist(r,storage)}}
export function atomicBatchOutcomes(record){try{const c=JSON.parse(record.context||'{}');if(c.batch?.atomic!==true||!Array.isArray(c.batch.items)||c.batch.items.length>20)return [];const outcome=record.status==='confirmed-outside-review'?'outside-reviewed-envelope':record.status==='confirmed'?'confirmed':record.status==='reverted'?'reverted':record.status==='wallet-rejected'?'wallet-rejected':record.status==='cancelled'?'cancelled':record.status==='replaced-different'?'replacement-differs':'pending-or-unknown';return c.batch.items.filter(i=>/^\d{1,78}$/.test(String(i.id))&&BigInt(i.id)<2n**256n).map(i=>({id:String(i.id),quantity:String(i.quantity),outcome,atomic:true}))}catch{return []}}
