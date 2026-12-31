const BUILTIN='tokyo-fukushima-2027';
const slugOK=s=>/^[a-z0-9][a-z0-9-]{0,49}$/.test(s);
const curOK=s=>/^[A-Z]{3}$/.test(s);
const registryRead=()=>{try{return JSON.parse(localStorage.getItem('tc-registry'))||{}}catch{return {}}};
const registryWrite=o=>localStorage.setItem('tc-registry',JSON.stringify(o));
const routeMatch=location.hash.match(/^#\/trip\/([a-z0-9-]+)$/);
const tripId=routeMatch&&slugOK(routeMatch[1])?routeMatch[1]:null;
const isTokyo=tripId===BUILTIN;
const genericConfig=id=>({id,title:id,start:'',end:'',timezone:'Asia/Taipei',country:'',currencies:['TWD'],members:[{id:'m1',name:'我'},{id:'m2',name:'旅伴'}],days:[],shops:[],prep:[],notes:{},packing:[]});
let tripMeta=genericConfig(tripId||'');
let days=[],shops=[],prep=[];
const currencies=()=>tripMeta.currencies;
const currencyLabel=c=>({JPY:'日幣',TWD:'台幣',USD:'美元',EUR:'歐元',KRW:'韓元',SGD:'新加坡元',HKD:'港幣',THB:'泰銖',GBP:'英鎊'})[c]||c;
function saveTripMeta(m){const registry=registryRead();registry[m.id]=m;registryWrite(registry);tripMeta=m;}
function routeHome(){location.hash='';}
window.addEventListener('hashchange',()=>location.reload());
