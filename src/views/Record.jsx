import React, { useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Undo2, XCircle, ShieldCheck, Plus, Link2, Paperclip, Download, Clock, Send, Lock, Pencil, ExternalLink, FileText, AlertTriangle, MessageSquare, Users, HelpCircle, Ban, Trash2, UserPlus, Mail } from 'lucide-react';
import * as E from '../engine.js';
import { Badge, StatusBadge, PriorityBadge, Button, Card, Banner, Field, Input, TextArea, Select, FilePicker, Modal, Empty, TASK_TONE, P_TONE, FieldInput, displayValue, ActionItemsEditor, Seg } from '../ui.jsx';
import { TYPES, S, T, PRIORITIES, ATTACHMENT_TYPES, ACTION_TYPES, CLASSES } from '../data/config.js';
import { USERS, EMPLOYEES, DEPARTMENTS, DEPT_HEAD, userById } from '../data/people.js';
import { fmtDate, fmtDateTime, downloadCSV, cx } from '../util.js';

const nm = (id) => userById(id)?.name || id || '—';

// ------------------------------------------------------------------ stage tracker + "where are we" guide
export function Tracker({ rec }) {
  const f = E.flow(rec);
  const cur = E.stageIdx(rec);
  const term = E.isTerminal(rec);
  const stopped = [S.REJECTED, S.CANCELLED].includes(rec.status) || rec.outcome === 'Invalid';
  return (
    <div className="tracker" style={{ gridTemplateColumns: `repeat(${f.length + 1}, minmax(74px, 1fr))` }}>
      {f.map((s, i) => {
        const st = (term && !stopped) || i < cur ? 'done' : i === cur ? (stopped ? 'stopped' : 'current') : '';
        return <div key={s.key} className={cx('step', st)} title={s.label}><div className="dot">{st === 'done' ? <Check size={16} /> : st === 'stopped' ? <XCircle size={16} /> : i + 1}</div><div className="nm">{s.short || s.label}</div>{s.kind === 'parallel' && <div className="sub">parallel</div>}</div>;
      })}
      <div className={cx('step', term && !stopped && 'done')}><div className="dot">{term && !stopped ? <Lock size={14} /> : <Lock size={14} />}</div><div className="nm">{stopped ? rec.status : 'Closed'}</div></div>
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
export function FlagBadges({ rec }) {
  const f = rec.flags || {};
  return <>
    {rec.classification && <Badge tone={rec.classification === 'Critical' ? 'red' : rec.classification === 'Major' ? 'orange' : ''}>{rec.classification}</Badge>}
    {f.critical && <Badge tone="red"><AlertTriangle size={11} /> Critical alert sent</Badge>}
    {f.batchHold && <Badge tone="red">Batch {rec.fields.batch} on HOLD</Badge>}
    {f.disposition && <Badge tone="green">Disposition: {f.disposition}</Badge>}
    {f.marketHold && <Badge tone="red">Market hold</Badge>}
    {f.lateReport && <Badge tone="orange">Reported {f.lateReport} h after detection</Badge>}
    {f.effFailed && <Badge tone="red">Effectiveness failed</Badge>}
    {f.rpn && <Badge tone="navy">RPN {f.rpn}</Badge>}
    {rec.fields?.changeType === 'Temporary' && <Badge tone="orange">Temporary until {fmtDate(rec.fields.validTo)}</Badge>}
    {rec.outcome === 'Invalid' && <Badge tone="red">Invalid complaint</Badge>}
  </>;
}

const Panel = ({ title, sub, tone = '', children, right }) => <div className={`card action-panel ${tone}`}><div className="card-h"><div><h2>{title}</h2>{sub && <div className="muted small">{sub}</div>}</div>{right}</div><div className="card-b col" style={{ gap: 14 }}>{children}</div></div>;

// ------------------------------------------------------------------ generic stage panel: fields + decisions (review · screen · form · approval · effectiveness · closure · audit stages · implementation)
function StagePanel({ rec, ctx, perform, setTab, refs }) {
  const def = E.stageDef(rec);
  const [vals, setVals] = useState(() => E.prefillFor(rec, ctx, def));
  const [comment, setComment] = useState('');
  const fields = def.fields || [];
  const backTargets = [].concat(def.returnTo || []);
  const [returnTo, setReturnTo] = useState(backTargets[0] || '');
  const [reopen, setReopen] = useState([]);
  const [reopenTasks, setReopenTasks] = useState([]);
  const tdef = returnTo && E.stageDef(rec, returnTo);
  const hasBack = def.decisions?.some((d) => d.go === 'back');
  const hasReopenTasks = def.decisions?.some((d) => d.go === 'reopenTasks');
  const set = (k, v) => setVals((x) => ({ ...x, [k]: v }));
  const decide = (d) => perform(rec, E.act, [{ decision: d.v, values: vals, comment, returnTo, reopen, reopenTasks }], { sign: d.sign, summary: `${d.label} – ${rec.number}`, success: d.done || d.label });
  const sub = { review: 'Review the complete record and the documents in the tabs below, then decide', screen: 'QA screening – complete the fields and decide', approval: 'Formal approval with electronic signature', closure: 'Verify that all required actions and documentation are complete', effectiveness: 'Record the effectiveness check', implementation: 'All actions are verified', observations: 'Record the audit observations', obsReview: 'Accept or return each observation response', obsCapa: 'Decide linked CAPA or direct action per observation' }[def.kind] || 'Complete the stage and submit';
  const planned = rec.tasks.filter((t) => t.status === T.PLANNED);
  const effWait = def.kind === 'effectiveness' && rec.eff && E.isoDate(ctx.now) < rec.eff.due;
  return (
    <Panel title={`Your action: ${def.label}`} sub={sub}>
      {def.note && <Banner tone="info">{def.note}</Banner>}
      {def.subject && <div className="small"><b>To review:</b> {def.subject} — see the <a onClick={() => setTab('workflow')}>Workflow</a>{Object.keys(rec.parallel || {}).length > 0 && <>, <a onClick={() => setTab('assessments')}>Assessments</a></>} and <a onClick={() => setTab('actions')}>Actions</a> tabs.</div>}
      {def.kind === 'effectiveness' && rec.eff && <Banner tone={effWait ? 'warn' : 'success'} icon={Clock}>Effectiveness check scheduled for <b>{fmtDate(rec.eff.due)}</b> (verification + waiting period). Criteria: <b>{rec.data.plan?.effCriteria}</b> · method: {rec.data.plan?.effMethod}. {effWait ? 'Waiting period running – use the demo clock to move forward.' : 'The check is due now.'}</Banner>}
      {def.kind === 'closure' && <ClosureChecks rec={rec} ctx={ctx} />}
      {def.kind === 'observations' && <ObservationsEditor rec={rec} perform={perform} />}
      {def.kind === 'obsReview' && <ObsReview rec={rec} perform={perform} />}
      {def.kind === 'obsCapa' && <ObsCapa rec={rec} perform={perform} />}
      {def.consolidation && <ConsolidationView rec={rec} ctx={ctx} perform={perform} />}
      {fields.length > 0 && <div className="grid g2">{fields.filter((f) => E.shown(f, vals, rec)).map((f) => <Field key={f.id} label={f.label} req={f.req} help={f.help} className={['textarea', 'checks', 'depts', 'users'].includes(f.type) ? 'span2' : ''}><FieldInput f={f} value={vals[f.id]} vals={vals} refs={refs} onChange={(v) => set(f.id, v)} /></Field>)}</div>}
      {def.allowActions && def.kind !== 'draft' && (
        <div className="subcard"><div className="row between"><div className="section-t" style={{ margin: 0 }}>Planned actions ({planned.length}) – activate only after approval</div><Button sm icon={Plus} onClick={() => setTab('actions')}>Add / edit actions</Button></div>
          {planned.length ? <table className="t mt-s"><tbody>{planned.map((t) => <tr key={t.id}><td className="mono">{t.id}</td><td>{t.description}<div className="small muted">{t.actionType}{t.source ? ` · from ${t.source}` : ''}</div></td><td>{nm(t.ownerId)}<div className="small muted">{t.department}</div></td><td>{fmtDate(t.target)}</td></tr>)}</tbody></table> : <div className="muted small mt-s">No actions planned yet.</div>}</div>
      )}
      {hasBack && backTargets.length > 1 && <Field label="If returning – return to"><Select value={returnTo} onChange={(e) => { setReturnTo(e.target.value); setReopen([]); }}>{backTargets.map((k) => <option key={k} value={k}>{E.stageDef(rec, k).label}</option>)}</Select></Field>}
      {hasBack && tdef?.kind === 'parallel' && <Field label={`Send back only these ${tdef.mode === 'users' ? 'investigators' : 'assessments'} (the others stay valid)`}><div className="row wrap">{E.parallelOf(rec, returnTo).participants.map((p) => <label key={p.id} className={cx('chk', reopen.includes(p.id) && 'on')}><input type="checkbox" checked={reopen.includes(p.id)} onChange={() => setReopen((r) => (r.includes(p.id) ? r.filter((x) => x !== p.id) : [...r, p.id]))} />{p.label}</label>)}</div></Field>}
      {hasReopenTasks && rec.tasks.length > 0 && <Field label="If returning for correction – send these actions back to their owners"><div className="row wrap">{rec.tasks.map((t) => <label key={t.id} className={cx('chk', reopenTasks.includes(t.id) && 'on')}><input type="checkbox" checked={reopenTasks.includes(t.id)} onChange={() => setReopenTasks((r) => (r.includes(t.id) ? r.filter((x) => x !== t.id) : [...r, t.id]))} />{t.id} · {nm(t.ownerId)}</label>)}</div></Field>}
      <Field label="Comments" help="Mandatory for return, reject, cancel and “not effective” decisions."><TextArea style={{ minHeight: 60 }} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
      <div className="row wrap">{(def.decisions || []).map((d) => { const off = d.when && !d.when(vals, rec); return <Button key={d.v} variant={d.tone === 'success' ? 'success' : d.tone === 'danger' ? 'danger' : d.tone === 'primary' ? 'primary' : ''} icon={d.sign ? ShieldCheck : d.go === 'back' || d.go === 'reopenTasks' ? Undo2 : d.go === 'reject' || d.go === 'cancel' ? XCircle : CheckCircle2} disabled={off} title={off ? 'Not applicable with the values entered' : ''} onClick={() => decide(d)}>{d.label}</Button>; })}</div>
    </Panel>
  );
}
function ClosureChecks({ rec, ctx }) {
  const tasks = rec.tasks; const ver = tasks.filter((t) => t.status === T.VERIFIED).length;
  const kids = (rec.children || []).map((id) => ctx.lookup?.(id)).filter(Boolean);
  const rows = [
    [`Actions verified: ${ver} of ${tasks.length}`, ver === tasks.length],
    [`Evidence attached: ${tasks.filter((t) => t.evidence.length || t.evidenceNA).length} of ${tasks.length}`, tasks.every((t) => t.evidence.length || t.evidenceNA)],
    ...kids.map((k) => [`Linked ${TYPES[k.type].label} ${k.number}: ${k.status} (${E.stageDef(k)?.label})`, k.type !== 'capa' || E.approvedOrBeyond(k)]),
  ];
  if (rec.type === 'complaint') rows.push([`Response to complainant: ${rec.data.response?.responseDate ? `sent ${fmtDate(rec.data.response.responseDate)} (${rec.data.response.channel})` : 'not recorded'}`, !!rec.data.response?.responseDate]);
  if (rec.type === 'capa' && rec.data.plan?.effRequired === 'Yes') rows.push([`Effectiveness: ${rec.data.effectiveness?.result ? 'concluded' : 'not concluded'}${rec.flags.effFailed ? ' – failed, follow-up CAPA linked' : ''}`, !!rec.data.effectiveness?.result]);
  return <div className="subcard"><div className="section-t">Closure check (system)</div>{rows.map(([l, ok], i) => <div key={i} className="row small" style={{ padding: '3px 0' }}>{ok ? <CheckCircle2 size={15} color="var(--success)" /> : <AlertTriangle size={15} color="var(--warn)" />}<span>{l}</span></div>)}<div className="help mt-s">Closure rule for linked CAPA: {ctx.settings.closureRule === 'none' ? 'not checked' : ctx.settings.closureRule === 'linked-closed' ? 'must be closed' : 'must be approved'} (Administration → Rules).</div></div>;
}
function ConsolidationView({ rec, ctx, perform }) {
  const def = E.stageDef(rec);
  const P = E.parallelOf(rec, def.consolidation);
  const [c, setC] = useState(''); const [pid, setPid] = useState('');
  const bySrc = {};
  rec.tasks.forEach((t) => { (bySrc[t.source || 'Added at consolidation'] ||= []).push(t); });
  return (
    <div className="subcard">
      <div className="section-t">Consolidated action list (merged from {P.participants.length} departmental assessments + regulatory review)</div>
      <table className="t"><thead><tr><th>Source</th><th>Action</th><th>Owner</th><th>Due</th></tr></thead><tbody>{Object.entries(bySrc).flatMap(([s, ts]) => ts.map((t, i) => <tr key={t.id}><td className="small">{i === 0 ? <b>{s}</b> : ''}</td><td>{t.id} · {t.description}<div className="small muted">{t.actionType}</div></td><td>{nm(t.ownerId)}<div className="small muted">{t.department}</div></td><td>{fmtDate(t.target)}</td></tr>))}</tbody></table>
      <div className="row wrap mt-s"><span className="small strong">Return a specific assessment for correction:</span><Select style={{ width: 220 }} value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Select department…</option>{P.participants.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select><Input style={{ width: 280 }} placeholder="What needs correcting" value={c} onChange={(e) => setC(e.target.value)} /><Button sm icon={Undo2} disabled={!pid} onClick={() => perform(rec, E.reopenAssessment, [def.consolidation, pid, { comment: c }], { success: 'Assessment sent back to its owner' })}>Send back</Button></div>
      {rec.data.regulatory?.customerApproval === 'Yes' && <Banner tone={rec.attachments.some((a) => a.docType === 'Customer approval evidence') ? 'success' : 'warn'}>Customer approval required ({nm(rec.data.regulatory.customerOwner)} responsible). Timing: <b>{ctx.settings.customerApprovalTiming === 'before-approval' ? 'before QA final approval' : 'as an implementation action'}</b>. {rec.attachments.some((a) => a.docType === 'Customer approval evidence') ? 'Signed evidence uploaded.' : 'Upload the signed evidence in Attachments (type “Customer approval evidence”).'}</Banner>}
    </div>
  );
}

// ------------------------------------------------------------------ PARALLEL ASSESSMENT BOARD
function AssessorCard({ rec, def, p, ctx, perform, current }) {
  const u = ctx.user;
  const mine = current && p.userId === u.id && p.status === 'Pending';
  const [vals, setVals] = useState(p.values || {});
  const [dec, setDec] = useState('');
  const [cm, setCm] = useState('');
  const [acts, setActs] = useState(p.actions?.length ? p.actions : []);
  const [ans, setAns] = useState(''); const [res, setRes] = useState('override'); const [rc, setRc] = useState(''); const [ru, setRu] = useState(''); const [more, setMore] = useState(false);
  const d = def.decisions.find((x) => x.v === dec);
  const isQA = E.isQA(u);
  const done = E.FINAL_P.includes(p.status);
  const od = p.status === 'Pending' && p.due < E.isoDate(ctx.now);
  const canReopen = current && done && (isQA || (def.reopenBy?.includes('dh') && E.reviewerId(rec) === u.id));
  return (
    <div className={cx('pcard', mine && 'mine', `ps-${p.status.replace(/\W+/g, '')}`)}>
      <div className="row between wrap"><div><div className="strong">{p.label}</div><div className="small muted">{def.mode === 'users' ? p.dept : `Head: ${nm(p.userId)}`} · {p.id}{p.round > 1 ? ` · round ${p.round}` : ''}</div></div><div className="row"><Badge tone={P_TONE[p.status]}>{p.status}</Badge>{od && <Badge tone="red">Overdue</Badge>}</div></div>
      <div className="small muted mt-s">Requested {fmtDate(p.openedAt)} · due {fmtDate(p.due)}{p.submittedAt ? ` · completed ${fmtDate(p.submittedAt)}` : ''}</div>
      {p.reopenComment && p.status === 'Pending' && <Banner tone="warn" icon={Undo2}><b>Returned:</b> {p.reopenComment}</Banner>}
      {p.decision && <div className="mt-s"><b>{p.decision}</b>{p.comment && <span className="muted"> – {p.comment}</span>}</div>}
      {!mine && Object.keys(p.values || {}).length > 0 && <div className="small mt-s">{(def.fields || []).map((f) => p.values[f.id] ? <div key={f.id}><span className="muted">{f.label}:</span> {displayValue(f, p.values[f.id])}</div> : null)}</div>}
      {!mine && p.actions?.length > 0 && <div className="mt-s"><div className="small strong">Proposed action items</div>{p.actions.map((a, i) => <div key={i} className="small">• {a.description} <span className="muted">– {nm(a.ownerId)}, {fmtDate(a.target)}</span></div>)}</div>}
      {p.status === 'Resolved by QA' && <div className="small mt-s"><b>QA resolution ({p.resolvedBy}):</b> {p.resolution}</div>}
      {p.clarifications?.map((c, i) => <div key={i} className="qa-thread small"><div><HelpCircle size={12} /> <b>Q:</b> {c.q}</div><div><b>A ({c.by}):</b> {c.a}</div></div>)}

      {mine && (
        <div className="col mt" style={{ gap: 10 }}>
          <div className="section-t" style={{ margin: 0 }}>Your {def.mode === 'users' ? 'investigation' : 'assessment'}</div>
          {(def.fields || []).map((f) => <Field key={f.id} label={f.label} req={f.req}><FieldInput f={f} value={vals[f.id]} vals={vals} onChange={(v) => setVals((x) => ({ ...x, [f.id]: v }))} /></Field>)}
          <Field label="Decision" req><Seg options={def.decisions.map((x) => x.v)} value={dec} onChange={setDec} /></Field>
          {d?.needsActions && <Field label="Action items (owner from any department)" req><ActionItemsEditor items={acts} onChange={setActs} /></Field>}
          <Field label={d?.clarify ? 'Clarification needed from the initiator' : d?.notAcceptable ? 'Justification (mandatory)' : 'Comments'} req={d?.clarify || d?.notAcceptable}><TextArea style={{ minHeight: 56 }} value={cm} onChange={(e) => setCm(e.target.value)} /></Field>
          <div><Button variant="primary" icon={Send} onClick={() => perform(rec, E.assess, [def.key, p.id, { decision: dec, values: vals, comment: cm, actions: acts }], { success: `${def.short}: ${dec || 'submitted'}` })}>Submit {def.mode === 'users' ? 'investigation' : 'assessment'}</Button></div>
        </div>
      )}
      {current && p.status === 'Clarification requested' && rec.initiatorId === u.id && (
        <div className="col mt" style={{ gap: 8 }}><Banner tone="info" icon={HelpCircle}><b>{p.label} asks:</b> {p.comment}</Banner><TextArea style={{ minHeight: 50 }} placeholder="Your clarification" value={ans} onChange={(e) => setAns(e.target.value)} /><div><Button variant="primary" onClick={() => perform(rec, E.answerClarification, [def.key, p.id, { text: ans }], { success: 'Clarification sent – assessment back with the department' })}>Send clarification</Button></div></div>
      )}
      {current && p.status === 'Not acceptable' && isQA && (
        <div className="col mt" style={{ gap: 8 }}><div className="section-t" style={{ margin: 0 }}>QA resolution</div>
          <Select value={res} onChange={(e) => setRes(e.target.value)}><option value="override">Resolve – proceed with justification</option><option value="reassess">Ask the department to reassess</option><option value="return">Return to initiator to modify the change</option><option value="reject">Reject the change</option></Select>
          <TextArea style={{ minHeight: 50 }} placeholder="Resolution comments (mandatory)" value={rc} onChange={(e) => setRc(e.target.value)} />
          <div><Button variant={res === 'reject' ? 'danger' : 'primary'} onClick={() => perform(rec, E.resolveAssessment, [def.key, p.id, { decision: res, comment: rc }], { success: 'Resolution recorded', sign: res === 'reject' ? 'Rejected' : undefined, summary: `Resolve ${p.label} on ${rec.number}` })}>Record resolution</Button></div></div>
      )}
      {(canReopen || (current && isQA)) && (
        <div className="mt-s">
          <button className="btn ghost sm" onClick={() => setMore(!more)}>{more ? 'Hide' : 'QA controls'}</button>
          {more && <div className="col mt-s" style={{ gap: 8 }}>
            {canReopen && <div className="row wrap"><Input style={{ flex: 1, minWidth: 180 }} placeholder="Information needed / reason for reassessment" value={rc} onChange={(e) => setRc(e.target.value)} /><Button sm icon={Undo2} onClick={() => perform(rec, E.reopenAssessment, [def.key, p.id, { comment: rc }], { success: 'Returned – only this assessment is reopened' })}>Request more info / reassess</Button></div>}
            {isQA && !done && <div className="row wrap"><Select style={{ flex: 1, minWidth: 180 }} value={ru} onChange={(e) => setRu(e.target.value)}><option value="">Reassign to…</option>{EMPLOYEES.filter((x) => x.id !== p.userId).map((x) => <option key={x.id} value={x.id}>{x.name} – {x.dept}</option>)}</Select><Button sm icon={UserPlus} disabled={!ru} onClick={() => perform(rec, E.reassignAssessor, [def.key, p.id, ru], { success: 'Reassigned (audit-trailed)' })}>Reassign</Button></div>}
            {isQA && <div className="row wrap"><Input style={{ flex: 1, minWidth: 180 }} placeholder="Justification for removal" value={rc} onChange={(e) => setRc(e.target.value)} /><Button sm variant="danger" icon={Trash2} onClick={() => perform(rec, E.removeAssessor, [def.key, p.id, { comment: rc }], { success: 'Removed from the assessment' })}>Remove</Button></div>}
          </div>}
        </div>
      )}
    </div>
  );
}
export function ParallelBoard({ rec, def, ctx, perform }) {
  const P = E.parallelOf(rec, def.key);
  const current = rec.stage === def.key && !E.isTerminal(rec);
  const ps = P.participants;
  const done = ps.filter((p) => E.FINAL_P.includes(p.status)).length;
  const [add, setAdd] = useState('');
  const started = E.stageIdx(rec) >= E.stageIdx(rec, def.key) || ps.length;
  if (!started) return <Card title={def.label}><Empty>Not started yet – {def.mode === 'users' ? 'investigators' : 'departments'} are selected at QA screening.</Empty></Card>;
  const counts = ps.reduce((m, p) => ({ ...m, [p.status]: (m[p.status] || 0) + 1 }), {});
  return (
    <Card title={<span className="row"><Users size={18} /> {def.label}</span>} sub={def.note} right={<div className="row wrap">{current ? <Badge tone="orange">In progress</Badge> : ps.length && done === ps.length ? <Badge tone="green">Complete</Badge> : <Badge>Not active</Badge>}</div>}>
      <div className="row between wrap mb"><div style={{ minWidth: 260, flex: 1 }}><div className="row between small"><span><b>{done} of {ps.length}</b> {def.mode === 'users' ? 'investigations' : 'departments'} complete</span><span className="muted">{Object.entries(counts).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(' · ')}</span></div><div className="bar mt-s"><i style={{ width: `${ps.length ? (done / ps.length) * 100 : 0}%`, background: 'var(--success)' }} /></div></div>
        {current && E.isQA(ctx.user) && <div className="row"><Select style={{ width: 210 }} value={add} onChange={(e) => setAdd(e.target.value)}><option value="">{def.mode === 'users' ? 'Add investigator…' : 'Add department…'}</option>{def.mode === 'users' ? EMPLOYEES.filter((u) => !ps.some((p) => p.key === u.id)).map((u) => <option key={u.id} value={u.id}>{u.name} – {u.dept}</option>) : DEPARTMENTS.filter((d) => !ps.some((p) => p.key === d) && DEPT_HEAD[d]).map((d) => <option key={d}>{d}</option>)}</Select><Button sm icon={Plus} disabled={!add} onClick={() => { perform(rec, E.addAssessor, [def.key, def.mode === 'users' ? { userId: add } : { dept: add }], { success: 'Added – notified in parallel' }); setAdd(''); }}>Add</Button></div>}
      </div>
      <div className="pgrid">{ps.map((p) => <AssessorCard key={p.id + p.status + p.round} rec={rec} def={def} p={p} ctx={ctx} perform={perform} current={current} />)}</div>
      {P.removed?.length > 0 && <div className="small muted mt">Removed: {P.removed.map((x) => `${x.label} (${x.by}: ${x.comment})`).join(' · ')}</div>}
    </Card>
  );
}

// ------------------------------------------------------------------ AUDIT OBSERVATIONS
function ObservationsEditor({ rec, perform }) {
  const [o, setO] = useState({ description: '', area: '', clause: '', evidence: '', cls: '' });
  return (
    <div className="subcard">
      <div className="section-t">Observations ({rec.observations.length})</div>
      {rec.observations.map((x) => <div key={x.id} className="qrow"><span><b>{x.id}</b> <Badge tone={x.cls === 'Critical' ? 'red' : x.cls === 'Major' ? 'orange' : ''}>{x.cls}</Badge> {x.description}<div className="help">{x.area} · {x.clause} · evidence: {x.evidence}</div></span><Button sm variant="ghost" icon={Trash2} onClick={() => perform(rec, E.removeObservation, [x.id], { success: 'Observation removed' })}>Remove</Button></div>)}
      <div className="grid g2 mt-s"><Field label="Observation" req className="span2"><TextArea style={{ minHeight: 50 }} value={o.description} onChange={(e) => setO({ ...o, description: e.target.value })} /></Field><Field label="Area"><Input value={o.area} onChange={(e) => setO({ ...o, area: e.target.value })} /></Field><Field label="Reference clause"><Input value={o.clause} onChange={(e) => setO({ ...o, clause: e.target.value })} /></Field><Field label="Evidence"><Input value={o.evidence} onChange={(e) => setO({ ...o, evidence: e.target.value })} /></Field><Field label="Classification" req><Seg options={CLASSES} value={o.cls} onChange={(v) => setO({ ...o, cls: v })} /></Field></div>
      <div className="mt-s"><Button sm icon={Plus} onClick={() => perform(rec, E.addObservation, [o], { success: 'Observation recorded', after: () => setO({ description: '', area: '', clause: '', evidence: '', cls: '' }) })}>Record observation</Button></div>
    </div>
  );
}
function ObsReview({ rec, perform }) {
  const [c, setC] = useState({});
  return <div className="subcard"><div className="section-t">Observation responses</div>{rec.observations.map((o) => <div key={o.id} className="qrow" style={{ alignItems: 'flex-start' }}><span style={{ flex: 1 }}><b>{o.id}</b> <Badge tone={o.status === 'Accepted' ? 'green' : o.status === 'Returned' ? 'red' : 'blue'}>{o.status}</Badge> {o.description}{o.response && <div className="small mt-s"><b>Root cause:</b> {o.response.rootCause}<br /><b>Correction:</b> {o.response.correction}<br /><b>CAPA proposal:</b> {o.response.capaProposal} · due {fmtDate(o.response.due)} <span className="muted">({o.response.by})</span></div>}</span>
    {o.status === 'Responded' && <div className="col" style={{ width: 260 }}><Input placeholder="Comments (mandatory to return)" value={c[o.id] || ''} onChange={(e) => setC({ ...c, [o.id]: e.target.value })} /><div className="row"><Button sm variant="success" onClick={() => perform(rec, E.reviewObservation, [o.id, { decision: 'accept', comment: c[o.id] }], { success: `${o.id} accepted` })}>Accept</Button><Button sm variant="danger" onClick={() => perform(rec, E.reviewObservation, [o.id, { decision: 'return', comment: c[o.id] }], { success: `${o.id} returned to the owner` })}>Return</Button></div></div>}</div>)}</div>;
}
function ObsCapa({ rec, perform }) {
  return <div className="subcard"><div className="section-t">Outcome per accepted observation</div>{rec.observations.map((o) => <div key={o.id} className="qrow"><span style={{ flex: 1 }}><b>{o.id}</b> <Badge tone={o.cls === 'Major' || o.cls === 'Critical' ? 'orange' : ''}>{o.cls}</Badge> {o.description}<div className="help">Proposal: {o.response?.capaProposal}</div></span>
    <div className="row wrap" style={{ justifyContent: 'flex-end' }}><Select style={{ width: 160 }} value={o.outcome || ''} onChange={(e) => perform(rec, E.setObsOutcome, [o.id, { outcome: e.target.value }], { success: `${o.id}: ${e.target.value}` })}><option value="">Decide…</option><option>Linked CAPA</option><option>Direct action</option></Select>
      {o.outcome === 'Direct action' && <><Select style={{ width: 170 }} value={o.actionOwner || ''} onChange={(e) => perform(rec, E.setObsOutcome, [o.id, { outcome: o.outcome, actionOwner: e.target.value, actionDue: o.actionDue }], { success: 'Owner set' })}><option value="">Owner…</option>{EMPLOYEES.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select><Input type="date" style={{ width: 150 }} value={o.actionDue || ''} onChange={(e) => perform(rec, E.setObsOutcome, [o.id, { outcome: o.outcome, actionOwner: o.actionOwner, actionDue: e.target.value }], { success: 'Due date set' })} /></>}</div></div>)}</div>;
}
function ObservationsTab({ rec, ctx, perform, allRecords, open }) {
  const u = ctx.user;
  const respStage = rec.stage === 'response' && !E.isTerminal(rec);
  const head = E.actorIds(rec, 'auditee').includes(u.id);
  const [asg, setAsg] = useState({}); const [resp, setResp] = useState({});
  const [cls, setCls] = useState({});
  const canCls = rec.stage === 'report' && E.canAct(rec, u);
  if (!rec.observations.length) return <Empty>No observations recorded yet.</Empty>;
  return (
    <div className="col">{rec.observations.map((o) => {
      const r = resp[o.id] || { rootCause: o.response?.rootCause || '', correction: o.response?.correction || '', capaProposal: o.response?.capaProposal || '', due: o.response?.due || '' };
      const canResp = respStage && ['Assigned', 'Returned'].includes(o.status) && (o.ownerId === u.id || head);
      const capa = o.capaId && allRecords.find((x) => x.id === o.capaId);
      const task = o.taskId && rec.tasks.find((t) => t.id === o.taskId);
      return (
        <div key={o.id} className={cx('acard', canResp && 'mine')}>
          <div className="row between wrap"><div className="row wrap"><b>{o.id}</b><Badge tone={o.cls === 'Critical' ? 'red' : o.cls === 'Major' ? 'orange' : ''}>{o.cls}</Badge><Badge tone={o.status === 'Accepted' ? 'green' : o.status === 'Returned' ? 'red' : o.status === 'Responded' ? 'blue' : 'orange'}>{o.status}</Badge></div><span className="small muted">Owner: <b>{nm(o.ownerId)}</b></span></div>
          <div className="mt-s">{o.description}</div><div className="small muted">{o.area} · clause {o.clause} · evidence: {o.evidence}</div>
          {o.response && !canResp && <div className="small mt-s"><b>Root cause:</b> {o.response.rootCause}<br /><b>Correction:</b> {o.response.correction}<br /><b>CAPA proposal:</b> {o.response.capaProposal} · due {fmtDate(o.response.due)}</div>}
          {o.qaComment && o.status === 'Returned' && <Banner tone="warn" icon={Undo2}><b>Returned by QA:</b> {o.qaComment}</Banner>}
          {(capa || task) && <div className="row wrap mt-s small">{capa && <><span>Linked CAPA:</span><a onClick={() => open(capa)}><b>{capa.number}</b></a><StatusBadge status={capa.status} /></>}{task && <><span>Direct action {task.id}:</span><Badge tone={TASK_TONE[task.status]}>{task.status}</Badge></>}</div>}
          {canCls && <div className="row wrap mt-s"><Select style={{ width: 130 }} value={cls[o.id]?.cls || o.cls} onChange={(e) => setCls({ ...cls, [o.id]: { ...cls[o.id], cls: e.target.value } })}>{CLASSES.map((c) => <option key={c}>{c}</option>)}</Select><Input style={{ flex: 1 }} placeholder="Justification for re-classification" value={cls[o.id]?.comment || ''} onChange={(e) => setCls({ ...cls, [o.id]: { ...cls[o.id], comment: e.target.value } })} /><Button sm onClick={() => perform(rec, E.classifyObservation, [o.id, { cls: cls[o.id]?.cls || o.cls, comment: cls[o.id]?.comment }], { success: 'Re-classified' })}>Re-classify</Button></div>}
          {respStage && head && ['Open', 'Assigned', 'Returned'].includes(o.status) && <div className="row wrap mt-s"><span className="small strong">Assign owner:</span><Select style={{ width: 240 }} value={asg[o.id] || o.ownerId || ''} onChange={(e) => setAsg({ ...asg, [o.id]: e.target.value })}><option value="">Select…</option>{EMPLOYEES.map((x) => <option key={x.id} value={x.id}>{x.name} – {x.dept}</option>)}</Select><Button sm icon={UserPlus} onClick={() => perform(rec, E.assignObservation, [o.id, asg[o.id] || o.ownerId], { success: 'Owner assigned and notified' })}>Assign</Button></div>}
          {canResp && <div className="grid g2 mt"><Field label="Root cause" req><TextArea style={{ minHeight: 50 }} value={r.rootCause} onChange={(e) => setResp({ ...resp, [o.id]: { ...r, rootCause: e.target.value } })} /></Field><Field label="Correction" req><TextArea style={{ minHeight: 50 }} value={r.correction} onChange={(e) => setResp({ ...resp, [o.id]: { ...r, correction: e.target.value } })} /></Field><Field label="CAPA proposal" req><Input value={r.capaProposal} onChange={(e) => setResp({ ...resp, [o.id]: { ...r, capaProposal: e.target.value } })} /></Field><Field label="Proposed due date" req><Input type="date" value={r.due} onChange={(e) => setResp({ ...resp, [o.id]: { ...r, due: e.target.value } })} /></Field><div><Button variant="primary" icon={Send} onClick={() => perform(rec, E.respondObservation, [o.id, r], { success: `Response to ${o.id} submitted` })}>Submit response</Button></div></div>}
        </div>);
    })}</div>
  );
}

// ------------------------------------------------------------------ role panels
function Panels({ rec, ctx, perm, perform, setTab, onEdit, refs }) {
  const [c, setC] = useState('');
  const def = E.stageDef(rec);
  const out = [];
  const ret = rec.comments.filter((x) => x.kind === 'return').slice(-1)[0] || (rec.status === S.RETURNED ? [...rec.approvals].reverse().find((a) => a.comment) : null);
  if (perm.edit) out.push(<Panel key="e" title={rec.status === S.RETURNED ? 'Your action: revise and resubmit' : 'Your action: complete and submit'} sub={rec.status === S.RETURNED ? 'Previous comments and revision history stay available' : `${def.label} – submit to send it to ${E.journeyOf(rec, ctx.now).next.who}`}>
    {rec.status === S.RETURNED && ret && <Banner tone="warn" icon={Undo2}><b>{ret.by} returned this record:</b> {ret.text || ret.comment}</Banner>}
    <div className="row wrap"><Button variant="primary" icon={Pencil} onClick={onEdit}>{rec.status === S.RETURNED ? 'Edit and resubmit' : 'Edit and submit'}</Button>{def.allowActions && <Button onClick={() => setTab('actions')}>Plan actions</Button>}</div></Panel>);
  if (perm.act) out.push(<StagePanel key={`s-${rec.stage}-${rec.revision}-${rec.history.length}`} rec={rec} ctx={ctx} perform={perform} setTab={setTab} refs={refs} />);
  if (def.kind === 'parallel' && !E.isTerminal(rec)) {
    const ps = E.parallelOf(rec, def.key).participants;
    const involved = ps.some((p) => (p.userId === ctx.user.id && p.status === 'Pending')) || (rec.initiatorId === ctx.user.id && ps.some((p) => p.status === 'Clarification requested')) || (E.isQA(ctx.user) && ps.some((p) => p.status === 'Not acceptable'));
    const done = ps.filter((p) => E.FINAL_P.includes(p.status)).length;
    out.push(<Panel key="pw" tone={involved ? '' : 'wait'} title={involved ? `Your action: ${def.label}` : `${def.label} in progress`} sub={involved ? 'Your item is highlighted on the assessment board below' : 'All designated departments assess at the same time; the record moves on automatically when every assessment is complete'} right={<Button sm variant={involved ? 'primary' : ''} onClick={() => setTab('assessments')}>Open board</Button>}>
      <div><div className="row between small"><span><b>{done} of {ps.length}</b> complete</span></div><div className="bar mt-s"><i style={{ width: `${ps.length ? (done / ps.length) * 100 : 0}%`, background: 'var(--success)' }} /></div></div>
      <div className="row wrap">{ps.map((p) => <span key={p.id} className="file-chip" style={{ cursor: 'pointer' }} onClick={() => setTab('assessments')}>{p.label}: <Badge tone={P_TONE[p.status]}>{p.status === 'Submitted' ? p.decision : p.status}</Badge></span>)}</div>
    </Panel>);
  }
  if (def.kind === 'obsResponse' && !E.isTerminal(rec)) {
    const head = E.actorIds(rec, 'auditee').includes(ctx.user.id);
    const mine = rec.observations.filter((o) => o.ownerId === ctx.user.id && ['Assigned', 'Returned'].includes(o.status));
    if (head || mine.length) out.push(<Panel key="or" title={head ? 'Your action: assign owners and respond to observations' : `Your action: respond to ${mine.length} observation(s)`} sub="Root cause · correction · CAPA proposal · due dates"><div className="small">{rec.observations.filter((o) => ['Responded', 'Accepted'].includes(o.status)).length} of {rec.observations.length} responded. When all are responded, the record goes to QA automatically.</div><div><Button variant="primary" onClick={() => setTab('observations')}>Open observations</Button></div></Panel>);
  }
  const mine = rec.tasks.filter((t) => E.taskPerms(rec, t, ctx).work);
  if (mine.length) out.push(<Panel key="m" title={`Your action: ${mine.length} open action(s) assigned to you`} sub="Update status, upload evidence, submit for verification — or request an extension"><div><Button variant="primary" onClick={() => setTab('actions')}>Open my actions</Button></div></Panel>);
  const others = rec.tasks.filter((t) => { const tp = E.taskPerms(rec, t, ctx); return tp.verify || tp.extReview || tp.extApprove || tp.authorize; });
  if (others.length) out.push(<Panel key="o" title={`Your action: ${others.length} action(s) need your verification / decision`} sub="Verification, extension review / approval or QA authorization"><div><Button variant="primary" onClick={() => setTab('actions')}>Open actions</Button></div></Panel>);
  if (perm.ack) out.push(<Panel key="ack" title="Acknowledgement to complainant" sub="Sent from template; date and copy are logged (timeline configurable)"><div className="row"><Button icon={Mail} onClick={() => perform(rec, E.acknowledge, [{ channel: 'Email' }], { success: 'Acknowledgement sent and logged' })}>Send acknowledgement (template)</Button></div></Panel>);
  if (!out.length) out.push(<Panel key="w" tone="wait" title={E.isTerminal(rec) ? `Record ${rec.status.toLowerCase()} and locked` : 'Waiting on'} sub={E.isTerminal(rec) ? 'Read-only' : 'No action required from you at this step'}><div className="muted">{E.journeyOf(rec, ctx.now).here.title} — <b>{E.journeyOf(rec, ctx.now).here.who}</b>. Use the tabs below to review the record and its full audit trail.</div></Panel>);
  return <div className="col" style={{ gap: 16 }}>{out}</div>;
}

// ------------------------------------------------------------------ actions (tasks) tab
function TaskForm({ rec, ctx, perform, onDone }) {
  const [f, setF] = useState({ description: '', ownerId: '', priority: 'Medium', target: '', requiredDocs: '', verificationReq: 'Reviewer / QA checks completion remarks and evidence', verifierId: '', actionType: rec.type === 'change' ? 'Implementation' : 'Corrective', waitCC: false });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const impl = rec.stage === 'implementation';
  const sub = !impl ? 'Planned now – activated and assigned only after approval' : E.isQA(ctx.user) ? 'Extra action after approval – active immediately (QA)' : 'Extra action after approval – needs QA authorization';
  const ccOpt = rec.type === 'capa' && (rec.data.plan?.raiseCC === 'Yes' || E.stageDef(rec).key === 'plan');
  return (
    <Card title="Create action" sub={sub}>
      <div className="grid g3">
        <Field label="Action description" req className="grow"><TextArea style={{ minHeight: 60 }} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <div className="col"><Field label="Responsible person (any department)" req><Select value={f.ownerId} onChange={(e) => set('ownerId', e.target.value)}><option value="">Select…</option>{EMPLOYEES.map((u) => <option key={u.id} value={u.id}>{u.name} – {u.dept}</option>)}</Select></Field>
          <div className="grid g2"><Field label="Type"><Select value={f.actionType} onChange={(e) => set('actionType', e.target.value)}>{ACTION_TYPES.map((p) => <option key={p}>{p}</option>)}</Select></Field><Field label="Priority"><Select value={f.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</Select></Field></div>
          <Field label="Target date" req><Input type="date" value={f.target} onChange={(e) => set('target', e.target.value)} /></Field></div>
        <div className="col"><Field label="Required documents"><Input value={f.requiredDocs} onChange={(e) => set('requiredDocs', e.target.value)} /></Field><Field label="Verification requirement"><Input value={f.verificationReq} onChange={(e) => set('verificationReq', e.target.value)} /></Field>
          <Field label="Verifier" help={TYPES[rec.type].taskVerifier === 'initiator' ? 'Change Control: the initiator verifies (no separate Dept Head verification).' : ''}><Select value={f.verifierId} onChange={(e) => set('verifierId', e.target.value)}><option value="">Default ({TYPES[rec.type].taskVerifier === 'initiator' ? 'initiator' : 'QA Designee'})</option>{USERS.filter((u) => E.isQA(u) || u.id === rec.initiatorId).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          {ccOpt && <label className={cx('chk', f.waitCC && 'on')}><input type="checkbox" checked={f.waitCC} onChange={(e) => set('waitCC', e.target.checked)} />Depends on the linked Change Control (waits for CC approval)</label>}</div>
      </div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}><Button variant="primary" icon={Plus} onClick={() => perform(rec, E.addTask, [f], { success: impl ? 'Action added' : 'Action planned', after: onDone })}>Add action</Button></div>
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
function TaskDetail({ rec, t, ctx, perform, allRecords, refs }) {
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
        <dt>Owner / department</dt><dd>{nm(t.ownerId)} · {t.department}</dd><dt>Type / priority</dt><dd>{t.actionType} · <PriorityBadge p={t.priority} /></dd>
        <dt>Original target date</dt><dd>{fmtDate(t.originalTarget)}</dd><dt>Active target date</dt><dd><b>{fmtDate(t.target)}</b>{t.target !== t.originalTarget && <span className="muted small"> (revised by approved extension)</span>}</dd>
        <dt>Required documents</dt><dd>{t.requiredDocs || '—'}</dd><dt>Verification</dt><dd>{t.verificationReq} <span className="muted small">· verifier {nm(t.verifierId)}</span></dd>
        {t.source && <><dt>Source</dt><dd>{t.source}</dd></>}
      </dl>
      {t.reworks.slice(-1).map((w, i) => <Banner key={i} tone="warn" icon={Undo2}><b>Rework requested by {w.by}:</b> {w.comment}</Banner>)}
      {t.remarks && !tp.work && <div className="small"><b>Completion remarks:</b> {t.remarks}</div>}
      <div className="row wrap small">{rec.attachments.filter((a) => a.taskId === t.id).map((a) => <span key={a.id} className="file-chip"><Paperclip size={12} /> {a.name}</span>)}{t.evidenceNA && <span className="muted">No evidence applicable</span>}{t.linked.map((l) => <span key={l.refId} className="file-chip"><Link2 size={12} /> {l.label}</span>)}</div>
      {tp.authorize && <div className="card pad col"><div className="section-t">QA authorization of extra action</div><Input placeholder="Comments (mandatory to decline)" value={vc} onChange={(e) => setVc(e.target.value)} /><div className="row"><Button variant="success" icon={ShieldCheck} onClick={() => perform(rec, E.authorizeTask, [t.id, { decision: 'approve', comment: vc }], { success: 'Extra action authorized – owner notified' })}>Authorize</Button><Button variant="danger" onClick={() => perform(rec, E.authorizeTask, [t.id, { decision: 'decline', comment: vc }], { success: 'Extra action declined' })}>Decline</Button></div></div>}
      {tp.work && (
        <div className="card pad col">
          <div className="section-t">Implementation & evidence</div>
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
        <div className="card pad col"><div className="section-t">Verification / review</div>
          <div className="small"><b>Completion remarks:</b> {t.remarks}</div>
          <Field label="Verification comments" help="Mandatory when rejecting."><Input value={vc} onChange={(e) => setVc(e.target.value)} /></Field>
          <div className="row"><Button variant="success" icon={CheckCircle2} onClick={() => perform(rec, E.verifyTask, [t.id, { decision: 'accept', comment: vc }], { sign: 'Verified', summary: `Accept ${t.id}`, success: 'Action verified' })}>Accept</Button><Button variant="danger" icon={XCircle} onClick={() => perform(rec, E.verifyTask, [t.id, { decision: 'reject', comment: vc }], { success: 'Returned to owner for rework' })}>Reject</Button></div></div>
      )}
      {tp.requestExt && (
        <div className="card pad col"><div className="section-t">Extension request</div>
          <div className="help">Owner → Owner’s Department Head review → QA Head approval. The original target date is never overwritten; the revised date becomes active only after QA Head approval.</div>
          <div className="grid g2"><Field label="Reason" req><Input value={ext.reason} onChange={(e) => setExt({ ...ext, reason: e.target.value })} /></Field><Field label="Proposed revised target date" req><Input type="date" value={ext.proposedDate} onChange={(e) => setExt({ ...ext, proposedDate: e.target.value })} /></Field></div>
          <div><Button icon={Clock} onClick={() => perform(rec, E.requestExtension, [t.id, ext], { success: 'Extension request submitted' })}>{t.extensions.length ? 'Revise and resubmit extension' : 'Request extension'}</Button></div></div>
      )}
      {(tp.extReview || tp.extApprove) && (
        <div className="card pad col"><div className="section-t">{tp.extReview ? 'Extension review – Owner’s Department Head' : 'Extension approval – QA Head'}</div>
          <div className="small">{t.target} → <b>{pe.proposedDate}</b> · {pe.reason}</div>
          <Field label="Comments" help="Mandatory."><Input value={ec} onChange={(e) => setEc(e.target.value)} /></Field>
          {tp.extReview ? <div className="row"><Button variant="primary" onClick={() => perform(rec, E.extensionReview, [t.id, { decision: 'forward', comment: ec }], { success: 'Reviewed – sent to QA Head' })}>Review &amp; forward to QA Head</Button><Button onClick={() => perform(rec, E.extensionReview, [t.id, { decision: 'return', comment: ec }], { success: 'Returned to requester' })}>Return to requester</Button></div>
            : <div className="row wrap"><Button variant="success" icon={ShieldCheck} onClick={() => perform(rec, E.extensionDecision, [t.id, { decision: 'approve', comment: ec }], { sign: 'Extension approved', summary: `Approve extension for ${t.id}`, success: 'Extension approved – new target active' })}>Approve</Button><Button onClick={() => perform(rec, E.extensionDecision, [t.id, { decision: 'return', comment: ec }], { success: 'Returned for revision' })}>Return</Button><Button variant="danger" onClick={() => perform(rec, E.extensionDecision, [t.id, { decision: 'reject', comment: ec }], { success: 'Extension rejected' })}>Reject</Button></div>}</div>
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
  const { rec, ctx, perm, perform, initialOpen } = props;
  const [open, setOpen] = useState(initialOpen || null); const [adding, setAdding] = useState(false);
  return (
    <div className="col">
      {perm.addTask && <div className="row"><Button icon={Plus} variant={adding ? '' : 'primary'} onClick={() => setAdding(!adding)}>{adding ? 'Close form' : 'Create action'}</Button></div>}
      {adding && <TaskForm rec={rec} ctx={ctx} perform={perform} onDone={() => setAdding(false)} />}
      {!rec.tasks.length ? <Empty>No actions yet. {E.stageIdx(rec) < E.flow(rec).findIndex((s) => s.kind === 'implementation') ? 'Actions are proposed during the workflow (assessments, CAPA decision, action plan) and activate only after approval.' : ''}</Empty> : (
        <Card pad={false}><table className="t"><thead><tr><th>ID</th><th>Action</th><th>Owner</th><th>Type / source</th><th>Target date</th><th>Status</th><th></th></tr></thead>
          <tbody>{rec.tasks.map((t) => {
            const od = E.isOverdue(t, ctx.now); const pe = E.pendingExt(t); const tp = E.taskPerms(rec, t, ctx);
            return <React.Fragment key={t.id}>
              <tr className="click" onClick={() => setOpen(open === t.id ? null : t.id)}>
                <td className="mono">{t.id}</td><td>{t.description}</td><td>{nm(t.ownerId)}<div className="small muted">{t.department}</div></td><td className="small">{t.actionType}<div className="muted">{t.source}</div></td>
                <td>{fmtDate(t.target)}{t.target !== t.originalTarget && <div className="small muted">orig. {fmtDate(t.originalTarget)}</div>}</td>
                <td><div className="row wrap"><Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>{od && <Badge tone="red">OVERDUE {E.overdueDays(t, ctx.now)}d</Badge>}{pe && <Badge tone="orange">Extension: {pe.status.replace('Pending ', '')}</Badge>}</div></td>
                <td><div className="row">{tp.remove && <Button sm variant="ghost" icon={Trash2} onClick={(e) => { e.stopPropagation(); perform(rec, E.removeTask, [t.id], { success: 'Planned action removed' }); }} />}<Button sm>{open === t.id ? 'Hide' : 'Open'}</Button></div></td></tr>
              {open === t.id && <tr><td colSpan={7} style={{ padding: 0 }}><TaskDetail {...props} t={t} /></td></tr>}
            </React.Fragment>;
          })}</tbody></table></Card>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ other tabs
function Details({ rec, refs, allRecords, open }) {
  const ty = TYPES[rec.type];
  const kv = (k, v) => <React.Fragment key={k}><dt>{k}</dt><dd>{v || '—'}</dd></React.Fragment>;
  const parent = rec.parentId && allRecords.find((x) => x.id === rec.parentId);
  return (
    <div className="grid g-main"><Card title="Record details"><dl className="kv">{kv('Title', rec.title)}{kv(ty.categoryLabel, rec.category)}{kv('Description', <span style={{ whiteSpace: 'pre-wrap' }}>{rec.description}</span>)}{ty.fields.filter((f) => E.shown(f, rec.fields, rec)).map((f) => kv(f.label, displayValue(f, rec.fields[f.id], refs)))}</dl></Card>
      <Card title="Record summary"><dl className="kv" style={{ gridTemplateColumns: '130px 1fr' }}>{kv('Number', <>{rec.number}{rec.tempNumber && <div className="small muted">Draft ID {rec.tempNumber}</div>}{rec.isTemp && <div className="small muted">Temporary draft ID – official number at QA screening</div>}</>)}{kv('Type', ty.label)}{kv('Status', <StatusBadge status={rec.status} />)}{kv('Stage', E.isTerminal(rec) ? '—' : E.stageDef(rec).label)}{kv('Classification', rec.classification)}{kv('Priority', <PriorityBadge p={rec.priority} />)}{kv('Initiator', rec.initiatorName)}{kv('Department', rec.department)}{rec.assign?.owner && kv(rec.type === 'capa' ? 'CAPA owner' : 'Investigation lead', nm(rec.assign.owner))}{kv('Initiated', fmtDate(rec.initiatedAt))}{kv('Target date', fmtDate(rec.targetDate))}{kv('Revision', rec.revision)}{parent && kv('Raised from', <a onClick={() => open(parent)}>{parent.number}</a>)}{rec.ack && kv('Acknowledged', `${fmtDate(rec.ack.at)} · ${rec.ack.channel}`)}{rec.planHistory?.length > 0 && kv('Original plan', rec.planHistory.map((p) => `${fmtDate(p.start)} (changed by ${p.by})`).join('; '))}{rec.closedAt && kv(rec.status === S.CLOSED ? 'Closed' : 'Ended', fmtDate(rec.closedAt))}</dl></Card></div>
  );
}
function WorkflowTab({ rec, ctx, refs, setTab }) {
  const f = E.flow(rec); const cur = E.stageIdx(rec);
  return (
    <Card title="Workflow – stages, decisions and captured data" sub="Each stage of this event type with its responsible role, the decisions taken and the data recorded">
      <div className="timeline">{f.map((s, i) => {
        const st = E.isTerminal(rec) ? (rec.approvals.some((a) => a.stage === s.label) || i <= cur ? 'ok' : '') : i < cur ? 'ok' : i === cur ? 'sig' : '';
        const decisions = rec.approvals.filter((a) => a.stage === s.label);
        const data = rec.data[s.key];
        const who = s.kind === 'parallel' ? (s.mode === 'users' ? 'Assigned investigators (parallel)' : 'Department Heads (parallel)') : s.kind === 'implementation' ? 'Action owners → verifiers' : s.kind === 'obsResponse' ? 'Auditee Dept Head + observation owners' : s.kind === 'draft' ? 'Initiator' : { dh: 'Department Head', qa: 'QA', qa_head: 'QA Head', ra: 'Regulatory Affairs', owner: 'Investigation / CAPA owner', eff: 'Effectiveness-check owner', auditor: 'Lead auditor', auditee: 'Auditee Department Head', initiator: 'Initiator' }[s.actor];
        return (
          <div key={s.key} className={cx('tl', st)}><span className="pt" />
            <div className="row between wrap"><div><b>{i + 1}. {s.label}</b> <span className="small muted">· {who}</span></div>{i === cur && !E.isTerminal(rec) && <Badge tone="orange">Current stage</Badge>}</div>
            {s.kind === 'parallel' && E.parallelOf(rec, s.key).participants.length > 0 && <div className="small mt-s">{E.parallelOf(rec, s.key).participants.map((p) => <span key={p.id} className="file-chip" style={{ marginRight: 6 }}>{p.label}: <b>{p.status === 'Submitted' ? p.decision : p.status}</b></span>)} <a onClick={() => setTab('assessments')}>Open board</a></div>}
            {data && s.fields && <dl className="kv small mt-s" style={{ gridTemplateColumns: '220px 1fr' }}>{s.fields.filter((fd) => data[fd.id] !== undefined && data[fd.id] !== '' && E.shown(fd, data, rec)).map((fd) => <React.Fragment key={fd.id}><dt>{fd.label}</dt><dd>{fd.type === 'calc' ? fd.calc(data) : displayValue(fd, data[fd.id], refs)}</dd></React.Fragment>)}</dl>}
            {decisions.map((a, j) => <div key={j} className="small mt-s"><Badge tone={/Return|Reject|Cancel|failed|invalid/i.test(a.action) ? 'red' : 'green'}>{a.action}</Badge> <span className="muted">{a.by} · {fmtDateTime(a.at)}{a.signed ? ' · e-signed' : ''}</span>{a.comment && <div>“{a.comment}”</div>}</div>)}
          </div>);
      })}</div>
    </Card>
  );
}
function ReviewTab({ rec, perm, perform }) {
  const [t, setT] = useState('');
  return (
    <div className="col">
      <Card title="Approval & decision history" sub="Stage, decision maker, date-time, action and comments (e-signed decisions marked)">
        {rec.approvals.length ? <table className="t"><thead><tr><th>Date / time</th><th>Stage</th><th>By</th><th>Action</th><th>Comments</th><th>Rev.</th></tr></thead><tbody>{rec.approvals.map((a, i) => <tr key={i}><td>{fmtDateTime(a.at)}</td><td>{a.stage}</td><td>{a.by}{a.signed && <div className="small muted"><ShieldCheck size={11} /> e-signature</div>}</td><td><Badge tone={/Return|Reject|Cancel|failed|invalid/i.test(a.action) ? 'red' : 'green'}>{a.action}</Badge></td><td>{a.comment || '—'}</td><td>{a.revision}</td></tr>)}</tbody></table> : <Empty>No decisions yet.</Empty>}
      </Card>
      <Card title="Comments" sub="All comments from earlier revisions remain visible">
        <div className="col">{rec.comments.map((c) => <div key={c.id} className="acard"><div className="row between wrap"><b>{c.by} <span className="muted small">· {c.role} · {c.stage} · revision {c.revision}</span></b><span className="small muted">{fmtDateTime(c.at)}</span></div><div className="mt-s">{c.text}</div></div>)}{!rec.comments.length && <div className="muted">No comments yet.</div>}</div>
        {perm.comment && <div className="row mt"><div className="grow"><Input placeholder="Add a comment" value={t} onChange={(e) => setT(e.target.value)} /></div><Button icon={MessageSquare} onClick={() => perform(rec, E.addComment, [{ text: t }], { success: 'Comment added', after: () => setT('') })}>Add comment</Button></div>}
      </Card>
    </div>
  );
}
function RelatedTab({ rec, perm, perform, allRecords, refs, open, viewRef }) {
  const [sel, setSel] = useState('');
  const cand = [...allRecords.filter((r) => r.id !== rec.id).map((r) => ({ v: 'q:' + r.id, label: `${r.number} · ${r.title}`, kind: 'qms', refId: r.id })), ...refs.map((r) => ({ v: 'r:' + r.id, label: `${r.id} · ${r.title}`, kind: 'ref', refId: r.id }))].filter((c) => !rec.related.some((x) => x.refId === c.refId));
  return (
    <div className="col"><Card title="Related Records" sub="Any record can be linked to any other (subject to permissions). Links raised by the workflow are two-way and show the live status." pad={false}>
      {rec.related.length ? <table className="t"><thead><tr><th>Record type</th><th>Record no.</th><th>Relationship</th><th>Status</th><th>Action</th></tr></thead><tbody>{rec.related.map((x) => {
        const q = x.kind === 'qms' ? allRecords.find((r) => r.id === x.refId) : null; const rf = x.kind === 'ref' ? refs.find((r) => r.id === x.refId) : null;
        return <tr key={x.id}><td>{q ? TYPES[q.type].label : rf?.type}</td><td><b>{q?.number || rf?.id}</b><div className="small muted">{(q?.title || rf?.title)}</div></td><td className="small">{x.note || 'Linked'}</td><td>{q ? <><StatusBadge status={q.status} />{!E.isTerminal(q) && <div className="small muted">{E.stageDef(q).label}</div>}</> : <Badge tone={['Effective', 'Completed', 'Approved'].includes(rf?.status) ? 'green' : 'orange'}>{rf?.status}</Badge>}</td>
          <td><div className="row"><Button sm variant="primary" icon={ExternalLink} onClick={() => (q ? open(q) : viewRef(rf))}>Open</Button>{perm.link && !(rec.children || []).includes(x.refId) && x.note !== 'Source record' && <Button sm variant="ghost" onClick={() => perform(rec, E.removeRelated, [x.id], { success: 'Link removed' })}>Unlink</Button>}</div></td></tr>; })}</tbody></table> : <Empty>No related records linked.</Empty>}
    </Card>
      {perm.link && <div className="row"><Select style={{ maxWidth: 460 }} value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Link a related record…</option>{cand.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}</Select><Button icon={Link2} disabled={!sel} onClick={() => { const c = cand.find((x) => x.v === sel); perform(rec, E.addRelated, [{ kind: c.kind, refId: c.refId, label: c.label }], { success: 'Related record linked' }); setSel(''); }}>Link</Button></div>}
    </div>
  );
}
function AttachTab({ rec, perm, perform, preview }) {
  const [dt, setDt] = useState('Supporting document'); const [ver, setVer] = useState('1.0');
  return (
    <div className="col"><Card title="Attachments" sub="Multiple attachments at initiation, investigation, action, review and closure; name/type, version, uploader and date-time captured; read-only after closure" pad={false}>
      {rec.attachments.length ? <table className="t"><thead><tr><th>Name</th><th>Type</th><th>Version</th><th>Stage</th><th>Uploaded by</th><th>Date / time</th><th></th></tr></thead><tbody>{rec.attachments.map((a) => <tr key={a.id}><td><FileText size={14} /> {a.name}{a.taskId && <div className="small muted">Action {a.taskId}</div>}</td><td>{a.docType}</td><td>v{a.version}</td><td>{a.stage}</td><td>{a.by}</td><td>{fmtDateTime(a.at)}</td><td><Button sm onClick={() => preview(a)}>Open</Button></td></tr>)}</tbody></table> : <Empty>No attachments yet.</Empty>}</Card>
      {perm.attach && <div className="row wrap"><Select style={{ width: 240 }} value={dt} onChange={(e) => setDt(e.target.value)}>{ATTACHMENT_TYPES.map((x) => <option key={x}>{x}</option>)}</Select><Input style={{ width: 110 }} value={ver} onChange={(e) => setVer(e.target.value)} placeholder="Version" /><FilePicker label="Upload attachment" onPick={(n) => perform(rec, E.addAttachment, [{ name: n, docType: dt, version: ver }], { success: 'Attachment uploaded' })} /></div>}
    </div>
  );
}
export function AuditTable({ rows, showRec }) {
  return <div className="table-wrap"><table className="t"><thead><tr><th>Date & time</th>{showRec && <th>Record</th>}<th>User</th><th>Activity</th><th>Prev. value</th><th>New value</th><th>Comment</th></tr></thead><tbody>{rows.map((h) => <tr key={h.id}><td className="mono" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(h.at)}</td>{showRec && <td className="cc-no">{h.number}</td>}<td>{h.user}<div className="small muted">{h.role}</div></td><td><b>{h.activity}</b></td><td>{h.prev}</td><td>{h.next}</td><td>{h.comment || '—'}</td></tr>)}</tbody></table></div>;
}
function AuditTab({ rec }) {
  const rows = [...rec.history].reverse();
  return <Card title="Audit trail" sub="Every activity with user, date-time, previous and new value, and comment – not editable or deletable" right={<Button sm icon={Download} onClick={() => downloadCSV(`${rec.number}-audit.csv`, [['Date/time', 'User', 'Activity', 'Prev', 'New', 'Comment'], ...rec.history.map((h) => [h.at, h.user, h.activity, h.prev, h.next, h.comment])])}>Export</Button>} pad={false}><AuditTable rows={rows} /></Card>;
}

// ------------------------------------------------------------------ workspace
export default function Record(props) {
  const { rec, ctx, onBack, onEdit, tab, setTab, refs, allRecords, open } = props;
  const perm = E.perms(rec, ctx);
  const [viewRef, setViewRef] = useState(null); const [prev, setPrev] = useState(null); const [cancel, setCancel] = useState(false); const [cc, setCc] = useState('');
  const odCount = rec.tasks.filter((t) => E.isOverdue(t, ctx.now)).length;
  const parallelStages = E.flow(rec).filter((s) => s.kind === 'parallel');
  const tabs = [['details', 'Details'], ['workflow', 'Workflow'], ...(parallelStages.length ? [['assessments', 'Assessments', parallelStages.reduce((n, s) => n + E.parallelOf(rec, s.key).participants.length, 0)]] : []), ...(rec.type === 'audit' ? [['observations', 'Observations', rec.observations.length]] : []), ['actions', 'Actions', rec.tasks.length], ['review', 'Decisions & Comments', rec.approvals.length], ['related', 'Related Records', rec.related.length], ['attach', 'Attachments', rec.attachments.length], ['audit', 'Audit Trail', rec.history.length]];
  const p2 = { ...props, perm, viewRef: setViewRef, preview: setPrev };
  const def = E.stageDef(rec);
  return (
    <div className="col" style={{ gap: 16 }}>
      <div><button className="btn ghost" onClick={onBack}><ArrowLeft size={16} /> Back</button></div>
      <div className="card">
        <div className="card-h" style={{ alignItems: 'flex-start' }}>
          <div><div className="row wrap"><span className="cc-no" style={{ fontSize: 16 }}>{rec.number}</span><StatusBadge status={rec.status} />{!E.isTerminal(rec) && <Badge tone="navy">Stage: {def.label}</Badge>}<Badge tone={TYPES[rec.type].tone || 'navy'}>{TYPES[rec.type].label}</Badge><PriorityBadge p={rec.priority} /><FlagBadges rec={rec} />{odCount > 0 && <Badge tone="red">{odCount} OVERDUE</Badge>}{rec.revision > 1 && <Badge tone="orange">Revision {rec.revision}</Badge>}{E.isTerminal(rec) && <Badge tone="green"><Lock size={11} /> Locked</Badge>}</div>
            <h1 style={{ marginTop: 6 }}>{rec.title}</h1><div className="muted small mt-s">Initiated by {rec.initiatorName} · {rec.department} · {fmtDate(rec.initiatedAt)} · target {fmtDate(rec.targetDate)}{rec.isTemp ? ' · temporary draft ID' : ''}</div></div>
          <div className="row">{perm.edit && <Button icon={Pencil} onClick={onEdit}>Edit</Button>}{perm.cancel && <Button variant="danger" icon={Ban} onClick={() => setCancel(true)}>Cancel / Void</Button>}</div>
        </div>
        <Tracker rec={rec} />
        <Journey rec={rec} now={ctx.now} />
      </div>
      <Panels rec={rec} ctx={ctx} perm={perm} perform={props.perform} setTab={setTab} onEdit={onEdit} refs={refs} />
      <div className="card"><div className="tabs">{tabs.map(([k, l, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{n !== undefined && <span className="n">{n}</span>}</button>)}</div>
        <div className="card-b" style={{ background: '#fafbfd', borderRadius: '0 0 10px 10px' }}>
          {tab === 'details' && <Details rec={rec} refs={refs} allRecords={allRecords} open={open} />}
          {tab === 'workflow' && <WorkflowTab rec={rec} ctx={ctx} refs={refs} setTab={setTab} />}
          {tab === 'assessments' && <div className="col" style={{ gap: 16 }}>{parallelStages.map((s) => <ParallelBoard key={s.key + rec.history.length} rec={rec} def={s} ctx={ctx} perform={props.perform} />)}</div>}
          {tab === 'observations' && <ObservationsTab {...p2} />}
          {tab === 'actions' && <ActionsTab key={rec.id} {...p2} />}{tab === 'review' && <ReviewTab {...p2} />}{tab === 'related' && <RelatedTab {...p2} />}{tab === 'attach' && <AttachTab {...p2} />}{tab === 'audit' && <AuditTab rec={rec} />}
        </div></div>
      {viewRef && <Modal title={`${viewRef.id} · ${viewRef.title}`} sub={`${viewRef.type} (linked reference record)`} onClose={() => setViewRef(null)} footer={<Button onClick={() => setViewRef(null)}>Close</Button>}><dl className="kv"><dt>Status</dt><dd><Badge tone="green">{viewRef.status}</Badge></dd><dt>Version</dt><dd>{viewRef.version}</dd><dt>Owner</dt><dd>{viewRef.owner}</dd><dt>Date</dt><dd>{fmtDate(viewRef.date)}</dd></dl></Modal>}
      {prev && <Modal title={prev.name} sub={`${prev.docType} · v${prev.version} · ${prev.stage}`} onClose={() => setPrev(null)} footer={<Button onClick={() => setPrev(null)}>Close</Button>}><div className="preview"><FileText size={36} /><div>Document preview (prototype)</div></div><div className="small muted">Uploaded by {prev.by} on {fmtDateTime(prev.at)}. Access is subject to your permissions.</div></Modal>}
      {cancel && <Modal title={`Cancel / Void ${rec.number}`} sub="Only with documented justification and QA Head approval (e-signature)" onClose={() => setCancel(false)} footer={<><Button onClick={() => setCancel(false)}>Close</Button><Button variant="danger" icon={Ban} onClick={() => { setCancel(false); props.perform(rec, E.cancelRecord, [{ comment: cc }], { sign: 'Cancelled / Void', summary: `Cancel / void ${rec.number}`, success: 'Record cancelled / void' }); }}>Cancel / Void record</Button></>}><Field label="Justification" req><TextArea value={cc} onChange={(e) => setCc(e.target.value)} /></Field></Modal>}
    </div>
  );
}
