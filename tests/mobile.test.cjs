const assert=require('node:assert/strict')
const {webkit,chromium}=require('playwright')
const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../public')
const server=http.createServer((q,r)=>{
 const pathname=new URL(q.url,'http://localhost').pathname
 const f=path.join(root,pathname==='/'?'index.html':pathname)
 if(!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);r.end();return}
 r.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.webmanifest')?'application/manifest+json':f.endsWith('.svg')?'image/svg+xml':'text/html')
 r.end(fs.readFileSync(f))
})
async function test(engine,label){
 const browser=await engine.launch({headless:true})
 try{
 const ctx=await browser.newContext({viewport:{width:402,height:874},isMobile:true,hasTouch:true,deviceScaleFactor:3,serviceWorkers:'block'})
 const page=await ctx.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('dialog',d=>d.accept())
 const cfg={id:'mobile-test',title:'很長的旅行名稱，用來確認手機表頭正確換行',country:'日本',timezone:'Asia/Taipei',start:'2027-02-01',end:'2027-02-06',currencies:['JPY','TWD'],members:[{id:'a',name:'旅伴 A'},{id:'b',name:'有歷史帳目的旅伴 B'},{id:'c',name:'尚未記帳的旅伴 C'}],days:Array.from({length:6},(_,i)=>({date:'2027-02-0'+(i+1),dow:'一',short:'很長的景點名稱',title:'景點',events:[{time:'10:00–11:00',title:'景點',kind:'安排',note:'說明'}],backup:[{time:'12:00',title:'備案',kind:'安排'}]})),shops:[['購物','很長的購物項目','說明','高']],prep:[['準備','很長的準備事項','說明']],packing:[['裝備','很長的行李項目']],notes:{transport:'交通',accommodation:'住宿'},transportSections:[{title:'列車',headers:['班次','出發','抵達','備註'],rows:[['123','07:18','08:30','長備註']]}]}
 const exp={id:'old',date:'2027-02-01',title:'已存在的消費',currency:'JPY',amount:1000,payer:'a',category:'餐飲',method:'現金',note:'',splits:[{id:'a',amount:500},{id:'b',amount:500}],created:'2027-02-01T00:00:00Z'}
 let records=[{type:'plan',id:'plan',deleted:false,value:cfg},{type:'expense',id:'old',deleted:false,value:exp}]
 await ctx.route('https://script.google.com/macros/s/**',async route=>{
   const q=route.request().postDataJSON()
   if(q.key!=='correct')return route.fulfill({json:{ok:false,error:'旅行或密鑰不正確'},headers:{'Access-Control-Allow-Origin':'*'}})
   for(const o of q.ops){records=records.filter(x=>x.type!==o.type||x.id!==o.id);records.push(o)}
   await route.fulfill({json:{ok:true,tripId:cfg.id,config:cfg,records,ack:q.ops.map(o=>o.opId)},headers:{'Access-Control-Allow-Origin':'*'}})
 })
 const url='http://127.0.0.1:'+server.address().port+'/#/trip/mobile-test'
 await page.goto(url)
 await page.locator('#unlockform input').fill('correct');await page.locator('#unlockform button').click()
 await page.locator('#tripview').waitFor({state:'visible'})
 const nav=t=>page.locator('.bottom [data-tab="'+t+'"]')
 async function layout(name){
   const violations=await page.evaluate(()=>{
     const w=document.documentElement.clientWidth,problems=[]
     if(document.documentElement.scrollWidth>w+1)problems.push('page width '+document.documentElement.scrollWidth+' > '+w)
     const groups=['.bottom','.subactions','.daynav','.switch','.member-manage-row','.expense-row .actions']
     for(const selector of groups) for(const group of document.querySelectorAll(selector)){
       if(!group.getClientRects().length)continue
       const buttons=[...group.querySelectorAll('button')].filter(b=>b.getClientRects().length)
       for(let i=0;i<buttons.length;i++){const a=buttons[i].getBoundingClientRect();if(a.left<-1||a.right>w+1)problems.push('off viewport '+buttons[i].textContent)
         for(let j=i+1;j<buttons.length;j++){const b=buttons[j].getBoundingClientRect();if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)problems.push('overlap '+buttons[i].textContent+' / '+buttons[j].textContent)}
       }
     }return problems
   })
   assert.deepEqual(violations,[],label+' '+name)
 }
 for(const width of [320,375,402,430]){
   await page.setViewportSize({width,height:874})
   for(const t of ['itinerary','shopping','packing','prep','transport','expenses']){await nav(t).click();await layout(width+' '+t)}
 }
 await page.setViewportSize({width:402,height:874})
 await page.locator('#memberbtn').click();await layout('member settings')
 await page.locator('[data-remove-member="c"]').click()
 await page.locator('[data-restore-member="c"]').waitFor({state:'attached'})
 assert.equal(await page.locator('[data-remove-member="c"]').count(),0)
 await page.locator('[data-remove-member="b"]').click()
 assert.equal(await page.locator('[data-remove-member="a"]').isDisabled(),true)
 await page.waitForFunction(()=>document.querySelector('#exp-status').textContent.includes('0 項待同步'))
 assert.equal(records.find(r=>r.type==='member'&&r.id==='c').value.active,false)
 assert.equal(records.find(r=>r.type==='member'&&r.id==='b').value.active,false)
 await page.locator('#newexpense').click();await layout('new expense')
 assert.equal(await page.locator('[data-split-member]').count(),1)
 assert.equal(await page.locator('[data-split-member="a"]').isChecked(),true)
 await page.locator('#cancel-expense').click()
 await page.locator('[data-edit="old"]').click()
 assert.equal(await page.locator('[data-split-member="b"]').isChecked(),true)
 await page.locator('#cancel-expense').click()
 await page.locator('#settle').click();await page.getByText('各幣別結算').waitFor()
 assert.ok(await page.locator('#settlementbox').getByText('有歷史帳目的旅伴 B',{exact:true}).count())
 assert.equal(await page.locator('#settlementbox').getByText('尚未記帳的旅伴 C',{exact:true}).count(),0)
 await page.locator('#memberbtn').click();await page.locator('#memberbox summary').click()
 await page.locator('[data-restore-member="c"]').click()
 await page.waitForFunction(()=>document.querySelector('#exp-status').textContent.includes('0 項待同步'))
 assert.equal(records.find(r=>r.type==='member'&&r.id==='c').value.active,true)
 await page.reload();await page.locator('#tripview').waitFor({state:'visible'});await nav('expenses').click();await page.locator('#memberbtn').click()
 assert.equal(await page.locator('[data-remove-member="c"]').count(),1)
 assert.equal(await page.locator('[data-remove-member="b"]').count(),0)
 assert.deepEqual(errors,[])
 console.log('PASS '+label+' 320 / 375 / 402 / 430px; remove, deactivate, settlement, restore, reload')
 }finally{await browser.close()}
}
;(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));try{await test(webkit,'WebKit');await test(chromium,'Chromium')}finally{server.close()}})().catch(e=>{console.error(e);server.close();process.exitCode=1})
