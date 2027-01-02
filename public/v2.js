const DEFAULT_API_URL='https://script.google.com/macros/s/AKfycbzZNNfS8eoXmIM4wz0bts1nK-a2vamNT0lSuCJgujOZKGi0l5ee4sAqZiTeLPgiF_XFrw/exec';
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const defaultMembers=()=>tripMeta.members||[{id:'m1',name:'我'},{id:'m2',name:'旅伴'}];
const categories=['餐飲','交通','住宿','滑雪','購物','景點','其他'];
const methods=['現金','信用卡','Suica／交通卡','其他'];
let packingItems=[];
let settlementWarning='',memberPanel=false;
let records=storage.read('v2-records',{}),pending=storage.read('v2-pending',[]),connection=storage.read('v2-connection',{}),lastSync=storage.read('v2-last',''),syncing=false,syncError='',editing=null,draft=null,settlement=false,filter='all';
const recordKey=(type,id)=>type+':'+id;
const list=type=>Object.values(records).filter(r=>r.type===type&&!r.deleted).map(r=>r.value);
const allMembers=()=>Ledger.mergeMembers(defaultMembers(),list('member'));
const members=()=>Ledger.activeMembers(allMembers());
const name=id=>allMembers().find(m=>m.id===id)?.name||id;
const historicalMembers=()=>Ledger.historicalMembers(allMembers(),expenses());
const memberUsed=id=>Ledger.referencedMembers(expenses()).has(id);
function draftChoices(){const original=editing?expenses().find(e=>e.id===editing):null;const ids=new Set([draft?.payer,...(draft?.splits||[]).map(s=>s.id),original?.payer,...(original?.splits||[]).map(s=>s.id)]);return allMembers().filter(m=>m.active!==false||ids.has(m.id));}
function materializeMembers(){for(const m of allMembers())if(!records[recordKey('member',m.id)])mutate('member',m.id,m);}

