import React, { useState } from 'react';
import { LayoutDashboard, ListChecks, Files, Plus, Gauge, Clock, BarChart3, ScrollText, Bell, Settings, ChevronDown, LogOut, Search, Mail, X, CalendarClock, BookOpen, ExternalLink } from 'lucide-react';
import { USERS, ROLES } from '../data/people.js';
import { Avatar, Input, Button } from '../ui.jsx';
import { cx, fmtDate, fmtDateTime } from '../util.js';
import { CUSTOMER } from '../data/config.js';
import logo from '../../arizon-logo.jpeg';

const NAV = [
  ['dashboard', 'Dashboard', LayoutDashboard, '*'],
  ['tasks', 'My Tasks', ListChecks, '*'],
  ['records', 'QMS Records', Files, '*'],
  ['create', 'Create QMS Record', Plus, ['initiator', 'dept_head', 'employee', 'qa_designee', 'qa_head', 'ops_head', 'ard_head', 'qcs_head', 'itr_head', 'ehs_head', 'ra_head']],
  ['actions', 'Action Tracker', Gauge, '*'],
  ['extensions', 'Extension Requests', Clock, '*'],
  ['reports', 'Reports', BarChart3, ['qa_designee', 'qa_head', 'auditor', 'management', 'admin', 'dept_head', 'ops_head', 'ard_head', 'qcs_head', 'itr_head', 'ehs_head', 'ra_head']],
  ['audit', 'Audit Trail', ScrollText, ['qa_designee', 'qa_head', 'auditor', 'admin', 'management']],
  ['notifications', 'Notifications & Email', Mail, '*'],
  ['admin', 'Administration', Settings, ['admin', 'qa_head', 'auditor', 'management']],
  ['guide', 'Demo Guide', BookOpen, '*'],
];
export const navFor = (roleId) => NAV.filter(([, , , r]) => r === '*' || r.includes(roleId));

export function Sidebar({ page, go, roleId, taskCount, unread }) {
  return (
    <aside className="sidebar">
      <div className="brand"><div className="brand-logo"><img src={logo} alt="Arizon" /></div><div className="brand-sub">eQMS · Electronic Quality Management</div></div>
      <nav className="nav">
        {navFor(roleId).map(([k, label, Icon]) => (
          <button key={k} className={cx(page === k && 'active')} onClick={() => go(k === 'dashboard' ? '/' : '/' + k)}>
            <Icon size={18} /><span className="lbl-t">{label}</span>
            {k === 'tasks' && taskCount > 0 && <span className="count">{taskCount}</span>}
            {k === 'notifications' && unread > 0 && <span className="count">{unread}</span>}
          </button>
        ))}
      </nav>
      <div className="side-foot"><div><span className="dot" />Demonstration environment</div><div>Arizon eQMS · Prototype v1.0</div></div>
    </aside>
  );
}

