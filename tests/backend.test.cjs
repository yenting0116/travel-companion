const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const props={},books={};let counter=0;
class Sheet {constructor(){this.rows=[]} appendRow(r){this.rows.push(r)} setFrozenRows(){} getLastRow(){return this.rows.length} getLastColumn(){return Math.max(0,...this.rows.map(r=>r.length))}
 getRange(r,c,n,m){const s=this;return {getValues(){return Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>s.rows[r+i-1]?.[c+j-1]??''))},setValues(rows){rows.forEach((line,i)=>{s.rows[r+i-1]??=[];line.forEach((x,j)=>s.rows[r+i-1][c+j-1]=x)})},clearContent(){s.rows.length=r-1}}}}
function book(id){const sheets={};const b={sheets,getId:()=>id,getUrl:()=> 'https://docs.google.com/spreadsheets/d/'+id+'/edit',getSheetByName:n=>sheets[n],insertSheet:n=>sheets[n]=new Sheet()};books[id]=b;return b;}
const master=book('private-master');
const ctx=vm.createContext({console:{log(){}},SpreadsheetApp:{getActiveSpreadsheet:()=>master,openById:id=>books[id],create:()=>book('trip-'+(++counter)),flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})},LockService:{getScriptLock:()=>({waitLock(){},hasLock:()=>true,releaseLock(){}})},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_,s)=>crypto.createHash('sha256').update(s).digest(),base64Encode:x=>Buffer.from(x).toString('base64')}});
vm.runInContext(fs.readFileSync(require.resolve('../apps-script/Code.gs'),'utf8'),ctx);
ctx.setup();function provision(id,key,currencies='JPY,TWD,USD'){Object.assign(props,{NEW_TRIP_ID:id,NEW_TRIP_KEY:key,NEW_TRIP_TITLE:id,NEW_TRIP_CURRENCIES:currencies});ctx.provisionTrip();return books[JSON.parse(props['TRIP_'+id]).sheetId]}
const keyA='test-a-long-random-secret-123',keyB='test-b-long-random-secret-456',a=provision('sample-trip',keyA),b=provision('other-trip',keyB);
assert.equal(a.sheets.Itinerary.getLastRow(),1);assert.equal(b.sheets.Itinerary.getLastRow(),1);
const call=(tripId,key,ops=[])=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({tripId,key,ops})}}));
assert.equal(call('other-trip',keyA).ok,false);
const member={opId:'m-op',type:'member',id:'m1',deleted:false,value:{id:'m1',name:'A'}};
const e={opId:'e-op',type:'expense',id:'e1',deleted:false,value:{id:'e1',date:'2027-01-16',title:'Dinner',currency:'JPY',amount:10000,payer:'m1',category:'餐飲',method:'現金',note:'',created:'2027-01-16T00:00:00Z',splits:[{id:'m1',amount:4000},{id:'m2',amount:3000},{id:'m3',amount:3000}]}};
let r=call('sample-trip',keyA,[member,e]);assert.ok(r.ok,r.error);assert.equal(master.sheets['sample-trip'].getLastRow(),2);assert.equal(a.sheets.Expenses.getLastRow(),2);assert.equal(b.sheets.Expenses.getLastRow(),1);assert.equal(a.sheets._TripOps.getLastRow(),3);assert.equal(master.sheets._ExpenseOps.getLastRow(),2);
assert.equal(call('sample-trip',keyA,[member,e]).ok,true);assert.equal(master.sheets._ExpenseOps.getLastRow(),2);
assert.equal(call('other-trip',keyB).records.filter(x=>x.type==='expense').length,0);
assert.ok(a.sheets.Settlement.rows.some(row=>row[0]==='JPY'&&row[1]==='Balance'&&row[3]===6000));
const usd=JSON.parse(JSON.stringify(e));usd.opId='usd-op';usd.value.currency='USD';usd.value.amount=1234;usd.value.splits=[{id:'m1',amount:1234}];assert.ok(call('other-trip',keyB,[usd]).ok);assert.equal(b.sheets.Expenses.rows[1][4],12.34);
assert.deepEqual(call('sample-trip',keyA).records.filter(x=>x.type==='expense').map(x=>x.value.currency),['JPY']);
assert.ok(call('sample-trip',keyA,[{opId:'del',type:'expense',id:'e1',value:null,deleted:true}]).ok);
assert.equal(a.sheets.Expenses.getLastRow(),1);assert.equal(b.sheets.Expenses.getLastRow(),2);
assert.equal(call('sample-trip',keyB).ok,false);assert.ok(!JSON.stringify(call('sample-trip',keyA)).includes(keyA));assert.ok(!JSON.stringify(call('sample-trip',keyA)).includes('private-master'));
console.log('PASS: master/private projection, per-trip key isolation, idempotent retry, independent travel data and decimals, deletion & settlement');
const archived={opId:'archive-m1',type:'member',id:'m1',deleted:false,value:{id:'m1',name:'A',active:false}};
assert.ok(call('sample-trip',keyA,[archived]).ok);
assert.equal(call('sample-trip',keyA).records.find(x=>x.type==='member'&&x.id==='m1').value.active,false);
assert.ok(call('sample-trip',keyA,[{...archived,opId:'restore-m1',value:{...archived.value,active:true}}]).ok);
assert.equal(call('sample-trip',keyA).records.find(x=>x.type==='member'&&x.id==='m1').value.active,true);
console.log('PASS: existing API preserves inactive member and restoration across sync');
