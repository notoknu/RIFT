import{ledgerAddress,validateTransferBlock}from'../shared/transfer-ledger.js';
import{transferDigest}from'./transfer-agreement-rpc.js';
export class TransferStageRepository{
 constructor(store){this.store=store;this.db=store.db}
 get(token){ledgerAddress(token);const r=this.db.prepare('SELECT * FROM transfer_ledger_stages WHERE token=?').get(token);return r?{...r,header:JSON.parse(r.header),agreement:JSON.parse(r.agreement)}:null}
 begin(token,header,agreement,{expectedRevision}){
  ledgerAddress(token);validateTransferBlock({chainId:25,number:header.number,hash:header.hash,parentHash:header.parentHash,timestamp:header.timestamp,transactionCount:header.transactions.length,transfers:[],agreement:{...agreement,receiptsDigest:transferDigest([])}},token);
  if(!Array.isArray(header.transactions)||header.transactions.length>8192||new Set(header.transactions).size!==header.transactions.length)throw Error('Invalid staged transaction enumeration');
  this.db.exec('BEGIN IMMEDIATE');try{
   const s=this.store.status(token);if(!s||s.revision!==expectedRevision||header.number!==(s.head===null?s.start_block:s.head+1)||s.head_hash!==null&&header.parentHash!==s.head_hash)throw Error('Staging anchor/revision mismatch');
   if(this.get(token))throw Error('A transfer stage already exists');
   const now=Date.now();this.db.prepare('INSERT INTO transfer_ledger_stages VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(token,header.number,header.hash,JSON.stringify({...header,ledgerRevision:s.revision}),0,-1,0,transferDigest([]),JSON.stringify(agreement),now,now);this.db.exec('COMMIT');return this.get(token);
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 append(token,{expectedRevision,nextTransaction,previousLog,transfers,receiptsDigest}){
  ledgerAddress(token);if(!Number.isSafeInteger(nextTransaction)||!Number.isSafeInteger(previousLog)||previousLog< -1||!/^[a-f\d]{64}$/.test(receiptsDigest||''))throw Error('Invalid receipt stage progress');
  this.db.exec('BEGIN IMMEDIATE');try{
   const stage=this.get(token);if(!stage||stage.revision!==expectedRevision||nextTransaction<=stage.next_tx||nextTransaction>stage.header.transactions.length||previousLog<stage.previous_log)throw Error('Staged receipt revision/progress mismatch');
   validateTransferBlock({chainId:25,number:stage.number,hash:stage.hash,parentHash:stage.header.parentHash,timestamp:stage.header.timestamp,transactionCount:stage.header.transactions.length,transfers},token);
   if(transfers.some(t=>t.transactionIndex<stage.next_tx||t.transactionIndex>=nextTransaction||t.logIndex<=stage.previous_log||t.logIndex>previousLog))throw Error('Staged receipt position mismatch');
   if(this.db.prepare('SELECT COUNT(*) n FROM transfer_ledger_stage_events WHERE token=?').get(token).n+transfers.length>10000)throw Error('Staged Transfer capacity; no publication');
   const insert=this.db.prepare('INSERT INTO transfer_ledger_stage_events VALUES(?,?,?)');for(const t of transfers)insert.run(token,t.logIndex,JSON.stringify(t));
   this.db.prepare('UPDATE transfer_ledger_stages SET next_tx=?,previous_log=?,revision=revision+1,digest=?,updated_at=? WHERE token=?').run(nextTransaction,previousLog,receiptsDigest,Date.now(),token);this.db.exec('COMMIT');return this.get(token);
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 discard(token,{expectedRevision}){ledgerAddress(token);this.db.exec('BEGIN IMMEDIATE');try{const s=this.get(token);if(!s||s.revision!==expectedRevision)throw Error('Stage discard revision changed');this.db.prepare('DELETE FROM transfer_ledger_stage_events WHERE token=?').run(token);this.db.prepare('DELETE FROM transfer_ledger_stages WHERE token=?').run(token);this.db.exec('COMMIT');return{discarded:true,publishedStateUnchanged:true}}catch(e){this.db.exec('ROLLBACK');throw e}}
 finalize(token,{expectedRevision,expectedLedgerRevision}){
  const s=this.get(token);if(!s||s.revision!==expectedRevision||s.next_tx!==s.header.transactions.length||s.header.ledgerRevision!==expectedLedgerRevision)throw Error('Incomplete/stale staged block');
  const transfers=this.db.prepare('SELECT body FROM transfer_ledger_stage_events WHERE token=? ORDER BY log_index').all(token).map(r=>JSON.parse(r.body));
  return this.store.commit(token,[{chainId:25,number:s.number,hash:s.hash,parentHash:s.header.parentHash,timestamp:s.header.timestamp,transactionCount:s.header.transactions.length,transfers,agreement:{...s.agreement,receiptsDigest:s.digest}}],{expectedRevision:expectedLedgerRevision,expectedStageRevision:expectedRevision});
 }
}
