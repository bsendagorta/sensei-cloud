// Copia de Muscles.js de Sensei 2.5 (Mac): mismo modelo de fatiga por músculo. Expone globalThis.SenseiMuscles.
(function(g){'use strict';
// Estado de los músculos: carga por grupo muscular a partir de lo que entrenas (ejercicios anotados, series de Garmin,
// minutos de carrera y bici). Fatiga aguda (media exponencial de 3 días) frente a la crónica (21 días), como en el
// modelo de Banister. Aguda/crónica > 1,3 = cargado; > 1,6 = sobrecarga; 3 días seguidos de trabajo principal = aviso.
const MUSCLES={pecho:'Pecho',hombros:'Hombros',biceps:'Bíceps',triceps:'Tríceps',antebrazos:'Antebrazos',abdomen:'Abdomen',oblicuos:'Oblicuos',trapecio:'Trapecio',dorsales:'Dorsales',lumbares:'Lumbares',gluteos:'Glúteos',cuadriceps:'Cuádriceps',isquios:'Isquiotibiales',gemelos:'Gemelos'};
// [patrón, principales, secundarios]
const RULES=[
 [/muscle up/i,['dorsales','biceps','pecho'],['triceps','antebrazos','abdomen']],
 [/dominad|jal[oó]n|pull.?up/i,['dorsales','biceps'],['antebrazos','trapecio','abdomen']],
 [/subida de cuerda|lanzada|molino|isom[eé]trico en cuerda|cuerda/i,['dorsales','biceps','antebrazos'],['hombros','abdomen']],
 [/media cargada|cargada|clean/i,['cuadriceps','gluteos','trapecio'],['isquios','hombros','lumbares']],
 [/push press|press de hombro|press militar/i,['hombros','triceps'],['cuadriceps','gluteos']],
 [/press de banca|banca|fondos|flexiones|push.?up|aperturas/i,['pecho','triceps'],['hombros']],
 [/peso muerto|rdl/i,['isquios','gluteos','lumbares'],['antebrazos','trapecio']],
 [/n[oó]rdicos invertidos/i,['cuadriceps'],['abdomen']],
 [/n[oó]rdico/i,['isquios'],['gluteos']],
 [/cossack|sentadilla|zancada|alternas|sun jog|deslizador|step|squat|lunge/i,['cuadriceps','gluteos'],['isquios','gemelos']],
 [/wall ?balls?/i,['cuadriceps','gluteos','hombros'],['triceps','abdomen']],
 [/salto|pliom|skipping|cajón/i,['cuadriceps','gemelos'],['gluteos']],
 [/hip thrust|puente de gl/i,['gluteos'],['isquios']],
 [/rotaci[oó]n|oblicu|russian/i,['oblicuos'],['abdomen']],
 [/abdominal|plancha|rueda|rodillo|toes to bar|abs|crunch|gusanos|core/i,['abdomen'],['oblicuos','hombros']],
 [/lumbares|hiperextensi/i,['lumbares'],['gluteos']],
 [/21 con barra z|curl|barra z/i,['biceps'],['antebrazos']],
 [/elevaciones laterales|skin the cat/i,['hombros'],['dorsales','abdomen']],
 [/tr[ií]ceps/i,['triceps'],[]],
 [/remo/i,['dorsales','trapecio'],['biceps']],
 [/dislocaciones/i,[],['hombros']]];
const SETS={PULL_UP:'dominadas',BENCH_PRESS:'banca',SHOULDER_PRESS:'push press',ROW:'remo',CURL:'curl',FLYE:'aperturas',TRICEPS_EXTENSION:'tríceps',PUSH_UP:'flexiones',LATERAL_RAISE:'elevaciones laterales',LUNGE:'zancada',SQUAT:'sentadilla',DEADLIFT:'peso muerto',PLYO:'salto',OLYMPIC_LIFT:'cargada',HIP_RAISE:'hip thrust',CORE:'core',CRUNCH:'abdominal',PLANK:'plancha',SIT_UP:'abdominal',TOTAL_BODY:'core'};
const NOLOAD=/^(sauna|ducha|bici|trote|movilidad|andar|calentamiento|progresivos|técnica|salida|vuelta|recordatorio|\d+ m$)/i;
function musclesOf(name){if(!name||NOLOAD.test(name))return null;for(const[re,p,s]of RULES)if(re.test(name))return {p,s};return null;}
const valid=x=>typeof x==='number'&&Number.isFinite(x);
const addDays=(d,n)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10);};
// Carga diaria por músculo (unidades: series equivalentes; 10 min de carrera ≈ 1, ×1,5 si es pista o series).
function dailyLoads({sessions=[],activities=[],sets=[]}){
 const L=new Map(),add=(date,m,v)=>{if(!L.has(date))L.set(date,{});const o=L.get(date);o[m]=(o[m]??0)+v;};
 const linked=new Set(sessions.filter(s=>s.garminId).map(s=>String(s.garminId)));
 for(const s of sessions){if(s.status!=='completed')continue;for(const b of s.blocks??[])for(const e of b.exercises??[]){const mm=musclesOf(e.name);if(!mm)continue;
  const reps=String(e.reps??'').split(',').filter(x=>x.trim()).length,n=Math.max(reps,b.rounds||1);mm.p.forEach(m=>add(s.date,m,n));mm.s.forEach(m=>add(s.date,m,n*0.5));}}
 for(const x of sets){if(linked.has(String(x.id)))continue;const mm=musclesOf(SETS[x.exercise]??'');if(!mm)continue;mm.p.forEach(m=>add(x.date,m,1));mm.s.forEach(m=>add(x.date,m,0.5));}
 for(const a of activities){const t=a.type??'',min=valid(a.minutes)?a.minutes:0;if(!min)continue;
  if(/running/.test(t)){const k=(/track/.test(t)||(a.anaerobicTE??0)>=2||/pista|series|control/i.test(a.name??''))?1.5:1,u=min/10*k;['cuadriceps','isquios','gemelos'].forEach(m=>add(a.date,m,u));add(a.date,'gluteos',u*0.5);}
  else if(/cycling|biking/.test(t)){const u=min/10*0.6;add(a.date,'cuadriceps',u);add(a.date,'gluteos',u*0.5);add(a.date,'gemelos',u*0.5);}
  else if(/swim/.test(t)){const u=min/10;['dorsales','hombros'].forEach(m=>add(a.date,m,u));add(a.date,'triceps',u*0.5);}}
 return L;}
