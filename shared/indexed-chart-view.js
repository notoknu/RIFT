// View selection never changes candle amounts or fabricates missing buckets.
export function candleWindow(candles,{size=120,offset=0}={}){
 if(!Array.isArray(candles)||candles.length>10000||!Number.isInteger(size)||size<1||size>1000||!Number.isInteger(offset)||offset<0)throw Error('Invalid chart window');
 for(let i=0;i<candles.length;i++)if(!candles[i]||!Number.isSafeInteger(candles[i].time)||candles[i].time<0||candles[i].time>8640000000000000||i>0&&candles[i].time<=candles[i-1].time)throw Error('Invalid candle ordering');
 const safeOffset=Math.min(offset,Math.max(0,candles.length-size)),end=candles.length-safeOffset,start=Math.max(0,end-size);
 return{candles:candles.slice(start,end),offset:safeOffset,start,end,canOlder:start>0,canNewer:end<candles.length};
}
export function nearestCandle(candles,time){if(!candles.length)return null;if(!Number.isFinite(time))throw Error('Invalid chart pointer');let low=0,high=candles.length-1;while(low<high){const mid=Math.floor((low+high)/2);if(candles[mid].time<time)low=mid+1;else high=mid}if(low>0&&Math.abs(candles[low-1].time-time)<=Math.abs(candles[low].time-time))low--;return candles[low]}
export function indexedChartExport(candles,{address,intervalMs}){
 if(!/^0x[\da-f]{40}$/.test(address)||![60000,300000,900000,3600000,14400000,86400000].includes(intervalMs))throw Error('Invalid chart export identity');
 candleWindow(candles,{size:1000});
 if(candles.length>1000)throw Error('Invalid CSV/JSON candle count');
 for(const c of candles){if(!['open','high','low','close','quoteVolume','tokenVolume'].every(k=>typeof c[k]==='string'&&/^[1-9]\d{0,199}$/.test(c[k]))||!Number.isSafeInteger(c.trades)||c.trades<1||c.trades>10000||c.time%intervalMs!==0)throw Error('Invalid CSV/JSON candle values');const o=BigInt(c.open),h=BigInt(c.high),l=BigInt(c.low),v=BigInt(c.close);if(l>h||o<l||o>h||v<l||v>h)throw Error('Invalid CSV/JSON candle OHLC ordering')}
 return{format:'rift-indexed-execution-candles',schema:1,chainId:25,address,intervalMs,priceScale:36,quoteDecimals:18,coverage:'Selected visible buckets from loaded provider-indexed swaps only. Not canonical spot OHLCV, USD history, complete volume or receipt-verified execution.',candles};
}
// Gestures move occupied-bucket windows only; sparse intervals are never filled.
export function panCandleWindow(candles,{size=120,offset=0,delta=0}={}){if(!Number.isFinite(delta)||Math.abs(delta)>100000)throw Error('Invalid chart pan');const v=candleWindow(candles,{size,offset});return candleWindow(candles,{size,offset:Math.max(0,v.offset+Math.round(delta))})}
export function zoomCandleWindow(candles,{size=120,offset=0,factor=1,anchor=.5}={}){if(!Number.isFinite(factor)||factor<=0||factor>100||!Number.isFinite(anchor)||anchor<0||anchor>1)throw Error('Invalid chart zoom');const v=candleWindow(candles,{size,offset}),nextSize=Math.max(1,Math.min(1000,Math.round(size*factor))),position=v.start+Math.max(0,v.candles.length-1)*anchor,nextStart=Math.round(position-(nextSize-1)*anchor),nextOffset=Math.max(0,candles.length-nextStart-nextSize);return{...candleWindow(candles,{size:nextSize,offset:nextOffset}),size:nextSize}}
export function indexedChartCSV(candles,identity){const data=indexedChartExport(candles,identity);for(const c of candles){if(!['open','high','low','close','quoteVolume','tokenVolume'].every(k=>typeof c[k]==='string'&&/^(0|[1-9]\d{0,199})$/.test(c[k]))||!Number.isSafeInteger(c.trades)||c.trades<1||!Number.isFinite(new Date(c.time).getTime()))throw Error('Invalid CSV candle values')}const headers=['chainId','address','intervalMs','priceScale','quoteDecimals','timeMs','utc','openRaw','highRaw','lowRaw','closeRaw','quoteVolumeRaw','tokenVolumeRaw','trades','coverage'];const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';return[headers.join(','),...data.candles.map(c=>[data.chainId,data.address,data.intervalMs,data.priceScale,data.quoteDecimals,c.time,new Date(c.time).toISOString(),c.open,c.high,c.low,c.close,c.quoteVolume,c.tokenVolume,c.trades,data.coverage].map(quote).join(','))].join('\r\n')+'\r\n'}
// Keyboard inspection selects only returned occupied buckets; no time interpolation.
export function candleKeyboardSelection(candles,selected,key){
 if(!['ArrowLeft','ArrowRight','Home','End','Escape'].includes(key))return{handled:false,time:selected};
 candleWindow(candles,{size:1000});if(!candles.length)return{handled:false,time:null};
 if(key==='Escape')return{handled:true,time:null};const index=candles.findIndex(c=>c.time===selected),last=candles.length-1;
 const next=key==='Home'?0:key==='End'?last:index<0?(key==='ArrowLeft'?last:0):Math.max(0,Math.min(last,index+(key==='ArrowRight'?1:-1)));
 return{handled:true,time:candles[next].time};
}
