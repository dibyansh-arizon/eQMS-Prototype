// ---------------------------------------------------------------------------
// Arizon eQMS – configurable workflow engine.
// Every event type is a list of stages (src/data/config.js → WF). The engine
// is pure: (record, ctx, payload) -> new record; it throws WorkflowError on
// any rule violation. Every change is written to the audit trail and raises
// e-mail + in-system pop-up notifications to the next responsible role.
// ctx = { user, now, settings, outbox[], created[], lookup(id), nextNumber(type, temp) }
// ---------------------------------------------------------------------------
import { TYPES, WF, S, T, TERMINAL, LIVE_T, DEV_IMPACT_DEPTS, riskLevel } from './data/config.js';
import { USERS, DEPT_HEAD, userById, ROLES } from './data/people.js';

export class WorkflowError extends Error {}
const fail = (m) => { throw new WorkflowError(m); };
const clone = (o) => JSON.parse(JSON.stringify(o));
let _n = 0;
export const uid = (p) => `${p}-${Date.now().toString(36)}${(_n++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const isoDate = (d) => new Date(d).toISOString().slice(0, 10);
export const addDays = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
export const daysBetween = (fromIso, toIso) => Math.round((new Date(toIso + 'T00:00:00Z') - new Date(fromIso + 'T00:00:00Z')) / 86400000);
const need = (v, msg) => { if (v === undefined || v === null || (Array.isArray(v) ? !v.length : !String(v).trim())) fail(msg); };
const pad = (n) => String(n).padStart(2, '0');
export const SYSTEM = { id: 'system', name: 'System (Scheduler)', roleId: 'admin' };
const today = (ctx) => isoDate(ctx.now);
const nm = (id) => userById(id)?.name || id;
const names = (ids) => [...new Set(ids.filter(Boolean))].map(nm).join(', ') || '—';
const look = (ctx, id) => ctx.created?.find((x) => x.id === id) || ctx.lookup?.(id) || null;

// ------------------------------------------------------------------ people
export const isQA = (u) => !!u && ['qa_head', 'qa_designee'].includes(u.roleId);
export const qaHeadIds = () => USERS.filter((u) => u.roleId === 'qa_head').map((u) => u.id);
export const qaIds = () => USERS.filter(isQA).map((u) => u.id);
const raIds = () => USERS.filter((u) => u.roleId === 'ra_head').map((u) => u.id);
const mgmtIds = () => USERS.filter((u) => u.roleId === 'management').map((u) => u.id);
export function reviewerId(r) {
  const h = DEPT_HEAD[r.department];
  return h && h !== r.initiatorId ? h : qaHeadIds()[0]; // an initiator who is the head is reviewed by the QA Head
}
export const ownerHeadId = (t) => { const h = DEPT_HEAD[userById(t.ownerId)?.dept]; return h && h !== t.ownerId ? h : null; };

// ------------------------------------------------------------------ notifications & audit trail
function notify(ctx, r, event, to, text, extra = {}) {
  [...new Set(to.filter(Boolean))].filter((id) => id !== ctx.user.id).forEach((id) =>
    ctx.outbox.push({
      id: uid('nt'), at: ctx.now.toISOString(), event, to: id, subject: `[Arizon eQMS] ${event} – ${r.number}`, body: text,
      recId: r.id, number: r.number, taskId: extra.taskId || null, tab: extra.tab || null, tone: extra.tone || 'info', popupShown: false, read: false,
    }));
}
function log(r, ctx, activity, o = {}) {
  r.history.push({ id: uid('ev'), at: ctx.now.toISOString(), userId: ctx.user.id, user: ctx.user.name, role: ROLES[ctx.user.roleId]?.label || '', activity, prev: o.prev ?? '—', next: o.next ?? '—', comment: o.comment || '' });
}
const mile = (r, ctx, label) => r.milestones.push({ label, by: ctx.user.name, at: ctx.now.toISOString() });

// ------------------------------------------------------------------ workflow helpers
export const wfOf = (r) => WF[r.type];
export const stageDef = (r, key = r.stage) => WF[r.type].find((s) => s.key === key);
export const flow = (r) => WF[r.type].filter((s) => !s.skip?.(r));
export const stageIdx = (r, key = r.stage) => flow(r).findIndex((s) => s.key === key);
const nextKey = (r, key) => { const f = flow(r); return f[f.findIndex((s) => s.key === key) + 1]?.key; };
export const isTerminal = (r) => TERMINAL.includes(r.status);
export function approvedOrBeyond(r) {
  if (r.status === S.CLOSED) return true;
  if (isTerminal(r)) return false;
  const f = flow(r); const impl = f.findIndex((s) => s.kind === 'implementation');
  return impl >= 0 && stageIdx(r) >= impl;
}

export function actorIds(r, actor) {
  switch (actor) {
    case 'initiator': return [r.initiatorId];
    case 'dh': return [reviewerId(r)];
    case 'qa': return qaIds();
    case 'qa_head': return qaHeadIds();
    case 'ra': return raIds();
    case 'owner': return [r.assign?.owner || r.initiatorId];
    case 'eff': return [r.data?.plan?.effResponsible || r.assign?.owner || r.initiatorId];
    case 'auditor': return [r.fields?.leadAuditor || qaIds()[0]];
    case 'auditee': return [DEPT_HEAD[r.fields?.auditeeDept] || reviewerId(r)];
    default: return [];
  }
}
export function stageActors(r, def = stageDef(r)) {
  if (!def) return [];
  let ids = actorIds(r, def.actor || 'initiator');
  if (def.noSelf) { // segregation of duties: the initiator cannot approve / close own record
    const o = ids.filter((id) => id !== r.initiatorId);
    ids = o.length ? o : qaIds().filter((id) => id !== r.initiatorId);
  }
  return ids;
}
export const allVerified = (r) => r.tasks.every((t) => t.status === T.VERIFIED);
export function canAct(r, u, def = stageDef(r)) {
  if (!def || !u || isTerminal(r)) return false;
  if (['draft', 'parallel', 'obsResponse'].includes(def.kind)) return false;
  if (def.kind === 'implementation') return !def.autoNext && allVerified(r) && stageActors(r, def).includes(u.id);
  return stageActors(r, def).includes(u.id);
}
const participantOf = (r, u) => Object.values(r.parallel || {}).some((P) => P.participants.some((p) => p.userId === u.id));

// ------------------------------------------------------------------ access
export function canView(r, u) {
  if (!TYPES[r.type].restricted) return true;
  return isQA(u) || ['management', 'auditor', 'admin'].includes(u.roleId) || r.initiatorId === u.id || reviewerId(r) === u.id
    || r.tasks.some((t) => t.ownerId === u.id) || participantOf(r, u) || stageActors(r).includes(u.id) || r.assign?.owner === u.id;
}

// ------------------------------------------------------------------ tasks: status helpers
export const isOverdue = (t, now) => [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status) && t.target < isoDate(now);
export const overdueDays = (t, now) => Math.max(0, daysBetween(t.target, isoDate(now)));
export const activeTasks = (r) => r.tasks.filter((t) => LIVE_T.includes(t.status));
export const pendingExt = (t) => t.extensions.find((e) => ['Pending Dept Head Review', 'Pending QA Head Approval'].includes(e.status));
export const lastExt = (t) => t.extensions[t.extensions.length - 1];
const inImpl = (r) => r.stage === 'implementation' && !isTerminal(r);
function sync(r) {
  if (!inImpl(r)) return;
  const a = activeTasks(r);
  const blocked = r.tasks.some((t) => [T.AUTH, T.WAITING].includes(t.status));
  if (!a.length && !blocked) r.status = S.APPROVED;
  else if (a.length && !blocked && a.every((t) => t.status === T.VERIFIED)) r.status = S.VERIFIED;
  else if (a.length && a.every((t) => [T.PENDING_VERIFICATION, T.VERIFIED].includes(t.status))) r.status = S.PENDING_VERIFICATION;
  else r.status = S.IN_PROGRESS;
}
function afterTasks(r, ctx) {
  if (!inImpl(r)) return;
  const before = r.status;
  sync(r);
  const def = stageDef(r);
  if (allVerified(r)) {
    if (def.autoNext) {
      if (r.tasks.length) mile(r, ctx, 'All actions verified');
      enter(r, ctx, nextKey(r, def.key));
    } else if (before !== S.VERIFIED && r.tasks.length) {
      mile(r, ctx, 'All actions verified');
      notify(ctx, r, 'All actions verified', stageActors(r, def), `All actions on ${r.number} are verified. Please ${def.decisions[0]?.label.toLowerCase() || 'submit for closure'}.`, { tone: 'ok' });
    }
  }
}
const defaultVerifier = (r, ownerId) => {
  const v = TYPES[r.type].taskVerifier === 'initiator' ? r.initiatorId : 'u_priya';
  return v === ownerId ? (ownerId === 'u_priya' ? qaHeadIds()[0] : 'u_priya') : v;
};
function pushTask(r, ctx, p, status) {
  r.taskSeq += 1;
  const t = {
    id: `T-${pad(r.taskSeq)}`, description: p.description.trim(), ownerId: p.ownerId, department: userById(p.ownerId)?.dept || '', priority: p.priority || 'Medium',
    target: p.target, originalTarget: p.target, requiredDocs: p.requiredDocs || '', verificationReq: (p.verificationReq || 'Reviewer / QA checks completion remarks and evidence').trim(),
    verifierId: p.verifierId || defaultVerifier(r, p.ownerId), actionType: p.actionType || 'Implementation', waitCC: !!p.waitCC, src: p.src || null, source: p.source || '',
    status, remarks: '', evidence: [], evidenceNA: false, linked: [], extensions: [], reworks: [], createdBy: ctx.user.name, createdById: ctx.user.id, createdAt: ctx.now.toISOString(),
    rem: { sent: {}, prompt: false, due: false, over: false },
  };
  if (t.verifierId === t.ownerId) t.verifierId = defaultVerifier({ ...r, type: 'other' }, t.ownerId);
  r.tasks.push(t);
  return t;
}
function assignedNote(ctx, r, t) {
  notify(ctx, r, 'Task assigned', [t.ownerId], `${t.id} “${t.description}” was assigned to you on ${r.number}. Priority ${t.priority}; target date ${t.target}. It now appears in My Tasks.`, { taskId: t.id, tab: 'actions' });
}
function ccPending(r, ctx) {
  const cc = (r.children || []).map((id) => look(ctx, id)).find((c) => c && c.type === 'change');
  return cc && !approvedOrBeyond(cc) ? cc : null;
}
function activateTasks(r, ctx) {
  const planned = r.tasks.filter((t) => t.status === T.PLANNED);
  const cc = ccPending(r, ctx);
  planned.forEach((t) => {
    if (t.waitCC && cc) { t.status = T.WAITING; log(r, ctx, `Action ${t.id} waiting for change control`, { next: T.WAITING, comment: `Depends on ${cc.number}` }); }
    else { t.status = T.NOT_STARTED; assignedNote(ctx, r, t); }
  });
  if (planned.length) mile(r, ctx, `${planned.length} action(s) activated and assigned`);
}

// ------------------------------------------------------------------ prefill, side effects (fx) and checks used by the stage templates
const PREFILL = {
  deviationScreen: (r, ctx) => ({ impactDepts: [...new Set([...DEV_IMPACT_DEPTS.Major, r.fields.area].filter(Boolean))], investigationDue: isoDate(addDays(ctx.now, 14)), batchImpact: r.fields.batch ? 'Yes' : 'No', duplicate: 'No duplicate or repeat found' }),
  ccScreen: (r, ctx) => ({ classification: r.fields.proposedClass, assessDepts: [...new Set([r.department, ...(ctx.settings.assessDepts?.[r.category] || [])])].filter((d) => DEPT_HEAD[d]), assessmentDue: isoDate(addDays(ctx.now, ctx.settings.assessmentDays)) }),
  complaintScreen: (r, ctx) => ({ classification: r.fields.adverseEvent === 'Yes' ? 'Critical' : '', invDepts: ['Production', 'Quality Control', 'Packaging'], investigationDue: isoDate(addDays(ctx.now, 14)), immediate: 'None', repeat: 'No repeat found' }),
  capaRca: (r, ctx) => {
    const src = r.parentId && look(ctx, r.parentId);
    const inv = src?.parallel?.investigation?.participants?.filter((p) => p.values?.rootCause) || [];
    if (src && inv.length) return { reuse: 'Yes', rootCause: inv.map((p) => p.values.rootCause).join('\n'), category: inv[0].values.category, method: inv[0].values.method?.filter((m) => ['5-Why', 'Fishbone', 'Fault tree'].includes(m)) || [] };
    if (src?.data?.impact?.rootCause) return { reuse: 'Yes', rootCause: src.data.impact.rootCause };
    return { reuse: 'No' };
  },
  capaPlan: (r, ctx) => ({ effRequired: 'Yes', effPeriod: ctx.settings.effectivenessDays, raiseCC: 'No', effResponsible: r.assign?.owner }),
  ccApproval: (r) => { const ds = r.tasks.map((t) => t.target).sort(); return { ccDue: ds.length ? isoDate(addDays(ds[ds.length - 1], 7)) : r.targetDate }; },
  ccClosure: (r) => ({ docsEffective: r.tasks.every((t) => t.status === T.VERIFIED) ? 'Yes' : 'No', trainingDone: r.tasks.some((t) => t.actionType === 'Training') ? (r.tasks.filter((t) => t.actionType === 'Training').every((t) => t.status === T.VERIFIED) ? 'Yes' : 'No') : 'Yes', regMet: r.data.regulatory?.filing === 'Not required' && r.data.regulatory?.customerApproval !== 'Yes' ? 'Yes' : '', pir: 'No' }),
  complaintResponse: (r, ctx) => ({ responseText: r.data.approval?.draftResponse || '', responseDate: today(ctx), channel: 'Email' }),
  deviationClosure: (r) => ({ finalClass: r.classification, trend: r.parallel?.investigation?.participants?.[0]?.values?.category || '', recurrence: r.data.screen?.duplicate?.startsWith('Repeat') ? 'Repeat' : 'First occurrence' }),
  complaintClosure: (r) => ({ trend: r.category }),
};
export function prefillFor(r, ctx, def) {
  const base = def.prefill && PREFILL[def.prefill] ? PREFILL[def.prefill](r, ctx) : {};
  const out = { ...base };
  Object.entries(r.data?.[def.key] || {}).forEach(([k, v]) => { if (v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) out[k] = v; });
  return out;
}
export const shown = (f, vals, r) => !f.show || f.show(vals, r);
export function validateFields(fields, vals, r) {
  (fields || []).forEach((f) => { if (f.req && f.type !== 'calc' && shown(f, vals, r)) need(vals[f.id], `“${f.label}” is required.`); });
}

function spawn(r, ctx, type, form, initiatorId, relation) {
  const u = userById(initiatorId) || userById(r.initiatorId);
  const child = createRecord({ ...ctx, user: u }, { type, priority: r.priority, targetDate: isoDate(addDays(ctx.now, 30)), related: [], ...form });
  const at = ctx.now.toISOString();
  child.parentId = r.id;
  child.related.push({ id: uid('rl'), kind: 'qms', refId: r.id, label: `${r.number} · ${r.title}`, note: 'Source record', by: ctx.user.name, at });
  child.history[0].comment += ` – raised from ${r.number} (${relation}); source data pre-filled`;
  r.related.push({ id: uid('rl'), kind: 'qms', refId: child.id, label: `${child.number} · ${child.title}`, note: relation, by: ctx.user.name, at });
  r.children = [...(r.children || []), child.id];
  log(r, ctx, `Linked ${TYPES[type].label} raised`, { next: child.number, comment: relation });
  notify(ctx, child, 'Linked record raised', [u.id], `${child.number} (${TYPES[type].label}) was raised from ${r.number} – source data pre-filled and both records linked. Please complete and submit it.`);
  (ctx.created ||= []).push(child);
  return child;
}
const rootCauses = (r) => (r.parallel?.investigation?.participants || []).map((p) => p.values?.rootCause).filter(Boolean).join(' ') || r.data?.impact?.rootCause || '';

const FX = {
  classify: (r, ctx, v) => { if (v.classification && v.classification !== r.classification) { log(r, ctx, 'Classification set', { prev: r.classification || '—', next: v.classification }); r.classification = v.classification; } },
  assignOwner: (r, ctx, v) => { r.assign.owner = v.owner || (v.investigators || [])[0] || r.initiatorId; if (v.team) r.assign.team = v.team; },
  batchHold: (r, ctx, v) => { if (v.batchImpact === 'Yes') { r.flags.batchHold = true; log(r, ctx, 'Batch status changed', { prev: 'Released / in process', next: 'HOLD', comment: r.fields.batch || '' }); } },
  criticalAlert: (r, ctx, v) => {
    if (v.classification !== 'Critical' || r.flags.criticalAlerted) return;
    r.flags.critical = true; r.flags.criticalAlerted = true;
    notify(ctx, r, 'Critical deviation / complaint / adverse event raised', [...qaHeadIds(), ...mgmtIds()], `CRITICAL ${TYPES[r.type].label.toLowerCase()} ${r.number} – “${r.title}”. Immediate attention required.`, { tone: 'danger' });
  },
  recallEval: (r, ctx, v) => {
    if (v.immediate === 'Market hold') r.flags.marketHold = true;
    if (v.classification === 'Critical' || v.immediate === 'Recall evaluation') {
      spawn(r, ctx, 'other', { category: 'Market recall / field action', title: `Recall / field-action evaluation – ${r.fields.product || ''} ${r.fields.batch || ''}`.trim(), description: `Evaluation triggered by ${r.number}: ${r.description}`, priority: 'Critical', targetDate: isoDate(addDays(ctx.now, 7)), fields: { eventDetail: `Health-hazard assessment: ${v.healthHazard}. Immediate action: ${v.immediate}.` } }, 'u_priya', 'Recall / field-action evaluation');
    }
  },
  officialNumber: (r, ctx) => { if (!r.isTemp) return; r.tempNumber = r.number; r.number = ctx.nextNumber(r.type); r.isTemp = false; log(r, ctx, 'Official number issued', { prev: r.tempNumber, next: r.number }); },
  disposition: (r, ctx, v) => {
    if (!v.disposition || v.disposition === 'Not applicable') return;
    log(r, ctx, 'Batch disposition recorded', { prev: r.flags.batchHold ? 'HOLD' : '—', next: v.disposition, comment: r.fields.batch || '' });
    r.flags.disposition = v.disposition; r.flags.batchHold = false;
  },
  spawnLinked: (r, ctx) => {
    const base = { priority: r.priority, targetDate: isoDate(addDays(ctx.now, 60)) };
    if (r.type === 'deviation') {
      const c = r.data.capa || {};
      if (c.capaDecision === 'Raise CAPA (linked)') spawn(r, ctx, 'capa', { ...base, category: 'Deviation', title: `CAPA – ${r.title}`, description: `Problem statement (from ${r.number}): ${r.description}\nRoot cause: ${rootCauses(r)}`, fields: { sourceRef: r.number, scope: `${r.fields.area || r.department}; ${r.fields.product || ''} ${r.fields.batch || ''}`.trim(), dept: r.fields.area || r.department } }, r.initiatorId, 'Linked CAPA');
      if (c.raiseCC === 'Yes') spawn(r, ctx, 'change', { ...base, category: 'Process', title: `Change – ${c.ccDetail}`, description: `Change raised from ${r.number}.`, fields: { changeType: 'Permanent', proposedClass: r.classification || 'Minor', currentState: `See ${r.number}.`, proposedChange: c.ccDetail, justification: `Required by the investigation of ${r.number}.` } }, r.initiatorId, 'Linked Change Control');
    }
    if (r.type === 'complaint') {
      const f = r.data.impact?.followUp || '';
      if (/CAPA|both/.test(f)) spawn(r, ctx, 'capa', { ...base, category: 'Complaint', title: `CAPA – ${r.title}`, description: `Complaint ${r.number}: ${r.description}\nRoot cause: ${r.data.impact?.rootCause || ''}`, fields: { sourceRef: r.number, scope: `${r.fields.product} ${r.fields.batch}`, dept: r.department } }, r.initiatorId, 'Linked CAPA');
      if (/Deviation|both/.test(f)) spawn(r, ctx, 'deviation', { ...base, category: 'Unplanned', title: `Deviation – ${r.title}`, description: `Raised from complaint ${r.number}: ${r.description}`, fields: { area: r.department, product: r.fields.product, batch: r.fields.batch, containment: `See ${r.number}.` } }, r.initiatorId, 'Linked Deviation');
      if (r.data.impact?.marketAction === 'Recall (linked)') spawn(r, ctx, 'other', { category: 'Market recall / field action', title: `Recall – ${r.fields.product} ${r.fields.batch}`, description: `Recall decided in ${r.number}.`, priority: 'Critical', targetDate: isoDate(addDays(ctx.now, 14)) }, 'u_priya', 'Linked recall');
    }
    if (r.type === 'capa' && r.data.plan?.raiseCC === 'Yes') {
      spawn(r, ctx, 'change', { ...base, category: 'Process', title: `Change – ${r.data.plan.ccDetail}`, description: `Change required by ${r.number}.`, fields: { changeType: 'Permanent', proposedClass: r.classification || 'Minor', currentState: `See ${r.number}.`, proposedChange: r.data.plan.ccDetail, justification: `CAPA action plan of ${r.number}.` } }, r.assign?.owner || r.initiatorId, 'Linked Change Control');
      r.tasks.filter((t) => t.waitCC && t.status === T.PLANNED).forEach((t) => { t.waitNote = 'Waits for linked CC approval'; });
    }
  },
  ccDue: (r, ctx, v) => { if (v.ccDue && v.ccDue !== r.targetDate) { log(r, ctx, 'Overall CC due date set', { prev: r.targetDate, next: v.ccDue }); r.targetDate = v.ccDue; } const n = v.severity * v.probability * v.detectability; r.flags.rpn = `${n} (${riskLevel(n)})`; },
  effFailed: (r, ctx) => { r.flags.effFailed = true; log(r, ctx, 'CAPA marked “Effectiveness failed”', { next: 'Effectiveness failed' }); },
  newCapa: (r, ctx) => spawn(r, ctx, 'capa', { category: 'Trend', title: `Follow-up CAPA – effectiveness failed (${r.number})`, description: `${r.number} was not effective. ${r.description}`, fields: { sourceRef: r.number, scope: r.fields.scope, dept: r.fields.dept } }, r.assign?.owner || r.initiatorId, 'New CAPA – effectiveness failed'),
  retainPlanDate: (r, ctx) => { r.planHistory = [...(r.planHistory || []), { start: r.fields.plannedStart, end: r.fields.plannedEnd, at: ctx.now.toISOString(), by: ctx.user.name }]; },
  reportAttach: (r, ctx) => {
    r.attachments.push({ id: uid('att'), name: `${r.number}_audit_report.pdf`, docType: 'Investigation report', version: '1.0', stage: 'Audit report', by: ctx.user.name, at: ctx.now.toISOString(), taskId: null });
    notify(ctx, r, 'Audit report issued', actorIds(r, 'auditee'), `The audit report for ${r.number} was approved and issued. Please assign an owner to each observation and respond within the response timeline.`);
  },
  responseCopy: (r, ctx, v) => { r.attachments.push({ id: uid('att'), name: `${r.number}_response_to_complainant.pdf`, docType: 'Closure document', version: '1.0', stage: 'Response', by: ctx.user.name, at: ctx.now.toISOString(), taskId: null }); log(r, ctx, 'Response to complainant attached', { next: `${v.channel}, ${v.responseDate}` }); },
  obsSpawn: (r, ctx) => {
    r.observations.forEach((o) => {
      if (o.outcome === 'Linked CAPA' && !o.capaId) {
        const c = spawn(r, ctx, 'capa', { category: 'Audit observation', title: `${o.id} – ${o.description.slice(0, 70)}`, description: `Audit ${r.number} ${o.id} (${o.cls}): ${o.description}\nRoot cause (auditee): ${o.response?.rootCause || ''}\nCAPA proposal: ${o.response?.capaProposal || ''}`, priority: o.cls === 'Critical' ? 'Critical' : o.cls === 'Major' ? 'High' : 'Medium', targetDate: o.response?.due || isoDate(addDays(ctx.now, 60)), fields: { sourceRef: `${r.number} ${o.id}`, scope: o.area, dept: userById(o.ownerId)?.dept || r.fields.auditeeDept } }, o.ownerId || r.initiatorId, `CAPA for ${o.id}`);
        o.capaId = c.id;
      }
      if (o.outcome === 'Direct action' && !o.taskId) {
        const t = pushTask(r, ctx, { description: `${o.id}: ${o.response?.correction || o.description}`, ownerId: o.actionOwner, target: o.actionDue, priority: 'Medium', actionType: 'Correction', src: `obs:${o.id}`, source: `Audit ${o.id}` }, T.PLANNED);
        o.taskId = t.id;
      }
    });
  },
  followUpAudit: (r, ctx, v) => {
    if (v.followUp !== 'Yes' || r.followUpId) return;
    const c = spawn(r, ctx, 'audit', { category: r.category, title: `Follow-up audit – ${r.title}`, description: `Verification of the actions taken on ${r.number}.`, targetDate: isoDate(addDays(v.followUpDate, 30)), fields: { ...r.fields, plannedStart: v.followUpDate, plannedEnd: v.followUpDate, unplanned: 'No', scope: `Follow-up of ${r.number} observations` } }, r.initiatorId, 'Follow-up audit');
    r.followUpId = c.id;
  },
};
const CHECKS = {
  allVerified: (r) => { if (!allVerified(r)) fail('All actions must be verified first (none pending authorization or waiting).'); },
  actionsPlanned: (r) => { if (!r.tasks.some((t) => t.status === T.PLANNED)) fail('Add at least one action (correction / corrective / preventive) with owner and due date.'); },
  customerApproval: (r, ctx) => {
    const reg = r.data.regulatory || {};
    if (reg.customerApproval === 'Yes' && ctx.settings.customerApprovalTiming === 'before-approval' && !r.attachments.some((a) => a.docType === 'Customer approval evidence'))
      fail('Customer approval is required before QA final approval: upload the signed customer approval (Attachments → type “Customer approval evidence”).');
  },
  observations: (r) => { if (!r.observations.length) fail('Record at least one observation.'); },
  allAccepted: (r) => { if (!r.observations.every((o) => o.status === 'Accepted')) fail('Every observation response must be accepted first.'); },
  obsOutcomes: (r) => { const o = r.observations.find((x) => !x.outcome || (x.outcome === 'Direct action' && (!x.actionOwner || !x.actionDue))); if (o) fail(`Decide linked CAPA or direct action (with owner and due date) for ${o.id}.`); },
  effDue: (r, ctx) => { if (r.eff && today(ctx) < r.eff.due) fail(`The effectiveness check is scheduled for ${r.eff.due} (waiting period). Move the demo date forward to record it.`); },
  closure: (r, ctx) => {
    if (!allVerified(r)) fail('All actions must be verified before closure.');
    const rule = ctx.settings.closureRule;
    if (rule !== 'none') {
      const open = (r.children || []).map((id) => look(ctx, id)).filter((c) => c && c.type === 'capa' && (rule === 'linked-closed' ? c.status !== S.CLOSED : !approvedOrBeyond(c)));
      if (open.length) fail(`Closure rule – linked CAPA must be ${rule === 'linked-closed' ? 'closed' : 'approved'} first: ${open.map((c) => c.number).join(', ')}.`);
    }
    if (r.type === 'audit') {
      const o = r.observations.find((x) => x.capaId && !approvedOrBeyond(look(ctx, x.capaId) || { status: S.DRAFT, type: 'capa', stage: 'init' }));
      if (o) fail(`${o.id} is not yet covered by an approved CAPA.`);
      const fu = r.followUpId && look(ctx, r.followUpId);
      if (fu && fu.status !== S.CLOSED) fail(`Follow-up audit ${fu.number} must be closed first.`);
    }
    if (r.type === 'complaint' && !r.data.response?.responseDate) fail('The response to the complainant must be recorded first.');
  },
};

// ------------------------------------------------------------------ stage entry
const EVENT_FOR = { review: 'Review assigned', approval: 'Approval required', closure: 'Closure submitted' };
function notifyStage(r, ctx, def) {
  const to = def.kind === 'obsResponse' ? actorIds(r, 'auditee') : stageActors(r, def);
  notify(ctx, r, EVENT_FOR[def.kind] || 'Action required', to, `${r.number} – “${r.title}” is now at “${def.label}”.${def.subject ? ` To review: ${def.subject}.` : ''} Please take action.`);
}
function enter(r, ctx, key, opts = {}) {
  const def = stageDef(r, key);
  if (!def) fail(`Workflow stage not found: ${key}`);
  const from = stageDef(r);
  r.stage = key; r.stageSince = ctx.now.toISOString();
  log(r, ctx, `Stage → ${def.label}`, { prev: from?.label || '—', next: def.label });
  if (def.kind === 'draft') { r.status = opts.returned ? S.RETURNED : S.DRAFT; r.returnedFrom = opts.returned ? from?.label : null; return; }
  if (def.kind === 'closure') r.status = S.FINAL_QA_REVIEW;
  else if (def.kind !== 'implementation') r.status = def.status || S.UNDER_REVIEW;
  if (def.kind === 'effectiveness') {
    const days = Number(r.data.plan?.effPeriod) || ctx.settings.effectivenessDays;
    r.eff = { due: isoDate(addDays(ctx.now, days)), scheduledAt: ctx.now.toISOString(), ownerId: actorIds(r, 'eff')[0], notified: false };
    notify(ctx, r, 'Effectiveness check scheduled', [r.eff.ownerId], `All actions on ${r.number} are verified. The effectiveness check is scheduled for ${r.eff.due} (${days}-day waiting period).`);
    return;
  }
  if (def.kind === 'parallel') { openParallel(r, ctx, def, opts.reopen || [], opts.comment); return; }
  if (def.kind === 'implementation') { activateTasks(r, ctx); r.status = S.APPROVED; afterTasks(r, ctx); return; }
  if (!opts.silent) notifyStage(r, ctx, def);
}

// ------------------------------------------------------------------ PARALLEL ASSESSMENT (departmental impact assessment / parallel investigation)
export const FINAL_P = ['Submitted', 'Resolved by QA'];
export const parallelOf = (r, key) => r.parallel?.[key] || { participants: [], removed: [] };
function participantsFor(r, def) {
  const src = r.data[def.from] || {};
  const removed = (r.parallel?.[def.key]?.removed || []).map((x) => x.key);
  let list;
  if (def.mode === 'users') list = (src[def.field] || []).map((id) => ({ key: id, userId: id, dept: userById(id)?.dept, label: nm(id) }));
  else {
    const depts = [...(src[def.field] || [])];
    if (def.includeInitiatorDept && !depts.includes(r.department)) depts.unshift(r.department);
    list = depts.filter((d) => DEPT_HEAD[d]).map((d) => ({ key: d, dept: d, userId: DEPT_HEAD[d], label: d }));
  }
  return list.filter((w) => !removed.includes(w.key));
}
const findP = (r, key, pid) => { const p = parallelOf(r, key).participants.find((x) => x.id === pid); if (!p) fail('Assessment not found.'); return p; };
function dueFor(r, ctx, def) { const s = r.data[def.from] || {}; return s.assessmentDue || s.investigationDue || isoDate(addDays(ctx.now, ctx.settings.assessmentDays)); }
function openParallel(r, ctx, def, reopen = [], comment = '') {
  const P = (r.parallel[def.key] ||= { participants: [], seq: 0, removed: [], openedAt: ctx.now.toISOString() });
  const verb = def.mode === 'users' ? 'Investigation assigned' : 'Impact assessment requested';
  participantsFor(r, def).forEach((w) => {
    if (P.participants.some((p) => p.key === w.key)) return;
    P.seq += 1;
    const p = { id: `${def.mode === 'users' ? 'INV' : 'IA'}-${pad(P.seq)}`, key: w.key, dept: w.dept, userId: w.userId, label: w.label, status: 'Pending', decision: '', values: {}, comment: '', actions: [], clarifications: [], openedAt: ctx.now.toISOString(), due: dueFor(r, ctx, def), submittedAt: null, round: 1, log: [{ at: ctx.now.toISOString(), by: ctx.user.name, action: def.mode === 'users' ? 'Investigation assigned' : 'Assessment requested', comment: '' }], rem: {} };
    P.participants.push(p);
    notify(ctx, r, verb, [p.userId], `${r.number} – “${r.title}”: ${def.label}. ${def.mode === 'users' ? 'You are an assigned investigator' : `Please assess the impact on ${w.dept}`}. Due ${p.due}. All participants work in parallel.`, { tab: 'assessments', tone: 'warn' });
  });
  reopen.forEach((pid) => { const p = P.participants.find((x) => x.id === pid); if (p) reopenP(r, ctx, def, p, comment || 'Returned for reassessment'); });
  checkParallel(r, ctx, def);
}
function reopenP(r, ctx, def, p, comment) {
  p.status = 'Pending'; p.round = (p.round || 1) + 1; p.reopenComment = comment; p.decision = ''; p.rem = {};
  p.due = isoDate(addDays(ctx.now, ctx.settings.assessmentDays));
  p.log.push({ at: ctx.now.toISOString(), by: ctx.user.name, action: 'Returned for more information / reassessment', comment });
  log(r, ctx, `${def.short}: ${p.label} returned`, { prev: 'Submitted', next: 'Pending', comment });
  notify(ctx, r, 'Revision required / resubmission', [p.userId], `${def.label} for ${p.label} on ${r.number} was returned to you by ${ctx.user.name}: “${comment}”. Only your assessment is reopened; completed assessments of other departments stay valid.`, { tab: 'assessments', tone: 'warn' });
}
function mergeActions(r, ctx, def) {
  parallelOf(r, def.key).participants.forEach((p) => {
    const src = `${def.key}:${p.id}`;
    r.tasks = r.tasks.filter((t) => !(t.src === src && t.status === T.PLANNED));
    (p.actions || []).forEach((a) => pushTask(r, ctx, { ...a, src, source: `${def.short}: ${p.label}` }, T.PLANNED));
  });
}
function checkParallel(r, ctx, def) {
  const ps = parallelOf(r, def.key).participants;
  if (r.stage !== def.key || !ps.length || !ps.every((p) => FINAL_P.includes(p.status))) return;
  if (def.allowActions) mergeActions(r, ctx, def);
  const n = ps.reduce((s, p) => s + (p.actions?.length || 0), 0);
  r.approvals.push({ stage: def.label, by: 'System', at: ctx.now.toISOString(), action: `All ${ps.length} assessment(s) complete`, comment: ps.map((p) => `${p.label}: ${p.status === 'Resolved by QA' ? 'resolved by QA' : p.decision}`).join(' · '), revision: r.revision });
  log(r, { ...ctx, user: SYSTEM }, `${def.label} complete`, { next: `${ps.length} of ${ps.length} complete`, comment: def.allowActions ? `${n} action item(s) merged into the action list` : '' });
  mile(r, ctx, `${def.short} complete (${ps.length}/${ps.length})${def.allowActions && n ? ` – ${n} action item(s) merged` : ''}`);
  const P = r.parallel[def.key]; const resume = P.resumeAt; P.resumeAt = null;
  enter(r, { ...ctx }, resume || nextKey(r, def.key));
}
const parallelGuard = (rec, key) => { if (rec.stage !== key || isTerminal(rec)) fail('This assessment stage is not open.'); return stageDef(rec, key); };

export function assess(rec, ctx, key, pid, { decision, values = {}, comment = '', actions = [] }) {
  const def = parallelGuard(rec, key);
  const p0 = findP(rec, key, pid);
  if (p0.userId !== ctx.user.id) fail('Only the assigned assessor can submit this assessment.');
  if (p0.status !== 'Pending') fail('This assessment is not awaiting your input.');
  const d = def.decisions.find((x) => x.v === decision);
  if (!d) fail('Choose a decision.');
  const acts = actions.filter((a) => a.description?.trim());
  if (!d.clarify && !d.notAcceptable) validateFields(def.fields, values, rec);
  if (d.needsActions && !acts.length) fail('Add at least one action item with owner and due date.');
  acts.forEach((a) => { if (!a.ownerId) fail('Select the owner of every action item (any employee, any department).'); if (!a.target) fail('Enter the due date of every action item.'); });
  if (d.clarify) need(comment, 'State the clarification you need from the initiator.');
  if (d.notAcceptable) need(comment, 'Justification is mandatory when the change is not acceptable.');
  const r = clone(rec); const p = findP(r, key, pid);
  p.values = values; p.decision = d.v; p.comment = comment; p.at = ctx.now.toISOString();
  p.actions = d.needsActions ? acts.map((a, i) => ({ ...a, n: i + 1, actionType: a.actionType || 'Implementation' })) : [];
  if (d.clarify) {
    p.status = 'Clarification requested';
    notify(ctx, r, 'Clarification requested', [r.initiatorId], `${p.label} (${ctx.user.name}) needs clarification on ${r.number} before completing the impact assessment: “${comment}”. Only this assessment is pending; other departments continue.`, { tab: 'assessments', tone: 'warn' });
  } else if (d.notAcceptable) {
    p.status = 'Not acceptable';
    notify(ctx, r, 'Assessment not acceptable', qaIds(), `${p.label} (${ctx.user.name}) assessed ${r.number} as NOT ACCEPTABLE: “${comment}”. QA must resolve.`, { tab: 'assessments', tone: 'danger' });
    notify(ctx, r, 'Assessment not acceptable', [r.initiatorId], `${p.label} assessed ${r.number} as not acceptable. QA will resolve.`, { tab: 'assessments', tone: 'warn' });
  } else {
    p.status = 'Submitted'; p.submittedAt = ctx.now.toISOString();
    notify(ctx, r, 'Assessment completed', [r.initiatorId], `${p.label} completed the ${def.short.toLowerCase()} on ${r.number}: ${d.v}${p.actions.length ? ` (${p.actions.length} action item(s))` : ''}.`, { tab: 'assessments' });
  }
  p.log.push({ at: ctx.now.toISOString(), by: ctx.user.name, action: d.v, comment });
  log(r, ctx, `${def.short}: ${p.label} – ${d.v}`, { prev: 'Pending', next: p.status, comment: comment || (p.actions.length ? `${p.actions.length} action item(s) proposed` : '') });
  checkParallel(r, ctx, def);
  return r;
}
export function answerClarification(rec, ctx, key, pid, { text }) {
  parallelGuard(rec, key);
  const p0 = findP(rec, key, pid);
  if (rec.initiatorId !== ctx.user.id) fail('Only the initiator answers clarification requests.');
  if (p0.status !== 'Clarification requested') fail('No clarification is pending for this assessment.');
  need(text, 'Enter the clarification.');
  const r = clone(rec); const p = findP(r, key, pid); const def = stageDef(r, key);
  p.clarifications.push({ q: p.comment, a: text, by: ctx.user.name, at: ctx.now.toISOString() });
  p.status = 'Pending'; p.decision = ''; p.log.push({ at: ctx.now.toISOString(), by: ctx.user.name, action: 'Clarification answered', comment: text });
  log(r, ctx, `${def.short}: clarification answered for ${p.label}`, { prev: 'Clarification requested', next: 'Pending', comment: text });
  notify(ctx, r, 'Clarification answered', [p.userId], `${ctx.user.name} answered your clarification on ${r.number}: “${text}”. Please complete your assessment.`, { tab: 'assessments' });
  return r;
}
export function reopenAssessment(rec, ctx, key, pid, { comment }) {
  const def = stageDef(rec, key); const cur = stageDef(rec);
  need(comment, 'State what is needed (comments are mandatory).');
  const p0 = findP(rec, key, pid);
  const u = ctx.user;
  const r = clone(rec); const p = findP(r, key, pid);
  if (rec.stage === key && !isTerminal(rec)) {
    const ok = isQA(u) || (def.reopenBy?.includes('dh') && reviewerId(rec) === u.id);
    if (!ok) fail('Only QA (or the Department Head for investigations) can return a completed assessment.');
    if (!FINAL_P.includes(p0.status)) fail('Only a completed assessment can be returned.');
    reopenP(r, ctx, def, p, comment);
  } else if (cur?.consolidation === key && canAct(rec, u, cur)) {
    if (!FINAL_P.includes(p0.status)) fail('Only a completed assessment can be returned.');
    log(r, ctx, `${cur.label}: assessment sent back for correction`, { next: p.label, comment });
    r.parallel[key].resumeAt = cur.key; // after correction the record returns straight to consolidation
    enter(r, ctx, key, { silent: true, reopen: [pid], comment });
  } else fail('You cannot return this assessment at this stage.');
  return r;
}
export function resolveAssessment(rec, ctx, key, pid, { decision, comment }) {
  parallelGuard(rec, key);
  if (!isQA(ctx.user)) fail('Only QA resolves a “Not acceptable” assessment.');
  const p0 = findP(rec, key, pid);
  if (p0.status !== 'Not acceptable') fail('This assessment is not awaiting QA resolution.');
  need(comment, 'QA resolution comments are mandatory.');
  const r = clone(rec); const p = findP(r, key, pid); const def = stageDef(r, key);
  p.log.push({ at: ctx.now.toISOString(), by: ctx.user.name, action: `QA resolution: ${decision}`, comment });
  if (decision === 'override') {
    p.status = 'Resolved by QA'; p.resolution = comment; p.resolvedBy = ctx.user.name;
    log(r, ctx, `${def.short}: ${p.label} resolved by QA`, { prev: 'Not acceptable', next: 'Resolved by QA', comment });
    notify(ctx, r, 'Assessment resolved by QA', [p.userId, r.initiatorId], `QA resolved the “not acceptable” assessment of ${p.label} on ${r.number}: “${comment}”.`, { tab: 'assessments' });
    checkParallel(r, ctx, def);
  } else if (decision === 'reassess') {
    reopenP(r, ctx, def, p, `QA: ${comment}`);
  } else if (decision === 'return') {
    p.status = 'Pending'; p.reopenComment = `Change modified after “not acceptable”: ${comment}`;
    r.approvals.push({ stage: def.label, by: ctx.user.name, at: ctx.now.toISOString(), action: 'Returned to initiator to modify the change', comment, revision: r.revision });
    enter(r, ctx, flow(r)[0].key, { returned: true });
    notify(ctx, r, 'Revision required / resubmission', [r.initiatorId], `${r.number} was returned to you by QA after ${p.label} assessed it as not acceptable: “${comment}”. Completed assessments stay valid.`, { tone: 'warn' });
  } else if (decision === 'reject') {
    terminate(r, ctx, S.REJECTED, 'Rejected by QA (not acceptable)', comment);
  } else fail('Choose a resolution.');
  return r;
}
export function addAssessor(rec, ctx, key, { dept, userId }) {
  const def = parallelGuard(rec, key);
  if (!isQA(ctx.user)) fail('Only QA can add departments / investigators.');
  const r = clone(rec);
  const src = (r.data[def.from] ||= {});
  const val = def.mode === 'users' ? userId : dept;
  if (!val) fail(def.mode === 'users' ? 'Select the investigator.' : 'Select the department.');
  if (parallelOf(r, key).participants.some((p) => p.key === val)) fail('Already included.');
  src[def.field] = [...(src[def.field] || []), val];
  const P = r.parallel[key]; P.removed = (P.removed || []).filter((x) => x.key !== val);
  log(r, ctx, `${def.short}: ${def.mode === 'users' ? nm(val) : val} added`, { next: def.mode === 'users' ? nm(val) : val });
  openParallel(r, ctx, def);
  return r;
}
export function removeAssessor(rec, ctx, key, pid, { comment }) {
  const def = parallelGuard(rec, key);
  if (!isQA(ctx.user)) fail('Only QA can remove a department / investigator.');
  need(comment, 'Justification is mandatory.');
  const r = clone(rec); const P = r.parallel[key];
  const p = findP(r, key, pid);
  if (P.participants.length === 1) fail('At least one assessment is required.');
  P.participants = P.participants.filter((x) => x.id !== pid);
  P.removed = [...(P.removed || []), { key: p.key, label: p.label, by: ctx.user.name, at: ctx.now.toISOString(), comment }];
  const src = r.data[def.from] || {}; src[def.field] = (src[def.field] || []).filter((x) => x !== p.key);
  log(r, ctx, `${def.short}: ${p.label} removed`, { prev: p.status, next: 'Removed', comment });
  notify(ctx, r, 'Assessment withdrawn', [p.userId], `Your ${def.short.toLowerCase()} on ${r.number} is no longer required: “${comment}”.`);
  checkParallel(r, ctx, def);
  return r;
}
export function reassignAssessor(rec, ctx, key, pid, userId) {
  const def = parallelGuard(rec, key);
  if (!isQA(ctx.user)) fail('Only QA can reassign.');
  if (!userId) fail('Select the new assessor.');
  const r = clone(rec); const p = findP(r, key, pid);
  if (FINAL_P.includes(p.status)) fail('A completed assessment cannot be reassigned.');
  const old = p.userId; p.userId = userId;
  p.log.push({ at: ctx.now.toISOString(), by: ctx.user.name, action: `Reassigned ${nm(old)} → ${nm(userId)}`, comment: '' });
  log(r, ctx, `${def.short}: ${p.label} reassigned`, { prev: nm(old), next: nm(userId) });
  notify(ctx, r, def.mode === 'users' ? 'Investigation assigned' : 'Impact assessment requested', [userId], `${r.number}: the ${def.short.toLowerCase()} for ${p.label} was reassigned to you. Due ${p.due}.`, { tab: 'assessments' });
  return r;
}

// ------------------------------------------------------------------ initiation & submission
const COMMON = ['title', 'type', 'category', 'priority', 'targetDate', 'description', 'fields', 'related'];
const pick = (f) => Object.fromEntries(COMMON.filter((k) => f[k] !== undefined).map((k) => [k, f[k]]));
export function createRecord(ctx, form) {
  const ty = TYPES[form.type];
  if (!ty) fail('Select the QMS event type.');
  const r = {
    id: uid('qms'), number: ctx.nextNumber(form.type, !!ty.tempNumber), isTemp: !!ty.tempNumber, tempNumber: null, type: form.type, category: '', classification: '', title: '', description: '', priority: 'Medium', targetDate: '',
    department: ctx.user.dept, initiatorId: ctx.user.id, initiatorName: ctx.user.name, initiatedAt: today(ctx), fields: {}, related: [], attachments: [], comments: [], approvals: [], tasks: [], taskSeq: 0,
    history: [], milestones: [], data: {}, parallel: {}, assign: {}, flags: {}, observations: [], obsSeq: 0, children: [], parentId: null, eff: null,
    stage: WF[form.type][0].key, stageSince: ctx.now.toISOString(), status: S.DRAFT, revision: 1, returnedFrom: null, closure: null, closedAt: null, outcome: null,
  };
  Object.assign(r, pick(form));
  log(r, ctx, 'Record created', { next: S.DRAFT, comment: `${ty.label} ${r.number} auto-numbered${ty.tempNumber ? ' (temporary draft ID – official number issued at QA screening)' : ''}` });
  mile(r, ctx, `Initiated as ${r.number}`);
  return r;
}
export function saveRecord(rec, ctx, form) {
  if (!perms(rec, ctx).edit) fail('Only the initiator can edit a draft or a returned record.');
  const r = clone(rec);
  Object.assign(r, pick(form));
  log(r, ctx, 'Record updated', { comment: 'Draft saved' });
  return r;
}
export function validateForSubmit(r) {
  need(r.title, 'Title is required.');
  if (!r.category) fail(`Select the ${TYPES[r.type].categoryLabel.toLowerCase()}.`);
  need(r.description, 'Description / details are required.');
  need(r.targetDate, 'Target date is required.');
  validateFields(TYPES[r.type].fields, r.fields, r);
}
export function submit(rec, ctx, form) {
  const def = stageDef(rec);
  if (def.kind !== 'draft' || rec.initiatorId !== ctx.user.id || isTerminal(rec)) fail('Only the initiator can submit this record.');
  const r = clone(rec);
  if (form) Object.assign(r, pick(form));
  validateForSubmit(r);
  const resub = r.status === S.RETURNED;
  if (resub) r.revision += 1;
  if (r.type === 'deviation' && r.fields.detectedOn && !resub) {
    const hrs = (ctx.now - new Date(r.fields.detectedOn)) / 3.6e6;
    if (hrs > ctx.settings.deviationReportHours) { r.flags.lateReport = Math.round(hrs); log(r, ctx, 'Late reporting flagged', { next: `${Math.round(hrs)} h after detection`, comment: `Reporting limit ${ctx.settings.deviationReportHours} h` }); }
  }
  if (r.type === 'complaint' && r.fields.adverseEvent === 'Yes' && !r.flags.aeAlerted) {
    r.flags.aeAlerted = true; r.flags.critical = true;
    notify(ctx, r, 'Critical deviation / complaint / adverse event raised', [...qaHeadIds(), ...mgmtIds()], `ADVERSE EVENT flagged on complaint ${r.number} – “${r.title}”. Immediate alert to QA Head and drug-safety contact.`, { tone: 'danger' });
  }
  log(r, ctx, resub ? `Resubmitted (revision ${r.revision})` : 'Submitted', { prev: rec.status, comment: '' });
  mile(r, ctx, resub ? `Revised and resubmitted (rev. ${r.revision})` : 'Submitted');
  const nk = nextKey(r, def.key);
  enter(r, ctx, nk, { silent: true });
  const to = stageActors(r, stageDef(r, nk));
  notify(ctx, r, resub ? 'Revision required / resubmission' : 'QMS record submitted', to, `${r.initiatorName} ${resub ? `resubmitted (revision ${r.revision})` : 'submitted'} ${r.number} – “${r.title}”. Please complete “${stageDef(r, nk).label}”.`);
  if (!resub) notify(ctx, r, 'Review assigned', to, `You have been assigned “${stageDef(r, nk).label}” for ${r.number}.`);
  return r;
}

// ------------------------------------------------------------------ generic stage decision (review · screen · form · approval · effectiveness · closure · audit stages)
function terminate(r, ctx, status, label, comment, outcome) {
  const prev = r.status;
  r.status = status; r.outcome = outcome || status; r.closedAt = ctx.now.toISOString();
  r.closure = { ...(r.closure || {}), approvedBy: ctx.user.name, approvedAt: ctx.now.toISOString(), approvalComment: comment, outcome: r.outcome };
  log(r, ctx, label, { prev, next: status, comment });
  mile(r, ctx, label);
  const ev = status === S.REJECTED ? 'Record rejected' : status === S.CANCELLED ? 'Record cancelled / void' : 'Final closure';
  notify(ctx, r, ev, [r.initiatorId, reviewerId(r), ...r.tasks.map((t) => t.ownerId), ...qaIds()], `${r.number} – “${r.title}”: ${label} by ${ctx.user.name}. “${comment}”. The record is now locked.`, { tone: status === S.CLOSED ? 'ok' : 'warn' });
}
export function act(rec, ctx, { decision, values = {}, comment = '', returnTo, reopen = [], reopenTasks = [] } = {}) {
  const def = stageDef(rec);
  if (!canAct(rec, ctx.user, def)) fail(`“${def?.label}” is not awaiting your action.`);
  const d = (def.decisions || []).find((x) => x.v === decision);
  if (!d) fail('Choose a decision.');
  const r = clone(rec);
  const vals = { ...(r.data[def.key] || {}), ...values };
  if (d.when && !d.when(vals, r)) fail('This decision does not match the values entered.');
  if (d.validate) validateFields(def.fields, vals, r);
  if (d.needComment) need(comment, typeof d.needComment === 'string' ? d.needComment : 'Comments are mandatory for this decision.');
  r.data[def.key] = vals;
  if (d.check) CHECKS[d.check](r, ctx, vals);
  const prev = r.status;
  r.approvals.push({ stage: def.label, by: ctx.user.name, at: ctx.now.toISOString(), action: d.done || d.label, comment, revision: r.revision, signed: !!d.sign });
  if (d.go !== 'close' && !['reject', 'cancel', 'invalid'].includes(d.go)) { log(r, ctx, `${def.label}: ${d.done || d.label}`, { prev, comment }); mile(r, ctx, `${def.short || def.label}: ${d.done || d.label}`); }
  (d.fx || []).forEach((f) => FX[f](r, ctx, vals, def));
  if (d.go === 'next') {
    enter(r, ctx, nextKey(r, def.key));
    if (def.kind === 'approval') notify(ctx, r, 'Approval completed', [r.initiatorId], `${r.number} was approved by ${ctx.user.name}${d.sign ? ' (e-signature)' : ''}.`, { tone: 'ok' });
  } else if (d.go === 'back') {
    const opts = [].concat(def.returnTo || []);
    const target = returnTo || opts[0];
    if (!opts.includes(target)) fail('Select where to return the record.');
    const tdef = stageDef(r, target);
    if (tdef.kind === 'parallel' && !reopen.length) fail('Select the assessment(s) / investigator(s) to send back – the others stay valid.');
    enter(r, ctx, target, { returned: true, reopen, comment, silent: true });
    if (tdef.kind !== 'parallel') notify(ctx, r, 'Revision required / resubmission', stageActors(r, tdef), `${r.number} was returned to “${tdef.label}” by ${ctx.user.name}: “${comment}”. Previous comments and revision history stay visible.`, { tone: 'warn' });
  } else if (d.go === 'reject') terminate(r, ctx, S.REJECTED, `${def.label}: ${d.done}`, comment);
  else if (d.go === 'cancel') terminate(r, ctx, S.CANCELLED, 'Cancelled / Void', comment);
  else if (d.go === 'invalid') terminate(r, ctx, S.CLOSED, 'Closed as invalid complaint', comment, 'Invalid');
  else if (d.go === 'close') {
    r.closure = { ...(r.closure || {}), approvedBy: ctx.user.name, approvedAt: ctx.now.toISOString(), approvalComment: vals.closureNote || comment };
    r.status = S.CLOSED; r.closedAt = ctx.now.toISOString(); r.outcome = r.flags.effFailed ? 'Closed – effectiveness failed' : 'Closed';
    log(r, ctx, 'Final QA closure – record closed and locked', { prev, next: S.CLOSED, comment: vals.closureNote });
    mile(r, ctx, 'Closed and locked');
    notify(ctx, r, 'Final closure', [r.initiatorId, reviewerId(r), ...r.tasks.map((t) => t.ownerId), ...qaIds(), ...Object.values(r.parallel).flatMap((P) => P.participants.map((p) => p.userId))], `${r.number} – “${r.title}” was closed by ${ctx.user.name}. The record is locked; approvals, comments, attachments, linked records and the audit trail remain available.`, { tone: 'ok' });
  } else if (d.go === 'reopenTasks') {
    const live = r.tasks.filter((t) => t.status === T.VERIFIED);
    if (live.length && !reopenTasks.length) fail('Select at least one action to send back for rework.');
    reopenTasks.forEach((id) => { const t = r.tasks.find((x) => x.id === id); t.status = T.IN_PROGRESS; t.reworks.push({ by: ctx.user.name, at: ctx.now.toISOString(), comment }); notify(ctx, r, 'Closure rejected', [t.ownerId], `Closure of ${r.number} was rejected by ${ctx.user.name}: “${comment}”. ${id} is returned to you for rework.`, { taskId: id, tab: 'actions', tone: 'warn' }); });
    r.stage = 'implementation'; r.status = S.IN_PROGRESS;
    log(r, ctx, 'Stage → Implementation (closure returned)', { prev: def.label, next: 'Implementation', comment: reopenTasks.join(', ') });
    sync(r);
    if (!reopenTasks.length) afterTasks(r, ctx);
  } else enter(r, ctx, d.go, { returned: true, comment, silent: true }), notify(ctx, r, 'Revision required / resubmission', stageActors(r), `${r.number} returned to “${stageDef(r).label}” by ${ctx.user.name}: “${comment}”.`, { tone: 'warn' });
  return r;
}
export function cancelRecord(rec, ctx, { comment }) {
  if (!perms(rec, ctx).cancel) fail('Only the QA Head can cancel / void a record.');
  need(comment, 'Documented justification is mandatory to cancel / void.');
  const r = clone(rec);
  r.approvals.push({ stage: stageDef(r).label, by: ctx.user.name, at: ctx.now.toISOString(), action: 'Cancelled / Void', comment, revision: r.revision, signed: true });
  terminate(r, ctx, S.CANCELLED, 'Cancelled / Void with approved justification', comment);
  return r;
}
export function acknowledge(rec, ctx, { channel }) {
  if (!perms(rec, ctx).ack) fail('The acknowledgement has already been sent or you cannot send it.');
  const r = clone(rec);
  r.ack = { at: ctx.now.toISOString(), by: ctx.user.name, channel: channel || 'Email' };
  r.attachments.push({ id: uid('att'), name: `${r.number}_acknowledgement.pdf`, docType: 'Supporting document', version: '1.0', stage: 'Acknowledgement', by: ctx.user.name, at: ctx.now.toISOString(), taskId: null });
  log(r, ctx, 'Acknowledgement sent to complainant (template)', { next: channel || 'Email', comment: 'Date and copy logged' });
  return r;
}

// ------------------------------------------------------------------ comments, attachments, related records
const stageName = (r) => stageDef(r)?.short || stageDef(r)?.label || '';
export function addComment(rec, ctx, { text, kind = 'comment' }) {
  if (!perms(rec, ctx).comment) fail('You cannot add comments to this record.');
  need(text, 'Enter a comment.');
  const r = clone(rec);
  r.comments.push({ id: uid('cm'), at: ctx.now.toISOString(), by: ctx.user.name, role: ROLES[ctx.user.roleId].label, stage: stageName(r), revision: r.revision, kind, text });
  log(r, ctx, 'Comment added', { comment: text });
  return r;
}
const getTask = (r, tid) => { const t = r.tasks.find((x) => x.id === tid); if (!t) fail('Action not found.'); return t; };
export function addAttachment(rec, ctx, { name, docType, version, taskId, stage }) {
  if (!perms(rec, ctx).attach && !(taskId && taskPerms(rec, getTask(rec, taskId), ctx).owner)) fail('You cannot add attachments to this record.');
  need(name, 'Choose a file.');
  const r = clone(rec);
  const a = { id: uid('att'), name, docType: docType || 'Supporting document', version: version || '1.0', stage: stage || stageName(r), by: ctx.user.name, at: ctx.now.toISOString(), taskId: taskId || null };
  r.attachments.push(a);
  if (taskId) getTask(r, taskId).evidence.push(a.id);
  log(r, ctx, 'Attachment added', { next: `${a.name} (${a.docType}, v${a.version})`, comment: taskId ? `Against ${taskId}` : `${a.stage} stage` });
  return r;
}
export function addRelated(rec, ctx, { kind, refId, label, note }) {
  if (!perms(rec, ctx).link) fail('You cannot link related records.');
  if (rec.related.some((x) => x.refId === refId)) fail('That record is already linked.');
  const r = clone(rec);
  r.related.push({ id: uid('rl'), kind, refId, label, note: note || '', by: ctx.user.name, at: ctx.now.toISOString() });
  log(r, ctx, 'Related record linked', { next: label });
  return r;
}
export function removeRelated(rec, ctx, id) {
  if (!perms(rec, ctx).link) fail('You cannot change related records.');
  const r = clone(rec);
  const x = r.related.find((y) => y.id === id);
  if (x && (r.children || []).includes(x.refId)) fail('Links created by the workflow (source ↔ linked record) cannot be removed.');
  r.related = r.related.filter((y) => y.id !== id);
  log(r, ctx, 'Related record unlinked', { prev: x?.label });
  return r;
}
export function linkTaskRecord(rec, ctx, tid, link) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).work && !perms(rec, ctx).link) fail('You cannot link records to this action.');
  const r = clone(rec); const t = getTask(r, tid);
  if (t.linked.some((l) => l.refId === link.refId)) fail('That record is already linked to this action.');
  t.linked.push({ ...link, at: ctx.now.toISOString(), by: ctx.user.name });
  log(r, ctx, `Record linked to action ${tid}`, { next: link.label });
  return r;
}

// ------------------------------------------------------------------ actions / tasks
function canAddTask(r, u) {
  if (isTerminal(r) || !u) return false;
  const def = stageDef(r);
  if (def.kind === 'draft') return !!def.allowActions && r.initiatorId === u.id;
  if (def.kind === 'implementation') return r.initiatorId === u.id || isQA(u);
  if (def.allowActions && def.kind !== 'parallel') return canAct(r, u, def);
  return false;
}
export function addTask(rec, ctx, p) {
  if (!canAddTask(rec, ctx.user)) fail('You cannot add actions at this stage.');
  need(p.description, 'Action description is required.');
  if (!p.ownerId) fail('Select the responsible person.');
  if (!p.target) fail('Select the target completion date.');
  const r = clone(rec);
  const impl = r.stage === 'implementation';
  const status = !impl ? T.PLANNED : isQA(ctx.user) ? T.NOT_STARTED : T.AUTH;
  const t = pushTask(r, ctx, { ...p, source: p.source || stageName(r) }, status);
  log(r, ctx, status === T.PLANNED ? 'Action planned' : status === T.AUTH ? 'Extra action requested after approval' : 'Action created and assigned', { next: `${t.id} → ${nm(t.ownerId)} · target ${t.target}`, comment: t.description });
  if (status === T.NOT_STARTED) { assignedNote(ctx, r, t); mile(r, ctx, `Extra action ${t.id} authorized and assigned to ${nm(t.ownerId)}`); }
  if (status === T.AUTH) notify(ctx, r, 'Approval required', qaIds(), `${ctx.user.name} added an extra action ${t.id} to ${r.number} after approval. QA authorization is required before it becomes active.`, { taskId: t.id, tab: 'actions' });
  afterTasks(r, ctx);
  return r;
}
export function authorizeTask(rec, ctx, tid, { decision, comment }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).authorize) fail('Only QA can authorize extra actions.');
  const r = clone(rec); const t = getTask(r, tid);
  if (decision === 'approve') {
    t.status = T.NOT_STARTED; log(r, ctx, `Extra action ${tid} authorized by QA`, { prev: T.AUTH, next: T.NOT_STARTED, comment }); assignedNote(ctx, r, t);
  } else {
    need(comment, 'Comments are mandatory when declining.');
    r.tasks = r.tasks.filter((x) => x.id !== tid); log(r, ctx, `Extra action ${tid} declined by QA`, { prev: T.AUTH, next: 'Removed', comment });
    notify(ctx, r, 'Revision required / resubmission', [rec.tasks.find((x) => x.id === tid).createdById], `QA declined the extra action ${tid} on ${r.number}: “${comment}”.`, { tone: 'warn' });
  }
  afterTasks(r, ctx);
  return r;
}
export function removeTask(rec, ctx, tid) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).remove) fail('Only planned actions can be removed, by their creator or the stage owner.');
  const r = clone(rec);
  r.tasks = r.tasks.filter((t) => t.id !== tid);
  log(r, ctx, 'Planned action removed', { prev: `${tid} · ${t0.description}` });
  return r;
}
export function updateTask(rec, ctx, tid, { status, remarks }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).work) fail('Only the action owner can update an open action.');
  const r = clone(rec); const t = getTask(r, tid);
  const prev = t.status;
  if (status && status !== t.status) { t.status = status; log(r, ctx, `Action ${tid} status updated`, { prev, next: status, comment: remarks || '' }); }
  if (remarks !== undefined && remarks !== t.remarks) { t.remarks = remarks; if (!status || status === prev) log(r, ctx, `Action ${tid} remarks updated`, { comment: remarks }); }
  sync(r);
  return r;
}
export function submitForVerification(rec, ctx, tid, { remarks, evidenceNA }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).work) fail('Only the action owner can submit this action for verification.');
  if (pendingExt(t0)) fail('Resolve the pending extension request first (it must be decided, or complete by the existing target date).');
  need(remarks || t0.remarks, 'Completion remarks are mandatory.');
  if (!t0.evidence.length && !evidenceNA) fail('Upload the supporting evidence, or tick “No evidence applicable”.');
  const r = clone(rec); const t = getTask(r, tid);
  t.remarks = remarks || t.remarks; t.evidenceNA = !!evidenceNA && !t.evidence.length; t.status = T.PENDING_VERIFICATION; t.submittedAt = ctx.now.toISOString();
  log(r, ctx, `Action ${tid} submitted for verification`, { prev: t0.status, next: T.PENDING_VERIFICATION, comment: t.remarks });
  notify(ctx, r, 'Task submitted for verification', [t.verifierId], `${ctx.user.name} submitted ${tid} on ${r.number} for verification. Review the completion remarks and evidence, then accept or reject.`, { taskId: tid, tab: 'actions' });
  sync(r);
  return r;
}
export function verifyTask(rec, ctx, tid, { decision, comment }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).verify) fail('Only the assigned reviewer / QA can verify this action.');
  const r = clone(rec); const t = getTask(r, tid);
  if (decision === 'accept') {
    t.status = T.VERIFIED; t.verifiedAt = ctx.now.toISOString(); t.verifiedBy = ctx.user.name;
    log(r, ctx, `Action ${tid} verified – accepted`, { prev: T.PENDING_VERIFICATION, next: T.VERIFIED, comment });
    notify(ctx, r, 'Task verified', [t.ownerId], `${tid} on ${r.number} was verified and accepted by ${ctx.user.name}.`, { taskId: tid, tab: 'actions', tone: 'ok' });
    afterTasks(r, ctx);
  } else if (decision === 'reject') {
    need(comment, 'Comments are mandatory when rejecting.');
    t.status = T.IN_PROGRESS; t.reworks.push({ by: ctx.user.name, at: ctx.now.toISOString(), comment });
    log(r, ctx, `Action ${tid} rejected – returned for rework`, { prev: T.PENDING_VERIFICATION, next: T.IN_PROGRESS, comment });
    notify(ctx, r, 'Revision required / resubmission', [t.ownerId], `${tid} on ${r.number} was rejected at verification: “${comment}”. Please rework and resubmit.`, { taskId: tid, tab: 'actions', tone: 'warn' });
    sync(r);
  } else fail('Choose Accept or Reject.');
  return r;
}

// ------------------------------------------------------------------ extension control
export function requestExtension(rec, ctx, tid, { reason, proposedDate }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).requestExt) fail('Only the action owner can request an extension for an open action with no pending request.');
  need(reason, 'A documented reason is required.');
  if (!proposedDate) fail('Enter the proposed revised target date.');
  if (proposedDate <= t0.target) fail(`The revised target date must be later than the current target date (${t0.target}).`);
  const r = clone(rec); const t = getTask(r, tid);
  const hd = ownerHeadId(t);
  const ext = { id: `EXT-${t.extensions.length + 1}`, originalTarget: t.originalTarget, currentTarget: t.target, proposedDate, reason, requestedBy: ctx.user.name, requestedAt: ctx.now.toISOString(), status: hd ? 'Pending Dept Head Review' : 'Pending QA Head Approval', events: [{ by: ctx.user.name, at: ctx.now.toISOString(), action: 'Extension requested', comment: reason }] };
  t.extensions.push(ext);
  log(r, ctx, `Extension requested for ${tid}`, { prev: `Target ${t.target}`, next: `Proposed ${proposedDate}`, comment: reason });
  notify(ctx, r, 'Extension requested', hd ? [hd] : qaHeadIds(), `${ctx.user.name} requested an extension for ${tid} on ${r.number}: ${t.target} → ${proposedDate}. Reason: ${reason}. ${hd ? 'Please review and add comments; it then goes to the QA Head for approval.' : 'Please approve or reject.'}`, { taskId: tid, tab: 'actions' });
  notify(ctx, r, 'Extension requested', [t.verifierId, ...qaHeadIds()].filter((x) => x !== hd), `FYI: extension requested for ${tid} on ${r.number} (${t.target} → ${proposedDate}).`, { taskId: tid, tab: 'actions' });
  return r;
}
export function extensionReview(rec, ctx, tid, { decision, comment }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).extReview) fail('This extension is not awaiting your review.');
  need(comment, 'Review comments are mandatory.');
  const r = clone(rec); const t = getTask(r, tid); const ext = pendingExt(t);
  ext.reviewedBy = ctx.user.name; ext.reviewedAt = ctx.now.toISOString(); ext.reviewComment = comment;
  if (decision === 'forward') {
    ext.status = 'Pending QA Head Approval';
    ext.events.push({ by: ctx.user.name, at: ctx.now.toISOString(), action: 'Reviewed – forwarded to QA Head', comment });
    log(r, ctx, `Extension for ${tid} reviewed – sent to QA Head`, { prev: 'Pending Dept Head Review', next: 'Pending QA Head Approval', comment });
    notify(ctx, r, 'Extension reviewed / comments added', qaHeadIds(), `${ctx.user.name} reviewed the extension request for ${tid} on ${r.number} (${t.target} → ${ext.proposedDate}): “${comment}”. Please approve or reject.`, { taskId: tid, tab: 'actions' });
    notify(ctx, r, 'Extension reviewed / comments added', [t.ownerId], `Your extension request for ${tid} was reviewed by ${ctx.user.name} and forwarded to the QA Head.`, { taskId: tid, tab: 'actions' });
  } else if (decision === 'return') {
    ext.status = 'Returned'; ext.events.push({ by: ctx.user.name, at: ctx.now.toISOString(), action: 'Returned to requester', comment });
    log(r, ctx, `Extension for ${tid} returned to owner`, { prev: 'Pending Dept Head Review', next: 'Returned', comment });
    notify(ctx, r, 'Extension approved / rejected', [t.ownerId, t.verifierId, ...qaHeadIds()], `The extension request for ${tid} on ${r.number} was returned by ${ctx.user.name}: “${comment}”. Revise and resubmit, or complete by the existing target date (${t.target}).`, { taskId: tid, tab: 'actions', tone: 'warn' });
  } else fail('Choose Forward to QA Head or Return to requester.');
  return r;
}
export function extensionDecision(rec, ctx, tid, { decision, comment }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).extApprove) fail('This extension is not awaiting QA Head approval.');
  const r = clone(rec); const t = getTask(r, tid); const ext = pendingExt(t);
  ext.decidedBy = ctx.user.name; ext.decidedAt = ctx.now.toISOString(); ext.decisionComment = comment || '';
  const recip = [t.ownerId, ownerHeadId(t), t.verifierId, ...qaHeadIds()];
  if (decision === 'approve') {
    const old = t.target;
    ext.status = 'Approved'; t.target = ext.proposedDate; // original target date is never overwritten
    t.rem = { sent: {}, prompt: false, due: false, over: false }; // a new reminder cycle starts
    ext.events.push({ by: ctx.user.name, at: ctx.now.toISOString(), action: 'Approved by QA Head – new target active', comment: comment || '' });
    log(r, ctx, `Extension for ${tid} approved – target date changed`, { prev: old, next: t.target, comment });
    notify(ctx, r, 'Extension approved / rejected', recip, `The extension for ${tid} on ${r.number} was APPROVED by ${ctx.user.name}. New target date ${t.target} (original ${t.originalTarget}). A new reminder cycle starts.${comment ? ' Comments: ' + comment : ''}`, { taskId: tid, tab: 'actions', tone: 'ok' });
  } else if (decision === 'reject' || decision === 'return') {
    need(comment, 'Comments are mandatory.');
    ext.status = decision === 'reject' ? 'Rejected' : 'Returned';
    ext.events.push({ by: ctx.user.name, at: ctx.now.toISOString(), action: decision === 'reject' ? 'Rejected by QA Head' : 'Returned by QA Head', comment });
    log(r, ctx, `Extension for ${tid} ${ext.status.toLowerCase()}`, { prev: 'Pending QA Head Approval', next: ext.status, comment });
    notify(ctx, r, 'Extension approved / rejected', recip, `The extension for ${tid} on ${r.number} was ${ext.status.toUpperCase()} by ${ctx.user.name}: “${comment}”. The owner may revise and resubmit or complete by the existing target date (${t.target}).`, { taskId: tid, tab: 'actions', tone: 'warn' });
  } else fail('Choose Approve, Return or Reject.');
  return r;
}

// ------------------------------------------------------------------ AUDIT observations
const getObs = (r, oid) => { const o = r.observations.find((x) => x.id === oid); if (!o) fail('Observation not found.'); return o; };
const obsLog = (o, ctx, action, comment = '') => o.history.push({ at: ctx.now.toISOString(), by: ctx.user.name, action, comment });
export function addObservation(rec, ctx, o) {
  if (rec.stage !== 'execution' || !stageActors(rec).includes(ctx.user.id) || isTerminal(rec)) fail('Only the lead auditor records observations during audit execution.');
  need(o.description, 'Describe the observation.');
  if (!o.cls) fail('Classify the observation (Critical / Major / Minor).');
  const r = clone(rec);
  r.obsSeq += 1;
  const x = { id: `OBS-${pad(r.obsSeq)}`, description: o.description.trim(), area: o.area || '', clause: o.clause || '', evidence: o.evidence || '', cls: o.cls, status: 'Open', ownerId: null, response: null, outcome: '', history: [] };
  obsLog(x, ctx, 'Recorded');
  r.observations.push(x);
  log(r, ctx, `Observation ${x.id} recorded`, { next: `${x.cls} · ${x.area}`, comment: x.description });
  return r;
}
export function removeObservation(rec, ctx, oid) {
  if (rec.stage !== 'execution' || !stageActors(rec).includes(ctx.user.id)) fail('Observations can only be removed during execution by the lead auditor.');
  const r = clone(rec); r.observations = r.observations.filter((x) => x.id !== oid);
  log(r, ctx, `Observation ${oid} removed`);
  return r;
}
export function classifyObservation(rec, ctx, oid, { cls, comment }) {
  if (rec.stage !== 'report' || !canAct(rec, ctx.user)) fail('Classification is reviewed by QA at the report stage.');
  need(comment, 'Justification is mandatory for re-classification.');
  const r = clone(rec); const o = getObs(r, oid);
  log(r, ctx, `${oid} re-classified`, { prev: o.cls, next: cls, comment }); obsLog(o, ctx, `Re-classified ${o.cls} → ${cls}`, comment); o.cls = cls;
  return r;
}
export function assignObservation(rec, ctx, oid, ownerId) {
  if (rec.stage !== 'response' || !actorIds(rec, 'auditee').includes(ctx.user.id)) fail('The auditee Department Head assigns observation owners.');
  if (!ownerId) fail('Select the owner.');
  const r = clone(rec); const o = getObs(r, oid);
  if (!['Open', 'Assigned', 'Returned'].includes(o.status)) fail('This observation is already responded.');
  o.ownerId = ownerId; if (o.status === 'Open') o.status = 'Assigned';
  obsLog(o, ctx, `Owner assigned: ${nm(ownerId)}`);
  log(r, ctx, `${oid} owner assigned`, { next: nm(ownerId) });
  notify(ctx, r, 'Action required', [ownerId], `You are the owner of audit observation ${oid} on ${r.number}. Respond with root cause, correction, CAPA proposal and due date.`, { tab: 'observations' });
  return r;
}
export function respondObservation(rec, ctx, oid, resp) {
  const o0 = getObs(rec, oid);
  if (rec.stage !== 'response' || isTerminal(rec)) fail('Responses are given at the auditee-response stage.');
  if (o0.ownerId !== ctx.user.id && !actorIds(rec, 'auditee').includes(ctx.user.id)) fail('Only the observation owner (or the auditee Department Head) can respond.');
  if (!['Assigned', 'Returned'].includes(o0.status)) fail('Assign an owner first.');
  need(resp.rootCause, 'Root cause is required.'); need(resp.correction, 'Correction is required.'); need(resp.capaProposal, 'CAPA proposal is required.');
  if (!resp.due) fail('Proposed due date is required.');
  const r = clone(rec); const o = getObs(r, oid);
  o.response = { ...resp, by: ctx.user.name, at: ctx.now.toISOString() }; o.status = 'Responded';
  obsLog(o, ctx, 'Response submitted', resp.correction);
  log(r, ctx, `${oid} response submitted`, { prev: o0.status, next: 'Responded', comment: resp.rootCause });
  if (r.observations.every((x) => ['Responded', 'Accepted'].includes(x.status))) {
    mile(r, ctx, 'Auditee responses complete');
    enter(r, ctx, 'qaResponse');
  }
  return r;
}
export function reviewObservation(rec, ctx, oid, { decision, comment }) {
  if (rec.stage !== 'qaResponse' || !canAct(rec, ctx.user)) fail('QA reviews responses at the “QA review of response” stage.');
  const r = clone(rec); const o = getObs(r, oid);
  if (o.status !== 'Responded') fail('This response is not awaiting review.');
  if (decision === 'accept') { o.status = 'Accepted'; obsLog(o, ctx, 'Response accepted', comment); log(r, ctx, `${oid} response accepted`, { prev: 'Responded', next: 'Accepted', comment }); }
  else { need(comment, 'Comments are mandatory when returning a response.'); o.status = 'Returned'; o.qaComment = comment; obsLog(o, ctx, 'Response returned', comment); log(r, ctx, `${oid} response returned`, { prev: 'Responded', next: 'Returned', comment }); }
  if (!r.observations.some((x) => x.status === 'Responded') && r.observations.some((x) => x.status === 'Returned')) {
    enter(r, ctx, 'response', { silent: true });
    r.observations.filter((x) => x.status === 'Returned').forEach((x) => notify(ctx, r, 'Revision required / resubmission', [x.ownerId], `Your response to ${x.id} on ${r.number} was returned by QA: “${x.qaComment}”. Please revise and resubmit.`, { tab: 'observations', tone: 'warn' }));
  }
  return r;
}
export function setObsOutcome(rec, ctx, oid, { outcome, actionOwner, actionDue }) {
  if (rec.stage !== 'capaCreation' || !canAct(rec, ctx.user)) fail('Outcomes are set by QA at the CAPA & action creation stage.');
  const r = clone(rec); const o = getObs(r, oid);
  o.outcome = outcome; o.actionOwner = actionOwner || o.ownerId; o.actionDue = actionDue || o.response?.due;
  obsLog(o, ctx, `Outcome: ${outcome}`);
  return r;
}

// ------------------------------------------------------------------ scheduler: reminders, overdue, escalation, effectiveness and temporary-change reminders
export function schedule(rec, ctx) {
  if (isTerminal(rec) && !(rec.type === 'change')) return rec;
  const todayIso = today(ctx);
  let changed = false;
  const r = clone(rec);
  const cfg = ctx.settings;
  const sys = { ...ctx, user: SYSTEM };
  if (inImpl(r)) r.tasks.forEach((t) => {
    if (![T.NOT_STARTED, T.IN_PROGRESS].includes(t.status)) return;
    t.rem = t.rem || { sent: {}, prompt: false, due: false, over: false };
    const left = daysBetween(todayIso, t.target);
    const hd = ownerHeadId(t);
    const base = { taskId: t.id, tab: 'actions' };
    if (left >= 0) {
      const crossed = [...cfg.reminderDays].filter((d) => left <= d && !t.rem.sent[d]);
      if (crossed.length) {
        const d = Math.min(...crossed); crossed.forEach((x) => { t.rem.sent[x] = true; });
        notify(sys, r, `${d} day${d > 1 ? 's' : ''} before due – reminder`, [t.ownerId], `Reminder: ${t.id} “${t.description}” on ${r.number} is due on ${t.target} (${left} day${left === 1 ? '' : 's'} left).`, { ...base, tone: 'warn' });
        changed = true;
      }
      if (left <= cfg.extensionPromptDays && !t.rem.prompt && !pendingExt(t)) {
        t.rem.prompt = true; changed = true;
        notify(sys, r, 'Task incomplete before due date – extension request prompt', [t.ownerId, hd, t.verifierId, ...qaHeadIds()], `${t.id} on ${r.number} is still incomplete (target ${t.target}). ${nm(t.ownerId)} can initiate an Extension Request now, before the task becomes overdue.`, { ...base, tone: 'warn' });
      }
      if (left === 0 && !t.rem.due) { t.rem.due = true; changed = true; notify(sys, r, 'Due date reached', [t.ownerId], `${t.id} on ${r.number} is due today (${t.target}).`, { ...base, tone: 'warn' }); }
    } else if (!t.rem.over) {
      t.rem.over = true; changed = true;
      const to = [t.ownerId]; if (cfg.escalation.head) to.push(hd); if (cfg.escalation.qa) to.push(...qaIds());
      notify(sys, r, 'Task overdue – escalation', to, `${t.id} “${t.description}” on ${r.number} is OVERDUE by ${-left} day(s) (target ${t.target}). Escalated to the action owner, Department Head and QA.`, { ...base, tone: 'danger' });
      log(r, sys, `Action ${t.id} automatically set to OVERDUE`, { prev: t.status, next: 'Overdue', comment: `${-left} day(s) past target ${t.target}; escalation sent` });
    }
  });
  const def = stageDef(r);
  if (def?.kind === 'parallel' && !isTerminal(r)) parallelOf(r, def.key).participants.forEach((p) => {
    if (p.status !== 'Pending' || !p.due || p.due >= todayIso || p.rem?.over) return;
    p.rem = { ...(p.rem || {}), over: true }; changed = true;
    notify(sys, r, 'Assessment overdue – escalation', [p.userId, ...qaIds()], `${def.short} for ${p.label} on ${r.number} is overdue (due ${p.due}). Escalated to ${nm(p.userId)} and QA.`, { tab: 'assessments', tone: 'danger' });
    log(r, sys, `${def.short}: ${p.label} overdue – escalated`, { next: `Due ${p.due}` });
  });
  if (def?.kind === 'effectiveness' && r.eff && !r.eff.notified && todayIso >= r.eff.due && !isTerminal(r)) {
    r.eff.notified = true; changed = true;
    notify(sys, r, 'Effectiveness check due', [r.eff.ownerId], `The effectiveness check for ${r.number} is due today (${r.eff.due}). Record the evidence and result.`, { tone: 'warn' });
  }
  if (r.type === 'change' && r.fields.changeType === 'Temporary' && r.fields.validTo && !r.flags.tempReminded && ![S.DRAFT, S.REJECTED, S.CANCELLED].includes(r.status) && daysBetween(todayIso, r.fields.validTo) <= cfg.tempChangeReminderDays) {
    r.flags.tempReminded = true; changed = true;
    notify(sys, r, 'Temporary change nearing expiry', [r.initiatorId, ...qaIds()], `Temporary change ${r.number} is valid until ${r.fields.validTo}. Revert it, or raise a permanent change.`, { tone: 'warn' });
    log(r, sys, 'Temporary-change expiry reminder sent', { next: `Valid until ${r.fields.validTo}` });
  }
  return changed ? r : rec;
}
// Actions waiting for a linked Change Control are released once that CC is approved.
export function resolveDeps(records, ctx) {
  const out = [];
  records.forEach((rec) => {
    if (!rec.tasks.some((t) => t.status === T.WAITING) || !inImpl(rec)) return;
    const cc = (rec.children || []).map((id) => records.find((x) => x.id === id)).find((c) => c && c.type === 'change');
    if (cc && !approvedOrBeyond(cc)) return;
    const r = clone(rec); const c2 = { ...ctx, user: SYSTEM };
    r.tasks.filter((t) => t.status === T.WAITING).forEach((t) => { t.status = T.NOT_STARTED; log(r, c2, `Action ${t.id} released – linked change control approved`, { prev: T.WAITING, next: T.NOT_STARTED, comment: cc?.number || '' }); assignedNote(c2, r, t); });
    sync(r);
    out.push(r);
  });
  return out;
}

// ------------------------------------------------------------------ permissions
export function perms(r, ctx) {
  const u = ctx.user;
  const def = stageDef(r);
  const isInit = r.initiatorId === u.id;
  const term = isTerminal(r);
  const involved = isInit || isQA(u) || reviewerId(r) === u.id || r.tasks.some((t) => t.ownerId === u.id) || participantOf(r, u) || stageActors(r).includes(u.id) || r.observations.some((o) => o.ownerId === u.id);
  return {
    isInitiator: isInit, closed: term, qa: isQA(u),
    edit: def.kind === 'draft' && isInit && !term,
    act: canAct(r, u, def),
    addTask: canAddTask(r, u),
    comment: !term && involved,
    attach: !term && involved,
    link: term ? isQA(u) : involved,
    cancel: !term && u.roleId === 'qa_head' && def.kind !== 'draft',
    ack: r.type === 'complaint' && !r.ack && !term && r.status !== S.DRAFT && (isInit || isQA(u)),
    canOpen: canView(r, u),
  };
}
export function taskPerms(r, t, ctx) {
  const u = ctx.user;
  const owner = t.ownerId === u.id;
  const live = inImpl(r);
  const ext = pendingExt(t);
  const hd = ownerHeadId(t);
  return {
    owner,
    work: owner && live && [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status),
    requestExt: owner && live && [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status) && !ext,
    verify: live && t.status === T.PENDING_VERIFICATION && (u.id === t.verifierId || u.roleId === 'qa_head') && !owner,
    extReview: !!ext && ext.status === 'Pending Dept Head Review' && u.id === hd,
    extApprove: !!ext && ext.status === 'Pending QA Head Approval' && u.roleId === 'qa_head' && !owner,
    authorize: t.status === T.AUTH && isQA(u) && t.createdById !== u.id,
    remove: !isTerminal(r) && t.status === T.PLANNED && (t.createdById === u.id || canAct(r, u)),
  };
}

// ------------------------------------------------------------------ My Tasks
export function tasksFor(records, ctx) {
  const u = ctx.user; const out = [];
  records.forEach((r) => {
    if (!canView(r, u) || isTerminal(r)) return;
    const def = stageDef(r); const p = perms(r, ctx);
    const add = (title, detail, urgency = 'normal', taskId = null, tab = null) => out.push({ rec: r, title, detail, urgency, taskId, tab });
    if (p.edit) add(r.status === S.RETURNED ? 'Revise and resubmit' : 'Complete and submit', r.status === S.RETURNED ? `Returned from ${r.returnedFrom || 'review'}` : 'Draft');
    if (p.act) add(def.kind === 'implementation' ? (def.decisions[0]?.label || 'Submit for closure') : def.label, def.kind === 'effectiveness' ? `Due ${r.eff?.due}` : (def.subject || 'Your decision is required'), def.kind === 'effectiveness' && r.eff?.due > isoDate(ctx.now) ? 'normal' : 'normal');
    if (def.kind === 'parallel') parallelOf(r, def.key).participants.forEach((x) => {
      const od = x.status === 'Pending' && x.due < isoDate(ctx.now);
      if (x.userId === u.id && x.status === 'Pending') add(`${def.short}: ${x.label}`, `${x.reopenComment ? 'Returned – ' + x.reopenComment : 'Parallel assessment'} · due ${x.due}`, od ? 'overdue' : 'soon', null, 'assessments');
      if (r.initiatorId === u.id && x.status === 'Clarification requested') add(`Answer clarification – ${x.label}`, x.comment, 'soon', null, 'assessments');
      if (isQA(u) && x.status === 'Not acceptable') add(`Resolve “Not acceptable” – ${x.label}`, x.comment, 'overdue', null, 'assessments');
    });
    if (def.kind === 'obsResponse') {
      if (actorIds(r, 'auditee').includes(u.id) && r.observations.some((o) => o.status === 'Open')) add('Assign owners to audit observations', `${r.observations.filter((o) => o.status === 'Open').length} unassigned`, 'normal', null, 'observations');
      r.observations.filter((o) => o.ownerId === u.id && ['Assigned', 'Returned'].includes(o.status)).forEach((o) => add(`Respond to ${o.id}`, o.status === 'Returned' ? `Returned by QA – ${o.qaComment}` : o.description, 'soon', null, 'observations'));
    }
    r.tasks.forEach((t) => {
      const tp = taskPerms(r, t, ctx);
      const od = isOverdue(t, ctx.now);
      const left = daysBetween(isoDate(ctx.now), t.target);
      if (tp.work) { const le = lastExt(t); add(`${t.id} · ${t.description}`, `Due ${t.target}${od ? ` · OVERDUE ${-left} day(s)` : left <= 3 ? ` · ${left} day(s) left` : ''}${le && ['Returned', 'Rejected'].includes(le.status) ? ` · extension ${le.status.toLowerCase()}` : ''}${t.reworks.length ? ' · rework requested' : ''}`, od ? 'overdue' : left <= 3 ? 'soon' : 'normal', t.id, 'actions'); }
      if (tp.verify) add(`Verify ${t.id} · ${t.description}`, `Submitted by ${nm(t.ownerId)}`, 'normal', t.id, 'actions');
      if (tp.extReview) add(`Review extension request – ${t.id}`, `${t.target} → ${pendingExt(t).proposedDate}`, 'normal', t.id, 'actions');
      if (tp.extApprove) add(`Approve extension request – ${t.id}`, `${t.target} → ${pendingExt(t).proposedDate}`, 'normal', t.id, 'actions');
      if (tp.authorize) add(`Authorize extra action – ${t.id}`, t.description, 'normal', t.id, 'actions');
    });
  });
  return out;
}

// ------------------------------------------------------------------ progress guide: done so far · you are here · next step
function whoNow(r, def, now) {
  if (def.kind === 'draft') return r.initiatorName;
  if (def.kind === 'parallel') { const pend = parallelOf(r, def.key).participants.filter((p) => !FINAL_P.includes(p.status)); return pend.map((p) => (p.status === 'Clarification requested' ? `${r.initiatorName} (clarification for ${p.label})` : p.status === 'Not acceptable' ? `QA (resolve ${p.label})` : `${nm(p.userId)} – ${p.label}`)).join(', ') || '—'; }
  if (def.kind === 'implementation') {
    const open = r.tasks.filter((t) => [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status)).map((t) => t.ownerId);
    const pv = r.tasks.filter((t) => t.status === T.PENDING_VERIFICATION).map((t) => t.verifierId);
    const au = r.tasks.some((t) => t.status === T.AUTH) ? ['u_priya'] : [];
    return names([...open, ...pv, ...au]) !== '—' ? names([...open, ...pv, ...au]) : names(stageActors(r, def));
  }
  if (def.kind === 'obsResponse') return names([...actorIds(r, 'auditee'), ...r.observations.filter((o) => ['Assigned', 'Returned'].includes(o.status)).map((o) => o.ownerId)]);
  return names(stageActors(r, def));
}
function hereDetail(r, def, now) {
  if (def.kind === 'draft') return r.status === S.RETURNED ? `${def.label} – returned for revision (from ${r.returnedFrom || 'review'})` : `${def.label} – draft`;
  if (def.kind === 'parallel') { const ps = parallelOf(r, def.key).participants; const done = ps.filter((p) => FINAL_P.includes(p.status)).length; return `${def.label} – ${done} of ${ps.length} complete${ps.some((p) => p.status === 'Clarification requested') ? ' · clarification pending' : ''}${ps.some((p) => p.status === 'Not acceptable') ? ' · “not acceptable” with QA' : ''}`; }
  if (def.kind === 'implementation') {
    const a = activeTasks(r); const od = a.filter((t) => isOverdue(t, now)).length; const v = a.filter((t) => t.status === T.VERIFIED).length;
    if (!r.tasks.length) return `${def.label} – no actions yet`;
    return `${def.label} – ${v} of ${r.tasks.length} action(s) verified${od ? ` · ${od} OVERDUE` : ''}${r.tasks.some((t) => t.status === T.WAITING) ? ' · some waiting for CC approval' : ''}`;
  }
  if (def.kind === 'effectiveness') return `${def.label} – scheduled for ${r.eff?.due}`;
  if (def.kind === 'obsResponse') return `${def.label} – ${r.observations.filter((o) => ['Responded', 'Accepted'].includes(o.status)).length} of ${r.observations.length} responded`;
  return def.label;
}
export function journeyOf(r, now = new Date()) {
  if (isTerminal(r)) {
    const t = r.status === S.CLOSED ? (r.outcome === 'Invalid' ? 'Closed as invalid – locked' : r.flags?.effFailed ? 'Closed (effectiveness failed – follow-up CAPA linked) – locked' : 'Closed and locked – audit trail maintained') : r.status === S.REJECTED ? 'Rejected – record declined and locked' : 'Cancelled / Void – locked';
    return { done: r.milestones, here: { title: t, who: 'Complete' }, next: { title: 'Nothing further. Approvals, comments, attachments, linked records and the audit trail remain available (read-only).', who: 'Everyone with access' } };
  }
  const def = stageDef(r);
  const nk = nextKey(r, def.key); const nd = nk && stageDef(r, nk);
  let nextWho = 'System';
  if (nd) nextWho = nd.kind === 'parallel' ? (participantsFor(r, nd).map((w) => w.label).join(', ') || 'Departments selected by QA') : nd.kind === 'implementation' ? 'Action owners' : nd.kind === 'obsResponse' ? names(actorIds(r, 'auditee')) : nd.actor === 'qa' ? 'QA' : names(stageActors(r, nd));
  return { done: r.milestones, here: { title: hereDetail(r, def, now), who: whoNow(r, def, now) }, next: { title: nd ? nd.label : 'Closed & archived', who: nextWho } };
}
export function taskJourney(t, r, now = new Date()) {
  const steps = ['Assigned', 'In progress', 'Submitted for verification', 'Verified'];
  const idx = { [T.PLANNED]: -1, [T.AUTH]: -1, [T.WAITING]: -1, [T.NOT_STARTED]: 0, [T.IN_PROGRESS]: 1, [T.PENDING_VERIFICATION]: 2, [T.VERIFIED]: 3 }[t.status];
  const ext = pendingExt(t);
  const od = isOverdue(t, now);
  let here; let next;
  if (t.status === T.PLANNED) { here = 'Planned – activated only after the record is approved'; next = `Approval activates it and notifies ${nm(t.ownerId)}`; }
  else if (t.status === T.AUTH) { here = 'Extra action added after approval – waiting for QA authorization'; next = 'QA authorizes → the owner is notified'; }
  else if (t.status === T.WAITING) { here = 'Waiting for the linked Change Control to be approved'; next = 'Released automatically when the CC is approved'; }
  else if (t.status === T.NOT_STARTED || t.status === T.IN_PROGRESS) {
    here = `${nm(t.ownerId)} is working on it${od ? ` – OVERDUE ${overdueDays(t, now)} day(s)` : ''}${ext ? ` · extension ${ext.status.toLowerCase()}` : ''}`;
    next = ext ? (ext.status === 'Pending Dept Head Review' ? 'Owner’s Department Head reviews the extension, then the QA Head approves' : 'QA Head approves, returns or rejects the extension') : 'Owner uploads evidence + remarks and submits for verification (or requests an extension if more time is needed)';
  } else if (t.status === T.PENDING_VERIFICATION) { here = `Waiting for verification by ${nm(t.verifierId)}`; next = 'Accept → Verified. Reject → back to the owner for rework'; }
  else { here = `Verified by ${t.verifiedBy}`; next = isTerminal(r) ? 'Record closed' : 'Rolls up to the closure check of the record'; }
  return { steps, idx, here, next };
}
export const waitingOn = (r, now) => journeyOf(r, now).here.who;
