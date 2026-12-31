(() => {
  'use strict';
  const S=window.Study, index=new Map(window.WORDS.map(w=>[w.id,w]));
  const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
  const button=(label,fn,cls)=>{const b=e('button',label,cls);b.type='button';b.onclick=fn;return b};
  const host=document.getElementById('dashboard');
  const modal=e('dialog',undefined,'v7-flash-dialog');modal.id='flashReviewDialog';modal.setAttribute('aria-labelledby','flashHeading');
  const head=e('div',undefined,'v7-flash-header'), title=e('h2','Flashcard Review · 闪卡复习');title.id='flashHeading';
  head.append(title,button('暂停／返回首页',()=>modal.close()));const body=e('div',undefined,'v7-flash-body');modal.append(head,body);host.append(modal);
  let session=null,profileKey=null,flipped=false,message='',token=0,audio=null,started=0,lastActive=0,clock=0,profile=null,metaCache=new Map();
  const key=()=>S.storageKey()+'.v7-flash-session';
  const isDue=(data,id,now=Date.now())=>{const p=S.progress(data.history[id]);return p.status>0&&p.next<=now};
  function load(){
    if(profileKey===key())return session;
    stopAudio();profileKey=key();profile=S.profile();session=null;flipped=false;message='';
    try{
      const q=JSON.parse(sessionStorage.getItem(profileKey)||'null');
      if(q&&Array.isArray(q.queue)&&q.queue.every(id=>index.has(id))&&new Set(q.queue).size===q.queue.length&&Number.isInteger(q.pos)&&q.pos>=0&&q.pos<=q.queue.length&&Array.isArray(q.results)&&Array.isArray(q.skipped)&&Number.isFinite(q.ms))session=q;
    }catch{}
    return session;
  }
  function save(){try{if(profileKey&&session)sessionStorage.setItem(profileKey,JSON.stringify(session))}catch{}}
  function updateHome(){window.dispatchEvent(new Event('oxford-study-refresh'))}
  function stopAudio(){if(audio){audio.pause();audio=null}}
  function safeMedia(path,base){
    if(typeof path!=='string'||!path)return null;
    try{const url=new URL(path,base);return ['https:','http:'].includes(url.protocol)?url.href:null}catch{return null}
  }
  async function metadata(id){
    if(metaCache.has(id))return metaCache.get(id);
    const base=new URL(index.get(id).path,document.baseURI), url=new URL('word.json',base);
    const response=await fetch(url,{cache:'force-cache'});if(!response.ok)throw Error('metadata unavailable');
    const data=await response.json();if(!data||typeof data!=='object')throw Error('invalid word data');
    const value={data,base};metaCache.set(id,value);return value;
  }
  function makeAudio(path,base,label,enLine=null){
    const src=safeMedia(path,base);
    if(!src){const n=e('span','录音待补充','v7-note');return n}
    const b=button('🔊',()=>{
      stopAudio();audio=new Audio(src);const a=audio;b.disabled=true;
      if(enLine)enLine.classList.add('v7-playing');
      const done=()=>{b.disabled=false;enLine?.classList.remove('v7-playing')};
      a.addEventListener('ended',done,{once:true});a.addEventListener('pause',done,{once:true});a.addEventListener('error',done,{once:true});
      a.play().catch(()=>{done();setMessage('录音暂无法播放，请稍后重试。')});
    },'v7-audio');b.setAttribute('aria-label',label);return b;
  }
  function setMessage(text){message=text;const n=body.querySelector('.v7-flash-message');if(n)n.textContent=text}
  function addTime(){
    const now=Date.now();if(!started||!session||profile!==S.profile()){started=now;return}
    const ms=Math.max(0,Math.min(now,lastActive+60000)-started);started=now;
    if(ms>0&&ms<20000){
      session.ms+=ms;const data=S.read(),day=S.isoDay(new Date(now));data.seconds[day]=(data.seconds[day]||0)+ms/1000;S.save(data);save();
    }
  }
  function beginTime(){started=lastActive=Date.now();clearInterval(clock);clock=setInterval(()=>{if(!document.hidden)addTime()},10000)}
  function endTime(){addTime();clearInterval(clock);clock=0;started=0}
  function skipNotDue(){
    if(!session)return;
    const data=S.read();
    while(session.pos<session.queue.length&&!isDue(data,session.queue[session.pos])){
      session.skipped.push({id:session.queue[session.pos],reason:'已不再到期'});session.pos++;
    }
    save();
  }
  function counts(data){return {mastered:Object.values(data.history).filter(r=>S.progress(r).status===2).length,errors:Object.values(data.history).filter(r=>S.difficulty(r).included).length}}
  function start(){
    load();if(!session||session.pos>=session.queue.length){
      const data=S.read(),queue=S.dueIds(data).filter(id=>index.has(id));if(!queue.length){updateHome();return}
      session={queue,pos:0,results:[],skipped:[],ms:0,initial:counts(data)};
    }
    flipped=false;message='';save();if(!modal.open)modal.showModal();beginTime();render();updateHome();
  }
  function canUndo(){
    const r=session?.results.at(-1);if(!r)return false;const rows=S.read().history[r.id];return rows?.at(-1)?.[0]===r.at&&S.canUndo(rows);
  }
  function undo(){
    if(!canUndo()){setMessage('最近一次评价已过五分钟或记录已变化，不能撤销。');return}
    const r=session.results.at(-1),data=S.read();
    if(!S.undo(data,r.id))return;
    S.save(data);session.results.pop();session.pos=r.pos;session.skipped=session.skipped.filter(x=>session.queue.indexOf(x.id)<r.pos);flipped=true;message='已撤销，复习时间和列表已恢复。';save();if(!clock)beginTime();render();updateHome();
  }
  function accept(id,rating){
    if(profile!==S.profile()||!flipped||session.queue[session.pos]!==id)return;
    const data=S.read(),at=Date.now();
    if(!isDue(data,id,at)){message='该词已经不再到期，跳过本张。';render();return}
    const was=S.difficulty(data.history[id]).included;
    if(!S.record(data,id,rating,at)){setMessage('本次评价不符合条件，保持原计划。');return}
    S.save(data);session.results.push({id,rating,at,pos:session.pos});session.pos++;save();
    flipped=false;message=was&&!S.difficulty(data.history[id]).included?'已累计三次有效掌握，自动移出易错词。':index.get(id).word+' · '+S.labels[rating]+' 已保存，下次复习 '+S.dateLabel(S.due(data.history[id]));
    render();updateHome();
  }
  function favorite(id,btn){
    const data=S.read();data.favorite=data.favorite.includes(id)?data.favorite.filter(x=>x!==id):[...data.favorite,id];S.save(data);
    const yes=data.favorite.includes(id);btn.textContent=yes?'★ 已收藏':'☆ 收藏';btn.setAttribute('aria-pressed',String(yes));updateHome();
  }
  function report(){
    endTime();head.lastChild.textContent='返回首页';const q=session, data=S.read(),cur=counts(data),n=q.results.length;
    const box=e('section',undefined,'v7-report');box.append(e('h3','本轮复习完成'),e('p','完成 '+n+' / '+q.queue.length+' 个单词 · 用时 '+Math.floor(q.ms/60000)+' 分 '+Math.floor(q.ms/1000)%60+' 秒','v7-note'));
    S.labels.forEach((name,i)=>{const count=q.results.filter(r=>r.rating===i).length,row=e('div',undefined,'v7-report-row'),bar=e('div',undefined,'v7-bar'),fill=e('i');fill.style.width=(n?count/n*100:0)+'%';fill.style.background=['#d84d49','#ed9437','#dfb01c','#2e955f'][i];bar.append(fill);row.append(e('span',['🔴','🟠','🟡','🟢'][i]+' '+name),bar,e('strong',String(count)));box.append(row)});
    const due=S.dueIds(data),next=Object.entries(data.history).map(([id,rows])=>[id,S.due(rows)]).filter(x=>x[1]!==null).sort((a,b)=>a[1]-b[1])[0];
    box.append(e('p','已掌握词数变化：'+(cur.mastered-q.initial.mastered)+' · 易错词数量变化：'+(cur.errors-q.initial.errors)),e('p','剩余到期词汇：'+due.length+' 个'+(q.skipped.length?' · 本轮跳过 '+q.skipped.length+' 个':'')),e('p',next?'最近复习计划：'+index.get(next[0])?.word+' · '+S.dateLabel(next[1]):'暂无后续安排','v7-note'));
    const msg=e('p',message,'v7-flash-message');msg.setAttribute('role','status');box.append(msg);
    const actions=e('div',undefined,'v7-flash-actions'),undoBtn=button('撤销本次评价',undo),nextBtn=button('开始下一轮',start,'v7-primary');undoBtn.disabled=!canUndo();nextBtn.disabled=!due.length;
    actions.append(button('返回首页',()=>modal.close()),undoBtn,nextBtn);box.append(actions);body.append(box);updateHome();
  }
  function meaning(s,base){
    const section=e('section',undefined,'v7-sense'),text=e('div');
    const src=safeMedia(s.illustration,base);if(src){const img=e('img');img.src=src;img.alt=s.illustration_alt_zh||'词义漫画';img.loading='lazy';img.onerror=()=>{img.replaceWith(e('p','漫画暂不可用','v7-note'))};section.append(img)}
    text.append(e('small',[s.pos,s.level].filter(Boolean).join(' · '),'v7-note'),e('p',s.definition_en||''),e('strong',s.definition_zh||''));
    const ex=s.example_sentences?.[0];if(ex){const line=e('div',undefined,'v7-example'),en=e('div',ex.en||'','v7-example-en');line.append(en,e('div',ex.zh||'','v7-note'),makeAudio(ex.audio,base,'播放例句',en));text.append(line)}
    section.append(text);return section;
  }
  async function render(){
    const my=++token;stopAudio();skipNotDue();body.replaceChildren();modal.scrollTop=0;
    if(session.pos>=session.queue.length){report();return}
    head.lastChild.textContent='暂停／返回首页';
    const id=session.queue[session.pos],w=index.get(id),data=S.read(),n=session.queue.length;
    const meta=e('div',undefined,'v7-flash-meta');meta.append(e('span','第 '+(session.pos+1)+' / '+n+' 张 · '+(flipped?'背面 · 答案':'正面 · 回忆')),e('span','已复习 '+session.results.length+' / '+n));body.append(meta);
    const track=e('div',undefined,'v7-bar'),fill=e('i');fill.style.width=(session.pos/n*100)+'%';track.append(fill);body.append(track);
    const card=e('section',undefined,'v7-flash-card'), tools=e('div',undefined,'v7-flash-tools');
    const yes=data.favorite.includes(id),fav=button(yes?'★ 已收藏':'☆ 收藏',()=>favorite(id,fav));fav.setAttribute('aria-pressed',String(yes));tools.append(fav);
    if(flipped){const link=e('a','查看完整词条','v7-details-link');link.href=w.path;link.target='_blank';link.rel='noopener';tools.append(link)}
    const content=e('div',undefined,flipped?'v7-flash-back':'v7-flash-front');
    const word=e('h3',w.word,'v7-flash-word');content.append(word);if(!flipped){content.tabIndex=0;content.setAttribute('role','button');content.setAttribute('aria-label','翻面查看答案');content.onclick=ev=>{if(!ev.target.closest('button'))flip()};content.onkeydown=ev=>{if(ev.key==='Enter'&&ev.target===content){ev.preventDefault();flip()}}}
    const loading=e('p','正在读取词条…','v7-note');content.append(loading);
    const controls=e('div',undefined,'v7-flash-actions');controls.append(button(flipped?'翻回正面':'显示答案',flip,flipped?'':'v7-primary'));
    card.append(tools,content,controls);body.append(card);
    const actions=e('div',undefined,'v7-flash-actions'),undoBtn=button('撤销本次评价',undo);undoBtn.disabled=!canUndo();actions.append(e('span','空格：翻面　1–4：背面评价','v7-note'),undoBtn);
    const ratingSlot=e('div');const msg=e('p',message,'v7-flash-message');msg.setAttribute('role','status');body.append(ratingSlot,msg,actions);
    try{
      const {data:d,base}=await metadata(id);
      if(my!==token||!modal.open||profile!==S.profile())return;
      loading.remove();
      const audioGroup=e('div',undefined,'v7-head-audio');
      let variants=Array.isArray(d.pronunciations)?d.pronunciations.filter(x=>x&&typeof x==='object'&&(x.audio||x.audio_word)):[];
      if(variants.length){variants.forEach((v,i)=>audioGroup.append(makeAudio(v.audio||v.audio_word,base,'播放读音 '+(i+1))))}
      else audioGroup.append(makeAudio(d.audio_word||d.audio?.pronunciation,base,'播放单词'));
      content.append(audioGroup);
      if(flipped){
        content.append(e('p',[d.ipa_us||'',...(w.levels||[])].filter(Boolean).join(' · '),'v7-note'));
        const senses=Array.isArray(d.senses)?d.senses.filter(s=>s.definition_en||s.definition_zh):[];
        if(senses.length){
          senses.forEach(s=>content.append(meaning(s,base)));
          ratingSlot.append(e('p','选择本次回忆程度后自动进入下一张。','v7-note'),S.ratingGroup(id,S.read(),r=>accept(id,r)));
        }else if(w.meaning&&w.ready){
          content.append(e('p',w.meaning));ratingSlot.append(S.ratingGroup(id,S.read(),r=>accept(id,r)));
        }else unavailable(ratingSlot,id,'词义尚未制作完成，无法出示可靠答案。');
      }else content.append(e('p','回忆词义，点击卡片翻面','v7-note'));
    }catch{
      if(my!==token||!modal.open||profile!==S.profile())return;
      loading.textContent='词条加载失败。';
      if(flipped)unavailable(ratingSlot,id,'无法读取词条。本次可以重试或跳过；不会更改复习记录。');
      else loading.textContent='单词录音暂未载入；可继续翻面或重试。';
    }
  }
  function unavailable(slot,id,text){
    slot.append(e('p',text,'v7-note'),button('重试',()=>{metaCache.delete(id);render()}),button('本轮跳过（保留到期）',()=>{
      session.skipped.push({id,reason:'词条内容不可用'});session.pos++;flipped=false;save();render();updateHome();
    }));
  }
  function flip(){if(!modal.open||!session||session.pos>=session.queue.length)return;flipped=!flipped;message='';render()}
  modal.addEventListener('close',()=>{endTime();stopAudio();token++;save();flipped=false;updateHome()});
  modal.addEventListener('pointerdown',()=>lastActive=Date.now());modal.addEventListener('keydown',()=>lastActive=Date.now());modal.addEventListener('scroll',()=>lastActive=Date.now(),true);
  document.addEventListener('visibilitychange',()=>{if(!modal.open)return;if(document.hidden){addTime();stopAudio()}else{started=lastActive=Date.now();render()}});
  window.addEventListener('pagehide',()=>{if(modal.open)addTime();save()});
  document.addEventListener('keydown',ev=>{
    if(!modal.open||ev.repeat||ev.altKey||ev.metaKey||ev.ctrlKey||!session||session.pos>=session.queue.length)return;
    if(ev.code==='Space'&&!ev.target.closest('button,a,input,textarea,select')){ev.preventDefault();flip()}
    else if(flipped&&/^[1-4]$/.test(ev.key)){const b=body.querySelector('.v7-ratings [data-rating="'+(Number(ev.key)-1)+'"]');if(b){ev.preventDefault();b.click()}}
  });
  window.addEventListener('oxford-study-refresh',()=>{if(modal.open&&profile!==S.profile()){modal.close();session=null;profileKey=null}});
  window.FlashReview={start,hasPending:()=>{const q=load();return !!q&&q.pos<q.queue.length}};
})();
