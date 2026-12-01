import {thumbnailDimensions} from '../shared/thumbnail-policy.js';
import {workspaceAccount} from './device-workspace.js';
import {validateTokenDraft,draftRevision} from '../shared/product-domain.js';
export function tokenDraftKey(wallet=''){return 'rift:token-identity:v1:'+workspaceAccount(wallet)}
export function tokenDraftBundle(document,wallet=''){
 const draft=validateTokenDraft(document);return {format:'rift-token-identity',schema:1,chainId:25,profile:workspaceAccount(wallet),revision:draftRevision(draft),document:draft,notice:'Local preparation only. No deployment, economics, artwork bytes, cloud account, contract or signing authority included.'};
}
export function readTokenBundle(value,wallet=''){
 if(!value||value.format!=='rift-token-identity'||value.schema!==1||value.chainId!==25||value.profile!==workspaceAccount(wallet))throw Error('Token identity format or selected profile mismatch');
 const draft=validateTokenDraft(value.document);if(value.revision!==draftRevision(draft))throw Error('Token identity integrity mismatch');return draft;
}
export function saveTokenDraft(document,wallet='',storage=globalThis.localStorage){const bundle=tokenDraftBundle(document,wallet);storage.setItem(tokenDraftKey(wallet),JSON.stringify(bundle));return bundle}
export function loadTokenDraft(wallet='',storage=globalThis.localStorage){const raw=storage.getItem(tokenDraftKey(wallet));if(raw===null)return null;if(raw.length>16384)throw Error('Saved identity exceeds limit');return readTokenBundle(JSON.parse(raw),wallet)}
export async function productRequest(path,{signal,body}={}){
 const controller=new AbortController(),abort=()=>controller.abort();if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,18000);
 try{
 const response=await fetch('/api/v1/product/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,credentials:'omit',signal:controller.signal,cache:'no-store'});
 // Bound streaming reads, including responses without Content-Length.
 const reader=response.body?.getReader();let text='',bytes=0;const decoder=new TextDecoder();
 if(!reader)throw Error('Product API response missing');
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>1048576)throw Error('Product API response exceeds limit');text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{await reader.cancel().catch(()=>{})}
 let j;try{j=JSON.parse(text)}catch{throw Error('Product API returned invalid JSON')}
 if(!response.ok)throw Object.assign(Error(j.error||'Product service unavailable'),{code:j.code,status:response.status});
 if(j.schema!==1||j.chainId!==25)throw Error('Unsupported product API schema');return j;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
export async function validateThumbnail(file){
 if(!file||file.size<1||file.size>500*1024||!['image/png','image/jpeg'].includes(file.type))throw Error('Thumbnail must be PNG/JPEG up to 500 KiB');
 thumbnailDimensions(new Uint8Array(await file.arrayBuffer()),file.type);
 const bitmap=await createImageBitmap(file);try{if(bitmap.width>2048||bitmap.height>2048||bitmap.width<1||bitmap.height<1)throw Error('Thumbnail must be at most 2048 × 2048 pixels');return {width:bitmap.width,height:bitmap.height}}finally{bitmap.close()}
}
