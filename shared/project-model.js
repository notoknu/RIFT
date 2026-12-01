import {keccak256,toUtf8Bytes} from 'ethers';
import {safeLink} from './product-domain.js';
export const PROJECT_LIMIT=50,REVISION_LIMIT=100,PROJECT_BYTES=24576;
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const fields=(v,keys)=>{if(!plain(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error('Unsupported project fields')};
const text=(v,max,label)=>{if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))throw Error('Invalid '+label);return v.trim()};
export function canonicalJSON(value){
 const visit=(v,depth=0)=>{if(depth>12)throw Error('Project nesting exceeds limit');if(v===null||typeof v==='boolean'||typeof v==='string')return v;if(typeof v==='number'){if(!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER)throw Error('Project numeric value exceeds safe JSON range; use decimal strings for financial units');return v}if(Array.isArray(v)){if(v.length>1000)throw Error('Project array exceeds limit');return v.map(x=>visit(x,depth+1))}if(!plain(v))throw Error('Unsupported project value');const out={};for(const key of Object.keys(v).sort()){if(/private.?key|seed.?phrase|mnemonic|password|jwt|api.?key|secret|^__proto__$|^constructor$|^prototype$/i.test(key))throw Error('Secrets or unsafe keys must not be saved in projects');out[key]=visit(v[key],depth+1)}return out};
 return JSON.stringify(visit(value));
}
export function normalizeProjectDocument(value){
 fields(value,['schema','chainId','kind','title','summary','website','notes','configuration']);
 if(value.schema!==1||value.chainId!==25||!['nft-collection','fungible-token'].includes(value.kind))throw Error('Unsupported project kind, chain or schema');
 const title=text(value.title,80,'project title');if(!title)throw Error('Project title required');
 const doc={schema:1,chainId:25,kind:value.kind,title,summary:text(value.summary||'',1000,'summary'),website:safeLink(value.website||''),notes:text(value.notes||'',4000,'private notes'),configuration:value.configuration??null};
 if(['nft-collection','fungible-token'].includes(doc.configuration?.kind)&&doc.configuration.kind!==doc.kind)throw Error('Configuration kind does not match project asset kind');
 const serialized=canonicalJSON(doc);if(new TextEncoder().encode(serialized).length>PROJECT_BYTES)throw Error('Project document exceeds 24 KiB');return JSON.parse(serialized);
}
export function projectDigest(doc){return keccak256(toUtf8Bytes(canonicalJSON(normalizeProjectDocument(doc))))}
export function publicProjectDocument(document){const d=normalizeProjectDocument(document);return {schema:1,chainId:25,kind:d.kind,title:d.title,summary:d.summary,website:d.website};}
export function publicProjectDigest(document){return keccak256(toUtf8Bytes(canonicalJSON(publicProjectDocument(document))))}
export function normalizeProjectUpdate(value){
 fields(value,['text']);const body=text(value.text,2000,'update');if(body.length<10)throw Error('Update requires 10–2000 characters');return body;
}
export const PROJECT_ROUTE_DEFINITIONS=Object.freeze([
 [/^\/api\/v1\/workspace\/project-follows$/,['GET','PUT']],
 [/^\/api\/v1\/workspace\/project-follows\/[a-f0-9]{64}$/,['DELETE']],
 [/^\/api\/v1\/workspace\/project-inbox$/,['GET']],
 [/^\/api\/v1\/workspace\/project-inbox\/[a-f0-9]{64}\/read$/,['PUT']],
 [/^\/api\/v1\/projects$/,['GET']],
 [/^\/api\/v1\/projects\/[a-f0-9]{64}$/,['GET']],
 [/^\/api\/v1\/projects\/[a-f0-9]{64}\/updates$/,['GET']],
 [/^\/api\/v1\/workspace\/projects$/,['GET','POST']],
 [/^\/api\/v1\/workspace\/projects\/[a-f0-9]{64}$/,['GET','PATCH','DELETE']],
 [/^\/api\/v1\/workspace\/projects\/[a-f0-9]{64}\/publication$/,['PUT']],
 [/^\/api\/v1\/workspace\/projects\/[a-f0-9]{64}\/revisions$/,['GET']],
 [/^\/api\/v1\/workspace\/projects\/[a-f0-9]{64}\/revisions\/[1-9][0-9]{0,2}$/,['GET']],
 [/^\/api\/v1\/workspace\/projects\/[a-f0-9]{64}\/export$/,['GET']],
 [/^\/api\/v1\/workspace\/projects\/[a-f0-9]{64}\/updates$/,['GET','POST']]
].map(([pattern,methods])=>Object.freeze({pattern:pattern.source,methods:Object.freeze(methods)})));
export function projectRoute(path,method){const found=PROJECT_ROUTE_DEFINITIONS.find(r=>new RegExp(r.pattern).test(path));return {owned:!!found,allowed:!!found?.methods.includes(method)}}

export function projectUpdateDigest(text){return keccak256(toUtf8Bytes(normalizeProjectUpdate({text})))}
