// Erreur de l'estimation d'un rare, mesurée hors ligne sur la réserve d'annonces (src/main/collect.ts), annonces cachées par dixièmes.
// node scripts/dev/estimation.mts armour.boots [liste.json] ; liste : importance des mods publiée par StashSage (MIT, github.com/rheinze08/StashSage,
// docs/poe2trade/db/model_sets/conquerors-of-wraeclast/feature_importances_index.json). N'appelle pas le site d'échange.
import {readFileSync as R} from 'node:fs';
const root=new URL('../../',import.meta.url).href;
const {loadPatch,loadLang}=await import(root+'src/engine/loadPatch.ts');
const data=loadPatch('1.0.0'),lang=loadLang('fr'),type=process.argv[2];
const all=new Map();for(const l of R(process.env.APPDATA+'/overlay-poe2/reserve.jsonl','utf8').split('\n'))try{const s=JSON.parse(l);all.set(s.i,s)}catch{}
for(const s of all.values() as any)s.t0=s.t; // s.t est repris plus bas pour les paliers
const L=[...all.values()].filter((s:any)=>s.k.replace(/\/\d+$/,'')===type) as any[];
const y=(s:any)=>Math.log(s.p),med=(a:number[])=>[...a].sort((x,z)=>x-z)[a.length>>1];
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
// mod du site -> stats du jeu
const statsOf=new Map<string,string[]>();for(const [st,ids] of Object.entries(lang.trade??{}) as any)for(const t of ids)statsOf.set(t,[...(statsOf.get(t)??[]),st]);
const cache=new Map();
function tiers(base:string,tid:string){const key=base+tid;if(cache.has(key))return cache.get(key);const cls=data.classes.find((c:any)=>c.bases.includes(base));let out:any=[];
 const st=statsOf.get(tid)??[];
 for(const id of Object.values(cls?.pools??{}).flatMap((p:any)=>[...(p?.prefixes??[]),...(p?.suffixes??[])]) as string[]){const m=data.mods.get(id)!;if(m.source!=='normal'&&m.source!=='desecrated')continue;
  for(const t of m.tiers){const k=t.stats.findIndex((x:string)=>st.includes(x));if(k<0||t.stats.length>2)continue;const two=/minimum/.test(t.stats[k]!)&&/maximum/.test(t.stats[k+1]??''),r=(two?[k,k+1]:[k]).map(i=>t.ranges[i]?.map(Math.abs)).filter(Boolean) as number[][];if(!r.length)continue;
   out.push([r.reduce((a,q)=>a+Math.min(...q),0)/r.length,r.reduce((a,q)=>a+Math.max(...q),0)/r.length])}}
 cache.set(key,out);return out}
const seenMax:any={};for(const s of L)for(const [k,v] of Object.entries(s.f) as any)seenMax[k]=Math.max(seenMax[k]??0,Math.abs(v));
let found=0,tot=0;
for(const s of L){s.t={};let sum=0,top=0,n=0;for(const [k,v0] of Object.entries(s.f) as any){const v=Math.abs(v0);let q:number,isTop:boolean;if(k.startsWith('explicit')){tot++;const T=tiers(s.b,k);if(T.length){found++;const hi=Math.max(...T.map((t:any)=>t[1]));const above=new Set(T.filter((t:any)=>t[0]>v).map((t:any)=>t[0])).size;q=Math.min(1,v/hi);isTop=above<=1;s.t['h:'+k]=isTop?1:0}else{q=v/seenMax[k];isTop=q>.8}}else{q=v/seenMax[k];isTop=q>.7}
  sum+=q;n++;if(isTop)top++}
 s.t['#somme']=sum/3;s.t['#haut']=top/2;s.t['#haut2']=top>=2?1:0;s.t['#haut3']=top>=3?1:0;s.t['#moyenne']=n?sum/n:0}
