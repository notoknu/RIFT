import{rpcBlockAnchor,recheckRpcBlockAnchor}from'./rpc-block-anchor.js';
import {BrowserProvider,Contract,keccak256,formatUnits} from 'ethers';
import {createReadRpc} from './read-rpc.js';
import {VVS_ROUTER} from './dex-workspace.js';
import {assetAddress} from '../shared/product-domain.js';
export const V2_ABI=['function factory() view returns(address)','function getPair(address,address) view returns(address)','function token0() view returns(address)','function token1() view returns(address)','function getReserves() view returns(uint112,uint112,uint32)','function totalSupply() view returns(uint256)','function decimals() view returns(uint8)','function balanceOf(address) view returns(uint256)'];
/** Known pair only. Does not claim wallet-wide discovery, fees, valuation or executable safety. */
export async function observeV2Pool(provider,{pair,owner='',block,now=Date.now}){
 pair=assetAddress(pair);if(owner)owner=assetAddress(owner);
 if(!Number.isSafeInteger(block)||block<0)throw Error('Invalid block');
 const opts={blockTag:block,gasLimit:100000n},pairCode=await provider.getCode(pair,block);if(pairCode==='0x')throw Error('Pair has no runtime code');
 const router=new Contract(VVS_ROUTER,V2_ABI,provider),factoryAddress=assetAddress(await router.factory(opts)),contract=new Contract(pair,V2_ABI,provider);
 const [factory,t0,t1,reserves,total,lpDecimals]=await Promise.all([contract.factory(opts),contract.token0(opts),contract.token1(opts),contract.getReserves(opts),contract.totalSupply(opts),contract.decimals(opts)]);
 const token0=assetAddress(t0),token1=assetAddress(t1);if(token0>=token1||factory.toLowerCase()!==factoryAddress)throw Error('Pair identity mismatch');
 const registered=await new Contract(factoryAddress,V2_ABI,provider).getPair(token0,token1,opts);if(registered.toLowerCase()!==pair)throw Error('Factory does not register this pair');
 const [d0,d1,balance]=await Promise.all([new Contract(token0,V2_ABI,provider).decimals(opts),new Contract(token1,V2_ABI,provider).decimals(opts),owner?contract.balanceOf(owner,opts):Promise.resolve(null)]);
 if([d0,d1,lpDecimals].some(v=>v<0n||v>36n)||total<=0n||balance!==null&&balance>total)throw Error('Unsupported precision or LP supply');
 return {schema:1,chainId:25,model:'v2-pool',block,observedAt:now(),address:pair,factory:factoryAddress,router:VVS_ROUTER,pairRuntimeHash:keccak256(pairCode),token0,token1,decimals0:Number(d0),decimals1:Number(d1),lpDecimals:Number(lpDecimals),reserve0:reserves[0].toString(),reserve1:reserves[1].toString(),totalSupply:total.toString(),owner:owner||null,balance:balance?.toString()??null,shareBps:balance===null?null:Number(balance*10000n/total),amount0:balance===null?null:formatUnits(reserves[0]*balance/total,Number(d0)),amount1:balance===null?null:formatUnits(reserves[1]*balance/total,Number(d1)),executionEnabled:false,notice:'Same-block VVS router/factory registration and reserve-share observation only. Not full wallet discovery, accrued fees, withdrawal simulation, valuation or contract security certification.'};
}
export async function readV2Pool(input,{rpc=createReadRpc(),now=Date.now}={}){const provider=new BrowserProvider(rpc);try{if(Number((await provider.getNetwork()).chainId)!==25)throw Error('Wrong pool network');const block=await provider.getBlockNumber(),anchor=await rpcBlockAnchor(rpc,block),result=await observeV2Pool(provider,{...input,block,now});return{...result,...await recheckRpcBlockAnchor(rpc,anchor)}}finally{provider.destroy();rpc.pause?.()}}

/** Token-selected discovery through the existing VVS router/factory, not a security certification. */
export async function discoverV2Pool({tokenA,tokenB,owner=''},{rpc=createReadRpc(),now=Date.now}={}){
 const normalize=a=>a==='0x'+'0'.repeat(40)?'0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23':assetAddress(a);
 let a,b;try{a=normalize(tokenA);b=normalize(tokenB)}catch(e){rpc.pause?.();throw e}if(a===b){rpc.pause?.();throw Error('Choose two distinct assets; CRO/WCRO wrapping is not a pool pair')}
 const provider=new BrowserProvider(rpc);try{if(Number((await provider.getNetwork()).chainId)!==25)throw Error('Wrong pool network');const block=await provider.getBlockNumber(),anchor=await rpcBlockAnchor(rpc,block),opts={blockTag:block},factory=assetAddress(await new Contract(VVS_ROUTER,V2_ABI,provider).factory(opts)),pair=await new Contract(factory,V2_ABI,provider).getPair(a,b,opts);if(pair==='0x'+'0'.repeat(40))throw Error('No VVS V2 pool registered for the selected tokens. Other venues/V3 may still have pools.');const result=await observeV2Pool(provider,{pair,owner,block,now});if(![result.token0,result.token1].includes(a)||![result.token0,result.token1].includes(b))throw Error('Discovered pool tokens mismatch');return{...result,...await recheckRpcBlockAnchor(rpc,anchor)}}finally{provider.destroy();rpc.pause?.()}
}
