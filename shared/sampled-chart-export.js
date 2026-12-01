import{candleWindow}from'./indexed-chart-view.js';
export function sampledChartCSV(candles,{address,intervalMs}={}){
 if(!/^0x[a-f0-9]{40}$/.test(address||'')||![60000,300000,900000,3600000,14400000,86400000].includes(intervalMs)||candles.length>300)throw Error('Invalid sampled chart export');candleWindow(candles,{size:300});
 const coverage='Minute-price sample OHLC only; not canonical executed-trade OHLCV, complete history or USD. Empty intervals are not invented.';
 const rows=candles.map(c=>{if(!Number.isFinite(new Date(c.time).getTime())||!['open','high','low','close'].every(k=>typeof c[k]==='number'&&Number.isFinite(c[k])&&c[k]>0)||!Number.isSafeInteger(c.samples)||c.samples<1)throw Error('Invalid sampled candle values');return[25,address,intervalMs,c.time,new Date(c.time).toISOString(),c.open,c.high,c.low,c.close,c.samples,coverage].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')});
 return['chainId,address,intervalMs,timeMs,UTC,OpenCRO,HighCRO,LowCRO,CloseCRO,Samples,Coverage',...rows].join('\r\n')+'\r\n';
}