// Estado a una fecha (incluye ese día si includeDay).
function state(loads,date,{includeDay=true}={}){const ka=1-Math.exp(-1/3),kc=1-Math.exp(-1/21),out={};
 const start=[...loads.keys()].sort()[0];if(!start)return out;
 for(const m of Object.keys(MUSCLES)){let atl=0,ctl=0,streak=0,lastDays=[];
  for(let d=start;includeDay?d<=date:d<date;d=addDays(d,1)){const v=loads.get(d)?.[m]??0;atl+=ka*(v-atl);ctl+=kc*(v-ctl);lastDays.push(v);}
  const last3=lastDays.slice(-3),streakHigh=last3.length===3&&last3.every(v=>v>=2);
  const ratio=ctl>0.05?atl/ctl:null,level=ctl<0.05&&atl<0.05?'none':ratio===null?'loaded':ratio>1.6&&atl>=1?'over':ratio>1.3&&atl>=0.7?'loaded':ratio<0.6?'fresh':'normal';
  out[m]={atl,ctl,ratio,level:streakHigh&&level!=='over'?'loaded':level,streak:streakHigh,lastLoad:lastDays.at(-1)??0};}
 return out;}
const LEVEL={none:['Sin trabajo reciente','#26262C'],fresh:['Recuperado','#0F5A45'],normal:['Carga habitual','#34D399'],loaded:['Cargado','#FBBF24'],over:['Sobrecarga','#F87171']};
// Silueta propia (frontal y dorsal). Se dibuja la mitad izquierda y se refleja; una zona por grupo muscular.
const HALF={front:[['hombros','M62 81 C50 84 44 94 43 110 C48 106 54 103 62 101 C68 99 70 90 68 84 C66 82 64 81 62 81Z'],['pecho','M98 83 L76 83 C68 87 66 98 68 108 C72 120 84 125 98 123Z'],['biceps','M47 113 C43 126 42 139 43 151 C48 155 54 150 58 141 C62 130 63 118 62 106 C55 106 50 108 47 113Z'],['antebrazos','M41 160 C36 176 32 193 30 208 C33 213 37 211 40 205 C45 192 50 178 53 164 C50 159 45 157 41 160Z'],['abdomen','M98 128 L85 128 C81 141 81 170 83 190 C86 201 92 207 98 209Z'],['oblicuos','M80 131 C72 139 69 158 69 180 C70 192 74 201 80 206 C79 182 79 154 81 131Z'],['cuadriceps','M66 229 C61 252 61 282 64 304 C67 316 73 320 80 317 C86 308 90 290 92 270 C94 254 93 242 91 231 C83 224 72 224 66 229Z']],
 back:[['trapecio','M98 64 L93 67 C87 74 77 79 67 83 C77 88 86 95 93 106 L98 116Z'],['hombros','M62 81 C50 84 44 94 43 110 C48 106 54 103 62 101 C68 99 70 90 68 84 C66 82 64 81 62 81Z'],['dorsales','M96 122 C90 109 80 99 69 97 C66 112 68 131 74 147 C80 160 88 167 96 171Z'],['triceps','M47 113 C43 126 42 139 43 151 C48 155 54 150 58 141 C62 130 63 118 62 106 C55 106 50 108 47 113Z'],['antebrazos','M41 160 C36 176 32 193 30 208 C33 213 37 211 40 205 C45 192 50 178 53 164 C50 159 45 157 41 160Z'],['lumbares','M96 176 C88 173 81 170 77 171 C77 181 79 191 83 197 C88 198 93 196 96 194Z'],['gluteos','M97 202 C86 197 73 200 67 212 C62 226 64 240 71 247 C80 251 91 249 97 244Z'],['isquios','M68 252 C63 272 63 293 66 312 C70 319 77 319 81 314 C86 298 90 278 92 257 C84 250 75 248 68 252Z'],['gemelos','M65 330 C60 347 60 366 65 383 C69 389 75 387 77 380 C81 366 85 350 85 334 C79 327 71 327 65 330Z']]};
