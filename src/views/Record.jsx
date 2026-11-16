import React, { useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Undo2, XCircle, ShieldCheck, Plus, Link2, Paperclip, Download, Clock, Send, Lock, Pencil, ExternalLink, FileText, AlertTriangle, MessageSquare } from 'lucide-react';
import * as E from '../engine.js';
import { Badge, StatusBadge, PriorityBadge, Button, Card, Banner, Field, Input, TextArea, Select, FilePicker, Modal, Empty, TASK_TONE } from '../ui.jsx';
import { TYPES, STAGES, S, T, PRIORITIES, ATTACHMENT_TYPES } from '../data/config.js';
import { USERS, EMPLOYEES, userById } from '../data/people.js';
import { fmtDate, fmtDateTime, downloadCSV, cx, daysFrom } from '../util.js';

// ------------------------------------------------------------------ tracker + "where are we" guide
export function Tracker({ rec }) {
  const cur = E.stageOf(rec);
  return (
    <div className="tracker">
      {STAGES.map((s) => {
        const st = rec.status === S.CLOSED || s.n < cur ? 'done' : s.n === cur ? 'current' : '';
        return <div key={s.n} className={cx('step', st)}><div className="dot">{st === 'done' ? <Check size={16} /> : s.n}</div><div className="nm">{s.name}</div><div className="sub">{s.flow}</div></div>;
      })}
    </div>
  );
}
export function Journey({ rec, now }) {
  const j = E.journeyOf(rec, now);
  return (
    <div className="journey">
      <div className="done"><div className="h">✔ Done so far</div>{j.done.slice(-5).map((m, i) => <div key={i} className="ms"><i>✓</i><span>{m.label}<span className="muted"> · {m.by}, {fmtDate(m.at)}</span></span></div>)}</div>
      <div className="here"><div className="h">● You are here</div><div className="strong">{j.here.title}</div><div className="small muted mt-s">With: <b>{j.here.who}</b></div></div>
      <div className="next"><div className="h">→ Next step</div><div className="strong">{j.next.title}</div><div className="small muted mt-s">Owner: <b>{j.next.who}</b> · notified by email + pop-up</div></div>
    </div>
  );
}

const Panel = ({ title, sub, tone = '', children }) => <div className={`card action-panel ${tone}`}><div className="card-h"><div><h2>{title}</h2>{sub && <div className="muted small">{sub}</div>}</div></div><div className="card-b col" style={{ gap: 14 }}>{children}</div></div>;

