// ---------------------------------------------------------------------------
// Arizon eQMS prototype – configuration (admin-maintained in a live system).
// One configurable workflow engine: every event type is a list of stages
// (WF) built from a small set of stage kinds. Timelines, classifications,
// approver mapping and department lists are configurable defaults.
// ---------------------------------------------------------------------------
import { DEPARTMENTS, USERS } from './people.js';

export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const CLASSES = ['Minor', 'Major', 'Critical'];
export const PRODUCTS = ['Product A 500 mg tablets', 'Product B 10 mg tablets', 'Product C oral suspension', 'Product D 1 g injection'];
export const EQUIPMENT = ['Filling Line 2', 'Compression Machine CM-04', 'Blister Packing Line 3', 'HVAC AHU-07', 'HPLC QC-12', 'Not applicable'];
export const RC_CATEGORIES = ['Man', 'Method', 'Machine', 'Material', 'Environment', 'Measurement'];
export const ACTION_TYPES = ['Correction', 'Corrective', 'Preventive', 'Implementation', 'Regulatory', 'Mitigation', 'Training'];

const F = (id, label, type = 'text', extra = {}) => ({ id, label, type, ...extra });
const YES = (field) => (v) => v[field] === 'Yes';
const qaUser = (u) => ['qa_head', 'qa_designee'].includes(u.roleId);
const staff = (u) => !['admin', 'auditor', 'management'].includes(u.roleId);

// ---------------------------------------------------------------- event types (initiation form)
export const TYPES = {
  deviation: {
    key: 'deviation', label: 'Deviation', prefix: 'DEV', tone: 'orange', categoryLabel: 'Deviation type',
    categories: ['Unplanned', 'Planned'],
    blurb: 'Report → Dept Head → QA classification → Investigation → Parallel impact assessment → CAPA decision → QA approval → Actions → Closure',
    fields: [
      F('area', 'Area / department', 'select', { options: DEPARTMENTS, req: true }),
      F('occurredOn', 'Date-time of occurrence', 'datetime-local', { req: true }),
      F('detectedOn', 'Date-time of detection', 'datetime-local', { req: true }),
      F('product', 'Product affected', 'select', { options: [...PRODUCTS, 'Not applicable'] }),
      F('batch', 'Batch / lot affected'),
      F('equipment', 'Equipment / instrument affected', 'select', { options: EQUIPMENT }),
      F('document', 'Document / SOP affected', 'ref', { refType: 'SOP' }),
      F('containment', 'Immediate action / containment taken', 'textarea', { req: true, help: 'Stop activity · hold / quarantine batch or material · inform supervisor' }),
    ],
  },
  capa: {
    key: 'capa', label: 'CAPA', prefix: 'CAPA', tone: 'green', categoryLabel: 'CAPA source',
    categories: ['Deviation', 'Complaint', 'Audit observation', 'OOS / OOT', 'Change Control', 'Trend', 'Management review', 'Regulatory finding', 'Self-identified improvement', 'Other'],
    blurb: 'Initiate → Dept Head → QA screening → Root cause → Action plan → QA approval → Actions → Effectiveness check → Closure',
    fields: [
      F('sourceRef', 'Source record no. (if any)', 'text', { help: 'Raising a CAPA from inside a Deviation, Complaint, Audit or Change Control pre-fills this and links both records.' }),
      F('scope', 'Scope (products, areas, systems)', 'textarea', { req: true }),
      F('dept', 'Responsible department', 'select', { options: DEPARTMENTS, req: true }),
    ],
  },
  change: {
    key: 'change', label: 'Change Control', prefix: 'CC', tone: 'blue', tempNumber: true, taskVerifier: 'initiator', categoryLabel: 'Change category',
    categories: ['Process', 'Batch Record', 'Test Method', 'Specification', 'Equipment / Facility / Utility', 'SOP', 'Computer System', 'Labelling Component', 'Vendor / Material', 'Other'],
    blurb: 'Initiate → Dept Head endorsement → QA screening → Parallel departmental impact assessment → Regulatory / customer → Consolidation → QA risk approval → Implementation → Closure',
    fields: [
      F('changeType', 'Change type', 'select', { options: ['Permanent', 'Temporary'], req: true }),
      F('proposedClass', 'Proposed classification', 'select', { options: CLASSES, req: true }),
      F('validTo', 'Temporary change valid until', 'date', { req: true, show: (v) => v.changeType === 'Temporary', help: 'Auto-reminder before expiry to revert or convert to permanent.' }),
      F('currentState', 'Current state', 'textarea', { req: true }),
      F('proposedChange', 'Proposed change', 'textarea', { req: true }),
      F('justification', 'Justification', 'textarea', { req: true }),
      F('affected', 'Affected', 'checks', { options: ['Areas', 'Products', 'Documents', 'Equipment', 'Systems'] }),
      F('affectedDetail', 'Affected items (products, documents, equipment, systems)', 'text'),
    ],
  },
  complaint: {
    key: 'complaint', label: 'Complaint', prefix: 'CMP', tone: 'red', restricted: true, categoryLabel: 'Complaint category',
    categories: ['Quality defect', 'Packaging / label', 'Efficacy', 'Adverse event', 'Other'],
    blurb: 'Log → Dept Head → QA classification → Investigation → Market action & CAPA decision → QA approval → Response → Actions → Closure',
    fields: [
      F('source', 'Complaint source', 'select', { options: ['Customer', 'Distributor', 'Hospital / pharmacy', 'Regulator', 'Internal'], req: true }),
      F('complainant', 'Complainant details', 'text', { req: true }),
      F('product', 'Product', 'select', { options: PRODUCTS, req: true }),
      F('batch', 'Batch / lot no.', 'text', { req: true }),
      F('expiry', 'Expiry', 'date'),
      F('quantity', 'Quantity involved'),
      F('receivedOn', 'Date received', 'date', { req: true }),
      F('sample', 'Sample received?', 'yesno'),
      F('adverseEvent', 'Adverse event / safety flag', 'yesno', { help: 'Yes → immediate alert to QA Head and the drug-safety contact.' }),
    ],
  },
  audit: {
    key: 'audit', label: 'Audit', prefix: 'AUD', tone: 'navy', categoryLabel: 'Audit type',
    categories: ['Internal', 'Supplier', 'Customer', 'Regulatory', 'Third-party'],
    blurb: 'Plan → Approve → Acknowledge → Execute → Report → Auditee response → QA review → CAPA & actions → Follow-up → Closure',
    fields: [
      F('auditeeDept', 'Auditee department', 'select', { options: DEPARTMENTS, req: true, help: 'For supplier / external audits select the department that owns the interface.' }),
      F('vendor', 'Vendor / external party (if applicable)'),
      F('scope', 'Scope', 'textarea', { req: true }),
      F('leadAuditor', 'Lead auditor', 'user', { users: qaUser, req: true }),
      F('team', 'Audit team'),
      F('plannedStart', 'Planned start date', 'date', { req: true }),
      F('plannedEnd', 'Planned end date', 'date'),
      F('unplanned', 'Unplanned / ad-hoc audit (outside annual plan)?', 'yesno'),
    ],
  },
  other: {
    key: 'other', label: 'Other QMS Event', prefix: 'QMS', tone: '', categoryLabel: 'Event type',
    categories: ['OOS / OOT', 'Incident', 'Market recall / field action', 'Self-inspection', 'General QMS event'],
    blurb: 'Configurable event on the common workflow: Initiate → Dept Head → Formal approval → Actions → Verification → QA closure',
    fields: [F('eventDetail', 'Event details', 'textarea')],
  },
};
export const TYPE_LIST = Object.values(TYPES);

