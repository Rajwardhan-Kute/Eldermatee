// improved app.js — cards, avatars, status badges, animations (complete file)
const API_BASE = "/api";

async function apiGET(path){
  const r = await fetch(`${API_BASE}${path}`);
  return r.json();
}
async function apiPOST(path, body){
  const r = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify(body)
  });
  return r.json();
}
async function apiDELETE(path){
  await fetch(`${API_BASE}${path}`, { method: "DELETE" });
}

const remList = document.getElementById("remList");
const emptyMsg = document.getElementById("emptyMsg");
const titleInput = document.getElementById("title");
const timeInput = document.getElementById("time");
const addBtn = document.getElementById("addBtn");
const sosNetBtn = document.getElementById("sosNetwork");
const sosOffBtn = document.getElementById("sosOffline");
const largeToggle = document.getElementById("largeToggle");
const contrastToggle = document.getElementById("contrastToggle");
const appDiv = document.getElementById("app");
const clockDiv = document.getElementById("clock");
const voiceBtn = document.getElementById("voiceBtn");
const chime = document.getElementById("chime");

largeToggle && largeToggle.addEventListener("change", (e)=> appDiv.classList.toggle("large", e.target.checked));
contrastToggle && contrastToggle.addEventListener("change", (e)=> appDiv.classList.toggle("contrast", e.target.checked));

function showToast(message, t=3500){
  const d = document.createElement('div'); d.className='toast'; d.textContent=message;
  document.body.appendChild(d);
  setTimeout(()=> d.classList.add('visible'),50);
  setTimeout(()=> { d.classList.remove('visible'); setTimeout(()=> d.remove(),350); }, t);
  // optional gentle chime
  if(chime && chime.play) {
    chime.currentTime = 0;
    chime.play().catch(()=>{});
  }
}

/* avatar generator from title */
function avatarFor(title){
  const ch = (title||'?').trim()[0] || '?';
  return { letter: ch.toUpperCase() };
}

/* status based on time */
function statusForTime(ts){
  const t = new Date(ts), now = new Date();
  const diff = t - now;
  if(isNaN(diff)) return {text:'Unknown', cls:'badge'};
  if(diff <= 0) return {text:'Due now', cls:'badge due'};
  if(diff <= 1000*60*30) return {text:'Soon', cls:'badge soon'};
  return {text:'Upcoming', cls:'badge upcoming'};
}

/* Add reminder */
addBtn && addBtn.addEventListener('click', async ()=>{
  const title = titleInput.value.trim() || 'Reminder';
  const time = timeInput.value;
  if(!time){ alert('Please choose a date & time'); return; }
  await apiPOST('/reminders', { title, time });
  titleInput.value=''; timeInput.value='';
  await loadReminders();
});

/* SOS */
sosNetBtn && sosNetBtn.addEventListener('click', async ()=>{
  const res = await apiPOST('/sos', { network_down:false, contact:'Primary Caregiver' });
  showToast('SOS sent via '+res.method,3000);
});
sosOffBtn && sosOffBtn.addEventListener('click', async ()=>{
  const res = await apiPOST('/sos', { network_down:true, contact:'Primary Caregiver' });
  showToast('Offline SOS via '+res.method,3000);
});

/* Voice button - if browser supports, wire up basic recognition */
let recognition = null;
if('SpeechRecognition' in window || 'webkitSpeechRecognition' in window){
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new Rec();
  recognition.lang = 'en-US';
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.onstart = ()=> showToast('Listening... speak now',2000);
  recognition.onerror = (e)=> showToast('Voice error: ' + e.error,3000);
  recognition.onresult = async (ev)=>{
    const text = ev.results[0][0].transcript.trim();
    showToast('Heard: ' + text,2000);
    // simple parsing: "add reminder <title> at <time>"
    const t = text.toLowerCase();
    if(t.includes('send sos') || t.includes('help')){
      await apiPOST('/sos', { network_down:false, contact:'Primary Caregiver' });
      showToast('SOS sent (voice)',3000);
      return;
    }
    if(t.startsWith('add') || t.includes('remind')){
      // naive: create reminder with 1 minute delay
      const inOneMin = new Date(Date.now()+60*1000).toISOString().slice(0,16);
      await apiPOST('/reminders', { title: text, time: inOneMin });
      showToast('Voice reminder added',2500);
      await loadReminders();
    } else {
      showToast('Unrecognized voice command',2000);
    }
  };
}
voiceBtn && voiceBtn.addEventListener('click', ()=>{
  if(!recognition){ alert('Voice not supported in this browser'); return; }
  recognition.start();
});

