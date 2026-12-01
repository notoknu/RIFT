import{sha256,toUtf8Bytes}from'ethers';
import{assetAddress,assetKey,METRIC_DEFINITIONS}from'./product-domain.js';
const fail=(code,message,status=400)=>Object.assign(Error(message),{code,status});
export function directoryQuery(params){
 const known=['q','sort','kind','cursor','limit'];for(const key of params.keys())if(!known.includes(key)||params.getAll(key).length!==1)throw fail('QUERY','Invalid query parameter');
 const q=(params.get('q')||'').trim();if(q.length>120)throw fail('QUERY','Search query too long');
 const sort=params.get('sort')||'name',kind=params.get('kind')||'nft-collection',limit=Number(params.get('limit')||12);
 if(!['name','weekly-rank','all-time-rank'].includes(sort)||!['all','nft-collection','fungible-token'].includes(kind)||!Number.isInteger(limit)||limit<1||limit>48)throw fail('QUERY','Invalid explorer filters');
 const cursor=params.get('cursor')||'';if(cursor.length>200||cursor&&!/^\d+\.[a-f0-9]{24}$/.test(cursor))throw fail('CURSOR','Invalid cursor');
 return {q,sort,kind,limit,cursor};
}
export function buildProductDirectory(data,params=new URLSearchParams()){
 const query=directoryQuery(params);if(!data||!Array.isArray(data.collections)||data.collections.length>5000)throw fail('DIRECTORY_UNAVAILABLE','Directory snapshot unavailable',503);
 const unique=new Map();for(const c of data.collections){let address;try{address=assetAddress(c.address)}catch{continue}if(unique.has(address))continue;unique.set(address,{key:assetKey({address,kind:'nft-collection'}),kind:'nft-collection',chainId:25,address,name:String(c.name||address).slice(0,160),symbol:typeof c.symbol==='string'?c.symbol.slice(0,32):'',standard:['ERC-721','ERC-1155'].includes(c.standard)?c.standard:'Not supplied',weeklyRank:Number.isSafeInteger(c.weeklyRank)&&c.weeklyRank>0?c.weeklyRank:null,allTimeRank:Number.isSafeInteger(c.allTimeRank)&&c.allTimeRank>0?c.allTimeRank:null});}
 const all=[...unique.values()];let rows=query.kind==='fungible-token'?[]:all.filter(c=>(c.name+' '+c.symbol+' '+c.address).toLowerCase().includes(query.q.toLowerCase()));
 const compare=(a,b)=>a.name.localeCompare(b.name,'en')||a.address.localeCompare(b.address);
 rows.sort(query.sort==='name'?compare:(a,b)=>{const key=query.sort==='weekly-rank'?'weeklyRank':'allTimeRank';return (a[key]??Number.MAX_SAFE_INTEGER)-(b[key]??Number.MAX_SAFE_INTEGER)||compare(a,b)});
 const fingerprint=sha256(toUtf8Bytes(JSON.stringify({rows,query:{...query,cursor:undefined},updatedAt:data.updatedAt||null,stale:data.stale===true}))).slice(2,26);
 let offset=0;if(query.cursor){if(query.cursor.length>200||!/^\d+\.[a-f0-9]{24}$/.test(query.cursor))throw fail('CURSOR','Invalid cursor');const [n,digest]=query.cursor.split('.');offset=Number(n);if(digest!==fingerprint)throw fail('SNAPSHOT_CHANGED','Directory changed; refresh the first page',409);if(!Number.isSafeInteger(offset)||offset<0||offset>=rows.length||offset%query.limit)throw fail('CURSOR','Invalid cursor position')}
 const end=offset+query.limit;
 return {schema:1,chainId:25,assets:rows.slice(offset,end),total:rows.length,nextCursor:end<rows.length?`${end}.${fingerprint}`:null,metrics:{directory:all.length,rankedWeekly:all.filter(c=>c.weeklyRank!==null).length},definitions:METRIC_DEFINITIONS,observation:{status:data.stale?'stale':typeof data.updatedAt==='string'&&Number.isFinite(Date.parse(data.updatedAt))?'fresh':'unavailable',observedAt:data.updatedAt||null,source:typeof data.source==='string'?data.source.slice(0,240):'Selected collection directory',coverage:typeof data.coverage==='string'?data.coverage.slice(0,1200):'Directory snapshot only; not complete network or RIFT launch coverage'},unsupported:query.kind==='fungible-token'?'Fungible-token registry is not configured':null};
}
