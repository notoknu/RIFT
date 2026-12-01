import {test} from 'node:test';import assert from 'node:assert/strict';
import {swapAmount,quoteIsCurrent} from '../src/swap-presentation.js';
const ctx={to:'0x'+'a'.repeat(40),amountRaw:'500000000000000000',slippageBps:50},q={to:ctx.to,inputRaw:ctx.amountRaw,chainId:25,from:'CRO',outputRaw:'1000000',minimumRaw:'995000',expiresAt:1000};
test('display truncates without rounding up execution amounts',()=>{assert.equal(swapAmount('3271553875295115065128',18),'3,271.553875');assert.equal(swapAmount('1000000999999999999',18),'1');assert.equal(swapAmount('0',18),'0');assert.equal(swapAmount('12003400',6),'12.0034')});
test('tiny positive output is not displayed as zero',()=>{assert.equal(swapAmount('1',18),'<0.000001');assert.equal(swapAmount('1000000000000',18),'0.000001')});
test('raw integer output remains precise above Number safe range',()=>assert.equal(swapAmount('12345678901234567890123456789',18),'12,345,678,901.234567'));
test('fresh display must bind address, exact amount and slippage',()=>{assert.equal(quoteIsCurrent(q,ctx,999),true);for(const override of [{to:'0x'+'b'.repeat(40)},{amountRaw:'1'},{slippageBps:100}])assert.equal(quoteIsCurrent(q,{...ctx,...override},999),false)});
test('expiry is fail closed including exact boundary',()=>{assert.equal(quoteIsCurrent(q,ctx,1000),false);assert.equal(quoteIsCurrent(q,ctx,1001),false);assert.equal(quoteIsCurrent(null,ctx,1),false)});