// ---------------------------------------------------------------- lifecycle statuses (all event types)
export const S = {
  DRAFT: 'Draft', UNDER_REVIEW: 'Under Review', RETURNED: 'Returned for Revision', PENDING_APPROVAL: 'Pending Approval',
  APPROVED: 'Approved', IN_PROGRESS: 'In Progress', PENDING_VERIFICATION: 'Pending Verification', VERIFIED: 'Verified',
  FINAL_QA_REVIEW: 'Final QA Review', CLOSED: 'Closed', REJECTED: 'Rejected', CANCELLED: 'Cancelled / Void',
};
export const TERMINAL = [S.CLOSED, S.REJECTED, S.CANCELLED];
// task-level statuses
export const T = {
  PLANNED: 'Planned', AUTH: 'Pending QA Authorization', WAITING: 'Waiting for CC approval', NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress', PENDING_VERIFICATION: 'Pending Verification', VERIFIED: 'Verified',
};
export const LIVE_T = [T.NOT_STARTED, T.IN_PROGRESS, T.PENDING_VERIFICATION, T.VERIFIED];

// ---------------------------------------------------------------- reusable stage builders
// kinds: draft · review · screen · parallel · form · approval · implementation · effectiveness · closure
//        audit-only: observations · obsResponse · obsReview · obsCapa
const dhReview = (key, label, subject, returnTo, extra = {}) => ({
  key, kind: 'review', label, actor: 'dh', status: S.UNDER_REVIEW, subject,
  note: 'Review stays separate from formal approval – it never authorizes implementation.',
  returnTo,
  decisions: [
    { v: 'forward', label: extra.verb || 'Recommend', done: extra.done || 'Recommended', go: 'next', tone: 'primary' },
    { v: 'return', label: 'Return for revision', done: 'Returned for revision', go: 'back', needComment: true },
    { v: 'reject', label: 'Reject', done: 'Rejected – record declined', go: 'reject', needComment: 'Justification is mandatory when rejecting.', tone: 'danger' },
  ],
  ...extra,
});
const implementation = (label = 'Implementation & action tracking', submitLabel = 'Submit for final QA closure', autoNext = false, actor = 'initiator') => ({
  key: 'implementation', kind: 'implementation', label, actor, autoNext,
  decisions: autoNext ? [] : [{ v: 'submit', label: submitLabel, done: submitLabel, go: 'next', check: 'allVerified', tone: 'primary' }],
});
const closure = (fields = [], extra = {}) => ({
  key: 'closure', kind: 'closure', label: 'QA final closure', actor: 'qa_head', noSelf: true, status: S.FINAL_QA_REVIEW,
  fields: [...fields, F('closureNote', 'Closure comments', 'textarea', { req: true })],
  decisions: [
    { v: 'close', label: 'Close & lock record', done: 'Closed', go: 'close', validate: true, check: 'closure', sign: 'Closed', tone: 'success' },
    { v: 'return', label: 'Return for correction', done: 'Closure rejected – returned for correction', go: 'reopenTasks', needComment: true },
    { v: 'cancel', label: 'Cancel / Void', done: 'Cancelled / Void', go: 'cancel', needComment: 'Documented justification is mandatory to cancel / void.', sign: 'Cancelled / Void', tone: 'danger' },
  ],
  ...extra,
});
const parallelDecisionsCC = [
  { v: 'Accept without action', tone: 'success' },
  { v: 'Accept with action', needsActions: true, tone: 'primary' },
  { v: 'Request clarification', clarify: true },
  { v: 'Not acceptable', notAcceptable: true, tone: 'danger' },
];