// détails du site (Sample.x, depuis la 1.0.21) : r = runes et états, r + d = tout. Une annonce sans détails a tout à zéro.
for(const s of L){s.r={};s.d={};const x=s.x;if(!x)continue;s.r['#runes']=x.s/2;for(const w of x.w)s.r['#'+w]=1;
 s.d['#qualite']=(parseInt(x.o['6'])||0)/20;s.d['#niveau']=(x.v-70)/10;s.d['#age']=Math.log1p(Math.max(0,s.t0-x.d)/864e5)/3;let un=0,deux=0,rang=0;
 for(const [h,v,ts,r] of x.m){if(/^(implicit|enchant|rune)/.test(h)){s.d['#'+h]=1;continue}const n=Math.min(...ts.map((q:string)=>+q.slice(1)||99));if(n>=99)continue;if(n===1)un++;if(n<=2)deux++;rang+=1/n;if(n<=2)s.d['#p:'+h.split('.')[1]]=1}
 s.d['#p1']=un/2;s.d['#p2']=deux/2;s.d['#rang']=rang/2}
// importance des mods (StashSage, MIT)
const norm=(t:string)=>t.toLowerCase().replace(/\+/g,'').replace(/\s+/g,' ').trim();
const byText=JSON.parse(R(new URL(root+'data/patches/1.0.0/stats_by_text.json'),'utf8')).stats,ids:any={};
for(const [t,i] of Object.entries(byText) as any)ids[norm(t)]=i;for(const [e,f] of Object.entries(lang.en) as any)ids[norm(e)]??=lang.stats[f];
const cat:any={'accessory.amulet':/^amulet/,'accessory.ring':/^ring/,'accessory.belt':/^belt/,'armour.boots':/^boots/,'armour.gloves':/^gloves/,'armour.helmet':/^helmet/,'armour.chest':/^body/,jewel:/^(sapphire|emerald|ruby|diamond)$/,'jewel.magic':/^(sapphire|emerald|ruby|diamond)$/,'armour.focus':/^focus/,'armour.quiver':/^quiver/,'armour.buckler':/^buckler/,'armour.crestshield':/^shield/,'armour.targe':/^shield/,'armour.towershield':/^shield/,
 'weapon.bow':/^bow/,'weapon.crossbow':/^crossbow/,'weapon.spear':/^spear/,'weapon.warstaff':/^quarterstaff/,'weapon.wand':/^wand/,'weapon.staff':/^staff/,'weapon.sceptre':/^sceptre/,'weapon.onemace':/^mace_one/,'weapon.twomace':/^mace_two/};
const imp:any={};let mapped=0,named=0;const E=(process.argv[3]?JSON.parse(R(process.argv[3],'utf8')):[]).filter((e:any)=>cat[type].test(e.category));
for(const e of E){const tt=e.features.reduce((a:number,f:any)=>a+f.importance,0)/e.features.length;for(const f of e.features){named++;const w=f.importance/tt/E.length;const k=({ar_norm:'ar',ev_norm:'ev',es_norm:'es'} as any)[f.name];const T=k?[k]:[...new Set((ids[f.name]??[]).flatMap((s:string)=>lang.trade[s]??[]).filter((t:string)=>t.startsWith('explicit')))] as string[];if(T.length)mapped++;for(const t of T)imp[t]=(imp[t]??0)+w;
  if(/(fire|cold|lightning) resistance/.test(f.name))imp.elemental=(imp.elemental??0)+w;if(/to (strength|dexterity|intelligence)$/.test(f.name))imp.attributes=(imp.attributes??0)+w}}
