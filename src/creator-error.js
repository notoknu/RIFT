// Recovery guidance only; never automatically retries a wallet request.
export function creatorError(error){
 const text=String(error?.shortMessage||error?.message||error||'Unknown error'),lower=text.toLowerCase();
 if(error?.code===4001||error?.code==='ACTION_REJECTED'||/user rejected|user denied|cancelled|canceled/.test(lower))return 'Wallet action cancelled. Your draft remains here; no automatic retry. Check transaction history if a hash was already submitted.';
 if(/wrong network|chain mismatch|switch.*cronos/.test(lower))return 'Wallet network mismatch. Switch to Cronos mainnet (25), then review again. No automatic transaction retry.';
 if(/insufficient funds|not enough funds/.test(lower))return 'Insufficient CRO for value plus gas. Check the full estimate and your balance. Free mint still requires network gas.';
 if(/timeout|timed out|uncertain|pending|replacement/.test(lower))return 'Transaction or provider status is uncertain. Check the recorded hash and refresh transaction history before retrying; a request may already have been submitted.';
 if(/artifact unavailable|not configured|disabled/.test(lower))return 'A required service or contract configuration is unavailable. Keep a local draft and retry only after configuration is restored. No production feature has been enabled.';
 return text+' Review your settings and connection before retrying. No automatic wallet action was taken by this error message.';
}
