const assert=require('node:assert/strict'),{chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../public')
const server=http.createServer((q,r)=>{const f=path.join(root,new URL(q.url,'http://localhost').pathname==='/'?'index.html':new URL(q.url,'http://localhost').pathname);if(!fs.existsSync(f)){r.writeHead(404);r.end();return}r.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');r.end(fs.readFileSync(f))})
;(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']})
 try{
 const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[],calls=[]
 page.on('pageerror',e=>errors.push(e.message))
 const cfg={id:'sample-trip',title:'Private itinerary',start:'2027-02-01',end:'2027-02-02',timezone:'Asia/Taipei',country:'Test',currencies:['JPY','TWD'],members:[{id:'m1',name:'A'},{id:'m2',name:'B'}],days:[{date:'2027-02-01',title:'Private destination',events:[{time:'10:00',title:'Private event',kind:'安排'}]}],shops:[],prep:[],packing:[],notes:{},transportSections:[{title:'Private train',headers:['A','B'],rows:[['1','2']]}]}
 let records=[{type:'plan',id:'plan',deleted:false,value:cfg}],deny=false
 await ctx.route('https://script.google.com/macros/s/**',async route=>{let q=route.request().postDataJSON();calls.push(q);if(deny||q.key!=='correct')return route.fulfill({json:{ok:false,error:'旅行或密鑰不正確'},headers:{'Access-Control-Allow-Origin':'*'}});for(const o of q.ops){records=records.filter(x=>x.type!==o.type||x.id!==o.id);records.push(o)}await route.fulfill({json:{ok:true,tripId:cfg.id,config:cfg,records,ack:q.ops.map(o=>o.opId)},headers:{'Access-Control-Allow-Origin':'*'}})})
 const url='http://127.0.0.1:'+server.address().port+'/#/trip/sample-trip'
 await page.goto(url);assert.ok(await page.locator('#lockview').isVisible());assert.equal(await page.locator('#tripview').isVisible(),false);assert.equal(calls.length,0)
 await page.locator('#unlockform input').fill('wrong');await page.locator('#unlockform button').click();await page.locator('#lock-status').filter({hasText:'密鑰不正確'}).waitFor();assert.equal(await page.locator('#tripview').isVisible(),false)
 await page.locator('#unlockform input').fill('correct');await page.locator('#unlockform button').click();await page.getByText('Private event').waitFor()
 assert.ok(await page.locator('#tripview').isVisible());assert.equal(calls[1].ops.length,0)
 await page.locator('nav.tabs [data-tab="transport"]').click();await page.getByText('Private train').waitFor()
 await page.locator('nav.tabs [data-tab="expenses"]').click();await page.getByText('旅費記帳').waitFor();await page.locator('#settle').click();await page.getByText('各幣別結算').waitFor();assert.equal(await page.getByText('未能取得最新雲端資料',{exact:false}).count(),0)
 await page.evaluate(async()=>{await navigator.serviceWorker.ready});await ctx.setOffline(true);await page.reload();await page.getByText('Private event').waitFor()
 await page.locator('nav.tabs [data-tab="expenses"]').click();await page.locator('#settle').click();await page.getByText('未能取得最新雲端資料',{exact:false}).waitFor()
 await ctx.setOffline(false);deny=true;await page.reload();await page.locator('#lock-status').filter({hasText:'密鑰不正確'}).waitFor();assert.equal(await page.locator('#tripview').isVisible(),false)
 assert.deepEqual(errors,[])
 console.log('PASS: first-visit gate, wrong key, correct key, private itinerary, transport, online and offline settlement, offline reload, revoked key')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1})
