import{rpcBlockAnchor,recheckRpcBlockAnchor}from'./rpc-block-anchor.js';
import {BrowserProvider,Contract,isAddress,ZeroAddress,keccak256} from 'ethers';
import {createReadRpc} from './read-rpc.js';
import {observeV3Pool} from './v3-pool-read.js';
import {POSITION_ABI} from '../shared/v3-position-abi.js';
export {POSITION_ABI} from '../shared/v3-position-abi.js';
export function positionTokenId(value){if(typeof value!=='string'||!/^\d{1,78}$/.test(value)||BigInt(value)>=2n**256n)throw Error('Enter a uint256 position token ID');return BigInt(value).toString()}
export async function observeV3Position(provider,{manager,tokenId,block,now=Date.now}){
 if(!isAddress(manager)||manager===ZeroAddress)throw Error('Enter a valid position-manager address');tokenId=positionTokenId(tokenId);if(!Number.isSafeInteger(block)||block<0)throw Error('Invalid observation block');
 const code=await provider.getCode(manager,block);if(code==='0x')throw Error('Position manager has no code');const contract=new Contract(manager,POSITION_ABI,provider),opts={blockTag:block,gasLimit:150000n};
 const [factory,owner,approved,p]=await Promise.all([contract.factory(opts),contract.ownerOf(tokenId,opts),contract.getApproved(tokenId,opts),contract.positions(tokenId,opts)]);
 if(!isAddress(owner)||owner===ZeroAddress||!isAddress(factory)||factory===ZeroAddress||!isAddress(p.token0)||!isAddress(p.token1)||BigInt(p.token0)>=BigInt(p.token1))throw Error('Invalid position identity');
 if(await provider.getCode(factory,block)==='0x')throw Error('Position factory has no code');
 const poolAddress=await new Contract(factory,['function getPool(address,address,uint24) view returns(address)'],provider).getPool(p.token0,p.token1,p.fee,opts);if(poolAddress===ZeroAddress)throw Error('Position pool not registered');
 const pool=await observeV3Pool(provider,poolAddress,block,{now});if(pool.factory.toLowerCase()!==factory.toLowerCase()||pool.token0.toLowerCase()!==p.token0.toLowerCase()||pool.token1.toLowerCase()!==p.token1.toLowerCase()||pool.fee!==Number(p.fee))throw Error('Manager and pool identity mismatch');
 const lower=Number(p.tickLower),upper=Number(p.tickUpper);if(lower>=upper||lower< -887272||upper>887272||lower%pool.tickSpacing!==0||upper%pool.tickSpacing!==0)throw Error('Position ticks do not match pool spacing');
 return {schema:1,chainId:25,block,observedAt:now(),manager:manager.toLowerCase(),managerRuntimeHash:keccak256(code),tokenId,owner:owner.toLowerCase(),approved:approved.toLowerCase(),factory:factory.toLowerCase(),pool,lowerTick:lower,upperTick:upper,liquidity:p.liquidity.toString(),tokensOwed0:p.tokensOwed0.toString(),tokensOwed1:p.tokensOwed1.toString(),executionEnabled:false,trust:'Unapproved manager and self-reported factory. Owner and pool are fixed-block observations, not wallet authorization or venue certification. Owed fields exclude uncheckpointed fees.'};
}
export async function readV3Position(input,{rpc=createReadRpc(),now=Date.now}={}){
 // Validate before constructing a provider; no network requests for malformed input.
 if(!isAddress(input.manager)||input.manager===ZeroAddress)throw Error('Enter a valid position-manager address');positionTokenId(input.tokenId);const provider=new BrowserProvider(rpc);
 try{if(Number((await provider.getNetwork()).chainId)!==25)throw Error('Cronos chain 25 required');const block=await provider.getBlockNumber(),anchor=await rpcBlockAnchor(rpc,block),result=await observeV3Position(provider,{...input,block,now}),checked=await recheckRpcBlockAnchor(rpc,anchor);return{...result,...checked,pool:{...result.pool,...checked}}}finally{provider.destroy();rpc.pause?.()}
}
