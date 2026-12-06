/* Domain logic carried over unchanged from the original single-file app. Saved data format is unchanged. */
// [key, label, unit, default target, group, upper limit, limit applies to supplements only]
const NUTRIENTS = [
  ['calories','Calories','kcal',2250,'macro'],
  ['protein','Protein','g',190,'macro'],
  ['carbs','Carbs','g',235,'macro'],
  ['fat','Fat','g',60,'macro'],
  ['sodium','Sodium','mg',2300,'Macrominerals & Electrolytes',2300],
  ['potassium','Potassium','mg',3400,'Macrominerals & Electrolytes'],
  ['calcium','Calcium','mg',1000,'Macrominerals & Electrolytes',2500],
  ['magnesium','Magnesium','mg',420,'Macrominerals & Electrolytes',350,true],
  ['iron','Iron','mg',8,'Trace Minerals',45],
  ['zinc','Zinc','mg',11,'Trace Minerals',40],
  ['copper','Copper','mg',0.9,'Trace Minerals',10],
  ['selenium','Selenium','mcg',55,'Trace Minerals',400],
  ['manganese','Manganese','mg',2.3,'Trace Minerals',11],
  ['vitA','Vitamin A','mcg',900,'Fat-Soluble Vitamins',3000,true],
  ['vitD','Vitamin D','mcg',20,'Fat-Soluble Vitamins',100],
  ['vitE','Vitamin E','mg',15,'Fat-Soluble Vitamins',1000,true],
  ['vitK','Vitamin K','mcg',120,'Fat-Soluble Vitamins'],
  ['vitC','Vitamin C','mg',90,'Water-Soluble B-Complex & C',2000],
  ['b1','B1 Thiamine','mg',1.2,'Water-Soluble B-Complex & C'],
  ['b2','B2 Riboflavin','mg',1.3,'Water-Soluble B-Complex & C'],
  ['b3','B3 Niacin','mg',16,'Water-Soluble B-Complex & C',35,true],
  ['b5','B5 Pantothenic','mg',5,'Water-Soluble B-Complex & C'],
  ['b6','B6','mg',1.3,'Water-Soluble B-Complex & C',100],
  ['b7','B7 Biotin','mcg',30,'Water-Soluble B-Complex & C'],
  ['b9','B9 Folate','mcg',400,'Water-Soluble B-Complex & C',1000,true],
  ['b12','B12','mcg',2.4,'Water-Soluble B-Complex & C'],
  ['omega3','Omega-3 EPA+DHA','mg',500,'Fatty Acids & Fiber',5000,true],
  ['fiber','Fiber','g',38,'Fatty Acids & Fiber'],
].map(([key,label,unit,def,group,ul,suppOnly])=>({key,label,unit,def,group,ul,suppOnly}));
const NKEYS = NUTRIENTS.map(n=>n.key);
const MACROS = NUTRIENTS.filter(n=>n.group==='macro');
const MICROS = NUTRIENTS.filter(n=>n.group!=='macro');
const MICRO_GROUPS = [...new Set(MICROS.map(n=>n.group))];
const SLOTS = ['Breakfast','Lunch','Dinner','Snacks'];
const TIMINGS = ['Morning','Pre-Workout','Intra/Post-Workout','Evening/Bedtime'];
const MODALITIES = {'Incline Treadmill Walk':6,'Running':9.8,'Cycling':7,'StairMaster':8.8,'Rowing':7,'HIIT':8,'Sports':7,'Other':5};
const OZ = 29.5735;

const EX_RAW = {
  Chest:'Barbell Bench Press|Incline Barbell Press|Dumbbell Bench Press|Incline Dumbbell Press|Machine Chest Press|Weighted Dip|Cable Fly|Pec Deck|Push-Up',
  Back:'Deadlift|Barbell Row|Pendlay Row|Dumbbell Row|Chest-Supported Row|Seated Cable Row|Lat Pulldown|Pull-Up|Chin-Up|Straight-Arm Pulldown|T-Bar Row',
  Shoulders:'Overhead Press|Seated Dumbbell Press|Machine Shoulder Press|Dumbbell Lateral Raise|Cable Lateral Raise|Rear Delt Fly|Face Pull|Barbell Shrug',
  Biceps:'Barbell Curl|Dumbbell Curl|Incline Dumbbell Curl|Hammer Curl|Preacher Curl|Cable Curl',
  Triceps:'Close-Grip Bench Press|Triceps Pushdown|Overhead Triceps Extension|Skull Crusher',
  Quads:'Back Squat|Front Squat|Hack Squat|Leg Press|Bulgarian Split Squat|Walking Lunge|Leg Extension',
  'Hamstrings & Glutes':'Romanian Deadlift|Hip Thrust|Lying Leg Curl|Seated Leg Curl|Good Morning|Glute Bridge|Back Extension',
  Calves:'Standing Calf Raise|Seated Calf Raise',
  Core:'Hanging Leg Raise|Cable Crunch|Ab Wheel Rollout|Plank'
};
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g,'-');
const EXERCISES = Object.entries(EX_RAW).flatMap(([muscle,v])=>v.split('|').map(name=>({id:slug(name),name,muscle})));