// ------------------------------------------------------------------ role panels
function Panels({ rec, ctx, perm, perform, setTab, onEdit }) {
  const [c, setC] = useState('');
  const out = [];
  const ret = rec.comments.filter((x) => x.kind === 'return').slice(-1)[0];
  if (perm.edit) out.push(<Panel key="e" title={rec.status === S.RETURNED ? 'Your action: revise and resubmit' : 'Your action: complete and submit for review'} sub={rec.status === S.RETURNED ? 'Previous comments and revision history stay available' : 'Step 1–2 · optionally plan the actions, then submit to your Department Head'}>
    {ret && <Banner tone="warn" icon={Undo2}><b>{ret.by} returned this record (revision {ret.revision}):</b> {ret.text}</Banner>}
    <div className="row wrap"><Button variant="primary" icon={Pencil} onClick={onEdit}>{rec.status === S.RETURNED ? 'Edit and resubmit' : 'Edit and submit'}</Button><Button onClick={() => setTab('actions')}>Plan actions</Button></div></Panel>);
  if (perm.review) out.push(<Panel key="r" title="Your action: Department Head review" sub="Step 3 · review the complete record, add comments / recommendations, then decide">
    <Banner tone="info">User / Department Head Review is separate from Formal Approval. Recommending sends the record to the QA Head for approval.</Banner>
    <Field label="Comments / recommendations" help="Mandatory if returning for revision."><TextArea value={c} onChange={(e) => setC(e.target.value)} /></Field>
    <div className="row wrap"><Button variant="primary" icon={CheckCircle2} onClick={() => perform(rec, E.reviewDecision, [{ decision: 'recommend', comment: c }], { success: 'Recommended for formal approval' })}>Recommend for Formal Approval</Button><Button icon={Undo2} onClick={() => perform(rec, E.reviewDecision, [{ decision: 'return', comment: c }], { success: 'Returned for revision' })}>Return for Revision</Button></div></Panel>);
  if (perm.approve) out.push(<Panel key="a" title="Your action: formal approval" sub="Step 4 · approve to activate the actions, or reject with comments">
    <div className="small muted">Review the record, the Department Head's recommendation and planned actions ({rec.tasks.length}).</div>
    <Field label="Approval comments" help="Mandatory when rejecting."><TextArea value={c} onChange={(e) => setC(e.target.value)} /></Field>
    <div className="row wrap"><Button variant="success" icon={ShieldCheck} onClick={() => perform(rec, E.approvalDecision, [{ decision: 'approve', comment: c }], { sign: 'Formal approval', summary: `Approve ${rec.number}`, success: 'Approved' })}>Approve</Button><Button variant="danger" icon={XCircle} onClick={() => perform(rec, E.approvalDecision, [{ decision: 'reject', comment: c }], { success: 'Rejected – returned to initiator' })}>Reject</Button></div></Panel>);
  if (rec.status === S.APPROVED && perm.addTask) out.push(<Panel key="t" title="Your action: create and assign actions" sub="Steps 5–6 · each action needs an owner, priority, target date, required documents and verification requirement">
    <Button variant="primary" icon={Plus} onClick={() => setTab('actions')}>Create actions</Button></Panel>);
  if (perm.submitClosure) out.push(<Panel key="s" title="Your action: submit for final QA closure" sub="Step 11 · all actions are verified"><Field label="Closure remarks"><TextArea value={c} onChange={(e) => setC(e.target.value)} /></Field>
    <div><Button variant="primary" icon={Send} onClick={() => perform(rec, E.submitClosure, [{ comment: c }], { success: 'Submitted for final QA closure' })}>Submit for final QA closure</Button></div></Panel>);
  if (perm.finalReview) out.push(<FinalPanel key="f" rec={rec} perform={perform} />);
  const mine = rec.tasks.filter((t) => E.taskPerms(rec, t, ctx).work);
  if (mine.length) out.push(<Panel key="m" tone="" title={`Your action: ${mine.length} open action(s) assigned to you`} sub="Steps 7–9 · update status, upload evidence, submit for verification — or request an extension"><div><Button variant="primary" onClick={() => setTab('actions')}>Open my actions</Button></div></Panel>);
  if (!out.length) out.push(<Panel key="w" tone="wait" title={rec.status === S.CLOSED ? 'Record closed and locked' : 'Waiting on'} sub={rec.status === S.CLOSED ? 'Read-only' : 'No action required from you at this step'}><div className="muted">{E.journeyOf(rec, ctx.now).here.title} — <b>{E.journeyOf(rec, ctx.now).here.who}</b>. Use the tabs below to review the record and its full audit trail.</div></Panel>);
  return <div className="col" style={{ gap: 16 }}>{out}</div>;
}
function FinalPanel({ rec, perform }) {
  const [c, setC] = useState(''); const [reopen, setReopen] = useState([]);
  return (
    <Panel title="Your action: final QA review and closure" sub="Step 11 · verify actions and documentation, then close (locks the record) or send actions back">
      <div><div className="lbl mb">Verification of actions</div>{rec.tasks.map((t) => <div key={t.id} className="qrow"><span><b>{t.id}</b> · {t.description}<div className="help">{userById(t.ownerId)?.name} · verified by {t.verifiedBy} on {fmtDate(t.verifiedAt)} · {t.evidence.length} evidence file(s)</div></span><label className={cx('chk', reopen.includes(t.id) && 'on')}><input type="checkbox" checked={reopen.includes(t.id)} onChange={() => setReopen((r) => (r.includes(t.id) ? r.filter((x) => x !== t.id) : [...r, t.id]))} />Send back</label></div>)}</div>
      <Field label="Closure comments" help="Mandatory. Tick actions above only if you are rejecting the closure."><TextArea value={c} onChange={(e) => setC(e.target.value)} /></Field>
      <div className="row wrap"><Button variant="success" icon={ShieldCheck} onClick={() => perform(rec, E.finalClosure, [{ decision: 'close', comment: c }], { sign: 'Final QA closure', summary: `Close and lock ${rec.number}`, success: 'Record closed and locked' })}>Approve closure &amp; lock record</Button><Button variant="danger" icon={XCircle} onClick={() => perform(rec, E.finalClosure, [{ decision: 'reject', comment: c, reopen }], { success: 'Closure rejected – actions reopened' })}>Reject closure</Button></div>
    </Panel>
  );
}

