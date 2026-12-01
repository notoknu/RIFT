const ADDRESS=/^0x[a-f0-9]{40}$/,NATIVE='0x'+'0'.repeat(40),WCRO='0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23';
export function validateReferenceMarket(j,{address,now=Date.now()}={}){
 const fail=()=>{throw Error('Invalid reference-market observation')};
 if(!ADDRESS.test(address||'')||j?.schema!==1||j.chainId!==25||j.address!==address||!Number.isFinite(now))fail();
 const observed=Date.parse(j.observedAt),expires=Date.parse(j.expiresAt);if(!Number.isFinite(observed)||!Number.isFinite(expires)||observed>now+60000||expires<=observed||expires-observed>300000)fail();
 for(const[k,max]of[['source',512],['reason',2048],['coverage',2048]])if(typeof j[k]!=='string'||!j[k].trim()||j[k].length>max||/[\u0000-\u001f\u007f]/.test(j[k]))fail();
 if(j.sourceTimestamp!==undefined&&j.sourceTimestamp!==null)fail();
 const priceAsset=address===NATIVE?WCRO:address;if(address===NATIVE?j.priceAsset!==WCRO:j.priceAsset!==undefined&&j.priceAsset!==address)fail();
 const priced=j.usdPrice!==null;
 if(priced){if(typeof j.usdPrice!=='string'||j.usdPrice.length>90||!/^\d+(\.\d+)?$/.test(j.usdPrice)||!Number.isFinite(Number(j.usdPrice))||Number(j.usdPrice)<=0||!ADDRESS.test(j.pairAddress||'')||j.pairAddress===NATIVE||!Number.isFinite(j.liquidityUsd)||j.liquidityUsd<10000)fail()}
 else if(j.pairAddress!==null||j.liquidityUsd!==null)fail();
 return{schema:1,chainId:25,address,priceAsset,usdPrice:j.usdPrice,pairAddress:j.pairAddress,liquidityUsd:j.liquidityUsd,source:j.source,observedAt:new Date(observed).toISOString(),expiresAt:new Date(expires).toISOString(),sourceTimestamp:null,reason:j.reason,coverage:j.coverage,...(address===NATIVE?{valuationMethod:'Native CRO uses WCRO market reference as an indicative proxy. Native and wrapped balances remain separate.'}:{})};
}
