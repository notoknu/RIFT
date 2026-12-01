import {useEffect,useState,useRef} from 'react';
const tabs={Terminal:'/terminal',Discover:'/discover',Collections:'/collections',Launch:'/create','Buy & sell':'/market',Liquidity:'/liquidity',Portfolio:'/account',Tokens:'/tokens',Explore:'/explore',Community:'/community',Projects:'/projects','My projects':'/workspace',Favorites:'/favorites',Activity:'/activity',About:'/about'};
export const tabPath=tab=>tabs[tab]||'/discover';
export function parseRoute(location){
 const path=location.pathname.replace(/\/$/,'')||'/',query=new URLSearchParams(location.search);let match;
 if(path==='/'&&query.has('drop'))return {path,tab:'Launch',kind:'tab'};
 if(path==='/'||path==='/discover')return {path,tab:'Discover',kind:'tab'};
 if(path==='/terminal')return {path,tab:'Terminal',kind:'terminal'};
 if((match=path.match(/^\/terminal\/25\/(0x[\da-f]{40})$/i)))return {path,tab:'Terminal',kind:'terminal',address:match[1].toLowerCase()};
 if(path==='/tokens')return {path,tab:'Tokens',kind:'token-market'};
 for(const [tab,p]of Object.entries(tabs))if(path===p)return {path,tab,kind:'tab',collection:query.get('collection')||''};
 if((match=path.match(/^\/projects\/([a-f0-9]{64})$/)))return {path,tab:'Project',kind:'project',projectId:match[1]};
 if((match=path.match(/^\/tokens\/25\/(0x[\da-f]{40})$/i)))return {path,tab:'Tokens',kind:'token-market',address:match[1].toLowerCase()};
 if(path==='/create/token')return {path,tab:'Token identity',kind:'token-create'};
 if(path==='/search')return {path,tab:'Collections',kind:'search',query:query.get('q')||''};
 if((match=path.match(/^\/collection\/(0x[\da-f]{40})$/i)))return {path,tab:'Collections',kind:'collection',address:match[1].toLowerCase()};
 if((match=path.match(/^\/profile\/(0x[\da-f]{40})$/i)))return {path,tab:'Portfolio',kind:'profile',address:match[1].toLowerCase()};
 if((match=path.match(/^\/assets\/25\/(0x[\da-f]{40})\/([0-9]{1,78})$/i))&&BigInt(match[2])<2n**256n)return {path,tab:'Item',kind:'item',address:match[1].toLowerCase(),tokenId:BigInt(match[2]).toString(),standard:query.get('standard')==='ERC-1155'?'ERC-1155':'ERC-721'};
 return {path,tab:'Not found',kind:'notfound'};
}
export function useRoute(){const [route,Route]=useState(()=>parseRoute(location)),current=useRef(location.pathname+location.search);useEffect(()=>{const listener=()=>{const path=location.pathname+location.search,event=new CustomEvent('rift:before-navigate',{cancelable:true,detail:{path}});if(!dispatchEvent(event)){history.pushState({},'',current.current);return}current.current=path;Route(parseRoute(location))};const queryUpdate=()=>{current.current=location.pathname+location.search};addEventListener('rift:route-query-updated',queryUpdate);addEventListener('popstate',listener);return()=>{removeEventListener('popstate',listener);removeEventListener('rift:route-query-updated',queryUpdate)}},[]);const navigate=path=>{if(location.pathname+location.search!==path){const event=new CustomEvent('rift:before-navigate',{cancelable:true,detail:{path}});if(!dispatchEvent(event))return false;history.pushState({},'',path)}current.current=location.pathname+location.search;Route(parseRoute(location));return true};return [route,navigate]}
