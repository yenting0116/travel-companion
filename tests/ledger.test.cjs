const assert=require('node:assert/strict'), L=require('../public/ledger.js');
assert.deepEqual(L.equal(10000,3),[3333,3333,3334]);
assert.deepEqual(L.adjust([3333,3333,3334],0,4000),[4000,2666,3334]);
assert.deepEqual(L.adjust([4000,2666,3334],1,3000),[4000,3000,3000]);
assert.deepEqual(L.adjust([4000,3000,3000],0,1000),[1000,6000,3000]);
assert.deepEqual(L.adjust([3333,3333,3334],0,9000),[9000,0,1000]);
assert.throws(()=>L.adjust([3,3,4],0,11));
assert.throws(()=>L.adjust([3,3,4],2,5));
assert.throws(()=>L.adjust([3,3,4],0,-1));
const members=['a','b','c'].map(id=>({id,name:id}));
const e=(currency,amount,payer,splits)=>({currency,amount,payer,splits:splits.map(([id,amount])=>({id,amount})),date:'2027-01-16',title:'test'});
const rows=[e('JPY',10000,'a',[['a',4000],['b',3000],['c',3000]]),e('JPY',2000,'b',[['b',1000],['c',1000]]),e('TWD',900,'c',[['a',300],['b',300],['c',300]])];
assert.deepEqual(L.settle(rows,members,'JPY').balances,{a:6000,b:-2000,c:-4000});
assert.deepEqual(L.settle(rows,members,'JPY').transfers,[{from:'c',to:'a',amount:4000},{from:'b',to:'a',amount:2000}]);
assert.deepEqual(L.settle(rows,members,'TWD').balances,{a:-300,b:-300,c:600});
assert.deepEqual(L.settle(rows,members,'TWD').transfers,[{from:'a',to:'c',amount:300},{from:'b',to:'c',amount:300}]);
assert.throws(()=>L.validate(e('JPY',1000,'a',[['a',800]])));
assert.throws(()=>L.validate(e('usd',1000,'a',[['a',1000]])));
for(let i=0;i<1000;i++){const total=Math.floor(Math.random()*1e5),n=2+Math.floor(Math.random()*8),p=L.equal(total,n),j=Math.floor(Math.random()*(n-1)),left=p.slice(j).reduce((a,b)=>a+b,0),v=Math.floor(Math.random()*(left+1)),a=L.adjust(p,j,v);assert.equal(a.reduce((x,y)=>x+y,0),total);assert.ok(a.every(x=>Number.isInteger(x)&&x>=0));assert.equal(a[j],v)}
console.log('PASS: equal split, sequential adjustment, rounding, invalid inputs, independent dual-currency settlements, 1,000 randomized checks');

assert.equal(L.parse('12.34','USD'),1234);assert.equal(L.major(1234,'USD'),12.34);assert.throws(()=>L.parse('1.1','JPY'));

// Active roster excludes deleted members; historical participants retain their identity/balance.
const roster=L.mergeMembers(members,[{id:'b',name:'B',active:false},{id:'d',name:'D',active:false}]);
assert.deepEqual(L.activeMembers(roster).map(m=>m.id),['a','c']);
assert.deepEqual(L.historicalMembers(roster,rows).map(m=>m.id),['a','b','c']);
assert.deepEqual(L.settle(rows,L.historicalMembers(roster,rows),'JPY').balances,{a:6000,b:-2000,c:-4000});
assert.deepEqual(L.activeMembers(L.mergeMembers(roster,[{id:'b',name:'B',active:true}])).map(m=>m.id),['a','b','c']);
console.log('PASS: inactive members, historical settlement, and restoration');
