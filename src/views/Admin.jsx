import React, { useState } from 'react';
import { RotateCcw, Lock } from 'lucide-react';
import { Button, Card, Badge, Field, Input, Select, PageHead, Banner } from '../ui.jsx';
import { USERS, ROLES, DEPARTMENTS, DEPT_HEAD, userById } from '../data/people.js';
import { TYPE_LIST, WF, TYPES, MATRIX, DEV_IMPACT_DEPTS, ASSESS_DEPTS } from '../data/config.js';
import { cx } from '../util.js';

const KIND = { draft: 'Initiation (draft → submit)', review: 'Review / endorsement', screen: 'QA screening & classification', parallel: 'Parallel assessment', form: 'Stage form', approval: 'Approval (e-signature)', implementation: 'Task engine', effectiveness: 'Effectiveness check', closure: 'QA final closure (e-signature)', observations: 'Observation recording', obsResponse: 'Observation response (per owner)', obsReview: 'Observation review', obsCapa: 'CAPA / action per observation' };
const ACTOR = { initiator: 'Initiator', dh: "Initiator's Department Head", qa: 'QA (Designee / Head)', qa_head: 'QA Head', ra: 'Head of Regulatory Affairs', owner: 'Investigation / CAPA owner', eff: 'Effectiveness-check owner', auditor: 'Lead auditor', auditee: 'Auditee Department Head' };

