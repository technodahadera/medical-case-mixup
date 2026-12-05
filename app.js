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
const stateKey = 'technoda-map-v2-' + (room || 'practice');
const state = stored(stateKey, { team: randomId(), step: 0 });
const teams = stored('technoda-map-counts-' + room, {});
const lastStep = 4;
const stage = n => Math.max(0, n - 1);
let connected = false;
let client;
const topic = 'technoda/pain-map-v2/' + room;
function sendProgress() {
  if (teacher || !state.step || !connected) return;
  const msg = new Paho.Message(JSON.stringify({ team: state.team, step: state.step }));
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
      const { team, step } = JSON.parse(message.payloadString);
      if (!/^[a-f0-9]{32}$/.test(team) || !Number.isInteger(step) || step < 1 || step > lastStep) return;
      teams[team] = Math.max(teams[team] || 0, step);
      save('technoda-map-counts-' + room, teams);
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
function dashboard() {
  const url = new URL(location.href);
  url.search = '?room=' + room;
  const qr = qrcode(0, 'M');
  qr.addData(url.href);
  qr.make();
  app.innerHTML = '<section class="panel"><small>מסך המורה · הקרנה בכיתה</small><h1>מפת הכאב</h1><p>הקרינו את הקוד. בכל זוג, תלמיד אחד קורא את הדיווח והשני מסמן במפה. מתחלפים בכל סבב.</p><div class="qr">' + qr.createSvgTag({scalable:true, margin:16}) + '</div><p><a id="join">פתיחת הקישור לזוגות</a></p><p id="network"></p><div class="counts">' + ['זוגות הצטרפו','מיפו לפני הטיפול','מיפו אחרי הטיפול','השלימו את המעקב'].map((s,i)=>'<div><b id="count'+i+'">0</b>'+s+'</div>').join('') + '</div></section><button id="fresh" class="alt">פתיחת חדר לכיתה חדשה</button>';
  document.querySelector('#join').href = url.href;
  document.querySelector('#fresh').onclick = () => {
    if (confirm('ליצור קוד סריקה חדש לכיתה הבאה?')) {
      save('technoda-teacher-room', randomId());
      location.reload();
    }
  };
  updateCounts();
  networkStatus();
}
const regions = [
  ['ראש', 'M80 16a21 21 0 1 0 .01 0'],
  ['ידיים', 'M54 73Q41 73 37 88L21 137Q18 147 26 149Q32 151 36 142L54 102ZM106 73Q119 73 123 88L139 137Q142 147 134 149Q128 151 124 142L106 102Z'],
  ['בטן תחתונה', 'M56 117Q80 121 104 117L106 141Q81 153 54 141Z'],
  ['רגליים', 'M54 145Q65 148 78 150L72 228Q71 237 62 236Q55 236 56 226ZM82 150Q95 148 106 145L104 226Q105 236 98 236Q89 237 88 228Z']
];
const palette = ['#dae4e1','#447bac','#c48b12','#ad3858'];
const labels = ['ללא דיווח','תחושה רגילה','לחץ','כאב'];
const rounds = [
  {title:'לפני שיכוך הכאב',quote:'כואב לי בבטן התחתונה. בסולם מאפס עד עשר אני בוחרת שמונה. הידיים מרגישות כרגיל.',values:[0,1,3,0],pain:8},
  {title:'אחרי האפידורל',quote:'בבטן התחתונה אני מרגישה בעיקר לחץ. אם קודם הכאב היה שמונה, עכשיו הוא שלוש. הידיים עדיין מרגישות כרגיל.',values:[0,1,2,0],pain:3},
  {title:'דיווח נוסף',quote:'בבטן התחתונה נשאר קצת לחץ. לכאב אני נותנת שתיים. ברגליים התחושה רגילה.',values:[0,0,2,1],pain:2}
];
let brush=3;
function body(values, interactive) {
  return '<svg viewBox="0 0 160 248" class="bodymap" aria-label="מפת דיווחי המטופלת"><path fill="#dae4e1" d="M70 59h20l3 9 17 6-5 42q-25 5-50 0l-5-42 17-6z"/>'+regions.map(([name,path],i)=>'<path d="'+path+'" fill="'+palette[values[i]]+'" '+(interactive?'data-zone="'+i+'" tabindex="0" role="button"':'')+' aria-label="'+name+' — '+labels[values[i]]+'"><title>'+name+' — '+labels[values[i]]+'</title></path>').join('')+'</svg>';
}
function btn(id, fn) {document.getElementById(id).onclick=fn;}
function advance() {
  window.speechSynthesis?.cancel();
  state.step++; delete state.draft;
  save(stateKey,state);render();sendProgress();app.focus();
}
function render() {
  if (!state.step) {
    app.innerHTML='<section class="cover"><div><small>רפואה בכירים · משחק לזוגות</small><h1>מפת הכאב</h1><p>נועה מדווחת מה היא מרגישה. האם תצליחו להפוך את המילים שלה למפה שאפשר לקרוא במבט אחד?</p><button id="go">נכנסים לחדר המעקב ←</button></div>'+body([0,1,2,0],false)+'</section><p>שלושה דיווחים מאותה מטופלת דמיונית. בכל סבב מתחלפים בתפקידים בין קריאת הדיווח לצביעת המפה.</p>';
    btn('go',advance);return;
  }
  if(state.step>3) {
    app.innerHTML='<section class="panel"><small>המעקב הושלם</small><h1>הסיפור של נועה בשלוש מפות</h1><div class="history">'+rounds.map(r=>'<article><b>'+r.title+'</b>'+body(r.values,false)+'<strong>כאב '+r.pain+' מתוך 10</strong></article>').join('')+'</div><p>נועה דיווחה על ירידה בכאב מ־8 ל־3 ואז ל־2. היא עדיין הרגישה לחץ בבטן התחתונה. האזורים האפורים מציינים מידע שלא נמסר באותו דיווח.</p><p><b>אתגר לזוג:</b> אחד מכם יתאר את השינוי בעזרת המספרים. השני יסביר מה המפה מוסיפה למספר.</p><button id="again">לשחק שוב</button></section>';
    btn('again',()=>{state.step=0;save(stateKey,state);render()});return;
  }
  const r=rounds[state.step-1];
  const d=state.draft ||= {values:[0,0,0,0],pain:null};
  app.innerHTML='<section class="panel"><small>סבב '+state.step+' מתוך 3</small><h2>'+r.title+'</h2><blockquote>״'+r.quote+'״</blockquote><div id="voice"></div><div class="station"><div id="map"></div><div><h3>צבעו לפי הדיווח</h3><p>בחרו תחושה וגעו באזור הגוף. השאירו באפור אזור שנועה לא הזכירה.</p><div class="paints"></div><div id="zones" aria-label="בחירת אזור לפי שם"></div><label for="pain"><b>כמה כואב לנועה?</b></label> <select id="pain"><option value="">בחרו מספר</option>'+Array.from({length:11},(_,i)=>'<option>'+i+'</option>').join('')+'</select></div></div><p role="status" id="msg"></p><button id="check">בדיקת המפה</button></section>';
  const paints=document.querySelector('.paints');
  function draw() {
    document.getElementById('map').innerHTML=body(d.values,true);
    document.querySelectorAll('[data-zone]').forEach(el=>{
      const apply=()=>paint(Number(el.dataset.zone));
      el.onclick=apply;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();apply();document.querySelector('[data-zone="'+el.dataset.zone+'"]').focus();}};
    });
    [...document.querySelector('#zones').children].forEach((b,i)=>{b.textContent=regions[i][0]+' · '+labels[d.values[i]];});
  }
  function paint(i){d.values[i]=brush;save(stateKey,state);draw();document.querySelector('#msg').textContent=regions[i][0]+' סומן: '+labels[brush];}
  labels.forEach((label,i)=>{
    const b=document.createElement('button');b.className='swatch';b.style.setProperty('--ink',palette[i]);b.textContent=label;paints.append(b);
    const select=()=>[...paints.children].forEach((el,j)=>el.setAttribute('aria-pressed',String(j===brush)));
    b.onclick=()=>{brush=i;select()};select();
  });
  regions.forEach((_,i)=>{const b=document.createElement('button');b.className='zone';b.onclick=()=>paint(i);document.querySelector('#zones').append(b)});
  draw();
  const pain=document.querySelector('#pain');pain.value=d.pain??'';
  pain.onchange=()=>{d.pain=pain.value===''?null:Number(pain.value);save(stateKey,state)};
  if(window.speechSynthesis){
    const b=document.createElement('button');b.className='alt';b.textContent='▶ הקראת הדיווח';document.querySelector('#voice').append(b);
    b.onclick=()=>{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(r.quote);u.lang='he-IL';u.onerror=()=>{if(document.body.contains(b))document.querySelector('#msg').textContent='הדיווח זמין לקריאה מעל המפה.'};speechSynthesis.speak(u)};
  }
  btn('check',()=>{
    const i=d.values.findIndex((v,j)=>v!==r.values[j]);
    const msg=document.querySelector('#msg');
    if(i>=0){msg.textContent=r.values[i]===0?'חזרו לדיווח. האם נועה הזכירה את האזור ״'+regions[i][0]+'״?':'בדקו שוב את התחושה שסימנתם באזור ״'+regions[i][0]+'״.';return;}
    if(d.pain!==r.pain){msg.textContent='המפה מדויקת! חזרו לדיווח ובדקו איזה מספר נועה בחרה הפעם.';return;}
    msg.textContent='פענחתם את הדיווח! החליפו תפקידים לפני שממשיכים.';const b=document.querySelector('#check');b.textContent=state.step===3?'להשוואת המפות ←':'לדיווח הבא ←';b.onclick=advance;
    document.querySelectorAll('.station button,.station select').forEach(el=>el.disabled=true);
    document.querySelector('#map').innerHTML=body(d.values,false);
  });
}
app.tabIndex=-1;
if(teacher) dashboard();else render();
connect();
if(!teacher&&room)setInterval(sendProgress,8000);
