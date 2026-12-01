import{DatabaseSync}from'node:sqlite';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
import{snapshot,restore,integrity}from'./database-snapshot.js';import{auditTransferDatabase}from'../server/transfer-ledger-audit.js';
export function auditTransferSnapshot(file){integrity(file);const db=new DatabaseSync(file,{readOnly:true});try{return auditTransferDatabase(db)}finally{db.close()}}
export async function backupTransferLedger(source,target){const manifest=await snapshot(source,target);return{manifest,audit:auditTransferSnapshot(target),activated:false}}
export async function restoreTransferLedger(source,target,{stopped=false}={}){
 // A checksum-valid SQLite file is not necessarily a structurally valid Transfer ledger.
 // Audit source before publishing; generic restore pins and verifies exact source bytes again.
 auditTransferSnapshot(source);const result=await restore(source,target,{stopped});
 let db;try{
  const audit=auditTransferSnapshot(target);db=new DatabaseSync(target);db.exec("BEGIN IMMEDIATE;DELETE FROM transfer_ledger_leases;UPDATE transfer_ledger_worker SET status='stopped',code=NULL;COMMIT;");
  return{...result,audit,activated:false,chainTrustRefreshed:false,notice:'Fresh stopped candidate only. Restored worker leases were cleared and heartbeat states marked stopped. Start the reviewed read-only worker to recheck chain anchors before use; no automatic application cutover.'};
 }finally{db?.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const [mode,source,target,ack]=process.argv.slice(2);if(!source||!['audit','backup','restore'].includes(mode)||mode!=='audit'&&!target||mode==='restore'&&ack!=='--services-stopped'||process.argv.length>(mode==='audit'?4:mode==='backup'?5:6))throw Error('Usage: transfer-recovery.js audit DB | backup SOURCE FRESH_TARGET | restore SNAPSHOT FRESH_TARGET --services-stopped');console.log(JSON.stringify(mode==='audit'?auditTransferSnapshot(source):mode==='backup'?await backupTransferLedger(source,target):await restoreTransferLedger(source,target,{stopped:true}),null,2))}