const rt = (id,name,list)=>({id,name,exercises:list.map(([n,sets,reps])=>({exId:slug(n),sets,reps}))});
const SAMPLE_ROUTINES = [
  rt('ua','Upper A',[['Barbell Bench Press',4,'5-8'],['Barbell Row',4,'6-8'],['Seated Dumbbell Press',3,'8-10'],['Lat Pulldown',3,'8-12'],['Dumbbell Curl',3,'10-12'],['Triceps Pushdown',3,'10-12']]),
  rt('la','Lower A',[['Back Squat',4,'5-8'],['Romanian Deadlift',3,'8-10'],['Leg Press',3,'10-12'],['Lying Leg Curl',3,'10-12'],['Standing Calf Raise',4,'10-15'],['Hanging Leg Raise',3,'10-15']]),
  rt('ub','Upper B',[['Overhead Press',4,'5-8'],['Pull-Up',4,'6-10'],['Incline Dumbbell Press',3,'8-10'],['Seated Cable Row',3,'8-12'],['Dumbbell Lateral Raise',3,'12-15'],['Hammer Curl',3,'10-12'],['Skull Crusher',3,'10-12']]),
  rt('lb','Lower B',[['Deadlift',3,'3-6'],['Front Squat',3,'6-8'],['Bulgarian Split Squat',3,'8-12'],['Leg Extension',3,'12-15'],['Seated Leg Curl',3,'10-12'],['Seated Calf Raise',4,'12-15'],['Cable Crunch',3,'10-15']]),
];

/* ================= HELPERS ================= */
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const num = v => { const n = parseFloat(String(v??'').replace(',','.')); return Number.isFinite(n) ? n : 0; };
const pos = v => Math.max(0,num(v));
const round = (v,d=0) => { const p=10**d; return Math.round(num(v)*p)/p; };
const fmt = v => { const a=Math.abs(num(v)); return round(v, a>=100?0:a>=10?1:2).toLocaleString(); };
const pad = n => String(n).padStart(2,'0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;   // local time, never UTC
const today = () => dstr(new Date());
const parseD = s => { const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d,12); };
const addDays = (s,n) => { const d=parseD(s); d.setDate(d.getDate()+n); return dstr(d); };
const lastN = (end,n) => Array.from({length:n},(_,i)=>addDays(end,i-n+1));
const short = s => parseD(s).toLocaleDateString(undefined,{month:'numeric',day:'numeric'});
const nice = s => s===today()?'Today':s===addDays(today(),-1)?'Yesterday':parseD(s).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
const validDate = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
const clone = o => typeof structuredClone==='function' ? structuredClone(o) : JSON.parse(JSON.stringify(o));
const isObj = o => o && typeof o==='object' && !Array.isArray(o);
const arr = a => Array.isArray(a) ? a.filter(isObj) : [];

const cleanN = n => { const o={}; NKEYS.forEach(k=>{ const v=pos(n&&n[k]); if(v) o[k]=v; }); return o; };
const scaleN = (n,f) => { const o={}; for(const k in (n||{})) o[k]=num(n[k])*f; return o; };
const addN = (a,b) => { for(const k in (b||{})) a[k]=(a[k]||0)+num(b[k]); return a; };
const entryN = e => scaleN(e.per, num(e.amount));

const emptyDay = () => ({water:[],sleep:{bed:'',wake:'',quality:0},steps:'',activeOverride:'',supps:{},food:[]});
const getDay = (s,d) => s.days[d] || emptyDay();
const ensureDay = (s,d) => (s.days[d] || (s.days[d]=emptyDay()));

const defaultSettings = () => ({
  targets:{...Object.fromEntries(NUTRIENTS.map(n=>[n.key,n.def])), water:100, steps:10000, burn:500, sleep:8},
  waterUnit:'oz', rest:90, apiKey:'', model:'gemini-2.5-flash', defaultWeight:180, restingCal:0, dedupeSteps:true
});
const defaultProfile = () => ({sex:'',age:'',heightIn:'',goals:'',conditions:'',experience:'Intermediate',days:4,minutes:60,equipment:'Full gym',shareScan:true,speak:false});
const defaultState = () => ({version:1,settings:defaultSettings(),days:{},weights:[],workouts:[],cardio:[],routines:clone(SAMPLE_ROUTINES),customExercises:[],foods:[],supplements:[],profile:defaultProfile(),chat:[],bodyScans:[],active:null,restEnd:0,restTotal:0,lastBackup:''});

