// Receipt-backed ERC-20-shaped Transfer observations, not token-behaviour certification.
export const TRANSFER_TOPIC='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const ZERO_ADDRESS='0x'+'0'.repeat(40);
export function ledgerAddress(v){if(typeof v!=='string'||!/^0x[\da-f]{40}$/.test(v)||v===ZERO_ADDRESS)throw Error('Invalid ledger token');return v}
export function ledgerHash(v){if(typeof v!=='string'||!/^0x[\da-f]{64}$/.test(v))throw Error('Invalid ledger hash');return v}
export function ledgerBlock(v){if(!Number.isSafeInteger(v)||v<0)throw Error('Invalid ledger block');return v}
export function rpcInteger(v){if(typeof v!=='string'||!/^0x(?:0|[1-9a-f][\da-f]*)$/i.test(v))throw Error('Invalid RPC integer');const n=Number(BigInt(v));if(!Number.isSafeInteger(n))throw Error('RPC integer exceeds safe range');return n}
export function transferFromLog(log,{token,block,blockHash,transactionHash,transactionIndex}){
 ledgerAddress(token);ledgerHash(blockHash);ledgerHash(transactionHash);ledgerBlock(block);
 if(!log||log.removed===true||typeof log.address!=='string'||!/^0x[\da-f]{40}$/i.test(log.address))throw Error('Invalid receipt log');
 if(log.address.toLowerCase()!==token||log.topics?.[0]?.toLowerCase()!==TRANSFER_TOPIC)return null;
 if(!Array.isArray(log.topics)||log.topics.length!==3||!log.topics.slice(1).every(t=>typeof t==='string'&&/^0x0{24}[\da-f]{40}$/i.test(t))||!/^0x[\da-f]{64}$/i.test(log.data||''))throw Error('Unsupported or malformed token Transfer shape');
 if(log.blockHash?.toLowerCase()!==blockHash||log.transactionHash?.toLowerCase()!==transactionHash||rpcInteger(log.blockNumber)!==block||rpcInteger(log.transactionIndex)!==transactionIndex)throw Error('Transfer receipt identity mismatch');
 return{block,blockHash,transactionHash,transactionIndex,logIndex:rpcInteger(log.logIndex),from:'0x'+log.topics[1].slice(-40).toLowerCase(),to:'0x'+log.topics[2].slice(-40).toLowerCase(),amountRaw:BigInt(log.data).toString()};
}
export function validateTransferBlock(b,token){
 ledgerAddress(token);if(!b||b.chainId!==25)throw Error('Invalid transfer chain');ledgerBlock(b.number);ledgerHash(b.hash);ledgerHash(b.parentHash);
 if(!Number.isSafeInteger(b.timestamp)||b.timestamp<1577836800||!Number.isSafeInteger(b.transactionCount)||b.transactionCount<0||b.transactionCount>8192||!Array.isArray(b.transfers)||b.transfers.length>10000)throw Error('Invalid transfer block');
 let previous=-1;for(const t of b.transfers){if(t.block!==b.number||t.blockHash!==b.hash||!Number.isInteger(t.transactionIndex)||t.transactionIndex<0||t.transactionIndex>=b.transactionCount||!Number.isSafeInteger(t.logIndex)||t.logIndex<=previous||!/^0x[\da-f]{40}$/.test(t.from)||!/^0x[\da-f]{40}$/.test(t.to)||typeof t.amountRaw!=='string'||!/^\d{1,78}$/.test(t.amountRaw)||BigInt(t.amountRaw)>=(1n<<256n))throw Error('Invalid transfer observation');ledgerHash(t.transactionHash);previous=t.logIndex}
 if(b.agreement){const a=b.agreement;if(a.mode!=='all-configured-endpoints'||!Array.isArray(a.providers)||a.providers.length<2||a.providers.length>3||new Set(a.providers.map(p=>p.id)).size!==a.providers.length||new Set(a.providers.map(p=>p.failureDomain)).size!==a.providers.length||a.providers.some(p=>!/^[-a-z\d_]{1,64}$/i.test(p.id||'')||!/^[-a-z\d_.]{1,100}$/i.test(p.failureDomain||''))||!/^[a-f\d]{64}$/.test(a.providerSetDigest||'')||!/^[a-f\d]{64}$/.test(a.receiptsDigest||''))throw Error('Invalid transfer agreement evidence')}
 return b;
}
