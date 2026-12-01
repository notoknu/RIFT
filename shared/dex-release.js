import {isAddress,keccak256,toUtf8Bytes} from 'ethers';
export const NATIVE_SWAP_LIMIT=1000000000000000000n;
export const APPROVED_ROUTER='0x145863eb42cf62847a6ca784e6416c1682b1b2ae';
export function validateDexRelease(value,{now=Date.now()}={}){
 if(!value||value.schema!==1||value.chainId!==25||value.approved!==true||value.enabled!==true||String(value.router).toLowerCase()!==APPROVED_ROUTER||!/^0x[\da-f]{64}$/i.test(value.runtimeHash||'')||/^0x0{64}$/i.test(value.runtimeHash))throw Error('No approved native-swap release');
 if(!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=now||value.expiresAt>now+30*86400000)throw Error('DEX release is expired or outside review bounds');
 if(!Array.isArray(value.outputs)||!value.outputs.length||value.outputs.length>32||value.outputs.some(a=>!isAddress(a)||BigInt(a)===0n))throw Error('Invalid reviewed output-token list');
 const publicValue={schema:1,chainId:25,approved:true,enabled:true,router:APPROVED_ROUTER,runtimeHash:value.runtimeHash.toLowerCase(),outputs:[...new Set(value.outputs.map(a=>a.toLowerCase()))].sort(),expiresAt:value.expiresAt,nativeOnly:true,maxTotalWei:NATIVE_SWAP_LIMIT.toString()};
 return {...publicValue,releaseId:keccak256(toUtf8Bytes(JSON.stringify(publicValue)))};
}
export function dexCapabilities(env={},options={}){try{if(!env.DEX_SWAP_RELEASE_JSON)throw Error();return validateDexRelease(JSON.parse(env.DEX_SWAP_RELEASE_JSON),options)}catch{return {schema:1,chainId:25,approved:false,enabled:false,nativeOnly:true,maxTotalWei:NATIVE_SWAP_LIMIT.toString(),reason:'Native swaps have no active reviewed release. No token approvals or swaps are enabled.'}}}
