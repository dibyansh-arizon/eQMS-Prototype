import React, { useState } from 'react';
import { RotateCcw, Lock } from 'lucide-react';
import { Button, Card, Badge, Field, Input, PageHead, Banner } from '../ui.jsx';
import { USERS, ROLES } from '../data/people.js';
import { TYPE_LIST, MATRIX } from '../data/config.js';
import { cx } from '../util.js';

const WF = { initiator: 'Initiator / creates records and actions', dept_head: 'User / Department Head – reviewer', employee: 'Action Owner', qa_designee: 'Verifier (Reviewer / QA)', qa_head: 'Approver, extension approver, final QA closure', ops_head: 'Department Head – reviewer', ard_head: 'Department Head – reviewer', qcs_head: 'Department Head – reviewer', itr_head: 'Department Head – reviewer', ehs_head: 'Department Head – reviewer', ra_head: 'Department Head – reviewer', management: 'Oversight', admin: 'Configuration', auditor: 'Read-only inspection' };

export default function Admin({ ctx, db, setDb, onReset, toast }) {
  const [tab, setTab] = useState('workflow');
  const isAdmin = ctx.user.roleId === 'admin';
  const st = db.settings;
  const setS = (patch) => { setDb((d) => ({ ...d, settings: { ...d.settings, ...patch }, admin: [...d.admin, { id: 'ad-' + Date.now(), at: new Date().toISOString(), actor: ctx.user.name, action: 'Configuration changed', detail: JSON.stringify(patch) }] })); toast('Configuration saved and audited.'); };
  const togDay = (d) => { const s = st.reminderDays.includes(d) ? st.reminderDays.filter((x) => x !== d) : [...st.reminderDays, d].sort((a, b) => b - a); setS({ reminderDays: s }); };
  return (
    <>
      <PageHead title="Administration" sub="Configurable, role-based workflow settings" />
      {!isAdmin && <div className="mb"><Banner tone="info" icon={Lock}>View only. Configuration is changed by the System Administrator.</Banner></div>}
      <div className="card"><div className="tabs">{[['workflow', 'Workflow & reminders'], ['types', 'Record types & numbering'], ['users', 'Users & roles'], ['demo', 'Demo data']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="card-b">
          {tab === 'workflow' && <div className="col" style={{ maxWidth: 720 }}>
            <Field label="Reminders before the target date (configurable)"><div className="row wrap">{[14, 7, 5, 3, 2, 1].map((d) => <label key={d} className={cx('chk', st.reminderDays.includes(d) && 'on')}><input type="checkbox" disabled={!isAdmin} checked={st.reminderDays.includes(d)} onChange={() => togDay(d)} />{d} day{d > 1 ? 's' : ''} before</label>)}</div></Field>
            <Field label="Extension-request prompt starts (days before target date)" help="If the task is still incomplete, owner, Department Head, reviewer and QA Head are prompted by pop-up and email."><Input type="number" min="0" max="7" style={{ width: 100 }} disabled={!isAdmin} value={st.extensionPromptDays} onChange={(e) => setS({ extensionPromptDays: Number(e.target.value) })} /></Field>
            <Field label="Overdue escalation recipients (in addition to the action owner)"><div className="row wrap">{[['head', 'Department Head'], ['qa', 'QA (Head + Designee)']].map(([k, l]) => <label key={k} className={cx('chk', st.escalation[k] && 'on')}><input type="checkbox" disabled={!isAdmin} checked={st.escalation[k]} onChange={() => setS({ escalation: { ...st.escalation, [k]: !st.escalation[k] } })} />{l}</label>)}</div></Field>
            <Banner tone="info"><b>Workflow:</b> Initiation → Dept Head review (separate stage) → Formal approval (QA Head) → Actions → Reminders / overdue / extension → Verification → Final QA closure → Closed (locked).</Banner>
          </div>}
          {tab === 'types' && <table className="t"><thead><tr><th>Record type</th><th>Number format</th><th>Categories</th><th>Type-specific fields</th><th>Access</th></tr></thead><tbody>{TYPE_LIST.map((t) => <tr key={t.key}><td className="strong">{t.label}</td><td className="mono">{t.prefix}-YY-NNN</td><td className="small">{t.categories.join(' · ')}</td><td className="small">{t.fields.map((f) => f.label).join(' · ')}</td><td>{t.restricted ? <Badge tone="orange">Restricted</Badge> : <Badge>Standard</Badge>}</td></tr>)}</tbody></table>}
          {tab === 'users' && <table className="t"><thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Function in the eQMS workflow</th></tr></thead><tbody>{USERS.map((u) => <tr key={u.id}><td className="strong">{u.name}</td><td><Badge tone="navy">{ROLES[u.roleId].label}</Badge></td><td>{u.dept}</td><td>{WF[u.roleId]}</td></tr>)}</tbody></table>}
          {tab === 'demo' && <div className="col" style={{ maxWidth: 560 }}><div>Reset restores the starting scenario (records, notifications, demo clock).</div>{isAdmin ? <div><Button variant="danger" icon={RotateCcw} onClick={onReset}>Reset demo data</Button></div> : <Banner tone="info">Sign in as System Administrator to reset.</Banner>}</div>}
        </div></div>
    </>
  );
}
