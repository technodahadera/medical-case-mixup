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
const stateKey = 'technoda-case-v1-' + (room || 'practice');
const state = stored(stateKey, { team: randomId(), step: 0 });
const teams = stored('technoda-counts-' + room, {});
const lastStep = 11;
const stage = n => n >= 11 ? 3 : n >= 9 ? 2 : n >= 5 ? 1 : 0;
let connected = false;
let client;
const topic = 'technoda/medical-case-v1/' + room;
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
      save('technoda-counts-' + room, teams);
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
  app.innerHTML = '<section class="panel"><small>מסך המורה · הקרנה בכיתה</small><h1>חדר התיקים</h1><p>סרקו בזוגות ופתחו את התיק הראשון. השתמשו במכשיר אחד לכל זוג.</p><div class="qr">' + qr.createSvgTag({scalable:true, margin:16}) + '</div><p><a id="join">פתיחת הקישור לזוגות</a></p><p id="network"></p><div class="counts">' + ['זוגות הצטרפו','מיינו ראיות','פענחו איורים','חתמו על הדוח'].map((s,i)=>'<div><b id="count'+i+'">0</b>'+s+'</div>').join('') + '</div></section><button id="fresh" class="alt">פתיחת חדר לכיתה חדשה</button>';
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
const cards = [
  ['דיווח היולדת','״לפני הטיפול סימנתי 8 בסרגל הכאב. עכשיו אני מסמנת 3.״',0,'חפשו את התיק שבו הצוות עוקב אחרי הקלה בכאב.'],
  ['מדבקה על מבחנה','״נוזל מוח ושדרה – להעברה למעבדה״',1,'איזה צוות זקוק לדגימה כדי לברר מה מתרחש בגוף?'],
  ['רשומת מעקב','״נמדד לחץ הפתיחה של נוזל המוח והשדרה.״',1,'חשבו איזו פעולה מאפשרת גישה לנוזל עצמו.'],
  ['פתק מהצוות','״צנתר דק נשאר במקום כדי שנוכל להמשיך לתת תרופה.״',0,'באיזה תיק נדרש שיכוך כאב מתמשך?']
];
const fileNames = ['חדר לידה · שיכוך כאב','בירור רפואי · בדיקת נוזל'];
const targets = [[.505,.54],[.517,.51]];
const layers = ['החלל האפידורלי, מחוץ לקרום הקשה','החלל המכיל נוזל מוח ושדרה','גוף החוליה'];
function notify(message) { document.querySelector('#feedback').textContent = message; }
function advance() {
  state.step++;
  save(stateKey, state);
  render();
  sendProgress();
  app.focus();
}
function actions(labels, fn, holder=document.querySelector('#actions')) {
  labels.forEach((label, i) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => fn(i);
    holder.append(b);
  });
}
function frame(round, label, title, body) {
  app.innerHTML = '<div class="bar" aria-hidden="true">' + [1,2,3].map(i=>'<i class="'+(i<=round?'on':'')+'"></i>').join('') + '</div><section class="panel"><small>משימה ' + round + ' מתוך 3 · ' + label + '</small><h2>' + title + '</h2>' + body + '<div class="row" id="actions"></div><div class="notice" role="status" id="feedback"></div></section>';
}
function render() {
  const n = state.step;
  if (n === 0) {
    app.innerHTML = '<section class="cover"><h1>מי ערבב את<br>התיקים הרפואיים?</h1><p>סוף משמרת. על השולחן נשארו שני תיקים פתוחים, והפתקים משניהם התערבבו. יש לכם שמונה דקות עד שהצוות הבא מגיע.</p><button id="start">פותחים את התיקים ←</button></section><p>עובדים בזוגות. אחד מכם קורא את הראיה והשני מסביר לאיזה תיק היא שייכת. החליפו תפקידים בכל משימה.</p>';
    document.querySelector('#start').onclick = advance;
  } else if (n <= 4) {
    const [label, quote, correct, hint] = cards[n-1];
    frame(1, 'מיון הראיות', 'לאיזה תיק שייך הפתק?', '<article class="card"><span class="badge">ראיה '+n+' מתוך 4 · '+label+'</span><p class="evidence">'+quote+'</p></article>');
    actions(fileNames, i => i === correct ? advance() : notify(hint));
  } else if (n <= 8) {
    const id = n < 7 ? 0 : 1;
    const point = n % 2 === 0;
    const title = point ? 'מצאו את הקצה באיור' : 'לאיזה תיק שייך האיור?';
    frame(2, 'פענוח האיורים', title, '<p>'+(point ? 'עקבו בעיניים אחר הצנתר או המחט עד לקצה שבתוך הגוף ולחצו עליו. אחר כך הסבירו לבן הזוג באיזה חלל הוא נמצא.' : 'התבוננו בקצה הצנתר או המחט ביחס לקרום המקיף את העצבים.')+'</p><div id="figure"></div>');
    const img = document.createElement('img');
    img.src = 'assets/case'+id+'.webp';
    img.alt = id ? 'איור ב – מחט הנמשכת אל האזור המכיל נוזל סביב שורשי העצבים' : 'איור א – צנתר דק סמוך למעטפת העצבים';
    const figure = document.createElement(point ? 'button' : 'div');
    figure.className = 'scan';
    figure.append(img);
    document.querySelector('#figure').append(figure);
    if (!point) actions(fileNames, i => i === id ? advance() : notify(id ? 'עקבו אחר המחט אל החלל המכיל נוזל.' : 'חפשו את הצנתר שנשאר מחוץ לקרום הקשה.'));
    else {
      const [x,y] = targets[id];
      const useWords = () => {
        const holder = document.querySelector('#actions');
        holder.replaceChildren();
        actions(layers, i => i === id ? advance() : notify('היעזרו בגבול הקרום הקשה ובמיקום הקצה ביחס אליו.'), holder);
      };
      actions(['בחירת החלל במילים'], useWords);
      figure.setAttribute('aria-label','סימון הקצה באיור, או בחירה במילים באמצעות המקלדת');
      figure.onclick = e => {
        if (!e.detail) return useWords();
        const r = img.getBoundingClientRect();
        const distance = Math.hypot((e.clientX-r.left)/r.width-x,(e.clientY-r.top)/r.height-y);
        if (distance < .13) advance();
        else notify('התקרבו לקצה הפנימי של הצנתר או המחט. אפשר גם לבחור את שם החלל.');
      };
    }
  } else if (n === 9) {
    frame(3, 'בקרת הדוח', 'איזה חלק הוא תצפית?', '<blockquote>״הדגימה הייתה עכורה, ולכן קבענו שיש זיהום חיידקי.״</blockquote><p>בחרו את מה שהצוות יכול לתעד על סמך המראה בלבד.</p>');
    actions(['הדגימה הייתה עכורה','יש זיהום חיידקי'], i => i === 0 ? advance() : notify('מה ראינו בעיניים, ומה עדיין מצריך בדיקה?'));
  } else if (n === 10) {
    frame(3, 'בקרת הדוח', 'מה תכתבו לצוות הבא?', '<p>בחרו את הניסוח שמפריד בין הממצא לבין מה שעוד צריך לברר.</p>');
    actions(['מראה הנוזל מוכיח מה גרם לעכירות.','נצפתה עכירות בדגימה. הדגימה נשלחה לבדיקת מעבדה לבירור הסיבה.'], i => i === 1 ? advance() : notify('האם מראה הנוזל לבדו מאפשר לזהות את הגורם?'));
  } else {
    app.innerHTML = '<section class="cover"><h1>התיקים מוכנים למסירה!</h1><p>שייכתם את ארבע הראיות, זיהיתם שני חללים ותיקנתם את הדוח לצוות הבא.</p></section><section class="panel"><h2>דקת מסירת משמרת</h2><p>אחד מכם יסביר מדוע הצנתר שייך לתיק חדר הלידה. השני יסביר מה אפשר ללמוד ממראה הדגימה ומה נותר לברר.</p><p><strong>בתיק הלידה</strong> הצנתר בחלל האפידורלי מאפשר להמשיך במתן תרופה לשיכוך כאב.</p><p><strong>בתיק הבירור</strong> בניקור מותני נלקחה דגימת נוזל מוח ושדרה לבדיקה.</p></section>';
    if (!room) {
      const holder = document.createElement('div');
      app.append(holder);
      actions(['משחק חוזר'], () => {state.step = 0; save(stateKey,state); render();}, holder);
    }
  }
}
app.tabIndex = -1;
if (teacher) dashboard(); else render();
connect();
if (!teacher && room) setInterval(sendProgress, 8000);
