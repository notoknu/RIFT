// Display-only provider paths, never preparation data or an execution allowlist.
const address=v=>typeof v==='string'&&/^0x[a-fA-F0-9]{40}$/.test(v)?v.toLowerCase():null;
const WCRO='0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23';
export function indicativeRoutes(routes,{to}={}){
 if(!Array.isArray(routes)||!routes.length||routes.length>8)return null;
 try{return routes.map(r=>{if(!Array.isArray(r.path)||r.path.length<2||r.path.length>6||!Array.isArray(r.pools)||r.pools.length!==r.path.length-1)throw Error();
 const path=r.path.map(t=>{const a=address(t.address);if(!a||typeof t.symbol!=='string'||!t.symbol||t.symbol.length>32||!Number.isInteger(t.decimals)||t.decimals<0||t.decimals>36)throw Error();return {address:a,symbol:t.symbol,decimals:t.decimals}});if(path[0].address!==WCRO||path.at(-1).address!==address(to))throw Error();
 const pools=r.pools.map((p,i)=>{const a=address(p.address),a0=address(p.token0),a1=address(p.token1);if(!a||!a0||!a1||a0===a1||![a0,a1].includes(path[i].address)||![a0,a1].includes(path[i+1].address)||typeof p.exchange!=='string'||!p.exchange||p.exchange.length>80||![0,1].includes(p.type))throw Error();return {address:a,exchange:p.exchange,type:p.type===0?'V2':'V3'}});
 return {path,pools,allocationPercent:typeof r.percent==='number'&&Number.isFinite(r.percent)&&r.percent>0&&r.percent<=100?r.percent:null};})}catch{return null}
}
