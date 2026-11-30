import React, { useMemo, useState } from 'react';
import { Download, Search, Plus, Lock, ShieldAlert } from 'lucide-react';
import * as E from '../engine.js';
import { Badge, StatusBadge, PriorityBadge, Button, Card, PageHead, Empty, Input, Select, TASK_TONE } from '../ui.jsx';
import { TYPES, TYPE_LIST, S, T } from '../data/config.js';
import { Users } from 'lucide-react';
import { P_TONE } from '../ui.jsx';
import { userById, ROLES } from '../data/people.js';
import { fmtDate, fmtDateTime, downloadCSV, daysFrom } from '../util.js';
import { AuditTable } from './Record.jsx';

const Mini = ({ r }) => { const f = E.flow(r); const c = E.stageIdx(r); const term = E.isTerminal(r); return <div className="mini-stage" title={term ? r.status : `Stage ${c + 1} of ${f.length}: ${f[c]?.label}`}>{f.map((s, i) => <i key={s.key} className={(term && r.status === S.CLOSED) || i < c ? 'on' : i === c ? (term ? 'stop' : 'cur') : ''} />)}</div>; };
const StageCell = ({ r }) => (E.isTerminal(r) ? <span className="small muted">{r.outcome || r.status}</span> : <span className="small">{E.stageDef(r).short || E.stageDef(r).label}</span>);
const TypeBadge = ({ r }) => <Badge tone={TYPES[r.type].tone || 'navy'}>{TYPES[r.type].label}</Badge>;

export function TaskTable({ tasks, open, limit }) {
  const list = limit ? tasks.slice(0, limit) : tasks;
  if (!list.length) return <Empty>Nothing is waiting for you right now.</Empty>;
  return (
    <div className="table-wrap"><table className="t"><thead><tr><th>Record</th><th>Your task</th><th>Progress</th><th></th></tr></thead>
      <tbody>{list.map((t, i) => (
        <tr key={i} className="click" onClick={() => open(t.rec.id, t.tab || (t.taskId ? 'actions' : undefined))}>
          <td><div className="cc-no">{t.rec.number}</div><div className="small muted">{TYPES[t.rec.type].label} · {t.rec.title}</div></td>
          <td><div className="strong">{t.title}</div><div className="small muted">{t.detail}</div>{t.urgency === 'overdue' && <Badge tone="red">Overdue</Badge>}{t.urgency === 'soon' && <Badge tone="orange">Due soon</Badge>}</td>
          <td><Mini r={t.rec} /><div className="small muted mt-s">{E.stageDef(t.rec)?.label}</div></td><td style={{ textAlign: 'right' }}><Button sm variant="primary">Open</Button></td></tr>))}</tbody></table></div>
  );
}

const HINT = {
  initiator: 'Raise QMS events, answer clarification requests from assessing departments, consolidate change-control actions, record responses and submit verified records for QA closure.',
  dept_head: 'Review / endorse records of your department, complete parallel impact assessments for your department, review investigation reports and your team’s extension requests.',
  ra_head: 'Regulatory review of changes (filing / customer approval), regulatory impact assessments and department reviews.',
  employee: 'Investigate when assigned, work your actions: update status, upload evidence, link records, submit for verification, request extensions; respond to audit observations.',
  qa_designee: 'QA screening and classification, select assessing departments, resolve “not acceptable” assessments, verify actions, lead audits.',
  qa_head: 'Approve (e-signature), resolve assessments, approve extensions, final QA closure, cancel / void with justification.',
  management: 'Oversight of records, critical alerts, overdue actions and reports.', admin: 'Configure workflows, assessment departments, reminders, escalation and rules.', auditor: 'Read-only inspection of records and the audit trail.',
};

