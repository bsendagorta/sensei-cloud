// Copia de Conoce.js de Sensei 2.5 (Mac): el motor «Sensei te conoce». Expone globalThis.SeinseiConoce (se usa solo model()).
(function(g){'use strict';
// «Sensei te conoce»: modelo personal que se recalcula con cada dato nuevo.
// Aprende de ti: tu curva de cadencia en 30 s (de tus parciales), cómo cumples los ritmos de series,
// y qué contexto (doble sesión, piernas previas, sueño, disposición) acompaña a tus mejores y peores días.
// Nivel actual = media ponderada de evidencias (control > equivalencia > serie corta), con más peso a lo reciente.
// La previsión solo extrapola tendencias medidas y siempre amortiguadas; un control real manda sobre todo lo demás.
const T={bench:{name:'Press de banca',unit:'reps',min:28,max:40},pull:{name:'Dominadas',unit:'reps',min:15,max:25},rope:{name:'Trepa de cuerda',unit:'s',min:12,max:5},flex:{name:'Flexibilidad',unit:'cm',min:17,max:38},speed:{name:'Velocidad 60 m',unit:'s',min:10,max:7.5},endurance:{name:'Fondo 1500 m',unit:'s',min:371,max:277}};
const ORDER=['endurance','pull','bench','rope','speed','flex'];
const MU=()=>typeof module!=='undefined'&&module.exports?require('./Muscles.js'):g.SenseiMuscles;
const valid=x=>typeof x==='number'&&Number.isFinite(x);
const addDays=(d,n)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10);};
const diff=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000);
const better=(id,a,b)=>T[id].max>T[id].min?a>b:a<b;
function points(id,x){const t=T[id];return 3+3*(x-t.min)/(t.max-t.min);}
function nota(id,x){return points(id,x)*10/6;}
const median=xs=>{const v=xs.filter(valid).sort((a,b)=>a-b);if(!v.length)return null;const m=v.length>>1;return v.length%2?v[m]:(v[m-1]+v[m])/2;};
const wmean=(xs,ws)=>{let s=0,w=0;xs.forEach((x,i)=>{s+=x*ws[i];w+=ws[i];});return w?s/w:null;};
const exName=n=>/^dominadas$/i.test(n)?'pull':/^press de banca$/i.test(n)?'bench':null;
const parseReps=r=>String(r??'').split(/[,;·]/).map(x=>Number(x.trim().replace(',','.'))).filter(x=>valid(x)&&x>0);
const LEG=/sentadilla|cossack|zancada|peso muerto|rdl|sun jog|deslizador|salto|nórdico|nordico|pierna|cargada|lunge|squat|step/i;
const LEGSET=new Set(['LUNGE','SQUAT','DEADLIFT','PLYO','OLYMPIC_LIFT','HIP_RAISE','LEG_CURL','CALF_RAISE']);

// 1) Tu curva de cadencia: de parciales anotados como «8 a 10 s · 15 a 20 s · 21 a 29 s».
function learnCurves(sessions){const out={};
 for(const s of [...sessions].sort((a,b)=>a.date.localeCompare(b.date)))for(const b of s.blocks??[])for(const e of b.exercises??[]){
  const id=exName(e.name??'');if(!id)continue;const pts=[...String(e.result??'').matchAll(/(\d+) a (\d+(?:,\d+)?) s/g)].map(m=>[Number(m[2].replace(',','.')),Number(m[1])]);
  if(pts.length>=2)out[id]={points:[[0,0],...pts].sort((a,b)=>a[0]-b[0]),date:s.date};}
 return out;}
function curveAt(c,t){const p=c.points;for(let i=1;i<p.length;i++)if(t<=p[i][0]){const[a,b]=[p[i-1],p[i]];return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0]);}
 const[a,b]=[p[p.length-2],p[p.length-1]];return b[1]+(b[1]-a[1])/(b[0]-a[0])*(t-b[0]);}
function toThirty(curve,reps,secs){if(!valid(reps)||!valid(secs)||secs<=0)return null;if(secs>=30)return reps*30/secs;if(!curve)return null;return reps*curveAt(curve,30)/curveAt(curve,secs);}

