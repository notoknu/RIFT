// Public, wallet-independent product contracts. Financial values remain integer strings.
import {isAddress,keccak256,toUtf8Bytes} from 'ethers';
export const PRODUCT_SCHEMA=1;
export const CRO_CEILING=10n**18n;
export function uint(value,{positive=false}={}){
 if(typeof value!=='string'||!/^\d{1,78}$/.test(value)||BigInt(value)>=2n**256n||(positive&&BigInt(value)===0n))throw Error('Expected uint256 integer string');
 return BigInt(value).toString();
}
export function assetAddress(value){if(typeof value!=='string'||!isAddress(value)||BigInt(value)===0n)throw Error('Invalid asset address');return value.toLowerCase()}
export function assetKey({chainId=25,address,kind}){if(chainId!==25||!['nft-collection','fungible-token'].includes(kind))throw Error('Unsupported asset identity');return `${chainId}:${kind}:${assetAddress(address)}`}
export function safeLink(value=''){
 if(typeof value!=='string'||value.length>512)throw Error('Link exceeds 512 characters');
 if(!value.trim())return '';
 let u;try{u=new URL(value.trim())}catch{throw Error('Use a full HTTPS link')}
 if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||!u.hostname.includes('.')||/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.)/i.test(u.hostname)||/^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname)||u.hostname.endsWith('.local'))throw Error('Use a public HTTPS link without credentials');
 return u.href;
}
export function validateTokenDraft(value){
 if(!value||value.schema!==1||value.kind!=='fungible-token'||value.chainId!==25)throw Error('Unsupported token draft format');
 const text=(v,max,label)=>{if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))throw Error(`Invalid ${label}`);return v.trim()};
 const name=text(value.name,32,'name'),symbol=text(value.symbol,10,'symbol').toUpperCase();
 if(symbol&&!/^[A-Z0-9]+$/.test(symbol))throw Error('Symbol uses letters and numbers only');
 const links={};for(const k of ['website','x','telegram','youtube'])links[k]=safeLink(value.links?.[k]||'');
 return {schema:1,kind:'fungible-token',chainId:25,name,symbol,description:text(value.description||'',500,'description'),links};
}
export const emptyTokenDraft=()=>({schema:1,kind:'fungible-token',chainId:25,name:'',symbol:'',description:'',links:{}});
export function draftRevision(value){return keccak256(toUtf8Bytes(JSON.stringify(validateTokenDraft(value))))}
export function costSummary({feeWei=null,purchaseWei='0',approvalGasWei='0',maxGasWei=null}={}){
 const parts={feeWei,purchaseWei,approvalGasWei,maxGasWei};for(const v of Object.values(parts))if(v!==null)uint(v);
 const ready=Object.values(parts).every(v=>v!==null),totalWei=ready?Object.values(parts).reduce((sum,v)=>sum+BigInt(v),0n).toString():null;
 return {...parts,totalWei,ready,withinCeiling:ready&&BigInt(totalWei)<=CRO_CEILING,executionEnabled:false,reason:!ready?'Fee or bounded gas unavailable':BigInt(totalWei)>CRO_CEILING?'Exceeds standing 1 CRO ceiling':'Cost estimate only; reviewed release required'};
}
export function typedProgress(value){
 if(!value||!['nft-mint','curve-sale','migration'].includes(value.kind))throw Error('Unsupported progress model');
 if(value.kind==='migration')return {kind:'migration',stage:String(value.stage||'unknown').slice(0,80),basisPoints:null,label:'Migration status is not mint or curve progress'};
 const nft=value.kind==='nft-mint',numerator=uint(nft?value.mintedRaw:value.soldRaw),denominator=uint(nft?value.maxSupplyRaw:value.saleAllocationRaw,{positive:true});
 if(BigInt(numerator)>BigInt(denominator))throw Error('Inconsistent progress observation');
 const basisPoints=Number(BigInt(numerator)*10000n/BigInt(denominator));
 return {kind:value.kind,numerator,denominator,basisPoints,label:nft?'NFT supply minted':'Bonding-curve allocation sold',croToGraduateRaw:nft?null:value.croToGraduateRaw==null?null:uint(value.croToGraduateRaw),executionEnabled:false};
}
export const LIFECYCLES=Object.freeze({
 'nft-collection':{'draft':['validated'],'validated':['deployment-submitted','draft'],'deployment-submitted':['deployed','failed','unknown'],'unknown':['deployed','failed'],'failed':['draft'],'deployed':['mint-live','mint-scheduled'],'mint-scheduled':['mint-live','ended'],'mint-live':['sold-out','ended'],'sold-out':[],'ended':[]},
 'fungible-token':{'preparation':['reviewed'],'reviewed':['creation-submitted','preparation'],'creation-submitted':['curve-active','failed','unknown'],'unknown':['curve-active','failed'],'failed':['preparation'],'curve-active':['graduation-pending'],'graduation-pending':['dex-active','recovering'],'recovering':['graduation-pending','dex-active'],'dex-active':[]}
});
export function transitionLifecycle({kind,state,next,event}){
 if(!LIFECYCLES[kind]?.[state]?.includes(next))throw Error('Invalid lifecycle transition');
 if(['deployed','curve-active','dex-active'].includes(next)){
  if(event?.chainId!==25||!/^0x[\da-f]{64}$/i.test(event.transactionHash||'')||!/^0x[\da-f]{64}$/i.test(event.blockHash||'')||!Number.isSafeInteger(event.blockNumber)||event.blockNumber<0||!Number.isSafeInteger(event.logIndex)||event.logIndex<0||event.confirmed!==true)throw Error('Confirmed chain event required');
  if(next==='dex-active'&&event.poolVerified!==true)throw Error('Verified initialized pool required');
 }
 return {kind,state:next,event:event||null};
}
export function normalizeQuote(value,{provider,request,now=Date.now(),ttlMs=30000}={}){
 if(!['obsidian','wolfswap','vvs'].includes(provider)||request?.chainId!==25||!Number.isSafeInteger(now)||!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>60000)throw Error('Invalid quote context');
 const input=uint(request.amountRaw,{positive:true}),output=uint(value.outputRaw,{positive:true});
 const from=request.from==='CRO'?'CRO':assetAddress(request.from),to=assetAddress(request.to);
 if(from===to)throw Error('Identical quote assets');
 if(!Number.isInteger(request.slippageBps)||request.slippageBps<1||request.slippageBps>500)throw Error('Slippage must be 1–500 basis points');
 if(value.inputRaw!==input||value.chainId!==25||value.outputAddress?.toLowerCase()!==to||value.feesIncluded!==true)throw Error('Quote does not bind request/net fees');
 const minimumRaw=(BigInt(output)*BigInt(10000-request.slippageBps)/10000n).toString();
 if(minimumRaw==='0')throw Error('Minimum output rounds to zero');
 const normalized={schema:1,provider,chainId:25,from,to,inputRaw:input,outputRaw:output,minimumRaw,createdAt:now,expiresAt:now+ttlMs,feesIncluded:true,executionEnabled:false,blockNumber:Number.isSafeInteger(value.blockNumber)&&value.blockNumber>=0?value.blockNumber:null};
 return {...normalized,quoteId:keccak256(toUtf8Bytes(JSON.stringify(normalized)))};
}
export const METRIC_DEFINITIONS=Object.freeze({
 directory:{label:'Collections loaded',definition:'Number of collections in this selected directory snapshot, not total Cronos collections or RIFT launches.'},
 rankedWeekly:{label:'With weekly rank',definition:'Collections with a source-reported weekly rank in this snapshot. Not a complete trading-universe count.'},
 saved:{label:'Saved collections',definition:'Addresses saved in this browser/profile. A saved address is not a security endorsement.'}
});
export function productCapabilities(){return {schema:1,chainId:25,financialCeilingWei:CRO_CEILING.toString(),modules:[
 {id:'explore',readAvailable:true,prepareAvailable:false,executionEnabled:false,reason:'Scoped directory snapshots; no completeness guarantee'},
 {id:'nft-creator',readAvailable:true,prepareAvailable:true,executionEnabled:false,reason:'Existing studio retained; deployment has its own wallet and validation gates'},
 {id:'token-launch',readAvailable:true,prepareAvailable:true,executionEnabled:false,reason:'Local identity and fixed-supply candidate plans with unsigned preflight; no admitted factory or execution release. Bonding-curve launch remains unavailable'},
 {id:'obsidian',readAvailable:true,prepareAvailable:false,executionEnabled:false,reason:'Unsigned indicative quote adapter only; no reviewed execution release'},
 {id:'wolfswap',readAvailable:false,prepareAvailable:false,executionEnabled:false,reason:'Partner access/terms and reviewed provider contract required'},
 {id:'community',readAvailable:true,prepareAvailable:false,executionEnabled:false,reason:'Configured creator backend supports public project identities and reviewed creator updates; submission default-disabled; no general social or sentiment service'},
 {id:'curve-graduation',readAvailable:false,prepareAvailable:false,executionEnabled:false,reason:'Reviewed factory/curve/migration contract and canonical event source absent'},
 {id:'liquidity-writes',readAvailable:false,prepareAvailable:false,executionEnabled:false,reason:'V2/V3 reads/plans retained; reviewed execution and migration contracts absent'},
 {id:'rewards',readAvailable:false,prepareAvailable:false,executionEnabled:false,reason:'Funded campaign, legal and abuse/claim review required'}
 ]};}

export function validateNormalizedQuote(value,request,now=Date.now()){
 if(!value||value.schema!==1||value.chainId!==25||value.provider!=='obsidian'||value.executionEnabled!==false||value.feesIncluded!==true||!Number.isSafeInteger(value.createdAt)||!Number.isSafeInteger(value.expiresAt)||value.createdAt>now+5000||value.expiresAt<=now||value.expiresAt-value.createdAt<1||value.expiresAt-value.createdAt>30000)throw Error('Quote is expired or invalid');
 const expected=normalizeQuote({chainId:25,inputRaw:value.inputRaw,outputRaw:value.outputRaw,outputAddress:value.to,feesIncluded:true,blockNumber:value.blockNumber},{provider:'obsidian',request,now:value.createdAt,ttlMs:value.expiresAt-value.createdAt});
 for(const key of Object.keys(expected))if(expected[key]!==value[key])throw Error('Quote request binding or integrity mismatch');
 if(!Number.isInteger(value.outputDecimals)||value.outputDecimals<0||value.outputDecimals>36||typeof value.outputSymbol!=='string'||value.outputSymbol.length>32)throw Error('Invalid quote output metadata');
 return value;
}
