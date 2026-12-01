import{transferCheckpoint,validateTransferObservation}from'../shared/transfer-observation.js';
import{DatabaseSync}from'node:sqlite';
import{mkdirSync,chmodSync}from'node:fs';
import{dirname,resolve}from'node:path';
import{ledgerAddress,ledgerBlock,ledgerHash,validateTransferBlock}from'../shared/transfer-ledger.js';
// Separate from the provider archive: no migration changes the assurance of existing swaps.
export class TransferLedgerStore{
 constructor(file=':memory:'){
  if(file!==':memory:'){file=resolve(file);mkdirSync(dirname(file),{recursive:true,mode:0o700})}
  this.db=new DatabaseSync(file);if(file!==':memory:')chmodSync(file,0o600);
  this.db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS transfer_ledger_streams(token TEXT PRIMARY KEY,start_block INTEGER NOT NULL,head INTEGER,head_hash TEXT,revision INTEGER NOT NULL DEFAULT 0,updated_at INTEGER);
   CREATE TABLE IF NOT EXISTS transfer_ledger_blocks(token TEXT,number INTEGER,hash TEXT,parent_hash TEXT,timestamp INTEGER,transaction_count INTEGER,PRIMARY KEY(token,number));
   CREATE TABLE IF NOT EXISTS transfer_ledger_events(token TEXT,block INTEGER,log_index INTEGER,body TEXT NOT NULL,PRIMARY KEY(token,block,log_index));
   CREATE TABLE IF NOT EXISTS transfer_ledger_assurance(token TEXT,number INTEGER,body TEXT NOT NULL,PRIMARY KEY(token,number));
   CREATE TABLE IF NOT EXISTS transfer_ledger_stages(token TEXT PRIMARY KEY,number INTEGER NOT NULL,hash TEXT NOT NULL,header TEXT NOT NULL,next_tx INTEGER NOT NULL,previous_log INTEGER NOT NULL,revision INTEGER NOT NULL,digest TEXT NOT NULL,agreement TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS transfer_ledger_stage_events(token TEXT,log_index INTEGER,body TEXT NOT NULL,PRIMARY KEY(token,log_index));
   CREATE TABLE IF NOT EXISTS transfer_ledger_leases(token TEXT PRIMARY KEY,owner TEXT NOT NULL,expires_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS transfer_ledger_worker(token TEXT PRIMARY KEY,status TEXT NOT NULL,code TEXT,checked_at INTEGER NOT NULL);`);
 }
 status(token){ledgerAddress(token);return this.db.prepare('SELECT * FROM transfer_ledger_streams WHERE token=?').get(token)||null}
 observation(token){
  ledgerAddress(token);this.db.exec('BEGIN');try{
   const status=this.status(token),worker=this.db.prepare('SELECT status,code,checked_at FROM transfer_ledger_worker WHERE token=?').get(token)||null,stage=this.db.prepare('SELECT number,next_tx,header,updated_at FROM transfer_ledger_stages WHERE token=?').get(token);
   const result=validateTransferObservation({schema:1,chainId:25,address:token,status,checkpoint:transferCheckpoint(token,status),ingestion:{worker,staging:stage?{block:stage.number,processedTransactions:stage.next_tx,totalTransactions:JSON.parse(stage.header).transactions.length,updatedAt:stage.updated_at,published:false}:null},completeWalletHistory:false,delivery:'coalesced-snapshot-invalidation'},token);
   this.db.exec('COMMIT');return result;
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 anchor(token,number){ledgerAddress(token);ledgerBlock(number);return this.db.prepare('SELECT * FROM transfer_ledger_blocks WHERE token=? AND number=?').get(token,number)||null}
 configure(token,startBlock){ledgerAddress(token);ledgerBlock(startBlock);const current=this.status(token);if(current){if(current.start_block!==startBlock)throw Error('Ledger start is immutable; use an explicitly separate rebuild database');return current}if(this.db.prepare('SELECT COUNT(*) n FROM transfer_ledger_streams').get().n>=100)throw Error('Transfer stream capacity');this.db.prepare('INSERT INTO transfer_ledger_streams(token,start_block) VALUES(?,?)').run(token,startBlock);return this.status(token)}
 commit(token,blocks,{expectedRevision,expectedStageRevision}={}){
  ledgerAddress(token);if(!Array.isArray(blocks)||blocks.length<1||blocks.length>8||!Number.isSafeInteger(expectedRevision))throw Error('Invalid transfer commit');
  for(const b of blocks)validateTransferBlock(b,token);
  this.db.exec('BEGIN IMMEDIATE');try{
   const s=this.status(token);if(!s||s.revision!==expectedRevision)throw Error('Transfer revision changed');
   if(expectedStageRevision!==undefined){const stage=this.db.prepare('SELECT * FROM transfer_ledger_stages WHERE token=?').get(token);if(!stage||stage.revision!==expectedStageRevision||blocks.length!==1||stage.number!==blocks[0].number||stage.hash!==blocks[0].hash||stage.next_tx!==blocks[0].transactionCount)throw Error('Staged publication revision/completeness mismatch')}
   let head=s.head,hash=s.head_hash;
   for(const b of blocks){if(b.number!==(head===null?s.start_block:head+1)||hash!==null&&b.parentHash!==hash)throw Error('Noncontiguous transfer checkpoint');head=b.number;hash=b.hash}
   const existing=this.db.prepare('SELECT COUNT(*) n FROM transfer_ledger_events WHERE token=?').get(token).n;
   if(existing+blocks.reduce((n,b)=>n+b.transfers.length,0)>1000000)throw Error('Transfer event capacity; checkpoint not advanced');
   const insertBlock=this.db.prepare('INSERT INTO transfer_ledger_blocks VALUES(?,?,?,?,?,?)'),insertEvent=this.db.prepare('INSERT INTO transfer_ledger_events VALUES(?,?,?,?)');
   for(const b of blocks){insertBlock.run(token,b.number,b.hash,b.parentHash,b.timestamp,b.transactionCount);for(const t of b.transfers)insertEvent.run(token,b.number,t.logIndex,JSON.stringify(t));if(b.agreement)this.db.prepare('INSERT INTO transfer_ledger_assurance VALUES(?,?,?)').run(token,b.number,JSON.stringify(b.agreement))}
   if(expectedStageRevision!==undefined){this.db.prepare('DELETE FROM transfer_ledger_stage_events WHERE token=?').run(token);this.db.prepare('DELETE FROM transfer_ledger_stages WHERE token=?').run(token)}
   this.db.prepare('UPDATE transfer_ledger_streams SET head=?,head_hash=?,revision=revision+1,updated_at=? WHERE token=?').run(head,hash,Date.now(),token);this.db.exec('COMMIT');return this.status(token);
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 rollback(token,{toBlock,expectedHash,expectedRevision}){
  ledgerAddress(token);ledgerBlock(toBlock);ledgerHash(expectedHash);this.db.exec('BEGIN IMMEDIATE');try{
   const s=this.status(token),a=this.anchor(token,toBlock);if(!s||s.revision!==expectedRevision||!a||a.hash!==expectedHash||toBlock>s.head)throw Error('Rollback anchor/revision mismatch');
   this.db.prepare('DELETE FROM transfer_ledger_events WHERE token=? AND block>?').run(token,toBlock);this.db.prepare('DELETE FROM transfer_ledger_assurance WHERE token=? AND number>?').run(token,toBlock);this.db.prepare('DELETE FROM transfer_ledger_stage_events WHERE token=?').run(token);this.db.prepare('DELETE FROM transfer_ledger_stages WHERE token=?').run(token);this.db.prepare('DELETE FROM transfer_ledger_blocks WHERE token=? AND number>?').run(token,toBlock);
   this.db.prepare('UPDATE transfer_ledger_streams SET head=?,head_hash=?,revision=revision+1,updated_at=? WHERE token=?').run(toBlock,expectedHash,Date.now(),token);this.db.exec('COMMIT');return this.status(token);
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 page(token,{beforeBlock=null,beforeLog=null,limit=100,expectedRevision=null}={}){
  ledgerAddress(token);if(!Number.isInteger(limit)||limit<1||limit>200||(beforeBlock===null)!==(beforeLog===null))throw Error('Invalid transfer page');
  const params=[token];let where='token=?';if(beforeBlock!==null){ledgerBlock(beforeBlock);ledgerBlock(beforeLog);where+=' AND (block<? OR (block=? AND log_index<?))';params.push(beforeBlock,beforeBlock,beforeLog)}
  // Same database snapshot for rows, status and count; never mix revisions during ingestion.
  this.db.exec('BEGIN');try{
   const state=this.status(token);if(beforeBlock!==null&&(!Number.isSafeInteger(expectedRevision)||expectedRevision!==state?.revision))throw Object.assign(Error('Transfer archive revision changed; refresh first page'),{status:409});const all=this.db.prepare(`SELECT body FROM transfer_ledger_events WHERE ${where} ORDER BY block DESC,log_index DESC LIMIT ?`).all(...params,limit+1),events=all.slice(0,limit).map(r=>JSON.parse(r.body)),last=events.at(-1);
   const totalBlocks=state?.head===null||!state?0:state.head-state.start_block+1,agreedBlocks=this.db.prepare('SELECT COUNT(*) n FROM transfer_ledger_assurance WHERE token=?').get(token).n,stage=this.db.prepare('SELECT number,next_tx,header,updated_at FROM transfer_ledger_stages WHERE token=?').get(token),worker=this.db.prepare('SELECT status,code,checked_at FROM transfer_ledger_worker WHERE token=?').get(token)||null;
   const result={schema:1,chainId:25,address:token,status:state,storedEvents:this.db.prepare('SELECT COUNT(*) n FROM transfer_ledger_events WHERE token=?').get(token).n,events,nextCursor:all.length>limit?`${last.block}:${last.logIndex}`:null,ingestion:{worker,staging:stage?{block:stage.number,processedTransactions:stage.next_tx,totalTransactions:JSON.parse(stage.header).transactions.length,updatedAt:stage.updated_at,published:false}:null},coverage:{agreedBlocks,totalBlocks,agreement:agreedBlocks>0&&agreedBlocks===totalBlocks?'all-published-blocks-compared':agreedBlocks>0?'mixed-historical-and-compared':'single-reader-or-legacy',fromBlock:state?.head===null?null:state?.start_block??null,toBlock:state?.head??null,completeWalletHistory:false,method:'all-transaction-receipts-in-contiguous-scanned-blocks',trust:'RPC-reported headers and receipts; recorded multi-endpoint comparison is scoped per block and is not cryptographic consensus or independent operator attestation'},notice:'ERC-20-shaped Transfer logs only in the configured scanned range. Does not prove token balance, deployment-origin completeness, native cashflows, swaps, cost basis or PnL. Reorg checks are point-in-time; consumers must invalidate cached cursors after revision changes.'};
   this.db.exec('COMMIT');return result;
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 close(){this.db.close()}
}
let singleton;
export function transferLedgerStore(){return singleton??=new TransferLedgerStore(process.env.TRANSFER_LEDGER_DB||'data/transfer-ledger.sqlite')}