// 2) Evidencias por prueba. Peso base: control 1 · equivalencia 0,6 · serie corta llevada a 30 s 0,2.
function evidence(id,{controls=[],sessions=[],curves={},laps=[]},now,opt={}){
 const SW=opt.seriesW??0.2;
 const ev=[];
 for(const c of controls)if(c.test===id&&c.protocol&&c.date<=now){const eq=/EQUIVALENCIA|estimad/i.test(c.notes??'');ev.push({date:c.date,value:c.value,w:eq?0.6:1,kind:eq?'Equivalencia':'Control',label:eq?'Control estimado':'Control'});}
 if(id==='pull'||id==='bench'){const ref=ev.filter(e=>e.kind==='Control').map(e=>e.value);const top=ref.length?Math.max(...ref):null;
  for(const s of sessions){if(s.status!=='completed'||s.date>now)continue;let best=null;
   (s.blocks??[]).forEach((b,bi)=>(b.exercises??[]).forEach(e=>{if(exName(e.name??'')!==id)return;const m=/^(\d+(?:,\d+)?) s\b/.exec(e.dose??'');if(!m)return;
    if(id==='bench'&&!/40 kg/.test(e.dose))return;if(/por confirmar/i.test(e.result??''))return;
    const secs=Number(m[1].replace(',','.')),reps=parseReps(e.reps);if(!reps.length||secs>=30)return;const v=toThirty(curves[id],Math.max(...reps),secs);
    if(!valid(v))return;if(top&&(v>top*1.3||v<top*0.5))return;if(!best||v>best.value)best={value:v,secs,reps:Math.max(...reps),afterBlock:bi>0};}));
   if(best)ev.push({date:s.date,value:best.value,w:SW,kind:'Serie',label:`${best.reps} en ${best.secs} s → 30 s`,afterBlock:best.afterBlock,sessionId:s.garminId??s.id});}}
 // 60 m, cuerda y flexibilidad también aprenden del entrenamiento.
 const ctrlDates=new Set(ev.map(e=>e.date)),ex=(re)=>sessions.filter(s=>s.status==='completed'&&s.date<=now&&!ctrlDates.has(s.date)).flatMap(s=>(s.blocks??[]).flatMap(b=>(b.exercises??[]).filter(e=>re.test(e.name??'')).map(e=>({...e,date:s.date}))));
 const nums=t=>{const x=String(t??'');if(!/\d\s*(?:s|cm)\b/.test(x))return [];const all=[...x.matchAll(/(\d+(?:,\d+)?)/g)].map(m=>m[1]),dec=all.filter(v=>v.includes(','));return (dec.length?dec:all).map(v=>Number(v.replace(',','.')));};
 if(id==='speed'){
  for(const e of ex(/^60 m$/)){const v=nums(e.result).filter(x=>x>6&&x<12);if(v.length)ev.push({date:e.date,value:Math.min(...v),w:0.5,kind:'Serie',label:'60 m cronometrado en entrenamiento'});}
  // Los tramos cortos de GPS no cuentan: suelen ser progresivos o salidas, no esfuerzos máximos, y el GPS no mide bien 60 m.
 }
 if(id==='rope'){const f=learnRopeFactor(controls);
  for(const e of ex(/subida de cuerda/i)){const v=nums(e.result).filter(x=>x>1.5&&x<20);if(!v.length)continue;const t=Math.min(...v),six=/6 m/.test(e.dose??'');
   ev.push({date:e.date,value:six?t:t*f.factor,w:six?0.7:0.4,kind:six?'Serie':'Equivalencia',label:six?'Subida de 6 m en entrenamiento':`Subida de 4 m sentado × ${n2(f.factor)}`});}}
 if(id==='flex')for(const e of ex(/flexibilidad|sit and reach|cajón/i)){const v=nums(e.result).filter(x=>x>0&&x<60);if(v.length)ev.push({date:e.date,value:Math.max(...v),w:0.5,kind:'Serie',label:'Medida en entrenamiento'});}
 return ev.sort((a,b)=>a.date.localeCompare(b.date));}
const n2=x=>x.toLocaleString('es-ES',{maximumFractionDigits:2});
// Tus factores aprendidos: GPS → 60 m real (con controles cercanos) y cuerda de 4 m sentado → 6 m (de tus equivalencias).
function learnSpeedCal(controls,laps,now){const rs=[];for(const c of controls.filter(c=>c.test==='speed'&&c.protocol&&c.date<=now&&!/EQUIVALENCIA/i.test(c.notes??''))){
 const near=laps.filter(l=>Math.abs(diff(l.date,c.date))<=14&&l.distance>=40&&l.distance<=150&&!/treadmill/.test(l.surface??'')).map(l=>l.seconds*60/l.distance).filter(x=>x>6.5&&x<13);
 if(near.length)rs.push(c.value/Math.min(...near));}return {factor:rs.length?median(rs):1,n:rs.length};}
function learnRopeFactor(controls){const rs=controls.filter(c=>c.test==='rope').map(c=>{const m=/Base: (\d+,\d+) s/.exec(c.notes??'');return m?c.value/Number(m[1].replace(',','.')):null;}).filter(valid);return {factor:rs.length?median(rs):1.42,n:rs.length};}

// 3) Nivel actual y tendencia (pendiente por semana; solo con ≥3 evidencias en ≥14 días).
function estimate(id,ev,now){
 const recent=ev.filter(e=>diff(e.date,now)<=90);if(!recent.length)return null;
 const ws=recent.map(e=>e.w*Math.exp(-diff(e.date,now)/28)),value=wmean(recent.map(e=>e.value),ws);
 const lastCtrl=[...recent].reverse().find(e=>e.kind==='Control');
 const sd=Math.sqrt(wmean(recent.map(e=>(e.value-value)**2),ws)),spread=Math.max(sd,Math.abs(value)*0.03);
 let slope=null;const tw=recent.filter(e=>diff(e.date,now)<=56);
 if(tw.length>=3&&diff(tw[0].date,tw.at(-1).date)>=14){const xs=tw.map(e=>-diff(e.date,now)),w=tw.map(e=>e.w),mx=wmean(xs,w),my=wmean(tw.map(e=>e.value),w);
  let num=0,den=0;tw.forEach((e,i)=>{num+=w[i]*(xs[i]-mx)*(e.value-my);den+=w[i]*(xs[i]-mx)**2;});slope=den?num/den*7:null;}
 const firm=tw.filter(e=>e.kind!=='Serie').length>=2;
 return {value,lo:value-spread,hi:value+spread,slope,firm,n:recent.length,kinds:[...new Set(recent.map(e=>e.kind))],lastControl:lastCtrl??null};}

function project(id,est,now,exam){if(!est)return null;const weeks=Math.max(0,diff(now,exam)/7),t=T[id],gain=valid(est.slope)?est.slope*weeks*0.5:0;
 let v=est.value+(better(id,est.value+gain,est.value)?gain:0);const need=(t.max-est.value)/(weeks||1);
 return {weeks,value:v,need,onTrack:valid(est.slope)&&est.firm&&weeks>0?(t.max>t.min?est.slope>=need:est.slope<=need):null};}

