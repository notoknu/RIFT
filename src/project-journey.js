import {launchWorkflow} from './launch-workflow.js';
export const JOURNEY_STEPS=[{id:'home',title:'Project home'},{id:'art',title:'Choose artwork'},{id:'details',title:'Collection details'},{id:'review',title:'Review & deploy'},{id:'operate',title:'Operate & recover'}];
// Navigation is preparation only. The existing deployment validator remains authoritative.
export function journeyGate(step,input){
 const rows=launchWorkflow(input).rows,prepared=id=>rows.find(r=>r.id===id)?.state==='prepared';
 if(step==='details'&&Number(input.mode)===1&&!input.svg)return 'Upload or draw your SVG before continuing.';
 if(step==='review'){
  if(!prepared('identity'))return 'Enter a valid collection name and symbol.';
  if(!prepared('economics'))return 'Check supply, wallet limits, mint price and royalty.';
  if(Number(input.mode)===1&&!input.svg)return 'Select your SVG artwork.';
  if(Number(input.mode)===2&&!/^ipfs:\/\/[^/]+\/$/.test(input.config.content?.trim()||''))return 'Enter the pinned metadata directory URI. Full validation still runs before deployment.';
 }
 return '';
}
export function projectRecordSummary(record){
 if(!record||record.chainId!==25||!/^0x[\da-f]{40}$/i.test(record.address||'')||!/^0x[\da-f]{64}$/i.test(record.transactionHash||''))return null;
 return {address:record.address,hash:record.transactionHash,name:record.config?.name||'Recorded deployment',status:'Local reference · recheck receipt on-chain'};
}
