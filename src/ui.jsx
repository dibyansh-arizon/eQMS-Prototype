import React, { useState } from 'react';
import { X, ShieldCheck, FileText, Paperclip } from 'lucide-react';
import { cx, initials } from './util.js';
import { S, T, ACTION_TYPES } from './data/config.js';
import { USERS, DEPARTMENTS, EMPLOYEES, userById } from './data/people.js';

export const Badge = ({ tone = '', children }) => <span className={cx('badge', tone)}>{children}</span>;

const STATUS_TONE = {
  [S.DRAFT]: '', [S.UNDER_REVIEW]: 'blue', [S.RETURNED]: 'orange', [S.PENDING_APPROVAL]: 'blue', [S.APPROVED]: 'green', [S.IN_PROGRESS]: 'orange',
  [S.PENDING_VERIFICATION]: 'blue', [S.VERIFIED]: 'green', [S.FINAL_QA_REVIEW]: 'navy', [S.CLOSED]: 'green', [S.REJECTED]: 'red', [S.CANCELLED]: 'red',
};
export const P_TONE = { Pending: 'orange', Submitted: 'green', 'Clarification requested': 'blue', 'Not acceptable': 'red', 'Resolved by QA': 'navy' };
export const StatusBadge = ({ status }) => <Badge tone={STATUS_TONE[status]}>{status}</Badge>;
export const PRIORITY_TONE = { Low: '', Medium: 'blue', High: 'orange', Critical: 'red' };
export const PriorityBadge = ({ p }) => <Badge tone={PRIORITY_TONE[p]}>{p}</Badge>;
export const TASK_TONE = { [T.PLANNED]: '', [T.AUTH]: 'orange', [T.WAITING]: 'orange', [T.NOT_STARTED]: 'navy', [T.IN_PROGRESS]: 'orange', [T.PENDING_VERIFICATION]: 'blue', [T.VERIFIED]: 'green' };

export const Avatar = ({ name, sm }) => <span className={cx('avatar', sm && 'sm')}>{initials(name)}</span>;

export function Button({ variant = '', sm, icon: Icon, children, ...p }) {
  return (
    <button {...p} className={cx('btn', variant, sm && 'sm', p.className)}>
      {Icon && <Icon size={16} />}
      {children}
    </button>
  );
}
export const Card = ({ title, sub, right, children, className, pad = true }) => (
  <div className={cx('card', className)}>
    {(title || right) && (
      <div className="card-h">
        <div>
          <h2>{title}</h2>
          {sub && <div className="muted small">{sub}</div>}
        </div>
        {right}
      </div>
    )}
    {pad ? <div className="card-b">{children}</div> : children}
  </div>
);
export const PageHead = ({ title, sub, right }) => (
  <div className="page-head">
    <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
    {right && <div className="row">{right}</div>}
  </div>
);
export const Banner = ({ tone = '', icon: Icon, children }) => (
  <div className={cx('banner', tone)}>
    {Icon && <Icon size={18} className="ic" />}
    <div className="grow">{children}</div>
  </div>
);
export const Empty = ({ children }) => <div className="empty">{children}</div>;

export const Field = ({ label, req, help, children, className }) => (
  <div className={cx('field', className)}>
    {label && <label className={req ? 'req' : ''}>{label}</label>}
    {children}
    {help && <span className="help">{help}</span>}
  </div>
);
export const Input = (p) => <input {...p} className={cx('input', p.className)} />;
export const TextArea = (p) => <textarea {...p} className={cx('textarea', p.className)} />;
export const Select = ({ children, ...p }) => <select {...p} className={cx('select', p.className)}>{children}</select>;

// Segmented single-choice control (Yes / No / Not Applicable etc.)
export function Seg({ options, value, onChange, disabled }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button type="button" key={o} disabled={disabled} className={cx(value === o && 'on', value === o && o === 'Yes' && 'yes', value === o && o === 'No' && 'no')} onClick={() => onChange(o)}>{o}</button>
      ))}
    </div>
  );
}
// Tick-box group: multi (array) or single (string)
export function CheckGroup({ options, value, onChange, multi, disabled }) {
  const sel = multi ? value || [] : value;
  const toggle = (o) => {
    if (disabled) return;
    if (multi) onChange(sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]);
    else onChange(o);
  };
  return (
    <div className="row wrap">
      {options.map((o) => {
        const on = multi ? sel.includes(o) : sel === o;
        return (
          <label key={o} className={cx('chk', on && 'on')}>
            <input type={multi ? 'checkbox' : 'radio'} checked={on} disabled={disabled} onChange={() => toggle(o)} />
            {o}
          </label>
        );
      })}
    </div>
  );
}
export function FilePicker({ onPick, label = 'Attach file', accept }) {
  return (
    <label className="btn sm" style={{ cursor: 'pointer' }}>
      <Paperclip size={14} /> {label}
      <input type="file" accept={accept} className="hide" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f.name); e.target.value = ''; }} />
    </label>
  );
}
export const FileChip = ({ name }) => <span className="file-chip"><FileText size={13} /> {name}</span>;