const OUT='M100 14 C88 14 81 22 81 36 C81 47 85 55 90 60 L90 70 C84 74 74 77 64 79 C53 82 47 91 45 103 L41 140 C39 152 35 162 33 172 L27 212 C25 222 23 230 21 236 L13 248 C11 252 12 255 16 257 L25 261 C29 261 31 258 33 254 L38 240 C40 232 42 226 44 218 L52 178 C54 168 56 158 58 150 L63 118 C65 140 65 162 65 186 L65 212 C62 228 60 246 60 266 C60 290 62 310 64 326 C62 342 61 358 62 372 L66 408 C64 416 60 421 58 425 C57 429 62 432 70 432 L85 432 C88 430 88 426 87 420 L86 406 C88 390 90 370 90 352 C90 340 92 330 94 320 C96 300 98 272 100 252';
const MIRROR=' transform="matrix(-1 0 0 1 200 0)"';
function figure(side,st){const body=[``,MIRROR].map(t=>`<path d="${OUT}"${t} fill="#141418" stroke="#2E2E36" stroke-width="1.5" stroke-linejoin="round"/>`).join('');
 return `<figure class="m-fig"><svg viewBox="8 8 184 430" class="m-body" role="img" aria-label="Silueta ${side==='front'?'frontal':'dorsal'}">${body}${HALF[side].map(([m,d])=>{const s=st[m]??{level:'none'},[lab,col]=LEVEL[s.level],tip=`<title>${MUSCLES[m]}: ${lab}${valid(s.ratio)?' · '+s.ratio.toFixed(1).replace('.',',')+'× tu carga habitual':''}</title>`;
  return [``,MIRROR].map(t=>`<path d="${d}"${t} fill="${col}" stroke="#111114" stroke-width="2" stroke-linejoin="round">${tip}</path>`).join('');}).join('')}</svg><figcaption>${side==='front'?'Frente':'Espalda'}</figcaption></figure>`;}
const legend=()=>`<div class="m-legend">${['fresh','normal','loaded','over','none'].map(k=>`<span><i style="background:${LEVEL[k][1]}"></i>${LEVEL[k][0]}</span>`).join('')}</div>`;
function render(st,{compact=false}={}){const alerts=Object.entries(st).filter(([,s])=>s.level==='over'||s.level==='loaded').sort((a,b)=>(b[1].ratio??9)-(a[1].ratio??9));
 const figs=`<div class="m-figs">${figure('front',st)}${figure('back',st)}</div>`;
 if(compact)return `<div class="m-compact">${figs}${legend()}</div>`;
 return `<div class="m-wrap">${figs}<div class="m-side">${legend()}
 ${alerts.length?`<ul class="m-alerts">${alerts.map(([m,s])=>`<li class="${s.level}"><b>${MUSCLES[m]}</b> · ${LEVEL[s.level][0].toLowerCase()}${valid(s.ratio)?` (${s.ratio.toFixed(1).replace('.',',')}× tu carga habitual)`:''}${s.streak?' · 3 días seguidos':''}</li>`).join('')}</ul>`:'<p class="subtle">Ningún grupo muscular por encima de su carga habitual.</p>'}
 <p class="subtle">Carga de cada músculo en los últimos días frente a su media de 3 semanas, a partir de tus ejercicios, series de Garmin y minutos de carrera y bici.</p></div></div>`;}
const api={MUSCLES,musclesOf,dailyLoads,state,render,LEVEL};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else g.SenseiMuscles=api;
})(typeof globalThis!=='undefined'?globalThis:this);
