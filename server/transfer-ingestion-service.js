import{randomUUID}from'node:crypto';import{ledgerAddress,ledgerBlock}from'../shared/transfer-ledger.js';
import{ingestTransferChunk}from'./transfer-ledger-ingestion.js';
export function validateTransferStreams(streams){if(!Array.isArray(streams)||streams.length<1||streams.length>10||new Set(streams.map(s=>s?.token)).size!==streams.length)throw Error('Set1–10 unique explicit Transfer streams');for(const s of streams){if(!s||Object.keys(s).sort().join(',')!=='startBlock,token')throw Error('Transfer stream must contain exactly token and startBlock');ledgerAddress(s.token);ledgerBlock(s.startBlock)}return streams}
export class TransferIngestionService{
 constructor({store,streams,scan=ingestTransferChunk,makeRpc,now=Date.now,leaseMs=120000}={}){
  validateTransferStreams(streams);if(typeof scan!=='function'||typeof makeRpc!=='function'||typeof now!=='function'||!Number.isSafeInteger(leaseMs)||leaseMs<60000||leaseMs>300000)throw Error('Invalid ingestion service configuration');
  this.store=store;this.streams=structuredClone(streams);this.scan=scan;this.makeRpc=makeRpc;this.now=now;this.leaseMs=leaseMs;this.owner=randomUUID();this.position=0;this.closed=false;this.running=false;this.touched=new Set();
  // Validate the entire set before creating any stream; immutable starts never silently change.
  for(const s of streams){const existing=store.status(s.token);if(existing&&existing.start_block!==s.startBlock)throw Error('Transfer stream start mismatch')}
  for(const s of streams)store.configure(s.token,s.startBlock);
 }
 heartbeat(token,status,code=null){const statuses=['published','receipts-staged','caught-up','reorg-recovered','blocked','stopped'];if(!statuses.includes(status))throw Error('Invalid ingestion heartbeat');this.store.db.prepare('INSERT INTO transfer_ledger_worker VALUES(?,?,?,?) ON CONFLICT(token) DO UPDATE SET status=excluded.status,code=excluded.code,checked_at=excluded.checked_at').run(token,status,code,this.now())}
 acquire(token){const now=this.now();this.store.db.prepare('INSERT INTO transfer_ledger_leases VALUES(?,?,?) ON CONFLICT(token) DO UPDATE SET owner=excluded.owner,expires_at=excluded.expires_at WHERE transfer_ledger_leases.expires_at<=? OR transfer_ledger_leases.owner=?').run(token,this.owner,now+this.leaseMs,now,this.owner);return this.store.db.prepare('SELECT owner FROM transfer_ledger_leases WHERE token=?').get(token)?.owner===this.owner}
 async cycle(){
  if(this.closed||this.running)throw Error('Transfer ingestion service is closed or busy');this.running=true;const stream=this.streams[this.position++%this.streams.length],token=stream.token;const prior=this.store.db.prepare('SELECT status,checked_at FROM transfer_ledger_worker WHERE token=?').get(token);if(prior?.status==='blocked'&&this.now()<prior.checked_at+120000){this.running=false;return{token,status:'cooling-down',retryAfterMs:prior.checked_at+120000-this.now(),publishedBlocks:0}}if(!this.acquire(token)){this.running=false;return{token,status:'leased-by-other-worker',publishedBlocks:0}};
  try{
   this.touched.add(token);const result=await this.scan({store:this.store,token,rpc:this.makeRpc()});
   const status=result.status==='agreed-block-published'?'published':result.status==='receipts-staged'?'receipts-staged':result.status==='caught-up-to-confirmation-target'?'caught-up':'reorg-recovered';this.heartbeat(token,status);return{token,...result};
  }catch(error){const code=/^TRANSFER_[A-Z_]{1,70}$/.test(error.code||error.message||'')?(error.code||error.message):'TRANSFER_INGESTION_UNAVAILABLE';this.heartbeat(token,'blocked',code);return{token,status:'blocked',code,publishedBlocks:0}}
  finally{this.running=false;this.store.db.prepare('DELETE FROM transfer_ledger_leases WHERE token=? AND owner=?').run(token,this.owner)}
 }
 close(){if(this.closed)return;if(this.running)throw Error('Wait for the active ingestion cycle before closing');this.closed=true;for(const s of this.streams){const lease=this.store.db.prepare('SELECT owner FROM transfer_ledger_leases WHERE token=?').get(s.token);if(this.touched.has(s.token)&&(!lease||lease.owner===this.owner)&&this.store.db.prepare('SELECT status FROM transfer_ledger_worker WHERE token=?').get(s.token)?.status!=='blocked')this.heartbeat(s.token,'stopped');this.store.db.prepare('DELETE FROM transfer_ledger_leases WHERE token=? AND owner=?').run(s.token,this.owner)}}
}
