import{localFileBytes,assertMetadataActive}from'./local-metadata-pack.js';
import{metadataManifest}from'./metadata-manifest.js';
function canonical(value,depth=0,budget={left:500000}){
 if(--budget.left<0||depth>10)throw Error('Recovery manifest structure exceeds limit');
 if(value===null||typeof value==='boolean')return value;
 if(typeof value==='string'){if(value.length>4096)throw Error('Recovery manifest text exceeds limit');return value}
 if(typeof value==='number'){if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid recovery manifest number');return value}
 if(Array.isArray(value)){if(value.length>100002)throw Error('Recovery manifest array exceeds limit');return value.map(v=>canonical(v,depth+1,budget))}
 if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error('Invalid recovery manifest value');
 const keys=Object.keys(value).sort();if(keys.length>24||keys.some(k=>['__proto__','prototype','constructor'].includes(k)))throw Error('Invalid recovery manifest fields');
 const result=Object.create(null);for(const key of keys)result[key]=canonical(value[key],depth+1,budget);return result;
}
function header(saved){if(!saved||saved.version!==1||!Number.isInteger(saved.supply)||saved.supply<1||saved.supply>100000||!Array.isArray(saved.files)||!/^[a-f0-9]{64}$/.test(saved.manifestSha256||''))throw Error('Unsupported metadata recovery manifest')}
export async function readMetadataRecoveryFile(file,{signal}={}){
 const bytes=await localFileBytes(file,{limit:8*1024*1024,signal});let saved;try{saved=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw Error('Recovery manifest is not valid UTF-8 JSON')}
 header(saved);canonical(saved);assertMetadataActive(signal);return saved;
}
export function compareMetadataRecovery(saved,current){
 header(saved);header(current);if(JSON.stringify(canonical(saved))!==JSON.stringify(canonical(current)))throw Error('Selected local files or pairing do not match the saved metadata manifest');
 return{version:1,status:'local-files-match-saved-manifest',metadataManifestSha256:current.manifestSha256,lineageSha256:current.lineageSha256||null,metadataFiles:current.files.length,artworkFiles:current.pairing?.files.length||0,authenticityVerified:false,remoteVerified:false,scope:'Fresh local file-byte and pairing comparison with a supplied saved report. The report itself is unsigned; this is not authenticity, remote IPFS availability, retention or launch approval.'};
}
export async function verifyMetadataRecovery(saved,files,supply,options={}){const current=await metadataManifest(files,supply,options);assertMetadataActive(options.signal);return{current,comparison:compareMetadataRecovery(saved,current)}}