export function Dashboard({ ctx, records, tasks, open, go }) {
  const vis = records.filter((r) => E.canView(r, ctx.user));
  const active = vis.filter((r) => r.status !== S.CLOSED);
  const odAll = vis.flatMap((r) => r.tasks.filter((t) => E.isOverdue(t, ctx.now)).map((t) => ({ r, t })));
  const extPend = vis.flatMap((r) => r.tasks.filter((t) => E.pendingExt(t)));
  const pa = vis.filter((r) => !E.isTerminal(r) && E.stageDef(r).kind === 'parallel').flatMap((r) => E.parallelOf(r, r.stage).participants.filter((p) => !E.FINAL_P.includes(p.status)));
  const events = vis.flatMap((r) => r.history.map((h) => ({ ...h, number: r.number, rid: r.id }))).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 8);
  const byStage = [S.DRAFT, S.RETURNED, S.UNDER_REVIEW, S.PENDING_APPROVAL, S.APPROVED, S.IN_PROGRESS, S.PENDING_VERIFICATION, S.VERIFIED, S.FINAL_QA_REVIEW].map((s, i) => ({ n: i + 1, name: s, n2: active.filter((r) => r.status === s).length }));
  const max = Math.max(1, ...byStage.map((s) => s.n2));
  const first = ctx.user.name.replace('Dr. ', '').split(' ')[0];
  return (
    <>
      <PageHead title={`Welcome, ${first}`} sub={`${ctx.user.title} · ${ROLES[ctx.user.roleId].label}`} right={ctx.user.roleId !== 'auditor' && ctx.user.roleId !== 'admin' && ctx.user.roleId !== 'management' && <Button variant="primary" icon={Plus} onClick={() => go('/create')}>Create QMS record</Button>} />
      <div className="banner info mb"><div><b>Your role in the workflow:</b> {HINT[ctx.user.roleId] || HINT.dept_head}</div></div>
      <div className="grid g4 mb">
        <div className="card kpi"><div className="l">My tasks</div><div className="v">{tasks.length}</div><div className="s">waiting for you</div></div>
        <div className="card kpi"><div className="l">Open QMS records</div><div className="v">{active.length}</div><div className="s">across all types</div></div>
        <div className="card kpi"><div className="l">Overdue actions</div><div className="v" style={{ color: odAll.length ? 'var(--danger)' : undefined }}>{odAll.length}</div><div className="s">auto-escalated</div></div>
        <div className="card kpi click" onClick={() => go('/assessments')}><div className="l">Impact assessments open</div><div className="v">{pa.length}</div><div className="s">parallel, across departments</div></div>
      </div>
      <div className="grid g-main">
        <Card title="My tasks" sub="Everything waiting for your action" right={tasks.length > 6 && <Button sm variant="ghost" onClick={() => go('/tasks')}>View all</Button>} pad={false}><TaskTable tasks={tasks} open={open} limit={6} /></Card>
        <div className="col" style={{ gap: 16 }}>
          <Card title="Workflow overview" sub="Open records by lifecycle status">{byStage.filter((s) => s.n2).map((s) => <div key={s.n} style={{ marginBottom: 10 }}><div className="row between small"><span>{s.name}</span><b>{s.n2}</b></div><div className="bar"><i style={{ width: `${(s.n2 / max) * 100}%` }} /></div></div>)}</Card>
          <Card title="Recent activity">{events.map((e) => <div key={e.id} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', cursor: 'pointer' }} onClick={() => open(e.rid)}><b>{e.number}</b> · {e.activity}<div className="muted">{e.user} · {fmtDateTime(e.at)}</div></div>)}</Card>
        </div>
      </div>
    </>
  );
}

export function Register({ records, ctx, open }) {
  const [q, setQ] = useState(''); const [ty, setTy] = useState('all'); const [st, setSt] = useState('All');
  const list = records.filter((r) => (ty === 'all' || r.type === ty) && (st === 'All' || r.status === st) && (!q || (r.number + r.title + r.initiatorName).toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHead title="QMS Records" sub="Deviation, CAPA, Change Control, Complaint, Audit and configurable QMS events – each on its own workflow template" />
      <div className="row wrap mb">{[{ key: 'all', label: 'All' }, ...TYPE_LIST].map((t) => <button key={t.key} className={`btn sm ${ty === t.key ? 'primary' : ''}`} onClick={() => setTy(t.key)}>{t.label} <span style={{ opacity: 0.7 }}>({t.key === 'all' ? records.length : records.filter((r) => r.type === t.key).length})</span></button>)}</div>
      <Card pad={false}>
        <div className="row wrap" style={{ padding: 14, borderBottom: '1px solid var(--line)' }}>
          <div className="grow" style={{ position: 'relative', minWidth: 240 }}><Search size={16} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--muted)' }} /><Input style={{ paddingLeft: 32 }} placeholder="Search by number, title or initiator" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Select style={{ width: 220 }} value={st} onChange={(e) => setSt(e.target.value)}><option>All</option>{Object.values(S).map((s) => <option key={s}>{s}</option>)}</Select>
        </div>
        <div className="table-wrap"><table className="t"><thead><tr><th>Number</th><th>Title</th><th>Type</th><th>Priority</th><th>Progress / stage</th><th>Status</th><th>Target</th><th>With</th></tr></thead>
          <tbody>{list.map((r) => { const ok = E.canView(r, ctx.user); const od = r.tasks.filter((t) => E.isOverdue(t, ctx.now)).length; return (
            <tr key={r.id} className="click" onClick={() => open(r.id)}>
              <td className="cc-no">{r.number}</td><td style={{ maxWidth: 320 }}>{ok ? r.title : <span className="muted"><Lock size={12} /> Restricted record</span>}</td><td><TypeBadge r={r} /></td><td><PriorityBadge p={r.priority} /></td><td><Mini r={r} /><div className="mt-s"><StageCell r={r} /></div></td>
              <td><StatusBadge status={r.status} />{od > 0 && <div><Badge tone="red">{od} overdue</Badge></div>}</td><td>{fmtDate(r.targetDate)}</td><td className="small" style={{ maxWidth: 240 }}>{ok ? E.journeyOf(r, ctx.now).here.who : '—'}</td></tr>); })}</tbody></table></div>
        {!list.length && <Empty>No records match the filters.</Empty>}
      </Card>
    </>
  );
}

export function ActionTracker({ records, ctx, open }) {
  const [f, setF] = useState('all');
  const rows = records.filter((r) => E.canView(r, ctx.user)).flatMap((r) => r.tasks.filter((t) => t.status !== T.PLANNED).map((t) => ({ r, t })));
  const list = rows.filter(({ t }) => f === 'all' || (f === 'over' && E.isOverdue(t, ctx.now)) || (f === 'soon' && [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status) && daysFrom(t.target, ctx.now) >= 0 && daysFrom(t.target, ctx.now) <= 7) || (f === 'ver' && t.status === T.PENDING_VERIFICATION) || (f === 'ext' && E.pendingExt(t)));
  const cnt = (k) => rows.filter(({ t }) => (k === 'over' ? E.isOverdue(t, ctx.now) : k === 'ver' ? t.status === T.PENDING_VERIFICATION : k === 'ext' ? E.pendingExt(t) : true)).length;
  return (
    <>
      <PageHead title="Action Tracker" sub="All actions with target dates, overdue days and extension status" right={<Button icon={Download} onClick={() => downloadCSV('actions.csv', [['Record', 'Action', 'Description', 'Owner', 'Department', 'Priority', 'Original target', 'Active target', 'Status'], ...rows.map(({ r, t }) => [r.number, t.id, t.description, userById(t.ownerId)?.name, t.department, t.priority, t.originalTarget, t.target, t.status])])}>Export CSV</Button>} />
      <div className="row wrap mb">{[['all', 'All'], ['over', 'Overdue'], ['soon', 'Due within 7 days'], ['ver', 'Pending verification'], ['ext', 'Extension pending']].map(([k, l]) => <button key={k} className={`btn sm ${f === k ? 'primary' : ''}`} onClick={() => setF(k)}>{l}{['over', 'ver', 'ext', 'all'].includes(k) ? ` (${cnt(k)})` : ''}</button>)}</div>
      <Card pad={false}><div className="table-wrap"><table className="t"><thead><tr><th>Record</th><th>Action</th><th>Owner</th><th>Priority</th><th>Original → active target</th><th>Status</th></tr></thead>
        <tbody>{list.map(({ r, t }) => { const od = E.isOverdue(t, ctx.now); const pe = E.pendingExt(t); return <tr key={r.id + t.id} className="click" onClick={() => open(r.id, 'actions')}><td className="cc-no">{r.number}<div className="small muted">{t.id}</div></td><td>{t.description}</td><td>{userById(t.ownerId)?.name}<div className="small muted">{t.department}</div></td><td><PriorityBadge p={t.priority} /></td><td>{fmtDate(t.originalTarget)}{t.target !== t.originalTarget && <> → <b>{fmtDate(t.target)}</b></>}</td><td><div className="row wrap"><Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>{od && <Badge tone="red">OVERDUE {E.overdueDays(t, ctx.now)}d</Badge>}{pe && <Badge tone="orange">Extension: {pe.status.replace('Pending ', '')}</Badge>}</div></td></tr>; })}</tbody></table></div>{!list.length && <Empty>No actions in this view.</Empty>}</Card>
    </>
  );
}

export function ExtensionsPage({ records, ctx, open }) {
  const rows = records.filter((r) => E.canView(r, ctx.user)).flatMap((r) => r.tasks.flatMap((t) => t.extensions.map((x) => ({ r, t, x }))));
  return (
    <>
      <PageHead title="Extension Requests" sub="Initiated by the Action Owner → reviewed by the Owner’s Department Head → approved by the QA Head. Original target dates are never overwritten." />
      <Card pad={false}>{!rows.length ? <Empty>No extension requests yet.</Empty> : <div className="table-wrap"><table className="t"><thead><tr><th>Record / action</th><th>Original</th><th>Revised (proposed)</th><th>Reason</th><th>Route</th><th>Status</th><th></th></tr></thead>
        <tbody>{rows.map(({ r, t, x }) => { const tp = E.taskPerms(r, t, ctx); const mine = (tp.extReview && E.pendingExt(t) === t.extensions.find((e) => e.id === x.id)) || (tp.extApprove && E.pendingExt(t)?.id === x.id);
          return <tr key={r.id + t.id + x.id}><td><div className="cc-no">{r.number} · {t.id}</div><div className="small muted">{t.description}</div></td><td>{fmtDate(x.originalTarget)}</td><td>{fmtDate(x.proposedDate)}</td><td>{x.reason}<div className="small muted">{x.requestedBy}, {fmtDate(x.requestedAt)}</div></td>
            <td className="small"><div>{x.reviewedBy ? '✓' : '○'} Dept Head review{x.reviewedBy ? ` – ${x.reviewedBy}` : ''}</div><div>{x.decidedBy ? '✓' : '○'} QA Head approval{x.decidedBy ? ` – ${x.decidedBy}` : ''}</div></td>
            <td><Badge tone={x.status === 'Approved' ? 'green' : ['Rejected', 'Returned'].includes(x.status) ? 'red' : 'orange'}>{x.status}</Badge></td><td><Button sm variant={mine ? 'primary' : ''} onClick={() => open(r.id, 'actions')}>{mine ? 'Decide' : 'Open'}</Button></td></tr>; })}</tbody></table></div>}</Card>
    </>
  );
}

export function Reports({ records, ctx, open }) {
  const [tab, setTab] = useState('overview');
  const vis = records.filter((r) => E.canView(r, ctx.user));
  const tasks = vis.flatMap((r) => r.tasks.map((t) => ({ r, t })));
  const od = tasks.filter(({ t }) => E.isOverdue(t, ctx.now));
  const exts = tasks.flatMap(({ t }) => t.extensions);
  const closed = vis.filter((r) => r.closedAt);
  const avg = closed.length ? Math.round(closed.reduce((s, r) => s + (new Date(r.closedAt) - new Date(r.initiatedAt)) / 86400000, 0) / closed.length) : 0;
  const byDept = {}; od.forEach(({ t }) => { byDept[t.department] = (byDept[t.department] || 0) + 1; });
  const Bar = ({ label, n, max }) => <div style={{ marginBottom: 10 }}><div className="row between small"><span>{label}</span><b>{n}</b></div><div className="bar"><i style={{ width: `${(n / Math.max(1, max)) * 100}%` }} /></div></div>;
  return (
    <>
      <PageHead title="Reports and Analytics" sub="Live from the QMS register" />
      <div className="card"><div className="tabs">{[['overview', 'Overview'], ['over', `Overdue actions (${od.length})`], ['ext', `Extension history (${exts.length})`]].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="card-b">
          {tab === 'overview' && <div className="grid g3"><div className="card pad"><div className="section-t">Records by type</div>{TYPE_LIST.map((t) => <Bar key={t.key} label={t.label} n={vis.filter((r) => r.type === t.key).length} max={vis.length} />)}</div>
            <div className="card pad"><div className="section-t">Records by status</div>{Object.values(S).map((s) => { const n = vis.filter((r) => r.status === s).length; return n ? <Bar key={s} label={s} n={n} max={vis.length} /> : null; })}</div>
            <div className="card pad"><div className="section-t">Key figures</div><dl className="kv" style={{ gridTemplateColumns: '1fr auto' }}><dt>Average time to closure</dt><dd><b>{avg} days</b></dd><dt>Overdue actions</dt><dd><b>{od.length}</b></dd><dt>Extension requests</dt><dd><b>{exts.length}</b></dd><dt>Extensions approved</dt><dd><b>{exts.filter((e) => e.status === 'Approved').length}</b></dd><dt>Actions pending verification</dt><dd><b>{tasks.filter(({ t }) => t.status === T.PENDING_VERIFICATION).length}</b></dd></dl></div></div>}
          {tab === 'over' && (od.length ? <table className="t"><thead><tr><th>Record</th><th>Action</th><th>Owner</th><th>Department</th><th>Target</th><th>Overdue by</th></tr></thead><tbody>{od.map(({ r, t }) => <tr key={r.id + t.id} className="click" onClick={() => open(r.id, 'actions')}><td className="cc-no">{r.number}</td><td>{t.id} · {t.description}</td><td>{userById(t.ownerId)?.name}</td><td>{t.department}</td><td>{fmtDate(t.target)}</td><td><Badge tone="red">{E.overdueDays(t, ctx.now)} days</Badge></td></tr>)}</tbody></table> : <Empty>No overdue actions.</Empty>)}
          {tab === 'ext' && (exts.length ? <table className="t"><thead><tr><th>Record</th><th>Original</th><th>Revised</th><th>Requested by</th><th>Reviewed by</th><th>Decided by</th><th>Status</th></tr></thead><tbody>{tasks.flatMap(({ r, t }) => t.extensions.map((x) => <tr key={r.id + t.id + x.id}><td className="cc-no">{r.number} · {t.id}</td><td>{fmtDate(x.originalTarget)}</td><td>{fmtDate(x.proposedDate)}</td><td>{x.requestedBy}</td><td>{x.reviewedBy || '—'}</td><td>{x.decidedBy ? `${x.decidedBy} (${fmtDate(x.decidedAt)})` : '—'}</td><td><Badge tone={x.status === 'Approved' ? 'green' : 'orange'}>{x.status}</Badge></td></tr>))}</tbody></table> : <Empty>No extension requests.</Empty>)}
        </div></div>
    </>
  );
}

export function AuditPage({ records, admin }) {
  const [q, setQ] = useState('');
  const ev = useMemo(() => [...records.flatMap((r) => r.history.map((h) => ({ ...h, number: r.number }))), ...admin.map((a) => ({ id: a.id, at: a.at, number: 'System', user: a.actor, role: 'Administrator', activity: a.action, prev: '—', next: '—', comment: a.detail }))].sort((a, b) => (a.at < b.at ? 1 : -1)), [records, admin]);
  const list = ev.filter((e) => !q || JSON.stringify(e).toLowerCase().includes(q.toLowerCase())).slice(0, 300);
  return (
    <>
      <PageHead title="Audit Trail" sub="Mandatory, time-stamped record of every activity across all QMS records (read-only)" right={<Button icon={Download} onClick={() => downloadCSV('audit-trail.csv', [['Date/time', 'Record', 'User', 'Activity', 'Prev', 'New', 'Comment'], ...ev.map((e) => [e.at, e.number, e.user, e.activity, e.prev, e.next, e.comment])])}>Export CSV</Button>} />
      <Card pad={false}><div style={{ padding: 14, borderBottom: '1px solid var(--line)' }}><Input placeholder="Filter by user, record or activity" value={q} onChange={(e) => setQ(e.target.value)} /></div><AuditTable rows={list} showRec /></Card>
    </>
  );
}

// ------------------------------------------------------------------ parallel impact assessments across all records
export function AssessmentsPage({ records, ctx, open }) {
  const [f, setF] = useState('open');
  const rows = records.filter((r) => E.canView(r, ctx.user)).flatMap((r) => E.flow(r).filter((s) => s.kind === 'parallel').flatMap((s) => E.parallelOf(r, s.key).participants.map((p) => ({ r, s, p, current: r.stage === s.key && !E.isTerminal(r) }))));
  const today = E.isoDate(ctx.now);
  const list = rows.filter(({ p, current }) => (f === 'open' ? current && !E.FINAL_P.includes(p.status) : f === 'mine' ? current && p.userId === ctx.user.id && p.status === 'Pending' : f === 'over' ? current && p.status === 'Pending' && p.due < today : true));
  const groups = {};
  list.forEach((x) => { (groups[x.r.id + x.s.key] ||= { r: x.r, s: x.s, items: [] }).items.push(x); });
  const cnt = (k) => rows.filter(({ p, current }) => (k === 'open' ? current && !E.FINAL_P.includes(p.status) : k === 'mine' ? current && p.userId === ctx.user.id && p.status === 'Pending' : k === 'over' ? current && p.status === 'Pending' && p.due < today : true)).length;
  return (
    <>
      <PageHead title="Impact Assessments" sub="Parallel departmental impact assessments and parallel investigations – every designated department works at the same time; the record moves on automatically when all are complete" />
      <div className="row wrap mb">{[['open', 'Open'], ['mine', 'Waiting for me'], ['over', 'Overdue'], ['all', 'All (incl. completed)']].map(([k, l]) => <button key={k} className={`btn sm ${f === k ? 'primary' : ''}`} onClick={() => setF(k)}>{l} ({cnt(k)})</button>)}</div>
      {!Object.keys(groups).length ? <Card><Empty>No assessments in this view.</Empty></Card> : <div className="col" style={{ gap: 14 }}>{Object.values(groups).map(({ r, s, items }) => {
        const all = E.parallelOf(r, s.key).participants; const done = all.filter((p) => E.FINAL_P.includes(p.status)).length;
        return (
          <Card key={r.id + s.key} title={<span className="row"><Users size={16} /> <span className="cc-no">{r.number}</span> · {s.label}</span>} sub={r.title} right={<div className="row"><span className="small"><b>{done}/{all.length}</b> complete</span><Button sm variant="primary" onClick={() => open(r.id, 'assessments')}>Open board</Button></div>} pad={false}>
            <table className="t"><thead><tr><th>Department / investigator</th><th>Assessor</th><th>Status</th><th>Decision</th><th>Due</th><th>Actions proposed</th></tr></thead><tbody>{items.map(({ p }) => <tr key={p.id} className="click" onClick={() => open(r.id, 'assessments')}><td className="strong">{p.label}</td><td>{userById(p.userId)?.name}</td><td><Badge tone={P_TONE[p.status]}>{p.status}</Badge>{p.round > 1 && <div className="small muted">round {p.round}</div>}</td><td className="small">{p.decision || '—'}{p.comment && <div className="muted">{p.comment}</div>}</td><td>{fmtDate(p.due)}{p.status === 'Pending' && p.due < today && <div><Badge tone="red">Overdue</Badge></div>}</td><td>{p.actions?.length || 0}</td></tr>)}</tbody></table>
          </Card>);
      })}</div>}
    </>
  );
}