// 4) Series de carrera: cumplimiento del ritmo marcado (objetivo/real) y comparación con el ritmo de tu 1500.
const tsec=s=>{let m=/^(\d+):(\d{2})(?:,(\d))?/.exec(s??'');if(m)return Number(m[1])*60+Number(m[2])+(m[3]?Number(m[3])/10:0);m=/^(\d+(?:,\d+)?)"/.exec(s??'');return m?Number(m[1].replace(',','.')):null;};
function runReps({laps=[],sessions=[],controls=[]},now){
 const byId=new Map();for(const l of laps){if(l.date>now||!(l.distance>=250&&l.distance<=1600)||l.intensity&&l.intensity!=='ACTIVE'||/treadmill/.test(l.surface??''))continue;(byId.get(String(l.id))??byId.set(String(l.id),[]).get(String(l.id))).push(l);}
 const out=[];
 for(const [gid,ls] of byId){const s=sessions.find(x=>String(x.garminId)===gid);if(!s||ls.length<2)continue;
  const targets=[];for(const b of s.blocks??[])for(const e of b.exercises??[]){const d=/^(\d+) m$/.exec(e.name??'');const t=tsec(e.dose);if(d&&valid(t))targets.push({dist:Number(d[1]),t,rest:e.rest??''});}
  const ctrl=[...controls].filter(c=>c.test==='endurance'&&c.protocol&&c.date<=s.date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  const reps=ls.sort((a,b)=>a.lap-b.lap).map(l=>{const tg=targets.find(x=>Math.abs(x.dist-l.distance)<=l.distance*0.12);return {dist:l.distance,secs:l.seconds,hr:valid(l.hr)?l.hr:null,target:tg?tg.t*l.distance/tg.dist:null,rest:tg?.rest??''};});
  const withT=reps.filter(r=>valid(r.target));if(!withT.length)continue;
  const comp=median(withT.map(r=>r.target/r.secs)),pace1500=ctrl?ctrl.value/1500:null,vs1500=pace1500?median(reps.map(r=>r.secs/r.dist))/pace1500:null;
  const same=reps.filter(r=>r.dist===reps[0].dist),drift=same.length>=3?(same.at(-1).secs-same[0].secs)/same[0].secs:null;
  const hr=median(reps.map(r=>r.hr)),cost=median(reps.filter(r=>valid(r.hr)).map(r=>r.hr/(r.dist/r.secs)));
  out.push({date:s.date,garminId:gid,name:s.name,reps,compliance:comp,vs1500,drift,hr,cost,rest:withT[0].rest,onTarget:withT.filter(r=>r.secs<=r.target*1.01).length,n:withT.length});}
 return out.sort((a,b)=>a.date.localeCompare(b.date));}

// 5) Contexto de cada sesión medida: todo lo que puede influir (recuperación, carga previa, partes trabajadas, orden).
const UPPER=/dominad|banca|press|push|remo|curl|barra z|apertura|toes|muscle|lanzada|molino|cuerda|fondos|flexiones|hombro|tríceps|triceps|jal[oó]n/i,CORE=/abdominal|core|plancha|rueda|rodillo|toes|abs|lumbar|nórdicos invertidos|rotaci[oó]n/i;
const UPSET=new Set(['PULL_UP','BENCH_PRESS','SHOULDER_PRESS','ROW','CURL','FLYE','TRICEPS_EXTENSION','PUSH_UP','LATERAL_RAISE','CHEST_FLY']),CORESET=new Set(['CORE','CRUNCH','PLANK','SIT_UP','TOTAL_BODY']);
const QUAL=/pista|control|series|test|afine|espec[ií]fico|1000|300|600|60 m|velocidad/i,SAUNA=/sauna/i;
function context(date,garminId,{activities=[],sessions=[],sets=[],days=[],loads=null}){
 const id=Number(garminId),f={},prev1=addDays(date,-1),prev=[prev1,addDays(date,-2)],nm=a=>(a.name??'')+' '+(a.type??'');
 const train=a=>!/meditation|walking|hiking|boating|snorkel/i.test(a.type??'')&&!SAUNA.test(nm(a));
 const exNames=ds=>sessions.filter(s=>ds.includes(s.date)).flatMap(s=>(s.blocks??[]).flatMap(b=>(b.exercises??[]).map(e=>e.name??'')));
 const setsIn=ds=>sets.filter(x=>ds.includes(x.date)).map(x=>x.exercise);
 const me=activities.find(a=>Number(a.id)===id),before=a=>me?.time&&a.time?a.time<me.time:Number(a.id)<id;
 f.double=valid(id)?activities.some(a=>a.date===date&&Number(a.id)!==id&&before(a)&&train(a)):null;
 f.legs=exNames(prev).some(n=>LEG.test(n))||setsIn(prev).some(x=>LEGSET.has(x));
 f.upper=exNames(prev).some(n=>UPPER.test(n))||setsIn(prev).some(x=>UPSET.has(x));
 f.core=exNames(prev).some(n=>CORE.test(n))||setsIn(prev).some(x=>CORESET.has(x));
 const y=activities.filter(a=>a.date===prev1&&train(a));
 f.quality=y.some(a=>/track_running/.test(a.type??'')||QUAL.test(a.name??''))||sessions.some(s=>s.date===prev1&&s.status==='completed'&&QUAL.test(s.name??'')&&!/^(Gimnasio|Cuerda|Sauna|Bici)/.test(s.name??''));
 f.restBefore=!y.length;f.sauna=activities.some(a=>a.date===prev1&&SAUNA.test(a.name??''))||sessions.some(s=>s.date===prev1&&/^Sauna/.test(s.name??''));
 const v={};v.prevMin=y.reduce((t,a)=>t+(valid(a.minutes)?a.minutes:0),0);
 v.load3=activities.filter(a=>train(a)&&a.date<date&&a.date>=addDays(date,-3)).reduce((t,a)=>t+(valid(a.minutes)?a.minutes:0),0);
 const yl=y.filter(a=>valid(a.load));v.prevLoad=yl.length?yl.reduce((t,a)=>t+a.load,0):(y.length?null:0);const te=y.map(a=>a.anaerobicTE).filter(valid);v.prevAnTE=te.length?Math.max(...te):(y.length?null:0);
 const l3=activities.filter(a=>train(a)&&a.date<date&&a.date>=addDays(date,-3));v.load3tl=l3.length&&l3.every(a=>valid(a.load))?l3.reduce((t,a)=>t+a.load,0):(l3.length?null:0);
 v.hour=me?.time?Number(me.time.slice(0,2))+Number(me.time.slice(3,5))/60:null;
 const hrs=y.filter(a=>valid(a.hr)&&valid(a.minutes));v.prevHr=hrs.length?hrs.reduce((t,a)=>t+a.hr*a.minutes,0)/hrs.reduce((t,a)=>t+a.minutes,0):null;
 const lastBefore=activities.filter(a=>train(a)&&a.date<date).map(a=>a.date).sort().at(-1);v.daysSince=lastBefore?diff(lastBefore,date):null;
 const d=days.find(x=>x.date===date),base=k=>{const xs=days.filter(x=>x.date<date&&x.date>=addDays(date,-28)).map(x=>x[k]).filter(valid);return xs.length>=7?xs.reduce((a,b)=>a+b,0)/xs.length:null;};
 const hb=base('hrvNight'),rb=base('restingHeartRate');
 v.hrvDev=valid(d?.hrvNight)&&valid(hb)?(d.hrvNight/hb-1)*100:null;v.rhrDev=valid(d?.restingHeartRate)&&valid(rb)?d.restingHeartRate-rb:null;
 v.sleepH=valid(d?.sleepSeconds)?d.sleepSeconds/3600:null;v.sleepScore=valid(d?.sleepScore)?d.sleepScore:null;v.bbWake=valid(d?.bodyBatteryWake)?d.bodyBatteryWake:null;v.readiness=valid(d?.readiness)?d.readiness:null;
 if(loads){const st=MU().state(loads,date,{includeDay:false}),avg=ms=>{const r=ms.map(m=>st[m]?.ratio).filter(valid);return r.length?r.reduce((a,b)=>a+b,0)/r.length:null;};v.musLegs=avg(['cuadriceps','isquios','gemelos','gluteos']);v.musUpper=avg(['dorsales','pecho','biceps','triceps','hombros']);f.musOver=Object.values(st).some(x=>x.level==='over');}
 f.lowReady=valid(v.readiness)?v.readiness<60:null;f.shortSleep=valid(v.sleepH)?v.sleepH<7:null;f.lowHrv=valid(v.hrvDev)?v.hrvDev<-10:null;
 return {flags:f,vars:v};}
const FLAGS={double:'Doble sesión (otra actividad antes ese día)',legs:'Piernas en las 48 h previas',upper:'Tren superior en las 48 h previas',core:'Core en las 48 h previas',quality:'Calidad de carrera el día anterior',restBefore:'Día anterior de descanso',sauna:'Sauna el día anterior',lowReady:'Disposición Garmin < 60 esa mañana',shortSleep:'Menos de 7 h de sueño',lowHrv:'VFC más de un 10 % por debajo de tu media',afterBlock:'Medido después de otro bloque',musOver:'Algún músculo en sobrecarga ese día'};
const VARS={hrvDev:['VFC frente a tu media de 28 días','%'],rhrDev:['Pulso en reposo frente a tu media','ppm'],sleepH:['Horas de sueño','h'],sleepScore:['Puntuación de sueño',''],bbWake:['Body Battery al despertar',''],readiness:['Disposición Garmin',''],prevMin:['Minutos entrenados el día anterior','min'],prevHr:['FC media del entreno del día anterior','ppm'],prevLoad:['Carga de entrenamiento Garmin el día anterior',''],prevAnTE:['Efecto anaeróbico del día anterior',''],load3tl:['Carga Garmin en los 3 días previos',''],hour:['Hora de la sesión','h'],musLegs:['Fatiga de piernas (aguda/crónica)','×'],musUpper:['Fatiga de tren superior (aguda/crónica)','×'],load3:['Minutos en los 3 días previos','min'],daysSince:['Días desde el último entreno','d']};
function pearson(xs,ys){const n=xs.length,mx=xs.reduce((a,b)=>a+b,0)/n,my=ys.reduce((a,b)=>a+b,0)/n;let a=0,b=0,c=0;for(let i=0;i<n;i++){a+=(xs[i]-mx)*(ys[i]-my);b+=(xs[i]-mx)**2;c+=(ys[i]-my)**2;}return b&&c?a/Math.sqrt(b*c):null;}
function factors(items){// items: {score (1 = tu nivel u objetivo), flags, vars}
 const out=[];
 for(const k of Object.keys(FLAGS)){const yes=items.filter(i=>i.flags[k]===true),no=items.filter(i=>i.flags[k]===false);if(!yes.length&&!no.length)continue;
  const enough=yes.length>=2&&no.length>=2,dlt=enough?(median(yes.map(i=>i.score))-median(no.map(i=>i.score)))*100:null;
  out.push({key:k,kind:'flag',label:FLAGS[k],yes:yes.length,no:no.length,n:yes.length+no.length,delta:dlt,conf:!enough?'Aprendiendo':Math.min(yes.length,no.length)>=6?'Patrón':'Indicio'});}
 for(const k of Object.keys(VARS)){const pts=items.filter(i=>valid(i.vars?.[k]));if(!pts.length)continue;const n=pts.length;
  if(n<4){out.push({key:k,kind:'var',label:VARS[k][0],n,delta:null,conf:'Aprendiendo'});continue;}
  const xs=pts.map(i=>i.vars[k]),cut=median(xs),hi=pts.filter(i=>i.vars[k]>cut),lo=pts.filter(i=>i.vars[k]<=cut);
  const r=pearson(xs,pts.map(i=>i.score)),dlt=hi.length&&lo.length?(median(hi.map(i=>i.score))-median(lo.map(i=>i.score)))*100:null;
  out.push({key:k,kind:'var',label:VARS[k][0],unit:VARS[k][1],n,cut,r,delta:dlt,conf:n>=15&&Math.abs(r??0)>=0.5?'Patrón':'Indicio'});}
 return out;}

// 1b) ¿Acierta? Para cada control (o control estimado) se recalcula la previsión solo con lo anterior y se compara.
function backtest(id,data,opt){const all=evidence(id,data,'9999-12-31',opt),out=[];
 for(const t of all.filter(e=>e.kind==='Control'||e.kind==='Equivalencia')){const prev=all.filter(e=>e.date<t.date);if(!prev.length)continue;
  const est=estimate(id,prev,addDays(t.date,-1));if(!est)continue;out.push({test:id,date:t.date,kind:t.kind,pred:est.value,actual:t.value,err:t.value/est.value-1});}
 return out;}
// Aprendizaje de pesos: elige el peso de las series cortas que mejor habría acertado tus controles pasados (mín. 3 comprobaciones).
function learnWeights(data){const cand=[0,0.1,0.2,0.4],score=w=>{const bt=['pull','bench'].flatMap(id=>backtest(id,data,{seriesW:w}));return bt.length?{w,n:bt.length,mae:bt.reduce((a,b)=>a+Math.abs(b.err),0)/bt.length}:null;};
 const res=cand.map(score).filter(Boolean);if(!res.length||res[0].n<3)return {seriesW:0.2,learned:false,n:res[0]?.n??0,table:res};
 const best=[...res].sort((a,b)=>a.mae-b.mae)[0];return {seriesW:best.w,learned:true,n:best.n,table:res};}
// Corrección de sesgo por prueba: si tus controles salen sistemáticamente por encima o por debajo de lo previsto (mín. 2), se corrige con prudencia.
function bias(bt){if(bt.length<2)return 0;const b=median(bt.map(x=>x.err));return b*bt.length/(bt.length+2);}

// 4b) Análisis conjunto (regresión ridge sobre todas las variables a la vez). Se activa con ≥ 20 sesiones medidas.
const RIDGE_MIN=20;
function solve(A,b){const n=b.length,M=A.map((r,i)=>[...r,b[i]]);for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;[M[c],M[p]]=[M[p],M[c]];const d=M[c][c];if(Math.abs(d)<1e-12)return null;for(let k=c;k<=n;k++)M[c][k]/=d;for(let r=0;r<n;r++)if(r!==c){const f=M[r][c];for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k];}}return M.map(r=>r[n]);}
function ridge(items,lambda=1){const n=items.length;if(n<RIDGE_MIN)return {active:false,n,need:RIDGE_MIN};
 const keys=[...Object.keys(VARS).map(k=>['vars',k]),...Object.keys(FLAGS).map(k=>['flags',k])];
 const cols=keys.map(([g,k])=>{const raw=items.map(i=>{const v=i[g]?.[k];return typeof v==='boolean'?(v?1:0):valid(v)?v:null;});const ok=raw.filter(valid);
  if(ok.length<n*0.6)return null;const m=ok.reduce((a,b)=>a+b,0)/ok.length,sd=Math.sqrt(ok.reduce((a,b)=>a+(b-m)**2,0)/ok.length);if(!sd)return null;return {g,k,m,sd,z:raw.map(v=>valid(v)?(v-m)/sd:0)};}).filter(Boolean);
 if(!cols.length)return {active:false,n,need:RIDGE_MIN};
 const y=items.map(i=>i.score),my=y.reduce((a,b)=>a+b,0)/n,yc=y.map(v=>v-my),p=cols.length;
 const A=[...Array(p)].map((_,i)=>[...Array(p)].map((_,j)=>cols[i].z.reduce((s,v,r)=>s+v*cols[j].z[r],0)+(i===j?lambda*n:0)));
 const b=cols.map(c=>c.z.reduce((s,v,r)=>s+v*yc[r],0)),beta=solve(A,b);if(!beta)return {active:false,n,need:RIDGE_MIN};
 const fit=y.map((_,r)=>my+cols.reduce((s,c,i)=>s+beta[i]*c.z[r],0)),ss=yc.reduce((a,v)=>a+v*v,0),r2=ss?1-y.reduce((a,v,r)=>a+(v-fit[r])**2,0)/ss:0;
 return {active:true,n,r2,effects:cols.map((c,i)=>({key:c.k,kind:c.g==='flags'?'flag':'var',label:c.g==='flags'?FLAGS[c.k]:VARS[c.k][0],delta:beta[i]*100,perSd:c.sd})).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))};}