// Repairs anything loaded from storage or an imported file so bad data can't crash the UI.
function normalize(raw){
  const base = defaultState();
  if(!isObj(raw)) return base;
  const st = isObj(raw.settings)?raw.settings:{};
  const settings = {...base.settings,...st, targets:{...base.settings.targets,...(isObj(st.targets)?st.targets:{})}};
  settings.apiKey = String(settings.apiKey||''); settings.model = String(settings.model||'gemini-2.5-flash');
  const food = e => ({id:String(e.id||uid()),slot:SLOTS.includes(e.slot)?e.slot:'Snacks',name:String(e.name||'Food'),brand:String(e.brand||''),amount:e.amount===undefined?1:pos(e.amount),unit:String(e.unit||'serving'),per:cleanN(e.per)});
  const days = {};
  Object.entries(isObj(raw.days)?raw.days:{}).forEach(([d,v])=>{
    if(!validDate(d)||!isObj(v)) return;
    days[d]={...emptyDay(),...v,water:Array.isArray(v.water)?v.water.map(num):[],sleep:{...emptyDay().sleep,...(isObj(v.sleep)?v.sleep:{})},supps:isObj(v.supps)?v.supps:{},food:arr(v.food).map(food)};
  });
  const exs = list => arr(list).map(x=>({...x,exId:String(x.exId||uid()),name:String(x.name||'Exercise'),sets:arr(x.sets)}));
  const workout = w => ({...w,id:String(w.id||uid()),name:String(w.name||'Workout'),date:validDate(w.date)?w.date:today(),exercises:exs(w.exercises),prs:Array.isArray(w.prs)?w.prs.map(String):[]});
  return {
    ...base, settings, days,
    weights: arr(raw.weights).filter(w=>validDate(w.date)&&pos(w.weight)).sort((a,b)=>a.date.localeCompare(b.date)),
    workouts: arr(raw.workouts).map(workout),
    cardio: arr(raw.cardio).filter(c=>validDate(c.date)).map(c=>({...c,id:String(c.id||uid()),modality:String(c.modality||'Other')})),
    routines: Array.isArray(raw.routines)?arr(raw.routines).map(r=>({id:String(r.id||uid()),name:String(r.name||'Routine'),exercises:arr(r.exercises)})):base.routines,
    customExercises: arr(raw.customExercises).map(e=>({id:String(e.id||uid()),name:String(e.name||'Exercise'),muscle:String(e.muscle||'Other')})),
    foods: arr(raw.foods).map(f=>({...f,id:String(f.id||uid()),name:String(f.name||'Food'),unit:String(f.unit||'serving'),per:cleanN(f.per)})),
    supplements: arr(raw.supplements).map(x=>({...x,id:String(x.id||uid()),name:String(x.name||'Supplement'),timing:TIMINGS.includes(x.timing)?x.timing:'Morning',n:cleanN(x.n)})),
    profile:{...defaultProfile(),...(isObj(raw.profile)?raw.profile:{})},
    chat: arr(raw.chat).slice(-40).map(m=>({id:String(m.id||uid()),role:m.role==='ai'?'ai':'user',text:String(m.text||''),routines:arr(m.routines).map(r=>({name:String(r.name||'Routine'),exercises:arr(r.exercises)})),added:Array.isArray(m.added)?m.added:[]})),
    bodyScans: arr(raw.bodyScans).filter(x=>validDate(x.date)).map(x=>({...x,id:String(x.id||uid()),strengths:Array.isArray(x.strengths)?x.strengths.map(String):[],focus:Array.isArray(x.focus)?x.focus.map(String):[]})),
    active: isObj(raw.active)?{...workout(raw.active),startedAt:num(raw.active.startedAt)||Date.now()}:null,
    restEnd:num(raw.restEnd), restTotal:num(raw.restTotal), lastBackup:String(raw.lastBackup||'')
  };
}
/* ================= DOMAIN MATH ================= */
function bodyWeight(s,date){
  const w=s.weights.filter(x=>x.date<=date);
  if(w.length) return num(w[w.length-1].weight);
  return s.weights.length?num(s.weights[0].weight):(pos(s.settings.defaultWeight)||180);
}
const metCal = (met,lb,min) => Math.round(met*3.5*(lb*0.4536)/200*pos(min));
function dayNutrition(s,date){
  const d=getDay(s,date), total={}, supp={};
  d.food.forEach(e=>addN(total,entryN(e)));
  Object.values(d.supps).forEach(x=>{ if(x&&x.n){ addN(total,x.n); addN(supp,x.n); } });
  return {total,supp};
}
function dayBurn(s,date){
  const d=getDay(s,date), lb=bodyWeight(s,date);
  const cardio=s.cardio.filter(c=>c.date===date), lifts=s.workouts.filter(w=>w.date===date);
  const cardioCal=cardio.reduce((a,c)=>a+pos(c.calories),0);
  const liftCal=lifts.reduce((a,w)=>a+pos(w.calories),0);
  let steps=pos(d.steps);
  if(s.settings.dedupeSteps) cardio.forEach(c=>{
    const spm = c.modality==='Running'?160 : c.modality==='Incline Treadmill Walk'?105 : 0;
    steps-=spm*pos(c.minutes);
  });
  const stepCal=Math.round(Math.max(0,steps)*lb*0.00025);
  const manual = d.activeOverride!=='' && d.activeOverride!=null;
  return {stepCal,cardioCal,liftCal,manual,total: manual?Math.round(pos(d.activeOverride)):stepCal+cardioCal+liftCal};
}
function sleepHours(sl){
  if(!sl||!sl.bed||!sl.wake) return null;
  const m=t=>{const [h,mm]=String(t).split(':').map(Number);return h*60+mm;};
  const diff=(m(sl.wake)-m(sl.bed)+1440)%1440;
  return Number.isFinite(diff)&&diff>0?diff/60:null;
}
const e1rm = (w,r) => { w=pos(w); r=pos(r); if(!w||!r) return 0; return r===1?w:w*(1+r/30); };
const doneSets = ex => (ex.sets||[]).filter(s=>s.done&&pos(s.r)>0);
function exStats(ex){
  const sets=doneSets(ex);
  return {maxW:Math.max(0,...sets.map(s=>pos(s.w))), best1:Math.max(0,...sets.map(s=>e1rm(s.w,s.r))), maxR:Math.max(0,...sets.map(s=>pos(s.r))), vol:sets.reduce((a,s)=>a+pos(s.w)*pos(s.r),0), n:sets.length};
}
const chrono = list => [...list].sort((a,b)=>a.date.localeCompare(b.date)||num(a.startedAt)-num(b.startedAt));
function exHistory(workouts,exId){
  return chrono(workouts).map(w=>{
    const ex={sets:w.exercises.filter(e=>e.exId===exId).flatMap(e=>e.sets)};
    return {date:w.date,sets:doneSets(ex),...exStats(ex)};
  }).filter(h=>h.n);
}
function findPRs(workout,earlier,u){
  const wl=v=>u?u.fw(v)+' '+u.w:fmt(v)+' lb';
  const out=[];
  workout.exercises.forEach(ex=>{
    const now=exStats(ex), hist=exHistory(earlier,ex.exId);
    if(!now.n||!hist.length) return;               // first session is a baseline, not a PR
    const best=k=>Math.max(...hist.map(h=>h[k]));
    if(now.maxW>best('maxW')) out.push(`${ex.name}: heaviest set ${wl(now.maxW)}`);
    if(now.best1>best('best1')+0.01) out.push(`${ex.name}: est. 1RM ${wl(now.best1)}`);
    if(!now.maxW && !best('maxW') && now.maxR>best('maxR')) out.push(`${ex.name}: ${now.maxR} reps`);
  });
  return out;
}
async function saveFile(name,text,mime){
  try{
    const file=new File([text],name,{type:mime});
    if(navigator.canShare&&navigator.canShare({files:[file]})&&/iP(hone|ad|od)/.test(navigator.userAgent)){
      await navigator.share({files:[file]}); return true;
    }
  }catch(e){ if(e&&e.name==='AbortError') return false; }
  const url=URL.createObjectURL(new Blob([text],{type:mime}));
  const a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
  return true;
}
let audioCtx=null;
function unlockAudio(){ try{ const C=window.AudioContext||window.webkitAudioContext; if(!C) return; if(!audioCtx) audioCtx=new C(); if(audioCtx.state!=='running') audioCtx.resume(); }catch(e){} }
function beep(){
  try{
    if(!audioCtx) return;
    [0,.25,.5].forEach((t,i)=>{
      const o=audioCtx.createOscillator(),g=audioCtx.createGain(),at=audioCtx.currentTime+t;
      o.frequency.value=i===2?1320:880; g.gain.setValueAtTime(.35,at); g.gain.exponentialRampToValueAtTime(.001,at+.2);
      o.connect(g); g.connect(audioCtx.destination); o.start(at); o.stop(at+.21);
    });
    navigator.vibrate&&navigator.vibrate([200,100,200]);
  }catch(e){}
}

