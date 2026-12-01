import{weightedCombinationOrder,weightedCombinationOrderAsync}from'./weighted-edition.js';
import {keccak256,toUtf8Bytes} from 'ethers';
const COLOR=/^#[\da-f]{6}$/i;
const SHAPES={rect:['x','y','width','height','rx'],circle:['cx','cy','r'],ellipse:['cx','cy','rx','ry'],line:['x1','y1','x2','y2'],polygon:['points'],path:['d']};
function text(value,max=80){if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x1f]/.test(value))throw Error('Invalid recipe text');return value}
const known=(value,keys)=>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw Error('Weighted rarity and unknown recipe fields are unsupported')};
export function validateRecipe(recipe){
 known(recipe,['version','size','seed','layers']);
 if(!recipe||![1,2].includes(recipe.version)||!Number.isInteger(recipe.size)||recipe.size<16||recipe.size>2048||!Array.isArray(recipe.layers)||!recipe.layers.length||recipe.layers.length>8)throw Error('Use recipe v1 or v2, size 16–2048 and 1–8 layers');text(recipe.seed,128);
 const names=new Set();let combinations=1n;
 for(const layer of recipe.layers){known(layer,['name','variants']);text(layer.name);if(names.has(layer.name))throw Error('Duplicate layer name');names.add(layer.name);if(!Array.isArray(layer.variants)||!layer.variants.length||layer.variants.length>16)throw Error('Use 1–16 variants per layer');combinations*=BigInt(layer.variants.length);const variants=new Set();
  for(const variant of layer.variants){known(variant,recipe.version===2?['name','shapes','weight']:['name','shapes']);if(recipe.version===2&&(!Number.isInteger(variant.weight)||variant.weight<1||variant.weight>1000))throw Error('Variant weight must be an integer1–1000');text(variant.name);if(variants.has(variant.name))throw Error('Duplicate variant name');variants.add(variant.name);if(!Array.isArray(variant.shapes)||variant.shapes.length>32)throw Error('Maximum 32 shapes per variant');
   for(const shape of variant.shapes){const attributes=SHAPES[shape.type];if(!attributes)throw Error('Unsupported shape');if(Object.keys(shape).some(k=>!['type','fill','stroke','strokeWidth','opacity',...attributes].includes(k)))throw Error('Unknown shape property');
    for(const key of ['fill','stroke'])if(shape[key]!==undefined&&shape[key]!=='none'&&!COLOR.test(shape[key]))throw Error('Use six-digit hex colors or none');
    for(const [key,value] of Object.entries(shape)){if(['type','fill','stroke'].includes(key))continue;
     if(key==='d'){if(typeof value!=='string'||value.length>2000||!/^\s*[Mm][MmZzLlHhVvCcSsQqTtAaEe\d\s.,+\-]*$/.test(value))throw Error('Invalid path data')}
     else if(key==='points'){if(typeof value!=='string'||value.length>2000||!/^[-+\d\s.,]+$/.test(value))throw Error('Invalid polygon points')}
     else if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>8192||['width','height','r','rx','ry','strokeWidth'].includes(key)&&value<0||key==='opacity'&&(value<0||value>1))throw Error('Invalid shape number');
    }
   }
  }
 }
 if(recipe.version===2&&combinations>65536n)throw Error('Weighted recipe exceeds65536combination safety bound');
 return {combinations};
}
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const gcd=(a,b)=>{while(b){const t=b;b=a%b;a=t}return a};
/** A seeded bijection over mixed-radix combinations: unique recipes without retry loops. */
function* artSequence(recipe,supply,codes){
 const {combinations}=validateRecipe(recipe);if(!Number.isInteger(supply)||supply<1||supply>2000||BigInt(supply)>combinations)throw Error('Supply must be 1–2000 and no larger than available trait combinations');
 if(recipe.version===2&&!codes)codes=weightedCombinationOrder(recipe,supply);
 const seed=BigInt(keccak256(toUtf8Bytes(recipe.seed)));let a=(seed>>128n)%combinations||1n;while(gcd(a,combinations)!==1n)a++;const b=seed%combinations;
 let bytes=0;
 for(let i=0;i<supply;i++){let code=codes?codes[i]:(a*BigInt(i)+b)%combinations;const attributes=[],shapes=[];
  for(const layer of recipe.layers){const variant=layer.variants[Number(code%BigInt(layer.variants.length))];code/=BigInt(layer.variants.length);attributes.push({trait_type:layer.name,value:variant.name});
   for(const shape of variant.shapes){const attrs=Object.entries(shape).filter(([k])=>k!=='type').map(([k,v])=>`${k==='strokeWidth'?'stroke-width':k}="${escape(v)}"`).join(' ');shapes.push(`<${shape.type} ${attrs}/>`)}
  }
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${recipe.size} ${recipe.size}" width="${recipe.size}" height="${recipe.size}">${shapes.join('')}</svg>`;bytes+=toUtf8Bytes(svg).length;if(bytes>32*1024*1024)throw Error('Artwork export exceeds 32 MiB safety limit');yield {id:i+1,svg,attributes,contentHash:keccak256(toUtf8Bytes(svg))};
 }
}
export function generateArt(recipe,supply){return [...artSequence(structuredClone(recipe),supply)]}