// 6) Modelo completo.
function model(base,state,now){
 const sessions=(state.sessions??[]).filter(s=>s.status==='completed'),curves=learnCurves(sessions),exam=state.examDate??'2027-01-15';
 const loads=MU().dailyLoads({sessions,activities:base.sessions??[],sets:base.sets??[]}),muscles=MU().state(loads,now);
 const ctxData={activities:base.sessions??[],sessions,sets:base.sets??[],days:base.wellness?.days??[],loads};
 const tests={},strengthItems=[];
 const data={controls:state.controls??[],sessions,curves,laps:base.laps??[]},W=learnWeights(data),checks=[];
 for(const id of ORDER){const ev=evidence(id,data,now,W),bt=backtest(id,data,W),est=estimate(id,ev,now),bs=bias(bt);checks.push(...bt);
  if(est&&bs){const k=1+bs;est.raw=est.value;est.value*=k;est.lo*=k;est.hi*=k;est.bias=bs;}
  const proj=project(id,est,now,exam);
  tests[id]={id,...T[id],ev,est,proj,now:est?nota(id,est.value):null,exam:proj?nota(id,proj.value):null};
  if(est)for(const e of ev)if(e.kind==='Serie'){const c=context(e.date,e.sessionId,ctxData);strengthItems.push({test:id,date:e.date,score:e.value/est.value,flags:{...c.flags,afterBlock:!!e.afterBlock},vars:c.vars});}}
 const runs=runReps({laps:base.laps??[],sessions,controls:state.controls??[]},now);
 const runItems=runs.map(r=>{const c=context(r.date,r.garminId,ctxData);return {date:r.date,score:r.compliance,flags:c.flags,vars:c.vars};});
 const allItems=[...runItems,...strengthItems];
 return {now,exam,curves,tests,runs,muscles,weights:W,checks:checks.sort((a,b)=>a.date.localeCompare(b.date)),ridge:ridge(allItems),ropeFactor:learnRopeFactor(state.controls??[]),speedCal:learnSpeedCal(state.controls??[],base.laps??[],now),factors:{all:factors([...runItems,...strengthItems]),run:factors(runItems),strength:factors(strengthItems)},counts:{runs:runs.length,strength:strengthItems.length}};}

