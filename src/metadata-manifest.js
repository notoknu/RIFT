import{metadataSelection,localFileBytes,parseMetadataBytes,metadataYield,assertMetadataActive,METADATA_LIMITS}from'./local-metadata-pack.js';
import{validateIPFS}from'./metadata.js';
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
const safeArtName=name=>typeof name==='string'&&name.length<=120&&/^[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g|webp|gif|svg|avif)$/i.test(name)&&!name.includes('..');
export async function metadataManifest(files,supply,{crypto=globalThis.crypto,signal,onProgress,yieldTask,artworkFiles=null,imageDirectory=''}={}){
 const selection=metadataSelection(files,supply);if(!crypto?.subtle)throw Error('Secure SHA-256 is unavailable in this browser');assertMetadataActive(signal);
 const sha=async bytes=>{assertMetadataActive(signal);const value=hex(await crypto.subtle.digest('SHA-256',bytes));assertMetadataActive(signal);return value};
 const hashObject=value=>sha(new TextEncoder().encode(JSON.stringify(value)));
 const paired=artworkFiles!==null,refs=[],rows=[];
 if(paired){if(!Array.isArray(artworkFiles)||!artworkFiles.length||artworkFiles.length>supply+2)throw Error('Select the artwork files referenced by token and collection images');validateIPFS(imageDirectory,{directory:true});if(imageDirectory.length>1000||/[\s%?#\\]/.test(imageDirectory))throw Error('Pairing requires an unescaped IPFS image directory')}
 let unpairedAnimations=0;
 for(const file of selection.files){
  // Parse and fingerprint the SAME byte snapshot; never re-read file.text() for validation.
  const bytes=await localFileBytes(file,{limit:METADATA_LIMITS.fileBytes,signal}),meta=parseMetadataBytes(bytes,file.name);
  rows.push({name:file.name,bytes:bytes.byteLength,sha256:await sha(bytes)});
  if(meta.animation_url)unpairedAnimations++;
  if(paired)for(const field of file.name==='contract.json'?['image','banner_image']:['image']){if(!meta[field])continue;const uri=meta[field];if(!uri.startsWith(imageDirectory))throw Error(file.name+' '+field+' is outside the selected image directory');const name=uri.slice(imageDirectory.length);if(!safeArtName(name))throw Error('Artwork pairing requires flat, unescaped safe image filenames');refs.push({metadataFile:file.name,field,artworkFile:name})}
  onProgress?.({phase:'metadata',processed:rows.length,total:selection.files.length});await metadataYield(rows.length,{signal,yieldTask});
 }
 const report={version:1,supply,files:rows,totalBytes:selection.bytes,manifestSha256:await hashObject(rows),scope:'Local exact-byte metadata manifest only. This hash is NOT an IPFS CID. Public retrieval, image bytes, ownership, rights and durable pinning are not verified.'};
 if(!paired)return report;
 const wanted=new Set(refs.map(r=>r.artworkFile)),names=new Set(),art=[];let totalBytes=0;
 for(const file of artworkFiles){if(!safeArtName(file?.name)||names.has(file.name))throw Error('Invalid or duplicate artwork filename');names.add(file.name);if(!wanted.has(file.name))throw Error('Selected artwork is not referenced by metadata: '+file.name);if(!Number.isSafeInteger(file.size)||file.size<1||file.size>METADATA_LIMITS.artFileBytes||(totalBytes+=file.size)>METADATA_LIMITS.artBatchBytes)throw Error('Artwork exceeds the 8 MiB/file or 128 MiB batch safety limit')}
 for(const name of wanted)if(!names.has(name))throw Error('Missing referenced artwork: '+name);
 for(const file of [...artworkFiles].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
  const bytes=await localFileBytes(file,{limit:METADATA_LIMITS.artFileBytes,signal});art.push({name:file.name,bytes:bytes.byteLength,sha256:await sha(bytes)});onProgress?.({phase:'artwork',processed:art.length,total:artworkFiles.length});await metadataYield(art.length,{signal,yieldTask});
 }
 const hashes=new Map(art.map(f=>[f.name,f.sha256]));const links=refs.map(r=>({...r,artworkSha256:hashes.get(r.artworkFile)}));
 report.pairing={version:1,imageDirectory,files:art,totalBytes,links,unpairedAnimations,duplicateByteFiles:art.length-new Set(art.map(r=>r.sha256)).size,scope:'Local image and collection-banner reference pairing and exact byte hashes only. Artwork is not decoded or rendered. Animation/external links, remote IPFS bytes, MIME safety, visual uniqueness, rights, retrieval and retention are NOT verified.'};
 report.lineageSha256=await hashObject({supply,metadataManifestSha256:report.manifestSha256,pairing:report.pairing});report.scope='Local exact-byte metadata and selected-image pairing lineage. Neither SHA-256 commitment is an IPFS CID, remote content proof, pin receipt or launch approval.';assertMetadataActive(signal);return report;
}
