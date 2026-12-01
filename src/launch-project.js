import {keccak256,toUtf8Bytes} from 'ethers';
import {normalizeLaunchDraft} from './launch-draft.js';
import {validateDraft,workspaceAccount} from './device-workspace.js';
import {projectRecordSummary} from './project-journey.js';
export const LAUNCH_DEFAULTS={name:'',symbol:'',description:'',externalUrl:'',collectionImage:'',collectionBanner:'',imageDirectory:'',supply:100,walletLimit:2,txLimit:2,price:'0',start:'',end:'',allowlistEnd:'',root:'',content:'',royalty:0};
function ordered(v){if(Array.isArray(v))return v.map(ordered);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])]));return v}
export function projectSnapshot(document){const clean=normalizeLaunchDraft(validateDraft(document));return validateDraft({...clean,config:{...LAUNCH_DEFAULTS,...clean.config}})}
export function projectRevision(document){return keccak256(toUtf8Bytes(JSON.stringify(ordered(projectSnapshot(document)))))}
export function projectBundle(document,{wallet='',deployment=null,now=()=>new Date().toISOString()}={}){const snapshot=projectSnapshot(document);return {format:'rift-creator-project',schema:1,chainId:25,profile:workspaceAccount(wallet),createdAt:now(),revision:projectRevision(snapshot),snapshot,deploymentReference:projectRecordSummary(deployment),evidenceBinding:projectEvidenceBinding(snapshot,deployment),notice:'Configuration backup only. Artwork binaries, secrets, server account state, complete compiler artifacts and pinning proofs are not included. Deployment reference is unverified; importing does not submit anything.'}}
export function readProjectBundle(value,wallet=''){
 if(!value||value.format!=='rift-creator-project'||value.schema!==1||value.chainId!==25||value.profile!==workspaceAccount(wallet))throw Error('Project format, chain or selected profile mismatch');
 const snapshot=projectSnapshot(value.snapshot);if(value.revision!==projectRevision(snapshot))throw Error('Project revision mismatch; no settings restored');return snapshot;
}
export function announceProjectSaved(document,wallet=''){dispatchEvent(new CustomEvent('rift:project-saved',{detail:{profile:workspaceAccount(wallet),revision:projectRevision(document)}}))}

export function projectEvidenceBinding(document,record){
 const reference=projectRecordSummary(record);if(!reference)return {state:'no-reference',onChainVerified:false};
 if(!/^0x[\da-f]{64}$/i.test(record.projectRevision||''))return {state:'legacy-unbound-reference',onChainVerified:false};
 const revision=projectRevision(document);return {state:revision===record.projectRevision?'local-revision-match':'different-project-revision',projectRevision:revision,recordedRevision:record.projectRevision,bytecodeHash:/^0x[\da-f]{64}$/i.test(record.bytecodeHash||'')?record.bytecodeHash:null,onChainVerified:false,notice:'Local configuration binding only. A matching revision or bytecode hash is not independent receipt, runtime, ownership or persistence verification.'};
}