const api={backtest,learnWeights,bias,ridge,solve,learnSpeedCal,learnRopeFactor,T,ORDER,points,nota,learnCurves,curveAt,toThirty,evidence,estimate,project,runReps,context,factors,model};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}

// 7) Vista.
let ctx;const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n1=(x,d=1)=>valid(x)?x.toLocaleString('es-ES',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const mmss=s=>{if(!valid(s))return'—';const m=Math.floor(s/60),r=s-m*60;return m+':'+(r<10?'0':'')+r.toFixed(1).replace('.',',');};
const fmt=(id,x)=>id==='endurance'?mmss(x):T[id].unit==='s'?n1(x,2)+' s':n1(x,1)+' '+T[id].unit;
const day=d=>new Date(d+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short'});
function status(t){const e=t.est,p=t.proj;if(!e)return['Sin datos','none'];if(better(t.id,e.value,t.max)||e.value===t.max)return['Ya en el 10','good'];
 if(p?.onTrack===true)return['Al ritmo necesario','good'];if(p?.onTrack===false)return['Por debajo del ritmo necesario','watch'];if(valid(e.slope))return['Tendencia solo de series: indicio','none'];return['Sin tendencia medible','none'];}
function card(t){const[s,cls]=status(t),e=t.est,p=t.proj;
 const unitW=t.id==='endurance'?' s/sem':' '+t.unit+'/sem';
 return `<article class="insight-card ${cls}"><span class="metric-label">${esc(t.name)}</span><strong>${e?n1(Math.min(t.now,10.0),1)+'<small>/10</small>':'—'}</strong>
 <small>Hoy: ${e?fmt(t.id,e.value):'—'}${e?` (${fmt(t.id,e.lo)}–${fmt(t.id,e.hi)})`:''} · Para el 10: ${fmt(t.id,t.max)}</small>
 <small>${e?`Te falta ${t.id==='endurance'?n1(Math.abs(e.value-t.max),0)+' s':fmt(t.id,Math.abs(t.max-e.value))} · necesitas ${n1(Math.abs(p.need),t.id==='endurance'?1:2)}${unitW}`:''}</small>
 <small>${e?(valid(e.slope)?`Tendencia medida: ${e.slope>0?'+':''}${n1(e.slope,t.id==='endurance'?1:2)}${unitW}`:'Tendencia: faltan evidencias en el tiempo'):''}</small>
 <small class="insight-note">${esc(s)}${e?` · ${e.n} evidencia(s): ${e.kinds.join(', ').toLowerCase()}`:''}</small></article>`;}
function factorText(f){const v=f.kind==='var';
 if(f.delta===null)return v?`${f.n} sesión(es) con dato; necesito al menos 4.`:`${f.yes??0} con esto y ${f.no??0} sin; necesito al menos 2 y 2.`;
 const dir=f.delta>=0?'mejor':'peor',mag=n1(Math.abs(f.delta),1)+' %';
 return v?`Por encima de ${n1(f.cut,f.unit==='h'?1:0)}${f.unit?' '+f.unit:''} rindes un ${mag} ${dir} que por debajo (${f.n} sesiones · r = ${n1(f.r,2)}).`:`Con esto rindes un ${mag} ${dir} (${f.yes} con · ${f.no} sin).`;}
function factorList(fs){const known=fs.filter(f=>f.delta!==null).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)),open=fs.filter(f=>f.delta===null);
 const row=f=>{const good=f.kind==='var'?null:f.delta>=0;const badge=f.delta===null?['Aprendiendo','']:f.kind==='var'?[f.delta>=0?'Más alto, mejor':'Más alto, peor',f.delta>=0?'green':'']:[good?'Te ayuda':'Te penaliza',good?'green':''];
  return `<div class="proposal"><span class="badge ${badge[1]}">${badge[0]}</span><div><strong>${esc(f.label)}</strong><p>${esc(factorText(f))}</p>${f.delta!==null?`<p class="subtle">${esc(f.conf)}</p>`:''}</div></div>`;};
 return (known.length?known.map(row).join(''):'<p class="subtle">Todavía no hay suficientes sesiones medidas para comparar.</p>')+(open.length?`<p class="subtle" style="margin-top:12px">Aprendiendo (faltan datos): ${open.map(f=>esc(f.label)+' ('+f.n+')').join(' · ')}.</p>`:'');}