export default function Admin({ ctx, db, setDb, onReset, toast }) {
  const [tab, setTab] = useState('workflows');
  const [ty, setTy] = useState('change');
  const isAdmin = ctx.user.roleId === 'admin';
  const st = { ...ctx.settings, ...db.settings };
  const setS = (patch) => { setDb((d) => ({ ...d, settings: { ...d.settings, ...patch }, admin: [...d.admin, { id: 'ad-' + Date.now(), at: new Date().toISOString(), actor: ctx.user.name, action: 'Configuration changed', detail: JSON.stringify(patch) }] })); toast('Configuration saved and audited.'); };
  const togDay = (d) => { const s = st.reminderDays.includes(d) ? st.reminderDays.filter((x) => x !== d) : [...st.reminderDays, d].sort((a, b) => b - a); setS({ reminderDays: s }); };
  const ad = st.assessDepts || ASSESS_DEPTS;
  const togDept = (cat, dept) => { const cur = ad[cat] || []; setS({ assessDepts: { ...ad, [cat]: cur.includes(dept) ? cur.filter((x) => x !== dept) : [...cur, dept] } }); };
  const num = (k, label, help, min = 0, max = 365) => <Field label={label} help={help}><Input type="number" min={min} max={max} style={{ width: 110 }} disabled={!isAdmin} value={st[k]} onChange={(e) => setS({ [k]: Number(e.target.value) })} /></Field>;
  return (
    <>
      <PageHead title="Administration" sub="Configuration without code change: event types, workflow stages, approver mapping, assessment departments, timelines, reminders and rules" />
      {!isAdmin && <div className="mb"><Banner tone="info" icon={Lock}>View only. Configuration is changed by the System Administrator; every change is audit-trailed.</Banner></div>}
      <div className="card"><div className="tabs">{[['workflows', 'Workflow templates'], ['assess', 'Parallel-assessment departments'], ['rules', 'Timelines, reminders & rules'], ['types', 'Event types & numbering'], ['users', 'Users & roles'], ['matrix', 'Notification matrix'], ['demo', 'Demo data']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="card-b">
          {tab === 'workflows' && <div className="col">
            <div className="row wrap">{TYPE_LIST.map((t) => <button key={t.key} className={`btn sm ${ty === t.key ? 'primary' : ''}`} onClick={() => setTy(t.key)}>{t.label}</button>)}</div>
            <Banner tone="info">One configurable workflow engine: every event type is an ordered list of stages built from shared stage kinds. Stage order, roles, return targets and fields are configuration. New event types (OOS / OOT, incident, recall, self-inspection…) reuse the same engine.</Banner>
            <table className="t"><thead><tr><th>#</th><th>Stage</th><th>Kind</th><th>Responsible</th><th>Decisions</th><th>Return target(s)</th><th>Lifecycle status</th></tr></thead>
              <tbody>{WF[ty].map((s, i) => <tr key={s.key}><td>{i + 1}</td><td className="strong">{s.label}{s.skip && <div className="small muted">conditional</div>}</td><td className="small">{KIND[s.kind]}</td><td className="small">{s.kind === 'parallel' ? (s.mode === 'users' ? 'Investigators selected at QA screening' : 'Department Heads selected at QA screening' + (s.includeInitiatorDept ? ' (incl. initiating Head)' : '')) : s.kind === 'implementation' ? 'Action owners → verifier' : s.kind === 'obsResponse' ? 'Auditee Dept Head + owners' : ACTOR[s.actor] || ACTOR.initiator}{s.noSelf && <div className="muted">initiator excluded</div>}</td><td className="small">{s.kind === 'parallel' ? s.decisions.map((d) => d.v).join(' · ') : (s.decisions || []).map((d) => d.label).join(' · ') || (s.kind === 'draft' ? 'Save draft · Submit' : 'automatic')}</td><td className="small">{[].concat(s.returnTo || []).map((k) => WF[ty].find((x) => x.key === k)?.short || k).join(', ') || '—'}</td><td className="small">{s.status || (s.kind === 'draft' ? 'Draft / Returned' : s.kind === 'implementation' ? 'Approved → In Progress → Verified' : s.kind === 'closure' ? 'Final QA Review' : '')}</td></tr>)}</tbody></table>
          </div>}
          {tab === 'assess' && <div className="col">
            <Banner tone="info">Change Control: the system sends the change to all designated Department Heads at once. The list below pre-fills QA screening per change category; the initiating department is always included; QA can add or remove departments per record (audit-trailed).</Banner>
            <div className="table-wrap"><table className="t"><thead><tr><th>Change category</th>{DEPARTMENTS.map((d) => <th key={d} style={{ whiteSpace: 'normal', fontSize: 10.5 }}>{d}<div className="muted" style={{ textTransform: 'none' }}>{userById(DEPT_HEAD[d])?.name}</div></th>)}</tr></thead>
              <tbody>{TYPES.change.categories.map((c) => <tr key={c}><td className="strong">{c}</td>{DEPARTMENTS.map((d) => <td key={d} style={{ textAlign: 'center' }}><input type="checkbox" disabled={!isAdmin} checked={(ad[c] || []).includes(d)} onChange={() => togDept(c, d)} /></td>)}</tr>)}</tbody></table></div>
            <div className="section-t mt">Deviation impact assessment – suggested departments by classification</div>
            <table className="t"><tbody>{Object.entries(DEV_IMPACT_DEPTS).map(([k, v]) => <tr key={k}><td className="strong" style={{ width: 120 }}>{k}</td><td>{v.join(' · ')}</td></tr>)}</tbody></table>
          </div>}
          {tab === 'rules' && <div className="grid g2" style={{ maxWidth: 1000 }}>
            <Field label="Reminders before the target date"><div className="row wrap">{[14, 7, 5, 3, 2, 1].map((d) => <label key={d} className={cx('chk', st.reminderDays.includes(d) && 'on')}><input type="checkbox" disabled={!isAdmin} checked={st.reminderDays.includes(d)} onChange={() => togDay(d)} />{d} day{d > 1 ? 's' : ''}</label>)}</div></Field>
            {num('extensionPromptDays', 'Extension-request prompt (days before target)', 'Owner, Dept Head, reviewer and QA Head are prompted if the task is still incomplete.', 0, 7)}
            <Field label="Overdue escalation (besides the action owner)"><div className="row wrap">{[['head', 'Department Head'], ['qa', 'QA (Head + Designee)']].map(([k, l]) => <label key={k} className={cx('chk', st.escalation[k] && 'on')}><input type="checkbox" disabled={!isAdmin} checked={st.escalation[k]} onChange={() => setS({ escalation: { ...st.escalation, [k]: !st.escalation[k] } })} />{l}</label>)}</div></Field>
            {num('assessmentDays', 'Default impact-assessment timeline (days)', 'Overdue assessments escalate to the assessor and QA.')}
            {num('deviationReportHours', 'Deviation reporting limit (hours after detection)', 'Later reports are flagged.', 1, 240)}
            {num('effectivenessDays', 'Default CAPA effectiveness waiting period (days)', 'Check date = verification date + period.')}
            {num('tempChangeReminderDays', 'Temporary change – reminder before expiry (days)', 'Initiator and QA are reminded to revert or convert to permanent.', 1, 60)}
            <Field label="Closure rule – can a parent record close while its linked CAPA is open?"><Select disabled={!isAdmin} value={st.closureRule} onChange={(e) => setS({ closureRule: e.target.value })}><option value="linked-approved">Only when linked CAPA is approved</option><option value="linked-closed">Only when linked CAPA is closed</option><option value="none">Yes – no check</option></Select></Field>
            <Field label="Change Control – customer approval timing"><Select disabled={!isAdmin} value={st.customerApprovalTiming} onChange={(e) => setS({ customerApprovalTiming: e.target.value })}><option value="before-approval">Before QA final approval (signed evidence required at consolidation)</option><option value="implementation-action">As an implementation action</option></Select></Field>
          </div>}
          {tab === 'types' && <table className="t"><thead><tr><th>Event type</th><th>Number format</th><th>Categories</th><th>Stages</th><th>Access</th></tr></thead><tbody>{TYPE_LIST.map((t) => <tr key={t.key}><td className="strong">{t.label}</td><td className="mono">{t.prefix}-YY-NNN{t.tempNumber && <div className="small muted">draft: {t.prefix}-TMP-YY-NNN</div>}</td><td className="small">{t.categories.join(' · ')}</td><td>{WF[t.key].length}</td><td>{t.restricted ? <Badge tone="orange">Restricted</Badge> : <Badge>Standard</Badge>}</td></tr>)}</tbody></table>}
          {tab === 'users' && <table className="t"><thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Title</th></tr></thead><tbody>{USERS.map((u) => <tr key={u.id}><td className="strong">{u.name}</td><td><Badge tone="navy">{ROLES[u.roleId].label}</Badge></td><td>{u.dept}</td><td>{u.title}</td></tr>)}</tbody></table>}
          {tab === 'matrix' && <table className="t"><thead><tr><th>Event</th><th>Notification</th><th>Recipient</th></tr></thead><tbody>{MATRIX.map((m) => <tr key={m[0]}><td className="strong">{m[0]}</td><td>{m[1]}</td><td>{m[2]}</td></tr>)}</tbody></table>}
          {tab === 'demo' && <div className="col" style={{ maxWidth: 560 }}><div>Reset restores the starting scenario (records, notifications, demo clock, configuration).</div>{isAdmin ? <div><Button variant="danger" icon={RotateCcw} onClick={onReset}>Reset demo data</Button></div> : <Banner tone="info">Sign in as System Administrator to reset.</Banner>}</div>}
        </div></div>
    </>
  );
}
