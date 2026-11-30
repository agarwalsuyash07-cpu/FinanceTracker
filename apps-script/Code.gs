// HDFC alert emails → Supabase `ingest` Edge Function. Runs as you; secrets live in Script Properties.
// Labels are per message (Gmail advanced service): HDFC alerts share subjects, so Gmail threads them together.

const QUERY = 'from:alerts@hdfcbank.bank.in -label:fin/done after:2026/10/31';
const LABEL = 'fin/done';
const TIME_BUDGET_MS = 4.5 * 60 * 1000; // Apps Script kills a run at 6 min; the next trigger continues.

// Every 10 min: send new alerts, then the 10 pm reminder once a day.
function run() {
  const cfg = config_();
  sync_(cfg);
  remindIfDue_(cfg);
}

// Sends unlabelled alerts; labels each one only after HTTP 200.
function sync_(cfg) {
  const started = Date.now();
  const labelId = labelId_();
  const failed = new Set();
  let sent = 0;
  while (Date.now() - started < TIME_BUDGET_MS) {
    const ids = (Gmail.Users.Messages.list('me', { q: QUERY, maxResults: 100 }).messages || [])
      .map((m) => m.id).filter((id) => !failed.has(id));
    if (ids.length === 0) break;
    for (const id of ids) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      const res = post_(cfg, payload_(id));
      const code = res.getResponseCode();
      if (code === 200) {
        Gmail.Users.Messages.modify({ addLabelIds: [labelId] }, 'me', id);
        sent++;
      } else if (code === 401) {
        throw new Error('Ingest returned 401: INGEST_SECRET does not match the Supabase secret.');
      } else if (code >= 500) {
        console.warn(`Ingest ${code}, stopping; next run retries. ${res.getContentText().slice(0, 300)}`);
        return console.log(`sent=${sent} (stopped on server error)`);
      } else {
        failed.add(id); // 4xx: left unlabelled, retried next run
        console.warn(`Ingest ${code} for ${id}: ${res.getContentText().slice(0, 300)}`);
      }
    }
  }
  console.log(`sent=${sent} failed=${failed.size}`);
}

// First run after 22:00 IST asks the server to push tonight's reminder; a failure retries next run until midnight.
function remindIfDue_(cfg) {
  const now = new Date();
  if (Number(Utilities.formatDate(now, 'Asia/Kolkata', 'H')) < 22) return;
  const day = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd');
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('REMINDED_ON') === day) return;
  const res = post_(cfg, { remind: true });
  if (res.getResponseCode() !== 200) return console.warn(`Remind ${res.getResponseCode()}: ${res.getContentText().slice(0, 300)}`);
  props.setProperty('REMINDED_ON', day);
  console.log(`remind: ${res.getContentText()}`);
}

// Daily: real DB query so the free-tier project isn't paused as idle. Failure → Apps Script emails you.
function heartbeat() {
  const res = post_(config_(), { ping: true });
  if (res.getResponseCode() !== 200) throw new Error(`Heartbeat ${res.getResponseCode()}: ${res.getContentText()}`);
  console.log(res.getContentText());
}

// One-time: creates the label and (re)installs both triggers.
function setup() {
  config_();
  labelId_();
  for (const t of ScriptApp.getProjectTriggers()) {
    if (['run', 'heartbeat'].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger('run').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('heartbeat').timeBased().everyDays(1).atHour(9).create();
  console.log('Triggers installed: run every 10 min, heartbeat daily ~9:00 IST.');
}

function config_() {
  const p = PropertiesService.getScriptProperties();
  const url = p.getProperty('INGEST_URL');
  const secret = p.getProperty('INGEST_SECRET');
  if (!url || !secret) throw new Error('Set INGEST_URL and INGEST_SECRET in Project Settings → Script Properties.');
  return { url, secret };
}

function labelId_() {
  if (!GmailApp.getUserLabelByName(LABEL)) GmailApp.createLabel(LABEL);
  return Gmail.Users.Labels.list('me').labels.find((l) => l.name === LABEL).id;
}

function payload_(id) {
  const m = GmailApp.getMessageById(id);
  return { gmail_id: id, received_at: m.getDate().toISOString(), subject: m.getSubject(), body_plain: m.getPlainBody() };
}

function post_(cfg, body) {
  return UrlFetchApp.fetch(cfg.url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-ingest-secret': cfg.secret },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
}