export function Topbar({ crumb, user, now, offset, setOffset, myNotes, openNote, switchUser, signOut, taskCounts, go }) {
  const [menu, setMenu] = useState(null);
  const [q, setQ] = useState('');
  const groups = {};
  USERS.filter((u) => !q || (u.name + ROLES[u.roleId].label).toLowerCase().includes(q.toLowerCase())).forEach((u) => { (groups[ROLES[u.roleId].group] ||= []).push(u); });
  const unread = myNotes.filter((n) => !n.read);
  return (
    <header className="topbar">
      <div className="crumb grow">Arizon eQMS &nbsp;›&nbsp; <b>{crumb}</b></div>
      <div style={{ position: 'relative' }}>
        <button className={cx('clock', offset > 0 && 'shifted')} onClick={() => setMenu(menu === 'c' ? null : 'c')}><CalendarClock size={16} /> <span>Demo date: <b>{fmtDate(now)}</b>{offset > 0 && ` (+${offset}d)`}</span></button>
        {menu === 'c' && (
          <div className="popover" style={{ width: 360, padding: 16 }}>
            <div className="strong">Demo clock</div>
            <div className="small muted mt-s">Move the date forward to show 7 / 3 / 1-day reminders, due-date alerts, automatic OVERDUE status and escalation. Notifications appear for the affected users.</div>
            <div className="row wrap mt">{[1, 3, 7, 30].map((d) => <Button key={d} sm onClick={() => { setOffset(offset + d); setMenu(null); }}>+{d} day{d > 1 ? 's' : ''}</Button>)}<Button sm variant="ghost" onClick={() => { setOffset(0); setMenu(null); }}>Reset to today</Button></div>
          </div>
        )}
      </div>
      <div style={{ position: 'relative' }}>
        <button className="bell" onClick={() => setMenu(menu === 'n' ? null : 'n')} aria-label="Notifications"><Bell size={18} />{unread.length > 0 && <span className="pip">{unread.length}</span>}</button>
        {menu === 'n' && (
          <div className="popover" style={{ width: 420 }}>
            <div className="pop-grp">Your notifications (email + pop-up)</div>
            {myNotes.slice(0, 7).map((n) => <div key={n.id} className={cx('pop-item', !n.read && 'on')} onClick={() => { setMenu(null); openNote(n); }}><div><div className="strong small">{n.event}</div><div className="small muted" style={{ whiteSpace: 'normal' }}>{n.number} · {n.body.slice(0, 90)}{n.body.length > 90 ? '…' : ''}</div></div></div>)}
            {!myNotes.length && <div className="empty">No notifications yet.</div>}
            <div className="pop-item" onClick={() => { setMenu(null); go('/notifications'); }}><ExternalLink size={15} /> Open Notification Center</div>
          </div>
        )}
      </div>
      <div style={{ position: 'relative' }}>
        <button className="userbtn" onClick={() => setMenu(menu === 'u' ? null : 'u')}>
          <Avatar name={user.name} /><div style={{ textAlign: 'left' }}><div className="strong" style={{ lineHeight: 1.2 }}>{user.name}</div><div className="small muted" style={{ lineHeight: 1.2 }}>{ROLES[user.roleId].label}</div></div><ChevronDown size={16} className="muted" />
        </button>
        {menu === 'u' && (
          <div className="popover" style={{ width: 420 }}>
            <div style={{ padding: 10 }}><div style={{ position: 'relative' }}><Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--muted)' }} /><Input style={{ paddingLeft: 30 }} placeholder="Switch user / role (demo)" value={q} onChange={(e) => setQ(e.target.value)} autoFocus /></div></div>
            {Object.entries(groups).map(([g, us]) => <div key={g}><div className="pop-grp">{g}</div>{us.map((u) => <div key={u.id} className={cx('pop-item', u.id === user.id && 'on')} onClick={() => { setMenu(null); setQ(''); switchUser(u.id); }}><Avatar sm name={u.name} /><div className="grow"><div className="strong">{u.name}</div><div className="small muted">{ROLES[u.roleId].label} · {u.dept}</div></div>{taskCounts[u.id] > 0 && <span className="badge orange" title="Tasks waiting">{taskCounts[u.id]}</span>}</div>)}</div>)}
            <div className="pop-item" onClick={() => { setMenu(null); signOut(); }}><LogOut size={16} /> Sign out</div>
          </div>
        )}
      </div>
    </header>
  );
}

// In-system pop-up notifications (the "pop-up" half of "email + pop-up")
export function PopupStack({ notes, onOpen, onDismiss, onDismissAll }) {
  if (!notes.length) return null;
  return (
    <div className="popups">
      {notes.length > 1 && <div className="row" style={{ justifyContent: 'flex-end' }}><Button sm onClick={onDismissAll}>Dismiss all ({notes.length})</Button></div>}
      {notes.slice(0, 3).map((n) => (
        <div key={n.id} className={cx('popup', n.tone)}>
          <div className="row between"><span className="small strong"><Bell size={13} /> {n.event}</span><button className="btn ghost sm" onClick={() => onDismiss(n)} aria-label="Dismiss"><X size={14} /></button></div>
          <div className="small" style={{ margin: '4px 0 8px' }}><b>{n.number}</b> · {n.body}</div>
          <div className="row"><Button sm variant="primary" onClick={() => onOpen(n)}>Open</Button><span className="small muted">Email also sent · {fmtDateTime(n.at)}</span></div>
        </div>
      ))}
    </div>
  );
}

export function Login({ onLogin }) {
  const groups = {};
  USERS.forEach((u) => { (groups[ROLES[u.roleId].group] ||= []).push(u); });
  return (
    <div className="login">
      <div className="login-card">
        <div className="row between wrap mb"><img src={logo} alt="Arizon" style={{ height: 52 }} /><span className="badge navy">Demonstration for {CUSTOMER}</span></div>
        <h1>Arizon eQMS – End-to-End Workflow</h1>
        <p className="muted mt-s mb">Complaint · Deviation · CAPA · Change Control · Audit · Other QMS events — one configurable workflow from initiation to closure. Pick a user to sign in; switch roles any time from the top-right menu to see every role’s actions.</p>
        <div style={{ maxHeight: '50vh', overflow: 'auto', paddingRight: 4 }}>
          {Object.entries(groups).map(([g, us]) => <div key={g} className="mb"><div className="section-t">{g}</div><div className="grid g3">{us.map((u) => <button key={u.id} className="persona" onClick={() => onLogin(u.id)}><Avatar name={u.name} /><div><div className="strong">{u.name}</div><div className="small muted">{ROLES[u.roleId].label}</div></div></button>)}</div></div>)}
        </div>
      </div>
    </div>
  );
}
