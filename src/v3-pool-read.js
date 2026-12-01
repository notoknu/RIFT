import{rpcBlockAnchor,recheckRpcBlockAnchor}from'./rpc-block-anchor.js';
import {BrowserProvider,Contract,isAddress} from 'ethers';
import {createReadRpc} from './read-rpc.js';
import {validateV3Observation} from './v3-position-math.js';
const ABI=['function token0() view returns(address)','function token1() view returns(address)','function fee() view returns(uint24)','function tickSpacing() view returns(int24)','function factory() view returns(address)','function liquidity() view returns(uint128)','function slot0() view returns(uint160,int24,uint16,uint16,uint16,uint32,bool)'];
export async function observeV3Pool(provider,address,block,{now=Date.now}={}){
 if(!isAddress(address)||!Number.isSafeInteger(block)||block<0)throw Error('Invalid V3 address or block');
 const opts={blockTag:block,gasLimit:150000n};if(await provider.getCode(address,block)==='0x')throw Error('Pool address has no code');const pool=new Contract(address,ABI,provider);
 const [token0,token1,fee,spacing,factory,liquidity,slot]=await Promise.all([pool.token0(opts),pool.token1(opts),pool.fee(opts),pool.tickSpacing(opts),pool.factory(opts),pool.liquidity(opts),pool.slot0(opts)]);
 if(!slot[6])throw Error('Pool is locked or uninitialized');if(await provider.getCode(factory,block)==='0x')throw Error('Pool factory has no code');
 const [decimals0,decimals1,registered,registeredSpacing]=await Promise.all([new Contract(token0,['function decimals() view returns(uint8)'],provider).decimals(opts),new Contract(token1,['function decimals() view returns(uint8)'],provider).decimals(opts),new Contract(factory,['function getPool(address,address,uint24) view returns(address)'],provider).getPool(token0,token1,fee,opts),new Contract(factory,['function feeAmountTickSpacing(uint24) view returns(int24)'],provider).feeAmountTickSpacing(fee,opts)]);
 if(registered.toLowerCase()!==address.toLowerCase()||registeredSpacing!==spacing)throw Error('Pool/factory fee or membership mismatch');
 return {schema:1,model:'v3-pool',...validateV3Observation({address,chainId:25,block,token0,token1,decimals0:Number(decimals0),decimals1:Number(decimals1),fee:Number(fee),tickSpacing:Number(spacing),factory,sqrtPriceX96:slot[0].toString(),tick:Number(slot[1])}),liquidity:liquidity.toString(),observedAt:now(),trust:'Self-reported factory membership checked. Factory/runtime not approved as VVS or Ebisu; read-only observation only.'};
}
export async function readV3Pool(address,{rpc=createReadRpc(),now=Date.now}={}){
 if(!isAddress(address))throw Error('Enter a valid V3 pool address');const provider=new BrowserProvider(rpc);
 try{if(Number((await provider.getNetwork()).chainId)!==25)throw Error('Cronos chain 25 required');const block=await provider.getBlockNumber(),anchor=await rpcBlockAnchor(rpc,block),result=await observeV3Pool(provider,address,block,{now});return{...result,...await recheckRpcBlockAnchor(rpc,anchor)}}finally{provider.destroy();rpc.pause?.()}
}

