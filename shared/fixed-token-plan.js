import{AbiCoder,Interface,formatUnits,parseUnits,keccak256,toUtf8Bytes}from'ethers';
import artifact from'./fixed-token-artifact.json' with{type:'json'};
import{assetAddress,validateTokenDraft,draftRevision,CRO_CEILING}from'./product-domain.js';
export const FIXED_TOKEN_ARTIFACT=artifact;
export const FIXED_TOKEN_FACTORY_ABI=new Interface(artifact.factory.abi);
const MAX=10n**30n;
export function fixedSupplyRaw(value){if(typeof value!=='string'||value.length>40||!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,18})?$/.test(value))throw Error('Supply must be a plain decimal with at most 18 fractional places');const raw=parseUnits(value,18);if(raw<1n||raw>MAX)throw Error('Fixed supply must be between one base unit and 1 trillion tokens');return raw.toString()}
export function buildFixedSupplyPlan({identity,supply,creator,factory=null}={}){
 const clean=validateTokenDraft(identity);if(!clean.name||new TextEncoder().encode(clean.name).length>32||!clean.symbol)throw Error('A nonempty name (up to 32 UTF-8 bytes) and symbol are required for this contract template');
 const creatorAddress=assetAddress(creator),factoryAddress=factory?assetAddress(factory):null,supplyRaw=fixedSupplyRaw(supply),identityHash=draftRevision(clean),configuration={name:clean.name,symbol:clean.symbol,supply:supplyRaw,identityHash};
 const configurationHash=factoryAddress?keccak256(AbiCoder.defaultAbiCoder().encode(['uint256','address','address','string','string','uint256','bytes32'],[25,factoryAddress,creatorAddress,clean.name,clean.symbol,supplyRaw,identityHash])):null;
 const body={format:'rift-fixed-supply-plan',schema:1,chainId:25,model:'fixed-supply-erc20',templateVersion:1,identity:clean,identityHash,supply:formatUnits(supplyRaw,18),supplyRaw,decimals:18,creator:creatorAddress,factory:factoryAddress,configuration,configurationHash,templateRuntimeHash:artifact.factory.runtimeHash,compilerInputHash:artifact.standardInputHash,transaction:factoryAddress?{from:creatorAddress,to:factoryAddress,value:'0',data:FIXED_TOKEN_FACTORY_ABI.encodeFunctionData('create',[configuration])}:null,policy:artifact.policy,reviewed:false,executionEnabled:false,notice:'Candidate fixed-supply preparation only. All initial supply goes to the transaction caller. No bonding curve, opening buy, automatic liquidity, owner minting, taxes or production execution release. Identity commitment is not an authenticity or security endorsement.'};
 return{...body,planId:keccak256(toUtf8Bytes(JSON.stringify(body)))};
}
export function validateFixedSupplyPlan(plan){if(!plan||plan.format!=='rift-fixed-supply-plan'||plan.schema!==1||plan.chainId!==25)throw Error('Invalid fixed-supply plan format');const expected=buildFixedSupplyPlan({identity:plan.identity,supply:plan.supply,creator:plan.creator,factory:plan.factory});if(JSON.stringify(plan)!==JSON.stringify(expected))throw Error('Fixed-supply plan changed or does not match this candidate build');return expected}
export function boundFixedSupplyGas({gasEstimate,gasPrice,balanceWei}){
 for(const v of[gasEstimate,gasPrice,balanceWei])if(typeof v!=='bigint'||v<0n)throw Error('Invalid fixed-supply simulation funding');
 if(gasEstimate<1n||gasEstimate>8000000n||gasPrice<1n||gasPrice>10n**15n)throw Error('Fixed-supply simulation gas outside supported bounds');
 const gasLimit=(gasEstimate*125n+99n)/100n,maxFeePerGas=(gasPrice*120n+99n)/100n,maximumTotalWei=gasLimit*maxFeePerGas;
 if(maximumTotalWei>CRO_CEILING)throw Error('Bounded gas exceeds standing 1 CRO total ceiling');if(balanceWei<maximumTotalWei)throw Error('Insufficient CRO for bounded deployment gas');
 return{gasLimit:gasLimit.toString(),gasPrice:gasPrice.toString(),maxFeePerGas:maxFeePerGas.toString(),maximumTotalWei:maximumTotalWei.toString(),platformFeeWei:'0',purchaseWei:'0',approvalGasWei:'0',executionEnabled:false};
}

export function expectedFixedTokenRuntime(identityHash){
 if(typeof identityHash!=='string'||!/^0x[\da-f]{64}$/.test(identityHash))throw Error('Invalid token identity immutable');
 let code=artifact.token.runtimeBytecode;const refs=artifact.token.identityImmutableReferences;if(!Array.isArray(refs)||refs.length<1||refs.length>16||!/^0x(?:[\da-f]{2})+$/.test(code))throw Error('Candidate token runtime artifact unavailable');
 const occupied=new Set();for(const ref of refs){if(!Number.isSafeInteger(ref.start)||ref.start<0||ref.length!==32||2+(ref.start+32)*2>code.length)throw Error('Invalid token immutable range');for(let i=ref.start;i<ref.start+32;i++){if(occupied.has(i))throw Error('Overlapping token immutable ranges');occupied.add(i)}const offset=2+ref.start*2;code=code.slice(0,offset)+identityHash.slice(2)+code.slice(offset+64)}return code;
}
