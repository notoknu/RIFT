import{createHash}from'node:crypto';
import{publicIpfsGatewayURLs}from'../shared/public-ipfs-gateways.js';
import{safeFetch}from'./safe-fetch.js';
export function validateByteReadback(params){
 if(!(params instanceof URLSearchParams)||[...params.keys()].length!==3||['uri','bytes','sha256'].some(k=>params.getAll(k).length!==1))throw Object.assign(Error('Exactly uri, bytes and sha256 are required'),{status:400});
 const uri=params.get('uri'),raw=params.get('bytes'),sha256=params.get('sha256');if(!uri||uri.length>1024||!/^ipfs:\/\//.test(uri)||!/^[1-9]\d{0,7}$/.test(raw||'')||Number(raw)>8*1024*1024||!/^[a-f0-9]{64}$/.test(sha256||''))throw Object.assign(Error('Invalid byte readback request'),{status:400});
 try{publicIpfsGatewayURLs(uri,{env:{}})}catch{throw Object.assign(Error('Invalid IPFS reference'),{status:400})}return{uri,bytes:Number(raw),sha256};
}
export function createIpfsByteReadback({fetcher=safeFetch,env=process.env,now=Date.now,budget=null}={}){
 let active=0,start=0,used=0;
 return async function read(params,{signal}={}){
  const expected=validateByteReadback(params);let urls;try{urls=publicIpfsGatewayURLs(expected.uri,{env}).slice(0,2)}catch{throw Object.assign(Error('Readback gateway configuration unavailable'),{status:503})}if(urls.length!==2)throw Object.assign(Error('Two distinct configured gateway origins required'),{status:503});
  if(signal?.aborted)throw Object.assign(Error('Readback cancelled'),{name:'AbortError'});const time=now();if(time-start>=60000){start=time;used=0}if(active>=2||used>=8)throw Object.assign(Error('Readback budget reached; retry later'),{status:429,retryAfter:60});active++;used++;const deadline=time+12000,observations=[];
  let lease=null;try{if(budget)lease=await budget.acquire();for(const url of urls){if(signal?.aborted)throw Object.assign(Error('Readback cancelled'),{name:'AbortError'});const gateway=new URL(url).origin;try{const remaining=deadline-now();if(remaining<=0)throw Error('Deadline');const r=await fetcher(url,{maxBytes:Math.min(8*1024*1024,expected.bytes+1),timeout:Math.min(6000,remaining),redirects:0});if(!Buffer.isBuffer(r.bytes)||r.bytes.length>Math.min(8*1024*1024,expected.bytes+1))throw Error('Invalid bounded bytes');const sha256=createHash('sha256').update(r.bytes).digest('hex');observations.push({gateway,status:r.bytes.length===expected.bytes&&sha256===expected.sha256?'matches':'mismatch',bytes:r.bytes.length,sha256})}catch{observations.push({gateway,status:'unavailable',bytes:null,sha256:null})}}
   if(signal?.aborted)throw Object.assign(Error('Readback cancelled'),{name:'AbortError'});
   return{schema:1,chainId:25,expected,observations,matched:observations.every(o=>o.status==='matches'),observedAt:new Date(now()).toISOString(),cidDagVerified:false,independentOperatorsVerified:false,retentionVerified:false,scope:'Point-in-time exact raw-byte comparison through two configured distinct HTTPS gateway origins. No redirects or content rendering. Matching responses do not prove IPFS DAG linkage, independent operators, future availability, replication/retention, safety, authenticity or rights.'};
  }finally{try{if(lease!==null)await budget.release(lease)}finally{active--}}
 };
}