// ------------------------------------------------------------------ actions (tasks) tab
function TaskForm({ rec, perform, onDone }) {
  const [f, setF] = useState({ description: '', ownerId: '', priority: 'Medium', target: '', requiredDocs: '', verificationReq: 'QA reviews completion remarks and evidence', verifierId: 'u_priya' });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const planned = ![S.APPROVED, S.IN_PROGRESS, S.PENDING_VERIFICATION, S.VERIFIED].includes(rec.status);
  return (
    <Card title="Create action" sub={planned ? 'Planned now – activated and assigned when the record is formally approved' : 'Active immediately – the owner is notified by email + pop-up'}>
      <div className="grid g3">
        <Field label="Action description" req className="grow"><TextArea style={{ minHeight: 60 }} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <div className="col"><Field label="Responsible person" req><Select value={f.ownerId} onChange={(e) => set('ownerId', e.target.value)}><option value="">Select…</option>{EMPLOYEES.map((u) => <option key={u.id} value={u.id}>{u.name} – {u.dept}</option>)}</Select></Field>
          <div className="grid g2"><Field label="Priority"><Select value={f.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</Select></Field><Field label="Target date" req><Input type="date" value={f.target} onChange={(e) => set('target', e.target.value)} /></Field></div></div>
        <div className="col"><Field label="Required documents"><Input value={f.requiredDocs} onChange={(e) => set('requiredDocs', e.target.value)} /></Field><Field label="Verification requirement" req><Input value={f.verificationReq} onChange={(e) => set('verificationReq', e.target.value)} /></Field>
          <Field label="Verifier (Reviewer / QA)"><Select value={f.verifierId} onChange={(e) => set('verifierId', e.target.value)}>{USERS.filter((u) => E.isQA(u)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field></div>
      </div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}><Button variant="primary" icon={Plus} onClick={() => perform(rec, E.addTask, [f], { success: planned ? 'Action planned' : 'Action created and assigned', after: onDone })}>Add action</Button></div>
    </Card>
  );
}
function Steps({ t, rec, now }) {
  const j = E.taskJourney(t, rec, now);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row wrap">{j.steps.map((s, i) => <React.Fragment key={s}>{i > 0 && <span className="tline" />}<span className={cx('tstep', i < j.idx && 'done', i === j.idx && 'cur', j.idx === 3 && i === 3 && 'done')}><b>{i < j.idx || (j.idx === 3 && i === 3) ? '✓' : i + 1}</b>{s}</span></React.Fragment>)}</div>
      <div className="grid g2"><div className="banner"><div><b>Where we are:</b> {j.here}</div></div><div className="banner info"><div><b>Next step:</b> {j.next}</div></div></div>
    </div>
  );
}
function TaskDetail({ rec, t, ctx, perm, perform, allRecords, refs }) {
  const tp = E.taskPerms(rec, t, ctx);
  const [remarks, setRemarks] = useState(t.remarks || '');
  const [status, setStatus] = useState(t.status === T.NOT_STARTED ? T.IN_PROGRESS : t.status);
  const [na, setNa] = useState(false); const [vc, setVc] = useState('');
  const [ext, setExt] = useState({ reason: '', proposedDate: '' }); const [ec, setEc] = useState('');
  const [dt, setDt] = useState('Evidence'); const [lk, setLk] = useState('');
  const pe = E.pendingExt(t);
  const cand = [...allRecords.filter((r) => r.id !== rec.id && E.canView(r, ctx.user)).map((r) => ({ v: 'q:' + r.id, label: `${r.number} · ${r.title}`, kind: 'qms', refId: r.id })), ...refs.map((r) => ({ v: 'r:' + r.id, label: `${r.id} · ${r.title}`, kind: 'ref', refId: r.id }))];
  return (
    <div className="col" style={{ background: '#fafbfd', padding: 14, gap: 14 }}>
      <Steps t={t} rec={rec} now={ctx.now} />
      <dl className="kv" style={{ gridTemplateColumns: '160px 1fr 160px 1fr' }}>
        <dt>Owner / department</dt><dd>{userById(t.ownerId)?.name} · {t.department}</dd><dt>Priority</dt><dd><PriorityBadge p={t.priority} /></dd>
        <dt>Original target date</dt><dd>{fmtDate(t.originalTarget)}</dd><dt>Active target date</dt><dd><b>{fmtDate(t.target)}</b>{t.target !== t.originalTarget && <span className="muted small"> (revised by approved extension)</span>}</dd>
        <dt>Required documents</dt><dd>{t.requiredDocs || '—'}</dd><dt>Verification requirement</dt><dd>{t.verificationReq} <span className="muted small">· verifier {userById(t.verifierId)?.name}</span></dd>
      </dl>
      {t.reworks.slice(-1).map((w, i) => <Banner key={i} tone="warn" icon={Undo2}><b>Rework requested by {w.by}:</b> {w.comment}</Banner>)}
      {t.remarks && !tp.work && <div className="small"><b>Completion remarks:</b> {t.remarks}</div>}
      <div className="row wrap small">{rec.attachments.filter((a) => a.taskId === t.id).map((a) => <span key={a.id} className="file-chip"><Paperclip size={12} /> {a.name}</span>)}{t.evidenceNA && <span className="muted">No evidence applicable</span>}{t.linked.map((l) => <span key={l.refId} className="file-chip"><Link2 size={12} /> {l.label}</span>)}</div>

      {tp.work && (
        <div className="card pad col">
          <div className="section-t">Implementation (Steps 7–9)</div>
          <div className="grid g2"><Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option>Not Started</option><option>In Progress</option></Select></Field><Field label="Completion remarks (mandatory to submit)"><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field></div>
          <div className="row wrap">
            <Button sm onClick={() => perform(rec, E.updateTask, [t.id, { status, remarks }], { success: 'Action updated' })}>Save status / remarks</Button>
            <Select style={{ width: 190 }} value={dt} onChange={(e) => setDt(e.target.value)}>{ATTACHMENT_TYPES.map((x) => <option key={x}>{x}</option>)}</Select>
            <FilePicker label="Upload evidence" onPick={(n) => perform(rec, E.addAttachment, [{ name: n, docType: dt, taskId: t.id, version: '1.0' }], { success: 'Evidence uploaded against the action' })} />
            <Select style={{ width: 260 }} value={lk} onChange={(e) => setLk(e.target.value)}><option value="">Link a QMS record…</option>{cand.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}</Select>
            <Button sm icon={Link2} disabled={!lk} onClick={() => { const c = cand.find((x) => x.v === lk); perform(rec, E.linkTaskRecord, [t.id, { kind: c.kind, refId: c.refId, label: c.label }], { success: 'Record linked to the action' }); setLk(''); }}>Link</Button>
          </div>
          <div className="row wrap"><label className="chk"><input type="checkbox" checked={na} onChange={(e) => setNa(e.target.checked)} />No evidence applicable</label>
            <Button variant="primary" icon={Send} onClick={() => perform(rec, E.submitForVerification, [t.id, { remarks, evidenceNA: na }], { success: 'Submitted for verification' })}>Submit for verification</Button></div>
        </div>
      )}
      {tp.verify && (
        <div className="card pad col"><div className="section-t">Verification / review (Step 10)</div>
          <div className="small"><b>Completion remarks:</b> {t.remarks}</div>
          <Field label="Verification comments" help="Mandatory when rejecting."><Input value={vc} onChange={(e) => setVc(e.target.value)} /></Field>
          <div className="row"><Button variant="success" icon={CheckCircle2} onClick={() => perform(rec, E.verifyTask, [t.id, { decision: 'accept', comment: vc }], { sign: 'Verification accepted', summary: `Accept ${t.id}`, success: 'Action verified' })}>Accept</Button><Button variant="danger" icon={XCircle} onClick={() => perform(rec, E.verifyTask, [t.id, { decision: 'reject', comment: vc }], { success: 'Returned to owner for rework' })}>Reject</Button></div></div>
      )}
      {tp.requestExt && (
        <div className="card pad col"><div className="section-t">Extension request (Step 9A)</div>
          <div className="help">Owner → Owner’s Department Head review → QA Head approval. The original target date is never overwritten; the revised date becomes active only after QA Head approval.</div>
          <div className="grid g2"><Field label="Reason" req><Input value={ext.reason} onChange={(e) => setExt({ ...ext, reason: e.target.value })} /></Field><Field label="Proposed revised target date" req><Input type="date" value={ext.proposedDate} onChange={(e) => setExt({ ...ext, proposedDate: e.target.value })} /></Field></div>
          <div><Button icon={Clock} onClick={() => perform(rec, E.requestExtension, [t.id, ext], { success: 'Extension request submitted' })}>{t.extensions.length ? 'Revise and resubmit extension' : 'Request extension'}</Button></div></div>
      )}
      {(tp.extReview || tp.extApprove) && (
        <div className="card pad col"><div className="section-t">{tp.extReview ? 'Extension review – Owner’s Department Head' : 'Extension approval – QA Head'}</div>
          <div className="small">{t.target} → <b>{pe.proposedDate}</b> · {pe.reason}</div>
          <Field label="Comments" help="Mandatory."><Input value={ec} onChange={(e) => setEc(e.target.value)} /></Field>
          {tp.extReview ? <div className="row"><Button variant="primary" onClick={() => perform(rec, E.extensionReview, [t.id, { decision: 'forward', comment: ec }], { success: 'Reviewed – sent to QA Head' })}>Review &amp; forward to QA Head</Button><Button onClick={() => perform(rec, E.extensionReview, [t.id, { decision: 'return', comment: ec }], { success: 'Returned to requester' })}>Return to requester</Button></div>
            : <div className="row wrap"><Button variant="success" icon={ShieldCheck} onClick={() => perform(rec, E.extensionDecision, [t.id, { decision: 'approve', comment: ec }], { sign: 'Extension approval', summary: `Approve extension for ${t.id}`, success: 'Extension approved – new target active' })}>Approve</Button><Button onClick={() => perform(rec, E.extensionDecision, [t.id, { decision: 'return', comment: ec }], { success: 'Returned for revision' })}>Return</Button><Button variant="danger" onClick={() => perform(rec, E.extensionDecision, [t.id, { decision: 'reject', comment: ec }], { success: 'Extension rejected' })}>Reject</Button></div>}</div>
      )}
      {t.extensions.length > 0 && (
        <div><div className="section-t">Extension history (retained)</div>
          <table className="t"><thead><tr><th>#</th><th>Original</th><th>Revised (proposed)</th><th>Reason</th><th>Requested by</th><th>Review</th><th>Decision</th><th>Status</th></tr></thead>
            <tbody>{t.extensions.map((x) => <tr key={x.id}><td>{x.id}</td><td>{fmtDate(x.originalTarget)}</td><td>{fmtDate(x.proposedDate)}</td><td>{x.reason}</td><td>{x.requestedBy}<div className="small muted">{fmtDate(x.requestedAt)}</div></td><td>{x.reviewedBy ? <>{x.reviewedBy}<div className="small muted">{x.reviewComment}</div></> : '—'}</td><td>{x.decidedBy ? <>{x.decidedBy}<div className="small muted">{fmtDate(x.decidedAt)} · {x.decisionComment}</div></> : '—'}</td><td><Badge tone={x.status === 'Approved' ? 'green' : ['Rejected', 'Returned'].includes(x.status) ? 'red' : 'orange'}>{x.status}</Badge></td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}
function ActionsTab(props) {
  const { rec, ctx, perm, perform } = props;
  const [open, setOpen] = useState(null); const [adding, setAdding] = useState(false);
  return (
    <div className="col">
      {perm.addTask && <div className="row"><Button icon={Plus} variant={adding ? '' : 'primary'} onClick={() => setAdding(!adding)}>{adding ? 'Close form' : 'Create action'}</Button></div>}
      {adding && <TaskForm rec={rec} perform={perform} onDone={() => setAdding(false)} />}
      {!rec.tasks.length ? <Empty>No actions yet.</Empty> : (
        <Card pad={false}><table className="t"><thead><tr><th>ID</th><th>Action</th><th>Owner</th><th>Priority</th><th>Target date</th><th>Status</th><th></th></tr></thead>
          <tbody>{rec.tasks.map((t) => {
            const od = E.isOverdue(t, ctx.now); const pe = E.pendingExt(t);
            return <React.Fragment key={t.id}>
              <tr className="click" onClick={() => setOpen(open === t.id ? null : t.id)}>
                <td className="mono">{t.id}</td><td>{t.description}</td><td>{userById(t.ownerId)?.name}<div className="small muted">{t.department}</div></td><td><PriorityBadge p={t.priority} /></td>
                <td>{fmtDate(t.target)}{t.target !== t.originalTarget && <div className="small muted">orig. {fmtDate(t.originalTarget)}</div>}</td>
                <td><div className="row wrap"><Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>{od && <Badge tone="red">OVERDUE {E.overdueDays(t, ctx.now)}d</Badge>}{pe && <Badge tone="orange">Extension: {pe.status.replace('Pending ', '')}</Badge>}</div></td>
                <td><Button sm>{open === t.id ? 'Hide' : 'Open'}</Button></td></tr>
              {open === t.id && <tr><td colSpan={7} style={{ padding: 0 }}><TaskDetail {...props} t={t} /></td></tr>}
            </React.Fragment>;
          })}</tbody></table></Card>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ other tabs
function Details({ rec }) {
  const ty = TYPES[rec.type];
  const kv = (k, v) => <React.Fragment key={k}><dt>{k}</dt><dd>{v || '—'}</dd></React.Fragment>;
  return (
    <div className="grid g-main"><Card title="Record details"><dl className="kv">{kv('Title', rec.title)}{kv('Category', rec.category)}{kv('Description', rec.description)}{ty.fields.map((f) => kv(f.label, rec.fields[f.id]))}</dl></Card>
      <Card title="Record summary"><dl className="kv" style={{ gridTemplateColumns: '120px 1fr' }}>{kv('Number', rec.number)}{kv('Type', ty.label)}{kv('Status', <StatusBadge status={rec.status} />)}{kv('Priority', <PriorityBadge p={rec.priority} />)}{kv('Initiator', rec.initiatorName)}{kv('Department', rec.department)}{kv('Initiated', fmtDate(rec.initiatedAt))}{kv('Target date', fmtDate(rec.targetDate))}{kv('Revision', rec.revision)}{rec.closedAt && kv('Closed', fmtDate(rec.closedAt))}</dl></Card></div>
  );
}
function ReviewTab({ rec, perm, perform }) {
  const [t, setT] = useState('');
  return (
    <div className="col">
      <Card title="Approval history" sub="Reviewer / approver, date-time, action and comments">
        {rec.approvals.length ? <table className="t"><thead><tr><th>Date / time</th><th>Stage</th><th>By</th><th>Action</th><th>Comments</th><th>Rev.</th></tr></thead><tbody>{rec.approvals.map((a, i) => <tr key={i}><td>{fmtDateTime(a.at)}</td><td>{a.stage}</td><td>{a.by}</td><td><Badge tone={/Return|Reject/.test(a.action) ? 'red' : 'green'}>{a.action}</Badge></td><td>{a.comment || '—'}</td><td>{a.revision}</td></tr>)}</tbody></table> : <Empty>No review or approval decisions yet.</Empty>}
      </Card>
      <Card title="Comments and recommendations" sub="All comments from earlier revisions remain visible">
        <div className="col">{rec.comments.map((c) => <div key={c.id} className="acard"><div className="row between wrap"><b>{c.by} <span className="muted small">· {c.role} · {c.stage} · revision {c.revision}</span></b><span className="small muted">{fmtDateTime(c.at)}</span></div><div className="mt-s">{c.text}</div>{c.kind !== 'comment' && <div className="mt-s"><Badge tone={c.kind === 'return' ? 'orange' : 'green'}>{c.kind === 'return' ? 'Returned for revision' : 'Recommendation'}</Badge></div>}</div>)}{!rec.comments.length && <div className="muted">No comments yet.</div>}</div>
        {perm.comment && <div className="row mt"><div className="grow"><Input placeholder="Add a comment" value={t} onChange={(e) => setT(e.target.value)} /></div><Button icon={MessageSquare} onClick={() => perform(rec, E.addComment, [{ text: t }], { success: 'Comment added', after: () => setT('') })}>Add comment</Button></div>}
      </Card>
    </div>
  );
}
function RelatedTab({ rec, perm, perform, allRecords, refs, ctx, open, viewRef }) {
  const [sel, setSel] = useState('');
  const cand = [...allRecords.filter((r) => r.id !== rec.id).map((r) => ({ v: 'q:' + r.id, label: `${r.number} · ${r.title}`, kind: 'qms', refId: r.id })), ...refs.map((r) => ({ v: 'r:' + r.id, label: `${r.id} · ${r.title}`, kind: 'ref', refId: r.id }))].filter((c) => !rec.related.some((x) => x.refId === c.refId));
  return (
    <div className="col"><Card title="Related Records" sub="Deviation, CAPA, Change Control, Complaint, SOP, Training, Risk Assessment and Effectiveness Check can be linked. Relationships stay available for the whole lifecycle." pad={false}>
      {rec.related.length ? <table className="t"><thead><tr><th>Record type</th><th>Record no.</th><th>Status</th><th>Action</th></tr></thead><tbody>{rec.related.map((x) => {
        const q = x.kind === 'qms' ? allRecords.find((r) => r.id === x.refId) : null; const rf = x.kind === 'ref' ? refs.find((r) => r.id === x.refId) : null;
        return <tr key={x.id}><td>{q ? TYPES[q.type].label : rf?.type}</td><td><b>{q?.number || rf?.id}</b><div className="small muted">{(q?.title || rf?.title)}</div></td><td>{q ? <StatusBadge status={q.status} /> : <Badge tone={rf?.status === 'Effective' || rf?.status === 'Completed' || rf?.status === 'Approved' ? 'green' : 'orange'}>{rf?.status}</Badge>}</td>
          <td><div className="row"><Button sm variant="primary" icon={ExternalLink} onClick={() => (q ? open(q) : viewRef(rf))}>Open</Button>{perm.link && <Button sm variant="ghost" onClick={() => perform(rec, E.removeRelated, [x.id], { success: 'Link removed' })}>Unlink</Button>}</div></td></tr>; })}</tbody></table> : <Empty>No related records linked.</Empty>}
    </Card>
      {perm.link && <div className="row"><Select style={{ maxWidth: 460 }} value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Link a related record…</option>{cand.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}</Select><Button icon={Link2} disabled={!sel} onClick={() => { const c = cand.find((x) => x.v === sel); perform(rec, E.addRelated, [{ kind: c.kind, refId: c.refId, label: c.label }], { success: 'Related record linked' }); setSel(''); }}>Link</Button></div>}
    </div>
  );
}
function AttachTab({ rec, perm, perform, preview }) {
  const [dt, setDt] = useState('Supporting document'); const [ver, setVer] = useState('1.0');
  return (
    <div className="col"><Card title="Attachments" sub="Multiple attachments at initiation, investigation, action, review and closure; name/type, version, uploader and date/time are captured" pad={false}>
      {rec.attachments.length ? <table className="t"><thead><tr><th>Name</th><th>Type</th><th>Version</th><th>Stage</th><th>Uploaded by</th><th>Date / time</th><th></th></tr></thead><tbody>{rec.attachments.map((a) => <tr key={a.id}><td><FileText size={14} /> {a.name}{a.taskId && <div className="small muted">Action {a.taskId}</div>}</td><td>{a.docType}</td><td>v{a.version}</td><td>{a.stage}</td><td>{a.by}</td><td>{fmtDateTime(a.at)}</td><td><Button sm onClick={() => preview(a)}>Open</Button></td></tr>)}</tbody></table> : <Empty>No attachments yet.</Empty>}</Card>
      {perm.attach && <div className="row wrap"><Select style={{ width: 220 }} value={dt} onChange={(e) => setDt(e.target.value)}>{ATTACHMENT_TYPES.map((x) => <option key={x}>{x}</option>)}</Select><Input style={{ width: 110 }} value={ver} onChange={(e) => setVer(e.target.value)} placeholder="Version" /><FilePicker label="Upload attachment" onPick={(n) => perform(rec, E.addAttachment, [{ name: n, docType: dt, version: ver }], { success: 'Attachment uploaded' })} /></div>}
    </div>
  );
}
export function AuditTable({ rows, showRec }) {
  return <div className="table-wrap"><table className="t"><thead><tr><th>Date & time</th>{showRec && <th>Record</th>}<th>User</th><th>Activity</th><th>Prev. value</th><th>New value</th><th>Comment</th></tr></thead><tbody>{rows.map((h) => <tr key={h.id}><td className="mono" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(h.at)}</td>{showRec && <td className="cc-no">{h.number}</td>}<td>{h.user}<div className="small muted">{h.role}</div></td><td><b>{h.activity}</b></td><td>{h.prev}</td><td>{h.next}</td><td>{h.comment || '—'}</td></tr>)}</tbody></table></div>;
}
function AuditTab({ rec }) {
  const rows = [...rec.history].reverse();
  return <Card title="Audit trail" sub="Every activity with user, date/time, previous and new value, and comment" right={<Button sm icon={Download} onClick={() => downloadCSV(`${rec.number}-audit.csv`, [['Date/time', 'User', 'Activity', 'Prev', 'New', 'Comment'], ...rec.history.map((h) => [h.at, h.user, h.activity, h.prev, h.next, h.comment])])}>Export</Button>} pad={false}><AuditTable rows={rows} /></Card>;
}

// ------------------------------------------------------------------ workspace
export default function Record(props) {
  const { rec, ctx, onBack, onEdit, tab, setTab, refs } = props;
  const perm = E.perms(rec, ctx);
  const [viewRef, setViewRef] = useState(null); const [prev, setPrev] = useState(null);
  const odCount = rec.tasks.filter((t) => E.isOverdue(t, ctx.now)).length;
  const tabs = [['details', 'Details'], ['review', 'Review & Approvals', rec.approvals.length], ['actions', 'Actions', rec.tasks.length], ['related', 'Related Records', rec.related.length], ['attach', 'Attachments', rec.attachments.length], ['audit', 'Audit Trail', rec.history.length]];
  const p2 = { ...props, perm, viewRef: setViewRef, preview: setPrev };
  return (
    <div className="col" style={{ gap: 16 }}>
      <div><button className="btn ghost" onClick={onBack}><ArrowLeft size={16} /> Back</button></div>
      <div className="card">
        <div className="card-h" style={{ alignItems: 'flex-start' }}>
          <div><div className="row wrap"><span className="cc-no" style={{ fontSize: 16 }}>{rec.number}</span><StatusBadge status={rec.status} /><Badge tone={TYPES[rec.type].tone || 'navy'}>{TYPES[rec.type].label}</Badge><PriorityBadge p={rec.priority} />{odCount > 0 && <Badge tone="red">{odCount} OVERDUE</Badge>}{rec.revision > 1 && <Badge tone="orange">Revision {rec.revision}</Badge>}{rec.status === S.CLOSED && <Badge tone="green"><Lock size={11} /> Locked</Badge>}</div>
            <h1 style={{ marginTop: 6 }}>{rec.title}</h1><div className="muted small mt-s">Initiated by {rec.initiatorName} · {rec.department} · {fmtDate(rec.initiatedAt)} · target {fmtDate(rec.targetDate)}</div></div>
          {perm.edit && <Button icon={Pencil} onClick={onEdit}>Edit</Button>}
        </div>
        <Tracker rec={rec} />
        <Journey rec={rec} now={ctx.now} />
      </div>
      <Panels rec={rec} ctx={ctx} perm={perm} perform={props.perform} setTab={setTab} onEdit={onEdit} />
      <div className="card"><div className="tabs">{tabs.map(([k, l, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{n !== undefined && <span className="n">{n}</span>}</button>)}</div>
        <div className="card-b" style={{ background: '#fafbfd', borderRadius: '0 0 10px 10px' }}>
          {tab === 'details' && <Details rec={rec} />}{tab === 'review' && <ReviewTab {...p2} />}{tab === 'actions' && <ActionsTab {...p2} />}{tab === 'related' && <RelatedTab {...p2} />}{tab === 'attach' && <AttachTab {...p2} />}{tab === 'audit' && <AuditTab rec={rec} />}
        </div></div>
      {viewRef && <Modal title={`${viewRef.id} · ${viewRef.title}`} sub={`${viewRef.type} (linked reference record)`} onClose={() => setViewRef(null)} footer={<Button onClick={() => setViewRef(null)}>Close</Button>}><dl className="kv"><dt>Status</dt><dd><Badge tone="green">{viewRef.status}</Badge></dd><dt>Version</dt><dd>{viewRef.version}</dd><dt>Owner</dt><dd>{viewRef.owner}</dd><dt>Date</dt><dd>{fmtDate(viewRef.date)}</dd></dl></Modal>}
      {prev && <Modal title={prev.name} sub={`${prev.docType} · v${prev.version} · ${prev.stage}`} onClose={() => setPrev(null)} footer={<Button onClick={() => setPrev(null)}>Close</Button>}><div className="preview"><FileText size={36} /><div>Document preview (prototype)</div></div><div className="small muted">Uploaded by {prev.by} on {fmtDateTime(prev.at)}. Access is subject to your permissions.</div></Modal>}
    </div>
  );
}
