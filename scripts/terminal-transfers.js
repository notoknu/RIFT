// Explicit bounded read-only scan. No wallet, private key, signing or broadcasting code.
import{transferLedgerStore}from'../server/transfer-ledger-store.js';
import{scanTransferLedger}from'../server/transfer-ledger-scan.js';
import{ledgerAddress,ledgerBlock}from'../shared/transfer-ledger.js';
const [token,start,cycles='1']=process.argv.slice(2),count=Number(cycles);
if(process.argv.length>5||!/^(0|[1-9]\d*)$/.test(start||'')||!Number.isInteger(count)||count<1||count>20)throw Error('Usage: node scripts/terminal-transfers.js TOKEN EXPLICIT_START_BLOCK [1..20 cycles]');
ledgerAddress(token);ledgerBlock(Number(start));const store=transferLedgerStore();
try{store.configure(token,Number(start));for(let n=0;n<count;n++){const result=await scanTransferLedger({store,token});console.log(JSON.stringify(result));if(result.scannedBlocks===0)break}}finally{store.close()}
