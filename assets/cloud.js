(() => {
  'use strict';
  // These are public browser-facing connection parameters; authorization is enforced by Auth + RLS.
  const PROJECT_URL='https://vxgvwjczfpzpzvheynru.supabase.co';
  const PUBLISHABLE_KEY='sb_publishable_psapz87RbOU75H2RPKk3mA_09nOhsyz';
  const SITE_URL='https://ruikailin.github.io/oxford-3000-private/';
  const S=window.Study;
  if(!S)return;
  const $=id=>document.getElementById(id);
  const clone=x=>JSON.parse(JSON.stringify(x));
  const canon=x=>x===undefined?'undefined':x===null||typeof x!=='object'?JSON.stringify(x):
    Array.isArray(x)?'['+x.map(canon).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}';
  const equal=(a,b)=>canon(a)===canon(b);
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const backup=(data,label)=>{
    const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=u;a.download='Oxford3000-'+label+'-'+S.isoDay()+'.json';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),10000);
  };
  // Merge non-overlapping word histories, settings and favorites. Never invent a review event.
  // A genuinely divergent history is a conflict, not an opportunity to blindly append responses.
  function merge(base,local,remote,prefer='local'){
    const conflicts=[];
    function pick(b,l,r,name){
      if(equal(l,r))return l;
      if(equal(b,l))return r;
      if(equal(b,r))return l;
      conflicts.push(name);return prefer==='remote'?r:l;
    }
    const result=S.empty();
    result.version=Math.max(local.version,remote.version);
    const words=new Set([...Object.keys(base.history),...Object.keys(local.history),...Object.keys(remote.history)]);
    for(const id of words){
      const val=pick(base.history[id],local.history[id],remote.history[id],'单词 '+id);
      if(val!==undefined)result.history[id]=clone(val);
    }
    const favs=new Set([...local.favorite,...remote.favorite,...base.favorite]);
    result.favorite=[...favs].filter(id=>pick(base.favorite.includes(id),local.favorite.includes(id),remote.favorite.includes(id),'收藏 '+id));
    result.goals=local.goals.map((v,i)=>pick(base.goals[i],v,remote.goals[i],['每日新词目标','每日复习目标','每日学习时间目标'][i]));
    for(const day of new Set([...Object.keys(base.seconds),...Object.keys(local.seconds),...Object.keys(remote.seconds)])){
      const b=base.seconds[day]??0,l=local.seconds[day]??0,r=remote.seconds[day]??0;
      // Independent accumulated reading time can be added; a reset/import is not automatically combined.
      result.seconds[day]=(l!==r&&l>b&&r>b)?l+r-b:pick(b,l,r,'学习时间 '+day);
    }
    // Navigation and dashboard fold do not determine mastery; prefer the current device's changed value.
    result.last=equal(base.last,local.last)?remote.last:local.last;
    result.fold=equal(base.fold,local.fold)?remote.fold:local.fold;
    return {data:result,conflicts};
  }
  let client=null,account=null,epoch=0,activeJob=null,again=false,timer=null,conflict=null,ready=false;
  let status='正在加载云端服务…',statusKind='pending',passwordRecovery=false,formMode='signin',working=false;
  const keyFor=id=>S.key+'.cloud-meta.'+id;
  const dataKey=id=>S.key+'.user.'+id;
  function hasCache(id){try{return localStorage.getItem(dataKey(id))!==null}catch{return false}}
  function meta(id){
    try{
      const v=JSON.parse(localStorage.getItem(keyFor(id))||'null');
      return v&&Number.isSafeInteger(v.revision)&&v.revision>=1&&S.valid(v.base)?v:null;
    }catch{return null}
  }
  function saveMeta(id,row){
    try{
      localStorage.setItem(keyFor(id),JSON.stringify({revision:row.revision,base:row.learning_data,updated_at:row.updated_at}));
      return true;
    }catch{return false}
  }
  function isCurrent(id,e){return account?.id===id&&epoch===e&&S.profile()===id}
  const escText=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e};
  function setStatus(text,kind='pending'){
    status=text;statusKind=kind;
    for(const id of ['cloudStatus','cloudDialogStatus']){
      const e=$(id);if(e){e.textContent=text;e.dataset.kind=kind}
    }
    const sync=$('cloudSync');if(sync)sync.disabled=!!activeJob||!account;
  }
  function updateBar(){
    $('cloudIdentity').textContent=account?'账号：'+(account.email||'已登录'):'访客模式';
    $('cloudOpen').textContent=account?'账户与同步':'登录 / 注册';
    $('cloudStatus').textContent=status;$('cloudStatus').dataset.kind=statusKind;
  }
  function showError(msg){const e=$('cloudFormMessage');if(e)e.textContent=msg;}
  function makeButton(text,action,cls=''){
    const b=escText('button',text,cls);b.type='button';b.addEventListener('click',action);return b;
  }
  function downloadConflict(which){
    if(!conflict)return;
    backup(which==='remote'?conflict.remote:conflict.local,'conflict-'+which);
  }
  function paintConflict(){
    const e=$('cloudConflict');
    if(!e)return;
    e.replaceChildren();e.hidden=!conflict;
    if(!conflict)return;
    e.append(escText('strong','发现同步冲突，已暂停自动上传。'),
      escText('p','云端和本机都存在修改。未发生冲突的数据会自动合并；请决定有冲突的部分保留哪个版本。两份完整记录可先下载备份。'),
      escText('p',conflict.names.slice(0,8).join('、')+(conflict.names.length>8?' 等':'')||'记录版本不同'));
    const save=escText('div','','cloud-actions');
    save.append(makeButton('导出本机记录',()=>downloadConflict('local')),makeButton('导出云端记录',()=>downloadConflict('remote')));
    const options=escText('div','','cloud-actions');
    for(const [label,which] of [['冲突部分保留本机','local'],['冲突部分保留云端','remote']]){
      options.append(makeButton(label,()=>{
        if(!conflict||!confirm('确认选择？建议先备份两份记录。无冲突的修改会保留。'))return;
        const expected=conflict.revision; conflict=null;paintConflict();runSync({prefer:which,expected});
      }));
    }
    e.append(save,options);
  }
  function explainConflict(local,remote,revision,names){
    conflict={local:clone(local),remote:clone(remote),revision,names};
    setStatus('同步冲突 · 请打开账户与同步处理','warn');paintConflict();
  }
  // Supabase JSONB object key order is not stable; all comparisons above are canonical.
  // Every update is compare-and-swap on the server-managed revision.
  async function sync(opts={}){
    if(!client||!account)return;
    const id=account.id,e=epoch;
    setStatus('正在同步…');
    let r;
    try{
      r=await client.from('learning_records').select('learning_data,revision,updated_at').eq('user_id',id).maybeSingle();
    }catch{return fail(id,e)}
    if(!isCurrent(id,e))return;
    if(r.error)return fail(id,e);
    const row=r.data;
    if(row&&(!S.valid(row.learning_data)||!Number.isSafeInteger(row.revision)||row.revision<1)){
      setStatus('云端记录格式异常，已停止写入，请先备份','warn');return;
    }
    const cache=hasCache(id),local=S.read(),base=meta(id);
    if(!S.valid(local)){setStatus('本机记录格式异常，已停止写入','warn');return}
    let target=clone(local);
    if(row){
      const remote=row.learning_data;
      if(!cache)target=clone(remote);
      else if(equal(local,remote))target=clone(remote);
      else if(base){
        if(equal(local,base.base))target=clone(remote);
        else if(equal(remote,base.base))target=clone(local);
        else{
          const m=merge(base.base,local,remote,opts.prefer);
          if(m.conflicts.length&&!(opts.prefer&&opts.expected===row.revision)){
            explainConflict(local,remote,row.revision,m.conflicts);return;
          }
          target=m.data;
        }
      }else if(equal(local,S.empty()))target=clone(remote);
      else if(equal(remote,S.empty()))target=clone(local);
      else if(opts.prefer&&opts.expected===row.revision)target=clone(opts.prefer==='remote'?remote:local);
      else{explainConflict(local,remote,row.revision,['本机与云端没有共同的同步版本']);return}
    }
    if(!S.valid(target)){setStatus('合并后的记录未通过格式检查，已停止写入','warn');return}
    // Apply a downloaded/merged snapshot synchronously only while this account is active.
    if(!equal(S.read(),target)||!cache){
      if(!S.applyRemote(target)){setStatus('本机缓存不可用，未同步，请先导出备份','warn');return}
    }
    if(row&&equal(target,row.learning_data)){
      if(!saveMeta(id,row)){setStatus('云端已保存，但本机无法记录同步版本','warn');return}
      conflict=null;paintConflict();setStatus('云端已同步','ok');return;
    }
    // Keep original remote snapshot as common base for a retry if the write fails.
    // A null row is treated as new; a concurrent insert returns a conflict and is re-read.
    if(row&&!saveMeta(id,row)){setStatus('无法保存本机同步版本，已暂停上传','warn');return}
    try{
      const table=client.from('learning_records');
      r=row
        ?await table.update({learning_data:target}).eq('user_id',id).eq('revision',row.revision).select('learning_data,revision,updated_at').maybeSingle()
        :await table.insert({user_id:id,learning_data:target}).select('learning_data,revision,updated_at').maybeSingle();
    }catch{return fail(id,e)}
    if(!isCurrent(id,e))return;
    if(r.error?.code==='23505'||(!r.error&&!r.data)){again=true;setStatus('检测到其他设备更新，正在重新检查…');return}
    if(r.error)return fail(id,e);
    if(!S.valid(r.data.learning_data)||!Number.isSafeInteger(r.data.revision)||!equal(r.data.learning_data,target)){
      setStatus('云端返回数据不一致，已停止上传','warn');return;
    }
    if(!saveMeta(id,r.data)){setStatus('云端已保存，但本机无法记录同步版本','warn');return}
    conflict=null;paintConflict();
    if(!equal(S.read(),target)){again=true;setStatus('有新的本机修改，等待同步…');}
    else setStatus('云端已同步','ok');
  }
  function fail(id,e){
    if(isCurrent(id,e))setStatus('云端暂未同步 · 本机记录已保留，联网后重试','warn');
  }
  function runSync(opts={}){
    if(!account||!client)return Promise.resolve();
    if(conflict&&!opts.prefer)return Promise.resolve();
    if(activeJob){again=true;return activeJob}
    clearTimeout(timer);
    activeJob=sync(opts).catch(()=>{if(account)setStatus('同步暂时失败 · 本机记录已保留','warn')}).finally(()=>{
      activeJob=null;
      if($('cloudSync'))$('cloudSync').disabled=!account;
      if(again){again=false;if(account&&!conflict)timer=setTimeout(()=>runSync(),250);}
    });
    return activeJob;
  }
  function schedule(ms=650){
    if(!account||conflict)return;
    setStatus('本机已保存 · 等待同步');
    clearTimeout(timer);timer=setTimeout(()=>runSync(),ms);
  }
  function setAccount(session){
    const next=session?.user||null;
    if(account?.id===next?.id){account=next;updateBar();return;}
    epoch++;clearTimeout(timer);again=false;conflict=null;
    account=next;S.switchProfile(account?.id||null);
    setStatus(account?'正在读取账户记录…':'仅保存到本机访客记录',account?'pending':'local');
    updateBar();paintDialog();
    if(account)runSync();
  }
  function guestImport(){
    if(!account||activeJob||conflict)return;
    if(statusKind!=='ok'||!meta(account.id)){showError('请先完成首次云端同步，再导入访客记录。');return;}
    try{
      if(localStorage.getItem(keyFor(account.id)+'.guest-imported')){
        showError('该设备的访客记录已导入过。为避免重复累计学习时间，请先导出访客记录，再手动核对新记录。');return;
      }
    }catch{showError('本机存储不可用，无法安全迁移。');return}
    const guest=S.readGuest();
    if(equal(guest,S.empty())){showError('此设备没有访客学习记录。');return}
    const local=S.read(),m=merge(S.empty(),local,guest);
    if(m.conflicts.length){
      showError('访客记录与账户的同一学习内容存在差异。请先导出访客记录，避免自动覆盖。');return
    }
    if(!confirm('将当前浏览器的访客学习记录合并到此账户并同步云端。访客记录仍会保留。继续吗？'))return;
    if(!S.save(m.data)){showError('无法保存本机记录，请先导出备份。');return}
    try{localStorage.setItem(keyFor(account.id)+'.guest-imported','1')}catch{}
    window.dispatchEvent(new Event('oxford-study-refresh'));showError('访客记录已合并，正在同步云端。');runSync();
  }
  async function logout(){
    if(!account)return;
    if(!conflict)await runSync();
    const m=meta(account.id);
    if((!m||!equal(m.base,S.read())||conflict)&&!confirm('仍有尚未同步的记录。退出后这些记录保留在本机的账户专属缓存中。确定退出？'))return;
    const {error}=await client.auth.signOut({scope:'local'});
    if(error){showError('退出失败，请稍后重试。');return;}
    setAccount(null);
  }
  async function submitAuth(ev){
    ev.preventDefault();if(working||!client)return;
    const email=$('cloudEmail')?.value.trim(),password=$('cloudPassword')?.value;
    const submit=$('cloudSubmit');working=true;submit.disabled=true;showError('正在处理…');
    try{
      let result;
      if(formMode==='reset'){
        result=await client.auth.resetPasswordForEmail(email,{redirectTo:SITE_URL});
        if(result.error)throw result.error;
        showError('如果邮箱已注册且邮件服务可用，你会收到密码重置邮件。');
      }else if(passwordRecovery){
        result=await client.auth.updateUser({password});
        if(result.error)throw result.error;
        passwordRecovery=false;formMode='signin';paintDialog();showError('密码已更新。');
      }else if(formMode==='signup'){
        result=await client.auth.signUp({email,password,options:{emailRedirectTo:SITE_URL}});
        if(result.error)throw result.error;
        if(result.data.session)setAccount(result.data.session);
        else{formMode='signin';paintDialog();showError('请查收邮箱验证邮件，验证后返回本网站登录。默认邮件服务仅支持项目团队邮箱。');}
      }else{
        result=await client.auth.signInWithPassword({email,password});
        if(result.error)throw result.error;
        setAccount(result.data.session);
      }
    }catch{showError('操作未成功。请核对邮箱、密码、邮箱验证及邮件服务设置，或稍后重试。');}
    finally{working=false;const b=$('cloudSubmit');if(b)b.disabled=false;}
  }
  function paintDialog(){
    const body=$('cloudDialogBody');if(!body)return;
    body.replaceChildren();
    const desc=escText('p',account?'此账户的记录单独缓存，并通过 Supabase 同步。访客记录不会自动上传。':'登录后可跨设备同步；未登录仍可在当前浏览器学习。','cloud-note');
    body.append(desc);
    const state=escText('p',status,'cloud-state');state.id='cloudDialogStatus';state.dataset.kind=statusKind;state.setAttribute('role','status');body.append(state);
    if(account&&!passwordRecovery){
      body.append(escText('strong',account.email||'已登录'));
      const buttons=escText('div','','cloud-actions');
      const syncButton=makeButton('立即同步',()=>runSync(),'cloud-primary');syncButton.id='cloudSync';syncButton.disabled=!!activeJob;
      buttons.append(syncButton,makeButton('退出登录',logout));body.append(buttons);
      const migrate=escText('div','','cloud-actions');
      migrate.append(makeButton('合并本机访客记录',guestImport),makeButton('导出访客记录',()=>backup(S.readGuest(),'guest')));
      body.append(migrate);
      const cf=escText('div','','cloud-conflict');cf.id='cloudConflict';body.append(cf);paintConflict();
      const msg=escText('p','','cloud-note');msg.id='cloudFormMessage';msg.setAttribute('aria-live','polite');body.append(msg);
      return;
    }
    if(!client){
      body.append(escText('p',ready?'登录组件加载失败。请联网后刷新。':'登录组件正在加载。'));
      body.append(makeButton('刷新页面',()=>location.reload()));return;
    }
    const form=document.createElement('form');form.className='cloud-form';
    if(!passwordRecovery){
      const label=escText('label','电子邮箱');const input=document.createElement('input');input.id='cloudEmail';input.type='email';input.autocomplete='email';input.required=true;label.append(input);form.append(label);
    }
    if(passwordRecovery||formMode!=='reset'){
      const label=escText('label',passwordRecovery?'新密码':'密码');const input=document.createElement('input');input.id='cloudPassword';input.type='password';input.autocomplete=passwordRecovery||formMode==='signup'?'new-password':'current-password';input.required=true;if(passwordRecovery||formMode==='signup')input.minLength=8;label.append(input);form.append(label);
    }
    const submit=escText('button',passwordRecovery?'保存新密码':formMode==='signup'?'注册账户':formMode==='reset'?'发送重置邮件':'登录','cloud-primary');submit.type='submit';submit.id='cloudSubmit';form.append(submit);form.addEventListener('submit',submitAuth);body.append(form);
    if(!passwordRecovery){
      const links=escText('div','','cloud-actions');
      const change=mode=>{formMode=mode;paintDialog()};
      if(formMode!=='signin')links.append(makeButton('返回登录',()=>change('signin')));
      if(formMode!=='signup')links.append(makeButton('注册账户',()=>change('signup')));
      if(formMode!=='reset')links.append(makeButton('忘记密码',()=>change('reset')));
      body.append(links);
    }
    const msg=escText('p','','cloud-note');msg.id='cloudFormMessage';msg.setAttribute('aria-live','polite');body.append(msg);
  }
  function mount(){
    const place=document.querySelector('#dashboard .dash-head, #wordStudy .rating-head');
    if(!place)return false;
    const bar=escText('div','','cloud-bar');
    const identity=escText('strong','访客模式');identity.id='cloudIdentity';
    const state=escText('span',status,'cloud-state');state.id='cloudStatus';state.setAttribute('role','status');
    const btn=makeButton('登录 / 注册',()=>{paintDialog();$('cloudDialog').showModal();});
    btn.id='cloudOpen';bar.append(identity,state,btn);place.insertAdjacentElement('afterend',bar);
    const dialog=document.createElement('dialog');dialog.id='cloudDialog';dialog.className='cloud-dialog';dialog.setAttribute('aria-labelledby','cloudTitle');
    const head=escText('div','','cloud-dialog-head');const title=escText('h2','账户与云端同步');title.id='cloudTitle';head.append(title,makeButton('关闭',()=>dialog.close()));
    const body=escText('div','','cloud-dialog-body');body.id='cloudDialogBody';dialog.append(head,body);document.body.append(dialog);
    dialog.addEventListener('click',ev=>{if(ev.target===dialog){const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)dialog.close();}});
    updateBar();return true;
  }
  async function initialize(){
    if(!mount())return;
    try{
      if(!window.supabase?.createClient){
        await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
          script.async=true;script.onload=resolve;script.onerror=reject;document.head.append(script);
        });
      }
      client=window.supabase.createClient(PROJECT_URL,PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
      client.auth.onAuthStateChange((event,session)=>{
        // Supabase callbacks run with an auth lock; defer network operations until after callback returns.
        setTimeout(()=>{
          if(event==='PASSWORD_RECOVERY'){passwordRecovery=true;setAccount(session);paintDialog();if(!$('cloudDialog').open)$('cloudDialog').showModal();}
          else setAccount(session);
        },0);
      });
      const {data,error}=await client.auth.getSession();
      ready=true;
      if(error){setStatus('登录状态暂无法读取；访客记录仍可使用','warn');}
      else if(data.session)setAccount(data.session);
      else{setStatus('仅保存到本机访客记录','local');updateBar();}
      if($('cloudDialog').open)paintDialog();
    }catch{
      ready=true;client=null;setStatus('云端组件暂不可用 · 访客记录仍可使用','warn');if($('cloudDialog').open)paintDialog();
    }
  }
  window.addEventListener('oxford-study-saved',ev=>{if(account&&ev.detail.profile===account.id)schedule()});
  window.addEventListener('storage',ev=>{if(account&&ev.key===S.storageKey())schedule(1200)});
  window.addEventListener('online',()=>runSync());
  window.addEventListener('focus',()=>runSync());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)runSync()});
  setInterval(()=>{if(!document.hidden&&account)runSync()},30000);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});else initialize();
})();
