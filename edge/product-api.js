import{edgeTokenIdentity}from'./token-identity.js';
import{buildProductDirectory,directoryQuery}from'../shared/product-directory.js';
import{productCapabilities}from'../shared/product-domain.js';
import{PRODUCT_FEATURES}from'../shared/product-support-contract.js';
import{edgeDirectory}from'./public-reads.js';
import{edgePublicReadAdmission}from'./public-read-admission.js';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(body,status=200)=>Response.json(body,{status,headers});
function knownPath(path){return PRODUCT_FEATURES.find(f=>f.id==='product').routes.some(r=>r.path&&new RegExp('^'+r.path.replace(/\{address\}/g,'0x[\\da-fA-F]{40}')+'/?$').test(path))}
export async function edgeProductAPI(request,env,{readIdentity=edgeTokenIdentity,readDirectory=edgeDirectory,admit=edgePublicReadAdmission}={}){
 const u=new URL(request.url);if(!u.pathname.startsWith('/api/v1/product/'))return null;const path=u.pathname.replace(/\/$/,'');const identity=path.match(/^\/api\/v1\/product\/identity\/(0x[\da-fA-F]{40})$/);
 if(!identity&&!['/api/v1/product/capabilities','/api/v1/product/discovery'].includes(path))return knownPath(path)?json({code:'WORKER_PRODUCT_OPERATION_UNSUPPORTED',error:'This product operation is not implemented in Worker. No Node/RPC fallback or empty result was substituted.'},501):json({code:'NOT_FOUND',error:'Unknown product operation'},404);
 if(request.method!=='GET')return json({code:'METHOD',error:'GET required'},405);
 try{
  if((identity||path.endsWith('/capabilities'))&&u.search)throw Object.assign(Error('Capabilities take no query parameters'),{status:400,code:'QUERY'});
  if(path.endsWith('/discovery'))directoryQuery(u.searchParams);
  if(!env.DB||!env.PUBLIC_ORIGIN)return json({code:'WORKER_CONFIGURATION_REQUIRED',error:'Worker product reads require D1 and exact PUBLIC_ORIGIN configuration'},503);
  const denied=await admit(request,env);if(denied)return denied;
  if(identity)return json(await readIdentity(env,identity[1],{signal:request.signal}));
  if(path.endsWith('/capabilities')){const value=productCapabilities();return json({...value,runtime:'worker',productReadRoutes:['capabilities','discovery','identity/{address}'],modules:value.modules.map(m=>m.id==='obsidian'?{...m,readAvailable:false,reason:'Indicative quote/catalogue product adapter is Node-only; no Worker execution or substitute quote.'}:m),scope:'Source capabilities, bounded directory and anchored token identity reads only. Configuration, provider freshness and complete Node/Worker product parity are not certified.'})}
  return json(buildProductDirectory(await readDirectory(env),u.searchParams));
 }catch(e){return json({code:identity?'IDENTITY_UNAVAILABLE':e.status?e.code||'QUERY':'DIRECTORY_UNAVAILABLE',error:e.status?e.message:'Selected directory unavailable in this runtime; no substitute figures'},e.status||503)}
}
