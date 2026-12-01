import{ledgerAddress,ledgerBlock,ledgerHash}from'./transfer-ledger.js';
export function transferCheckpoint(address,status){
 ledgerAddress(address);
 if(status!==null){if(!status||status.token!==address)throw Error('Transfer checkpoint identity mismatch');ledgerBlock(status.start_block);ledgerBlock(status.revision);if(status.head===null){if(status.head_hash!==null)throw Error('Invalid empty checkpoint')}else{ledgerBlock(status.head);ledgerHash(status.head_hash);if(status.head<status.start_block)throw Error('Invalid checkpoint range')}}
 return ['v1',address,status?.start_block??'-',status?.revision??'-',status?.head??'-',status?.head_hash??'-'].join(':');
}
export function validateTransferObservation(value,address){
 if(value?.schema!==1||value.chainId!==25||value.address!==address||value.completeWalletHistory!==false||value.delivery!=='coalesced-snapshot-invalidation'||value.checkpoint!==transferCheckpoint(address,value.status))throw Error('Invalid Transfer observation');
 const i=value.ingestion;if(!i||typeof i!=='object')throw Error('Invalid ingestion observation');
 if(i.worker!==null){const w=i.worker;if(!w||!['published','receipts-staged','caught-up','reorg-recovered','blocked','stopped'].includes(w.status)||!Number.isSafeInteger(w.checked_at)||w.checked_at<0||w.code!==null&&!/^TRANSFER_[A-Z_]{1,70}$/.test(w.code))throw Error('Invalid worker observation')}
 if(i.staging!==null){const s=i.staging;if(!s||s.published!==false)throw Error('Invalid staging observation');for(const k of['block','processedTransactions','totalTransactions','updatedAt'])ledgerBlock(s[k]);if(s.processedTransactions>s.totalTransactions||s.totalTransactions>8192)throw Error('Invalid staging progress')}
 return value;
}
