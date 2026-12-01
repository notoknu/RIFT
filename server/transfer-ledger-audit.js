import{validateTransferBlock,ledgerAddress,ledgerHash}from'../shared/transfer-ledger.js';
const need=(v,message)=>{if(!v)throw Error(message)};
/** Local structural recovery audit only. Does not refresh chain/provider trust. */
export function auditTransferDatabase(db){
 db.exec('BEGIN');try{
  const streams=db.prepare('SELECT * FROM transfer_ledger_streams ORDER BY token').all();need(streams.length<=100,'Transfer audit stream capacity');
  const blockCount=db.prepare('SELECT COUNT(*) n FROM transfer_ledger_blocks').get().n,eventCount=db.prepare('SELECT COUNT(*) n FROM transfer_ledger_events').get().n;
  need(blockCount<=200000&&eventCount<=1000000,'Transfer audit capacity requires separate bounded review');
  for(const [table,condition]of[
   ['transfer_ledger_blocks','NOT EXISTS(SELECT 1 FROM transfer_ledger_streams s WHERE s.token=t.token)'],
   ['transfer_ledger_events','NOT EXISTS(SELECT 1 FROM transfer_ledger_blocks b WHERE b.token=t.token AND b.number=t.block)'],
   ['transfer_ledger_assurance','NOT EXISTS(SELECT 1 FROM transfer_ledger_blocks b WHERE b.token=t.token AND b.number=t.number)'],
   ['transfer_ledger_stage_events','NOT EXISTS(SELECT 1 FROM transfer_ledger_stages s WHERE s.token=t.token)'],
   ['transfer_ledger_stages','NOT EXISTS(SELECT 1 FROM transfer_ledger_streams s WHERE s.token=t.token)'],
  ])need(db.prepare(`SELECT COUNT(*) n FROM ${table} t WHERE ${condition}`).get().n===0,'Transfer audit orphaned rows');
  let compared=0,staged=0;
  for(const s of streams){
   ledgerAddress(s.token);need(Number.isSafeInteger(s.start_block)&&s.start_block>=0&&Number.isSafeInteger(s.revision)&&s.revision>=0,'Invalid recovery stream');let previousHash=null,next=s.start_block,count=0;
   for(const b of db.prepare('SELECT * FROM transfer_ledger_blocks WHERE token=? ORDER BY number').iterate(s.token)){
    need(b.number===next&&(previousHash===null||b.parent_hash===previousHash),'Transfer recovery block gap/parent mismatch');
    const events=db.prepare('SELECT log_index,body FROM transfer_ledger_events WHERE token=? AND block=? ORDER BY log_index').all(s.token,b.number).map(r=>{const e=JSON.parse(r.body);need(e.logIndex===r.log_index,'Transfer recovery event key mismatch');return e}),record=db.prepare('SELECT body FROM transfer_ledger_assurance WHERE token=? AND number=?').get(s.token,b.number),agreement=record?JSON.parse(record.body):undefined;
    validateTransferBlock({chainId:25,number:b.number,hash:b.hash,parentHash:b.parent_hash,timestamp:b.timestamp,transactionCount:b.transaction_count,transfers:events,...(agreement?{agreement}:{})},s.token);if(agreement)compared++;previousHash=b.hash;next++;count++;
   }
   need(count===0?s.head===null&&s.head_hash===null:s.head===next-1&&s.head_hash===previousHash,'Transfer recovery head mismatch');
   const stage=db.prepare('SELECT * FROM transfer_ledger_stages WHERE token=?').get(s.token);
   if(stage){
    staged++;const h=JSON.parse(stage.header),a=JSON.parse(stage.agreement),events=db.prepare('SELECT log_index,body FROM transfer_ledger_stage_events WHERE token=? ORDER BY log_index').all(s.token).map(r=>{const e=JSON.parse(r.body);need(e.logIndex===r.log_index,'Stage event key mismatch');return e});
    need(stage.number===next&&h.number===next&&stage.hash===h.hash&&h.ledgerRevision===s.revision&&(previousHash===null||h.parentHash===previousHash),'Transfer recovery stage anchor mismatch');
    need(Array.isArray(h.transactions)&&h.transactions.length<=8192&&new Set(h.transactions).size===h.transactions.length,'Transfer recovery stage transaction enumeration');for(const hash of h.transactions)ledgerHash(hash);
    need(Number.isSafeInteger(stage.next_tx)&&stage.next_tx>=0&&stage.next_tx<=h.transactions.length&&Number.isSafeInteger(stage.previous_log)&&stage.previous_log>=-1&&Number.isSafeInteger(stage.revision)&&stage.revision>=0&&/^[a-f\d]{64}$/.test(stage.digest),'Transfer recovery stage cursor mismatch');
    validateTransferBlock({chainId:25,number:h.number,hash:h.hash,parentHash:h.parentHash,timestamp:h.timestamp,transactionCount:h.transactions.length,transfers:events,agreement:{...a,receiptsDigest:stage.digest}},s.token);
    need(events.every(e=>e.transactionIndex<stage.next_tx&&e.transactionHash===h.transactions[e.transactionIndex]&&e.logIndex<=stage.previous_log),'Transfer recovery staged event cursor mismatch');
   }
  }
  db.exec('COMMIT');return{status:'local-structure-valid',streams:streams.length,blocks:blockCount,events:eventCount,comparedBlocks:compared,stagedBlocks:staged,chainTrustRefreshed:false,notice:'Local continuity/shape/anchor audit only. Stored endpoint agreement is historical evidence, not fresh chain or cryptographic verification.'};
 }catch(e){db.exec('ROLLBACK');throw e}
}
