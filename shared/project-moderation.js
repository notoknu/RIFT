// Trusted operator module only: never exposed as a wallet-authorized HTTP endpoint.
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);
export async function projectModerationQueue(db){return {updates:(await q(db,"SELECT u.*,p.public_document FROM project_updates u JOIN workspace_projects p ON p.id=u.project_id WHERE u.state='pending' ORDER BY u.created,u.id LIMIT 100").all()).results,scope:'Bounded operator queue; review text/links and consent before publishing. No automatic approval.'}}
export async function moderateProjectUpdate(db,{id,state,expectedState='pending',note,now=Date.now()}){
 if(!/^[a-f0-9]{64}$/.test(id)||!['published','hidden'].includes(state)||!['pending','published','hidden'].includes(expectedState)||typeof note!=='string'||note.trim().length<10||note.length>1000||!Number.isSafeInteger(now))throw Error('Invalid project moderation review');
 const result=await db.batch([
  q(db,'INSERT INTO creator_ops_audit(action,subject,note,created) SELECT ?,id,?,? FROM project_updates WHERE id=? AND state=?','project-update-'+state,note.trim(),now,id,expectedState),
  q(db,'UPDATE project_updates SET state=?,moderated=?,moderation_version=moderation_version+1 WHERE id=? AND state=? RETURNING id,project_id',state,now,id,expectedState)
 ]);
 if(!result[1].results?.length)throw Error('Update not found or changed after review');return {id,state,audited:true,notice:'Public visibility also requires the project identity to remain published. This is content moderation, not endorsement.'};
}
export async function hideProjectIdentity(db,{id,note,now=Date.now()}){
 if(!/^[a-f0-9]{64}$/.test(id)||typeof note!=='string'||note.trim().length<10||note.length>1000)throw Error('Invalid project identity review');
 const result=await db.batch([q(db,'INSERT INTO creator_ops_audit(action,subject,note,created) SELECT ?,id,?,? FROM workspace_projects WHERE id=?','project-identity-hidden',note.trim(),now,id),q(db,'UPDATE workspace_projects SET public_document=NULL,published_version=NULL,published_digest=NULL,published_at=NULL,publication_blocked=1 WHERE id=? RETURNING id',id)]);
 if(!result[1].results?.length)throw Error('Project not found');return {id,hidden:true,publicationBlocked:true,notice:'Private revisions retained; on-chain assets unchanged. Unblocking requires an operator-reviewed database migration; no public bypass.'};
}
