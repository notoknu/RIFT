import{routedSellRequest,validateRoutedSellQuote}from'../shared/routed-sell-quote.js';
import{directoryQuery as queryOf,buildProductDirectory}from'../shared/product-directory.js';
export{buildProductDirectory}from'../shared/product-directory.js';
import{createIpfsByteReadback}from'./ipfs-byte-readback.js';
import {transferLedgerStore} from './transfer-ledger-store.js';
import {terminalMarketStore} from './terminal-market-store.js';
import {createMarketResolver} from './market-resolution.js';
import {createLaunchMarketReader} from './launch-market.js';
import {createTokenIdentityReader} from './token-identity.js';
import {createTokenHistoryReader} from './token-history.js';
import {indicativeRoutes} from '../shared/indicative-routes.js';
import express from 'express';
import {createTokenMarketReader} from './token-market.js';
import {walletArt} from './wallet-assets.js';
import {createHash} from 'node:crypto';
import {getDirectory} from './rankings.js';
import {boundedBytes} from '../shared/creator-service.js';
import {assetAddress,assetKey,normalizeQuote,uint,productCapabilities,METRIC_DEFINITIONS,CRO_CEILING} from '../shared/product-domain.js';
const BASE='https://api.obsidian.finance';
const ZERO='0x'+'0'.repeat(40);
const fail=(code,message,status=400)=>Object.assign(Error(message),{code,status});
export function validateQuoteRequest(v){
 if(!v||v.chainId!==25||v.from!=='CRO')throw fail('INVALID_QUOTE','Only native CRO input on chain 25 is supported');
 const to=assetAddress(v.to),amountRaw=uint(v.amountRaw,{positive:true});
 if(BigInt(amountRaw)>CRO_CEILING)throw fail('BUDGET','Indicative input exceeds standing 1 CRO ceiling');
 if(to==='0x5c7f8a570d578ed84e63fdfa7b1ee72deae1ae23')throw fail('WRAP_NOT_SWAP','CRO/WCRO is wrapping, not a routed swap');
 if(!Number.isInteger(v.slippageBps)||v.slippageBps<1||v.slippageBps>500)throw fail('SLIPPAGE','Slippage must be 1–500 basis points');
 return {chainId:25,from:'CRO',to,amountRaw,slippageBps:v.slippageBps};
}
export function createObsidianReader({fetcher=fetch,now=Date.now}={}){
 let catalogue=null,until=0,loading=null,active=0,windowStart=0,count=0,cooldown=0;
 async function read(path,init={}){
  const response=await fetcher(BASE+path,{...init,headers:{'Content-Type':'application/json'},redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)});
  if(response.status===429){const retry=response.headers.get('retry-after');const seconds=/^\d+$/.test(retry||'')?Number(retry):60;cooldown=now()+Math.min(300,Math.max(1,seconds))*1000;throw fail('PROVIDER_RATE_LIMIT','Quote provider is cooling down',429)}
  if(!response.ok)throw fail('PROVIDER_UNAVAILABLE','Quote provider unavailable',503);
  return JSON.parse(new TextDecoder().decode(await boundedBytes(response,2097152)));
 }
 async function tokens(){
  if(catalogue&&now()<until)return catalogue;if(loading)return loading;if(now()<cooldown)throw fail('PROVIDER_RATE_LIMIT','Token provider is cooling down',429);
  loading=(async()=>{const j=await read('/25/v1/whitelisted-tokens');if(!Array.isArray(j.tokens)||j.tokens.length>10000)throw fail('PROVIDER_SCHEMA','Invalid provider catalogue',503);
   const seen=new Set(),rows=[];for(const t of j.tokens){if(t.chainId!==25)continue;let address;try{address=t.address===ZERO?ZERO:assetAddress(t.address)}catch{continue}if(seen.has(address))continue;if(!Number.isInteger(t.decimals)||t.decimals<0||t.decimals>36||typeof t.symbol!=='string'||!t.symbol||t.symbol.length>32||typeof t.name!=='string'||t.name.length>160)continue;seen.add(address);rows.push({chainId:25,address,decimals:t.decimals,symbol:t.symbol,name:t.name,logoURI:typeof t.logoURI==='string'&&t.logoURI.length<=1500&&/^https:\/\//i.test(t.logoURI)?t.logoURI:null})}
   catalogue=rows;until=now()+300000;return rows;
  })();try{return await loading}catch(e){cooldown=Math.max(cooldown,now()+10000);throw e}finally{loading=null}
 }
 return {async catalogue(){try{const rows=await tokens();return {schema:1,chainId:25,tokens:rows.map(({logoURI,...t})=>({...t,kind:t.address===ZERO?'native':'fungible-token',logo:logoURI?walletArt(logoURI):null})),observedAt:new Date(until-300000).toISOString(),expiresAt:new Date(until).toISOString(),source:'Obsidian public Cronos catalogue',coverage:'Provider catalogue only; not all network tokens. Inclusion/logo is not safety approval or route availability.'}}catch(e){if(e.status)throw e;throw fail('CATALOGUE_UNAVAILABLE','Token catalogue unavailable',503)}},async quote(body){
  const request=validateQuoteRequest(body),start=now();
  if(start<cooldown)throw fail('PROVIDER_RATE_LIMIT','Quote provider is cooling down',429);
  if(start-windowStart>=60000){windowStart=start;count=0}if(active>=3||count>=40)throw fail('QUOTE_BUSY','Quote capacity reached; retry later',429);
  active++;count++;
  try{const list=await tokens(),output=list.find(t=>t.address===request.to);if(!output)throw fail('UNLISTED_ASSET','Output is not in provider catalogue');
   const j=await read('/25/v1/getquote',{method:'POST',body:JSON.stringify({chainId:25,tradeType:0,amount:{currency:{chainId:25,address:ZERO,decimals:18,symbol:'CRO',name:'Cronos'},value:request.amountRaw},currency:{chainId:output.chainId,address:output.address,decimals:output.decimals,symbol:output.symbol,name:output.name},poolTypes:[0,1],venueScope:'all',maxHops:4,maxSplits:3})});
   const t=now(),snapshot=j.quoteContext?.timestamp*1000;
   if(!Number.isSafeInteger(j.quoteContext?.blockNumber)||j.quoteContext.blockNumber<1||j.tradeType!==0||j.inputAmount?.currency?.address?.toLowerCase()!==ZERO||j.inputAmount?.currency?.decimals!==18||j.outputAmount?.currency?.decimals!==output.decimals||j.quoteContext?.chainId!==25||!Number.isSafeInteger(snapshot)||snapshot>t+5000||t-snapshot>=30000||!/^0x[\da-f]{64}$/i.test(j.quoteContext?.blockHash||'')||!Array.isArray(j.routes)||!j.routes.length)throw fail('PROVIDER_SCHEMA','Quote identity or snapshot is invalid/expired',503);
   const q=normalizeQuote({chainId:25,inputRaw:j.inputAmount.value,outputRaw:j.outputAmount.value,outputAddress:j.outputAmount.currency.address,feesIncluded:true,blockNumber:j.quoteContext.blockNumber},{provider:'obsidian',request,now:t,ttlMs:Math.min(30000,Math.max(1,snapshot+30000-t))});
   return {...q,routing:indicativeRoutes(j.routes,{to:request.to}),routingScope:'Provider-reported paths and allocation percentages only; not cross-provider best-price proof or reviewed transaction targets.',outputDecimals:output.decimals,outputSymbol:output.symbol,scope:'Indicative provider net output; includes service fees already. Not an executable review or gas-inclusive spending approval.',snapshotAt:new Date(snapshot).toISOString()};
  }catch(e){if(e.status)throw e;throw fail('PROVIDER_UNAVAILABLE','Provider quote could not be validated',503)}finally{active--}
 },async sellQuote(body){
  const request=routedSellRequest(body),start=now();if(start<cooldown)throw fail('PROVIDER_RATE_LIMIT','Quote provider is cooling down',429);if(start-windowStart>=60000){windowStart=start;count=0}if(active>=3||count>=40)throw fail('QUOTE_BUSY','Quote capacity reached; retry later',429);active++;count++;
  try{const input=(await tokens()).find(t=>t.address===request.from);if(!input)throw fail('UNLISTED_ASSET','Sell input is not in provider catalogue');const native={chainId:25,address:ZERO,decimals:18,symbol:'CRO',name:'Cronos'},j=await read('/25/v1/getquote',{method:'POST',body:JSON.stringify({chainId:25,tradeType:0,amount:{currency:{chainId:25,address:input.address,decimals:input.decimals,symbol:input.symbol,name:input.name},value:request.amountRaw},currency:native,poolTypes:[0,1],venueScope:'all',maxHops:4,maxSplits:3})}),t=now(),snapshot=j.quoteContext?.timestamp*1000;
   if(j.tradeType!==0||j.quoteContext?.chainId!==25||j.inputAmount?.currency?.address?.toLowerCase()!==input.address||j.inputAmount?.currency?.decimals!==input.decimals||j.outputAmount?.currency?.address?.toLowerCase()!==ZERO||j.outputAmount?.currency?.decimals!==18||j.inputAmount?.value!==request.amountRaw||!Array.isArray(j.routes)||!j.routes.length||j.routes.length>8)throw fail('PROVIDER_SCHEMA','Sell quote provider identity mismatch',503);
   const output=uint(j.outputAmount.value,{positive:true});return validateRoutedSellQuote({schema:1,...request,inputRaw:request.amountRaw,inputDecimals:input.decimals,inputSymbol:input.symbol,outputRaw:output,minimumRaw:(BigInt(output)*BigInt(10000-request.slippageBps)/10000n).toString(),outputDecimals:18,outputSymbol:'CRO',provider:'obsidian',blockNumber:j.quoteContext.blockNumber,blockHash:j.quoteContext.blockHash,snapshotAt:snapshot,createdAt:t,expiresAt:Math.min(t+30000,snapshot+30000),executionEnabled:false},request,t);
  }catch(e){if(e.status)throw e;throw fail('SELL_QUOTE_UNAVAILABLE','Read-only routed sell quote could not be validated',503)}finally{active--}
 }};
}
const send=(res,status,body)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body))};
export function productAPIPlugin({readByteReadback=createIpfsByteReadback(),getTransferStore=transferLedgerStore,getTerminalStore=terminalMarketStore,readDirectory=getDirectory,obsidian=createObsidianReader(),readMarket=createTokenMarketReader(),readResolution=createMarketResolver(),readLaunchMarket=createLaunchMarketReader({onObservation:j=>getTerminalStore().ingest(j.address,j.trades,{indexBlock:j.indexBlock})}),readHistory=createTokenHistoryReader(),readIdentity=createTokenIdentityReader()}={}){return {name:'rift-product-api',configureServer(server){
 const router=express.Router();router.use('/api/v1/product',(req,res,next)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');next()});
 router.get('/api/v1/product/ipfs-readback',async(req,res)=>{
  const abort=new AbortController(),cancel=()=>{if(!res.writableFinished)abort.abort()};res.once('close',cancel);
  try{const result=await readByteReadback(new URL(req.originalUrl||req.url,'http://rift.invalid').searchParams,{signal:abort.signal});if(!abort.signal.aborted)send(res,200,result)}catch(e){if(!abort.signal.aborted){if(e.status===429)res.setHeader('Retry-After',String(e.retryAfter||60));send(res,e.status||503,{code:'IPFS_READBACK_UNAVAILABLE',error:e.status?e.message:'IPFS byte readback unavailable'})}}finally{res.removeListener('close',cancel)}
 });
 router.get('/api/v1/product/identity/:address',async(req,res)=>{try{if(new URL(req.originalUrl||req.url,'http://rift.invalid').search)throw fail('QUERY','Identity lookup takes no query parameters');send(res,200,await readIdentity(req.params.address))}catch(e){if(e.status===429)res.setHeader('Retry-After','60');send(res,e.status||503,{code:'IDENTITY_UNAVAILABLE',error:e.status?e.message:'Token identity unavailable'})}});
 // Short conditional reads hold no stream/long-poll slots and never trigger ingestion or RPC.
 router.get('/api/v1/product/transfer-observation/:address',(req,res)=>{try{
  if(new URL(req.originalUrl||req.url,'http://rift.invalid').search)throw fail('QUERY','Transfer observation takes no query parameters');
  const body=getTransferStore().observation(req.params.address.toLowerCase()),etag='"'+createHash('sha256').update(JSON.stringify(body)).digest('hex')+'"';
  res.setHeader('ETag',etag);res.setHeader('X-Poll-After','10');
  if(req.headers['if-none-match']===etag){res.statusCode=304;return res.end()}
  send(res,200,body);
 }catch(e){send(res,e.status||400,{code:'TRANSFER_OBSERVATION_UNAVAILABLE',error:e.status?e.message:'Transfer observation unavailable'})}});
 router.get('/api/v1/product/transfer-archive/:address',(req,res)=>{try{
  const p=new URL(req.originalUrl||req.url,'http://rift.invalid').searchParams;
  if([...p.keys()].some(k=>!['before','limit','revision'].includes(k))||[...p.keys()].some(k=>p.getAll(k).length!==1))throw fail('QUERY','Only one before, limit and revision are supported');
  const cursor=p.get('before');if(cursor!==null&&!/^(0|[1-9]\d{0,15}):(0|[1-9]\d{0,15})$/.test(cursor))throw fail('QUERY','Invalid transfer cursor');
  if((cursor===null)!==!p.has('revision')||p.has('revision')&&!/^(0|[1-9]\d{0,15})$/.test(p.get('revision')))throw fail('QUERY','A transfer cursor requires its archive revision');
  const [block,index]=cursor===null?[null,null]:cursor.split(':').map(Number);
  send(res,200,getTransferStore().page(req.params.address.toLowerCase(),{beforeBlock:block,beforeLog:index,limit:p.has('limit')?Number(p.get('limit')):100,expectedRevision:p.has('revision')?Number(p.get('revision')):null}));
 }catch(e){send(res,e.status||400,{code:'TRANSFER_ARCHIVE_UNAVAILABLE',error:e.message})}});
 router.get('/api/v1/product/market-archive/:address',(req,res)=>{try{const p=new URL(req.originalUrl||req.url,'http://rift.invalid').searchParams;if([...p.keys()].some(k=>!['before','limit','revision'].includes(k))||p.getAll('before').length>1||p.getAll('limit').length>1||p.getAll('revision').length>1)throw fail('QUERY','Only one before, limit and revision are supported');if(p.has('before')!==p.has('revision')||p.has('revision')&&(!/^(0|[1-9]\d{0,15})$/.test(p.get('revision'))||!Number.isSafeInteger(Number(p.get('revision')))))throw fail('QUERY','An archive cursor requires its exact revision');const address=req.params.address.toLowerCase(),result=getTerminalStore().page(address,{before:p.get('before'),revision:p.has('revision')?Number(p.get('revision')):null,limit:p.has('limit')?Number(p.get('limit')):100});send(res,200,result)}catch(e){send(res,e.status||400,{code:'MARKET_ARCHIVE_UNAVAILABLE',error:e.message})}});
 router.get('/api/v1/product/market-resolution/:address',async(req,res)=>{try{if(new URL(req.originalUrl||req.url,'http://rift.invalid').search)throw fail('QUERY','Market resolution takes no query parameters');send(res,200,await readResolution(req.params.address))}catch(e){send(res,e.status||503,{code:'MARKET_RESOLUTION_UNAVAILABLE',error:e.message||'Market resolution unavailable'})}});
 router.get('/api/v1/product/launch-market/:address',async(req,res)=>{try{if(new URL(req.originalUrl||req.url,'http://rift.invalid').search)throw fail('QUERY','Launch market takes no query parameters');send(res,200,await readLaunchMarket(req.params.address))}catch(e){if(e.status===429)res.setHeader('Retry-After','30');send(res,e.status||503,{code:'LAUNCH_MARKET_UNAVAILABLE',error:e.message||'Launch market unavailable'})}});
 router.get('/api/v1/product/history/:address',async(req,res)=>{try{const params=new URL(req.originalUrl||req.url,'http://rift.invalid').searchParams;if([...params.keys()].some(k=>k!=='pool')||params.getAll('pool').length!==1)throw fail('QUERY','One pool parameter required');send(res,200,await readHistory(req.params.address,params.get('pool')))}catch(e){if(e.status===429)res.setHeader('Retry-After','60');send(res,e.status||503,{code:'HISTORY_UNAVAILABLE',error:e.status?e.message:'Historical candles unavailable'})}});
 router.get('/api/v1/product/prices',async(req,res)=>{try{const params=new URL(req.originalUrl||req.url,'http://rift.invalid').searchParams;if([...params.keys()].some(k=>k!=='addresses')||params.getAll('addresses').length!==1)throw fail('QUERY','One addresses parameter required');const addresses=params.get('addresses').split(',');if(!readMarket.batch)throw fail('MARKET_UNAVAILABLE','Batch pricing is not supported in this runtime',503);send(res,200,{schema:1,chainId:25,observations:await readMarket.batch(addresses),scope:'Public reference prices only; no wallet/balances are sent to the upstream market provider.'})}catch(e){if(e.status===429)res.setHeader('Retry-After','60');send(res,e.status||503,{code:'MARKET_UNAVAILABLE',error:e.status?e.message:'Batch pricing unavailable'})}});
 router.get('/api/v1/product/market/:address',async(req,res)=>{try{if(new URL(req.originalUrl||req.url,'http://rift.invalid').search)throw fail('QUERY','Market snapshot takes no query parameters');send(res,200,await readMarket(req.params.address))}catch(e){if(e.status===429)res.setHeader('Retry-After','60');send(res,e.status||503,{code:'MARKET_UNAVAILABLE',error:e.status?e.message:'Market snapshot unavailable'})}});
 router.get('/api/v1/product/tokens',async(req,res)=>{try{if(new URL(req.originalUrl||req.url,'http://rift.invalid').search)throw fail('QUERY','Token catalogue takes no query parameters');send(res,200,await obsidian.catalogue())}catch(e){if(e.status===429)res.setHeader('Retry-After','60');send(res,e.status||503,{code:e.code||'CATALOGUE_UNAVAILABLE',error:e.status?e.message:'Token catalogue unavailable'})}});
 router.get('/api/v1/product/capabilities',(req,res)=>send(res,200,productCapabilities()));
 router.get('/api/v1/product/discovery',async(req,res)=>{try{const params=new URL(req.originalUrl||req.url,'http://rift.invalid').searchParams;queryOf(params);send(res,200,buildProductDirectory(await readDirectory(),params))}catch(e){send(res,e.status||503,{code:e.code||'DIRECTORY_UNAVAILABLE',error:e.status?e.message:'Selected directory unavailable; no substitute figures'})}});
 router.post('/api/v1/product/quotes',express.json({limit:'2kb',strict:true}),async(req,res)=>{try{send(res,200,await obsidian.quote(req.body))}catch(e){if(e.status===429)res.setHeader('Retry-After','60');send(res,e.status||400,{code:e.code||'INVALID_QUOTE',error:e.status?e.message:'Invalid quote request'})}});
 router.post('/api/v1/product/sell-quotes',express.json({limit:'2kb',strict:true}),async(req,res)=>{try{send(res,200,await obsidian.sellQuote(req.body))}catch(e){if(e.status===429)res.setHeader('Retry-After','60');send(res,e.status||400,{code:e.code||'INVALID_SELL_QUOTE',error:e.status?e.message:'Invalid routed sell quote request'})}});
 router.use('/api/v1/product',(req,res)=>{const path=new URL(req.url,'http://rift.invalid').pathname.replace(/\/$/,'');const known=['/ipfs-readback','/capabilities','/discovery','/quotes','/sell-quotes','/tokens','/prices'].includes(path)||/^\/(?:market|history|identity|launch-market|market-resolution|market-archive|transfer-archive|transfer-observation)\/0x[\da-f]{40}$/i.test(path);send(res,known?405:404,{code:known?'METHOD':'NOT_FOUND',error:known?'Unsupported product method':'Unknown product operation'})});
 router.use((err,req,res,next)=>{if(!(req.originalUrl||req.url).startsWith('/api/v1/product'))return next(err);send(res,err.type==='entity.too.large'?413:400,{code:'INVALID_BODY',error:'Invalid or oversized JSON body'})});
 server.middlewares.use(router);
 }};}
