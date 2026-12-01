import{validateIPFS,validateTraits}from'./metadata.js';
export const METADATA_LIMITS=Object.freeze({fileBytes:524288,batchBytes:16*1024*1024,artFileBytes:8*1024*1024,artBatchBytes:128*1024*1024});
export function assertMetadataActive(signal){if(signal?.aborted)throw Object.assign(Error('Local metadata check cancelled'),{name:'AbortError'})}
export function metadataSelection(files,supply){
 if(!Number.isInteger(supply)||supply<1||supply>100000)throw Error('Invalid supply');
 if(!Array.isArray(files)||files.length!==supply+1)throw Error('Select exactly 1.json through '+supply+'.json plus contract.json');
 const seen=new Set();let total=0;
 for(const file of files){const name=file?.name;if(typeof name!=='string'||name.length>32||name!=='contract.json'&&(!/^[1-9]\d*\.json$/.test(name)||Number(name.slice(0,-5))>supply))throw Error('Invalid token filename '+String(name).slice(0,40));if(seen.has(name))throw Error('Duplicate file '+name);seen.add(name);if(!Number.isSafeInteger(file.size)||file.size<1||file.size>METADATA_LIMITS.fileBytes||(total+=file.size)>METADATA_LIMITS.batchBytes)throw Error('Metadata validation exceeds the 512 KiB/file or 16 MiB batch safety limit')}
 if(!seen.has('contract.json'))throw Error('Missing contract.json');
 return{files:[...files].sort((a,b)=>a.name==='contract.json'?1:b.name==='contract.json'?-1:Number(a.name.slice(0,-5))-Number(b.name.slice(0,-5))),bytes:total};
}
export async function localFileBytes(file,{limit,signal,allowText=false}={}){
 assertMetadataActive(signal);if(!Number.isSafeInteger(file?.size)||file.size<1||file.size>limit)throw Error('Local file size outside safety limit');
 let bytes;if(typeof file.arrayBuffer==='function'){const buffer=await file.arrayBuffer();if(!(buffer instanceof ArrayBuffer))throw Error('Local file must return exact bytes');bytes=new Uint8Array(buffer)}else if(allowText&&typeof file.text==='function')bytes=new TextEncoder().encode(await file.text());else throw Error('Exact-byte file reader unavailable');
 assertMetadataActive(signal);if(bytes.byteLength!==file.size||bytes.byteLength>limit)throw Error('Local file size changed or does not match its exact bytes');return bytes;
}
export function parseMetadataBytes(bytes,name){
 if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)throw Error('Metadata must be UTF-8 JSON without a byte-order mark');
 let meta;try{meta=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw Error('Invalid UTF-8 JSON in '+name)}
 if(!meta||typeof meta!=='object'||Array.isArray(meta))throw Error('Invalid metadata '+name);
 if(typeof meta.name!=='string'||!meta.name.trim())throw Error(name==='contract.json'?'contract.json requires a name':'Missing name in '+name);
 validateIPFS(meta.image);if(name==='contract.json'){if(meta.banner_image)validateIPFS(meta.banner_image)}else{if(meta.animation_url)validateIPFS(meta.animation_url);if(meta.attributes!==undefined)validateTraits(meta.attributes)}
 return meta;
}
export async function metadataYield(index,{signal,yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){assertMetadataActive(signal);if(index%16===0){await yieldTask();assertMetadataActive(signal)}}