const scale=(k:string)=>Math.min(2.5,Math.max(.4,Math.sqrt(imp[k.replace(/^h:/,'')]??.5)));
function ridge(tr:any[],tier:boolean,prior:boolean,det=0,lam=3){const get=(s:any)=>({...s.f,...(tier?s.t:{}),...(det?s.r:{}),...(det>1?s.d:{}),['b:'+s.b]:1}) as any,n:any={};for(const s of tr)for(const [k,v] of Object.entries(get(s)))if(v)n[k]=(n[k]??0)+1;
 const min=(k:string)=>prior&&(imp[k]??0)>1.5?2:4,ks=Object.keys(n).filter(k=>n[k]>=min(k)),mx=ks.map(k=>/^[bh#]/.test(k)&&!k.startsWith('es')?1:med(tr.filter(s=>s.f[k]).map(s=>Math.abs(s.f[k])))||1),w=ks.map(k=>/^(b:|#)/.test(k)||!prior?1:scale(k));
 const v=(s:any)=>{const g=get(s);return [...ks.map((k,i)=>(g[k]??0)/mx[i]!*w[i]!),Object.keys(s.f).length/4]},X=tr.map(v),d=ks.length+1,m=tr.reduce((a,s)=>a+y(s),0)/tr.length,mu=Array.from({length:d},(_,j)=>X.reduce((a,x)=>a+x[j]!,0)/X.length);
 const A=Array.from({length:d},(_,i)=>{const r=new Float64Array(d);r[i]=lam;return r}),b=new Float64Array(d);
 X.forEach((x,k)=>{const z=x.map((q,j)=>q-mu[j]!),t=y(tr[k])-m;for(let i=0;i<d;i++)if(z[i]){b[i]+=z[i]!*t;for(let j=0;j<d;j++)A[i]![j]+=z[i]!*z[j]!}});
 for(let i=0;i<d;i++)for(let r=i+1;r<d;r++){const f=A[r]![i]!/A[i]![i]!;if(f){for(let c=i;c<d;c++)A[r]![c]-=f*A[i]![c]!;b[r]-=f*b[i]!}}for(let i=d-1;i>=0;i--){for(let c=i+1;c<d;c++)b[i]-=A[i]![c]!*b[c]!;b[i]/=A[i]![i]!}
 const lo=Math.min(...tr.map(y)),hi=Math.max(...tr.map(y));return (s:any)=>Math.min(hi,Math.max(lo,m+v(s).reduce((a,q,j)=>a+(q-mu[j]!)*b[j]!,0)))}
// erreur comptée sur les annonces détaillées seulement, pour comparer sur les mêmes objets ; « + tout, toutes » apprend aussi sur les anciennes
// l'âge de l'annonce sert à apprendre, mais un objet du joueur n'en a pas : au test, et pour les annonces sans détails, l'âge médian
const D=L.filter(s=>s.x),age=med(D.map(s=>s.d['#age'])),P=E.length>0,M:any={constante:null,simple:[false,false],paliers:[true,P],'+ runes/états':[true,P,1],'+ tout':[true,P,2],'+ tout, toutes':[true,P,2,1]},err:any={};
for(let rep=0;rep<6;rep++){const o=D.map(s=>[rnd(),s]).sort((a:any,b:any)=>a[0]-b[0]).map(a=>a[1] as any),old=L.filter(s=>!s.x);for(let f=0;f<10;f++){const te=o.filter((_,i)=>i%10===f),tr=o.filter((_,i)=>i%10!==f);for(const s of old)s.d['#age']=age;for(const n in M){const m=med(tr.map(y)),p=M[n]?ridge(M[n][3]?[...tr,...old]:tr,M[n][0],M[n][1],M[n][2]??0):()=>m;for(const s of te)(err[n]??=[]).push(Math.abs(p({...s,d:{...s.d,'#age':age}})-y(s)))}}}
console.log(type,`: ${D.length} détaillées sur ${L.length}`);
for(const [n,e] of Object.entries(err) as any){e.sort((a:number,b:number)=>a-b);console.log('  ',n.padEnd(15),`x${Math.exp(e[e.length>>1]).toFixed(2)} | 8/10 x${Math.exp(e[Math.floor(e.length*.8)]).toFixed(1)} | dans x3 : ${Math.round(100*e.filter((q:number)=>q<=Math.log(3)).length/e.length)} %`)}
