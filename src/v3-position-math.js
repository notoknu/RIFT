import JSBI from 'jsbi';
import {TickMath,encodeSqrtRatioX96,maxLiquidityForAmounts,SqrtPriceMath} from '@uniswap/v3-sdk';
import {isAddress,parseUnits,formatUnits} from 'ethers';
const big=v=>JSBI.BigInt(String(v));
export function decimalFraction(value){if(typeof value!=='string'||value.length>80||!/^\d+(\.\d{1,36})?$/.test(value))throw Error('Use a positive decimal, at most 36 fractional digits');const [a,b='']=value.split('.'),numerator=BigInt(a+b);if(numerator<=0n)throw Error('Price must be positive');return {numerator,denominator:10n**BigInt(b.length)}}
export function sqrtPriceForHuman(price,decimals0,decimals1){for(const d of [decimals0,decimals1])if(!Number.isInteger(d)||d<0||d>36)throw Error('Unsupported token decimals');const {numerator,denominator}=decimalFraction(price);const sqrt=encodeSqrtRatioX96((numerator*10n**BigInt(decimals1)).toString(),(denominator*10n**BigInt(decimals0)).toString());if(JSBI.lessThan(sqrt,TickMath.MIN_SQRT_RATIO)||JSBI.greaterThanOrEqual(sqrt,TickMath.MAX_SQRT_RATIO))throw Error('Price exceeds V3 tick bounds');return sqrt}
export function validateV3Observation(pool){
 if(!pool||pool.chainId!==25||!Number.isSafeInteger(pool.block)||pool.block<0||![pool.address,pool.token0,pool.token1,pool.factory].every(isAddress)||BigInt(pool.token0)>=BigInt(pool.token1))throw Error('Invalid V3 pool identity or ordering');
 if(!Number.isInteger(pool.tickSpacing)||pool.tickSpacing<1||pool.tickSpacing>16384||!Number.isInteger(pool.fee)||pool.fee<1||pool.fee>=1000000)throw Error('Invalid V3 pool fee/tick spacing');
 for(const d of [pool.decimals0,pool.decimals1])if(!Number.isInteger(d)||d<0||d>36)throw Error('Unsupported V3 token precision');
 const sqrt=big(pool.sqrtPriceX96);if(JSBI.lessThan(sqrt,TickMath.MIN_SQRT_RATIO)||JSBI.greaterThanOrEqual(sqrt,TickMath.MAX_SQRT_RATIO)||!Number.isInteger(pool.tick))throw Error('Invalid initialized pool price');
 const derived=TickMath.getTickAtSqrtRatio(sqrt),atBoundary=JSBI.equal(sqrt,TickMath.getSqrtRatioAtTick(derived));
 if(pool.tick!==derived&&!(atBoundary&&pool.tick===derived-1))throw Error('Pool tick/price mismatch');return pool;
}
export function v3PositionPlan({pool,lowerPrice,upperPrice,amount0,amount1}){
 validateV3Observation(pool);const lower=sqrtPriceForHuman(lowerPrice,pool.decimals0,pool.decimals1),upper=sqrtPriceForHuman(upperPrice,pool.decimals0,pool.decimals1);if(!JSBI.lessThan(lower,upper))throw Error('Lower price must be below upper price');
 let lowerTick=TickMath.getTickAtSqrtRatio(lower),upperTick=TickMath.getTickAtSqrtRatio(upper);if(JSBI.lessThan(TickMath.getSqrtRatioAtTick(upperTick),upper))upperTick++;
 lowerTick=Math.floor(lowerTick/pool.tickSpacing)*pool.tickSpacing;upperTick=Math.ceil(upperTick/pool.tickSpacing)*pool.tickSpacing;
 if(lowerTick<TickMath.MIN_TICK||upperTick>TickMath.MAX_TICK||lowerTick>=upperTick)throw Error('Snapped range exceeds usable ticks');
 for(const amount of [amount0,amount1])if(typeof amount!=='string'||amount.length>80||!/^\d+(\.\d+)?$/.test(amount))throw Error('Enter nonnegative decimal token amounts');
 const a0=parseUnits(amount0,pool.decimals0),a1=parseUnits(amount1,pool.decimals1);if(a0<0n||a1<0n||a0>=2n**256n||a1>=2n**256n)throw Error('Amount exceeds uint256');
 const sa=TickMath.getSqrtRatioAtTick(lowerTick),sb=TickMath.getSqrtRatioAtTick(upperTick),sp=big(pool.sqrtPriceX96),liquidity=maxLiquidityForAmounts(sp,sa,sb,a0.toString(),a1.toString(),false);
 if(JSBI.lessThanOrEqual(liquidity,big(0))||JSBI.greaterThan(liquidity,big(2n**128n-1n)))throw Error('Amounts produce zero or oversized liquidity');
 let used0=big(0),used1=big(0);if(JSBI.lessThan(sp,sb))used0=SqrtPriceMath.getAmount0Delta(JSBI.greaterThan(sp,sa)?sp:sa,sb,liquidity,true);if(JSBI.greaterThan(sp,sa))used1=SqrtPriceMath.getAmount1Delta(sa,JSBI.lessThan(sp,sb)?sp:sb,liquidity,true);
 if(BigInt(used0.toString())>a0||BigInt(used1.toString())>a1)throw Error('Rounded token requirements exceed supplied limits');
 return {schema:1,chainId:25,pool:pool.address,observedBlock:pool.block,token0:pool.token0,token1:pool.token1,fee:pool.fee,tickSpacing:pool.tickSpacing,lowerTick,upperTick,liquidity:liquidity.toString(),amount0Required:formatUnits(used0.toString(),pool.decimals0),amount1Required:formatUnits(used1.toString(),pool.decimals1),amount0Unused:formatUnits(a0-BigInt(used0.toString()),pool.decimals0),amount1Unused:formatUnits(a1-BigInt(used1.toString()),pool.decimals1),state:pool.tick<lowerTick?'Below range · token0 only':pool.tick>=upperTick?'Above range · token1 only':'In range',executionEnabled:false,notice:'Uniswap-compatible V3 math against an unapproved, self-reported pool observation. No position-manager validation or transaction is included. Not proof of VVS/Ebisu provenance. Refresh and simulate before any future mint.'};
}
