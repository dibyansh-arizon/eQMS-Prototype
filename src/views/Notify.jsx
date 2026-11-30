import React, { useState } from 'react';
import { Mail, Bell } from 'lucide-react';
import { Badge, Card, PageHead, Empty, Button } from '../ui.jsx';
import { MATRIX } from '../data/config.js';
import { userById, ROLES } from '../data/people.js';
import { fmtDateTime, cx } from '../util.js';

export function Notifications({ ctx, notes, open }) {
  const [tab, setTab] = useState('inbox');
  const [all, setAll] = useState(false);
  const canAll = ['admin', 'auditor', 'qa_head', 'qa_designee', 'management'].includes(ctx.user.roleId);
  const mine = notes.filter((n) => n.to === ctx.user.id);
  const mail = (all && canAll ? notes : mine);
  return (
    <>
      <PageHead title="Notifications & Email" sub="Every submission, resubmission, request, review, approval, rejection, return and closure sends an email and an in-system pop-up to the next responsible role. Templates, recipients and reminder days are configurable." />
      <div className="card"><div className="tabs">{[['inbox', `Pop-up notifications (${mine.length})`], ['mail', 'Email log'], ['matrix', 'Notification & escalation matrix']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="card-b">
          {tab === 'inbox' && (mine.length ? <div className="col">{mine.map((n) => <div key={n.id} className={cx('acard', !n.read && 'mine')} style={{ cursor: 'pointer' }} onClick={() => open(n)}><div className="row between wrap"><b><Bell size={14} /> {n.event}</b><span className="small muted">{fmtDateTime(n.at)}</span></div><div className="mt-s"><b>{n.number}</b> · {n.body}</div>{!n.read && <div className="mt-s"><Badge tone="orange">New</Badge></div>}</div>)}</div> : <Empty>No notifications for you yet.</Empty>)}
          {tab === 'mail' && (<div className="col">{canAll && <div className="row"><label className="chk"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />Show emails sent to all users</label></div>}
            {mail.slice(0, 60).map((n) => <div key={n.id} className="mail" style={{ cursor: 'pointer' }} onClick={() => open(n)}><div className="hd"><div><b>To:</b> {userById(n.to)?.name} &lt;{userById(n.to)?.name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@arizon-demo.example&gt; · {ROLES[userById(n.to)?.roleId]?.label}</div><div><b>Subject:</b> {n.subject}</div><div className="muted">{fmtDateTime(n.at)}</div></div><div className="bd">{n.body}</div></div>)}{!mail.length && <Empty>No emails.</Empty>}</div>)}
          {tab === 'matrix' && <table className="t"><thead><tr><th>Event</th><th>Notification</th><th>Recipient</th></tr></thead><tbody>{MATRIX.map((m) => <tr key={m[0]}><td className="strong">{m[0]}</td><td>{m[1]}</td><td>{m[2]}</td></tr>)}</tbody></table>}
        </div></div>
    </>
  );
}
