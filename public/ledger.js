(function(root){
const digits=c=>['JPY','TWD','KRW','VND','CLP','ISK','XAF','XOF'].includes(c)?0:['BHD','KWD','OMR','JOD','TND'].includes(c)?3:2;
const major=(n,c)=>n/10**digits(c);
const parse=(s,c)=>{const v=String(s).trim(),d=digits(c);if(!/^\d+(\.\d+)?$/.test(v)||((v.split('.')[1]||'').length>d))throw Error('請輸入有效金額');const n=Math.round(Number(v)*10**d);if(!Number.isSafeInteger(n)||n<0)throw Error('金額不正確');return n;};
const validInt=n=>Number.isSafeInteger(n)&&n>=0;
const equal=(total,count)=>{if(!validInt(total)||!Number.isInteger(count)||count<1)throw Error('金額或人數不正確');const q=Math.floor(total/count);return Array.from({length:count},(_,i)=>q+(i===count-1?total-q*count:0))};
function adjust(parts,index,value){
 if(!validInt(value)||index<0||index>=parts.length-1)throw Error('請輸入非負整數');
 const a=parts.slice(),diff=value-a[index];a[index]=value;if(diff<=0){a[index+1]-=diff;}else{let left=diff;for(let j=index+1;j<a.length&&left;j++){const take=Math.min(a[j],left);a[j]-=take;left-=take;}if(left)throw Error('金額超過剩餘可分攤金額');}
 return a;
}
function validate(e){
 if(!e||!(/^[A-Z]{3}$/.test(e.currency))||!validInt(e.amount)||e.amount===0||!e.payer||!e.title?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!Array.isArray(e.splits)||!e.splits.length)throw Error('請填寫完整消費資料');
 if(new Set(e.splits.map(x=>x.id)).size!==e.splits.length||e.splits.some(x=>!x.id||!validInt(x.amount))||e.splits.reduce((a,x)=>a+x.amount,0)!==e.amount)throw Error('分攤合計必須等於總金額');
 return e;
}
function settle(expenses,members,currency){
 const balances=Object.fromEntries(members.map(m=>[m.id,0]));
 for(const e of expenses.filter(x=>x.currency===currency)){validate(e);balances[e.payer]=(balances[e.payer]||0)+e.amount;for(const s of e.splits)balances[s.id]=(balances[s.id]||0)-s.amount;}
 const debt=Object.entries(balances).filter(x=>x[1]<0).map(([id,n])=>({id,n:-n})).sort((a,b)=>b.n-a.n);
 const credit=Object.entries(balances).filter(x=>x[1]>0).map(([id,n])=>({id,n})).sort((a,b)=>b.n-a.n);
 const transfers=[];let i=0,j=0;while(i<debt.length&&j<credit.length){const n=Math.min(debt[i].n,credit[j].n);transfers.push({from:debt[i].id,to:credit[j].id,amount:n});debt[i].n-=n;credit[j].n-=n;if(!debt[i].n)i++;if(!credit[j].n)j++}
 return {balances,transfers};
}
// Stored members override the initial roster; inactive members retain their IDs for historical expenses.
function mergeMembers(defaults,stored){const map=new Map((defaults||[]).map(m=>[m.id,m]));for(const m of stored||[])map.set(m.id,m);return [...map.values()];}
const activeMembers=members=>members.filter(m=>m.active!==false);
function referencedMembers(expenses){return new Set(expenses.flatMap(e=>[e.payer,...e.splits.map(s=>s.id)]));}
function historicalMembers(members,expenses){const referenced=referencedMembers(expenses);return members.filter(m=>m.active!==false||referenced.has(m.id));}
const api={equal,adjust,validate,settle,digits,major,parse,mergeMembers,activeMembers,referencedMembers,historicalMembers};if(typeof module!=='undefined')module.exports=api;else root.Ledger=api;
})(globalThis);
