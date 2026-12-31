const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mapURL=s=>"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(s+(tripMeta.country?" "+tripMeta.country:""));
const anchor=(url,label)=>url&&/^https?:\/\//i.test(url)?'<a class="source" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':'';
const map=s=>s?anchor(mapURL(s),"Google Maps"):"";
const storage={read(k,df){try{return JSON.parse(localStorage.getItem("tc-"+tripId+"-"+k))??df}catch{return df}},write(k,v){try{localStorage.setItem("tc-"+tripId+"-"+k,JSON.stringify(v))}catch{}}};
const todayString=()=>new Intl.DateTimeFormat("en-CA",{timeZone:tripMeta.timezone||"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const currentDay=()=>{const n=days.findIndex(d=>todayString()===d.date);return n<0?0:n};
let day=currentDay(),plans=storage.read("plans",{}),tab="itinerary";
const kindClass=k=>k==="必去"||k==="必要"||k==="優先"?"must":k==="待確認"?"warn":k==="選配"||k==="可縮短"?"opt":"";
function renderDay(){
  if(!days.length){$("#daynav").innerHTML="";$("#daycontent").innerHTML=panel("尚無行程","<p>可在「交通 / 設定」新增每日行程，或連線 Google Sheets 載入已建立的旅行。</p>");return;} if(day>=days.length)day=0;
  $("#daynav").innerHTML=days.map((d,i)=>'<button data-day="'+i+'" class="'+(day===i?"active":"")+'"><small>週'+esc(d.dow||'')+'</small><strong>'+esc(d.date?d.date.slice(5).replace('-','/'):d.d)+'</strong><small>'+esc(d.short)+'</small></button>').join("");
  const d=days[day],b=Boolean(d.backup&&plans[day]==="B"), events=b?d.backup:d.events;
  $("#daycontent").innerHTML='<div class="day-heading"><div><h3>'+esc(d.title)+'</h3><p class="sub">'+esc(d.area)+'</p></div><span class="pill">'+(day+1)+' / '+days.length+' 天</span></div>'+
  (d.backup?'<div class="switch"><button data-plan="A" class="'+(!b?"active":"")+'">A　'+esc(d.planALabel||"主要行程")+'</button><button data-plan="B" class="'+(b?"active":"")+'">B　'+esc(d.planBLabel||"備用行程")+'</button></div>':'')+
  '<div class="notice">'+esc(b?d.backupNotice:d.notice)+'</div><div class="timeline">'+events.map(e=>'<article class="event"><div class="time">'+esc(e.time)+'</div><div><h4>'+esc(e.title)+'</h4><span class="pill '+kindClass(e.kind)+'">'+esc(e.kind)+'</span><p>'+esc(e.note)+'</p><div class="event-links">'+map(e.map)+anchor(e.link,"官方資訊")+'</div></div></article>').join("")+'</div>'+
  (d.release?'<div class="panel"><h3>進度落後怎麼取捨？</h3><ul>'+d.release.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul></div>':'')+
  ((d.events||[]).some(e=>e.kind==="交通")?'<button class="quiet" data-tab="transport">查看完整交通班次</button>':'');
}
const table=(headers,rows)=>'<div class="scrolltable"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(r=>'<tr class="'+(String(r[0]).startsWith("●")?"recommended":"")+'">'+r.map(v=>'<td>'+esc(v)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
const panel=(t,body)=>'<section class="panel"><h3>'+esc(t)+'</h3>'+body+'</section>';
function renderTransport(){
 const sections=tripMeta.transportSections||[];
 const plain=v=>esc(v||'尚未設定').replace(/\n/g,'<br>');
 $("#transportcontent").innerHTML=sections.length?sections.map(s=>panel(s.title,(s.headers&&s.rows?table(s.headers,s.rows):'')+(s.note?'<p>'+plain(s.note)+'</p>':'')+(s.links||[]).map(l=>anchor(l.url,l.label)).join('')+(s.maps||[]).map(map).join(''))).join('')+panel('住宿', '<p>'+plain(tripMeta.notes?.accommodation)+'</p>'):panel("交通與住宿",'<p>'+plain(tripMeta.notes?.transport)+'</p><p>'+plain(tripMeta.notes?.accommodation)+'</p>');
}
function renderChecks(type){
 let items=type==="shopping"?shops:prep, checked=storage.read(type,[]), content=$("#"+type+"content"), isShop=type==="shopping";
 const groups=[...new Set(items.map(r=>r[0]))];
 content.innerHTML='<div class="panel"><div class="checktop"><strong>'+checked.length+' / '+items.length+' 已完成</strong><button class="reset" data-reset="'+type+'">重設勾選</button></div><div class="progress"><div class="bar" style="width:'+((items.length?100*checked.length/items.length:0))+'%"></div></div><p>勾選後先保存於此裝置，連接 Google Sheets 後同步；不代表完成外部預約。</p>'+
 groups.map(g=>'<h3 class="group-title">'+esc(g)+'</h3>'+items.map((r,i)=>r[0]===g?'<div class="checkrow '+(checked.includes(i)?"checked":"")+'"><input id="'+type+i+'" type="checkbox" data-check="'+type+'" data-index="'+i+'" '+(checked.includes(i)?"checked":"")+'><div style="flex:1;min-width:0"><label for="'+type+i+'"><strong>'+esc(r[1])+'</strong><small>'+esc(r[2])+'</small></label><div class="event-links">'+(isShop?map(r[4])+anchor(r[5],"官方資訊"):anchor(r[3],"官方資訊"))+'</div></div>'+(isShop?'<span class="pill '+(r[3]==="高"?"warn":"")+'">'+esc(r[3])+'優先</span>':'')+'</div>':'').join("")).join("")+'</div>';
}
function showTab(t){tab=t;document.querySelectorAll(".view").forEach(s=>s.classList.toggle("hidden",s.id!==t));document.querySelectorAll("nav [data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===t));if(t==="itinerary")renderDay();if(t==="transport")renderTransport();if(t==="shopping"||t==="prep")renderChecks(t);if(t==="expenses")renderExpenses();if(t==="packing")renderPacking();document.querySelector("#"+t).scrollIntoView({block:"start",behavior:"smooth"})}
document.addEventListener("click",e=>{let b=e.target.closest("button");if(!b)return;if(b.dataset.tab){showTab(b.dataset.tab);return}if(b.dataset.day!==undefined){day=Number(b.dataset.day);renderDay()}if(b.dataset.plan){plans[day]=b.dataset.plan;storage.write("plans",plans);renderDay()}if(b.id==="today"){day=currentDay();renderDay()}if(b.dataset.reset){if(confirm("確定重設這個清單？")){storage.write(b.dataset.reset,[]);if(window.syncChecks)syncChecks(b.dataset.reset);renderChecks(b.dataset.reset)}}});
document.addEventListener("change",e=>{const c=e.target;if(c.dataset.check){const k=c.dataset.check,i=Number(c.dataset.index),a=storage.read(k,[]);storage.write(k,c.checked?[...new Set([...a,i])]:a.filter(x=>x!==i));if(window.syncCheck)syncCheck(k,i,c.checked);renderChecks(k)}});
const target=Date.parse(tripMeta.start),end=Date.parse(tripMeta.end)+86400000,now=Date.now();$("#countdown").textContent=!Number.isFinite(target)?"日期待設定":now<target?"距離出發 "+Math.ceil((target-now)/86400000)+" 天":now<end?"旅行進行中":"旅程已結束";

