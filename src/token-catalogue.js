// Public identity cache only: never stores wallets, balances, sessions or signing authority.
import {productRequest} from './product-client.js';
export const NATIVE_ADDRESS='0x'+'0'.repeat(40);
let cached=null,pending=null;
export function validateCatalogue(j){
 if(j?.schema!==1||j.chainId!==25||!Array.isArray(j.tokens)||j.tokens.length>10000||!Number.isFinite(Date.parse(j.expiresAt))||!Number.isFinite(Date.parse(j.observedAt)))throw Error('Invalid token catalogue');
 const seen=new Set();for(const t of j.tokens){if(t.chainId!==25||!/^0x[a-f0-9]{40}$/.test(t.address)||seen.has(t.address)||!Number.isInteger(t.decimals)||t.decimals<0||t.decimals>36||typeof t.name!=='string'||t.name.length>160||typeof t.symbol!=='string'||!t.symbol||t.symbol.length>32||t.kind!==(t.address===NATIVE_ADDRESS?'native':'fungible-token')||(t.logo!==null&&!/^\/api\/wallet-art\?id=[a-f0-9]{64}$/.test(t.logo)))throw Error('Invalid token identity');seen.add(t.address)}return j;
}
export async function tokenCatalogue(){if(cached&&Date.parse(cached.expiresAt)>Date.now())return cached;if(pending)return pending;pending=productRequest('tokens').then(validateCatalogue).then(j=>{cached=j;return j}).finally(()=>{pending=null});return pending}
export function searchTokens(tokens,query,{exclude=[],limit=60}={}){const q=query.trim().toLowerCase();return tokens.filter(t=>!exclude.includes(t.address)&&(!q||[t.name,t.symbol,t.address].some(v=>v.toLowerCase().includes(q)))).sort((a,b)=>{const rank=t=>t.address===q?0:t.symbol.toLowerCase()===q?1:t.symbol.toLowerCase().startsWith(q)?2:3;return rank(a)-rank(b)||a.symbol.localeCompare(b.symbol)||a.address.localeCompare(b.address)}).slice(0,limit)}