// Vista resumida: lo visual delante; el detalle, plegado.
const SHORT={double:'Doble sesión ese día',legs:'Piernas en las 48 h previas',upper:'Tren superior en las 48 h previas',core:'Core en las 48 h previas',quality:'Calidad de carrera el día antes',restBefore:'Descanso el día antes',sauna:'Sauna el día antes',lowReady:'Disposición baja (< 60)',shortSleep:'Dormir menos de 7 h',lowHrv:'VFC baja',afterBlock:'Medir tras otro bloque',hrvDev:'VFC alta',rhrDev:'Pulso en reposo alto',sleepH:'Dormir más',sleepScore:'Mejor sueño',bbWake:'Más Body Battery',readiness:'Más disposición',prevMin:'Más minutos el día antes',prevHr:'Más intensidad el día antes',prevLoad:'Más carga el día antes',prevAnTE:'Día antes más anaeróbico',load3tl:'Más carga en 3 días (Garmin)',hour:'Entrenar más tarde',musLegs:'Piernas más cargadas',musUpper:'Tren superior más cargado',musOver:'Músculo en sobrecarga',load3:'Más carga en 3 días',daysSince:'Más días sin entrenar'};
function bar(t){const e=t.est;if(!e)return `<div class="k-row"><span class="k-name">${esc(t.name)}</span><div class="k-track"></div><span class="k-score">—</span></div>`;
 const v=Math.max(5,Math.min(10,t.now)),pct=(v-5)/5*100,[st,cls]=status(t),col=v>=9.5?'#3f8a5f':v>=8?'#7fae5f':v>=6.5?'#d6a35f':'#c9714f';
 return `<div class="k-row"><span class="k-name">${esc(t.name)}<small>${fmt(t.id,e.value)} → ${fmt(t.id,t.max)}</small></span><div class="k-track"><i style="width:${pct}%;background:${col}"></i><b style="left:100%"></b></div><span class="k-score">${n1(Math.min(t.now,10),1)}</span><span class="k-dot ${cls}" title="${esc(st)}"></span></div>`;}
