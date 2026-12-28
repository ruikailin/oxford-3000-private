(() => {
  'use strict';
  const API='https://vxgvwjczfpzpzvheynru.supabase.co/rest/v1/rpc/';
  const KEY="sb_publishable_psapz87RbOU75H2RPKk3mA_09nOhsyz";
  const ID_KEY='oxford3000.analytics.browser.v1', OPT_KEY='oxford3000.analytics.optout.v1';
  const get=id=>document.getElementById(id);
  const panel=get('visitor-statistics');
  if(!panel)return;
  const opt=get('visitorOptOut'), status=get('visitorStatus'), since=get('visitorSince');
  const ids={total_views:'visitorTotalViews',today_views:'visitorTodayViews',total_unique:'visitorTotalUnique',today_unique:'visitorTodayUnique'};
  const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let storage=null, counted=false, running=false, generation=0, optOut=false;
  try{storage=localStorage;optOut=storage.getItem(OPT_KEY)==='1';opt.checked=optOut;opt.disabled=false;}catch{storage=null;}
  const fmt=new Intl.NumberFormat('en-US');
  function display(data){
    if(!data||typeof data!=='object'||!Object.keys(ids).every(k=>Number.isSafeInteger(data[k])&&data[k]>=0))throw new Error('Invalid statistic response');
    for(const [key,id] of Object.entries(ids))get(id).textContent=fmt.format(data[key]);
    since.textContent='Since '+data.started_on+' / 自 '+data.started_on+' 起统计';
  }
  async function request(name,body){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(API+name,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),signal:controller.signal});
      if(!response.ok)throw new Error('HTTP '+response.status);
      return await response.json();
    }finally{clearTimeout(timer);}
  }
  function browserId(){
    if(!storage||optOut||!globalThis.crypto?.randomUUID)return null;
    try{
      let id=storage.getItem(ID_KEY);
      if(!id||!uuidPattern.test(id)){id=crypto.randomUUID();storage.setItem(ID_KEY,id);}
      return id;
    }catch{return null;}
  }
  async function refresh({record=false}={}){
    const g=++generation;
    try{
      const id=record&&!counted&&!optOut?browserId():null;
      if(id){counted=true;}
      const result=await request(id?'oxford_record_visit':'oxford_visit_summary',id?{p_browser_id:id}:{});
      if(g!==generation)return;
      display(result);
      status.textContent=optOut?'此浏览器已退出今后的访问统计。 / Future visits from this browser are excluded.':(!storage?'浏览器存储不可用，此次访问不计数。 / This visit is not counted.':'');
    }catch{
      if(g!==generation)return;
      // If recording had a network error, the server's 10-minute window also protects future reloads.
      status.textContent='暂时无法读取统计，稍后刷新页面重试。 / Statistics are temporarily unavailable.';
      if(get(ids.total_views).textContent==='—')since.textContent='Statistics unavailable / 暂不可用';
    }
  }
  opt.addEventListener('change',()=>{
    const next=opt.checked;
    try{
      if(next){storage.setItem(OPT_KEY,'1');storage.removeItem(ID_KEY);}
      else{storage.removeItem(OPT_KEY);}
      optOut=next;
      void refresh();
      if(!next)status.textContent='已恢复统计，下次进入主页时计数。 / Counting resumes on the next visit.';
    }catch{opt.checked=optOut;status.textContent='无法保存统计偏好 / Unable to save your preference.';}
  });
  function start(){
    if(running||document.visibilityState==='hidden')return;
    running=true;
    document.removeEventListener('visibilitychange',start);
    void refresh({record:true});
  }
  document.addEventListener('visibilitychange',start);
  start();
})();