// Open Food Facts reports *_100g mass nutrients in grams.
const OFF_MAP = {fiber:['fiber',1],sodium:['sodium',1e3],potassium:['potassium',1e3],calcium:['calcium',1e3],iron:['iron',1e3],magnesium:['magnesium',1e3],zinc:['zinc',1e3],copper:['copper',1e3],manganese:['manganese',1e3],selenium:['selenium',1e6],
  vitA:['vitamin-a',1e6],vitC:['vitamin-c',1e3],vitD:['vitamin-d',1e6],vitE:['vitamin-e',1e3],vitK:['vitamin-k',1e6],b1:['vitamin-b1',1e3],b2:['vitamin-b2',1e3],b3:['vitamin-pp',1e3],b5:['pantothenic-acid',1e3],b6:['vitamin-b6',1e3],b7:['biotin',1e6],b9:['vitamin-b9',1e6],b12:['vitamin-b12',1e6],
  protein:['proteins',1],carbs:['carbohydrates',1],fat:['fat',1]};
async function fetchBarcode(code){
  if(navigator.onLine===false) throw new Error('You’re offline. Barcode lookup needs a connection, so enter the food manually for now.');
  const clean=String(code).replace(/\D/g,'');
  if(clean.length<6) throw new Error('Enter the full barcode number.');
  let res;
  try{ res=await fetch(`https://world.openfoodfacts.org/api/v0/product/${clean}.json`); }
  catch(e){ throw new Error('Could not reach Open Food Facts. Check your connection or enter the food manually.'); }
  if(res.status===404) throw new Error('Product not found. Enter it manually or scan the label with AI.');
  if(!res.ok) throw new Error(`Open Food Facts is busy (${res.status}). Try again shortly.`);
  const data=await res.json().catch(()=>null);
  if(!data||data.status!==1||!data.product) throw new Error('Product not found. Enter it manually or scan the label with AI.');
  const p=data.product, per100=offPer100(p.nutriments);
  return {name:p.product_name_en||p.product_name||`Product ${clean}`, brand:String(p.brands||'').split(',')[0], grams:pos(p.serving_quantity)||100, per100, missing:!per100.calories};
}
// Converts Open Food Facts nutriments into this app's nutrient keys, per 100 g.
function offPer100(m){
  m=m||{};
  const per100={};
  let kcal=pos(m['energy-kcal_100g']);
  if(!kcal) kcal=pos(m['energy-kj_100g']||m['energy_100g'])/4.184;
  per100.calories=kcal;
  Object.entries(OFF_MAP).forEach(([k,[off,mult]])=>{ per100[k]=pos(m[off+'_100g'])*mult; });
  if(!per100.sodium&&pos(m['salt_100g'])) per100.sodium=pos(m['salt_100g'])*393.4;
  per100.omega3=(pos(m['eicosapentaenoic-acid_100g'])+pos(m['docosahexaenoic-acid_100g']))*1e3;
  return cleanN(per100);
}

