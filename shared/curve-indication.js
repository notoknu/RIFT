const UINT_MAX=(1n<<256n)-1n;
const uint=(v,positive=false)=>{if(typeof v!=='string'||!/^\d{1,78}$/.test(v))throw Error('Invalid curve integer');const n=BigInt(v);if(n>UINT_MAX||(positive&&n===0n))throw Error('Curve integer outside bounds');return n};
export function curveIndication(snapshot,{side,amountRaw,slippageBps=50}){
 if(!['buy','sell'].includes(side)||!Number.isInteger(slippageBps)||slippageBps<1||slippageBps>100)throw Error('Use buy/sell and 0.01–1% slippage');
 const rt=uint(snapshot.reserveToken,true),ra=uint(snapshot.reserveAsset,true),k=uint(snapshot.k,true),input=uint(amountRaw,true),tax=uint(side==='buy'?snapshot.buyTax:snapshot.sellTax);
 if(rt+input>UINT_MAX||ra+input>UINT_MAX)throw Error('Curve reserve addition outside bounds');if(tax>=100n)throw Error('Unsupported curve tax');if(side==='buy'&&input>10n**18n)throw Error('Curve buy quote input exceeds 1 CRO');let output;
 if(side==='buy'){const net=input-input*tax/100n;if(net<=0n)throw Error('Curve input rounds to zero');output=rt-k/(ra+net)}else{const gross=ra-k/(rt+input);output=gross-gross*tax/100n}
 if(output<=0n||output>UINT_MAX||side==='buy'&&output>=rt||side==='sell'&&output>=ra)throw Error('Curve output unavailable or outside reserves');
 const min=output*BigInt(10000-slippageBps)/10000n;if(min===0n)throw Error('Curve minimum rounds to zero');
 return{side,inputRaw:input.toString(),outputRaw:output.toString(),minimumRaw:min.toString(),slippageBps,taxPercent:tax.toString(),executionEnabled:false};
}
export function currentCurveSnapshot(snapshot,{address,now=Date.now()}){return !!snapshot&&snapshot.token===address.toLowerCase()&&snapshot.chainId===25&&Number.isSafeInteger(snapshot.observedAt)&&snapshot.observedAt<=now&&now-snapshot.observedAt<30000}
