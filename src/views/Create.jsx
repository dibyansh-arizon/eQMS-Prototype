import React, { useState } from 'react';
import { Save, Send, Link2 } from 'lucide-react';
import * as E from '../engine.js';
import { Button, Card, Field, Input, TextArea, Select, Banner, PageHead, Badge, FieldInput } from '../ui.jsx';
import { TYPE_LIST, TYPES, PRIORITIES } from '../data/config.js';
import { fmtDate } from '../util.js';

export default function Create({ rec, ctx, perform, onCreate, onCancel, records, refs }) {
  const [f, setF] = useState(rec ? { type: rec.type, category: rec.category, title: rec.title, description: rec.description, priority: rec.priority, targetDate: rec.targetDate, fields: { ...rec.fields } } : { type: '', category: '', title: '', description: '', priority: 'Medium', targetDate: '', fields: {} });
  const [rel, setRel] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setField = (k, v) => setF((x) => ({ ...x, fields: { ...x.fields, [k]: v } }));
  const ty = f.type ? TYPES[f.type] : null;
  const cand = [...records.filter((r) => !rec || r.id !== rec.id).map((r) => ({ v: 'q:' + r.id, label: `${r.number} · ${r.title}`, kind: 'qms', refId: r.id })), ...refs.map((r) => ({ v: 'r:' + r.id, label: `${r.id} · ${r.title}`, kind: 'ref', refId: r.id }))];
  const [pending, setPending] = useState([]);
  const body = { ...f, related: pending.map((c) => ({ id: c.v, kind: c.kind, refId: c.refId, label: c.label, by: ctx.user.name, at: new Date().toISOString() })) };
  const save = () => (rec ? perform(rec, E.saveRecord, [f], { success: 'Draft saved' }) : onCreate(body, false));
  const submit = () => (rec ? perform(rec, E.submit, [f], { success: rec.status === 'Returned for Revision' ? 'Resubmitted' : 'Submitted', after: onCancel }) : onCreate(body, true));
  return (
    <div className="col" style={{ gap: 16, maxWidth: 1000 }}>
      <PageHead title={rec ? `Edit ${rec.number}` : 'Create QMS record'} sub="The QMS number is generated automatically. Save as draft (visible and editable only to you) or submit to start the workflow." />
      {!rec && <Card title="1. Select the QMS event type"><div className="grid g3">{TYPE_LIST.map((t) => <button key={t.key} type="button" onClick={() => setF({ ...f, type: t.key, category: '', fields: {} })} className="card pad" style={{ textAlign: 'left', cursor: 'pointer', borderColor: f.type === t.key ? 'var(--accent)' : undefined, background: f.type === t.key ? 'var(--accent-soft)' : '#fff' }}><div className="row between"><b>{t.label}</b><Badge tone={t.tone}>{t.prefix}-{t.tempNumber ? 'TMP-' : ''}{String(new Date().getFullYear()).slice(2)}-###</Badge></div><div className="help mt-s">{t.blurb}</div></button>)}</div></Card>}
      {ty && (
        <>
          <Card title={`${rec ? '' : '2. '}Record details`} sub={`${ty.label} · initiator ${ctx.user.name} · ${ctx.user.dept} · ${fmtDate(rec?.initiatedAt || ctx.now)}`}>
            <div className="grid g2">
              <Field label="Title" req className="grow"><Input value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
              <Field label={ty.categoryLabel} req><Select value={f.category} onChange={(e) => set('category', e.target.value)}><option value="">Select…</option>{ty.categories.map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <Field label="Risk / priority" req><Select value={f.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</Select></Field>
              <Field label="Target date" req><Input type="date" value={f.targetDate} onChange={(e) => set('targetDate', e.target.value)} /></Field>
            </div>
            <div className="mt"><Field label={f.type === 'capa' ? 'Problem statement' : 'Description / details'} req><TextArea value={f.description} onChange={(e) => set('description', e.target.value)} /></Field></div>
            {ty.restricted && <div className="mt"><Banner tone="info">Complaint records are access-restricted: only QA, management, the initiator, the reviewer, investigators and action owners can open them.</Banner></div>}
            {f.type === 'deviation' && <div className="mt"><Banner tone="info">Report within {ctx.settings.deviationReportHours} h of detection (configurable). Late reports are flagged automatically.</Banner></div>}
            {f.type === 'change' && <div className="mt"><Banner tone="info">A temporary draft ID is used until QA screening issues the official CC number. Submission goes to your own Department Head for endorsement.</Banner></div>}
          </Card>
          <Card title={`${ty.label}-specific information`}>
            <div className="grid g2">{ty.fields.filter((fd) => !fd.show || fd.show(f.fields, f)).map((fd) => <Field key={fd.id} label={fd.label} req={fd.req} help={fd.help} className={['textarea', 'checks'].includes(fd.type) ? 'span2' : ''}>
              <FieldInput f={fd} value={f.fields[fd.id]} vals={f.fields} refs={refs} onChange={(v) => setField(fd.id, v)} /></Field>)}</div>
          </Card>
          {!rec && <Card title="Related records (optional)"><div className="row wrap">{pending.map((p) => <span key={p.v} className="file-chip"><Link2 size={12} /> {p.label}</span>)}<Select style={{ maxWidth: 420 }} value={rel} onChange={(e) => setRel(e.target.value)}><option value="">Link a related record…</option>{cand.filter((c) => !pending.some((p) => p.v === c.v)).map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}</Select><Button sm disabled={!rel} onClick={() => { setPending([...pending, cand.find((c) => c.v === rel)]); setRel(''); }}>Add</Button></div><div className="help mt-s">Attachments, planned actions and further links can be added in the record after saving.</div></Card>}
        </>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button icon={Save} disabled={!ty} onClick={save}>Save draft</Button>
        <Button variant="primary" icon={Send} disabled={!ty} onClick={submit}>Submit</Button>
      </div>
    </div>
  );
}