const expenses=()=>list('expense').sort((a,b)=>b.date.localeCompare(a.date)||b.created.localeCompare(a.created));
const fmt=(n,c)=> (c==='JPY'?'¥':c==='TWD'?'NT$':c+' ')+Ledger.major(n,c).toLocaleString('zh-TW',{maximumFractionDigits:Ledger.digits(c)});
function persist(){storage.write('v2-records',records);storage.write('v2-pending',pending);}
function apply(op){records[recordKey(op.type,op.id)]={type:op.type,id:op.id,value:op.value,deleted:!!op.deleted};}
function mutate(type,id,value,deleted=false){const op={opId:uid(),type,id,value,deleted};apply(op);pending.push(op);persist();renderSync();if(connection.url&&connection.key)scheduleSync();}
function syncCheck(type,i,checked){mutate('check',type+':'+i,{type,index:i,checked});}
function syncChecks(type){(type==='shopping'?shops:prep).forEach((_,i)=>syncCheck(type,i,false));}
window.syncCheck=syncCheck;window.syncChecks=syncChecks;
function hydrateChecks(){for(const type of ['shopping','prep','packing']){let a=new Set(storage.read(type,[]));for(const v of list('check').filter(x=>x.type===type)){if(v.checked)a.add(v.index);else a.delete(v.index)}storage.write(type,[...a]);}}
let timer,activeSync=null,unlocked=false,verified=Boolean(connection.key&&lastSync&&records['plan:plan']?.value?.id===tripId),authRejected=false;
function lockScreen(message=''){
 unlocked=false;$('#tripview').classList.add('hidden');$('.bottom').classList.add('hidden');$('#lockview').classList.remove('hidden');
 $('#triptitle').textContent='旅行驗證';$('#lock-trip').textContent='旅行 ID：'+tripId;$('#lock-status').textContent=message;
}
function openTrip(){
 const wasLocked=!unlocked;unlocked=true;$('#lockview').classList.add('hidden');$('#tripview').classList.remove('hidden');$('.bottom').classList.remove('hidden');
 const plan=list('plan').find(x=>x.id===tripId);if(plan)saveTripMeta(plan);hydrateChecks();applyTripMetadata();
 if(wasLocked){day=currentDay();renderDay();renderTripEditor();}renderSync();
}
function scheduleSync(){clearTimeout(timer);timer=setTimeout(()=>syncNow(),650)}
function syncNow(candidate=null){
 if(!tripId||(!candidate&&(!connection.key||authRejected)))return Promise.resolve(false);
 if(activeSync)return activeSync;
 const credential=candidate||connection;syncing=true;syncError='';authRejected=false;renderSync();
 const sent=verified&&!candidate?pending.slice(0,100):[],current=credential.url||DEFAULT_API_URL;
 activeSync=(async()=>{
 try{
 const resp=await fetch(current,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({tripId,key:credential.key,ops:sent}),redirect:'follow',cache:'no-store'});
 if(!resp.ok)throw Error('HTTP '+resp.status);const result=await resp.json();
 if(!result.ok){if(result.error==='旅行或密鑰不正確'){authRejected=true;verified=false;storage.write('v2-last','');lastSync='';lockScreen('旅行密鑰不正確，請重新輸入。');}throw Error(result.error||'同步失敗');}
 if(result.tripId!==tripId||result.config?.id!==tripId||!Array.isArray(result.records)||!Array.isArray(result.ack))throw Error('後端回應格式錯誤');
 connection={url:current,key:credential.key};storage.write('v2-connection',connection);verified=true;
 if(result.shareUrl&&/^https:\/\/docs.google.com\/spreadsheets\//.test(result.shareUrl))storage.write('share-url',result.shareUrl);
 const acknowledged=new Set(result.ack);pending=pending.filter(x=>!acknowledged.has(x.opId));
 records={};for(const r of result.records)apply(r);for(const p of pending)apply(p);
 const cfg=list('plan').find(x=>x.id===tripId)||result.config;saveTripMeta(cfg);
 persist();lastSync=new Date().toLocaleString('zh-TW');storage.write('v2-last',lastSync);openTrip();
 return true;
 }catch(e){syncError='同步未完成：'+e.message+'。資料仍保留在此裝置。';if(!unlocked){if(verified&&!authRejected&&!candidate){openTrip();}else lockScreen(syncError);}return false;}
 finally{syncing=false;activeSync=null;renderSync();if(!syncError&&pending.length)scheduleSync();}
 })();return activeSync;
}
async function syncFresh(){
 if(activeSync)await activeSync;
 if(!unlocked||navigator.onLine===false)return false;
 for(let i=0;i<20;i++){if(!await syncNow())return false;if(!pending.length)return true;}return false;
}
function initAccess(){
 lockScreen('');if(connection.key){if(verified&&navigator.onLine===false){openTrip();return;}$('#lock-status').textContent='正在驗證並載入旅行…';syncNow();}
}
document.addEventListener('submit',async e=>{if(e.target.id!=='unlockform')return;e.preventDefault();if(activeSync)return;const key=new FormData(e.target).get('key').trim();if(!key)return;$('#lock-status').textContent='正在驗證旅行密鑰…';const b=e.target.querySelector('button');b.disabled=true;try{await syncNow({url:DEFAULT_API_URL,key});}finally{b.disabled=false;e.target.reset();}});
const field=(label,html)=>'<label class="field">'+esc(label)+html+'</label>';
const opts=(values,selected)=>values.map(o=>{const v=typeof o==='string'?o:o.id,n=typeof o==='string'?o:o.name;return '<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(n)+'</option>'}).join('');
const moneyInput=(n)=>'<input type="number" min="0" step="1" inputmode="numeric" value="'+esc(n)+'">';
function renderSync(){const box=$('#synccontent');if(!box||!unlocked)return;const status=syncing?'正在同步…':navigator.onLine===false?'離線模式':syncError?'同步未完成':'已連線';box.innerHTML='<p class="sync-status">'+status+' · '+(lastSync?'上次同步 '+esc(lastSync):'尚未同步')+' · 待上傳 '+pending.length+' 項</p>'+(syncError?'<p class="error">'+esc(syncError)+'</p>':'')+'<div class="subactions"><button class="quiet" id="syncbtn">立即同步</button><button class="quiet" id="exportbtn">匯出本機記帳 CSV</button><button class="quiet" id="disconnectbtn">解除連線並清除本機資料</button></div>'+(storage.read('share-url','')?'<p>'+anchor(storage.read('share-url',''),'開啟這趟旅行的分享表')+'</p>':'')+'<p>每 30 秒同步，離線操作待重連上傳。</p>';const badge=$('#exp-status');if(badge)badge.textContent=status+' · '+(lastSync?'上次同步 '+lastSync:'尚未同步')+' · '+pending.length+' 項待同步';}
function setActive(){document.body.dataset.active=tab;}const oldShow=showTab;showTab=t=>{if(!unlocked)return;if(t!=='expenses')memberPanel=false;oldShow(t);setActive();if(t==='expenses')syncFresh();};setActive();
function renderPacking(){const checked=storage.read('packing',[]);$('#packingcontent').innerHTML=panel('裝備確認 · '+checked.length+'/'+packingItems.length,packingItems.map((v,i)=>'<label class="checkrow"><input type="checkbox" data-pack="'+i+'" '+(checked.includes(i)?'checked':'')+'><span><strong>'+esc(v[1])+'</strong><small>'+esc(v[0])+'</small></span></label>').join(''));}
function renderExpenses(){
 const e=expenses(),totals=Object.fromEntries(currencies().map(c=>[c,e.filter(x=>x.currency===c).reduce((a,x)=>a+x.amount,0)]));
 $('#expensecontent').innerHTML='<div class="expense-top">'+currencies().map(c=>'<div class="moneybox"><small>'+c+' 總支出</small><strong>'+fmt(totals[c],c)+'</strong></div>').join('')+'</div>'+
 '<div class="panel"><div class="subactions"><button class="action" id="newexpense" '+(members().length?'':'disabled')+'>＋ 新增消費</button><button class="quiet" id="memberbtn">旅伴設定</button><button class="quiet" id="exp-sync">同步紀錄</button></div><p id="exp-status">'+(syncing?'正在同步…':syncError?'同步未完成':navigator.onLine===false?'離線模式':'已連線')+' · '+(lastSync?'上次同步 '+esc(lastSync):'尚未同步')+' · '+pending.length+' 項待同步</p></div>'+
 '<div id="memberbox"></div><div id="draftbox"></div><div id="settlementbox"></div>'+
 '<div class="panel"><div class="checktop"><h3>支出明細（'+e.length+'）</h3><select id="filtercurrency">'+opts([{id:'all',name:'全部'},...currencies().map(c=>({id:c,name:currencyLabel(c)}))],filter)+'</select></div>'+
 (e.filter(x=>filter==='all'||x.currency===filter).map(x=>'<div class="expense-row"><div><strong>'+esc(x.title)+'</strong><small>'+esc(x.date+' · '+x.category+' · '+name(x.payer)+' 付款 · '+x.method)+'</small><small>'+x.splits.map(s=>esc(name(s.id))+' '+fmt(s.amount,x.currency)).join(' / ')+'</small>'+(x.note?'<small>'+esc(x.note)+'</small>':'')+'</div><div class="actions"><span class="amount">'+fmt(x.amount,x.currency)+'</span><button data-edit="'+esc(x.id)+'">編輯</button><button data-del="'+esc(x.id)+'">刪除</button></div></div>').join('')||'<p class="empty">尚無消費紀錄</p>')+'</div>';
 if(memberPanel)renderMembers();if(draft)renderDraft();if(settlement)renderSettlement();
}
function renderMembers(){
 const box=$('#memberbox'),active=members(),inactive=allMembers().filter(m=>m.active===false);
 box.innerHTML=panel('旅伴設定','<p>刪除未使用的旅伴；已有記帳者可停用，舊帳仍會保留。至少保留一位可分帳旅伴。</p><form id="memberform">'+active.map(m=>'<div class="member-manage-row">'+field('旅伴名稱','<input name="'+esc(m.id)+'" value="'+esc(m.name)+'" maxlength="40" required>')+'<button type="button" class="quiet danger-action" data-remove-member="'+esc(m.id)+'" '+(active.length<=1?'disabled':'')+'>'+ (memberUsed(m.id)?'停用':'刪除')+'</button></div>').join('')+(active.length?'<button class="action" type="submit">儲存姓名</button>':'<p class="error">請新增或恢復一位旅伴。</p>')+'</form><form id="addmember">'+field('新增旅伴','<input name="name" maxlength="40" required placeholder="姓名／暱稱">')+'<button class="quiet" type="submit">新增</button></form>'+(inactive.length?'<details><summary>已刪除／停用（'+inactive.length+'）</summary>'+inactive.map(m=>'<div class="member-archive-row"><span>'+esc(m.name)+(memberUsed(m.id)?'（有歷史帳目）':'')+'</span><button type="button" class="quiet" data-restore-member="'+esc(m.id)+'">恢復</button></div>').join('')+'</details>':'')+'<button type="button" class="quiet" id="close-members">關閉旅伴設定</button>');
}
function beginExpense(e){if(!e&&!members().length){alert('請先新增或恢復一位旅伴');return;}memberPanel=false;editing=e?.id||null;const m=members();draft=e?JSON.parse(JSON.stringify(e)):{id:uid(),date:todayString(),title:'',currency:currencies()[0],amount:0,category:'餐飲',method:'現金',payer:m[0].id,note:'',splits:m.map(p=>({id:p.id,amount:0})),created:new Date().toISOString()};renderExpenses();$('#draftbox').scrollIntoView({behavior:'smooth',block:'start'});}
function equalDraft(){const a=Ledger.equal(draft.amount,draft.splits.length);draft.splits.forEach((s,i)=>s.amount=a[i]);}
function renderDraft(){const box=$('#draftbox'),d=draft;box.innerHTML=panel(editing?'編輯消費':'新增消費','<form id="expenseform"><div class="formgrid">'+field('日期','<input name="date" type="date" value="'+esc(d.date)+'" required>')+field('幣別','<select name="currency">'+opts(currencies().map(c=>({id:c,name:c+' '+currencyLabel(c)})),d.currency)+'</select>')+'</div>'+field('消費名稱','<input name="title" value="'+esc(d.title)+'" required maxlength="100" placeholder="例如：生日晚餐">')+'<div class="formgrid">'+field('總金額','<input name="amount" type="number" min="'+(10**-Ledger.digits(d.currency))+'" step="'+(10**-Ledger.digits(d.currency))+'" inputmode="decimal" value="'+Ledger.major(d.amount,d.currency)+'" required>')+field('分類','<select name="category">'+opts(categories,d.category)+'</select>')+field('付款人','<select name="payer">'+opts(draftChoices().map(m=>({...m,name:m.name+(m.active===false?'（已停用）':'')})),d.payer)+'</select>')+field('付款方式','<select name="method">'+opts(methods,d.method)+'</select>')+'</div><div class="checktop"><strong>分攤成員／金額</strong><button type="button" class="quiet" id="equalbtn">重新平分</button></div><p>選擇參與分攤的人；由上往下調整，差額自動移到下一位（不足則往後遞延）。最後一人自動計算。</p><div id="splitrows"></div>'+field('備註','<input name="note" value="'+esc(d.note)+'" maxlength="300" placeholder="選填">')+'<p class="error" id="draft-error" role="alert"></p><div class="subactions"><button class="action" type="submit">儲存消費</button><button type="button" class="quiet" id="cancel-expense">取消</button></div></form>');renderSplits();}
function renderSplits(){if(!draft)return;let d=draft;$('#splitrows').innerHTML=draftChoices().map(m=>{const i=d.splits.findIndex(s=>s.id===m.id),last=i===d.splits.length-1;return '<div class="member-row"><input aria-label="選擇 '+esc(m.name)+'" type="checkbox" data-split-member="'+esc(m.id)+'" '+(i>=0?'checked':'')+'><label>'+esc(m.name)+(m.active===false?'（已停用）':'')+(i>=0&&last?'（自動）':'')+'</label>'+(i>=0?'<input aria-label="'+esc(m.name)+' 分攤金額" type="number" min="0" step="'+(10**-Ledger.digits(d.currency))+'" inputmode="decimal" data-split-index="'+i+'" value="'+Ledger.major(d.splits[i].amount,d.currency)+'" '+(last?'readonly':'')+'>':'')+'</div>'}).join('')+'<p>分攤合計：<strong>'+fmt(d.splits.reduce((a,s)=>a+s.amount,0),d.currency)+'</strong> / '+fmt(d.amount,d.currency)+'</p>';}
function renderSettlement(){const all=expenses();$('#settlementbox').innerHTML=panel('各幣別結算',(settlementWarning?'<div class="notice">'+esc(settlementWarning)+'</div>':'')+'<p>正數＝應收，負數＝應付。各幣別獨立計算，不換匯。</p>'+currencies().map(c=>{const s=Ledger.settle(all,historicalMembers(),c);return '<h4>'+c+' '+currencyLabel(c)+'</h4>'+Object.entries(s.balances).map(([id,n])=>'<div class="expense-row"><span>'+esc(name(id))+'</span><strong class="'+(n<0?'settle-neg':'settle-pos')+'">'+(n>0?'+':n<0?'−':'')+fmt(Math.abs(n),c)+'</strong></div>').join('')+'<p><strong>建議轉帳</strong></p>'+(s.transfers.map(t=>'<div class="expense-row"><span>'+esc(name(t.from))+' → '+esc(name(t.to))+'</span><strong>'+fmt(t.amount,c)+'</strong></div>').join('')||'<p>已平衡，不需轉帳。</p>')}).join('')+'<button class="quiet" id="close-settle">收起結算</button>');}
document.addEventListener('input',e=>{const f=e.target;if(draft&&f.closest('#expenseform')&&['title','note'].includes(f.name))draft[f.name]=f.value;});
document.addEventListener('change',e=>{const f=e.target;if(f.id==='filtercurrency'){filter=f.value;renderExpenses();return;}if(f.dataset.pack!==undefined){const i=Number(f.dataset.pack),a=storage.read('packing',[]);storage.write('packing',f.checked?[...new Set([...a,i])]:a.filter(x=>x!==i));syncCheck('packing',i,f.checked);renderPacking();return;}if(!draft||!f.closest('#expenseform'))return;const err=$('#draft-error');err.textContent='';try{
 if(f.dataset.splitMember){const id=f.dataset.splitMember;if(f.checked)draft.splits.push({id,amount:0});else{if(draft.splits.length===1)throw Error('至少選擇一位旅伴');draft.splits=draft.splits.filter(s=>s.id!==id)}draft.splits.sort((a,b)=>draftChoices().findIndex(m=>m.id===a.id)-draftChoices().findIndex(m=>m.id===b.id));equalDraft();renderSplits();}
 else if(f.dataset.splitIndex!==undefined){const a=Ledger.adjust(draft.splits.map(s=>s.amount),Number(f.dataset.splitIndex),Ledger.parse(f.value,draft.currency));draft.splits.forEach((s,i)=>s.amount=a[i]);renderSplits();}
 else if(f.name==='amount'){const n=Ledger.parse(f.value,draft.currency);draft.amount=n;equalDraft();renderSplits();}
 else if(f.name){if(f.name==='currency'){const major=Ledger.major(draft.amount,draft.currency);draft.currency=f.value;draft.amount=Math.round(major*10**Ledger.digits(draft.currency));equalDraft();renderDraft();}else draft[f.name]=f.value;}
 }catch(x){err.textContent=x.message;renderSplits();if(f.name==='amount')f.value=Ledger.major(draft.amount,draft.currency);}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!unlocked)return;if(b.id==='newexpense')beginExpense();if(b.id==='memberbtn'){if(draft){alert('請先完成或取消記帳');return}memberPanel=true;renderMembers();}if(b.id==='close-members'){memberPanel=false;renderExpenses();}if(b.dataset.removeMember){const m=members().find(x=>x.id===b.dataset.removeMember);if(!m||members().length<=1)return;const used=memberUsed(m.id);if(confirm(used?'停用「'+m.name+'」？既有帳目與結算會保留，但不會再預設參與新消費。':'刪除「'+m.name+'」？之後仍可從已刪除名單恢復。')){materializeMembers();mutate('member',m.id,{...m,active:false});renderExpenses();}}if(b.dataset.restoreMember){const m=allMembers().find(x=>x.id===b.dataset.restoreMember&&x.active===false);if(m){materializeMembers();mutate('member',m.id,{...m,active:true});renderExpenses();}}if(b.id==='equalbtn'){equalDraft();renderSplits();$('#draft-error').textContent='';}if(b.id==='cancel-expense'){draft=null;editing=null;renderExpenses();}if(b.dataset.edit)beginExpense(expenses().find(x=>x.id===b.dataset.edit));if(b.dataset.del&&confirm('確定刪除此筆消費？')){mutate('expense',b.dataset.del,null,true);renderExpenses();}if(b.id==='settle'){if(draft){alert('請先完成或取消記帳');return;}b.disabled=true;settlement=false;settlementWarning='';(async()=>{const fresh=await syncFresh();if(!unlocked)return;settlementWarning=fresh?'':'未能取得最新雲端資料；以下僅依本機紀錄計算，請勿直接結清。';settlement=true;renderExpenses();$('#settlementbox').scrollIntoView({behavior:'smooth'});})().finally(()=>{b.disabled=false;});}if(b.id==='close-settle'){settlement=false;renderExpenses();}if(['syncbtn','exp-sync'].includes(b.id)){if(!connection.key){showTab('transport');$('#sync-panel').scrollIntoView();}else syncNow();}if(b.id==='disconnectbtn'&&!syncing&&confirm('解除連線會清除此裝置的記帳與勾選資料（包含尚未上傳的資料），不會刪除雲端資料。確定？')){connection={};records={};pending=[];lastSync='';['shopping','prep','packing'].forEach(k=>storage.write(k,[]));storage.write('plans',{});storage.write('v2-connection',{});storage.write('v2-last','');storage.write('share-url','');const r=registryRead();delete r[tripId];registryWrite(r);persist();location.reload();}if(b.id==='exportbtn')exportCSV();});
document.addEventListener('submit',e=>{const f=e.target;if(!unlocked||!['expenseform','memberform','addmember'].includes(f.id))return;e.preventDefault();const data=Object.fromEntries(new FormData(f));if(f.id==='expenseform'){try{Object.assign(draft, {title:data.title.trim(),date:data.date,note:data.note,category:data.category,currency:data.currency,method:data.method,payer:data.payer});if(Ledger.parse(data.amount,draft.currency)!==draft.amount)throw Error('總金額尚未重新分攤，請確認');if(!currencies().includes(draft.currency))throw Error('此旅行未設定該幣別');Ledger.validate(draft);materializeMembers();mutate('expense',draft.id,draft);draft=null;editing=null;renderExpenses();}catch(x){$('#draft-error').textContent=x.message;}}else if(f.id==='memberform'){const visible=members().filter(m=>Object.hasOwn(data,m.id));for(const m of visible){const n=String(data[m.id]||'').trim();if(!n){alert('請填寫姓名');return}}materializeMembers();for(const m of visible){const n=data[m.id].trim();if(n!==m.name)mutate('member',m.id,{...m,name:n});}renderExpenses();}else if(f.id==='addmember'){const n=data.name.trim();if(!n)return;materializeMembers();const id=uid();mutate('member',id,{id,name:n});renderExpenses();}});
function exportCSV(){const safe=x=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const rows=[['日期','項目','幣別','總金額','付款人','分類','付款方式','分攤','備註'],...expenses().map(x=>[x.date,x.title,x.currency,Ledger.major(x.amount,x.currency),name(x.payer),x.category,x.method,x.splits.map(s=>name(s.id)+':'+Ledger.major(s.amount,x.currency)).join('; '),x.note])];const blob=new Blob(['\ufeff'+rows.map(r=>r.map(safe).join(',')).join('\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=tripId+'-expenses.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
setInterval(()=>{if(unlocked&&document.visibilityState==='visible')syncNow()},30000);
window.addEventListener('online',()=>{if(connection.key&&!authRejected)syncNow()});
window.addEventListener('offline',renderSync);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&unlocked)syncFresh()});
if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
