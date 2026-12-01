import{publicIpfsGatewayURLs}from'../shared/public-ipfs-gateways.js';
import{assertMetadataActive}from'./local-metadata-pack.js';
import{productRequest}from'./product-client.js';
export function metadataReadbackTargets(report,directory){
 if(!report||report.version!==1||!Array.isArray(report.files)||report.files.length!==report.supply+1||typeof directory!=='string'||!directory.endsWith('/'))throw Error('Checked report and exact metadata IPFS directory required');publicIpfsGatewayURLs(directory,{env:{}});
 const rows=[...report.files.map(f=>({...f,uri:directory+f.name,kind:'metadata'})),...(report.pairing?.files||[]).map(f=>({...f,uri:report.pairing.imageDirectory+f.name,kind:'artwork'}))];
 for(const row of rows){if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(row.name)||row.name.includes('..')||!Number.isInteger(row.bytes)||row.bytes<1||row.bytes>8*1024*1024||!/^[a-f0-9]{64}$/.test(row.sha256))throw Error('Invalid checked file row');publicIpfsGatewayURLs(row.uri,{env:{}})}return rows;
}
export function validateReadbackResult(j,target){
 if(j?.schema!==1||j.chainId!==25||j.expected?.uri!==target.uri||j.expected.bytes!==target.bytes||j.expected.sha256!==target.sha256||j.cidDagVerified!==false||j.independentOperatorsVerified!==false||j.retentionVerified!==false||!Number.isFinite(Date.parse(j.observedAt))||!Array.isArray(j.observations)||j.observations.length!==2)throw Error('Invalid byte readback identity or scope');
 const seen=new Set();for(const o of j.observations){let u;try{u=new URL(o.gateway)}catch{throw Error('Invalid readback gateway')}if(u.protocol!=='https:'||u.port&&u.port!=='443'||u.origin!==o.gateway||u.username||u.password||seen.has(o.gateway)||!['matches','mismatch','unavailable'].includes(o.status))throw Error('Invalid readback gateway');seen.add(o.gateway);if(o.status==='unavailable'){if(o.bytes!==null||o.sha256!==null)throw Error('Invalid unavailable readback')}else{if(!Number.isInteger(o.bytes)||o.bytes<0||o.bytes>8*1024*1024||!/^[a-f0-9]{64}$/.test(o.sha256))throw Error('Invalid readback bytes');if((o.status==='matches')!==(o.bytes===target.bytes&&o.sha256===target.sha256))throw Error('Inconsistent readback match')}}
 if(j.matched!==j.observations.every(o=>o.status==='matches'))throw Error('Inconsistent readback verdict');return j;
}
export async function readMetadataBatch({report,directory,start=0,limit=8,signal,onProgress,read=productRequest}={}){
 const targets=metadataReadbackTargets(report,directory);if(!Number.isInteger(start)||start<0||start>=targets.length||!Number.isInteger(limit)||limit<1||limit>8)throw Error('Invalid readback batch boundary');const end=Math.min(targets.length,start+limit),results=[];
 for(let i=start;i<end;i++){assertMetadataActive(signal);const t=targets[i],query=new URLSearchParams({uri:t.uri,bytes:String(t.bytes),sha256:t.sha256}),j=validateReadbackResult(await read('ipfs-readback?'+query,{signal}),t);assertMetadataActive(signal);results.push({index:i,name:t.name,kind:t.kind,...j});onProgress?.({processed:i-start+1,total:end-start})}
 assertMetadataActive(signal);return{start,end,total:targets.length,next:end<targets.length?end:null,results,allMatchedInBatch:results.every(r=>r.matched),scope:'Only these explicitly checked raw file paths at their recorded times. No CID-DAG, independent-operator, future availability, retention, rights or safety certification.'};
}