export function Modal({ title, sub, onClose, children, footer, wide }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={cx('modal', wide && 'wide')}>
        <div className="modal-h row between">
          <div><h2>{title}</h2>{sub && <div className="muted small mt-s">{sub}</div>}</div>
          {onClose && <button className="btn ghost" onClick={onClose} aria-label="Close"><X size={18} /></button>}
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  );
}

// 21 CFR Part 11 style e-signature: identity + meaning + re-authentication
export function ESignModal({ user, meaning, summary, onConfirm, onCancel }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const submit = () => {
    if (!pw.trim()) { setErr('Enter your password to sign.'); return; }
    onConfirm();
  };
  return (
    <Modal
      title="Electronic signature"
      sub="Re-authentication is required for every signed action."
      onClose={onCancel}
      footer={<><Button onClick={onCancel}>Cancel</Button><Button variant="primary" icon={ShieldCheck} onClick={submit}>Sign and confirm</Button></>}
    >
      <div className="banner info">
        <ShieldCheck size={18} className="ic" />
        <div>
          <div className="strong">{summary}</div>
          <div className="small">Meaning of signature: <b>{meaning}</b></div>
        </div>
      </div>
      <dl className="kv">
        <dt>Signer</dt><dd>{user.name}</dd>
        <dt>Date / time</dt><dd>{new Date().toLocaleString('en-GB')}</dd>
      </dl>
      <Field label="Password" req help="Demo environment: any non-empty value is accepted.">
        <Input type="password" autoFocus value={pw} onChange={(e) => { setPw(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && submit()} />
        {err && <span className="small" style={{ color: 'var(--danger)' }}>{err}</span>}
      </Field>
    </Modal>
  );
}

// ------------------------------------------------------------------ generic field renderer (initiation forms and workflow stage forms)
export function UserMulti({ value = [], onChange, users, disabled }) {
  const sel = value || [];
  return (
    <div className="row wrap">
      {users.map((u) => {
        const on = sel.includes(u.id);
        return <label key={u.id} className={cx('chk', on && 'on')}><input type="checkbox" checked={on} disabled={disabled} onChange={() => onChange(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])} />{u.name}<span className="muted small">· {u.dept}</span></label>;
      })}
    </div>
  );
}
export function FieldInput({ f, value, onChange, disabled, vals = {}, refs = [] }) {
  const users = USERS.filter(f.users || (() => true));
  switch (f.type) {
    case 'textarea': return <TextArea value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case 'select': return <Select value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}><option value="">Select…</option>{f.options.map((o) => <option key={o}>{o}</option>)}</Select>;
    case 'yesno': return <Seg options={f.options || ['Yes', 'No']} value={value} disabled={disabled} onChange={onChange} />;
    case 'checks': return <CheckGroup multi options={f.options} value={value || []} disabled={disabled} onChange={onChange} />;
    case 'depts': return <CheckGroup multi options={DEPARTMENTS} value={value || []} disabled={disabled} onChange={onChange} />;
    case 'user': return <Select value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}><option value="">Select…</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name} – {u.dept}</option>)}</Select>;
    case 'users': return <UserMulti value={value} users={users} disabled={disabled} onChange={onChange} />;
    case 'ref': return <Select value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}><option value="">Select…</option>{refs.filter((r) => !f.refType || r.type === f.refType).map((r) => <option key={r.id} value={r.id}>{r.id} · {r.title}</option>)}<option value="Not applicable">Not applicable</option></Select>;
    case 'calc': return <div className="calc">{f.calc(vals)}</div>;
    default: return <Input type={f.type || 'text'} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(f.type === 'number' ? Number(e.target.value) : e.target.value)} />;
  }
}
export function displayValue(f, v, refs = []) {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return '—';
  if (f?.type === 'user') return userById(v)?.name || v;
  if (f?.type === 'users') return v.map((id) => userById(id)?.name || id).join(', ');
  if (Array.isArray(v)) return v.join(' · ');
  if (f?.type === 'ref') { const r = refs.find((x) => x.id === v); return r ? `${r.id} · ${r.title}` : v; }
  return String(v);
}
// Proposed action items (owner can be any employee in any department)
export function ActionItemsEditor({ items, onChange }) {
  const set = (i, k, v) => onChange(items.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  return (
    <div className="col" style={{ gap: 8 }}>
      {items.map((a, i) => (
        <div key={i} className="action-row">
          <Input placeholder="Action item" value={a.description} onChange={(e) => set(i, 'description', e.target.value)} />
          <Select value={a.ownerId} onChange={(e) => set(i, 'ownerId', e.target.value)}><option value="">Owner (any department)…</option>{EMPLOYEES.map((u) => <option key={u.id} value={u.id}>{u.name} – {u.dept}</option>)}</Select>
          <Input type="date" value={a.target} onChange={(e) => set(i, 'target', e.target.value)} />
          <Select value={a.actionType} onChange={(e) => set(i, 'actionType', e.target.value)}>{ACTION_TYPES.map((x) => <option key={x}>{x}</option>)}</Select>
          <button type="button" className="btn ghost sm" onClick={() => onChange(items.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      <div><button type="button" className="btn sm" onClick={() => onChange([...items, { description: '', ownerId: '', target: '', actionType: 'Implementation', priority: 'Medium' }])}>+ Add action item</button></div>
    </div>
  );
}
