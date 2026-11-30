import React, { useEffect, useRef, useState, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import * as E from './engine.js';
import { makeCtx } from './ctx.js';
import { loadDB, saveDB, resetDB } from './store.js';
import { USERS, userById } from './data/people.js';
import { ESignModal, PageHead, Card } from './ui.jsx';
import { Sidebar, Topbar, Login, PopupStack } from './views/Shell.jsx';
import { Dashboard, Register, TaskTable, ActionTracker, ExtensionsPage, Reports, AuditPage, AssessmentsPage } from './views/Pages.jsx';
import Record from './views/Record.jsx';
import Create from './views/Create.jsx';
import { Notifications } from './views/Notify.jsx';
import Admin from './views/Admin.jsx';
import Guide from './views/Guide.jsx';

const parse = () => (window.location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);
const nowOf = (d) => new Date(Date.now() + (d.demoOffset || 0) * 86400000);

export default function App() {
  const [db, setDbRaw] = useState(null);
  const [uid, setUid] = useState(() => sessionStorage.getItem('eqms_user') || null);
  const [route, setRoute] = useState(parse());
  const [toast, setToast] = useState(null);
  const [sign, setSign] = useState(null);
  const dbRef = useRef(null);

  const setDb = useCallback((fn) => { const next = typeof fn === 'function' ? fn(dbRef.current) : fn; dbRef.current = next; setDbRaw(next); saveDB(next); }, []);
  const runSched = (d) => {
    const outbox = []; const ctx = makeCtx(E.SYSTEM, { settings: d.settings, counters: d.counters, now: nowOf(d), outbox, records: d.records });
    let records = d.records.map((r) => E.schedule(r, ctx));
    const rel = E.resolveDeps(records, ctx); if (rel.length) records = records.map((r) => rel.find((x) => x.id === r.id) || r);
    return { next: { ...d, records, notifications: [...outbox.reverse(), ...d.notifications] }, count: outbox.length };
  };
  useEffect(() => { loadDB().then((d) => { const { next } = runSched(d); dbRef.current = next; setDbRaw(next); saveDB(next); }); }, []);
  useEffect(() => { const h = () => setRoute(parse()); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), toast.type === 'error' ? 7000 : 8000); return () => clearTimeout(t); } }, [toast]);
  const notify = useCallback((message, type = 'ok', lines = []) => setToast({ message, type, lines }), []);
  const go = (p) => { window.location.hash = p; };

  if (!db) return <div style={{ padding: 40 }}>Loading…</div>;
  const user = uid ? userById(uid) : null;
  if (!user) return <Login onLogin={(id) => { sessionStorage.setItem('eqms_user', id); setUid(id); go('/'); }} />;

  const now = nowOf(db);
  const mkctx = (u = user, outbox = []) => makeCtx(u, { settings: dbRef.current.settings, counters: dbRef.current.counters, now: nowOf(dbRef.current), outbox, records: dbRef.current.records });
  const ctx = mkctx();
  const records = db.records;
  const commit = (rec, outbox, created = []) => setDb((d) => {
    let records = d.records.some((r) => r.id === rec.id) ? d.records.map((r) => (r.id === rec.id ? rec : r)) : [rec, ...d.records];
    records = [...created.filter((c) => !records.some((r) => r.id === c.id)), ...records];
    const out = [...outbox];
    const rel = E.resolveDeps(records, makeCtx(E.SYSTEM, { settings: d.settings, counters: d.counters, now: nowOf(d), outbox: out, records }));
    if (rel.length) records = records.map((r) => rel.find((x) => x.id === r.id) || r);
    return { ...d, records, notifications: [...out.slice().reverse(), ...d.notifications] };
  });

  // Run an engine function: validate first (dry run), ask for e-signature if required, then commit + notify
  const perform = (rec, fn, args, opts = {}) => {
    const live = dbRef.current.records.find((r) => r.id === rec.id) || rec;
    const outbox = []; const c = mkctx(user, outbox);
    const snap = JSON.stringify(dbRef.current.counters);
    let next;
    try { next = fn(live, c, ...args); } catch (e) { if (e instanceof E.WorkflowError) { notify(e.message, 'error'); return false; } throw e; }
    const finish = () => {
      commit(next, outbox, c.created);
      const who = [...new Set(outbox.map((n) => userById(n.to)?.name))].filter(Boolean);
      const nx = E.journeyOf(next, c.now);
      const here = E.isTerminal(next) ? nx.here : nx.next;
      notify(opts.success || 'Saved', 'ok', [who.length ? `✉ Email + pop-up sent to: ${who.join(', ')}` : '', c.created.length ? `🔗 Linked record(s) raised: ${c.created.map((x) => x.number).join(', ')}` : '', E.isTerminal(next) ? `■ ${here.title}` : `→ Now: ${nx.here.title} (${nx.here.who})`].filter(Boolean));
      opts.after?.(next);
    };
    if (opts.sign) { setSign({ meaning: opts.sign, summary: opts.summary || 'Confirm this action', onConfirm: () => { setSign(null); finish(); }, onCancel: () => { dbRef.current.counters = JSON.parse(snap); setSign(null); } }); return undefined; }
    finish();
    return true;
  };
  const createRecord = (form, submitNow) => {
    const outbox = []; const c = mkctx(user, outbox);
    let r;
    try { r = E.createRecord(c, form); if (submitNow) r = E.submit(r, c); } catch (e) { if (e instanceof E.WorkflowError) { notify(e.message, 'error'); return; } throw e; }
    commit(r, outbox);
    const who = [...new Set(outbox.map((n) => userById(n.to)?.name))].filter(Boolean);
    const nx = E.journeyOf(r, c.now).here;
    notify(submitNow ? `${r.number} created and submitted` : `${r.number} saved as draft`, 'ok', [who.length ? `✉ Email + pop-up sent to: ${who.join(', ')}` : '', `→ Now: ${nx.title} (${nx.who})`].filter(Boolean));
    go('/record/' + r.id);
  };
  const setOffset = (n) => { const { next, count } = runSched({ ...dbRef.current, demoOffset: n }); setDb(next); notify(n === 0 ? 'Demo date reset to today' : `Demo date moved to ${nowOf(next).toDateString()}`, 'ok', [`${count} reminder / alert / escalation notification(s) generated`]); };

  const tasks = E.tasksFor(records, ctx);
  const taskCounts = Object.fromEntries(USERS.map((u) => [u.id, E.tasksFor(records, mkctx(u)).length]));
  const myNotes = db.notifications.filter((n) => n.to === user.id);
  const popups = myNotes.filter((n) => !n.popupShown);
  const markNote = (n, patch) => setDb((d) => ({ ...d, notifications: d.notifications.map((x) => (x.id === n.id ? { ...x, ...patch } : x)) }));
  const openRec = (id, tab) => go(`/record/${id}${tab ? '/' + tab : ''}`);
  const openNote = (n) => { markNote(n, { read: true, popupShown: true }); openRec(n.recId, n.tab || (n.taskId ? 'actions' : undefined)); };
  const switchTo = (id, p) => { sessionStorage.setItem('eqms_user', id); setUid(id); go(p || '/'); };

  const [page, a, b] = route;
  const rec = page === 'record' ? records.find((r) => r.id === a) : null;
  const names = { assessments: 'Impact Assessments', tasks: 'My Tasks', records: 'QMS Records', create: 'Create QMS Record', actions: 'Action Tracker', extensions: 'Extension Requests', reports: 'Reports', audit: 'Audit Trail', notifications: 'Notifications & Email', admin: 'Administration', guide: 'Demo Guide' };
  const crumb = page === 'record' ? `QMS Record · ${rec?.number || ''}` : names[page] || 'Dashboard';
  const tab = b && b !== 'edit' ? b : (rec && E.stageDef(rec)?.kind === 'parallel' ? 'assessments' : 'details');
  const common = { ctx, records, perform, refs: db.refs };

  let view;
  if (page === 'record' && rec) {
    if (!E.canView(rec, user)) view = <Card className="pad"><div className="col" style={{ alignItems: 'center', padding: 30 }}><ShieldAlert size={36} color="var(--danger)" /><h2>You do not have permission to open this record</h2><div className="muted">{rec.number} is an access-restricted {rec.type} record. Contact QA for access.</div><button className="btn" onClick={() => window.history.back()}>Go back</button></div></Card>;
    else if (b === 'edit') view = <Create {...common} rec={rec} onCancel={() => go('/record/' + rec.id)} />;
    else view = <Record key={rec.id} {...common} rec={rec} allRecords={records} tab={tab} setTab={(t) => go(`/record/${rec.id}/${t}`)} onBack={() => window.history.back()} onEdit={() => go(`/record/${rec.id}/edit`)} open={(r) => { if (!E.canView(r, user)) notify(`You do not have permission to open ${r.number}.`, 'error'); else openRec(r.id); }} />;
  } else if (page === 'create') view = <Create {...common} onCreate={createRecord} onCancel={() => go('/')} />;
  else if (page === 'tasks') view = <><PageHead title="My Tasks" sub="Everything waiting for you across all QMS records – reviews, approvals, actions, verifications and extensions" /><Card pad={false}><TaskTable tasks={tasks} open={openRec} /></Card></>;
  else if (page === 'records') view = <Register records={records} ctx={ctx} open={openRec} />;
  else if (page === 'assessments') view = <AssessmentsPage records={records} ctx={ctx} open={openRec} />;
  else if (page === 'actions') view = <ActionTracker records={records} ctx={ctx} open={openRec} />;
  else if (page === 'extensions') view = <ExtensionsPage records={records} ctx={ctx} open={openRec} />;
  else if (page === 'reports') view = <Reports records={records} ctx={ctx} open={openRec} />;
  else if (page === 'audit') view = <AuditPage records={records} admin={db.admin} />;
  else if (page === 'notifications') view = <Notifications ctx={ctx} notes={db.notifications} open={openNote} />;
  else if (page === 'admin') view = <Admin ctx={ctx} db={db} setDb={setDb} toast={notify} onReset={() => { const d = resetDB(); dbRef.current = d; setDbRaw(d); saveDB(d); notify('Demo data reset'); go('/'); }} />;
  else if (page === 'guide') view = <Guide switchTo={switchTo} />;
  else view = <Dashboard ctx={ctx} records={records} tasks={tasks} open={openRec} go={go} />;

  const nav = page === 'record' ? 'records' : page || 'dashboard';
  return (
    <div className="shell">
      <Sidebar page={nav} go={go} roleId={user.roleId} taskCount={tasks.length} unread={myNotes.filter((n) => !n.read).length} />
      <div className="main">
        <Topbar crumb={crumb} user={user} now={now} offset={db.demoOffset || 0} setOffset={setOffset} myNotes={myNotes} openNote={openNote} switchUser={(id) => switchTo(id, '/')} signOut={() => { sessionStorage.removeItem('eqms_user'); setUid(null); }} taskCounts={taskCounts} go={go} />
        <main className="content">{page === 'record' && !rec ? <div className="empty">Record not found.</div> : view}</main>
      </div>
      <PopupStack notes={popups} onOpen={openNote} onDismiss={(n) => markNote(n, { popupShown: true })} onDismissAll={() => setDb((d) => ({ ...d, notifications: d.notifications.map((x) => (x.to === user.id ? { ...x, popupShown: true } : x)) }))} />
      {sign && <ESignModal user={user} meaning={sign.meaning} summary={sign.summary} onConfirm={sign.onConfirm} onCancel={sign.onCancel || (() => setSign(null))} />}
      {toast && <div className={`toast ${toast.type === 'error' ? 'error' : ''}`}>{toast.type === 'error' ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}<div><div className="strong">{toast.message}</div>{toast.lines?.map((l, i) => <div key={i} className="small" style={{ opacity: 0.92 }}>{l}</div>)}</div></div>}
    </div>
  );
}