function shrinkImage(file){
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=()=>{
      const k=Math.min(1,1600/Math.max(img.width,img.height));
      const c=document.createElement('canvas'); c.width=Math.max(1,Math.round(img.width*k)); c.height=Math.max(1,Math.round(img.height*k));
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg',.85).split(',')[1]);
    };
    img.onerror=()=>{URL.revokeObjectURL(url); reject(new Error('That image could not be read. Try a JPEG or PNG.'));};
    img.src=url;
  });
}
async function geminiScan(base64,mode,settings){
  if(!settings.apiKey.trim()) throw new Error('Add your Gemini API key in Settings → AI features first.');
  const units=NUTRIENTS.map(n=>`${n.key} (${n.unit})`).join(', ');
  const task = mode==='supplement'
    ? 'Read this SUPPLEMENT FACTS label. Return exactly one item for ONE serving as printed, with product name, brand and serving size text.'
    : 'If this is a meal, identify every distinct food on the plate and estimate each portion in grams. If it is a nutrition or supplement facts label, return one item for one labelled serving.';
  const prompt=`${task} Give totals for each item's portion (not per 100 g). Units: ${units}. vitA is mcg RAE, b9 is mcg DFE, omega3 is EPA+DHA only. Convert IU and %DV to these units. Use 0 when a nutrient is absent or cannot be estimated. If there is no food or label, return an empty items array.`;
  const props={name:{type:'STRING'},brand:{type:'STRING'},serving:{type:'STRING'},grams:{type:'NUMBER'}};
  NKEYS.forEach(k=>{props[k]={type:'NUMBER'};});
  const parsed=await geminiCall(settings,{contents:[{role:'user',parts:[{text:prompt},{inlineData:{mimeType:'image/jpeg',data:base64}}]}],
    schema:{type:'OBJECT',properties:{items:{type:'ARRAY',items:{type:'OBJECT',properties:props,required:['name','grams',...NKEYS]}}},required:['items']}});
  const items=arr(parsed.items).map(i=>({name:String(i.name||'Food'),brand:String(i.brand||''),serving:String(i.serving||''),grams:pos(i.grams),n:cleanN(i)}));
  if(!items.length) throw new Error('No food or label was detected. Retake the photo or enter it manually.');
  return items;
}
async function geminiCall(settings,{contents,schema,system}){
  if(navigator.onLine===false) throw new Error('You’re offline. AI features need a connection.');
  if(!settings.apiKey.trim()) throw new Error('Add your Gemini API key in Settings → AI features first.');
  const body=JSON.stringify({contents,...(system?{systemInstruction:{parts:[{text:system}]}}:{}),generationConfig:{responseMimeType:'application/json',responseSchema:schema}});
  const models=[...new Set([settings.model.trim()||'gemini-2.5-flash','gemini-3.5-flash-lite','gemini-3.8-flash'])];
  let lastErr='';
  for(const model of models){
    let res;
    const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),60000);
    try{
      res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':settings.apiKey.trim()},body,signal:ctl.signal});
    }catch(e){ throw new Error(e.name==='AbortError'?'Gemini took too long. Try again.':'Could not reach Gemini. Check your connection.'); }
    finally{ clearTimeout(timer); }
    const json=await res.json().catch(()=>({}));
    if(!res.ok){
      lastErr=(json.error&&json.error.message)||`HTTP ${res.status}`;
      if(res.status===404) continue;                      // model not available to this key: try the next
      if(res.status===429) throw new Error('Gemini rate limit reached. Wait a minute and retry.');
      throw new Error('Gemini error: '+lastErr);
    }
    const parts=json?.candidates?.[0]?.content?.parts||[];
    const text=parts.filter(p=>!p.thought).map(p=>p.text||'').join('').trim().replace(/^```(json)?|```$/g,'').trim();
    let parsed; try{ parsed=JSON.parse(text); }catch(e){ throw new Error('Gemini returned no readable result. It may have declined this request.'); }
    if(!isObj(parsed)) throw new Error('Gemini returned an unexpected result. Try again.');
    return parsed;
  }
  throw new Error('No Gemini model was available: '+lastErr);
}
/* ================= RANKS ================= */
const TIERS = [['Bronze','#c07a45'],['Silver','#c3c9d4'],['Gold','#e8b93c'],['Platinum','#5fd4c8'],['Diamond','#6fb7ff'],['Emerald','#2fcf73'],['Champion','#b57bff'],['Olympian','#ff6b4a']];
const LADDER = [.23,.33,.43,.53,.64,.76,.87,1];
// Olympian-tier estimated 1RM as a multiple of bodyweight (male baseline). Dumbbell lifts are per dumbbell.
const TOP = {'Barbell Bench Press':2.2,'Incline Barbell Press':1.85,'Dumbbell Bench Press':.9,'Incline Dumbbell Press':.8,'Machine Chest Press':2.2,'Cable Fly':.7,'Pec Deck':1.6,
  'Deadlift':3.4,'Barbell Row':1.9,'Pendlay Row':1.8,'Dumbbell Row':1,'Chest-Supported Row':1.6,'Seated Cable Row':1.8,'Lat Pulldown':1.7,'Straight-Arm Pulldown':.8,'T-Bar Row':2,
  'Overhead Press':1.45,'Seated Dumbbell Press':.65,'Machine Shoulder Press':1.6,'Dumbbell Lateral Raise':.35,'Cable Lateral Raise':.3,'Rear Delt Fly':.35,'Face Pull':.9,'Barbell Shrug':2.8,
  'Barbell Curl':1,'Dumbbell Curl':.45,'Incline Dumbbell Curl':.4,'Hammer Curl':.5,'Preacher Curl':.85,'Cable Curl':.9,
  'Close-Grip Bench Press':1.9,'Triceps Pushdown':1,'Overhead Triceps Extension':.8,'Skull Crusher':.9,
  'Back Squat':3,'Front Squat':2.4,'Hack Squat':3.5,'Leg Press':5.5,'Bulgarian Split Squat':.8,'Walking Lunge':.8,'Leg Extension':2,
  'Romanian Deadlift':2.8,'Hip Thrust':4,'Lying Leg Curl':1.2,'Seated Leg Curl':1.4,'Good Morning':1.8,'Standing Calf Raise':3.2,'Seated Calf Raise':2,'Cable Crunch':1.6};
