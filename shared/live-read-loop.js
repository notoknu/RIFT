// One owner, one unsettled read. Pausing/timeout fences results without multiplying requests.
export function createLiveReadLoop({load,onData=()=>{},onError=()=>{},onBusy=()=>{},intervalMs=30000,timeoutMs=12000,maxRetryMs=120000,document:doc=globalThis.document,window:win=globalThis.window,navigator:nav=globalThis.navigator,setTimer=setTimeout,clearTimer=clearTimeout,random=Math.random}={}){
 if(typeof load!=='function'||![intervalMs,timeoutMs,maxRetryMs].every(Number.isSafeInteger)||intervalMs<100||timeoutMs<100||timeoutMs>60000||maxRetryMs<intervalMs||maxRetryMs>600000)throw Error('Invalid live-read policy');
 let stopped=false,active=null,timer=null,failures=0,generation=0,pendingResume=false;
 const allowed=()=>!stopped&&!doc?.hidden&&nav?.onLine!==false;
 const clear=()=>{if(timer!==null){clearTimer(timer);timer=null}};
 function schedule(delay){clear();if(allowed())timer=setTimer(()=>{timer=null;read()},delay)}
 function emit(fn,value){if(!stopped)fn(value)}
 function invalidate(message){generation++;if(active){active.controller.abort();clearTimer(active.deadline);active.invalid=true}emit(onBusy,false);if(message)emit(onError,message)}
 function read(){if(!allowed()||active)return;clear();pendingResume=false;const record={controller:new AbortController(),generation:++generation,invalid:false,deadline:null};active=record;emit(onBusy,true);
  record.deadline=setTimer(()=>{if(active!==record||record.invalid||stopped)return;record.invalid=true;record.timedOut=true;generation++;record.controller.abort();failures=Math.min(10,failures+1);emit(onBusy,false);emit(onError,'Refresh timed out; previous observations may be stale.')},timeoutMs);
  // Promise.resolve also fences synchronous exceptions and thenables from adapters.
  Promise.resolve().then(()=>{if(record.invalid||!allowed())return;return load({signal:record.controller.signal})}).then(value=>{if(!record.invalid&&allowed()&&record.generation===generation){failures=0;emit(onData,value);emit(onError,'')}},()=>{if(!record.invalid&&allowed()&&record.generation===generation){failures=Math.min(10,failures+1);emit(onError,'Refresh unavailable; previous observations may be stale.')}}).finally(()=>{
   clearTimer(record.deadline);if(active!==record)return;active=null;if(stopped)return;emit(onBusy,false);if(!allowed())return;if(pendingResume){pendingResume=false;schedule(0);return}const jitter=Math.max(0,Math.min(1,Number(random())||0));schedule(failures?Math.min(maxRetryMs,Math.round(intervalMs*2**Math.min(6,failures-1)*(1+jitter*.2))):intervalMs);
  });
 }
 function lifecycle(){clear();if(!allowed()){pendingResume=true;invalidate(nav?.onLine===false?'Offline; previous observations may be stale.':null);return}if(active){if(active.invalid)pendingResume=true;return}schedule(0)}
 doc?.addEventListener('visibilitychange',lifecycle);win?.addEventListener('online',lifecycle);win?.addEventListener('offline',lifecycle);
 if(allowed())read();else if(nav?.onLine===false)emit(onError,'Offline; previous observations may be stale.');
 return{refresh(){if(stopped)return;clear();if(active){if(active.invalid)pendingResume=true;return}if(allowed())read()},stop(){if(stopped)return;clear();invalidate();stopped=true;doc?.removeEventListener('visibilitychange',lifecycle);win?.removeEventListener('online',lifecycle);win?.removeEventListener('offline',lifecycle)},diagnostics(){return{stopped,active:!!active,failures,paused:!allowed(),scheduled:timer!==null}}};
}
