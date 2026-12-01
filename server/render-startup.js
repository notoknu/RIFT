import {mkdir,realpath,lstat,access} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
export async function prepareRenderData({mount='/var/data'}={}){
 // Existence/writability is checked, but this is NOT proof of a durable Render disk.
 const actual=await realpath(mount);if(actual!==mount)throw Error('RENDER_DATA_MOUNT_MUST_NOT_BE_SYMLINK');await access(mount,constants.R_OK|constants.W_OK);
 const root=join(mount,'rift');await mkdir(root,{recursive:true,mode:0o700});if(await realpath(root)!==root)throw Error('RENDER_DATA_ROOT_MUST_NOT_BE_SYMLINK');
 for(const name of ['collections','public-snapshots']){const dir=join(root,name);await mkdir(dir,{recursive:true,mode:0o700});if(await realpath(dir)!==dir)throw Error('RENDER_DATA_DIRECTORY_MUST_NOT_BE_SYMLINK')}
 for(const name of ['creator.sqlite','wallet-index.sqlite','market-index.sqlite','exchange.sqlite']){try{const s=await lstat(join(root,name));if(!s.isFile()||s.isSymbolicLink())throw Error('RENDER_DATABASE_MUST_BE_REGULAR_FILE')}catch(e){if(e.code!=='ENOENT')throw e}}
 return root;
}
