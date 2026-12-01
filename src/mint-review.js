import {Contract,formatEther,isAddress,keccak256} from 'ethers';

const prepared=new WeakMap();
export async function prepareMintReview({signer,address,abi,quantity,proof,now=Date.now,contractFactory=(a,b,s)=>new Contract(a,b,s)}) {
  if(!isAddress(address))throw Error('Invalid mint contract');
  if(!/^[1-9][0-9]{0,5}$/.test(String(quantity)))throw Error('Invalid mint quantity');
  const count=BigInt(quantity);
  if(!Array.isArray(proof)||proof.length>64||proof.some(value=>typeof value!=='string'||!/^0x[0-9a-f]{64}$/i.test(value)))throw Error('Invalid or oversized allowlist proof');
  if(Number((await signer.provider.getNetwork()).chainId)!==25)throw Error('Mint requires Cronos chain 25');
  const wallet=await signer.getAddress();if(!isAddress(wallet))throw Error('Invalid mint wallet');
  const code=await signer.provider.getCode(address);if(code==='0x')throw Error('Mint contract has no code');const runtimeHash=keccak256(code);
  const contract=contractFactory(address,abi,signer);
  const [paused,start,end,total,max,limit,txLimit,minted,price]=await Promise.all([
    contract.paused(),contract.start(),contract.end(),contract.totalMinted(),contract.maxSupply(),contract.walletLimit(),contract.txLimit(),contract.mintedBy(wallet),contract.mintPrice(),
  ]);
  const head=await signer.provider.getBlock('latest');
  if(!Number.isSafeInteger(head?.timestamp)||head.timestamp<0)throw Error('Chain timestamp unavailable; retry explicitly');
  const time=BigInt(head.timestamp);
  if(paused)throw Error('Mint is paused');
  if(time<BigInt(start)||(BigInt(end)!==0n&&time>=BigInt(end)))throw Error('Mint is not live');
  if(count>BigInt(txLimit))throw Error('Mint exceeds transaction limit');
  if(BigInt(total)+count>BigInt(max))throw Error('Insufficient remaining collection supply');
  if(BigInt(minted)+count>BigInt(limit))throw Error('Mint exceeds remaining wallet allowance');
  const value=BigInt(price)*count;if(value<0n)throw Error('Invalid mint price');
  const args=[count,[...proof],{value}];
  await contract.mint.staticCall(...args);
  const gas=await contract.mint.estimateGas(...args),fees=await signer.provider.getFeeData();
  const rate=fees.maxFeePerGas??fees.gasPrice;
  if(typeof gas!=='bigint'||gas<=0n||typeof rate!=='bigint'||rate<=0n)throw Error('Network fee estimate unavailable');
  const gasLimit=(gas*120n+99n)/100n,networkFee=gasLimit*rate,totalMaximum=value+networkFee;
  const overrides={value,gasLimit};if(fees.maxFeePerGas!==null&&fees.maxFeePerGas!==undefined){if(typeof fees.maxPriorityFeePerGas!=='bigint'||fees.maxPriorityFeePerGas<0n||fees.maxPriorityFeePerGas>rate)throw Error('Invalid network priority fee');overrides.maxFeePerGas=rate;overrides.maxPriorityFeePerGas=fees.maxPriorityFeePerGas}else overrides.gasPrice=rate;
  if(await signer.provider.getBalance(wallet)<totalMaximum)throw Error('Insufficient CRO for mint price plus estimated gas');
  const boundArgs=Object.freeze([count,Object.freeze([...proof]),Object.freeze(overrides)]),expiresAt=now()+60000;
  const review={signer,contract,args:boundArgs,wallet,address,quantity:count,value,gas,gasLimit,rate,networkFee,totalMaximum,runtimeHash,expiresAt,
    text:[
      'Mint '+count+' NFT(s) on Cronos MAINNET?',
      'Contract: '+address,
      'Wallet: '+wallet,
      'Mint price total: '+formatEther(value)+' CRO',
      'Maximum gas units: '+gasLimit+' (20% estimate buffer)',
      'Maximum network fee: '+formatEther(networkFee)+' CRO',
      'Maximum total: '+formatEther(totalMaximum)+' CRO',
      'RIFT platform fee: 0 CRO. A zero mint price does not remove gas costs.',
      'Review expires in60 seconds. Changed wallet/network/runtime/fee capacity requires a new review. Transaction gas/fee overrides are bounded; inspect the wallet request. Simulation is not an audit or a guarantee of success.',
    ].join('\n'),
  };prepared.set(review,{now,used:false});return Object.freeze(review);
}

// Confirmation and a second simulation are explicit; never retry a value action.
export async function confirmMintReview(review,confirmAction=globalThis.confirm) {
  const state=prepared.get(review);if(!state||state.used)throw Error('Mint review is unknown or already used; prepare again');state.used=true;
  if(state.now()>review.expiresAt)throw Error('Mint review expired; prepare again');
  if(!await confirmAction(review.text))throw Error('Mint review declined');
  if(state.now()>review.expiresAt)throw Error('Mint review expired; prepare again');
  if(Number((await review.signer.provider.getNetwork()).chainId)!==25||(await review.signer.getAddress()).toLowerCase()!==review.wallet.toLowerCase())throw Error('Mint wallet or network changed; review again');
  if(keccak256(await review.signer.provider.getCode(review.address))!==review.runtimeHash)throw Error('Mint runtime changed; review again');
  await review.contract.mint.staticCall(...review.args);
  const gas=await review.contract.mint.estimateGas(...review.args),fees=await review.signer.provider.getFeeData(),rate=fees.maxFeePerGas??fees.gasPrice;
  if(typeof gas!=='bigint'||gas<=0n||gas>review.gasLimit||typeof rate!=='bigint'||rate<=0n||rate>review.rate)throw Error('Mint gas/fee exceeds reviewed ceiling; prepare again');
  if(await review.signer.provider.getBalance(review.wallet)<review.totalMaximum)throw Error('Insufficient CRO for reviewed mint maximum total');
  if(state.now()>review.expiresAt||Number((await review.signer.provider.getNetwork()).chainId)!==25||(await review.signer.getAddress()).toLowerCase()!==review.wallet.toLowerCase())throw Error('Mint review expired or wallet/network changed; prepare again');
  return review;
}
