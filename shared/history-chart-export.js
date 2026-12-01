import{normalizeTokenHistory}from'./token-history.js';import{candleWindow}from'./indexed-chart-view.js';
export function historyChartCSV(candles,{address,pool,observedAt}={}){
 const now=Date.parse(observedAt);if(!Number.isFinite(now)||!/^0x[a-f0-9]{40}$/.test(address||'')||!/^0x[a-f0-9]{40}$/.test(pool||''))throw Error('Invalid history export identity');
 candleWindow(candles,{size:120});const checked=normalizeTokenHistory({meta:{base:{address}},data:{attributes:{ohlcv_list:candles.map(c=>[c.time,c.open,c.high,c.low,c.close,c.volume])}}},{address,pool,now});if(checked.candles.length!==candles.length)throw Error('Only closed historical candles may be exported');
 const coverage='One-pool provider hourly USD observations; not full token/network history, an oracle or an executable quote.';
 return['chainId,address,pool,currency,intervalSeconds,timeSeconds,UTC,OpenUSD,HighUSD,LowUSD,CloseUSD,VolumeUSD,observedAt,Coverage,Attribution',...candles.map(c=>[25,address,pool,'USD',3600,c.time,new Date(c.time*1000).toISOString(),c.open,c.high,c.low,c.close,c.volume,new Date(now).toISOString(),coverage,'GeckoTerminal / CoinGecko'].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(','))].join('\r\n')+'\r\n';
}