function checksCard(m){const cs=m.checks.slice(-4).reverse(),W=m.weights;
 const row=c=>{const t=T[c.test],up=t.max>t.min?c.err>0:c.err<0,good=up||Math.abs(c.err)<=0.03;return `<div class="k-check"><span>${esc(t.name)} · ${day(c.date)}</span><span>Preveía <b>${fmt(c.test,c.pred)}</b></span><span>Hiciste <b>${fmt(c.test,c.actual)}</b></span><span class="k-err ${good?'good':''}">${n1(Math.abs(c.err)*100,1)} % ${up?'mejor':'peor'}</span></div>`;};
 return `<section class="panel"><h2>¿Acierta Sensei?</h2><p class="subtle">Cada vez que haces un control, compara lo que preveía con lo que hiciste y se corrige.</p>
 ${cs.length?`<div class="k-checks">${cs.map(row).join('')}</div>`:'<p class="subtle">Aún no hay controles con datos previos con los que comparar.</p>'}
 <p class="subtle">${W.learned?`Peso aprendido para las series cortas: ${n1(W.seriesW,1)} (el que mejor acertó en ${W.n} comprobaciones).`:`Peso de las series cortas: ${n1(W.seriesW,1)} por defecto; se aprende con 3 comprobaciones (llevas ${W.n}).`}</p></section>`;}
function visual(m){const ts=ORDER.map(id=>m.tests[id]).filter(t=>t.est),avg=ts.length?ts.reduce((a,t)=>a+Math.min(t.now,10),0)/ts.length:null;
 const weakest=[...ts].sort((a,b)=>a.now-b.now).slice(0,2);
 const R=m.ridge,fs=(R.active?R.effects.filter(f=>Math.abs(f.delta)>=1).map(f=>({...f,conf:'Patrón'})):m.factors.all).filter(f=>f.delta!==null&&Math.abs(f.delta)>=(R.active?1:2)),help=fs.filter(f=>f.delta>0).sort((a,b)=>b.delta-a.delta).slice(0,3),hurt=fs.filter(f=>f.delta<0).sort((a,b)=>a.delta-b.delta).slice(0,3);
 const chip=(f,good)=>`<span class="k-chip ${good?'good':'bad'}">${good?'▲':'▼'} ${esc(SHORT[f.key]??f.label)} <small>${n1(Math.abs(f.delta),0)} %${f.conf==='Patrón'?'':' · indicio'}</small></span>`;
 const total=m.counts.runs+m.counts.strength,e=m.tests.endurance;
 const runDots=m.runs.slice(-8).map(r=>{const c=r.compliance,col=c>=0.995?'#3f8a5f':c>=0.97?'#d6a35f':'#c9714f';return `<span class="k-run" style="background:${col}" title="${day(r.date)} · ${n1(c*100,0)} % del ritmo"><b>${day(r.date)}</b>${n1(c*100,0)} %</span>`;}).join('');
 return `<div class="section-head"><div><h1>Sensei te conoce</h1><p>Tu camino al 10 en las seis pruebas.</p></div></div>
 <section class="panel k-hero"><div class="k-avg"><strong>${avg?n1(avg,1):'—'}</strong><span>nota media de hoy</span><small>Meta: 10</small></div>
 <div class="k-bars">${ORDER.map(id=>bar(m.tests[id])).join('')}<div class="k-scale"><span></span><div><span>5</span><span>7,5</span><span>10</span></div></div></div></section>
 <div class="k-grid">
 <section class="panel"><h2>Dónde está tu nota</h2><p class="k-big">${weakest.map(t=>`<b>${esc(t.name)}</b> (${n1(t.now,1)})`).join(' y ')}</p><p class="subtle">Son las pruebas con más margen: cada mejora ahí sube más tu media.</p>
 ${e.est?`<div class="k-1500"><div><span>Tu 1500</span><strong>${mmss(e.est.value)}</strong></div><div class="k-arrow">→</div><div><span>Para el 10</span><strong>4:37,0</strong></div><div><span>Te falta</span><strong>${n1(e.est.value-277,0)} s</strong></div></div>`:''}</section>
 <section class="panel"><h2>Qué te sienta bien y qué no</h2>${help.length||hurt.length?`<div class="k-chips">${help.map(f=>chip(f,true)).join('')}${hurt.map(f=>chip(f,false)).join('')}</div>`:'<p class="subtle">Aún aprendiendo.</p>'}
 <p class="subtle">${R.active?`Análisis conjunto de ${R.n} sesiones (todas las variables a la vez; explica el ${n1(R.r2*100,0)} % de tus diferencias).`:`${total} sesiones medidas: cada variable por separado. El análisis conjunto, que separa causas mezcladas, se activa con ${R.need} sesiones.`}</p></section></div>
 ${checksCard(m)}
 <section class="panel"><h2>Estado de tus músculos</h2>${MU().render(m.muscles)}</section>
 ${runDots?`<section class="panel"><h2>Tus series de pista</h2><p class="subtle">Qué parte del ritmo marcado conseguiste: verde ≥ 100 %, ámbar ≥ 97 %, rojo por debajo.</p><div class="k-runs">${runDots}</div></section>`:''}`;}
