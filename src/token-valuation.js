// Display-only fixed-point valuation. Never used to authorize spend or construct calldata.
export function usdValue(raw,decimals,price){
 if(!/^\d{1,78}$/.test(raw||'')||!Number.isInteger(decimals)||decimals<0||decimals>80||typeof price!=='string'||!/^\d+(\.\d+)?$/.test(price)||price.length>90)return null;
 const [whole,fraction='']=price.split('.'),p=BigInt(whole+fraction),units=BigInt(raw)*p,scale=10n**BigInt(decimals+fraction.length),cents=units*100n/scale;
 if(units===0n)return '$0.00';if(cents===0n)return '<$0.01';return '$'+(cents/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+(cents%100n).toString().padStart(2,'0');
}