// ---------------------------------------------------------------- workflow templates per event type
export const WF = {
  deviation: [
    { key: 'report', kind: 'draft', label: 'Deviation reporting', short: 'Report', actor: 'initiator' },
    dhReview('dh', 'Department Head review', 'Confirms facts and immediate action', 'report'),
    {
      key: 'screen', kind: 'screen', label: 'QA screening & classification', short: 'QA screening', actor: 'qa', status: S.UNDER_REVIEW,
      note: 'Classification drives investigation depth, timelines, approvers and notifications. Critical → immediate alert to QA Head and management.',
      fields: [
        F('duplicate', 'Duplicate / repeat deviation check', 'select', { options: ['No duplicate or repeat found', 'Repeat deviation – link the earlier record'], req: true }),
        F('classification', 'Classification (risk matrix)', 'select', { options: CLASSES, req: true }),
        F('investigators', 'Investigation owner(s) – investigate in parallel', 'users', { users: staff, req: true }),
        F('impactDepts', 'Departments for parallel impact assessment', 'depts', { req: true }),
        F('investigationDue', 'Investigation due date', 'date', { req: true }),
        F('batchImpact', 'Product / batch impact?', 'yesno', { req: true, help: 'Yes → batch status set to HOLD' }),
      ],
      prefill: 'deviationScreen',
      returnTo: 'report',
      decisions: [
        { v: 'accept', label: 'Accept & assign investigation', done: 'Accepted and classified', go: 'next', validate: true, fx: ['classify', 'assignOwner', 'batchHold', 'criticalAlert'], tone: 'primary' },
        { v: 'return', label: 'Return for correction', done: 'Returned for correction', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject as invalid', done: 'Rejected / invalid', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    {
      key: 'investigation', kind: 'parallel', label: 'Investigation & root cause', short: 'Investigation', mode: 'users', from: 'screen', field: 'investigators', status: S.UNDER_REVIEW,
      note: 'Assigned investigators work in parallel. QA / Department Head may request more information – only that investigator is reopened.',
      fields: [
        F('method', 'Tools used', 'checks', { options: ['Records & data review', 'Interviews', '5-Why', 'Fishbone', 'Fault tree', 'Linked OOS / lab investigation'], req: true }),
        F('category', 'Root-cause category', 'select', { options: RC_CATEGORIES, req: true }),
        F('rootCause', 'Root cause / findings with evidence', 'textarea', { req: true }),
      ],
      decisions: [{ v: 'Investigation submitted', tone: 'primary' }],
      reopenBy: ['qa', 'dh'],
    },
    {
      key: 'impact', kind: 'parallel', label: 'Impact assessment (parallel)', short: 'Impact assessment', mode: 'depts', from: 'screen', field: 'impactDepts', status: S.UNDER_REVIEW, allowActions: true,
      note: 'All selected Department Heads assess at the same time. Each Head decides: no impact, or impact with actions.',
      fields: [F('areas', 'Impact considered on', 'checks', { options: ['Product quality / other batches', 'Validation / qualification status', 'Regulatory', 'Customer', 'EHS', 'Data integrity'], req: true })],
      decisions: [{ v: 'No impact', tone: 'success' }, { v: 'Impact with actions', needsActions: true, tone: 'primary' }, { v: 'Request clarification', clarify: true }],
      reopenBy: ['qa'],
    },
    {
      key: 'capa', kind: 'form', label: 'CAPA decision & proposed actions', short: 'CAPA decision', actor: 'owner', status: S.UNDER_REVIEW, allowActions: true,
      note: 'Correction, corrective and preventive actions get owners and due dates. A linked CAPA / Change Control is raised automatically on QA approval.',
      fields: [
        F('correction', 'Correction (immediate fix) carried out', 'textarea', { req: true }),
        F('capaDecision', 'CAPA decision', 'select', { options: ['Raise CAPA (linked)', 'No CAPA required'], req: true }),
        F('noCapaJust', "Justification for 'No CAPA required'", 'textarea', { req: true, show: (v) => v.capaDecision === 'No CAPA required' }),
        F('raiseCC', 'Change Control needed?', 'yesno', { req: true }),
        F('ccDetail', 'Change needed', 'text', { req: true, show: YES('raiseCC') }),
      ],
      decisions: [{ v: 'submit', label: 'Submit investigation report', done: 'Investigation report submitted', go: 'next', validate: true, tone: 'primary' }],
    },
    dhReview('dh2', 'Department Head review of investigation report', 'Investigation report, impact and CAPA decision', ['investigation', 'capa']),
    {
      key: 'approval', kind: 'approval', label: 'QA review & final approval', short: 'QA approval', actor: 'qa_head', noSelf: true, status: S.PENDING_APPROVAL, allowActions: true,
      note: 'Reviews root cause, impact, classification and CAPA decision. Actions and the linked CAPA activate only after this approval.',
      fields: [
        F('disposition', 'Batch disposition', 'select', { options: ['Release', 'Reject', 'Rework', 'Reprocess', 'Not applicable'], req: true }),
        F('approvalNote', 'Approval comments', 'textarea'),
      ],
      returnTo: ['investigation', 'impact', 'capa'],
      decisions: [
        { v: 'approve', label: 'Approve', done: 'Approved', go: 'next', validate: true, sign: 'Approved', fx: ['disposition', 'spawnLinked'], tone: 'success' },
        { v: 'return', label: 'Return for further investigation', done: 'Returned for further investigation', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject', done: 'Rejected', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    implementation(),
    closure([
      F('finalClass', 'Final classification', 'select', { options: CLASSES, req: true }),
      F('trend', 'Trend category (root cause)', 'select', { options: RC_CATEGORIES, req: true }),
      F('recurrence', 'Recurrence', 'select', { options: ['First occurrence', 'Repeat'], req: true }),
    ], { prefill: 'deviationClosure' }),
  ],

  capa: [
    { key: 'init', kind: 'draft', label: 'CAPA initiation', short: 'Initiation', actor: 'initiator' },
    dhReview('dh', 'Department Head review', 'Problem statement and scope', 'init'),
    {
      key: 'screen', kind: 'screen', label: 'QA screening', short: 'QA screening', actor: 'qa', status: S.UNDER_REVIEW,
      fields: [
        F('duplicate', 'Duplicate / related CAPA check', 'select', { options: ['No duplicate found', 'Related CAPA exists – linked'], req: true }),
        F('classification', 'Classification', 'select', { options: CLASSES, req: true }),
        F('risk', 'Risk', 'select', { options: ['Low', 'Medium', 'High'], req: true }),
        F('owner', 'CAPA owner', 'user', { users: staff, req: true }),
        F('team', 'CAPA team', 'users', { users: staff }),
      ],
      returnTo: 'init',
      decisions: [
        { v: 'accept', label: 'Accept – confirm CAPA number', done: 'Accepted – official number confirmed', go: 'next', validate: true, fx: ['classify', 'assignOwner', 'criticalAlert'], tone: 'primary' },
        { v: 'return', label: 'Return for correction', done: 'Returned for correction', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject', done: 'Rejected', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    {
      key: 'rca', kind: 'form', label: 'Root cause analysis', short: 'Root cause', actor: 'owner', status: S.UNDER_REVIEW,
      fields: [
        F('reuse', 'Reuse approved RCA from the source record?', 'yesno', { req: true }),
        F('method', 'Tools used', 'checks', { options: ['5-Why', 'Fishbone', 'FMEA', 'Fault tree', 'Data review'], req: true }),
        F('category', 'Root-cause category', 'select', { options: RC_CATEGORIES, req: true }),
        F('rootCause', 'Root cause with evidence', 'textarea', { req: true }),
      ],
      prefill: 'capaRca',
      decisions: [{ v: 'submit', label: 'Submit root cause', done: 'Root cause submitted', go: 'next', validate: true, tone: 'primary' }],
    },
    {
      key: 'plan', kind: 'form', label: 'CAPA action plan', short: 'Action plan', actor: 'owner', status: S.UNDER_REVIEW, allowActions: true,
      note: 'Correction (fix the issue) · Corrective (remove cause) · Preventive (prevent elsewhere). Each action needs owner, department, due date and verification need.',
      fields: [
        F('effRequired', 'Effectiveness check required?', 'yesno', { req: true }),
        F('effCriteria', 'Effectiveness criteria', 'text', { req: true, show: YES('effRequired') }),
        F('effMethod', 'Method', 'select', { options: ['Trend data review', 'Recurrence check', 'Audit / inspection result', 'KPI'], req: true, show: YES('effRequired') }),
        F('effPeriod', 'Waiting period (days after verification)', 'number', { req: true, show: YES('effRequired') }),
        F('effResponsible', 'Effectiveness check responsible', 'user', { users: staff, req: true, show: YES('effRequired') }),
        F('raiseCC', 'Change Control needed?', 'yesno', { req: true, help: 'Yes → a linked Change Control is raised on QA approval; actions that depend on it wait for CC approval.' }),
        F('ccDetail', 'Change needed', 'text', { req: true, show: YES('raiseCC') }),
      ],
      prefill: 'capaPlan',
      decisions: [{ v: 'submit', label: 'Submit action plan', done: 'Action plan submitted', go: 'next', validate: true, check: 'actionsPlanned', tone: 'primary' }],
    },
    dhReview('dh2', 'Department Head review of RCA & action plan', 'Root cause analysis and action plan', ['rca', 'plan']),
    {
      key: 'approval', kind: 'approval', label: 'QA approval of CAPA plan', short: 'QA approval', actor: 'qa_head', noSelf: true, status: S.PENDING_APPROVAL, allowActions: true,
      note: 'Reviews adequacy of root cause, actions, timelines and effectiveness plan. May add or change actions. CAPA tasks activate only after approval.',
      fields: [F('adequacy', 'Checked', 'checks', { options: ['Root cause adequate', 'Actions address root cause', 'Due dates verified', 'Effectiveness plan adequate'], req: true }), F('approvalNote', 'Approval comments', 'textarea')],
      returnTo: ['rca', 'plan'],
      decisions: [
        { v: 'approve', label: 'Approve', done: 'Approved – tasks activated', go: 'next', validate: true, sign: 'Approved', fx: ['spawnLinked'], tone: 'success' },
        { v: 'return', label: 'Return to owner', done: 'Returned to owner', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject (close as rejected)', done: 'Rejected – CAPA formally closed as rejected', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    implementation('Implementation & tracking', '', true),
    {
      key: 'effectiveness', kind: 'effectiveness', label: 'Effectiveness check', short: 'Effectiveness', actor: 'eff', status: S.VERIFIED,
      skip: (r) => r.data?.plan?.effRequired === 'No',
      note: 'Scheduled after all actions are verified. Check date = verification date + waiting period.',
      fields: [
        F('evidence', 'Evidence reviewed', 'checks', { options: ['Trend data', 'Recurrence check', 'Audit / inspection result', 'KPI'], req: true }),
        F('result', 'Result and conclusion', 'textarea', { req: true }),
      ],
      decisions: [
        { v: 'effective', label: 'Effective – submit for QA closure', done: 'Effectiveness check: effective', go: 'next', validate: true, check: 'effDue', tone: 'success' },
        { v: 'reopen', label: 'Not effective – re-open CAPA', done: 'Effectiveness failed – CAPA re-opened', go: 'plan', validate: true, check: 'effDue', needComment: 'Justification is mandatory.', fx: ['effFailed'], tone: 'danger' },
        { v: 'newcapa', label: 'Not effective – raise new linked CAPA', done: 'Effectiveness failed – new CAPA raised', go: 'next', validate: true, check: 'effDue', needComment: 'Justification is mandatory.', fx: ['effFailed', 'newCapa'], tone: 'danger' },
      ],
    },
    closure([], { note: 'Verify actions complete, evidence attached, effectiveness concluded. Closure result feeds the CAPA effectiveness KPI.' }),
  ],

  change: [
    { key: 'init', kind: 'draft', label: 'Change initiation', short: 'Initiation', actor: 'initiator' },
    dhReview('dh', 'Department Head endorsement', "Initiator's Department Head endorses the request", 'init', { verb: 'Endorse', done: 'Endorsed', note: 'Endorsement does not authorize implementation.' }),
    {
      key: 'screen', kind: 'screen', label: 'QA screening', short: 'QA screening', actor: 'qa', status: S.UNDER_REVIEW,
      note: 'Accept issues the official CC number. The record is controlled and pending final approval – no implementation yet.',
      fields: [
        F('checks', 'Verified', 'checks', { options: ['Complete', 'Justification adequate', 'No duplicate change control'], req: true }),
        F('classification', 'Classification', 'select', { options: CLASSES, req: true }),
        F('assessDepts', 'Departments for parallel impact assessment', 'depts', { req: true, help: 'Pre-filled from the change category (configurable). The initiating department is always included.' }),
        F('assessmentDue', 'Assessment due date', 'date', { req: true }),
      ],
      prefill: 'ccScreen',
      returnTo: 'init',
      decisions: [
        { v: 'accept', label: 'Accept – issue official CC number', done: 'Accepted – official CC number issued', go: 'next', validate: true, fx: ['classify', 'officialNumber', 'criticalAlert'], tone: 'primary' },
        { v: 'return', label: 'Return for correction', done: 'Returned for correction', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject', done: 'Rejected – record declined', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    {
      key: 'impact', kind: 'parallel', label: 'Parallel departmental impact assessment', short: 'Impact assessment', mode: 'depts', from: 'screen', field: 'assessDepts', includeInitiatorDept: true, status: S.UNDER_REVIEW, allowActions: true,
      note: 'The system sends the change to all designated Department Heads at once. Completed assessments stay valid unless QA requires reassessment after a material change.',
      fields: [F('impact', 'Impact on', 'checks', { options: ['Product quality', 'Validation / qualification', 'Documents / SOPs', 'Training', 'Regulatory filing', 'EHS', 'Data integrity / systems'] })],
      decisions: parallelDecisionsCC,
      reopenBy: ['qa'],
    },
    {
      key: 'regulatory', kind: 'form', label: 'Regulatory review', short: 'Regulatory', actor: 'ra', status: S.UNDER_REVIEW, allowActions: true,
      note: 'Reviews the proposal and departmental findings; creates regulatory actions with owners and due dates.',
      fields: [
        F('filing', 'Regulatory filing / notification required?', 'select', { options: ['Not required', 'Notification', 'Prior-approval filing'], req: true }),
        F('customerApproval', 'Customer approval required?', 'yesno', { req: true }),
        F('customerOwner', 'Responsible employee for customer approval', 'user', { users: staff, req: true, show: YES('customerApproval') }),
        F('raNote', 'Regulatory assessment', 'textarea', { req: true }),
      ],
      decisions: [{ v: 'submit', label: 'Submit regulatory review', done: 'Regulatory review submitted', go: 'next', validate: true, tone: 'primary' }],
    },
    {
      key: 'consolidation', kind: 'form', label: 'Impact consolidation', short: 'Consolidation', actor: 'initiator', status: S.UNDER_REVIEW, allowActions: true, consolidation: 'impact',
      note: 'All departmental and regulatory action items are merged into one list (source and history kept). Implementation is still prohibited.',
      fields: [F('consNote', 'Consolidation remarks', 'textarea')],
      decisions: [{ v: 'submit', label: 'Accept & submit to QA for risk review', done: 'Consolidated and submitted to QA', go: 'next', check: 'customerApproval', tone: 'primary' }],
    },
    {
      key: 'approval', kind: 'approval', label: 'QA risk assessment & final approval', short: 'QA risk approval', actor: 'qa_head', noSelf: true, status: S.PENDING_APPROVAL, allowActions: true,
      note: 'Completes the risk assessment, may add mitigation actions, verifies action due dates and sets the overall CC due date. Approval authorizes implementation.',
      fields: [
        F('severity', 'Severity (1–5)', 'select', { options: ['1', '2', '3', '4', '5'], req: true }),
        F('probability', 'Probability (1–5)', 'select', { options: ['1', '2', '3', '4', '5'], req: true }),
        F('detectability', 'Detectability (1–5)', 'select', { options: ['1', '2', '3', '4', '5'], req: true }),
        F('rpn', 'Risk priority number', 'calc', { calc: (v) => (v.severity && v.probability && v.detectability ? `${v.severity * v.probability * v.detectability} – ${riskLevel(v.severity * v.probability * v.detectability)}` : '—') }),
        F('ccDue', 'Overall CC due date', 'date', { req: true, help: 'Default rule: latest action due date + 7 days (configurable).' }),
        F('approvalNote', 'Approval comments', 'textarea'),
      ],
      prefill: 'ccApproval',
      returnTo: ['consolidation', 'impact', 'regulatory'],
      decisions: [
        { v: 'approve', label: 'Approve – authorize implementation', done: 'Approved – implementation authorized', go: 'next', validate: true, sign: 'Approved', fx: ['ccDue'], tone: 'success' },
        { v: 'return', label: 'Return', done: 'Returned', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject', done: 'Rejected – CC formally rejected', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    implementation('Implementation & action tracking', 'Verify & submit to QA'),
    closure([
      F('docsEffective', 'Documents effective?', 'yesno', { req: true }),
      F('trainingDone', 'Training completed?', 'yesno', { req: true }),
      F('regMet', 'Regulatory and customer requirements met?', 'yesno', { req: true }),
      F('pir', 'Post-implementation review required?', 'yesno', { req: true }),
      F('pirNote', 'Post-implementation review outcome', 'text', { req: true, show: YES('pir') }),
      F('tempOutcome', 'Temporary change outcome', 'select', { options: ['Reverted', 'Converted to permanent (new CC)', 'Still within validity'], req: true, show: (v, r) => r.fields.changeType === 'Temporary' }),
    ], { label: 'QA final closeout', prefill: 'ccClosure', note: 'Closure questions are pre-filled by the system from the actions.' }),
  ],

  complaint: [
    { key: 'log', kind: 'draft', label: 'Complaint receipt & logging', short: 'Logging', actor: 'initiator' },
    dhReview('dh', 'Department Head review', 'Complaint details', 'log'),
    {
      key: 'screen', kind: 'screen', label: 'QA screening & classification', short: 'QA screening', actor: 'qa', status: S.UNDER_REVIEW,
      note: 'Critical complaint → recall / field-action evaluation (linked event) and management alert.',
      fields: [
        F('repeat', 'Repeat-complaint check (product / batch)', 'select', { options: ['No repeat found', 'Repeat – earlier complaint linked'], req: true }),
        F('classification', 'Classification', 'select', { options: CLASSES, req: true }),
        F('healthHazard', 'Health-hazard assessment', 'select', { options: ['No health hazard', 'Low', 'Medium', 'High'], req: true }),
        F('investigators', 'Investigation owner', 'users', { users: staff, req: true }),
        F('invDepts', 'Departments to investigate (parallel)', 'depts', { req: true }),
        F('investigationDue', 'Investigation due date', 'date', { req: true }),
        F('immediate', 'Immediate action', 'select', { options: ['None', 'Market hold', 'Recall evaluation'], req: true }),
      ],
      prefill: 'complaintScreen',
      returnTo: 'log',
      decisions: [
        { v: 'accept', label: 'Valid – accept & assign investigation', done: 'Accepted and classified', go: 'next', validate: true, fx: ['classify', 'assignOwner', 'criticalAlert', 'recallEval'], tone: 'primary' },
        { v: 'return', label: 'Return for correction', done: 'Returned for correction', go: 'back', needComment: true },
        { v: 'invalid', label: 'Invalid – close with justification', done: 'Closed as invalid complaint', go: 'invalid', needComment: 'Documented justification is mandatory.', sign: 'Closed as invalid', tone: 'danger' },
      ],
    },
    {
      key: 'investigation', kind: 'parallel', label: 'Investigation', short: 'Investigation', mode: 'depts', from: 'screen', field: 'invDepts', status: S.UNDER_REVIEW,
      note: 'Selected departments investigate in parallel. QA may request additional data from any investigator.',
      fields: [
        F('checks', 'Checks performed', 'checks', { options: ['Batch record review', 'Retention-sample testing', 'Returned-sample testing', 'Related deviations / OOS / changes / complaints'], req: true }),
        F('findings', 'Findings with evidence', 'textarea', { req: true }),
      ],
      decisions: [{ v: 'Findings submitted', tone: 'primary' }],
      reopenBy: ['qa'],
    },
    {
      key: 'impact', kind: 'form', label: 'Product impact & market action', short: 'Market action', actor: 'owner', status: S.UNDER_REVIEW, allowActions: true,
      fields: [
        F('rootCause', 'Root cause with evidence', 'textarea', { req: true }),
        F('otherBatches', 'Other batches affected?', 'yesno', { req: true }),
        F('marketAction', 'Market action decision', 'select', { options: ['No action', 'Market hold', 'Recall (linked)'], req: true }),
        F('regNotify', 'Regulatory notification required?', 'yesno', { req: true }),
        F('rationale', 'Rationale', 'textarea', { req: true }),
        F('followUp', 'CAPA / Deviation needed?', 'select', { options: ['Raise linked CAPA', 'Raise linked Deviation', 'Raise both', 'No – justification recorded'], req: true }),
      ],
      decisions: [{ v: 'submit', label: 'Submit investigation report', done: 'Investigation report submitted', go: 'next', validate: true, tone: 'primary' }],
    },
    dhReview('dh2', 'Department Head review of investigation report', 'Investigation report and market-action decision', ['investigation', 'impact']),
    {
      key: 'approval', kind: 'approval', label: 'QA review & approval', short: 'QA approval', actor: 'qa_head', noSelf: true, status: S.PENDING_APPROVAL, allowActions: true,
      fields: [
        F('conclusion', 'Conclusion', 'select', { options: ['Confirmed', 'Not confirmed', 'Inconclusive'], req: true }),
        F('draftResponse', 'Approved response to complainant', 'textarea', { req: true }),
      ],
      returnTo: ['investigation', 'impact'],
      decisions: [
        { v: 'approve', label: 'Approve report & response', done: 'Approved', go: 'next', validate: true, sign: 'Approved', fx: ['spawnLinked'], tone: 'success' },
        { v: 'return', label: 'Return', done: 'Returned', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject', done: 'Rejected', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    {
      key: 'response', kind: 'form', label: 'Response to complainant', short: 'Response', actor: 'initiator', status: S.APPROVED,
      fields: [
        F('responseDate', 'Response sent on', 'date', { req: true }),
        F('channel', 'Channel', 'select', { options: ['Email', 'Letter', 'Phone', 'Portal'], req: true }),
        F('responseText', 'Final response (copy attached automatically)', 'textarea', { req: true }),
        F('feedback', 'Complainant feedback', 'select', { options: ['Satisfied', 'No feedback received', 'Not satisfied'], req: true }),
      ],
      prefill: 'complaintResponse',
      decisions: [
        { v: 'submit', label: 'Record response', done: 'Response sent and recorded', go: 'next', validate: true, fx: ['responseCopy'], when: (v) => v.feedback !== 'Not satisfied', tone: 'primary' },
        { v: 'reopen', label: 'Not satisfied – re-open complaint', done: 'Complainant not satisfied – complaint re-opened', go: 'impact', validate: true, needComment: true, when: (v) => v.feedback === 'Not satisfied', tone: 'danger' },
      ],
    },
    implementation('Actions & CAPA tracking'),
    closure([F('trend', 'Complaint trend category', 'select', { options: ['Quality defect', 'Packaging / label', 'Efficacy', 'Adverse event', 'Other'], req: true })], { prefill: 'complaintClosure' }),
  ],

  audit: [
    { key: 'plan', kind: 'draft', label: 'Audit planning & scheduling', short: 'Planning', actor: 'initiator' },
    {
      key: 'planApproval', kind: 'review', label: 'Plan approval', short: 'Plan approval', actor: 'qa_head', noSelf: true, status: S.PENDING_APPROVAL, returnTo: 'plan',
      decisions: [
        { v: 'forward', label: 'Approve plan', done: 'Plan approved – auditee informed', go: 'next', sign: 'Approved', tone: 'success' },
        { v: 'return', label: 'Return for correction', done: 'Returned for correction', go: 'back', needComment: true },
        { v: 'reject', label: 'Reject', done: 'Rejected', go: 'reject', needComment: 'Justification is mandatory.', tone: 'danger' },
      ],
    },
    {
      key: 'ack', kind: 'form', label: 'Audit record initiation – auditee acknowledgement', short: 'Acknowledgement', actor: 'auditee', status: S.UNDER_REVIEW,
      note: 'Auditee Department Head acknowledges the schedule and nominates a co-ordinator. A date change needs justification; the original planned date is retained.',
      fields: [F('coordinator', 'Auditee co-ordinator', 'user', { users: staff, req: true }), F('ackNote', 'Remarks', 'text')],
      decisions: [
        { v: 'submit', label: 'Acknowledge schedule', done: 'Schedule acknowledged', go: 'next', validate: true, tone: 'primary' },
        { v: 'reschedule', label: 'Request rescheduling', done: 'Rescheduling requested', go: 'plan', needComment: 'Justification is mandatory for a date change.', fx: ['retainPlanDate'] },
      ],
    },
    {
      key: 'execution', kind: 'observations', label: 'Audit execution', short: 'Execution', actor: 'auditor', status: S.UNDER_REVIEW,
      note: 'Auditors use checklists and record each observation with area, reference clause, evidence and classification.',
      fields: [F('checklist', 'Checklist used', 'yesno', { req: true }), F('meetings', 'Opening and closing meeting records attached', 'yesno', { req: true })],
      decisions: [{ v: 'submit', label: 'Submit observations for report', done: 'Observations submitted', go: 'next', validate: true, check: 'observations', tone: 'primary' }],
    },
    {
      key: 'report', kind: 'review', label: 'Audit report', short: 'Report', actor: 'qa', status: S.UNDER_REVIEW, returnTo: 'execution',
      note: 'QA consolidates observations and reviews classification; the approved report is issued to the auditee.',
      decisions: [
        { v: 'forward', label: 'Approve & issue report', done: 'Report approved and issued to auditee', go: 'next', sign: 'Approved', fx: ['reportAttach'], tone: 'success' },
        { v: 'return', label: 'Return to auditor', done: 'Returned to auditor for correction', go: 'back', needComment: true },
      ],
    },
    { key: 'response', kind: 'obsResponse', label: 'Auditee response', short: 'Auditee response', actor: 'auditee', status: S.UNDER_REVIEW, note: 'Auditee Department Head assigns an owner per observation; owners respond with root cause, correction, CAPA proposal and due dates.' },
    {
      key: 'qaResponse', kind: 'obsReview', label: 'QA review of response', short: 'QA review', actor: 'qa', status: S.PENDING_APPROVAL,
      note: 'Accept or return each observation response. CAPA and observation actions activate after QA acceptance.',
      decisions: [{ v: 'accept', label: 'Accept all responses', done: 'Responses accepted', go: 'next', check: 'allAccepted', sign: 'Accepted', tone: 'success' }],
    },
    {
      key: 'capaCreation', kind: 'obsCapa', label: 'CAPA & action creation', short: 'CAPA & actions', actor: 'qa', status: S.APPROVED,
      note: 'Each accepted observation → linked CAPA, or a direct action for minor items. The observation ↔ CAPA / task relationship is tracked.',
      decisions: [{ v: 'submit', label: 'Create CAPAs & actions', done: 'CAPAs and actions created', go: 'next', check: 'obsOutcomes', fx: ['obsSpawn'], tone: 'primary' }],
    },
    implementation('Implementation & tracking', '', true),
    {
      key: 'followup', kind: 'form', label: 'Follow-up audit decision', short: 'Follow-up', actor: 'qa', status: S.VERIFIED,
      fields: [F('followUp', 'Follow-up audit required?', 'yesno', { req: true }), F('followUpDate', 'Follow-up audit planned date', 'date', { req: true, show: YES('followUp') })],
      decisions: [{ v: 'submit', label: 'Submit for closure', done: 'Follow-up decision recorded', go: 'next', validate: true, fx: ['followUpAudit'], tone: 'primary' }],
    },
    closure([], { note: 'All observations must be closed or covered by an approved CAPA. A follow-up audit must be closed first. Feeds audit trend, supplier rating and management review.' }),
  ],

  other: [
    { key: 'init', kind: 'draft', label: 'QMS event initiation', short: 'Initiation', actor: 'initiator', allowActions: true },
    dhReview('dh', 'Department Head review & comments', 'Complete record', 'init'),
    {
      key: 'approval', kind: 'approval', label: 'Formal approval', short: 'Formal approval', actor: 'qa_head', noSelf: true, status: S.PENDING_APPROVAL, allowActions: true,
      note: 'Approve → actions are created / activated. Reject returns the record to the defined previous stage with comments.',
      fields: [F('approvalNote', 'Approval comments', 'textarea')],
      returnTo: ['init', 'dh'],
      decisions: [
        { v: 'approve', label: 'Approve', done: 'Approved', go: 'next', sign: 'Approved', tone: 'success' },
        { v: 'return', label: 'Reject – return to previous stage', done: 'Rejected – returned to previous stage', go: 'back', needComment: true, tone: 'danger' },
      ],
    },
    implementation('Action implementation & verification'),
    closure(),
  ],
};

export function riskLevel(n) { return n >= 45 ? 'High' : n >= 18 ? 'Medium' : 'Low'; }

export const ATTACHMENT_TYPES = ['Supporting document', 'Investigation report', 'Review attachment', 'Evidence', 'Customer approval evidence', 'Verification record', 'Closure document'];
export const REF_TYPES = ['SOP', 'Training', 'Risk Assessment', 'Validation'];

// Parallel-assessment department lists per change category (admin-configurable)
export const ASSESS_DEPTS = {
  Process: ['Production', 'Quality Control', 'Validation', 'Regulatory Affairs', 'EHS', 'Training'],
  'Batch Record': ['Production', 'Quality Control', 'Training'],
  'Test Method': ['Quality Control', 'Validation', 'Regulatory Affairs', 'Training'],
  Specification: ['Quality Control', 'Regulatory Affairs', 'Production'],
  'Equipment / Facility / Utility': ['Production', 'Engineering', 'Validation', 'EHS', 'Training'],
  SOP: ['Quality Assurance', 'Training'],
  'Computer System': ['Information Technology', 'Validation', 'Quality Assurance', 'Training'],
  'Labelling Component': ['Packaging', 'Regulatory Affairs', 'Warehouse', 'Quality Control'],
  'Vendor / Material': ['Warehouse', 'Quality Control', 'Regulatory Affairs'],
  Other: ['Quality Assurance'],
};
// Deviation impact-assessment departments suggested per classification
export const DEV_IMPACT_DEPTS = {
  Minor: ['Production', 'Quality Control', 'Quality Assurance'],
  Major: ['Production', 'Quality Control', 'Quality Assurance', 'Engineering', 'Regulatory Affairs'],
  Critical: ['Production', 'Quality Control', 'Quality Assurance', 'Engineering', 'Warehouse', 'Regulatory Affairs', 'EHS'],
};

export const SETTINGS_DEFAULT = {
  reminderDays: [7, 3, 1],
  extensionPromptDays: 1,
  escalation: { owner: true, head: true, qa: true },
  deviationReportHours: 24,
  assessmentDays: 5,
  effectivenessDays: 90,
  tempChangeReminderDays: 7,
  closureRule: 'linked-approved', // none | linked-approved | linked-closed
  customerApprovalTiming: 'before-approval', // before-approval | implementation-action
  assessDepts: ASSESS_DEPTS,
};

// Notification & escalation matrix
export const MATRIX = [
  ['QMS record submitted', 'Email + in-system pop-up', 'User / Department Head'],
  ['Review assigned', 'Email + in-system pop-up', 'Reviewer'],
  ['Revision required / resubmission', 'Email + in-system pop-up', 'Initiator / Action Owner'],
  ['Action required (screening, investigation, plan, response …)', 'Email + in-system pop-up', 'Responsible role for the stage'],
  ['Impact assessment requested', 'Email + in-system pop-up (all departments at once)', 'Each designated Department Head'],
  ['Clarification requested / answered', 'Email + in-system pop-up', 'Initiator ↔ requesting Department Head'],
  ['Assessment not acceptable', 'Email + in-system pop-up', 'QA (to resolve)'],
  ['Assessment overdue', 'Escalation email + pop-up', 'Department Head + QA'],
  ['Approval required', 'Email + in-system pop-up', 'Approver'],
  ['Approval completed', 'Notification', 'Initiator'],
  ['Linked record raised', 'Email + in-system pop-up', 'Owner of the new record'],
  ['Task assigned', 'Email + in-system pop-up', 'Action Owner'],
  ['7 / 3 / 1 days before due (configurable)', 'Reminder email + pop-up', 'Action Owner'],
  ['Task incomplete before due date', 'Extension-request prompt: email + pop-up', 'Action Owner, Owner’s Dept Head, Reviewer, QA Head'],
  ['Due date reached', 'Email + pop-up alert', 'Action Owner'],
  ['Task overdue', 'Escalation email + pop-up', 'Action Owner + Dept Head + QA'],
  ['Extension initiated by owner / user', 'Email + pop-up; route for review', 'Owner’s Dept Head; notify Action Owner, Reviewer, QA Head'],
  ['Extension reviewed / comments added', 'Email + pop-up; route for approval', 'QA Head; notify Action Owner'],
  ['Extension approved / rejected', 'Email + pop-up with decision + comments', 'Action Owner + Dept Head + Reviewer + QA Head'],
  ['Effectiveness check due', 'Email + pop-up', 'Effectiveness-check responsible'],
  ['Temporary change nearing expiry', 'Email + pop-up', 'Initiator + QA'],
  ['Closure submitted', 'Email + in-system pop-up', 'Reviewer / QA'],
  ['Closure rejected', 'Email + pop-up with comments', 'Action Owner'],
  ['Final closure', 'Email + in-system pop-up', 'Relevant stakeholders'],
  ['Critical deviation / complaint / adverse event raised', 'Immediate email + pop-up', 'QA Head + management'],
];

export const userOptions = (filter) => USERS.filter(filter || (() => true));
