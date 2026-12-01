import{open,lstat,unlink}from'node:fs/promises';import{randomUUID}from'node:crypto';
// Crash leftovers are deliberately not broken. Caller must supply a private canonical directory.
export async function acquirePrivateFileLock(path){
 const handle=await open(path,'wx',0o600);let owned,closed=false;
 try{await handle.writeFile(JSON.stringify({version:1,owner:randomUUID(),pid:process.pid,createdAt:new Date().toISOString()})+'\n');await handle.sync();owned=await handle.stat()}catch(e){const original=await handle.stat().catch(()=>null);await handle.close();const current=await lstat(path).catch(()=>null);if(original&&current?.ino===original.ino&&current.dev===original.dev&&!current.isSymbolicLink())await unlink(path);throw e}
 async function assertOwned(){if(closed)throw Error('Replication lock already released');const current=await lstat(path);if(!current.isFile()||current.isSymbolicLink()||current.nlink!==1||(current.mode&0o077)!==0||current.dev!==owned.dev||current.ino!==owned.ino||current.size!==owned.size||current.mtimeMs!==owned.mtimeMs||current.ctimeMs!==owned.ctimeMs)throw Error('Replication lock ownership changed')}
 async function release(){if(closed)return;closed=true;try{await handle.close()}finally{const current=await lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e});if(current?.isFile()&&!current.isSymbolicLink()&&current.nlink===1&&current.dev===owned.dev&&current.ino===owned.ino&&current.size===owned.size&&current.mtimeMs===owned.mtimeMs&&current.ctimeMs===owned.ctimeMs)await unlink(path)}}
 return{assertOwned,release};
}
