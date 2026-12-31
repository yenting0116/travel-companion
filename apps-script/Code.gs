// Travel Companion — bind this project ONLY to the owner's PRIVATE master spreadsheet.
const EXP_HEADER=['ID','Date','Title','Currency','Amount','Payer ID','Payer','Category','Method','Note','Created','Splits'];
const OP_HEADER=['Trip ID','Operation ID','Type','Record ID','Deleted','Payload JSON','Server time'];
function setup(){
 const ss=SpreadsheetApp.getActiveSpreadsheet();if(!ss)throw Error('Open Apps Script from your private master Sheet');
 const p=PropertiesService.getScriptProperties();const prev=p.getProperty('MASTER_ID');
 if(prev&&prev!==ss.getId())throw Error('Master already configured');
 p.setProperty('MASTER_ID',ss.getId());ensure_(ss,'_ExpenseOps',OP_HEADER);ensure_(ss,'Overview',['Trip ID','Trip','Currency','Total']);
}
// Owner-only, run from the editor. Set NEW_TRIP_ID, NEW_TRIP_KEY, NEW_TRIP_TITLE,
// NEW_TRIP_CURRENCIES (comma-separated), optionally NEW_TRIP_START, NEW_TRIP_END,
// NEW_TRIP_COUNTRY, NEW_TRIP_TIMEZONE in Script Properties.
function provisionTrip(){
 const p=PropertiesService.getScriptProperties(),id=p.getProperty('NEW_TRIP_ID'),key=p.getProperty('NEW_TRIP_KEY');
 if(!slug_(id)||!key||key.length<24)throw Error('Require valid trip ID and random key of at least 24 characters');
 if(p.getProperty('TRIP_'+id))throw Error('Trip already exists');
 const master=SpreadsheetApp.openById(p.getProperty('MASTER_ID'));
 let config={id,title:p.getProperty('NEW_TRIP_TITLE')||id,start:p.getProperty('NEW_TRIP_START')||'',end:p.getProperty('NEW_TRIP_END')||'',country:p.getProperty('NEW_TRIP_COUNTRY')||'',timezone:p.getProperty('NEW_TRIP_TIMEZONE')||'Asia/Taipei',currencies:(p.getProperty('NEW_TRIP_CURRENCIES')||'TWD').split(',').map(s=>s.trim().toUpperCase()),members:[{id:'m1',name:'我'},{id:'m2',name:'旅伴'}],days:[],shops:[],prep:[],packing:[],notes:{}};
 validatePlan_(config,id);
 const trip=SpreadsheetApp.create('Travel Companion｜'+config.title);
 ensure_(trip,'Config',['Key','Value']);ensure_(trip,'Members',['ID','Name']);ensure_(trip,'Itinerary',['Date','Title','Time','Event','Note','Priority','Plan']);
 ensure_(trip,'Transport',['Notes']);ensure_(trip,'Accommodation',['Notes']);ensure_(trip,'Shopping',['Index','Group','Item','Note','Done']);ensure_(trip,'Packing',['Index','Group','Item','Done']);ensure_(trip,'Todos',['Index','Group','Item','Note','Done']);
 ensure_(trip,'_TripOps',OP_HEADER);ensure_(trip,'Expenses',EXP_HEADER);ensure_(trip,'Settlement',['Currency','Type','Member / From','Amount','To']);
 ensure_(master,id,EXP_HEADER);
 // Store registration, never write key to sheets, returned API, or front-end.
 p.setProperty('TRIP_'+id,JSON.stringify({sheetId:trip.getId(),keyHash:digest_(key)}));
 // Per-trip initial plan is stored in its own sheet log, not in script properties (size quota).
 const ops=trip.getSheetByName('_TripOps');ops.appendRow([id,'seed-'+id,'plan','plan',false,JSON.stringify(config),new Date()]);
 const state=[{type:'plan',id:'plan',value:config,deleted:false}];
 project_(master,trip,id,config,state);SpreadsheetApp.flush();
 p.deleteProperty('NEW_TRIP_KEY');
 console.log('Trip ID: '+id+' | share only this spreadsheet: '+trip.getUrl());
}
function digest_(s){return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8));}
function slug_(s){return typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,49}$/.test(s);}
function cur_(s){return typeof s==='string'&&/^[A-Z]{3}$/.test(s);}
function ensure_(ss,name,headers){let sh=ss.getSheetByName(name);if(!sh){sh=ss.insertSheet(name);sh.appendRow(headers);sh.setFrozenRows(1);}else if(sh.getLastRow()===0){sh.appendRow(headers);sh.setFrozenRows(1);}return sh;}
function json_(obj){return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);}
function doGet(){return json_({ok:true,service:'Travel Companion',note:'POST authentication required'});}
function match_(a,b){if(typeof a!=='string'||!b||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function major_(n,c){const d=['JPY','TWD','KRW','VND','CLP','ISK','XAF','XOF'].includes(c)?0:['BHD','KWD','OMR','JOD','TND'].includes(c)?3:2;return n/10**d;}
function validInt_(n){return Number.isSafeInteger(n)&&n>=0;}
function str_(x,n){return typeof x==='string'&&x.length>0&&x.length<=n;}
function validatePlan_(v,id){
 if(!v||v.id!==id||!str_(v.title,100)||!Array.isArray(v.currencies)||!v.currencies.length||v.currencies.length>10||v.currencies.some(c=>!cur_(c))||new Set(v.currencies).size!==v.currencies.length)throw Error('Invalid trip settings');
 if(!Array.isArray(v.days)||v.days.length>366||!Array.isArray(v.shops)||!Array.isArray(v.prep)||v.shops.length>1000||v.prep.length>1000)throw Error('Invalid trip data');
 if(JSON.stringify(v).length>40000)throw Error('Trip content exceeds limit; split or shorten itinerary');
 for(const d of v.days){if(!d||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||!str_(d.title,100)||!Array.isArray(d.events)||d.events.length>100)throw Error('Invalid itinerary');}
}
function validateOp_(o,id){
 if(!o||!str_(o.opId,80)||!str_(o.id,100)||! /^[A-Za-z0-9_-]+$/.test(o.opId)||! /^[A-Za-z0-9_:-]+$/.test(o.id)||!['expense','member','check','plan'].includes(o.type)||typeof o.deleted!=='boolean')throw Error('Invalid operation');
 if(o.deleted){if(o.type!=='expense')throw Error('Only expenses can be deleted');return;}
 const v=o.value;if(!v||typeof v!=='object')throw Error('Invalid value');
 if(o.type==='plan'){if(o.id!=='plan')throw Error('Invalid plan ID');validatePlan_(v,id);}
 if(o.type==='member'){if(v.id!==o.id||!str_(v.name,40))throw Error('Invalid member');}
 if(o.type==='check'){if(!['prep','shopping','packing'].includes(v.type)||!validInt_(v.index)||v.index>1000||typeof v.checked!=='boolean'||o.id!==v.type+':'+v.index)throw Error('Invalid checklist');}
 if(o.type==='expense'){
 if(v.id!==o.id||!str_(v.title,100)||!str_(v.payer,100)||!cur_(v.currency)||!validInt_(v.amount)||v.amount===0||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v.date)||!str_(v.category,40)||!str_(v.method,40)||typeof v.note!=='string'||v.note.length>300||!str_(v.created,50)||!Array.isArray(v.splits)||v.splits.length<1||v.splits.length>100)throw Error('Invalid expense');
 const ids=new Set();let sum=0;for(const s of v.splits){if(!str_(s.id,100)||ids.has(s.id)||!validInt_(s.amount))throw Error('Invalid split');ids.add(s.id);sum+=s.amount;}if(sum!==v.amount)throw Error('Split sum mismatch');
 }
}
function rows_(s){return s.getLastRow()>1?s.getRange(2,1,s.getLastRow()-1,7).getValues():[];}
function append_(s,rows){if(rows.length)s.getRange(s.getLastRow()+1,1,rows.length,7).setValues(rows);}
function doPost(e){
 let lock;
 try{
 const p=PropertiesService.getScriptProperties(),raw=e&&e.postData&&e.postData.contents;
 if(!raw||raw.length>300000)return json_({ok:false,error:'Invalid request'});
 const req=JSON.parse(raw),id=req.tripId;
 if(!slug_(id)||!str_(req.key,500))return json_({ok:false,error:'旅行或密鑰不正確'});
 const reg=JSON.parse(p.getProperty('TRIP_'+id)||'null');
 if(!reg||!match_(digest_(req.key),reg.keyHash))return json_({ok:false,error:'旅行或密鑰不正確'});
 if(!Array.isArray(req.ops)||req.ops.length>100)return json_({ok:false,error:'Invalid batch'});
 req.ops.forEach(o=>validateOp_(o,id));
 lock=LockService.getScriptLock();lock.waitLock(20000);
 const master=SpreadsheetApp.openById(p.getProperty('MASTER_ID')),trip=SpreadsheetApp.openById(reg.sheetId),expLog=master.getSheetByName('_ExpenseOps'),tripLog=trip.getSheetByName('_TripOps');
 const seen=new Set(),state=new Map(),expNew=[],tripNew=[];
 function accept(r){if(r[0]!==id)return;seen.add(String(r[1]));state.set(r[2]+':'+r[3],{type:r[2],id:r[3],deleted:r[4]===true,value:JSON.parse(r[5])});}
 rows_(expLog).forEach(accept);rows_(tripLog).forEach(accept);
 req.ops.forEach(o=>{if(seen.has(o.opId))return;const r=[id,o.opId,o.type,o.id,o.deleted,JSON.stringify(o.value===undefined?null:o.value),new Date()];(o.type==='expense'?expNew:tripNew).push(r);accept(r);});
 const config=state.get('plan:plan').value,records=[...state.values()];
 validatePlan_(config,id);
 if(records.some(r=>r.type==='expense'&&!r.deleted&&!config.currencies.includes(r.value.currency)))throw Error('Existing expenses use a currency not configured for this trip');
 append_(expLog,expNew);append_(tripLog,tripNew);
 // Projection retry is idempotent, expense operations in private master are authoritative.
 if(req.ops.length)project_(master,trip,id,config,records);
 SpreadsheetApp.flush();
 return json_({ok:true,tripId:id,config,shareUrl:trip.getUrl(),ack:req.ops.map(o=>o.opId),records});
 }catch(err){return json_({ok:false,error:String(err.message||err).slice(0,240)});}
 finally{if(lock&&lock.hasLock())lock.releaseLock();}
}
function cell_(v){return typeof v==='string'&&/^[=+@-]/.test(v)?"'"+v:v;}
function write_(ss,n,rows){const sh=ss.getSheetByName(n);if(sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,sh.getLastColumn()).clearContent();if(rows.length)sh.getRange(2,1,rows.length,rows[0].length).setValues(rows.map(r=>r.map(cell_)));}
function project_(master,trip,id,cfg,records){
 const data=type=>records.filter(r=>r.type===type&&!r.deleted).map(r=>r.value),members=data('member').length?data('member'):(cfg.members||[]),nm=Object.fromEntries(members.map(m=>[m.id,m.name])),ex=data('expense');
 const expenses=ex.map(e=>[e.id,e.date,e.title,e.currency,major_(e.amount,e.currency),e.payer,nm[e.payer]||e.payer,e.category,e.method,e.note,e.created,e.splits.map(s=>(nm[s.id]||s.id)+': '+major_(s.amount,e.currency)).join(' / ')]);
 write_(master,id,expenses);write_(trip,'Expenses',expenses);write_(trip,'Members',members.map(m=>[m.id,m.name]));
 const overview=master.getSheetByName('Overview');const old=overview.getLastRow()>1?overview.getRange(2,1,overview.getLastRow()-1,4).getValues():[];
 write_(master,'Overview',old.filter(r=>r[0]!==id).concat(cfg.currencies.map(c=>[id,cfg.title,c,major_(ex.filter(e=>e.currency===c).reduce((s,e)=>s+e.amount,0),c)])));
 const settlement=[];for(const c of cfg.currencies){
 const balances=new Map(members.map(m=>[m.id,0]));
 for(const e of ex.filter(e=>e.currency===c)){balances.set(e.payer,(balances.get(e.payer)||0)+e.amount);for(const s of e.splits)balances.set(s.id,(balances.get(s.id)||0)-s.amount);}
 for(const [m,n] of balances)settlement.push([c,'Balance',nm[m]||m,major_(n,c),'']);
 const debt=[...balances].filter(x=>x[1]<0).map(([m,n])=>[m,-n]),credit=[...balances].filter(x=>x[1]>0);
 let i=0,j=0;while(i<debt.length&&j<credit.length){const n=Math.min(debt[i][1],credit[j][1]);settlement.push([c,'Transfer',nm[debt[i][0]]||debt[i][0],major_(n,c),nm[credit[j][0]]||credit[j][0]]);debt[i][1]-=n;credit[j][1]-=n;if(!debt[i][1])i++;if(!credit[j][1])j++;}
 }write_(trip,'Settlement',settlement);
 write_(trip,'Config',[['Trip ID',id],['Title',cfg.title],['Start',cfg.start||''],['End',cfg.end||''],['Country',cfg.country||''],['Time zone',cfg.timezone||''],['Currencies',cfg.currencies.join(',')]]);
 const itinerary=[];for(const d of cfg.days||[]){for(const [plan,events] of [['A',d.events||[]],['B',d.backup||[]]])for(const v of events)itinerary.push([d.date,d.title,v.time||'',v.title||'',v.note||'',v.kind||'',plan]);}write_(trip,'Itinerary',itinerary);
 write_(trip,'Transport',[[cfg.notes?.transport||'']]);write_(trip,'Accommodation',[[cfg.notes?.accommodation||'']]);
 const checks=new Map(data('check').map(c=>[c.type+':'+c.index,c.checked]));
 write_(trip,'Shopping',(cfg.shops||[]).map((r,i)=>[i,r[0],r[1],r[2]||'',checks.get('shopping:'+i)||false]));
 write_(trip,'Todos',(cfg.prep||[]).map((r,i)=>[i,r[0],r[1],r[2]||'',checks.get('prep:'+i)||false]));
 write_(trip,'Packing',(cfg.packing||[]).map((r,i)=>[i,r[0],r[1],checks.get('packing:'+i)||false]));
}
