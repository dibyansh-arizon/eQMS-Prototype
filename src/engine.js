// ---------------------------------------------------------------------------
// Arizon eQMS – workflow engine for the customer's 12-step end-to-end flow.
// Pure functions: (record, ctx, payload) -> new record. Throws WorkflowError on
// any rule violation. Every change is written to the record's audit trail and
// raises e-mail + in-system pop-up notifications per the notification matrix.
// ctx = { user, now (Date), settings, outbox[] (notifications), nextNumber(typeKey) }
// ---------------------------------------------------------------------------
import { TYPES, S, T, STAGES } from './data/config.js';
import { USERS, DEPT_HEAD, userById, ROLES } from './data/people.js';

export class WorkflowError extends Error {}
const fail = (m) => { throw new WorkflowError(m); };
const clone = (o) => JSON.parse(JSON.stringify(o));
let _n = 0;
export const uid = (p) => `${p}-${Date.now().toString(36)}${(_n++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const isoDate = (d) => new Date(d).toISOString().slice(0, 10);
export const addDays = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
export const daysBetween = (fromIso, toIso) => Math.round((new Date(toIso + 'T00:00:00Z') - new Date(fromIso + 'T00:00:00Z')) / 86400000);
const need = (v, msg) => { if (!v || !String(v).trim()) fail(msg); };
export const SYSTEM = { id: 'system', name: 'System (Scheduler)', roleId: 'admin' };

// ------------------------------------------------------------------ people helpers
export const isQA = (u) => ['qa_head', 'qa_designee'].includes(u.roleId);
export const qaHeadIds = () => USERS.filter((u) => u.roleId === 'qa_head').map((u) => u.id);
export const qaIds = () => USERS.filter(isQA).map((u) => u.id);
export function reviewerId(r) {
  const h = DEPT_HEAD[r.department];
  return h && h !== r.initiatorId ? h : qaHeadIds()[0]; // initiator who is the head is reviewed by QA Head
}
export const ownerHeadId = (t) => { const h = DEPT_HEAD[userById(t.ownerId)?.dept]; return h && h !== t.ownerId ? h : null; };
const nm = (id) => userById(id)?.name || id;

// ------------------------------------------------------------------ notifications & audit trail
function notify(ctx, r, event, to, text, extra = {}) {
  [...new Set(to.filter(Boolean))].filter((id) => id !== ctx.user.id).forEach((id) =>
    ctx.outbox.push({
      id: uid('nt'), at: ctx.now.toISOString(), event, to: id, subject: `[Arizon eQMS] ${event} – ${r.number}`, body: text,
      recId: r.id, number: r.number, taskId: extra.taskId || null, tone: extra.tone || 'info', popupShown: false, read: false,
    }));
}
function log(r, ctx, activity, o = {}) {
  r.history.push({ id: uid('ev'), at: ctx.now.toISOString(), userId: ctx.user.id, user: ctx.user.name, role: ROLES[ctx.user.roleId]?.label || '', activity, prev: o.prev ?? '—', next: o.next ?? '—', comment: o.comment || '' });
}
const mile = (r, ctx, label) => r.milestones.push({ label, by: ctx.user.name, at: ctx.now.toISOString() });
const today = (ctx) => isoDate(ctx.now);

// ------------------------------------------------------------------ access & status
export function canView(r, u) {
  if (!TYPES[r.type].restricted) return true;
  return isQA(u) || ['management', 'auditor', 'admin'].includes(u.roleId) || r.initiatorId === u.id || reviewerId(r) === u.id || r.tasks.some((t) => t.ownerId === u.id);
}
export const isOverdue = (t, now) => [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status) && t.target < isoDate(now);
export const overdueDays = (t, now) => Math.max(0, daysBetween(t.target, isoDate(now)));
export const activeTasks = (r) => r.tasks.filter((t) => t.status !== T.PLANNED);
export const pendingExt = (t) => t.extensions.find((e) => ['Pending Dept Head Review', 'Pending QA Head Approval'].includes(e.status));
export const lastExt = (t) => t.extensions[t.extensions.length - 1];

export function stageOf(r) {
  return { [S.DRAFT]: 1, [S.RETURNED]: 1, [S.UNDER_REVIEW]: 2, [S.PENDING_APPROVAL]: 3, [S.APPROVED]: 4, [S.IN_PROGRESS]: 5, [S.PENDING_VERIFICATION]: 6, [S.VERIFIED]: 6, [S.FINAL_QA_REVIEW]: 7, [S.CLOSED]: 8 }[r.status];
}
function sync(r) {
  if (![S.APPROVED, S.IN_PROGRESS, S.PENDING_VERIFICATION, S.VERIFIED].includes(r.status)) return;
  const a = activeTasks(r);
  if (!a.length) r.status = S.APPROVED;
  else if (a.every((t) => t.status === T.VERIFIED)) r.status = S.VERIFIED;
  else if (a.every((t) => [T.PENDING_VERIFICATION, T.VERIFIED].includes(t.status))) r.status = S.PENDING_VERIFICATION;
  else r.status = S.IN_PROGRESS;
}
const stageName = (r) => ({ [S.DRAFT]: 'Initiation', [S.RETURNED]: 'Initiation', [S.UNDER_REVIEW]: 'Review', [S.PENDING_APPROVAL]: 'Approval', [S.APPROVED]: 'Action', [S.IN_PROGRESS]: 'Action', [S.PENDING_VERIFICATION]: 'Verification', [S.VERIFIED]: 'Verification', [S.FINAL_QA_REVIEW]: 'Closure', [S.CLOSED]: 'Closure' }[r.status]);

// ------------------------------------------------------------------ permissions
const TASKING = [S.APPROVED, S.IN_PROGRESS, S.PENDING_VERIFICATION, S.VERIFIED];
export function perms(r, ctx) {
  const u = ctx.user;
  const isInit = r.initiatorId === u.id;
  const rev = reviewerId(r) === u.id && !isInit;
  const closed = r.status === S.CLOSED;
  const involved = isInit || rev || isQA(u) || r.tasks.some((t) => t.ownerId === u.id);
  return {
    isInitiator: isInit, isReviewer: rev, closed,
    edit: isInit && [S.DRAFT, S.RETURNED].includes(r.status),
    review: r.status === S.UNDER_REVIEW && rev,
    approve: r.status === S.PENDING_APPROVAL && u.roleId === 'qa_head' && !isInit,
    addTask: !closed && r.status !== S.FINAL_QA_REVIEW && ((isInit && [S.DRAFT, S.RETURNED, S.UNDER_REVIEW, S.PENDING_APPROVAL, ...TASKING].includes(r.status)) || (isQA(u) && !isInit && [S.UNDER_REVIEW, S.PENDING_APPROVAL, ...TASKING].includes(r.status))),
    submitClosure: r.status === S.VERIFIED && isInit,
    finalReview: r.status === S.FINAL_QA_REVIEW && u.roleId === 'qa_head' && !isInit,
    comment: !closed && involved,
    attach: !closed && involved,
    link: closed ? isQA(u) : (isInit || rev || isQA(u)),
    canOpen: canView(r, u),
  };
}
export function taskPerms(r, t, ctx) {
  const u = ctx.user;
  const owner = t.ownerId === u.id;
  const live = [S.IN_PROGRESS, S.PENDING_VERIFICATION, S.VERIFIED, S.APPROVED].includes(r.status);
  const ext = pendingExt(t);
  const hd = ownerHeadId(t);
  return {
    owner,
    work: owner && live && [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status),
    requestExt: owner && live && [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status) && !ext,
    verify: live && t.status === T.PENDING_VERIFICATION && (u.id === t.verifierId || u.roleId === 'qa_head') && !owner,
    extReview: !!ext && ext.status === 'Pending Dept Head Review' && u.id === hd,
    extApprove: !!ext && ext.status === 'Pending QA Head Approval' && u.roleId === 'qa_head' && !owner,
    remove: !r.status.match(/Closed/) && t.status === T.PLANNED && r.initiatorId === u.id,
  };
}

// ------------------------------------------------------------------ Steps 1–2: initiation & record creation
const COMMON = ['title', 'type', 'category', 'priority', 'targetDate', 'description', 'fields', 'related'];
const pick = (f) => Object.fromEntries(COMMON.filter((k) => f[k] !== undefined).map((k) => [k, f[k]]));
export function createRecord(ctx, form) {
  if (!TYPES[form.type]) fail('Select the QMS record type.');
  const r = {
    id: uid('qms'), number: ctx.nextNumber(form.type), type: form.type, category: '', title: '', description: '', priority: 'Medium', targetDate: '',
    department: ctx.user.dept, initiatorId: ctx.user.id, initiatorName: ctx.user.name, initiatedAt: today(ctx), fields: {}, related: [], attachments: [],
    comments: [], approvals: [], tasks: [], taskSeq: 0, history: [], milestones: [], status: S.DRAFT, revision: 1, returnedFrom: null, closure: null, closedAt: null,
  };
  Object.assign(r, pick(form));
  log(r, ctx, 'Record created', { next: S.DRAFT, comment: `${TYPES[r.type].label} ${r.number} auto-numbered` });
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
  if (!r.category) fail('Select the category.');
  need(r.description, 'Description / details are required.');
  need(r.targetDate, 'Target date is required.');
  TYPES[r.type].fields.filter((f) => f.req).forEach((f) => need(r.fields[f.id], `"${f.label}" is required.`));
}

// ------------------------------------------------------------------ Step 3: department head review
export function submit(rec, ctx, form) {
  if (!perms(rec, ctx).edit) fail('Only the initiator can submit this record.');
  const r = clone(rec);
  if (form) Object.assign(r, pick(form));
  validateForSubmit(r);
  const resub = r.status === S.RETURNED;
  const prev = r.status;
  if (resub) r.revision += 1;
  r.status = S.UNDER_REVIEW;
  r.returnedFrom = null;
  const rv = reviewerId(r);
  log(r, ctx, resub ? `Resubmitted (revision ${r.revision})` : 'Submitted for review', { prev, next: S.UNDER_REVIEW, comment: `Routed to ${nm(rv)}` });
  mile(r, ctx, resub ? `Revised and resubmitted (rev. ${r.revision})` : 'Submitted for Department Head review');
  notify(ctx, r, resub ? 'Revision required / resubmission' : 'QMS record submitted', [rv], `${r.initiatorName} ${resub ? 'resubmitted (revision ' + r.revision + ')' : 'submitted'} ${r.number} – “${r.title}”. Please review the complete record, add comments/recommendations and either recommend it for formal approval or return it for revision.`);
  if (!resub) notify(ctx, r, 'Review assigned', [rv], `You have been assigned as reviewer for ${r.number}.`);
  return r;
}
export function addComment(rec, ctx, { text, kind = 'comment' }) {
  if (!perms(rec, ctx).comment) fail('You cannot add comments to this record.');
  need(text, 'Enter a comment.');
  const r = clone(rec);
  r.comments.push({ id: uid('cm'), at: ctx.now.toISOString(), by: ctx.user.name, role: ROLES[ctx.user.roleId].label, stage: stageName(r), revision: r.revision, kind, text });
  log(r, ctx, kind === 'recommendation' ? 'Recommendation added' : 'Comment added', { comment: text });
  return r;
}
export function reviewDecision(rec, ctx, { decision, comment }) {
  if (!perms(rec, ctx).review) fail('Only the assigned Department Head can review this record.');
  const r = clone(rec);
  if (decision === 'return') {
    need(comment, 'Comments are mandatory when returning for revision.');
    r.status = S.RETURNED; r.returnedFrom = 'review';
    r.comments.push({ id: uid('cm'), at: ctx.now.toISOString(), by: ctx.user.name, role: ROLES[ctx.user.roleId].label, stage: 'Review', revision: r.revision, kind: 'return', text: comment });
    r.approvals.push({ stage: 'Department Head Review', by: ctx.user.name, at: ctx.now.toISOString(), action: 'Returned for revision', comment, revision: r.revision });
    log(r, ctx, 'Returned for revision by reviewer', { prev: S.UNDER_REVIEW, next: S.RETURNED, comment });
    notify(ctx, r, 'Revision required / resubmission', [r.initiatorId], `${r.number} was returned for revision by ${ctx.user.name}: “${comment}”. Please revise and resubmit.`, { tone: 'warn' });
  } else if (decision === 'recommend') {
    r.status = S.PENDING_APPROVAL;
    if (comment) r.comments.push({ id: uid('cm'), at: ctx.now.toISOString(), by: ctx.user.name, role: ROLES[ctx.user.roleId].label, stage: 'Review', revision: r.revision, kind: 'recommendation', text: comment });
    r.approvals.push({ stage: 'Department Head Review', by: ctx.user.name, at: ctx.now.toISOString(), action: 'Recommended for formal approval', comment: comment || '', revision: r.revision });
    log(r, ctx, 'Recommended for formal approval', { prev: S.UNDER_REVIEW, next: S.PENDING_APPROVAL, comment });
    mile(r, ctx, 'Department Head review completed – recommended');
    notify(ctx, r, 'Review completed', [r.initiatorId], `${ctx.user.name} reviewed ${r.number} and recommended it for formal approval.`);
    notify(ctx, r, 'Approval required', qaHeadIds(), `${r.number} – “${r.title}” is recommended for formal approval by ${ctx.user.name}. Please approve or reject.`);
  } else fail('Choose Recommend for Formal Approval or Return for Revision.');
  return r;
}

// ------------------------------------------------------------------ Step 4: formal approval
export function approvalDecision(rec, ctx, { decision, comment }) {
  if (!perms(rec, ctx).approve) fail('Only the QA Head (not the initiator) can approve or reject.');
  const r = clone(rec);
  if (decision === 'reject') {
    need(comment, 'Comments are mandatory when rejecting.');
    r.status = S.RETURNED; r.returnedFrom = 'approval';
    r.comments.push({ id: uid('cm'), at: ctx.now.toISOString(), by: ctx.user.name, role: ROLES[ctx.user.roleId].label, stage: 'Approval', revision: r.revision, kind: 'return', text: comment });
    r.approvals.push({ stage: 'Formal Approval', by: ctx.user.name, at: ctx.now.toISOString(), action: 'Rejected', comment, revision: r.revision });
    log(r, ctx, 'Rejected – returned to initiator', { prev: S.PENDING_APPROVAL, next: S.RETURNED, comment });
    notify(ctx, r, 'Revision required / resubmission', [r.initiatorId, reviewerId(r)], `${r.number} was rejected at formal approval and returned to the initiator: “${comment}”.`, { tone: 'warn' });
    return r;
  }
  if (decision !== 'approve') fail('Choose Approve or Reject.');
  r.approvals.push({ stage: 'Formal Approval', by: ctx.user.name, at: ctx.now.toISOString(), action: 'Approved', comment: comment || '', revision: r.revision });
  r.status = S.APPROVED;
  log(r, ctx, 'Formally approved', { prev: S.PENDING_APPROVAL, next: S.APPROVED, comment });
  mile(r, ctx, 'Formally approved');
  notify(ctx, r, 'Approval completed', [r.initiatorId, reviewerId(r)], `${r.number} was approved by ${ctx.user.name}.${r.tasks.length ? ' Planned actions are now activated.' : ' Please create the required actions.'}`, { tone: 'ok' });
  // Step 5–6: activate planned tasks and notify owners
  r.tasks.filter((t) => t.status === T.PLANNED).forEach((t) => { t.status = T.NOT_STARTED; assignedNote(ctx, r, t); });
  if (r.tasks.length) mile(r, ctx, `${r.tasks.length} action(s) activated and assigned`);
  sync(r);
  if (r.status === S.IN_PROGRESS) log(r, ctx, 'Actions activated', { prev: S.APPROVED, next: S.IN_PROGRESS });
  return r;
}

// ------------------------------------------------------------------ Steps 5–6: action/task creation & assignment
function assignedNote(ctx, r, t) {
  notify(ctx, r, 'Task assigned', [t.ownerId], `${t.id} “${t.description}” was assigned to you on ${r.number}. Priority ${t.priority}; target date ${t.target}. It now appears in My Tasks.`, { taskId: t.id });
}
export function addTask(rec, ctx, p) {
  if (!perms(rec, ctx).addTask) fail('You cannot add actions at this stage.');
  need(p.description, 'Action description is required.');
  if (!p.ownerId) fail('Select the responsible person.');
  if (!p.target) fail('Select the target completion date.');
  need(p.verificationReq, 'State the verification requirement.');
  const r = clone(rec);
  r.taskSeq += 1;
  const planned = ![...TASKING].includes(r.status);
  const t = {
    id: `T-${String(r.taskSeq).padStart(2, '0')}`, description: p.description.trim(), ownerId: p.ownerId, department: userById(p.ownerId).dept, priority: p.priority || 'Medium',
    target: p.target, originalTarget: p.target, requiredDocs: p.requiredDocs || '', verificationReq: p.verificationReq.trim(), verifierId: p.verifierId || 'u_priya',
    status: planned ? T.PLANNED : T.NOT_STARTED, remarks: '', evidence: [], evidenceNA: false, linked: [], extensions: [], reworks: [], createdBy: ctx.user.name, createdAt: ctx.now.toISOString(),
    rem: { sent: {}, prompt: false, due: false, over: false },
  };
  r.tasks.push(t);
  log(r, ctx, planned ? 'Action planned' : 'Action created and assigned', { next: `${t.id} → ${nm(t.ownerId)} · target ${t.target}`, comment: t.description });
  if (!planned) { assignedNote(ctx, r, t); mile(r, ctx, `Action ${t.id} assigned to ${nm(t.ownerId)}`); }
  sync(r);
  return r;
}
export function removeTask(rec, ctx, tid) {
  const t0 = rec.tasks.find((t) => t.id === tid);
  if (!t0 || !taskPerms(rec, t0, ctx).remove) fail('Only planned actions can be removed by the initiator.');
  const r = clone(rec);
  r.tasks = r.tasks.filter((t) => t.id !== tid);
  log(r, ctx, 'Planned action removed', { prev: tid });
  return r;
}

// ------------------------------------------------------------------ Step 7: implementation & evidence
const getTask = (r, tid) => { const t = r.tasks.find((x) => x.id === tid); if (!t) fail('Action not found.'); return t; };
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
export function linkTaskRecord(rec, ctx, tid, link) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).work && !perms(rec, ctx).link) fail('You cannot link records to this action.');
  const r = clone(rec); const t = getTask(r, tid);
  if (t.linked.some((l) => l.refId === link.refId)) fail('That record is already linked to this action.');
  t.linked.push({ ...link, at: ctx.now.toISOString(), by: ctx.user.name });
  log(r, ctx, `Record linked to action ${tid}`, { next: link.label });
  return r;
}

// ------------------------------------------------------------------ attachments (step 12 of requirements) & related records (section 11)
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
  r.related = r.related.filter((y) => y.id !== id);
  log(r, ctx, 'Related record unlinked', { prev: x?.label });
  return r;
}

// ------------------------------------------------------------------ Step 9–10: verification / review
export function submitForVerification(rec, ctx, tid, { remarks, evidenceNA }) {
  const t0 = getTask(rec, tid);
  if (!taskPerms(rec, t0, ctx).work) fail('Only the action owner can submit this action for verification.');
  if (pendingExt(t0)) fail('Resolve the pending extension request first (it must be decided or completed by the existing target date).');
  need(remarks || t0.remarks, 'Completion remarks are mandatory.');
  if (!t0.evidence.length && !evidenceNA) fail('Upload the supporting evidence, or tick “No evidence applicable”.');
  const r = clone(rec); const t = getTask(r, tid);
  t.remarks = remarks || t.remarks; t.evidenceNA = !!evidenceNA && !t.evidence.length; t.status = T.PENDING_VERIFICATION; t.submittedAt = ctx.now.toISOString();
  log(r, ctx, `Action ${tid} submitted for verification`, { prev: T.IN_PROGRESS, next: T.PENDING_VERIFICATION, comment: t.remarks });
  notify(ctx, r, 'Task submitted for verification', [t.verifierId, ...qaHeadIds()], `${ctx.user.name} submitted ${tid} on ${r.number} for verification. Review the completion remarks and evidence, then accept or reject.`);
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
    notify(ctx, r, 'Task verified', [t.ownerId, r.initiatorId], `${tid} on ${r.number} was verified and accepted by ${ctx.user.name}.`, { taskId: tid, tone: 'ok' });
    sync(r);
    if (r.status === S.VERIFIED) { mile(r, ctx, 'All actions verified'); notify(ctx, r, 'All actions verified', [r.initiatorId], `All actions on ${r.number} are verified. Please submit the record for final QA closure.`, { tone: 'ok' }); }
  } else if (decision === 'reject') {
    need(comment, 'Comments are mandatory when rejecting.');
    t.status = T.IN_PROGRESS; t.reworks.push({ by: ctx.user.name, at: ctx.now.toISOString(), comment });
    log(r, ctx, `Action ${tid} rejected – returned for rework`, { prev: T.PENDING_VERIFICATION, next: T.IN_PROGRESS, comment });
    notify(ctx, r, 'Revision required / resubmission', [t.ownerId], `${tid} on ${r.number} was rejected at verification: “${comment}”. Please rework and resubmit.`, { taskId: tid, tone: 'warn' });
    sync(r);
  } else fail('Choose Accept or Reject.');
  return r;
}

// ------------------------------------------------------------------ Steps 8–9A: extension control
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
  const to = hd ? [hd] : qaHeadIds();
  notify(ctx, r, 'Extension requested', to, `${ctx.user.name} requested an extension for ${tid} on ${r.number}: ${t.target} → ${proposedDate}. Reason: ${reason}. ${hd ? 'Please review and add comments; it then goes to the QA Head for approval.' : 'Please approve or reject.'}`, { taskId: tid });
  notify(ctx, r, 'Extension requested', [t.verifierId, ...qaHeadIds()], `FYI: extension requested for ${tid} on ${r.number} (${t.target} → ${proposedDate}).`, { taskId: tid });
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
    notify(ctx, r, 'Extension reviewed / comments added', qaHeadIds(), `${ctx.user.name} reviewed the extension request for ${tid} on ${r.number} (${t.target} → ${ext.proposedDate}): “${comment}”. Please approve or reject.`, { taskId: tid });
    notify(ctx, r, 'Extension reviewed / comments added', [t.ownerId], `Your extension request for ${tid} was reviewed by ${ctx.user.name} and forwarded to the QA Head.`, { taskId: tid });
  } else if (decision === 'return') {
    ext.status = 'Returned'; ext.events.push({ by: ctx.user.name, at: ctx.now.toISOString(), action: 'Returned to requester', comment });
    log(r, ctx, `Extension for ${tid} returned to owner`, { prev: 'Pending Dept Head Review', next: 'Returned', comment });
    notify(ctx, r, 'Extension approved / rejected / returned', [t.ownerId, t.verifierId, ...qaHeadIds()], `The extension request for ${tid} on ${r.number} was returned by ${ctx.user.name}: “${comment}”. Revise and resubmit, or complete by the existing target date (${t.target}).`, { taskId: tid, tone: 'warn' });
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
    ext.status = 'Approved'; t.target = ext.proposedDate; // original target is never overwritten
    t.rem = { sent: {}, prompt: false, due: false, over: false }; // new reminder cycle starts
    ext.events.push({ by: ctx.user.name, at: ctx.now.toISOString(), action: 'Approved by QA Head – new target active', comment: comment || '' });
    log(r, ctx, `Extension for ${tid} approved – target date changed`, { prev: old, next: t.target, comment });
    notify(ctx, r, 'Extension approved / rejected / returned', recip, `The extension for ${tid} on ${r.number} was APPROVED by ${ctx.user.name}. New target date ${t.target} (original ${t.originalTarget}). A new reminder cycle starts.${comment ? ' Comments: ' + comment : ''}`, { taskId: tid, tone: 'ok' });
  } else if (decision === 'reject' || decision === 'return') {
    need(comment, 'Comments are mandatory.');
    ext.status = decision === 'reject' ? 'Rejected' : 'Returned';
    ext.events.push({ by: ctx.user.name, at: ctx.now.toISOString(), action: decision === 'reject' ? 'Rejected by QA Head' : 'Returned by QA Head', comment });
    log(r, ctx, `Extension for ${tid} ${ext.status.toLowerCase()}`, { prev: 'Pending QA Head Approval', next: ext.status, comment });
    notify(ctx, r, 'Extension approved / rejected / returned', recip, `The extension for ${tid} on ${r.number} was ${ext.status.toUpperCase()} by ${ctx.user.name}: “${comment}”. The owner may revise and resubmit or complete by the existing target date (${t.target}).`, { taskId: tid, tone: 'warn' });
  } else fail('Choose Approve, Return for Revision or Reject.');
  return r;
}

// ------------------------------------------------------------------ Steps 11–12: final QA closure
export function submitClosure(rec, ctx, { comment }) {
  if (!perms(rec, ctx).submitClosure) fail('Only the initiator can submit a fully verified record for final QA closure.');
  const r = clone(rec);
  r.status = S.FINAL_QA_REVIEW; r.closure = { submittedBy: ctx.user.name, submittedAt: ctx.now.toISOString(), comment: comment || '' };
  log(r, ctx, 'Submitted for final QA closure', { prev: S.VERIFIED, next: S.FINAL_QA_REVIEW, comment });
  mile(r, ctx, 'Submitted for final QA closure');
  notify(ctx, r, 'Closure submitted', [...qaHeadIds(), ...r.tasks.map((t) => t.verifierId)], `${ctx.user.name} submitted ${r.number} for final QA closure. Verify completion of the actions and documentation.`);
  return r;
}
export function finalClosure(rec, ctx, { decision, comment, reopen = [] }) {
  if (!perms(rec, ctx).finalReview) fail('Only the QA Head (not the initiator) can perform final QA closure.');
  const r = clone(rec);
  if (decision === 'close') {
    need(comment, 'Closure comments are mandatory.');
    r.status = S.CLOSED; r.closedAt = ctx.now.toISOString(); r.closure = { ...r.closure, approvedBy: ctx.user.name, approvedAt: ctx.now.toISOString(), approvalComment: comment };
    r.approvals.push({ stage: 'Final QA Closure', by: ctx.user.name, at: ctx.now.toISOString(), action: 'Closed', comment, revision: r.revision });
    log(r, ctx, 'Final QA closure – record closed and locked', { prev: S.FINAL_QA_REVIEW, next: S.CLOSED, comment });
    mile(r, ctx, 'Closed and locked');
    notify(ctx, r, 'Final closure', [r.initiatorId, reviewerId(r), ...r.tasks.map((t) => t.ownerId), ...qaIds()], `${r.number} – “${r.title}” was closed by ${ctx.user.name}. The record is now locked; approvals, comments, attachments and linked records remain available.`, { tone: 'ok' });
  } else if (decision === 'reject') {
    need(comment, 'Comments are mandatory when rejecting closure.');
    if (!reopen.length) fail('Select at least one action to send back for rework.');
    reopen.forEach((id) => { const t = getTask(r, id); t.status = T.IN_PROGRESS; t.reworks.push({ by: ctx.user.name, at: ctx.now.toISOString(), comment }); notify(ctx, r, 'Closure rejected', [t.ownerId], `Closure of ${r.number} was rejected by ${ctx.user.name}: “${comment}”. ${id} is returned to you for rework.`, { taskId: id, tone: 'warn' }); });
    r.status = S.IN_PROGRESS;
    r.approvals.push({ stage: 'Final QA Closure', by: ctx.user.name, at: ctx.now.toISOString(), action: 'Closure rejected', comment, revision: r.revision });
    log(r, ctx, 'Closure rejected – actions reopened', { prev: S.FINAL_QA_REVIEW, next: S.IN_PROGRESS, comment: `${comment} (${reopen.join(', ')})` });
    sync(r);
  } else fail('Choose Close or Reject Closure.');
  return r;
}

// ------------------------------------------------------------------ Step 8 & 9A: reminders, due-date alerts, overdue and escalation (scheduler)
export function schedule(rec, ctx) {
  if (![S.APPROVED, S.IN_PROGRESS, S.PENDING_VERIFICATION, S.VERIFIED].includes(rec.status)) return rec;
  const todayIso = today(ctx);
  let changed = false;
  const r = clone(rec);
  const cfg = ctx.settings;
  r.tasks.forEach((t) => {
    if (![T.NOT_STARTED, T.IN_PROGRESS].includes(t.status)) return;
    t.rem = t.rem || { sent: {}, prompt: false, due: false, over: false };
    const left = daysBetween(todayIso, t.target);
    const hd = ownerHeadId(t);
    const base = { taskId: t.id };
    if (left >= 0) {
      const crossed = [...cfg.reminderDays].filter((d) => left <= d && !t.rem.sent[d]);
      if (crossed.length) {
        const d = Math.min(...crossed); crossed.forEach((x) => { t.rem.sent[x] = true; });
        notify(ctx, r, `${d} day${d > 1 ? 's' : ''} before due – reminder`, [t.ownerId], `Reminder: ${t.id} “${t.description}” on ${r.number} is due on ${t.target} (${left} day${left === 1 ? '' : 's'} left).`, { ...base, tone: 'warn' });
        changed = true;
      }
      if (left <= cfg.extensionPromptDays && !t.rem.prompt && !pendingExt(t)) {
        t.rem.prompt = true; changed = true;
        notify(ctx, r, 'Task incomplete before due date – extension request prompt', [t.ownerId, hd, t.verifierId, ...qaHeadIds()], `${t.id} on ${r.number} is still incomplete (target ${t.target}). ${nm(t.ownerId)} can initiate an Extension Request now, before the task becomes overdue.`, { ...base, tone: 'warn' });
      }
      if (left === 0 && !t.rem.due) { t.rem.due = true; changed = true; notify(ctx, r, 'Due date reached', [t.ownerId], `${t.id} on ${r.number} is due today (${t.target}).`, { ...base, tone: 'warn' }); }
    } else if (!t.rem.over) {
      t.rem.over = true; changed = true;
      const to = [t.ownerId]; if (cfg.escalation.head) to.push(hd); if (cfg.escalation.qa) to.push(...qaIds());
      notify(ctx, r, 'Task overdue – escalation', to, `${t.id} “${t.description}” on ${r.number} is OVERDUE by ${-left} day(s) (target ${t.target}). Escalated to the action owner, Department Head and QA.`, { ...base, tone: 'danger' });
      log(r, { ...ctx, user: SYSTEM }, `Action ${t.id} automatically set to OVERDUE`, { prev: t.status, next: 'Overdue', comment: `${-left} day(s) past target ${t.target}; escalation sent` });
    }
  });
  return changed ? r : rec;
}

// ------------------------------------------------------------------ My Tasks
export function tasksFor(records, ctx) {
  const u = ctx.user; const out = [];
  records.forEach((r) => {
    if (!canView(r, u)) return;
    const p = perms(r, ctx);
    const add = (title, detail, urgency = 'normal', taskId = null) => out.push({ rec: r, title, detail, urgency, taskId });
    if (p.edit) add(r.status === S.RETURNED ? 'Revise and resubmit' : 'Complete and submit for review', r.status === S.RETURNED ? r.comments.filter((c) => c.kind === 'return').slice(-1)[0]?.text : 'Draft');
    if (p.review) add('Review record – comment, recommend or return', 'Department Head review');
    if (p.approve) add('Formal approval – approve or reject', 'Approver');
    if (p.finalReview) add('Final QA review and closure', 'Closure submitted');
    if (p.submitClosure) add('Submit for final QA closure', 'All actions verified');
    if (r.status === S.APPROVED && p.addTask) add('Create and assign the required actions', 'Approved – no active actions yet');
    r.tasks.forEach((t) => {
      const tp = taskPerms(r, t, ctx);
      const od = isOverdue(t, ctx.now);
      const left = daysBetween(isoDate(ctx.now), t.target);
      if (tp.work) { const le = lastExt(t); add(`${t.id} · ${t.description}`, `Due ${t.target}${od ? ` · OVERDUE ${-left} day(s)` : left <= 3 ? ` · ${left} day(s) left` : ''}${le && ['Returned', 'Rejected'].includes(le.status) ? ` · extension ${le.status.toLowerCase()}` : ''}${t.reworks.length ? ' · rework requested' : ''}`, od ? 'overdue' : left <= 3 ? 'soon' : 'normal', t.id); }
      if (tp.verify) add(`Verify ${t.id} · ${t.description}`, `Submitted by ${nm(t.ownerId)}`, 'normal', t.id);
      if (tp.extReview) add(`Review extension request – ${t.id}`, `${t.target} → ${pendingExt(t).proposedDate}`, 'normal', t.id);
      if (tp.extApprove) add(`Approve extension request – ${t.id}`, `${t.target} → ${pendingExt(t).proposedDate}`, 'normal', t.id);
    });
  });
  return out;
}

// ------------------------------------------------------------------ progress guide: what has been done, where we are, what comes next
export function journeyOf(r, now = new Date()) {
  const act = activeTasks(r);
  const open = act.filter((t) => [T.NOT_STARTED, T.IN_PROGRESS].includes(t.status));
  const pv = act.filter((t) => t.status === T.PENDING_VERIFICATION);
  const od = act.filter((t) => isOverdue(t, now));
  const rv = nm(reviewerId(r)); const qa = nm(qaHeadIds()[0]);
  const J = {
    [S.DRAFT]: [['Initiator is preparing the record', r.initiatorName], ['Submit for Department Head review', `${rv} is notified by email and pop-up`]],
    [S.RETURNED]: [[`Returned for revision (${r.returnedFrom === 'approval' ? 'rejected at approval' : 'by reviewer'}) – comments are in Review & Approvals`, r.initiatorName], ['Initiator revises and resubmits; previous comments and revisions stay available', rv]],
    [S.UNDER_REVIEW]: [['Department Head review and comments', rv], [`Recommend for formal approval → ${qa}, or return for revision`, 'Reviewer']],
    [S.PENDING_APPROVAL]: [['Formal approval', qa], ['Approve → actions are created/activated and assigned. Reject → returned to the initiator with comments', 'Approver']],
    [S.APPROVED]: [['Approved – actions must be created and assigned', r.initiatorName], ['Create actions (owner, department, priority, target date, documents, verification); owners are notified and see them in My Tasks', 'Initiator / QA']],
    [S.IN_PROGRESS]: [[`${open.length} of ${act.length} action(s) in progress${od.length ? ` · ${od.length} OVERDUE` : ''}`, 'Action owners'], ['Owners complete work, upload evidence and submit for verification. Reminders run at 7/3/1 days; overdue items escalate; owners can request extensions', 'Action owners']],
    [S.PENDING_VERIFICATION]: [[`${pv.length} action(s) waiting for verification`, 'Reviewer / QA'], ['Reviewer accepts or rejects each action. When all are verified the initiator submits for final QA closure', 'Reviewer / QA']],
    [S.VERIFIED]: [['All actions verified', r.initiatorName], [`Submit for final QA closure → ${qa}`, 'Initiator']],
    [S.FINAL_QA_REVIEW]: [['Final QA review of actions and documentation', qa], ['Close the record (locks it) with closure comments, or send actions back for rework', 'QA Head']],
    [S.CLOSED]: [['Closed and locked – audit trail maintained', 'Complete'], ['Nothing further. Approvals, comments, attachments and linked records remain available (read-only)', 'Everyone with access']],
  }[r.status];
  return { done: r.milestones, here: { title: J[0][0], who: J[0][1] }, next: { title: J[1][0], who: J[1][1] } };
}
export function taskJourney(t, r, now = new Date()) {
  const steps = ['Assigned', 'In progress', 'Submitted for verification', 'Verified'];
  const idx = { [T.PLANNED]: -1, [T.NOT_STARTED]: 0, [T.IN_PROGRESS]: 1, [T.PENDING_VERIFICATION]: 2, [T.VERIFIED]: 3 }[t.status];
  const ext = pendingExt(t);
  const od = isOverdue(t, now);
  let here, next;
  if (t.status === T.PLANNED) { here = 'Planned – will be activated when the record is formally approved'; next = `Approval activates it and notifies ${nm(t.ownerId)}`; }
  else if (t.status === T.NOT_STARTED || t.status === T.IN_PROGRESS) {
    here = `${nm(t.ownerId)} is working on it${od ? ` – OVERDUE ${overdueDays(t, now)} day(s)` : ''}${ext ? ` · extension ${ext.status.toLowerCase()}` : ''}`;
    next = ext ? (ext.status === 'Pending Dept Head Review' ? 'Owner’s Department Head reviews the extension, then the QA Head approves' : 'QA Head approves, returns or rejects the extension') : 'Owner uploads evidence + remarks and submits for verification (or requests an extension if more time is needed)';
  } else if (t.status === T.PENDING_VERIFICATION) { here = `Waiting for verification by ${nm(t.verifierId)} / QA`; next = 'Accept → Verified. Reject → back to the owner for rework'; }
  else { here = `Verified by ${t.verifiedBy}`; next = r.status === S.CLOSED ? 'Record closed' : 'Counts towards final QA closure of the record'; }
  return { steps, idx, here, next };
}
export const waitingOn = (r) => journeyOf(r).here.who;