/* Render reminders as cards */
async function loadReminders(){
  remList.innerHTML=''; emptyMsg.textContent='Loading…';
  try{
    const items = await apiGET('/reminders');
    if(!items || !items.length){
      emptyMsg.innerHTML = `<div class="empty-state">
        <strong>No reminders yet</strong>
        <div class="empty-cta"><button class="primary" onclick="document.getElementById('title').focus()">Add first reminder</button></div>
      </div>`;
      return;
    }
    emptyMsg.textContent='';
    items.forEach(r=>{
      const li = document.createElement('li'); li.className='card';
      const left = document.createElement('div'); left.className='left';
      const a = document.createElement('div'); a.className='avatar';
      a.textContent = avatarFor(r.title).letter;
      const meta = document.createElement('div'); meta.className='meta';
      const title = document.createElement('div'); title.className='title'; title.textContent = r.title;
      const time = document.createElement('div'); time.className='time'; time.textContent = (new Date(r.time)).toLocaleString();
      meta.appendChild(title); meta.appendChild(time);
      left.appendChild(a); left.appendChild(meta);

      const right = document.createElement('div'); right.className='right';
      const stat = statusForTime(r.time);
      const badge = document.createElement('div'); badge.className='badge'; badge.textContent = stat.text;
      const countdown = document.createElement('div'); countdown.className='countdown';
      const actions = document.createElement('div'); actions.className='actions';
      const snooze = document.createElement('button'); snooze.textContent='Snooze';
      snooze.onclick = async ()=>{
        const key = `snooze_${r.id}`; let c = parseInt(localStorage.getItem(key)||'0')+1; localStorage.setItem(key,c);
        await apiPOST('/reminders/adaptive', { id: r.id, snooze_count: c });
        showToast('Snoozed — adaptive adjustment applied',2500);
        await loadReminders();
      };
      const del = document.createElement('button'); del.textContent='Delete';
      del.onclick = async ()=>{ if(!confirm('Delete this reminder?')) return; await apiDELETE(`/reminders/${r.id}`); await loadReminders(); };

      actions.appendChild(snooze); actions.appendChild(del);

      right.appendChild(badge);
      right.appendChild(countdown);
      right.appendChild(actions);

      li.appendChild(left); li.appendChild(right);
      remList.appendChild(li);

      // realtime countdown updater for this card
      function updateCountdown(){
        const now = new Date();
        const dt = new Date(r.time);
        const diff = dt - now;
        if(isNaN(diff)){ countdown.textContent=''; return; }
        if(diff <= 0){ countdown.textContent = 'Due now'; }
        else {
          const mins = Math.floor(diff / 60000);
          const secs = Math.floor((diff % 60000) / 1000);
          if(mins >= 60){ const hrs = Math.floor(mins/60); countdown.textContent = `${hrs}h ${mins%60}m`; }
          else if(mins >= 1){ countdown.textContent = `${mins}m ${secs}s`; }
          else { countdown.textContent = `${secs}s`; }
        }
      }
      updateCountdown();
      const iv = setInterval(updateCountdown, 1000);
      // clear interval when removed (best-effort)
      li.dataset.iv = iv;
    });
  } catch(e){
    emptyMsg.textContent = 'Error loading reminders';
    console.error(e);
  }
}

/* polling + notify when due */
let notifiedSet = new Set(JSON.parse(localStorage.getItem('notified_reminders')||'[]'));
function addNotified(id){ notifiedSet.add(String(id)); localStorage.setItem('notified_reminders', JSON.stringify(Array.from(notifiedSet))); }

async function pollAndNotify(){
  try{
    const items = await apiGET('/reminders');
    const now = new Date();
    for(const r of items){
      const dt = new Date(r.time);
      if(isNaN(dt)) continue;
      const diff = dt - now;
      if(diff <= 0 && !notifiedSet.has(String(r.id))){
        // notify
        if("Notification" in window && Notification.permission === "granted"){
          try{ new Notification(r.title, { body: `Scheduled for ${dt.toLocaleString()}` }); }catch{}
        }
        showToast(`${r.title} — scheduled for ${dt.toLocaleString()}`, 7000);
        addNotified(r.id);
      }
    }
  } catch(e){ console.error('poll err', e); }
}

/* clock */
function updateClock(){
  if(!clockDiv) return;
  const now = new Date();
  clockDiv.textContent = now.toLocaleString();
}
setInterval(updateClock, 1000);
updateClock();

/* request notification permission */
async function requestNotificationPermission(){
  if(!('Notification' in window)) return;
  if(Notification.permission === 'default') await Notification.requestPermission();
}

/* start polling + load */
async function start(){
  try{ await requestNotificationPermission(); }catch{}
  await loadReminders();
  await pollAndNotify();
  setInterval(async ()=>{ await pollAndNotify(); await loadReminders(); }, 15000);
}
window.addEventListener('load', ()=> start());
