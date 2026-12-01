import {createProjectService} from './project-service.js';
import {isAddress,getAddress,verifyMessage,hashMessage} from 'ethers';
import {validateIPFS,validateTraits} from './metadata.js';
import {profileDocument} from './profile-document.js';
const JSON_HEADERS={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,'0')).join('')}
class Failure extends Error {constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new Failure(status,message)};
const address=value=>{if(typeof value!=='string'||!isAddress(value))fail(400,'Invalid Cronos address');return value.toLowerCase()};
const text=(v,max,name)=>{if(typeof v!=='string'||v.length>max)fail(400,'Invalid '+name);return v};
const uri=value=>{if(!value)return '';text(value,512,'artwork URI');try{validateIPFS(value);return value}catch{fail(400,'Artwork must use public ipfs:// content')}};
export async function boundedBytes(request,max){
 const length=request.headers.get('Content-Length');if(length&&Number(length)>max)fail(413,'Request body too large');
 const reader=request.body?.getReader();if(!reader)return new Uint8Array();const chunks=[];let count=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>max)fail(413,'Request body too large');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
 const out=new Uint8Array(count);let offset=0;for(const part of chunks){out.set(part,offset);offset+=part.length}return out;
}
async function json(request){if(!request.headers.get('Content-Type')?.startsWith('application/json'))fail(415,'application/json required');try{return JSON.parse(new TextDecoder().decode(await boundedBytes(request,32768)))}catch(e){if(e instanceof Failure)throw e;fail(400,'Invalid JSON')}}
function draftDocument(doc){
 if(!doc||typeof doc!=='object'||Array.isArray(doc))fail(400,'Draft document required');
 if(![0,1,2].includes(doc.mode))fail(400,'Unsupported storage mode');
 if(doc.svg!==undefined&&(typeof doc.svg!=='string'||new TextEncoder().encode(doc.svg).length>12000))fail(400,'Invalid draft SVG');
 if(doc.metadataOverrides!==undefined&&(!doc.metadataOverrides||typeof doc.metadataOverrides!=='object'||Array.isArray(doc.metadataOverrides)))fail(400,'Invalid draft metadata overrides');
 const config=doc.config;if(!config||typeof config!=='object'||Array.isArray(config))fail(400,'Draft config required');
 const serialized=JSON.stringify({mode:doc.mode,config,svg:doc.svg||'',metadataOverrides:doc.metadataOverrides||{}});
 if(new TextEncoder().encode(serialized).length>24000)fail(413,'Draft exceeds 24 KiB. Artwork files/proofs stay on your device.');
 // Reject credentials anywhere in JSON keys, including nested objects.
 let nodes=0;const check=(value,depth=0)=>{if(++nodes>5000||depth>32)fail(400,'Draft nesting exceeds bounds');if(!value||typeof value!=='object')return;for(const [key,v]of Object.entries(value)){if(/private.?key|seed.?phrase|mnemonic|password|jwt|api.?key|secret/i.test(key)||['__proto__','constructor','prototype'].includes(key))fail(400,'Secrets/unsafe keys must not be saved in drafts');check(v,depth+1)}};check(doc);
 return serialized;
}
/** Portable Web Request/Response handler. D1 binding or localD1 adapter required.
 * chain.verify1271 and chain.register are injected and never accept client identity claims.
 */