// Rep standards (seconds for Plank).
const REPS = {'Pull-Up':[1,4,8,12,16,20,25,30],'Chin-Up':[1,5,9,13,17,22,27,33],'Weighted Dip':[1,6,12,18,25,32,40,50],'Push-Up':[5,15,25,35,45,60,75,100],
  'Hanging Leg Raise':[3,6,10,15,20,25,30,40],'Ab Wheel Rollout':[3,6,10,15,20,28,36,45],'Back Extension':[8,15,20,28,35,45,55,70],'Glute Bridge':[10,18,25,35,45,60,75,100],'Plank':[30,60,90,120,180,240,300,420]};
const LOWER = ['Quads','Hamstrings & Glutes','Calves'];
const GAIN = [0,5,10,18,28,40,55,75];   // custom lifts: % improvement on your first session

function liftScore(S,name,muscle,h){          // h = one session from exHistory
  const female=S.profile.sex==='female', bw=bodyWeight(S,h.date);
  if(REPS[name]){
    const loaded=['Pull-Up','Chin-Up','Weighted Dip'].includes(name);
    const value=Math.max(0,...h.sets.map(s=>{const r=pos(s.r); return loaded&&pos(s.w)?Math.max(r,Math.round(30*((bw+pos(s.w))*(1+Math.min(r,12)/30)/bw-1))):r;}));
    const f=female&&name!=='Plank'?(loaded?.55:.75):1;
    return {value,steps:REPS[name].map(x=>Math.ceil(x*f)),unit:name==='Plank'?'sec':loaded?'rep score':'reps'};
  }
  const value=Math.max(0,...h.sets.map(s=>e1rm(s.w,Math.min(pos(s.r),12))));   // high-rep sets overstate 1RM
  if(TOP[name]){
    const f=female?(LOWER.includes(muscle)?.75:.65):1;
    return {value,steps:LADDER.map(x=>Math.round(TOP[name]*x*f*bw)),unit:'lb e1RM'};
  }
  return null;
}
function liftRank(S,exId,name,muscle,workouts=S.workouts){
  const hist=exHistory(workouts,exId); if(!hist.length) return null;
  let best=null;
  if(REPS[name]||TOP[name]){
    hist.forEach(h=>{const x=liftScore(S,name,muscle,h), tier=x.steps.filter(v=>x.value>=v).length-1;
      if(x.value&&(!best||tier>best.tier||(tier===best.tier&&x.value>best.value))) best={...x,tier};});
  }else{
    const metric=h=>h.best1||h.maxR, first=metric(hist[0]), top=Math.max(...hist.map(metric));
    const value=first?Math.round((top/first-1)*100):0;
    best={value,steps:GAIN,unit:'% gain',tier:GAIN.filter(v=>value>=v).length-1,progressOnly:true};
  }
  return best;
}
function cardioRank(S,modality){
  const list=S.cardio.filter(c=>c.modality===modality); if(!list.length) return null;
  if(modality==='Running'){
    const paces=list.filter(c=>pos(c.distance)>=1&&pos(c.minutes)).map(c=>pos(c.minutes)/pos(c.distance));
    if(paces.length){
      const value=Math.min(...paces), steps=[12,10.5,9,8,7,6.25,5.5,4.75].map(x=>S.profile.sex==='female'?x*1.13:x);
      return {value:round(value,2),steps:steps.map(x=>round(x,2)),unit:'min/mile',lower:true,tier:steps.filter(v=>value<=v).length-1};
    }
  }
  const value=Math.max(...list.map(c=>pos(c.minutes))), steps=[10,20,30,45,60,75,90,120];
  return {value,steps,unit:'min session',tier:steps.filter(v=>value>=v).length-1};
}
function rankUps(S,w){
  const out=[];
  w.exercises.forEach(e=>{
    const before=liftRank(S,e.exId,e.name,e.muscle), after=liftRank(S,e.exId,e.name,e.muscle,[...S.workouts,w]);
    if(after&&after.tier>=0&&after.tier>(before?before.tier:-1)) out.push({name:e.name,tier:after.tier});
  });
  return out;
}
const allExercises = S => [...S.customExercises,...EXERCISES];
const exInfo = (S,id) => allExercises(S).find(e=>e.id===id) || {id,name:'Unknown exercise',muscle:'Other'};
function coachContext(S){
  const p=S.profile, w=S.weights, last=w[w.length-1];
  const scan=p.shareScan?S.bodyScans[S.bodyScans.length-1]:null;
  const lifts=[...new Map(S.workouts.flatMap(x=>x.exercises).map(e=>[e.exId,e])).values()].map(e=>{
    const r=liftRank(S,e.exId,e.name,e.muscle); return r?`${e.name}: ${r.tier<0?'Unranked':TIERS[r.tier][0]} (${fmt(r.value)} ${r.unit})`:null; }).filter(Boolean);
  const sleeps=lastN(today(),7).map(d=>sleepHours(getDay(S,d).sleep)).filter(x=>x!=null);
  return JSON.stringify({
    today:today(),
    profile:{goals:p.goals,conditions_and_injuries:p.conditions,experience:p.experience,equipment:p.equipment,days_per_week:p.days,minutes_per_session:p.minutes,age:p.age,sex:p.sex,height_in:p.heightIn},
    bodyweight_lb:last?last.weight:null, weekly_change_lb:weeklyRate(w),
    latest_body_analysis:scan?{date:scan.date,bmi:scan.bmi,bmi_range:scan.bmiRange,body_fat_range:scan.bfRange,summary:scan.summary,strengths:scan.strengths,focus_areas:scan.focus}:null,
    nutrition_targets:{calories:S.settings.targets.calories,protein_g:S.settings.targets.protein}, avg_sleep_hrs_7d:sleeps.length?round(avg(sleeps),1):null,
    ranks:lifts,
    recent_workouts:chrono(S.workouts).slice(-8).map(x=>({date:x.date,name:x.name,exercises:x.exercises.map(e=>`${e.name} ${doneSets(e).map(s=>`${s.w||'BW'}x${s.r}${s.rpe!==''&&s.rpe!=null?'@'+s.rpe:''}`).join(', ')}`)})),
    recent_cardio:chrono(S.cardio).slice(-6).map(c=>`${c.date} ${c.modality} ${c.minutes}min`),
    current_routines:S.routines.map(r=>({name:r.name,exercises:r.exercises.map(x=>`${exInfo(S,x.exId).name} ${x.sets}x${x.reps}`)})),
    exercise_library:allExercises(S).map(e=>e.name)
  });
}
const COACH_RULES = `You are a concise, practical strength and conditioning coach inside a training log app. Use the athlete data below.
- Respect every stated injury, condition and limit. Choose safe substitutes and say what you changed. You are not a doctor: for chest pain, fainting, heart disease, pregnancy, recent surgery or sharp or worsening pain, tell them to get medical clearance before training hard.
- Never recommend crash diets, very low calorie intake, dehydration or drugs. If there are signs of disordered eating, give no body or calorie numbers and gently suggest professional support. If the athlete is under 18, no weight-loss or physique targets.
- When asked for a workout or program, put it in "routines" using exercise_library names where possible, with sets, rep range, rest seconds and a short form or substitution note. Otherwise return an empty routines array.
- Ask at most one question when something essential is missing. Keep "reply" short, plain text, no markdown.`;
const COACH_SCHEMA = {type:'OBJECT',properties:{reply:{type:'STRING'},routines:{type:'ARRAY',items:{type:'OBJECT',properties:{name:{type:'STRING'},exercises:{type:'ARRAY',items:{type:'OBJECT',properties:{name:{type:'STRING'},muscle:{type:'STRING'},sets:{type:'NUMBER'},reps:{type:'STRING'},rest:{type:'NUMBER'},note:{type:'STRING'}},required:['name','muscle','sets','reps']}}},required:['name','exercises']}}},required:['reply','routines']};


