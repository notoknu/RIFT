// Public data daemon only. No wallet import, signing, approval or broadcasting.
import{transferLedgerStore}from'./transfer-ledger-store.js';import{createTransferAgreementRpc,DEFAULT_TRANSFER_PROVIDERS}from'./transfer-agreement-rpc.js';import{TransferIngestionService,validateTransferStreams}from'./transfer-ingestion-service.js';
const streams=validateTransferStreams(JSON.parse(process.env.TRANSFER_INDEX_STREAMS||'null')),providers=process.env.TRANSFER_READ_PROVIDERS?JSON.parse(process.env.TRANSFER_READ_PROVIDERS):DEFAULT_TRANSFER_PROVIDERS;
const interval=Number(process.env.TRANSFER_INDEX_INTERVAL_MS||30000);if(!Number.isInteger(interval)||interval<10000||interval>300000)throw Error('Transfer worker interval must be10000–300000ms');
// Validate providers before opening a database or configuring streams.
createTransferAgreementRpc({providers}).pause();
const store=transferLedgerStore(),service=new TransferIngestionService({store,streams,makeRpc:()=>createTransferAgreementRpc({providers})}),once=process.argv.includes('--once');
if(process.argv.slice(2).some(a=>a!=='--once'))throw Error('Only --once is accepted');let stopping=false,interrupt;
function stop(){stopping=true;interrupt?.()}process.on('SIGTERM',stop);process.on('SIGINT',stop);
try{do{const result=await service.cycle();console.log(JSON.stringify({event:'transfer-ingestion-cycle',...result}));if(once&&result.status==='blocked')process.exitCode=1;if(!once&&!stopping)await new Promise(resolve=>{const timer=setTimeout(()=>{interrupt=null;resolve()},interval);interrupt=()=>{clearTimeout(timer);interrupt=null;resolve()}})}while(!once&&!stopping)}finally{process.removeListener('SIGTERM',stop);process.removeListener('SIGINT',stop);service.close();store.close()}
