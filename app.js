'use strict';
const app = document.querySelector('#app');
const query = new URLSearchParams(location.search);
const teacher = query.has('teacher');
const randomId = () => crypto.randomUUID().replaceAll('-', '');
const stored = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
let room = teacher ? stored('technoda-teacher-room', '') : query.get('room');
if (teacher && !/^[a-f0-9]{32}$/.test(room)) {
  room = randomId();
  save('technoda-teacher-room', room);
}
if (!/^[a-f0-9]{32}$/.test(room)) room = '';
const stateKey = 'technoda-noa-v3-' + (room || 'practice');
const state = stored(stateKey, { team: randomId(), step: 0 });
const teams = stored('technoda-noa-counts-' + room, {});
const lastStep = 4;
const stage = n => Math.max(0, n - 1);
let connected = false;
let client;
const topic = 'technoda/noa-map-v3/' + room;
function sendProgress() {
  if (teacher || !state.step || !connected) return;
  const msg = new Paho.Message(JSON.stringify({ team: state.team, step: state.unlocked, share: !!state.share }));
  msg.destinationName = topic;
  client.send(msg);
}
function networkStatus() {
  const label = document.querySelector('#network');
  if (label) label.textContent = connected ? 'מסך המורה מחובר לעדכונים חיים' : 'ממתין לחיבור לעדכונים חיים';
}
function connect() {
  if (!room) return;
  client = new Paho.Client('wss://broker.emqx.io:8084/mqtt', 'tc' + randomId().slice(0,18));
  const retry = () => { connected = false; networkStatus(); setTimeout(connect, 6000); };
  client.onConnectionLost = retry;
  client.onMessageArrived = message => {
    try {
      const { team, step, share } = JSON.parse(message.payloadString);
      if (!/^[a-f0-9]{32}$/.test(team) || !Number.isInteger(step) || step < 1 || step > lastStep) return;
      teams[team] = Math.max(teams[team] || 0, step);
      save('technoda-noa-counts-' + room, teams);
      if (share === true && step === lastStep) { shared[team] = true; save(shareKey,shared); showShared(); }
      updateCounts();
    } catch {}
  };
  client.connect({timeout: 8, useSSL:true, onSuccess() {
    connected = true;
    if (teacher) client.subscribe(topic);
    networkStatus();
    sendProgress();
  }, onFailure: retry});
}
function updateCounts() {
  const steps = Object.values(teams);
  [steps.length, ...[1,2,3].map(n => steps.filter(s => stage(s) >= n).length)].forEach((v,i) => {
    const el = document.getElementById('count' + i);
    if (el) el.textContent = v;
  });
}
const shareKey='technoda-shared-'+room;
const shared=stored(shareKey,{});
const questions=[
  ['איפה את מרגישה את זה?','בבטן התחתונה. גם לפני האפידורל הכאב היה שם.'],
  ['איך זה מרגיש עכשיו?','אני עדיין מרגישה כאב בבטן התחתונה, וגם לחץ.'],
  ['ומה הרגשת קודם?','לפני האפידורל הרגשתי כאב בבטן התחתונה. הייתי נותנת לו שמונה מתוך עשר.']
];
const names=['ראש','ידיים','בטן תחתונה','רגליים'];
const layers=['כאב','לחץ'];
const moments=['לפני האפידורל','אחרי האפידורל'];
const emptyMap=()=>[0,0,0,0];
const correct=[[0,0,1,0],[0,0,3,0]];
const fresh=()=>({team:randomId(),step:0,unlocked:0,asked:[],answers:[emptyMap(),emptyMap()],score:null,share:false});
if (!Array.isArray(state.answers)) Object.assign(state,fresh());
state.unlocked ??= state.step;
const persist=()=>save(stateKey,state);
let lastQuestion=state.asked.at(-1)??-1,period=0,brush=1,comparison=1;
function go(step){replyAudio.pause();state.step=step;state.unlocked=Math.max(state.unlocked,step);persist();render();sendProgress();window.scrollTo(0,0);app.focus({preventScroll:true});}
function bind(id,fn){document.getElementById(id).onclick=fn;}
const replyAudio = new Audio();
replyAudio.preload = 'none';
function playReply(index) {
  replyAudio.pause();
  replyAudio.src = 'assets/audio/noa-' + (index + 1) + '.mp3';
  replyAudio.play().catch(error => {
    if (error.name === 'AbortError' || lastQuestion !== index) return;
    const status = document.getElementById('audioStatus');
    if (status) status.textContent = 'ההקלטה לא הופעלה. לחצו שוב על השאלה כדי לנסות שנית.';
  });
}
function nav() {
  const stages = ['סרגל הכאב','השיחה עם נועה','מפת התחושות','לפני ואחרי'];
  return '<nav aria-label="ניווט בין שלבי המשחק">' + stages.map((label, i) => {
    const step = i + 1;
    const current = step === state.step;
    const attrs = current ? 'aria-current="step" class="current"' : step <= state.unlocked ? 'class="done"' : '';
    return '<button type="button" data-step="'+step+'" '+attrs+' '+(step > state.unlocked ? 'disabled' : '')+'>'+label+'</button>';
  }).join('') + '</nav>';
}
app.addEventListener('click', event => {
  const link = event.target.closest('button[data-step]');
  if (!link) return;
  const step = Number(link.dataset.step);
  if (step !== state.step && step <= state.unlocked) go(step);
});
const button=(id,label)=>'<button class="primary" id="'+id+'">'+label+' ←</button>';
function portrait(){return '<img class="portrait" src="assets/noa.webp" alt="נועה יושבת בכורסה ומדברת עם הצוות">';}
function intro(){
 app.innerHTML='<section class="hero"><div class="heroCopy"><p class="kicker">משחק חקירה בזוגות</p><h1>המפה החסרה<br><em>של נועה</em></h1><p>״עכשיו הכאב שלי הוא שלוש.״</p><p>המספר הוא רק ההתחלה. שאלו את נועה מה היא מרגישה והרכיבו את מפת התחושות שלה.</p>'+button('start','נכיר את נועה')+'<small>כ־6 דקות · מכשיר אחד לזוג</small></div>'+portrait()+'</section>';
 bind('start',()=>go(1));
}
function scale(){
 app.innerHTML=nav()+'<section class="split"><div class="photo">'+portrait()+'</div><div class="paper"><p class="kicker">הדיווח הראשון</p><h2>כמה כואב לנועה?</h2><blockquote>״עכשיו, אחרי האפידורל, הכאב שלי הוא שלוש מתוך עשר.״</blockquote><label for="score">הזיזו את הסמן למספר שנועה בחרה.</label><div class="meter"><output id="number">'+(state.score??0)+'</output><span>מתוך 10</span></div><input id="score" type="range" dir="ltr" min="0" max="10" value="'+(state.score??0)+'"><div class="ends"><span>0 · אין כאב</span><span>10 · כאב מרבי</span></div><p role="status" id="msg"></p>'+button('check','להמשך השיחה')+'</div></section>';
 const range=document.getElementById('score');range.oninput=()=>{state.score=Number(range.value);document.getElementById('number').value=range.value;persist()};
 bind('check',()=>{if(Number(range.value)===3){go(2)}else document.getElementById('msg').textContent='הקשיבו למספר שנועה בחרה בדיווח שלה.'});
}
function interview(){
 app.innerHTML=nav()+'<section class="split"><div class="photo">'+portrait()+'</div><div class="paper"><p class="kicker">שיחה עם נועה</p><h2>מה תרצו לשאול?</h2><p>בחרו שאלה והחליפו תפקידים בקריאה. אפשר לחזור לתשובה שכבר גיליתם.</p><div class="questionList">'+questions.map(([q],i)=>'<button data-q="'+i+'">'+q+'<b>'+(state.asked.includes(i)?'✓':'＋')+'</b></button>').join('')+'</div><blockquote role="status">'+(lastQuestion<0?'״מה תרצו לדעת על התחושה שלי?״':'״'+questions[lastQuestion][1]+'״')+'</blockquote>'+(lastQuestion>=0?'<button class="link" id="listenAgain">▶ לשמוע שוב את התשובה</button>':'')+'<div id="audioStatus" role="status"></div><small>'+state.asked.length+' מתוך 3 תשובות התגלו</small>'+(state.asked.length===3?button('mapping','למפת הגוף'):'')+'</div></section>';
 document.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{lastQuestion=Number(b.dataset.q);if(!state.asked.includes(lastQuestion))state.asked.push(lastQuestion);persist();interview();document.querySelector('[data-q="'+lastQuestion+'"]').focus({preventScroll:true});playReply(lastQuestion);});
 if(lastQuestion>=0)bind('listenAgain',()=>playReply(lastQuestion));
 if(state.asked.length===3)bind('mapping',()=>go(3));
}
// Symbols are rendered separately so both can occupy one body region.
function symbols(v,x,y){
 return '<g transform="translate('+x+' '+y+')" pointer-events="none">'+(v&2?'<circle r="21" fill="none" stroke="#007b81" stroke-width="3.5"/><circle r="16" fill="none" stroke="#007b81" stroke-width="2"/>':'')+(v&1?'<circle r="11" fill="#c84c47"/><path d="M1 -7L-4 1h4l-1 6 6-9H1Z" fill="white"/>':'')+'</g>';
}
const points=[[155,48],[88,166],[155,159],[138,250]];
function mapSvg(data,editable){
 const marks=points.map(([x,y],i)=>'<g '+(editable?'data-area="'+i+'" tabindex="0" role="button"':'role="img"')+' aria-label="'+names[i]+' · '+describe(data[i])+'"><circle cx="'+x+'" cy="'+y+'" r="23" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="9" fill="#fff" stroke="#96aaa9" stroke-width="2"/>'+symbols(data[i],x,y)+'</g>').join('');
 return '<svg class="figure" viewBox="0 0 308 316" aria-label="מפת גוף מלפנים"><defs><pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".9" fill="#bfceca"/></pattern><linearGradient id="bodytone"><stop stop-color="#c6d4d1"/><stop offset=".52" stop-color="#e6ece8"/><stop offset="1" stop-color="#bbc9c6"/></linearGradient></defs><rect width="308" height="316" rx="20" fill="url(#dots)"/><ellipse cx="154" cy="299" rx="51" ry="5" fill="#ced9d4"/><g fill="url(#bodytone)" stroke="#829b97" stroke-width="1.7" stroke-linejoin="round"><path d="M142 68v12q-5 5-20 9-11 2-16 16l-13 43-14 37q-3 9 3 11 6 2 10-5l18-37 15-34q7 17 3 35-6 24-3 44l5 42 2 48q0 8 9 7 7 0 7-9l5-46 2-37 3 38 4 45q0 9 8 9 8 0 8-9l2-48 5-44q2-22-5-43-3-17 3-34l15 34 17 36q4 8 10 6 7-2 3-12l-14-37-13-43q-4-12-15-16-16-4-20-9v-12Z"/><path d="M133 48q-2-26 21-27 24 0 23 25-1 19-12 29-10 8-20-1-11-11-12-26Z"/></g><path d="M138 98q17 10 34 0M135 177q20 8 39 0" fill="none" stroke="#aac0b9" stroke-width="2"/>'+marks+'</svg>';
}
function describe(v){return ['אין דיווח','כאב','לחץ','כאב ולחץ'][v];}
function legend(){return '<div class="legend"><span><i class="hot">ϟ</i> כאב</span><span><i class="ring"></i> לחץ</span><span><i class="unknown"></i> אין דיווח</span></div>';}
function tabs(){return '<div class="tabs">'+moments.map((m,i)=>'<button data-period="'+i+'" aria-pressed="'+(period===i)+'">'+m+'</button>').join('')+'</div>';}
function mapping(){
 const data=state.answers[period];
 app.innerHTML=nav()+'<section class="paper"><h2>מרכיבים את מפת התחושות</h2><p>בכל מפה בחרו תחושה ואז אזור. לחיצה חוזרת מסירה סימון. אפשר להוסיף כאב ולחץ לאותו אזור.</p>'+tabs()+'<div class="workspace"><div class="drawing"><div class="brushes">'+layers.map((s,i)=>'<button data-brush="'+(i+1)+'" aria-pressed="'+(brush===i+1)+'"><i class="'+(i?'ring':'hot')+'">'+(i?'':'ϟ')+'</i>'+s+'</button>').join('')+'</div><div id="figure">'+mapSvg(data,true)+'</div></div><div class="notes"><p class="kicker">מתוך השיחה</p><blockquote>'+(period?'״בבטן התחתונה אני עדיין מרגישה כאב, וגם לחץ.״':'״לפני האפידורל הרגשתי כאב בבטן התחתונה.״')+'</blockquote><h3>סימון לפי שם האזור</h3><div class="zones">'+names.map((n,i)=>'<button data-name="'+i+'">'+n+'<small>'+describe(data[i])+'</small></button>').join('')+'</div>'+legend()+'</div></div><p id="msg" role="status"></p>'+button('checkmap',period?'להשוואת המפות':'למפה שאחרי האפידורל')+'</section>';
 document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{period=Number(b.dataset.period);mapping()});
 document.querySelectorAll('[data-brush]').forEach(b=>b.onclick=()=>{brush=Number(b.dataset.brush);mapping();document.querySelector('[data-brush="'+brush+'"]').focus({preventScroll:true})});
 const paint=(i,attr)=>{data[i]^=brush;state.unlocked=Math.min(state.unlocked,3);state.share=false;persist();mapping();document.querySelector('['+attr+'="'+i+'"]').focus({preventScroll:true});document.getElementById('msg').textContent=names[i]+' · '+describe(data[i]);};
 document.querySelectorAll('[data-name]').forEach(b=>b.onclick=()=>paint(Number(b.dataset.name),'data-name'));
 document.querySelectorAll('[data-area]').forEach(b=>{b.onclick=()=>paint(Number(b.dataset.area),'data-area');b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();b.onclick()}}});
 bind('checkmap',()=>{
   for(const t of (period?[0,1]:[0])){
    const i=state.answers[t].findIndex((v,j)=>v!==correct[t][j]);
    if(i>=0){period=t;mapping();document.getElementById('msg').textContent='בדקו שוב את האזור ״'+names[i]+'״ במפה של '+moments[t]+'. '+(i===2?'אילו תחושות נועה הזכירה?':'האם נועה מסרה עליו מידע?');return;}
   }
   if(!period){period=1;mapping();}else{go(4);}
 });
}
function compare(data,projected=false){
 const v=comparison;
 app.innerHTML=(projected?'':nav())+'<section class="paper"><p class="kicker">'+(projected?'המפה להקרנה':'המפה הושלמה')+'</p><h2>מה השתנה אצל נועה?</h2><div class="workspace"><div class="drawing">'+mapSvg(data[v],false)+'</div><div class="notes"><label for="timeline">הזיזו את מחוון הזמן כדי להשוות</label><input type="range" id="timeline" min="0" max="1" value="'+v+'"><div class="tabs">'+moments.map((m,i)=>'<button data-time="'+i+'" aria-pressed="'+(i===v)+'">'+m+'</button>').join('')+'</div><div class="meter"><output>'+(v?3:8)+'</output><span>מתוך 10</span></div>'+legend()+'<blockquote>מה השתנה בעוצמת הכאב? מה נועה עדיין מרגישה? על אילו אזורים אין לנו מידע?</blockquote></div></div><div id="share"></div></section>';
 const change=t=>{comparison=t;compare(data,projected);document.getElementById('timeline').focus({preventScroll:true})};
 document.getElementById('timeline').oninput=e=>change(Number(e.target.value));
 document.querySelectorAll('[data-time]').forEach(b=>b.onclick=()=>change(Number(b.dataset.time)));
 const share=document.getElementById('share');
 if(!projected){
  share.innerHTML=(room?button('project',state.share?'שליחה חוזרת למורה':'שליחת המפה להקרנה'):'')+' <a href="?projection">פתיחת תצוגת הקרנה</a> · <button class="link" id="again">משחק חוזר</button><p role="status" id="sharemsg"></p>';
  if(room)bind('project',()=>{state.share=true;persist();sendProgress();document.getElementById('sharemsg').textContent=connected?'בקשת ההקרנה נשלחה למסך המורה.':'ממתין לחיבור. אפשר לפתוח את תצוגת ההקרנה ישירות.';});
  bind('again',()=>{const team=state.team;Object.assign(state,fresh(),{team});period=0;lastQuestion=-1;brush=1;go(0)});
 }else if(teacher){share.innerHTML=button('back','חזרה לקוד הסריקה');bind('back',dashboard);}
}
function showShared(){
 const area=document.getElementById('shared');if(!area)return;
 area.replaceChildren();
 Object.keys(shared).forEach((id,i)=>{const b=document.createElement('button');b.textContent='הקרנת מפת זוג '+(i+1);b.onclick=()=>compare(correct,true);area.append(b);});
}
function dashboard(){
 const url=new URL(location.href);url.search='?room='+room;
 const qr=qrcode(0,'M');qr.addData(url.href);qr.make();
 app.innerHTML='<section class="paper"><p class="kicker">מסך המורה</p><h1>המפה החסרה של נועה</h1><div class="teachergrid"><div class="qr">'+qr.createSvgTag({scalable:true,margin:16})+'</div><div><h2>סרקו והצטרפו בזוגות</h2><p>מכשיר אחד לכל זוג. בסיום, זוג שיבחר לשלוח את המפה יופיע כאן להקרנה.</p><a id="join">קישור הצטרפות לזוגות</a><p id="network"></p></div></div><div class="counts">'+['זוגות התחילו','סימנו כאב','הגיעו למיפוי','השלימו מפה'].map((s,i)=>'<div><b id="count'+i+'">0</b>'+s+'</div>').join('')+'</div><div id="shared"></div><p><a href="?projection">פתיחת מפת הפענוח לדיון</a></p><button class="link" id="fresh">פתיחת חדר לכיתה חדשה</button></section>';
 document.getElementById('join').href=url.href;bind('fresh',()=>{if(confirm('לפתוח חדר עם קוד סריקה חדש?')){save('technoda-teacher-room',randomId());location.reload();}});
 networkStatus();updateCounts();showShared();
}
function render(){[intro,scale,interview,mapping,()=>compare(state.answers)][state.step]();}
app.tabIndex=-1;
if(teacher)dashboard();else if(query.has('projection'))compare(correct,true);else render();
connect();if(!teacher&&room)setInterval(sendProgress,8000);
