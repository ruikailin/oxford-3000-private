(() => {
  'use strict';
  const S=window.Study, get=id=>document.getElementById(id);
  const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x};
  const words=window.WORDS, index=new Map(words.map(w=>[w.id,w]));
  const ordered=[...words].sort((a,b)=>Number(b.ready)-Number(a.ready)||Number(b.hasAudio)-Number(a.hasAudio));
  const levels=['A1','A2','B1','B2'];
  const format=n=>n.toLocaleString('en-US');
  const modal=get('progressDialog'),body=get('dialogBody');
  const percent=(a,b)=>Number((100*a/b).toFixed(2))+'%';
  function dayAgo(n){
    const date=new Date();date.setHours(12,0,0,0);date.setDate(date.getDate()-n);return S.isoDay(date);
  }
  function dialog(title){
    get('dialogTitle').textContent=title;body.replaceChildren();modal.showModal();
  }
  get('closeDialog').onclick=()=>modal.close();
  modal.addEventListener('click',ev=>{if(ev.target===modal){
    const r=modal.getBoundingClientRect();
    if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)modal.close();
  }});
  function showList(title,ids,emptyText,info,review=false){
    dialog(title);
    if(!ids.length){body.append(el('p',emptyText));return}
    const list=el('div',undefined,'study-list');
    for(const id of ids){
      const w=index.get(id);if(!w)continue;
      const link=el('a');link.href=w.path+(review?'?study=review':'');
      link.append(el('strong',w.word),el('span',info?info(id):w.levels.join(' / ')));
      list.append(link);
    }
    body.append(list);
  }
  function folded(isFolded){
    get('dashBody').hidden=isFolded;get('foldDash').textContent=isFolded?'展开':'收起';
    get('foldDash').setAttribute('aria-expanded',String(!isFolded));
  }
  get('foldDash').onclick=()=>{const data=S.read();data.fold=!data.fold;S.save(data);folded(data.fold)};
  function browseLevel(level){
    get('search').value='';get('level').value=level;
    for(const id of ['audioOnly','completeOnly'])if(get(id).getAttribute('aria-pressed')==='true')get(id).click();
    get('tabDifficulty').click();const target=get('section-'+level);
    if(target){target.open=true;target.querySelector('summary').focus({preventScroll:true});target.scrollIntoView({block:'start'})}
  }
  function showCalendar(days){
    const grid=get('days'),focused=grid.contains(document.activeElement)?document.activeElement.dataset.day:null;
    grid.replaceChildren();
    for(let i=83;i>=0;i--){
      const day=dayAgo(i),items=days.get(day)||new Map(),n=items.size;
      const btn=el('button',undefined,n>20?'heat3':n>10?'heat2':n?'heat1':'');
      btn.dataset.day=day;
      btn.title=day+' · '+new Date(day+'T12:00:00').toLocaleDateString('zh-CN',{weekday:'short'})+' · '+n+' 个单词';
      btn.setAttribute('aria-label',btn.title);
      btn.onclick=()=>showList(day+' · '+n+' 词',[...items.keys()],'这一天没有单词记录。',id=>[...items.get(id)].join(' / '));
      grid.append(btn);
      if(focused===day)btn.focus({preventScroll:true});
    }
  }
  let wakeTimer;
  function renderDashboard(){
    const data=S.read(), history=data.history, ids=Object.keys(history);
    const mastered=new Set(ids.filter(id=>S.progress(history[id]).status===2));
    const due=S.dueIds(data), misses=new Map(), days=new Map();
    for(const id of ids){
      const rows=history[id];
      rows.forEach((row,i)=>{
        const day=row[2];if(!days.has(day))days.set(day,new Map());
        const entries=days.get(day);if(!entries.has(id))entries.set(id,new Set());
        entries.get(id).add(i?'复习':'新词');
        if(row[1]===0)misses.set(id,(misses.get(id)||0)+1);
      });
    }
    const errors=ids.filter(id=>misses.get(id)>=2).sort((a,b)=>misses.get(b)-misses.get(a));
    const today=days.get(dayAgo(0))||new Map();
    let streak=0;const offset=days.has(dayAgo(0))?0:1;
    while(days.has(dayAgo(offset+streak)))streak++;
    folded(data.fold);
    get('masterCount').textContent=format(mastered.size);
    get('activeCount').textContent=format(ids.length-mastered.size);
    get('newCount').textContent=format(words.length-ids.length);
    get('masterPercent').textContent=percent(mastered.size,words.length);
    get('masterRing').style.setProperty('--master',percent(mastered.size,words.length));
    get('masterRing').style.setProperty('--seen',percent(ids.length,words.length));
    get('favNum').textContent=data.favorite.length;
    get('errorNum').textContent=errors.length;
    get('dueCount').textContent=due.length;
    get('streak').textContent='连续学习 '+streak+' 天';
    const goalArea=get('todayStats');goalArea.replaceChildren();
    const values=['新词','复习'].map(type=>[...today.values()].filter(types=>types.has(type)).length);
    values.push(Math.floor((data.seconds[dayAgo(0)]||0)/60));
    ['新词','复习','分钟'].forEach((name,i)=>{
      const stat=el('div'),v=el('div');v.append(el('strong',values[i]),el('span',' / '+data.goals[i]));
      stat.append(el('span',name),v);goalArea.append(stat);
    });
    const levelArea=get('levelProgress');
    for(const code of levels){
      const all=words.filter(w=>w.levels.includes(code)),n=all.filter(w=>mastered.has(w.id)).length;
      let btn=get('progress-'+code);
      if(!btn){
        btn=el('button');btn.id='progress-'+code;
        btn.append(el('strong',code),el('span'),el('div',undefined,'level-track'));
        btn.lastChild.append(el('div'));
        btn.onclick=()=>browseLevel(code);levelArea.append(btn);
      }
      btn.children[1].textContent=n+' / '+all.length;
      btn.lastChild.firstChild.style.width=percent(n,all.length);
      btn.title=code+' 已掌握 '+n+' / '+all.length+' ('+percent(n,all.length)+')';
      btn.setAttribute('aria-label',btn.title+'，浏览本级单词');
    }
    get('favList').onclick=()=>showList('我的收藏',data.favorite,'点击单词页底部的“收藏”，就能在这里找到它。');
    get('errorList').onclick=()=>showList('易错词',errors,'累计两次选择“不认识”的单词会显示在这里。',id=>'不认识 '+misses.get(id)+' 次');
    get('dueList').onclick=()=>showList('待复习',due,'目前没有到期的单词。',id=>{
      const state=S.progress(history[id]);
      return state.fast?'快速验证':state.status===2?'掌握后复查':'普通复习';
    },true);
    const first=ordered.find(w=>!history[w.id]);
    const resume=get('resume'),learn=get('learnNew'),review=get('review');
    resume.disabled=!data.last;
    resume.title=data.last?'继续学习 '+index.get(data.last).word:'打开过单词页后可以继续学习';
    resume.onclick=()=>{if(data.last)location.href=index.get(data.last).path};
    learn.disabled=!first;learn.onclick=()=>{if(first){try{sessionStorage.removeItem("oxford3000.navigation.new")}catch{}location.href=first.path+"?study=new"}};
    const upcoming=ids.map(id=>({id,...S.progress(history[id])})).sort((a,b)=>a.next-b.next)[0];
    const notice=get('reviewNotice');
    notice.hidden=!upcoming;
    if(upcoming){
      const label=upcoming.fast?'快速验证':upcoming.status===2?'掌握后复查':'普通复习';
      notice.textContent=(due.length?'现在可复习':'下次复习 '+S.dateLabel(upcoming.next))+' · '+index.get(upcoming.id).word+' · '+label;
      notice.href=index.get(upcoming.id).path+(due.length?'?study=review':'');
    }
    clearTimeout(wakeTimer);
    if(upcoming&&!due.length)wakeTimer=setTimeout(renderDashboard,Math.max(50,Math.min(upcoming.next-Date.now()+40,2147483000)));
    review.disabled=!due.length;
    review.title=due.length?'复习到期的 '+due.length+' 个单词':'暂无到期单词';
    review.onclick=()=>{const id=S.dueIds(S.read())[0];if(id){try{sessionStorage.removeItem('oxford3000.navigation.review')}catch{}location.href=index.get(id).path+'?study=review'}else renderDashboard()};
    if(get('calendar').open)showCalendar(days);
    get('calendar').ontoggle=()=>{if(get('calendar').open)showCalendar(days)};
  }
  get('editGoals').onclick=()=>{
    dialog('设置与备份');body.append(get('settingsTemplate').content.cloneNode(true));
    const form=get('goalForm'),fields=[...form.querySelectorAll('input')],data=S.read(),msg=get('backupResult');
    fields.forEach((input,i)=>input.value=data.goals[i]);
    form.onsubmit=ev=>{
      ev.preventDefault();const fresh=S.read();fresh.goals=fields.map(x=>Number(x.value));
      S.save(fresh);modal.close();renderDashboard();
    };
    get('exportStudy').onclick=()=>{
      const blob=new Blob([JSON.stringify(S.read(),null,2)],{type:'application/json'});
      const a=el('a');a.href=URL.createObjectURL(blob);a.download='Oxford3000-progress-'+S.isoDay()+'.json';
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    };
    get('importStudy').onclick=()=>get('importFile').click();
    get('importFile').onchange=async ev=>{
      const file=ev.target.files[0];if(!file)return;
      ev.target.value='';
      try{
        const incoming=JSON.parse(await file.text());
        if(!S.valid(incoming))throw Error();
        if(!confirm('将用备份中的 '+Object.keys(incoming.history).length+' 个学习记录替换当前进度、目标和收藏。确认导入？'))return;
        if(!S.save(incoming)){msg.textContent='当前浏览器无法保存记录。';return}
        modal.close();renderDashboard();
      }catch{msg.textContent='无法导入。请选择本网站导出的有效学习记录 JSON 文件。'}
    };
  };
  renderDashboard();
  window.addEventListener('oxford-study-refresh',renderDashboard);
  window.addEventListener('pageshow',ev=>{if(ev.persisted)renderDashboard()});
  window.addEventListener('storage',ev=>{if(ev.key===S.storageKey()||ev.key===null)renderDashboard()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderDashboard()});
  setInterval(()=>{if(!document.hidden)renderDashboard()},30000);
})();
