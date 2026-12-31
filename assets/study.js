(() => {
  'use strict';
  const key='oxford3000.learning.v1', doc=document;
  const assetRoot=new URL('.',doc.currentScript.src);
  let activeProfile=null, activeKey=key;
  const byId=id=>doc.getElementById(id);
  const labels=['陌生','模糊','认识','掌握'];
  const intervals=[600000,86400000,259200000,604800000,1209600000,2592000000,5184000000,7776000000];
  const isoDay=(date=new Date())=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  const empty=()=>({version:2,goals:[20,45,30],history:{},favorite:[],seconds:{},last:null,fold:false});
  const known=new Set(window.STUDY_ORDER||window.WORDS.map(w=>w.id));
  const isDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&isoDay(new Date(d+'T12:00:00'))===d;
  function valid(data){
    const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
    if(!obj(data)||![1,2].includes(data.version)||!Array.isArray(data.goals)||data.goals.length!==3||
       !data.goals.every((x,i)=>Number.isInteger(x)&&x>0&&x<=(i===2?1440:2980))||
       !Array.isArray(data.favorite)||!data.favorite.every(id=>known.has(id))||new Set(data.favorite).size!==data.favorite.length||
       !obj(data.history)||!obj(data.seconds)||!(data.last===null||known.has(data.last))||typeof data.fold!=='boolean')return false;
    if(!Object.entries(data.seconds).every(([day,n])=>isDay(day)&&Number.isFinite(n)&&n>=0))return false;
    return Object.entries(data.history).every(([id,rows])=>known.has(id)&&Array.isArray(rows)&&rows.length&&
      rows.every((row,i)=>Array.isArray(row)&&((row.length===3&&(!i||rows[i-1].length===3))||(data.version===2&&row.length===4&&["B","V7"].includes(row[3])))&&Number.isSafeInteger(row[0])&&row[0]>0&&row[0]<8640000000000000&&
       (i===0||row[0]>=rows[i-1][0])&&Number.isInteger(row[1])&&row[1]>=0&&row[1]<=3&&isDay(row[2])));
  }
  let memory=empty(),available=true;
  function warn(message){
    const box=doc.querySelector('.study-warning');
    if(box){box.hidden=false;box.textContent=message;}
  }
  function read(){
    if(!available)return memory;
    try{
      const str=localStorage.getItem(activeKey);
      memory=str?JSON.parse(str):empty();
      return memory;
    }catch{
      available=false;warn('当前浏览器无法读取记录，本页操作仅临时保留。');return memory;
    }
  }
  function save(data,{remote=false}={}){
    memory=data;
    if(!available)return false;
    try{localStorage.setItem(activeKey,JSON.stringify(data));if(!remote)window.dispatchEvent(new CustomEvent('oxford-study-saved',{detail:{profile:activeProfile}}));return true}
    catch{available=false;warn('记录未能保存，请检查浏览器的存储权限和可用空间。');return false}
  }
  function readGuest(){
    try{const raw=localStorage.getItem(key);const value=raw?JSON.parse(raw):empty();return valid(value)?value:empty()}catch{return empty()}
  }
  function switchProfile(uid){
    const next=uid||null;
    if(next===activeProfile)return;
    activeProfile=next;activeKey=next?key+'.user.'+next:key;
    memory=empty();available=true;read();
    window.dispatchEvent(new Event('oxford-study-refresh'));
  }
  function applyRemote(data){
    if(!valid(data))return false;
    const ok=save(data,{remote:true});
    window.dispatchEvent(new Event('oxford-study-refresh'));
    return ok;
  }
  const DAY=86400000, RETRY=600000, UNDO=300000;
  const gaps=[[1,2,4,7,14,30,60],[2,3,5,10,21,45,90]];
  const statusNames=['未学习','学习中','已掌握'];
  // Replay stored answers so corrections, imports and the dashboard always agree.
  // A v1 answer has three fields. Its original due time and status are retained.
  function legacy(rows,n){
    const [at,rating]=rows[n-1];
    let step=rating;
    if(step>=2)for(let i=n-2;i>=0&&step<7&&rows[i][1]>=2;i--)step++;
    return {status:rating===3?2:1,passes:rating===3?4:0,fast:false,
      next:at+intervals[step],last:rating,first:rows[0][0],restoring:false};
  }
  function transition(prev,rating,now,legacyB=false){
    const first=prev.first??now;
    const base={first,status:1,passes:prev.passes,fast:false,restoring:false,last:rating};
    if(rating===0)return {...base,passes:0,next:now+RETRY};
    if(rating===1)return {...base,passes:prev.status===2?3:Math.max(0,prev.passes-1),
      restoring:prev.status===2,next:now+DAY};
    if(!prev.status)return {...base,fast:legacyB&&rating===3,next:now+(legacyB?DAY:gaps[rating-2][0]*DAY)};
    // Only the first scheduled review after an initial Easy can verify this shortcut.
    if(now<prev.next)return prev;
    if(legacyB&&prev.fast&&rating===3&&now-first>=DAY){
      return {...base,status:2,passes:4,next:now+7*DAY};
    }
    // A ten-minute recovery check never counts as a full spaced review.
    const passes=Math.min(6,prev.passes+(prev.last===0?0:1));
    const mastered=prev.status===2||prev.restoring||(passes>=4&&now-first>=14*DAY);
    return {...base,status:mastered?2:1,passes,next:now+gaps[rating-2][passes]*DAY};
  }
  function progress(rows=[]){
    let i=0;
    while(i<rows.length&&rows[i].length===3)i++;
    let state=i?legacy(rows,i):{status:0,passes:0,fast:false,next:null};
    for(;i<rows.length;i++)state=transition(state,rows[i][1],rows[i][0],rows[i][3]==="B");
    return {...state,fast:false}; // old schedules/status retained; no new shortcut
  }
  function due(rows){return progress(rows).next}
  function dueIds(data,now=Date.now()){
    return Object.entries(data.history).map(([id,rows])=>[id,due(rows)])
      .filter(([,t])=>t!==null&&t<=now).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).map(([id])=>id);
  }
  // The same gate and transition calculate the button previews and actual results.
  function previewRating(prev,rating,now=Date.now()){
    if(!Number.isInteger(rating)||rating<0||rating>3)return null;
    const early=prev.status&&now<prev.next;
    if(early&&(rating>=2||rating>=prev.last))return null;
    const next=transition(prev,rating,now);
    // Early lower ratings may only shorten an existing plan, never postpone it.
    // Keep replay/transition unchanged so earlier records and backups retain their dates.
    if(early&&next.next>=prev.next)return null;
    return next;
  }
  function intervalLabel(state,now){
    if(!state)return '保持原计划';
    const gap=state.next-now;
    return gap===RETRY?'10 分钟后':gap/DAY+' 天后';
  }
  function record(data,id,rating,now=Date.now()){
    if(!known.has(id)||!Number.isInteger(rating)||rating<0||rating>3)return false;
    const rows=data.history[id]||[], prev=progress(rows);
    if(rows.length&&now<rows.at(-1)[0])return false;
    if(!previewRating(prev,rating,now))return false;
    rows.push([now,rating,isoDay(new Date(now)),'V7']);
    data.version=2;data.history[id]=rows;data.last=id;
    return true;
  }
  function canUndo(rows,now=Date.now()){
    const last=rows?.at(-1);
    return ['B','V7'].includes(last?.[3])&&now>=last[0]&&now-last[0]<UNDO;
  }
  function undo(data,id,now=Date.now()){
    const rows=data.history[id];
    if(!canUndo(rows,now))return false;
    rows.pop();
    if(!rows.length)delete data.history[id];
    return true;
  }
  function difficulty(rows=[]){
    let included=false,errors=0,mastery=0,totalErrors=0,recoveries=0;
    for(const [,rating] of rows){
      if(rating===0){totalErrors++;errors++;if(!included&&errors>=2){included=true;mastery=0}}
      if(included&&rating===3&&++mastery===3){included=false;errors=0;mastery=0;recoveries++}
    }
    return {included,errors,mastery,totalErrors,recoveries};
  }
  function latestUndo(data,now=Date.now()){
    return Object.entries(data.history).filter(([,rows])=>canUndo(rows,now))
      .sort((a,b)=>b[1].at(-1)[0]-a[1].at(-1)[0])[0]?.[0]||null;
  }
  const descriptions=['想不起来或答错','需要提示','独立答对','立即答对'];
  function ratingGroup(id,data,onRate,compact=false){
    const group=doc.createElement('div');group.className='ratings v7-ratings'+(compact?' v7-compact':'');
    group.setAttribute('role','group');group.setAttribute('aria-label','本次单词掌握程度');
    const state=progress(data.history[id]),now=Date.now();
    labels.forEach((label,i)=>{
      const b=doc.createElement('button');b.type='button';b.dataset.rating=String(i);
      const title=doc.createElement('span');title.className='rating-title';const dot=doc.createElement('i');dot.className='rating-dot';dot.setAttribute('aria-hidden','true');title.append(dot,label);b.append(title);
      if(!compact){const desc=doc.createElement('small');desc.textContent=descriptions[i];b.append(desc)}
      const interval=doc.createElement('small');interval.className='rating-interval';const candidate=previewRating(state,i,now);
      interval.textContent=intervalLabel(candidate,now);b.append(interval);
      b.setAttribute('aria-label',label+'，'+descriptions[i]+'，'+interval.textContent);
      b.setAttribute('aria-disabled',String(!candidate));b.onclick=()=>onRate(i);group.append(b);
    });return group;
  }
  function dateLabel(t){
    return new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  }
  window.Study={key,read,save,valid,empty,readGuest,switchProfile,applyRemote,profile:()=>activeProfile,storageKey:()=>activeKey,isoDay,record,undo,progress,due,dueIds,dateLabel,labels,statusNames,previewRating,intervalLabel,difficulty,latestUndo,canUndo,ratingGroup,version:7};
  if(location.protocol==='https:'||location.protocol==='http:'){
    const cloud=doc.createElement('script');cloud.src=new URL('cloud.js',assetRoot).href;
    cloud.async=true;cloud.onerror=()=>warn('云端组件暂不可用；本机访客学习仍可使用。');
    doc.head.append(cloud);
  }
  const box=byId('wordStudy');
  if(!box){
    if(location.protocol==='file:')warn('本地文件的学习记录可能按页面分开保存。请使用在线版汇总进度。');
    return;
  }
  // Word pages only: keep Word Forms immediately after the word card and before study ratings.
  // Existing pages use a plain section heading; new pages carry an explicit class and are already ordered.
  const formsCard=Array.from(box.parentElement.children).find(section=>{
    if(section.tagName!=='SECTION')return false;
    const title=section.firstElementChild;
    return section.classList.contains('word-forms-card')||
      (title&&/^H[23]$/.test(title.tagName)&&title.textContent.trim()==='Word Forms · 词形变化');
  });
  if(formsCard&&formsCard.nextElementSibling!==box)box.parentElement.insertBefore(formsCard,box);
  // Word pages only: the same selected display theme is remembered between words.
  // The homepage never sets a theme attribute or receives a switch.
  const wordThemeKey='oxford3000.word-theme.v1';
  let wordTheme='ink';
  try{if(localStorage.getItem(wordThemeKey)==='color')wordTheme='color'}catch{}
  const wordThemeButton=doc.createElement('button');
  wordThemeButton.type='button';wordThemeButton.id='wordThemeToggle';
  function renderWordTheme(){
    doc.documentElement.dataset.oxfordWordTheme=wordTheme;
    wordThemeButton.textContent=wordTheme==='ink'?'墨水屏 · 切换彩色':'彩色 · 切换墨水屏';
    wordThemeButton.setAttribute('aria-pressed',String(wordTheme==='ink'));
    wordThemeButton.setAttribute('aria-label',wordTheme==='ink'?'当前墨水屏，切换彩色':'当前彩色，切换墨水屏');
  }
  wordThemeButton.addEventListener('click',()=>{
    wordTheme=wordTheme==='ink'?'color':'ink';
    try{localStorage.setItem(wordThemeKey,wordTheme)}catch{}
    renderWordTheme();
  });
  const wordHeader=doc.querySelector('main>header');
  if(wordHeader)wordHeader.append(wordThemeButton);
  renderWordTheme();
  const id=box.dataset.word;
  if(!known.has(id))return;
  box.className='card study-card';
  box.innerHTML=`<div class="rating-head"><h2>学习评价</h2><button type="button" id="favoriteWord" aria-pressed="false"></button></div>
    <div class="review-summary" aria-live="polite">
      <div class="review-title"><strong id="progressState"></strong><span id="studyResult"></span></div>
      <div id="reviewHint"></div><div id="reviewMessage"></div>
    </div>
    <div class="ratings" role="group" aria-label="本次单词掌握程度">${labels.map((label,i)=>'<button type="button" data-rating="'+i+'"><span class="rating-title"><i class="rating-dot" aria-hidden="true"></i>'+label+'</span><small>'+descriptions[i]+'</small><small class="rating-interval"></small></button>').join('')}</div>
    <div class="rule-row"><details class="rating-rules"><summary>复习规则</summary>
      <p><strong>🔴 陌生：</strong>想不起来或答错。清零通过次数，10 分钟后巩固；这次巩固不计入到期通过次数。</p>
      <p><strong>🟠 模糊：</strong>需要提示。通过次数减少 1 次（最低为 0），24 小时后复习。若原来已掌握，则退回 3 次，下次到期选择「认识」或「掌握」即可恢复已掌握。</p>
      <p><strong>🟡 认识：</strong>独立答对。首次评价安排 1 天后复习，到期答对计入通过次数，后续间隔随通过次数增加。</p>
      <p><strong>🟢 掌握：</strong>立即答对。首次评价安排 2 天后复习；到期答对计入通过次数，后续按通过次数延长。</p>
      <p><strong>普通复习：</strong>自首次有效评价起至少 14 天，并累计通过 4 次到期复习，才成为已掌握。到期选择「认识」或「掌握」算通过；已掌握后仍需定期复查。</p>
      <p><strong>提前复习：</strong>提前答对不增加次数、不推迟复习。只有比上次更低且确实能缩短复习时间的「陌生」或「模糊」才会重新安排；否则保持原计划。每个单词按整体评价，误点后可在 5 分钟内撤销。</p>
      <p><strong>易错词：</strong>累计两次有效「陌生」进入，入列后累计三次有效「掌握」自动移出，随后重新计算入列条件。收藏仅由用户手动管理。快速复习与闪卡仅收录到期词。</p>
    </details><button id="undoRating" hidden>撤销本次评价</button></div>
    <p class="study-warning" role="alert" hidden></p>`;
  if(location.protocol==='file:')warn('本地文件可能无法跨单词汇总进度。建议使用在线版记录学习。');
  const favorite=byId('favoriteWord'),status=byId('studyResult');
  const navigation=byId('wordNavigation');
  const mode=new URLSearchParams(location.search).get('study');
  const reviewing=mode==='review', learning=mode==='new';
  const order=window.STUDY_ORDER;
  const at=order.indexOf(id);
  // Retain the route actually followed within a review or new-word session.
  let trail=[];
  const trailKey='oxford3000.navigation.'+mode;
  if(reviewing||learning){
    try{trail=JSON.parse(sessionStorage.getItem(trailKey)||'[]').filter(x=>known.has(x))}catch{}
    if(!trail.includes(id))trail.push(id);
    try{sessionStorage.setItem(trailKey,JSON.stringify(trail))}catch{}
  }
  if(navigation){
    navigation.innerHTML='<a id="previousWord"></a><a href="../../../index.html#dashboard">返回首页</a><a id="nextWord"></a>';
    navigation.className='word-navigation';
  }
  function wordLink(target){
    return '../../../words/'+target[0]+'/'+target+'/index.html'+
      (reviewing?'?study=review':learning?'?study=new':'');
  }
  function setNavLink(link,target,label){
    if(!link)return;
    link.textContent=label;
    if(target){link.href=wordLink(target);link.removeAttribute('aria-disabled');link.removeAttribute('tabindex')}
    else{link.removeAttribute('href');link.setAttribute('aria-disabled','true');link.tabIndex=-1}
  }
  const buttons=[...box.querySelectorAll('[data-rating]')];
  const stateBadge=byId('progressState'),hint=byId('reviewHint'),message=byId('reviewMessage'),undoButton=byId('undoRating');
  let updateTimer;
  function renderWord(feedback=''){
    const data=read(),rows=data.history[id],saved=data.favorite.includes(id);
    const state=progress(rows), now=Date.now(),ready=state.status>0&&now>=state.next;
    favorite.setAttribute('aria-pressed',String(saved));
    favorite.textContent=saved?'★ 已收藏':'☆ 收藏';
    stateBadge.textContent=statusNames[state.status];
    stateBadge.dataset.state=String(state.status);
    undoButton.hidden=!canUndo(rows,now);
    buttons.forEach((button,i)=>{
      button.classList.toggle('rated',!ready&&state.last===i);
      const interval=intervalLabel(previewRating(state,i,now),now);
      button.querySelector('.rating-interval').textContent=interval;
      button.setAttribute('aria-label',labels[i]+'，'+descriptions[i]+'，'+interval);
    });
    message.textContent=feedback;
    status.textContent=state.status?(ready?'已到复习时间':'下次复习 '+dateLabel(state.next)):'';
    if(!state.status)hint.textContent='首次评价后进入学习中，按计划完成到期复习。';
    else if(state.status===2)hint.textContent=ready?'到期复查 · 请选择本次回忆的难度。':'已掌握，按计划定期复查。';
    else if(state.restoring)hint.textContent='学习中 · 下次到期选「认识」或「掌握」即可恢复掌握。';
    else hint.textContent='普通复习 · 已通过 '+Math.min(state.passes,4)+' / 4 次。'+
      (state.last===0?'10 分钟后的巩固不计入通过次数。':'首次学习满 14 天且达到 4 次即可掌握。');
    const error=difficulty(rows);if(error.included)hint.textContent+=' · 易错词恢复 '+error.mastery+' / 3。';
    const trailAt=trail.indexOf(id);
    const previous=reviewing||learning?trail[trailAt-1]:order[at-1];
    const target=reviewing?dueIds(data).find(other=>other!==id):
      learning?order.find(other=>other!==id&&!data.history[other]):order[at+1];
    setNavLink(byId('previousWord'),previous,'← 上一个单词');
    setNavLink(byId('nextWord'),target,(reviewing?'复习下一个':learning?'学习下一个':'下一个单词')+' →');
    clearTimeout(updateTimer);
    const wakeAt=Math.min(ready||!state.status?Infinity:state.next,undoButton.hidden?Infinity:rows.at(-1)[0]+UNDO);
    if(Number.isFinite(wakeAt))updateTimer=setTimeout(()=>renderWord(),Math.min(wakeAt-now+40,2147483000));
  }
  buttons.forEach((button,i)=>button.addEventListener('click',()=>{
    const data=read();
    if(!record(data,id,i)){
      renderWord('尚未到期，本次评价不符合调整条件；复习进度和时间保持不变。');return;
    }
    save(data);renderWord();
  }));
  undoButton.onclick=()=>{
    const data=read();
    if(undo(data,id)){save(data);renderWord('已撤销，恢复到上次评价前的状态。')}
    else renderWord('已超过 5 分钟，无法撤销。');
  };
  favorite.onclick=()=>{
    const data=read();
    data.favorite=data.favorite.includes(id)?data.favorite.filter(x=>x!==id):[...data.favorite,id];
    save(data);renderWord();
  };
  function visit(){
    const data=read();data.last=id;save(data);renderWord();
  }
  visit();
  window.addEventListener('pageshow',ev=>{if(ev.persisted)visit()});
  window.addEventListener('storage',ev=>{if(ev.key===activeKey||ev.key===null)renderWord()});
  window.addEventListener('oxford-study-refresh',()=>{previous=lastAction=Date.now();renderWord()});
  // Count active reading only, and cap inactivity at one minute.
  let lastAction=Date.now(),previous=lastAction;
  function tick(){
    const now=Date.now(),elapsed=Math.min(now,lastAction+60000)-previous;
    const day=isoDay(new Date(previous));previous=now;
    if(elapsed<=0||elapsed>16000)return;
    const data=read();data.seconds[day]=(data.seconds[day]||0)+elapsed/1000;save(data);

  }
  function active(){lastAction=Date.now()}
  for(const type of ['pointerdown','keydown','scroll','playing'])doc.addEventListener(type,active,{capture:true,passive:true});
  doc.addEventListener('visibilitychange',()=>{
    if(doc.hidden)tick();else{previous=lastAction=Date.now();renderWord()}
  });
  window.addEventListener('pagehide',()=>{if(!doc.hidden)tick()});
  setInterval(()=>{if(!doc.hidden)tick()},10000);
})();

