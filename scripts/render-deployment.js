import {renderDeploymentReadiness} from '../shared/render-deployment.js';
const args=process.argv.slice(2),allowed=new Set(['--start','--require-all']);if(args.some(a=>!allowed.has(a))||new Set(args).size!==args.length)throw Error('Use --start or --require-all');
const report=renderDeploymentReadiness(process.env);console.log(JSON.stringify(report,null,2));
if(!report.configurationReady||(args.includes('--require-all')&&!report.allFeaturesReady)){process.exitCode=1}
else if(args.includes('--start')){if(Number(process.versions.node.split('.')[0])!==22)throw Error('RENDER_PROFILE_REQUIRES_NODE_22');const {prepareRenderData}=await import('../server/render-startup.js');await prepareRenderData();await import('../server/production.js')}
