import{manualLiquidityPlan}from'../shared/manual-liquidity-plan.js';
import {BrowserProvider,Contract,formatUnits,isAddress,parseUnits} from 'ethers';
import {createReadRpc} from './read-rpc.js';
// Official VVS V2 router documentation, reviewed 22 November 2026. Read-only adapter.
export const VVS_ROUTER='0x145863Eb42Cf62847A6Ca784e6416C1682b1b2Ae';
export const WCRO='0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23';
export const VVS='0x2d03bece6747adc00e1a131bba1469c15fd11e03';
export const VENUES={vvs:{name:'VVS Finance',swap:'https://vvs.finance/swap',liquidity:'https://vvs.finance/earn/pools',docs:'https://docs.vvs.finance/earn/v2-v3-liquidity',v3:true},ebisu:{name:"Ebisu’s Bay",swap:'https://app.ebisusbay.com/',liquidity:'https://app.ebisusbay.com/',docs:'https://app.ebisusbay.com/',v3:false}};
export function swapInput({from,to,amount,slippage}){
 const normalize=a=>a==='CRO'?WCRO:a.toLowerCase();
 if(from!=='CRO'&&!isAddress(from)||!isAddress(to))throw Error('Use a valid token address. Native CRO is available as the input asset.');
 if(normalize(from)===normalize(to))throw Error('Choose two different assets. CRO/WCRO wrapping is not a swap.');
 if(!/^\d+(\.\d{1,18})?$/.test(amount)||!Number.isFinite(Number(amount))||Number(amount)<=0)throw Error('Enter a positive amount with at most 18 decimals.');
 const bps=Number(slippage);if(!Number.isInteger(bps)||bps<1||bps>500)throw Error('Slippage must be 1–500 basis points.');
 return {path:[normalize(from),normalize(to)],bps};
}
export async function quoteVvs(input,{rpc=createReadRpc(),now=Date.now}={}){
 let parsed;try{parsed=swapInput(input)}catch(e){rpc.pause?.();throw e}const {path,bps}=parsed,provider=new BrowserProvider(rpc),tokenAbi=['function decimals() view returns(uint8)'];
 try{
 if(Number((await provider.getNetwork()).chainId)!==25)throw Error('Wrong quote network');
 const block=await provider.getBlockNumber();
 if(await provider.getCode(VVS_ROUTER,block)==='0x')throw Error('VVS router is unavailable');
 const [a,b]=await Promise.all(path.map(t=>new Contract(t,tokenAbi,provider).decimals({blockTag:block,gasLimit:100000n})));
 if(a>36n||b>36n)throw Error('Unsupported token precision');
 const units=parseUnits(input.amount,Number(a));
 const amounts=await new Contract(VVS_ROUTER,['function getAmountsOut(uint256,address[]) view returns(uint256[])'],provider).getAmountsOut(units,path,{blockTag:block,gasLimit:500000n});
 if(amounts.length!==2||amounts[0]!==units||amounts[1]<=0n)throw Error('Invalid router quote');
 return {inputRaw:units.toString(),inputDecimals:Number(a),outputRaw:amounts[1].toString(),outputDecimals:Number(b),output:formatUnits(amounts[1],Number(b)),minimum:formatUnits(amounts[1]*BigInt(10000-bps)/10000n,Number(b)),block,createdAt:now(),router:VVS_ROUTER,path,scope:'VVS V2 direct-pair indication only. Not a V3/best-route quote, gas estimate or executable transaction.'};
 }finally{provider.destroy();rpc.pause?.()}
}
export const liquidityPlan=manualLiquidityPlan;
