'use strict';
const words=window.WORDS, groups=window.GROUPS;
const $=id=>document.getElementById(id);
const ready=words.filter(w=>w.ready).length;
const count=n=>n.toLocaleString('en-US');
$('readyCount').textContent=ready;$('totalCount').textContent=count(words.length);$('wordTotal').textContent=count(words.length);
let mode='length',only=false,audioOnly=false,collapsed=false;
const types=[['prefix','前缀'],['root','词根 / 词族'],['suffix','后缀'],['base','基础词'],['pending','待整理']];
const state={difficulty:new Set(),length:new Set(['1','2']),morph:new Set(['prefix:un-','root:memor','suffix:-er'])};
const e=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el};
function card(w){const a=e('a','word-card'+(w.ready?' ready':''));a.href=w.path;a.setAttribute('aria-label',w.word+' '+w.levels.join(' / ')+(w.ready?' 已完成':w.hasAudio?' 有美式发音':' 内容待生成'));const top=e('div','word-card-top');top.append(e('strong','',w.word),e('span','level',w.levels.join('/')));a.append(top,e('span','word-card-meta',w.ready?w.meaning:(w.hasAudio?'美音 · ':'')+w.pos.join(' · ')));return a}
function section(id,title,items,extra){const d=e('details','word-group');const currentMode=mode;d.id='section-'+id;d.open=state[mode].has(id)||Boolean($('search').value.trim())||only||audioOnly;const s=e('summary');s.append(e('span','',title));if(extra)s.append(e('span','group-meaning',extra));s.append(e('span','group-count',count(items.length)+' 词'));d.append(s);const grid=e('div','word-grid');let loaded=false;function load(){if(!loaded){items.forEach(w=>grid.append(card(w)));loaded=true}}if(d.open)load();d.append(grid);d.addEventListener('toggle',()=>{if(d.open)load();if(!d.isConnected||only||audioOnly||$('search').value.trim())return;if(d.open)state[currentMode].add(id);else state[currentMode].delete(id)});return d}
function navItem(label,num,target){const b=e('button','nav-item');b.type='button';b.append(e('span','',label),e('span','',count(num)));b.addEventListener('click',()=>{const t=document.getElementById('section-'+target)||document.getElementById('block-'+target);if(!t)return;if(t.tagName==='DETAILS')t.open=true;else{const d=t.querySelector('details');if(d)d.open=true}document.querySelectorAll('.nav-item').forEach(x=>x.classList.remove('active'));b.classList.add('active');t.scrollIntoView({behavior:'smooth',block:'start'})});return b}
const difficultyLevels=[['A1','入门'],['A2','基础'],['B1','中级'],['B2','中高级']];
const alphabetic=new Intl.Collator('en',{sensitivity:'base'});
function renderDifficulty(filtered,lev,q,nav,results){
  const filtering=Boolean(q||only||audioOnly);
  for(const [code,name] of difficultyLevels){
    if(lev && code!==lev)continue;
    const items=[];
    for(const w of filtered){
      const uses=w.source.filter(record=>record.level===code);
      if(!uses.length)continue;
      const pos=[...new Set(uses.map(record=>{
        const hint=record.entry.match(/\((.*)\)$/);
        return record.pos+(hint?' ('+hint[1]+')':'');
      }))];
      items.push({...w,levels:[code],pos});
    }
    if(!items.length)continue;
    items.sort((a,b)=>alphabetic.compare(a.word,b.word));
    nav.append(navItem(code+' '+name,items.length,code));
    const group=e('details','word-group level-group');
    group.id='section-'+code;
    const heading=e('summary');
    heading.append(e('span','level-code',code),e('span','group-meaning',name),e('span','group-count',count(items.length)+' 词'));
    const letters=e('div','letter-groups');
    group.append(heading,letters);
    const populate=()=>{
      if(letters.childElementCount)return;
      const byLetter=new Map();
      for(const word of items){
        const initial=word.word.charAt(0).toUpperCase();
        if(!byLetter.has(initial))byLetter.set(initial,[]);
        byLetter.get(initial).push(word);
      }
      for(const [initial,arr] of byLetter){
        const key=code+'-'+initial;
        letters.append(section(key,initial,arr));
      }
    };
    group.open=filtering||Boolean(lev)||state.difficulty.has(code);
    if(group.open)populate();
    group.addEventListener('toggle',()=>{
      if(!group.isConnected)return;
      if(group.open)populate();
      if(!filtering&&!lev){
        if(group.open)state.difficulty.add(code);
        else state.difficulty.delete(code);
      }
    });
    results.append(group);
  }
}
function render(){const q=$('search').value.trim().toLowerCase(),lev=$('level').value;const filtered=words.filter(w=>(!q||w.word.toLowerCase().includes(q)||w.meaning.includes(q)||w.groups.some(g=>g.toLowerCase().includes(q)))&&(!lev||w.levels.includes(lev))&&(!only||w.ready)&&(!audioOnly||w.hasAudio));const results=$('results'),nav=$('groupNav');results.replaceChildren();nav.replaceChildren();$('resultCount').textContent=count(filtered.length)+' 个单词';const copy={
   length:['字母数量','按字母数量浏览','先按字母数量，再按字母顺序排列。'],
   morph:['构词分类','按词根词缀浏览','词族索引逐步完善，同一词可归入多个分类。'],
   difficulty:['难度级别','按难度浏览','各级按 A–Z 排列。同一单词的不同词性或词义可能分属不同级别。']
 };
 [$('navTitle').textContent,$('listTitle').textContent,$('listNote').textContent]=copy[mode];
 if(!filtered.length){results.append(e('div','empty','没有匹配的单词，请调整筛选条件。'));return}
 if(mode==='length'){const lengths=[...new Set(filtered.map(w=>w.length))];for(const n of lengths){const arr=filtered.filter(w=>w.length===n);nav.append(navItem(n+' 个字母',arr.length,String(n)));results.append(section(String(n),n+' 个字母',arr))}}
 else if(mode==='difficulty'){
   renderDifficulty(filtered,lev,q,nav,results);
 }
 else{const ids=new Map(filtered.map(w=>[w.id,w]));for(const [type,label] of types){let gs=groups.filter(g=>g.type===type).map(g=>({...g,items:g.words.map(id=>ids.get(id)).filter(Boolean).sort((a,b)=>a.word.toLowerCase().localeCompare(b.word.toLowerCase()))})).filter(g=>g.items.length);if(type==='pending'){const items=filtered.filter(w=>!w.groups.length).sort((a,b)=>a.word.toLowerCase().localeCompare(b.word.toLowerCase()));if(items.length)gs=[{label:'词根词缀待整理',meaning:'已有独立词条，构词待核对',items}]}if(!gs.length)continue;const unique=new Set(gs.flatMap(g=>g.items.map(w=>w.id)));nav.append(navItem(label,unique.size,type));const block=e('section','morph-block');block.id='block-'+type;const h=e('h3','morph-block-title',label);h.append(e('span','',count(unique.size)+' 词'));block.append(h);for(const g of gs)block.append(section(type+':'+g.label,g.label,g.items,g.meaning));results.append(block)}}
}
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(t=>t.setAttribute('aria-selected',String(t===b)));$('catalog').setAttribute('aria-labelledby',b.id);render()}));
$('search').addEventListener('input',render);$('level').addEventListener('change',render);$('completeOnly').addEventListener('click',()=>{only=!only;$('completeOnly').setAttribute('aria-pressed',String(only));render()});$('sidebarToggle').addEventListener('click',()=>{collapsed=!collapsed;$('catalog').classList.toggle('nav-closed',collapsed);$('sidebarToggle').textContent=collapsed?'展开':'收起';$('sidebarToggle').setAttribute('aria-expanded',String(!collapsed))});
render();

$('audioOnly').addEventListener('click',()=>{audioOnly=!audioOnly;$('audioOnly').setAttribute('aria-pressed',String(audioOnly));render()});
const menu=$('download');
if(menu){
 document.addEventListener('click',ev=>{if(!menu.contains(ev.target)||ev.target.closest('a'))menu.open=false});
 document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&menu.open){menu.open=false;menu.querySelector('summary').focus()}});
}