export function createCreatorService({db,origin,chain,uploadProvider,uploadBytes=0,uploadFiles=0,sessionTransport='cookie',projectUpdatesEnabled=false,now=()=>Date.now(),logger=()=>{}}){
 if(!['cookie','bearer'].includes(sessionTransport))throw Error('Unsupported creator session transport');
 const bearer=sessionTransport==='bearer',sessionSeconds=bearer?3600:86400;
 const canonical=new URL(origin);if(canonical.origin!==origin||canonical.username||canonical.password||(!['https:'].includes(canonical.protocol)&&!['localhost','127.0.0.1'].includes(canonical.hostname)))throw Error('PUBLIC_ORIGIN must be an exact HTTPS origin (HTTP only for loopback development)');
 const secure=canonical.protocol==='https:',cookieName=secure?'__Host-rift_session':'rift_session_dev';
 const query=(sql,...params)=>db.prepare(sql).bind(...params);
 const cookie=(token,maxAge)=>`${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure?'; Secure':''}`;
 async function session(request){
  const token=bearer?request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]:request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  if(!token||!/^\w{64}$/.test(token))fail(401,'Sign in with your wallet first');
  const hash=await digest(token),s=await query('SELECT address,expires FROM creator_sessions WHERE hash=?',hash).first();
  if(!s||s.expires<=now())fail(401,'Wallet session expired');if(request.headers.has('X-Rift-Profile')&&request.headers.get('X-Rift-Profile')!=='25:'+s.address)fail(409,'Selected account no longer matches the authenticated session; no account action performed');return {...s,hash};
 }
 const respond=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{...JSON_HEADERS,...headers}});
 const projects=createProjectService({db,session,json,respond,fail,random,now,updatesEnabled:projectUpdatesEnabled});
 async function handle(request){
  const url=new URL(request.url),path=url.pathname.replace(/\/$/,''),method=request.method;
  if(!path.startsWith('/api/v1/'))return null;
  try{
   if(!['GET','POST','PATCH','PUT','DELETE'].includes(method))fail(405,'Method not allowed');
   if(bearer){
    if(!secure||request.headers.get('Origin')!==origin)fail(403,'Exact HTTPS frontend origin required');
   }else if(method!=='GET'){
    if(request.headers.get('Origin')!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'Same-origin request required');
   }
   const projectResult=await projects.handle(request);if(projectResult)return projectResult;
   if(path==='/api/v1/auth/nonce'&&method==='POST'){
    const data=await json(request),wallet=address(data.address),nonce=random(),issued=now(),expires=issued+300000;
    const message=`${canonical.host} wants you to sign in with your Ethereum account:\n${getAddress(wallet)}\n\nSign in to RIFT on Cronos. This does not authorize transfers or spending.\n\nURI: ${origin}\nVersion: 1\nChain ID: 25\nNonce: ${nonce}\nIssued At: ${new Date(issued).toISOString()}\nExpiration Time: ${new Date(expires).toISOString()}`;
    await query('DELETE FROM creator_nonces WHERE nonce IN (SELECT nonce FROM creator_nonces WHERE expires<? LIMIT 100)',issued).run();
    const count=await query('SELECT COUNT(*) AS n FROM creator_nonces WHERE address=? AND expires>?',wallet,issued).first();if(count.n>=5)fail(429,'Too many wallet challenges; wait five minutes');
    const inserted=await query('INSERT INTO creator_nonces(nonce,address,message,expires) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM creator_nonces WHERE address=? AND expires>?)<5 RETURNING nonce',nonce,wallet,message,expires,wallet,issued).first();if(!inserted)fail(429,'Too many wallet challenges; wait five minutes');return respond({nonce,message,expiresAt:new Date(expires).toISOString(),chainId:25});
   }
   if(path==='/api/v1/auth/verify'&&method==='POST'){
    const data=await json(request);if(!/^[a-f0-9]{64}$/.test(data.nonce||''))fail(400,'Invalid nonce');
    if(typeof data.signature!=='string'||!/^0x[\da-f]+$/i.test(data.signature)||data.signature.length>8194)fail(400,'Invalid signature');
    const challenge=await query('UPDATE creator_nonces SET consumed=1 WHERE nonce=? AND consumed=0 AND expires>? RETURNING *',data.nonce,now()).first();
    if(!challenge)fail(401,'Challenge expired or already used');let valid=false;
    try{valid=verifyMessage(challenge.message,data.signature).toLowerCase()===challenge.address}catch{}
    if(!valid&&chain?.verify1271)valid=await chain.verify1271(challenge.address,hashMessage(challenge.message),data.signature);
    if(!valid)fail(401,'Invalid wallet signature');
    await query('DELETE FROM creator_sessions WHERE hash IN (SELECT hash FROM creator_sessions WHERE expires<? LIMIT 100)',now()).run();
    const sessions=await query('SELECT COUNT(*) AS n FROM creator_sessions WHERE address=?',challenge.address).first();if(sessions.n>=10)fail(429,'Too many active sessions; sign out or wait for expiry');
    const token=random(),inserted=await query('INSERT INTO creator_sessions SELECT ?,?,? WHERE (SELECT COUNT(*) FROM creator_sessions WHERE address=?)<10 RETURNING hash',await digest(token),challenge.address,now()+sessionSeconds*1000,challenge.address).first();if(!inserted)fail(429,'Too many active sessions');return bearer?respond({address:challenge.address,chainId:25,sessionToken:token,expiresAt:new Date(now()+sessionSeconds*1000).toISOString()}):respond({address:challenge.address,chainId:25},200, {'Set-Cookie':cookie(token,sessionSeconds)});
   }
   if(path==='/api/v1/auth/session'&&method==='GET'){const s=await session(request);return respond({accountProfile:'25:'+s.address,address:s.address,chainId:25,expiresAt:new Date(s.expires).toISOString()})}
   if(path==='/api/v1/auth/logout'&&method==='POST'){const s=await session(request);await query('DELETE FROM creator_sessions WHERE hash=?',s.hash).run();return respond({ok:true,accountProfile:'25:'+s.address},200,bearer?{}:{'Set-Cookie':cookie('',0)})}
   if(path==='/api/v1/auth/logout-all'&&method==='POST'){
    const s=await session(request),data=await json(request);
    if(!data||Object.keys(data).length!==1||data.confirm!=='REVOKE ACTIVE SESSIONS')fail(400,'Explicit session revocation confirmation required');
    await query('DELETE FROM creator_sessions WHERE address=?',s.address).run();
    return respond({ok:true,address:s.address,operation:'revoke-active-sessions',sessionsRevoked:true,accountProfile:'25:'+s.address,scope:'All currently stored sessions for this wallet revoked. Wallet connections and pending sign-in challenges are not revoked.'},200,bearer?{}:{'Set-Cookie':cookie('',0)});
   }
   if(path==='/api/v1/storage/capabilities'&&method==='GET'){
    const budget=await query('SELECT * FROM creator_budget WHERE id=1').first();return respond({provider:uploadProvider?.providerLabel||'Pinata public IPFS',uploadsEnabled:!!uploadProvider&&uploadBytes>0&&uploadFiles>0&&!budget.blocked,byteLimit:uploadBytes,fileLimit:uploadFiles,reservedBytes:budget.bytes,reservedFiles:budget.files,maxBatchFiles:32,maxBatchBytes:2097152,maxUnresolvedAllocationsPerWallet:1,note:'Optional capped platform account; not per-wallet free storage. Quotas are conservative internal reservations, not provider account billing telemetry. Pin retention, gateway bandwidth and account eligibility remain operator responsibilities.'});
   }
   if(path==='/api/v1/launches'&&method==='GET'){
    const creatorFilter=url.searchParams.get('creator')?address(url.searchParams.get('creator')):'';const cursor=url.searchParams.get('cursor')||'~';if(cursor.length>80)fail(400,'Invalid cursor');const search=(url.searchParams.get('q')||'').toLowerCase();if(search.length>100)fail(400,'Search is too long');const rows=await query("SELECT c.*,p.title AS display_title,p.description AS display_description,p.image_uri AS display_image,p.banner_uri AS display_banner FROM creator_collections c LEFT JOIN creator_presentations p ON p.address=c.address WHERE NOT EXISTS(SELECT 1 FROM creator_visibility v WHERE v.address=c.address AND v.hidden=1) AND c.address<? AND (?='' OR c.creator=?) AND (instr(lower(c.name),?)>0 OR instr(c.address,?)>0 OR instr(lower(COALESCE(p.title,'')),?)>0) ORDER BY c.address DESC LIMIT 25",cursor,creatorFilter,creatorFilter,search,search,search).all();return respond({collections:rows.results.slice(0,24),nextCursor:rows.results.length>24?rows.results[23].address:null,scope:'Registered launches from the configured RIFT factory; not the entire Cronos network'});
   }
   const publicCollection=path.match(/^\/api\/v1\/collections\/(0x[\da-fA-F]{40})$/);
   if(publicCollection&&method==='GET'){
    const a=address(publicCollection[1]);if(await query('SELECT address FROM creator_visibility WHERE address=? AND hidden=1',a).first())fail(451,'Collection hidden from RIFT registry after moderation review; on-chain ownership is unchanged');const row=await query('SELECT c.*,p.title AS display_title,p.description AS display_description,p.image_uri AS display_image,p.banner_uri AS display_banner FROM creator_collections c LEFT JOIN creator_presentations p ON p.address=c.address WHERE c.address=?',a).first();if(!row)fail(404,'Collection not registered with RIFT');return respond(row);
   }
   // All remaining supported routes require a session; no financial custody is taken.
   const known=/^\/api\/v1\/(account\/(?:export|delete-private)|profile(?:\/export)?|launch-drafts(?:\/[a-f0-9]{64})?|favorites(?:\/0x[\da-fA-F]{40})?|reports|launches\/register|collections\/0x[\da-fA-F]{40}\/presentation|uploads(?:\/[a-f0-9]{64}(?:\/files)?)?)$/;
   if(!known.test(path))return null;
   const s=await session(request);
   const accountRespond=(data,status=200,headers={})=>respond({...data,accountProfile:'25:'+s.address},status,headers);
   if(path==='/api/v1/account/export'&&method==='GET'){
    if(typeof db.batch!=='function')fail(503,'Consistent account export unavailable on this database adapter');
    const [profiles,drafts,favorites,projects,follows,inboxReads]=await db.batch([
     query('SELECT version,document,updated FROM creator_profiles WHERE wallet=?',s.address),
     query('SELECT id,version,document,updated FROM creator_drafts WHERE wallet=? ORDER BY updated DESC,id LIMIT 51',s.address),
     query('SELECT address FROM creator_favorites WHERE wallet=? ORDER BY address LIMIT 1001',s.address),
     query('SELECT p.id,p.version,r.document,r.digest FROM workspace_projects p JOIN project_revisions r ON r.project_id=p.id AND r.version=p.version WHERE p.wallet=? ORDER BY p.id LIMIT 51',s.address),
     query('SELECT project_id,created FROM project_follows WHERE wallet=? ORDER BY project_id LIMIT 101',s.address),
     query('SELECT update_id,moderation_version,created FROM project_inbox_reads WHERE wallet=? ORDER BY created DESC LIMIT 10001',s.address)
    ]);
    if(drafts.results.length>50||favorites.results.length>1000||projects.results.length>50||follows.results.length>100||inboxReads.results.length>10000)fail(413,'Account export exceeds supported bounds; request operator assistance');
    const profile=profiles.results[0];return accountRespond({format:'rift-private-workspace',formatVersion:1,chainId:25,exportedAt:new Date(now()).toISOString(),address:s.address,profile:profile&&profile.document!=='null'?{...JSON.parse(profile.document),version:profile.version,updated:profile.updated}:null,drafts:drafts.results.map(r=>({...r,document:JSON.parse(r.document)})),favorites:favorites.results.map(r=>r.address),projects:projects.results.map(r=>({...r,document:JSON.parse(r.document)})),projectFollows:follows.results,projectInboxReadMarkers:inboxReads.results,projectRevisionArchive:'Latest private revision only; use each project archive endpoint for older revisions.',excluded:['Wallet keys and on-chain assets','Device-local data and artwork files','Public collection/project identity records','Upload/provider and moderation records','Logs and retained backups'],scope:'Consistent private workspace snapshot. Plaintext; store securely. Not a full service-record export or wallet backup.'});
   }
   if(path==='/api/v1/account/delete-private'&&method==='POST'){
    const data=await json(request);if(!data||Object.keys(data).length!==1||data.confirm!=='DELETE PRIVATE WORKSPACE')fail(400,'Explicit private workspace deletion confirmation required');
    if(typeof db.batch!=='function')fail(503,'Atomic account deletion unavailable on this database adapter');
    await db.batch([
     query('DELETE FROM project_follows WHERE wallet=?',s.address),
     query('DELETE FROM project_inbox_reads WHERE wallet=?',s.address),
     query('DELETE FROM project_revisions WHERE project_id IN (SELECT id FROM workspace_projects WHERE wallet=?)',s.address),
     query('DELETE FROM workspace_projects WHERE wallet=? AND public_document IS NULL',s.address),
     query('UPDATE workspace_projects SET version=version+1 WHERE wallet=?',s.address),
     query('DELETE FROM creator_profiles WHERE wallet=?',s.address),
     query('DELETE FROM creator_drafts WHERE wallet=?',s.address),
     query('DELETE FROM creator_favorites WHERE wallet=?',s.address),
     query('DELETE FROM creator_nonces WHERE address=?',s.address),
     query('DELETE FROM creator_sessions WHERE address=?',s.address)
    ]);
    return accountRespond({ok:true,address:s.address,operation:'delete-private-workspace',sessionsRevoked:true,deleted:['project follows and inbox read markers','private project revision documents','unpublished project shells','profile','drafts','favorites','stored sign-in challenges','account sessions'],retained:['Public collection/project identity records and creator-update moderation records','Upload/provider and moderation records','Logs and retained backups','Device-local data and on-chain assets'],scope:'Stored private workspace removed atomically. Does not cancel already authorized in-flight requests, erase backups, unpin IPFS or prevent fresh wallet sign-in.'},200,bearer?{}:{'Set-Cookie':cookie('',0)});
   }
   if(path==='/api/v1/profile/export'&&method==='GET'){
    const row=await query('SELECT version,document,updated FROM creator_profiles WHERE wallet=?',s.address).first();
    return accountRespond({format:'rift-private-profile',formatVersion:1,chainId:25,exportedAt:new Date(now()).toISOString(),address:s.address,profile:row&&row.document!=='null'?{...JSON.parse(row.document),version:row.version,updated:row.updated}:null,scope:'Private profile data only. Not a wallet backup, full account export, or automatic restore package.'});
   }
   if(path==='/api/v1/profile'){
    if(method==='GET'){const row=await query('SELECT version,document,updated FROM creator_profiles WHERE wallet=?',s.address).first();return accountRespond({address:s.address,version:row?.version??0,profile:row&&row.document!=='null'?{...JSON.parse(row.document),version:row.version,updated:row.updated}:null,scope:'Private wallet-authenticated profile; not a public identity or ownership attestation. Profile deletion retains a content-free version marker to prevent stale edits from replacing a recreated profile.'});}
    if(method==='PUT'){
     let parsed;try{parsed=profileDocument(await json(request))}catch(e){if(e instanceof Failure)throw e;fail(400,e.message)}
     const {version,document}=parsed;
     const saved=version===0?await query('INSERT INTO creator_profiles(wallet,version,document,updated) SELECT ?,1,?,? WHERE NOT EXISTS(SELECT 1 FROM creator_profiles WHERE wallet=?) RETURNING version',s.address,document,now(),s.address).first():await query('UPDATE creator_profiles SET version=version+1,document=?,updated=? WHERE wallet=? AND version=? RETURNING version',document,now(),s.address,version).first();
     if(!saved)fail(409,'Profile changed or missing; reload before saving');return accountRespond({address:s.address,version:saved.version});
    }
    if(method==='DELETE'){const data=await json(request);if(!data||Object.keys(data).some(k=>k!=='version')||!Number.isSafeInteger(data.version)||data.version<1)fail(400,'Current profile version required');const removed=await query("UPDATE creator_profiles SET version=version+1,document='null',updated=? WHERE wallet=? AND version=? AND document!='null' RETURNING version",now(),s.address,data.version).first();if(!removed)fail(409,'Profile changed or missing; reload before deleting');return accountRespond({ok:true,address:s.address,deletedVersion:data.version,version:removed.version,scope:'Profile contents removed. A content-free wallet/version marker remains to prevent stale overwrite after recreation.'});}
    fail(405,'Method not allowed');
   }
   if(path==='/api/v1/launch-drafts'){
    if(method==='GET'){const rows=await query('SELECT id,version,document,updated FROM creator_drafts WHERE wallet=? ORDER BY updated DESC,id LIMIT 50',s.address).all();return accountRespond({drafts:rows.results.map(r=>({...r,document:JSON.parse(r.document)}))})}
    if(method==='POST'){const document=draftDocument(await json(request));const count=await query('SELECT COUNT(*) n FROM creator_drafts WHERE wallet=?',s.address).first();if(count.n>=50)fail(409,'Maximum 50 drafts per wallet');const id=random(),inserted=await query('INSERT INTO creator_drafts SELECT ?,?,1,?,? WHERE (SELECT COUNT(*) FROM creator_drafts WHERE wallet=?)<50 RETURNING id',id,s.address,document,now(),s.address).first();if(!inserted)fail(409,'Maximum 50 drafts per wallet');return accountRespond({id,version:1},201)}
   }
   const draft=path.match(/^\/api\/v1\/launch-drafts\/([a-f0-9]{64})$/);
   if(draft){
    const row=await query('SELECT * FROM creator_drafts WHERE id=? AND wallet=?',draft[1],s.address).first();if(!row)fail(404,'Draft not found');
    if(method==='GET')return accountRespond({id:row.id,version:row.version,document:JSON.parse(row.document)});
    if(method==='DELETE'){const input=request.headers.get('Content-Type')?.startsWith('application/json')?await json(request):null;if(input!==null&&(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||!Number.isSafeInteger(input.version)||input.version<1))fail(400,'Invalid draft deletion version');const expected=input===null?row.version:input.version;const deleted=await query('DELETE FROM creator_drafts WHERE id=? AND wallet=? AND version=? RETURNING version',row.id,s.address,expected).first();if(!deleted)fail(409,'Draft changed elsewhere; reload before deletion');return accountRespond({ok:true,id:row.id,deletedVersion:deleted.version})}
    if(method==='PATCH'){const data=await json(request),document=draftDocument(data.document);if(!Number.isInteger(data.version))fail(400,'Draft version required');const updated=await query('UPDATE creator_drafts SET document=?,version=version+1,updated=? WHERE id=? AND wallet=? AND version=? RETURNING version',document,now(),row.id,s.address,data.version).first();if(!updated)fail(409,'Draft changed elsewhere; reload before saving');return accountRespond({id:row.id,version:updated.version})}
   }
   if(path==='/api/v1/favorites'&&method==='PUT'){
    const data=await json(request);if(!Array.isArray(data.addresses)||data.addresses.length>500)fail(400,'Merge at most 500 favorite addresses per request');const values=[...new Set(data.addresses.map(address))];
    await query('INSERT OR IGNORE INTO creator_favorites(wallet,address) SELECT ?,value FROM json_each(?) WHERE NOT EXISTS(SELECT 1 FROM creator_favorites WHERE wallet=? AND address=value) LIMIT MAX(0,1000-(SELECT COUNT(*) FROM creator_favorites WHERE wallet=?))',s.address,JSON.stringify(values),s.address,s.address).run();return accountRespond({ok:true});
   }
   if(path==='/api/v1/favorites'&&method==='GET'){const rows=await query('SELECT address FROM creator_favorites WHERE wallet=? ORDER BY address LIMIT 1000',s.address).all();return accountRespond({addresses:rows.results.map(r=>r.address)})}
   const favorite=path.match(/^\/api\/v1\/favorites\/(0x[\da-fA-F]{40})$/);
   if(favorite){const a=address(favorite[1]);if(method==='PUT'){const saved=await query('INSERT INTO creator_favorites SELECT ?,? WHERE (SELECT COUNT(*) FROM creator_favorites WHERE wallet=?)<1000 OR EXISTS(SELECT 1 FROM creator_favorites WHERE wallet=? AND address=?) ON CONFLICT(wallet,address) DO UPDATE SET address=excluded.address RETURNING address',s.address,a,s.address,s.address,a).first();if(!saved)fail(409,'Favorite limit reached');return accountRespond({ok:true})}if(method==='DELETE'){await query('DELETE FROM creator_favorites WHERE wallet=? AND address=?',s.address,a).run();return accountRespond({ok:true})}}
   if(path==='/api/v1/reports'&&method==='POST'){
    const data=await json(request),subject=address(data.subject),reason=text(data.reason,1000,'report reason').trim();if(reason.length<10)fail(400,'Describe the issue in at least 10 characters');const count=await query('SELECT COUNT(*) n FROM creator_reports WHERE wallet=? AND created>?',s.address,now()-86400000).first();if(count.n>=5)fail(429,'Daily report limit reached');const id=random(),inserted=await query('INSERT INTO creator_reports SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM creator_reports WHERE wallet=? AND created>?)<5 RETURNING id',id,s.address,subject,reason,now(),s.address,now()-86400000).first();if(!inserted)fail(429,'Daily report limit reached');return accountRespond({id,status:'received-not-adjudicated'},201);
   }
   if(path==='/api/v1/launches/register'&&method==='POST'){
    if(!chain?.register)fail(503,'Reviewed factory is not configured');const data=await json(request);if(!/^0x[\da-f]{64}$/i.test(data.transactionHash||''))fail(400,'Invalid deployment transaction');
    const record=await chain.register(data.transactionHash,s.address),tx=data.transactionHash.toLowerCase();
    const inserted=await query('INSERT INTO creator_collections VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(address) DO NOTHING RETURNING address',record.address,s.address,record.factory,tx,record.block,record.name,record.contractURI,record.image||'',record.banner||'',record.description||'',now()).first();if(inserted)return accountRespond({address:record.address,transactionHash:tx},201);
    const existing=await query('SELECT creator,tx FROM creator_collections WHERE address=?',record.address).first();if(!existing)fail(503,'Registration receipt unavailable; inspect before retrying');if(existing.creator!==s.address)fail(403,'Creator mismatch');if(existing.tx!==tx)fail(409,'Registered deployment transaction differs');return accountRespond({address:record.address,transactionHash:existing.tx,alreadyRegistered:true});
   }
   const presentation=path.match(/^\/api\/v1\/collections\/(0x[\da-fA-F]{40})\/presentation$/);
   if(presentation&&['GET','PATCH'].includes(method)){
    const a=address(presentation[1]),record=await query('SELECT creator FROM creator_collections WHERE address=?',a).first();if(!record||record.creator!==s.address)fail(403,'Only the registered original creator may change RIFT presentation');
    const existing=await query('SELECT * FROM creator_presentations WHERE address=?',a).first(),currentVersion=existing?.updated??0;if(!Number.isSafeInteger(currentVersion)||currentVersion<0)fail(503,'Presentation version unavailable');
    if(method==='GET')return accountRespond({address:a,version:currentVersion,document:{title:existing?.title||'',description:existing?.description||'',image:existing?.image_uri||'',banner:existing?.banner_uri||''},scope:'Public RIFT display fields only; not immutable token metadata or authenticity certification.'});
    const data=await json(request);if(!data||typeof data!=='object'||Array.isArray(data)||!Number.isSafeInteger(data.version)||data.version<0||Object.keys(data).some(k=>!['version','title','description','image','banner'].includes(k))||['title','description','image','banner'].some(k=>data[k]!==undefined&&typeof data[k]!=='string'))fail(400,'Explicit presentation version and valid document required; reload before saving');const expected=data.version,title=text(data.title??'',100,'title'),description=text(data.description??'',2000,'description'),image=uri(data.image),banner=uri(data.banner),stamp=Math.max(1,now());if(!Number.isSafeInteger(stamp)||currentVersion>=Number.MAX_SAFE_INTEGER)fail(503,'Presentation clock/version unavailable');
    const saved=await query('INSERT INTO creator_presentations(address,title,description,image_uri,banner_uri,updated) SELECT ?,?,?,?,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM creator_presentations WHERE address=? AND updated=?) ON CONFLICT(address) DO UPDATE SET title=excluded.title,description=excluded.description,image_uri=excluded.image_uri,banner_uri=excluded.banner_uri,updated=MAX(creator_presentations.updated+1,excluded.updated) WHERE creator_presentations.updated=? RETURNING updated',a,title,description,image,banner,stamp,expected,a,expected,expected).first();if(!saved)fail(409,'Public presentation changed; reload and review before saving');return accountRespond({ok:true,address:a,version:saved.updated,note:'Public RIFT display only. Does not change immutable token metadata or certify authenticity.'});
   }
   if(path==='/api/v1/uploads'&&method==='GET'){
    const state=url.searchParams.get('state');if(url.searchParams.getAll('state').length>1||[...url.searchParams.keys()].some(k=>k!=='state')||state!==null&&state!=='unresolved')fail(400,'Unsupported upload inventory filter');const filtered=state==='unresolved';const rows=await query("SELECT id,state,cid,error,expires FROM creator_uploads WHERE wallet=?"+(filtered?" AND state NOT IN ('pinned','abandoned')":'')+" ORDER BY expires DESC,id DESC LIMIT 33",s.address).all();return accountRespond({allocations:rows.results.slice(0,32),hasOlder:rows.results.length>32,filter:filtered?'unresolved':'recent',scope:filtered?'Most recent32 unresolved account allocations. Additional older unresolved records may require operator assistance; expired records remain unresolved.':'Most recent32 account-scoped allocations, not a complete pin inventory. Older known IDs can be inspected separately; no automatic upload, unpin or quota recycling.'});
   }
   if(path==='/api/v1/uploads'&&method==='POST'){
    if(!uploadProvider||uploadBytes<=0||uploadFiles<=0)fail(503,'Sponsored uploads disabled; bring your own public CIDs');const data=await json(request);if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'Invalid upload reservation');const bytes=data.bytes,files=data.files;
    if(Object.keys(data).some(k=>!['bytes','files','requestId'].includes(k))||!Number.isInteger(bytes)||bytes<1||bytes>2097152||!Number.isInteger(files)||files<1||files>32||data.requestId!==undefined&&(typeof data.requestId!=='string'||!/^[a-f0-9]{64}$/.test(data.requestId)))fail(400,'Batch limit is 2 MiB and32 files with optional safe request ID');
    const reserved=bytes+files*65536,id=data.requestId?await digest('rift-upload-reservation:v1:'+s.address+':'+data.requestId):random();
    const receipt=row=>{if(row.wallet!==s.address||row.bytes!==reserved||row.files!==files)fail(409,'Reservation request ID already binds a different batch');return accountRespond({id:row.id,state:row.state,maxInputBytes:row.bytes-row.files*65536,expiresAt:new Date(row.expires).toISOString(),cid:row.cid||null,alreadyReserved:true,note:'Reservation response only; no files uploaded, quota recycled or existing pin repeated.'})};
    const existing=await query('SELECT * FROM creator_uploads WHERE id=?',id).first();if(existing)return receipt(existing);
    if(typeof db.batch!=='function')fail(503,'Atomic upload reservation unavailable on this adapter');
    const result=await db.batch([
     query("INSERT INTO creator_uploads(id,wallet,bytes,files,state,expires) SELECT ?,?,?,?,'reserved',? FROM creator_budget WHERE id=1 AND blocked=0 AND bytes+?<=? AND files+?<=? AND NOT EXISTS(SELECT 1 FROM creator_uploads WHERE id=?) AND NOT EXISTS(SELECT 1 FROM creator_uploads WHERE wallet=? AND state NOT IN ('pinned','abandoned')) RETURNING id",id,s.address,reserved,files,now()+900000,reserved,uploadBytes,files,uploadFiles,id,s.address),
     query('UPDATE creator_budget SET bytes=bytes+?,files=files+? WHERE id=1 AND changes()=1',reserved,files)
    ]);
    const row=await query('SELECT * FROM creator_uploads WHERE id=?',id).first();if(!row)fail(409,'Sponsored storage quota exhausted/paused or unresolved account allocation exists; inspect existing allocation status before retrying');if(!result[0].results?.length)return receipt(row);return accountRespond({id,state:'reserved',maxInputBytes:bytes,expiresAt:new Date(row.expires).toISOString(),note:'Reservation is conservative and not automatically recycled; no previously pinned content will be unpinned to free quota.'},201);
   }
   const upload=path.match(/^\/api\/v1\/uploads\/([a-f0-9]{64})(\/files)?$/);
   if(upload){
    const row=await query('SELECT * FROM creator_uploads WHERE id=? AND wallet=?',upload[1],s.address).first();if(!row)fail(404,'Upload not found');
    if(!upload[2]&&method==='GET')return accountRespond({id:row.id,state:row.state,cid:row.cid,error:row.error});
    if(!upload[2]&&method==='DELETE'){
     const data=await json(request);if(!data||Object.keys(data).join(',')!=='confirm'||data.confirm!=='ABANDON UNUSED RESERVATION')fail(400,'Explicit unused-reservation abandonment required');
     const changed=await query("UPDATE creator_uploads SET state='abandoned',error='Unused reservation explicitly abandoned; quota retained' WHERE id=? AND wallet=? AND state='reserved' RETURNING id",row.id,s.address).first();if(!changed)fail(409,'Only never-started reserved allocations can be abandoned; reconcile uncertain/uploading/pinned records instead');return accountRespond({id:row.id,state:'abandoned',quotaRecycled:false,unpinned:false});
    }
    if(upload[2]&&method==='PUT'){
     if(!uploadProvider)fail(503,'Upload provider disabled');if(row.state!=='reserved'||row.expires<=now())fail(409,'Upload allocation expired or already used');
     if(!request.headers.get('Content-Type')?.startsWith('multipart/form-data;'))fail(415,'Multipart files required');
     const bytes=await boundedBytes(request,2300000),form=await new Response(bytes,{headers:{'Content-Type':request.headers.get('Content-Type')}}).formData(),files=form.getAll('file');
     if(files.length!==row.files||[...form.keys()].some(k=>k!=='file'))fail(400,'File count does not match reservation');
     const names=new Set();let total=0;
     for(const file of files){
      if(typeof file==='string'||!file.name||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}\.(?:png|jpg|jpeg|webp|json)$/i.test(file.name)||names.has(file.name))fail(400,'Use unique simple PNG/JPEG/WebP/JSON filenames');names.add(file.name);total+=file.size;
      const raw=new Uint8Array(await file.arrayBuffer()),ext=file.name.split('.').at(-1).toLowerCase();
      if(ext==='json'){let doc;try{doc=JSON.parse(new TextDecoder().decode(raw))}catch{fail(400,'Invalid metadata JSON')};if(typeof doc?.name!=='string')fail(400,'Metadata name required');uri(doc.image);if(!doc.image)fail(400,'IPFS metadata image required');if(doc.banner_image)uri(doc.banner_image);if(doc.animation_url)uri(doc.animation_url);if(doc.attributes!==undefined)try{validateTraits(doc.attributes)}catch(e){fail(400,e.message)}}
      else{const prefix=new TextDecoder().decode(raw.slice(0,12));const valid=ext==='png'?raw[0]===137&&prefix.slice(1,4)==='PNG':['jpg','jpeg'].includes(ext)?raw[0]===255&&raw[1]===216&&raw[2]===255:prefix.startsWith('RIFF')&&prefix.slice(8,12)==='WEBP';if(!valid)fail(400,'Image signature does not match extension')}
     }
     if(total>row.bytes-row.files*65536)fail(413,'Files exceed reserved input bytes');
     const claimed=await query("UPDATE creator_uploads SET state='uploading' WHERE id=? AND wallet=? AND state='reserved' AND expires>? RETURNING id",row.id,s.address,now()).first();if(!claimed)fail(409,'Upload already started');
     const normalized=files.map(file=>new File([file],file.name,{type:{png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',json:'application/json'}[file.name.split('.').at(-1).toLowerCase()]}));
     try{const result=await uploadProvider(normalized,{allocationId:row.id});if(typeof result.cid!=='string'||result.cid.length>160||result.cid.includes('/'))throw Error('Provider must return a root CID');validateIPFS('ipfs://'+result.cid+'/');if(!Number.isSafeInteger(result.size)||result.size<=0||result.size>row.bytes){await query('UPDATE creator_budget SET blocked=1 WHERE id=1').run();throw Error('Provider size exceeds reserved budget; sponsorship paused for operator review')}
      const completed=await query("UPDATE creator_uploads SET state='pinned',cid=? WHERE id=? AND wallet=? AND state='uploading' RETURNING id",result.cid,row.id,s.address).first();if(!completed)throw Error('Upload state changed during provider request; operator reconciliation retained');return accountRespond({id:row.id,state:'pinned',directory:'ipfs://'+result.cid+'/',note:'Provider accepted a public folder pin. Verify retrieval and keep an independent local backup; no permanence guarantee.'});
     }catch(e){await query("UPDATE creator_uploads SET state='uncertain',error=? WHERE id=? AND wallet=? AND state='uploading'",'Upload failed or result uncertain; operator reconciliation required',row.id,s.address).run();logger('upload-uncertain',e);fail(502,'Upload uncertain. Do not automatically retry: provider may already have pinned files. Contact operator with allocation ID.')}
    }
   }
   fail(405,'Method not supported for this route');
  }catch(e){if(!(e instanceof Failure))logger('creator-service-error',e);return respond({error:e instanceof Failure?e.message:'Creator service unavailable; retry later'},e.status||503)}
 }
 return {handle};
}
