import{creatorAbortable,readCreatorJSON}from'../shared/creator-response.js';
import {validatePublicAPIOrigin} from './public-hosting.js';
// Deliberately never touches localStorage, sessionStorage, IndexedDB or cookies in split mode.
export function createCreatorTransport({origin='',fetcher=(...args)=>globalThis.fetch(...args),now=()=>Date.now(),deadlineMs=60000}={}){
 validatePublicAPIOrigin(origin);if(!Number.isSafeInteger(deadlineMs)||deadlineMs<1||deadlineMs>120000)throw Error('Invalid bounded creator deadline');let token='',expires=0,epoch=0;
 const clear=()=>{token='';expires=0;epoch++};
 async function request(path,{method='GET',body,signal,sessionEpoch,profile}={}){
  if(sessionEpoch!==undefined&&sessionEpoch!==epoch)throw Error('Sign-in was cancelled; sign in again');
  if(typeof path!=='string'||!/^\/[a-z0-9/?=&._%-]+$/i.test(path)||path.includes('..')||path.startsWith('//'))throw Error('Invalid creator route');
  if(token&&expires<=now())clear();
  const form=typeof FormData!=='undefined'&&body instanceof FormData;
  const headers=body!==undefined&&!form?{'Content-Type':'application/json'}:{};
  if(origin&&token)headers.Authorization='Bearer '+token;
  if(profile!==undefined){if(typeof profile!=='string'||!/^25:0x[a-f0-9]{40}$/.test(profile))throw Error('Invalid selected account profile');headers['X-Rift-Profile']=profile}
  const generation=epoch;
  const controller=new AbortController(),forwardAbort=()=>controller.abort(signal.reason||new DOMException('Aborted','AbortError'));if(signal?.aborted)forwardAbort();else signal?.addEventListener('abort',forwardAbort,{once:true});const timer=setTimeout(()=>controller.abort(Error('Creator request timed out. The server may already have processed it; inspect saved state before any explicit retry.')),deadlineMs);
  let response,data;try{response=await creatorAbortable(async()=>{const result=await fetcher(origin+'/api/v1'+path,{method,credentials:origin?'omit':'same-origin',redirect:'error',cache:'no-store',headers,body:body===undefined?undefined:form?body:JSON.stringify(body),signal:controller.signal});if(controller.signal.aborted){try{Promise.resolve(result.body?.cancel()).catch(()=>{})}catch{}throw controller.signal.reason}return result},controller.signal);data=await readCreatorJSON(response,{signal:controller.signal})}finally{clearTimeout(timer);signal?.removeEventListener('abort',forwardAbort)}
  if(!response.ok){if(response.status===401&&origin&&generation===epoch&&headers.Authorization&&headers.Authorization==='Bearer '+token)clear();throw Error(typeof data.error==='string'?data.error.slice(0,500):'Creator request failed');}
  if(origin&&path==='/auth/verify'){
   const until=Date.parse(data.expiresAt);
   if(generation!==epoch)throw Error('Sign-in was cancelled; sign in again');
   if(!/^[a-f0-9]{64}$/.test(data.sessionToken||'')||!Number.isFinite(until)||until<=now()||until>now()+3605000)throw Error('Invalid creator session response');
   token=data.sessionToken;expires=until;
  }
  if(path==='/auth/logout')clear();
  const {sessionToken:discarded,...safe}=data;return safe;
 }
 return {request,clear,currentEpoch:()=>epoch};
}