function addRoutine(s,r){
  const exercises=r.exercises.slice(0,20).map(x=>{
    const name=String(x.name||'Exercise').trim();
    let ex=allExercises(s).find(e=>slug(e.name)===slug(name));
    if(!ex){ ex={id:'c-'+uid(),name,muscle:EX_RAW[x.muscle]?x.muscle:'Other'}; s.customExercises.unshift(ex); }
    return {exId:ex.id,sets:Math.min(10,Math.max(1,Math.round(pos(x.sets))||3)),reps:String(x.reps||'8-12'),rest:pos(x.rest)||'',note:String(x.note||'')};
  });
  const routine={id:uid(),name:String(r.name||'Coach routine'),exercises};
  s.routines.push(routine);
  return routine;
}
const macroLine = n => `${Math.round(n.calories||0)} kcal · P ${Math.round(n.protein||0)} · C ${Math.round(n.carbs||0)} · F ${Math.round(n.fat||0)}`;
const logFood = (update,date,slot,items) => update(s=>{ const d=ensureDay(s,date); items.forEach(i=>d.food.push({id:uid(),slot,name:i.name,brand:i.brand||'',amount:i.amount,unit:i.unit,per:cleanN(i.per)})); });
const defaultSlot = () => { const h=new Date().getHours(); return h<11?'Breakfast':h<15?'Lunch':h<21?'Dinner':'Snacks'; };
const keepFood = (update,f) => update(s=>{ s.foods.unshift({id:uid(),name:f.name,brand:f.brand,unit:f.unit,amount:f.amount,per:cleanN(f.per)}); });
function nutrientStatus(n,value,suppValue,target){
  const over=n.ul&&(n.suppOnly?suppValue:value)>n.ul;
  if(over) return {color:'#f87171',tag:n.suppOnly?'Over supplement limit':'Over upper limit'};
  if(n.key==='sodium') return {color:'#f4f4f5',tag:'Within limit'};
  if(target>0&&value/target<0.7) return {color:'#fbbf24',tag:'Low'};
  if(target>0&&value<target) return {color:'#38bdf8',tag:'Close'};
  return {color:'#f4f4f5',tag:'Optimal'};
}
const bmiOf = (lb,inches) => pos(lb)&&pos(inches)?round(703*pos(lb)/pos(inches)**2,1):null;
const SCAN_SCHEMA = {type:'OBJECT',properties:{usable:{type:'BOOLEAN'},issue:{type:'STRING'},bmi_low:{type:'NUMBER'},bmi_high:{type:'NUMBER'},bf_low:{type:'NUMBER'},bf_high:{type:'NUMBER'},confidence:{type:'STRING'},summary:{type:'STRING'},strengths:{type:'ARRAY',items:{type:'STRING'}},focus:{type:'ARRAY',items:{type:'STRING'}}},required:['usable','issue','bmi_low','bmi_high','bf_low','bf_high','confidence','summary','strengths','focus']};
const movingAvg = (weights,d) => avg(weights.filter(w=>w.date>addDays(d,-7)&&w.date<=d).map(w=>num(w.weight)));
function weeklyRate(weights){
  if(weights.length<2) return null;
  const end=weights[weights.length-1].date;
  const pts=weights.filter(w=>w.date>addDays(end,-28)).map(w=>[(parseD(w.date)-parseD(end))/864e5,num(w.weight)]);
  if(pts.length<2||pts[pts.length-1][0]-pts[0][0]<5) return null;
  const mx=avg(pts.map(p=>p[0])), my=avg(pts.map(p=>p[1]));
  return pts.reduce((a,[x,y])=>a+(x-mx)*(y-my),0)/pts.reduce((a,[x])=>a+(x-mx)**2,0)*7;
}
// Text cells that start like a formula are neutralised for spreadsheet apps.
const csvCell = v => { if(typeof v==='number') return String(v); let s=String(v??''); if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s)) s="'"+s; return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; };
const toCSV = rows => '﻿'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
function workoutCSV(S){
  const rows=[['date','type','workout_or_modality','exercise','muscle','set','weight_lb','reps','rpe_rir','est_1rm_lb','duration_min','distance_mi','avg_hr','calories']];
  chrono(S.workouts).forEach(w=>w.exercises.forEach(e=>e.sets.forEach((s,i)=>rows.push([w.date,'strength',w.name,e.name,e.muscle,i+1,s.w,s.r,s.rpe,round(e1rm(s.w,s.r),1),w.durationMin,'','',w.calories]))));
  chrono(S.cardio).forEach(c=>rows.push([c.date,'cardio',c.modality,'','','','','','','',c.minutes,c.distance,c.hr,c.calories]));
  return toCSV(rows);
}
function nutritionCSV(S){
  const rows=[['date',...NUTRIENTS.map(n=>`${n.key}_${n.unit}`),'water_oz','steps','active_kcal','sleep_hrs','bedtime','wake','sleep_quality','weight_lb','body_fat_pct','waist_in','supplements_taken']];
  const dates=[...new Set([...Object.keys(S.days),...S.weights.map(w=>w.date),...S.cardio.map(c=>c.date),...S.workouts.map(w=>w.date)])].sort();
  dates.forEach(d=>{
    const day=getDay(S,d),{total}=dayNutrition(S,d),w=S.weights.find(x=>x.date===d)||{},h=sleepHours(day.sleep);
    rows.push([d,...NKEYS.map(k=>round(total[k]||0,3)),round(day.water.reduce((a,b)=>a+b,0),1),day.steps,dayBurn(S,d).total,h==null?'':round(h,2),day.sleep.bed,day.sleep.wake,day.sleep.quality||'',w.weight??'',w.bf??'',w.waist??'',Object.values(day.supps).map(x=>x.name).join('; ')]);
  });
  return toCSV(rows);
}

export { addDays,addN,addRoutine,allExercises,arr,audioCtx,avg,beep,bmiOf,bodyWeight,cardioRank,chrono,cleanN,clone,coachContext,COACH_RULES,COACH_SCHEMA,csvCell,dayBurn,dayNutrition,defaultProfile,defaultSettings,defaultSlot,defaultState,doneSets,dstr,e1rm,emptyDay,ensureDay,entryN,EXERCISES,exHistory,exInfo,EX_RAW,exStats,fetchBarcode,findPRs,fmt,GAIN,geminiCall,geminiScan,getDay,isObj,keepFood,LADDER,lastN,liftRank,liftScore,logFood,LOWER,macroLine,MACROS,metCal,MICRO_GROUPS,MICROS,MODALITIES,movingAvg,nice,NKEYS,normalize,num,NUTRIENTS,offPer100,nutrientStatus,nutritionCSV,OFF_MAP,OZ,pad,parseD,pos,rankUps,REPS,round,rt,SAMPLE_ROUTINES,saveFile,scaleN,SCAN_SCHEMA,short,shrinkImage,sleepHours,SLOTS,slug,TIERS,TIMINGS,toCSV,today,TOP,uid,unlockAudio,validDate,weeklyRate,workoutCSV };
