import{WEIGHTED_EDITION_SCOPE}from'./weighted-edition.js';
import{Zip,ZipPassThrough,strToU8}from'fflate';
import{assertArtActive,summarizeArt,validateRecipe}from'./generative-art.js';
import{buildTokenMetadata,validateIPFS}from'./metadata.js';
export async function generativeBundle({kind,recipe,items,name='Collection',description='',imageDirectory='',signal,onProgress,yieldTask=()=>new Promise(r=>setTimeout(r,0))}={}){
 assertArtActive(signal);validateRecipe(recipe);if(!['art','metadata'].includes(kind)||!Array.isArray(items)||items.length<1||items.length>2000)throw Error('Invalid generative export');if(kind==='metadata')validateIPFS(imageDirectory,{directory:true});
 const chunks=[];let size=0,done=false;const zip=new Zip((error,data,final)=>{if(error)throw error;size+=data.length;if(size>40*1024*1024)throw Error('Generated ZIP exceeds 40 MiB safety limit');chunks.push(data);done=final});
 function add(path,bytes){assertArtActive(signal);const entry=new ZipPassThrough(path);entry.mtime=new Date(2020,0,1,0,0,0);zip.add(entry);entry.push(bytes,true)}
 try{
  if(kind==='art'){add('recipe.json',strToU8(JSON.stringify(recipe,null,2)));add('art-manifest.json',strToU8(JSON.stringify({version:2,selectionAlgorithm:recipe.version===2?'weighted-unique-combinations-v2':'affine-unique-combinations-v1',selectionScope:recipe.version===2?WEIGHTED_EDITION_SCOPE:'Deterministic unweighted unique combinations; not mint-time randomness.',hashAlgorithm:'keccak256-utf8-svg',summary:summarizeArt(items),items:items.map(({id,attributes,contentHash})=>({id,attributes,contentHash}))},null,2)))}
  for(let index=0;index<items.length;index++){
   const item=items[index];if(item.id!==index+1||typeof item.svg!=='string')throw Error('Invalid generated edition order');
   if(kind==='art')add('images/'+item.id+'.svg',strToU8(item.svg));else add('metadata/'+item.id+'.json',strToU8(JSON.stringify(buildTokenMetadata({id:item.id,file:item.id+'.svg',imageDirectory,name,description,override:{attributes:item.attributes}}),null,2)));
   onProgress?.({phase:'export',processed:index+1,total:items.length,bytes:size});if((index+1)%8===0){await yieldTask();assertArtActive(signal)}
  }
  if(kind==='metadata')add('metadata/contract.json',strToU8(JSON.stringify({name,description,image:imageDirectory+'1.svg'})));
  add('README.txt',strToU8('Local deterministic export only. No upload/pin/rights/remote availability approval. Keep artwork, recipe and metadata backed up. Pin the images directory first, then metadata separately. SVG support varies. Exact-byte duplicates are not visual-equivalence analysis. ZIP is stored without compression to avoid blocking compression work.'));
  assertArtActive(signal);zip.end();if(!done)throw Error('Generated ZIP did not finish');const out=new Uint8Array(size);let offset=0;for(const part of chunks){out.set(part,offset);offset+=part.length}assertArtActive(signal);return out;
 }catch(error){zip.terminate();throw error}
}