export function assertArtActive(signal){if(signal?.aborted)throw Object.assign(Error('Artwork job cancelled'),{name:'AbortError'})}
export async function generateArtAsync(recipe,supply,{signal,onProgress,yieldTask=()=>new Promise(r=>setTimeout(r,0)),chunkSize=8}={}){
 if(!Number.isInteger(chunkSize)||chunkSize<1||chunkSize>32)throw Error('Invalid artwork chunk size');assertArtActive(signal);
 const snapshot=structuredClone(recipe);validateRecipe(snapshot);const codes=snapshot.version===2?await weightedCombinationOrderAsync(snapshot,supply,{signal,onProgress,yieldTask}):undefined,sequence=artSequence(snapshot,supply,codes),items=[];let bytes=0;
 await yieldTask();assertArtActive(signal);
 for(const item of sequence){assertArtActive(signal);items.push(item);bytes+=toUtf8Bytes(item.svg).length;onProgress?.({phase:'generation',processed:items.length,total:supply,bytes});assertArtActive(signal);if(items.length%chunkSize===0){await yieldTask();assertArtActive(signal)}}
 assertArtActive(signal);return items;
}
export function summarizeArt(items){
 const hashes=new Set(),traits=new Map();let totalBytes=0;
 for(const item of items){hashes.add(item.contentHash);totalBytes+=toUtf8Bytes(item.svg).length;for(const a of item.attributes){let values=traits.get(a.trait_type);if(!values){values=new Map();traits.set(a.trait_type,values)}values.set(a.value,(values.get(a.value)||0)+1)}}
 return{count:items.length,totalBytes,uniqueByteImages:hashes.size,duplicateByteImages:items.length-hashes.size,traits:[...traits].map(([trait,values])=>({trait,values:[...values].map(([value,count])=>({value,count}))})),scope:'Observed counts in this deterministic generated edition, not mint-time randomness, weighted rarity, market value or visual uniqueness. Equal SVG bytes are detected; visually equivalent different markup is not.'};
}
export const STARTER_RECIPE={version:1,size:320,seed:'change-this-original-art-seed',layers:[
 {name:'Background',variants:[{name:'Midnight',shapes:[{type:'rect',x:0,y:0,width:320,height:320,fill:'#101522'}]},{name:'Plum',shapes:[{type:'rect',x:0,y:0,width:320,height:320,fill:'#302044'}]},{name:'Ocean',shapes:[{type:'rect',x:0,y:0,width:320,height:320,fill:'#12394a'}]}]},
 {name:'Core',variants:[{name:'Lime',shapes:[{type:'polygon',points:'160,45 265,105 265,225 160,285 55,225 55,105',fill:'#b8f665'}]},{name:'Ice',shapes:[{type:'circle',cx:160,cy:165,r:110,fill:'#38bdf8'}]},{name:'Rose',shapes:[{type:'rect',x:55,y:55,width:210,height:220,rx:55,fill:'#fb7185'}]}]},
 {name:'Eyes',variants:[{name:'Focused',shapes:[{type:'rect',x:90,y:125,width:45,height:24,fill:'#101522'},{type:'rect',x:185,y:125,width:45,height:24,fill:'#101522'}]},{name:'Awake',shapes:[{type:'circle',cx:110,cy:140,r:22,fill:'#101522'},{type:'circle',cx:210,cy:140,r:22,fill:'#101522'}]},{name:'Visor',shapes:[{type:'rect',x:80,y:115,width:160,height:48,rx:15,fill:'#101522'},{type:'line',x1:95,y1:130,x2:175,y2:130,stroke:'#ffffff',strokeWidth:4}]}]},
 {name:'Emblem',variants:[{name:'Bolt',shapes:[{type:'polygon',points:'165,185 140,220 158,220 150,250 183,207 165,207',fill:'#101522'}]},{name:'Ring',shapes:[{type:'circle',cx:160,cy:215,r:22,fill:'none',stroke:'#101522',strokeWidth:10}]}]}
]};
