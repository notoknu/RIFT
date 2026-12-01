import{metadataSelection,localFileBytes,parseMetadataBytes,metadataYield,METADATA_LIMITS}from'./local-metadata-pack.js';
export function estimateIPFS({count,imageBytes,brandingFiles=3}){
 if(!Number.isSafeInteger(count)||count<1||!Number.isFinite(imageBytes)||imageBytes<0)throw Error('Invalid storage estimate');
 const logicalFiles=count*2+brandingFiles;
 return {logicalFiles,imageBytes,within500LogicalFiles:logicalFiles<=500,within1GBImages:imageBytes<=1_000_000_000,note:'Planning estimate only. Provider folder/DAG accounting, JSON/branding bytes, requests and bandwidth require account verification. No automatic upload or permanent-free guarantee.'};
}
export async function validateMetadataDirectory(files,supply,{signal,onProgress,yieldTask}={}){
 const selection=metadataSelection(files,supply);let processed=0;
 for(const file of selection.files){const bytes=await localFileBytes(file,{limit:METADATA_LIMITS.fileBytes,signal,allowText:true});parseMetadataBytes(bytes,file.name);processed++;onProgress?.({phase:'metadata',processed,total:selection.files.length});await metadataYield(processed,{signal,yieldTask})}
 return{files:selection.files.length,bytes:selection.bytes,note:'Local metadata structure validated. This does not prove public pinning, remote byte availability or the final directory CID. Verify those separately before deployment.'};
}