function render(){const host=$('view-conoce');if(!host||!ctx)return;const now=ctx.today(),m=ctx.model?.()??model(ctx.base,ctx.get(),now),e=m.tests.endurance;
 const cv=k=>{const c=m.curves[k];if(!c)return null;const p10=curveAt(c,10),p30=curveAt(c,30);return `${T[k].name}: en los primeros 10 s haces el ${n1(p10/p30*100,0)} % de tus repeticiones de 30 s (parciales del ${day(c.date)}).`;};
 const comp=median(m.runs.map(r=>r.compliance)),vs=median(m.runs.map(r=>r.vs1500).filter(valid));
 const learned=[cv('pull'),cv('bench'),m.runs.length?`Series de carrera: cumples de media el ${n1(comp*100,0)} % del ritmo marcado (${m.runs.length} sesión(es) con objetivo).`:null,valid(vs)?`Tus repeticiones de pista van de media un ${n1((vs-1)*100,0)} % ${vs>1?'más lentas':'más rápidas'} que el ritmo de tu último 1500.`:null,`Cuerda: de 4 m sentado a 6 m multiplicas por ${n1(m.ropeFactor.factor,2)} (${m.ropeFactor.n?'de tus '+m.ropeFactor.n+' equivalencias':'valor inicial'}).`,'60 m: aprende de tus controles y de los 60 m que cronometres en entrenamiento (anótalos como ejercicio «60 m» con el tiempo en el resultado); los tramos de GPS no cuentan.',...ORDER.filter(id=>m.tests[id].est?.bias).map(id=>`${T[id].name}: tus controles salen de media un ${n1(m.tests[id].est.bias*100,1)} % ${m.tests[id].est.bias>0?'por encima':'por debajo'} de lo previsto; se corrige con prudencia.`),`Evidencias usadas: ${ORDER.map(id=>T[id].name+' '+m.tests[id].ev.length).join(' · ')}.`].filter(Boolean);
 const runRows=m.runs.slice(-6).reverse().map(r=>`<tr><td>${day(r.date)}</td><td>${esc(r.name)}</td><td>${r.onTarget}/${r.n}</td><td>${n1(r.compliance*100,0)} %</td><td>${valid(r.drift)?(r.drift>0?'+':'')+n1(r.drift*100,1)+' %':'—'}</td><td>${valid(r.vs1500)?(r.vs1500>1?'+':'')+n1((r.vs1500-1)*100,0)+' %':'—'}</td><td>${valid(r.hr)?n1(r.hr,0)+' ppm':'—'}</td></tr>`).join('');
 const detail=`<section class="panel"><div class="insight-grid">${ORDER.map(id=>card(m.tests[id])).join('')}</div>
 <p class="hint">Nota = puntos × 10/6 con P = 3 + 3·(X − mín)/(máx − mín). Nivel de hoy: media ponderada de tus evidencias (control 1 · control estimado 0,6 · serie corta 0,2), con más peso a lo reciente. «Necesitas» es lo que tendrías que mejorar cada semana hasta el ${day(m.exam)} para llegar al 10.</p></section>
 <section class="panel"><h2>Fondo 1500 m: dónde estás y qué pide el 10</h2><p>Hoy: ${e.est?mmss(e.est.value)+' ('+mmss(e.est.value/1.5)+'/km)':'sin control'}. Para el 10: 4:37,0 (3:04,7/km · 400 m en 73,9 s). ${e.est?`Te faltan ${n1(e.est.value-277,0)} s, un ${n1((e.est.value/277-1)*100,0)} % de velocidad.`:''} Las series de entrenamiento no fijan tu nivel (van a un ritmo marcado, no al máximo): sirven para ver si cumples y cuánto te cuesta.</p>
 ${runRows?`<table class="data-table"><thead><tr><th>Día</th><th>Sesión</th><th>En ritmo</th><th>Cumplimiento</th><th>Caída 1.ª→última</th><th>Frente a tu 1500</th><th>FC media series</th></tr></thead><tbody>${runRows}</tbody></table>`:'<p class="subtle">Aún no hay series con objetivo y vueltas de Garmin.</p>'}</section>
 <section class="panel"><h2>Qué mejora y qué empeora tu rendimiento</h2><p class="hint">Compara tus propias sesiones medidas (${m.counts.runs} de carrera: cumplimiento del ritmo; ${m.counts.strength} de dominadas y banca: serie frente a tu nivel) según VFC, pulso en reposo, sueño, Body Battery, disposición, carga e intensidad del día anterior, días de descanso, doble sesión, partes del cuerpo trabajadas en las 48 h previas, sauna y orden dentro de la sesión. «Indicio» mientras haya pocos datos: puede ser casualidad, aunque salga al revés de lo esperable. «Patrón» solo cuando se repite (≥ 15 sesiones y |r| ≥ 0,5, o ≥ 6 con y 6 sin).</p>
 <h3>Todas las sesiones</h3><div class="proposal-list">${factorList(m.factors.all)}</div>
 <details><summary>Ver por separado: carrera · dominadas y banca</summary><h3>Carrera</h3><div class="proposal-list">${factorList(m.factors.run)}</div><h3>Dominadas y banca</h3><div class="proposal-list">${factorList(m.factors.strength)}</div></details>
 <h3>Mientras aprende: reglas generales</h3><div class="proposal-list">
 <div class="proposal"><span class="badge">Regla general</span><div><strong>Lo máximo, al principio</strong><p>Dominadas, banca o series rápidas antes de circuitos o carrera: así la medida refleja tu nivel.</p></div></div>
 <div class="proposal"><span class="badge">Regla general</span><div><strong>Piernas lejos de la pista</strong><p>Evita trabajo de piernas pesado o pliométrico en las 48 h antes de series o controles.</p></div></div>
 <div class="proposal"><span class="badge">Regla general</span><div><strong>Doble sesión: calidad primero</strong><p>Si haces dos sesiones, la de calidad primero o separadas al menos 6 h.</p></div></div></div></section>
 <section class="panel"><h2>Lo que he aprendido de ti</h2><ul>${learned.map(l=>`<li>${esc(l)}</li>`).join('')}</ul><p class="hint">No supone mejoras que no hayas demostrado: la previsión solo usa tendencias medidas, a la mitad, y un control real manda sobre todo lo demás.</p></section>`;
 host.innerHTML=visual(m)+`<details class="conoce-more"><summary>Ver todos los datos y cómo se calcula</summary>${detail}</details>`;}
g.SeinseiConoce={...api,init(c){ctx=c;render();},refresh:render};
})(globalThis);
