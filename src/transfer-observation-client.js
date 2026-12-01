import{ledgerAddress}from'../shared/transfer-ledger.js';
import{validateTransferObservation}from'../shared/transfer-observation.js';
export async function readTransferObservation(address,{signal,etag=null,fetcher=fetch}={}){
 ledgerAddress(address);const abort=new AbortController(),cancel=()=>abort.abort();if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});const timeout=setTimeout(cancel,8000);
 try{
  const response=await fetcher('/api/v1/product/transfer-observation/'+address,{method:'GET',headers:etag?{'If-None-Match':etag}:undefined,credentials:'omit',cache:'no-store',signal:abort.signal});
  if(response.status===304){if(!etag||response.headers.get('etag')!==etag)throw Error('Invalid conditional Transfer response');return{unchanged:true,etag}}
  if(!response.ok){const raw=response.headers.get('retry-after'),seconds=/^\d{1,6}$/.test(raw||'')?Number(raw):null,date=raw?Date.parse(raw):NaN;const delay=seconds!==null?seconds*1000:Number.isFinite(date)?date-Date.now():0;throw Object.assign(Error('Transfer updates unavailable'),{status:response.status,retryAfterMs:Math.max(0,Math.min(300000,delay))})}
  const reader=response.body?.getReader();if(!reader)throw Error('Transfer observation body missing');let bytes=0,text='';const decoder=new TextDecoder();try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>16384)throw Error('Transfer observation exceeds limit');text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{await reader.cancel().catch(()=>{})}
  const value=validateTransferObservation(JSON.parse(text),address),next=response.headers.get('etag');if(!/^"[a-f0-9]{64}"$/.test(next||''))throw Error('Transfer observation validator missing');return{unchanged:false,etag:next,value};
 }finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel)}
}
// Shared per page/token; conditional snapshots are not a lossless event transport.
export function createTransferObservationHub({read=readTransferObservation,setTimer=setTimeout,clearTimer=clearTimeout,random=Math.random,available=()=>true,maxTokens=4}={}){
 const entries=new Map();let paused=false;
 function emit(e){for(const listener of [...e.listeners]){try{listener({value:e.value?structuredClone(e.value):null,error:e.error,paused:paused||!available()})}catch{ /* one view cannot interrupt other subscribers */ }}}
 function schedule(e,delay){if(entries.get(e.address)!==e||paused||!available()||e.timer!==null||e.controller)return;e.timer=setTimer(()=>{e.timer=null;void poll(e)},delay)}
 async function poll(e){if(entries.get(e.address)!==e||paused||!available())return;const controller=new AbortController();e.controller=controller;let delay=10000+Math.floor(random()*1000);
  try{const result=await read(e.address,{signal:controller.signal,etag:e.etag});if(controller.signal.aborted||entries.get(e.address)!==e)return;if(result.unchanged&&!e.value)throw Error('Conditional response without saved observation');if(!result.unchanged){e.value=validateTransferObservation(result.value,e.address);e.etag=result.etag}e.error='';e.failures=0;emit(e)}
  catch(error){if(controller.signal.aborted||entries.get(e.address)!==e)return;e.error='Updates unavailable; the last snapshot may be stale.';e.failures=Math.min(5,e.failures+1);delay=Math.max(Math.min(300000,Math.max(10000,Number(error.retryAfterMs)||0)),Math.min(120000,10000*2**e.failures)+Math.floor(random()*1000));emit(e)}
  finally{if(e.controller===controller)e.controller=null;schedule(e,delay)}
 }
 return{
  subscribe(address,listener){ledgerAddress(address);if(typeof listener!=='function')throw Error('Update listener required');let e=entries.get(address);if(!e){if(entries.size>=maxTokens)throw Error('Live Transfer update capacity reached');e={address,listeners:new Set(),timer:null,controller:null,value:null,etag:null,error:'',failures:0};entries.set(address,e)}e.listeners.add(listener);emit(e);schedule(e,0);let closed=false;return()=>{if(closed)return;closed=true;e.listeners.delete(listener);if(!e.listeners.size){entries.delete(address);if(e.timer!==null)clearTimer(e.timer);e.controller?.abort()}}},
  refreshAvailability(){paused=!available();for(const e of entries.values()){if(paused){if(e.timer!==null){clearTimer(e.timer);e.timer=null}e.controller?.abort()}else schedule(e,0);emit(e)}},
  close(){for(const e of entries.values()){if(e.timer!==null)clearTimer(e.timer);e.controller?.abort()}entries.clear()},
  size(){return entries.size}
 };
}
let shared;
export function subscribeTransferObservation(address,listener){
 if(!shared)shared=createTransferObservationHub({available:()=>typeof document==='undefined'||document.visibilityState!=='hidden'&&globalThis.navigator?.onLine!==false});
 const update=()=>shared.refreshAvailability();if(shared.size()===0){globalThis.addEventListener?.('online',update);globalThis.addEventListener?.('offline',update);globalThis.document?.addEventListener('visibilitychange',update);shared._cleanup=()=>{globalThis.removeEventListener?.('online',update);globalThis.removeEventListener?.('offline',update);globalThis.document?.removeEventListener('visibilitychange',update)}}
 let stop;try{stop=shared.subscribe(address,listener)}catch(e){if(!shared.size())shared._cleanup?.();throw e}return()=>{stop();if(!shared.size())shared._cleanup?.()};
}
