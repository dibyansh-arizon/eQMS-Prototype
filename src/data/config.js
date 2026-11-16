// ---------------------------------------------------------------------------
// Master data for the Arizon eQMS prototype – taken from the customer's
// "Expected Flow chart for eQMS" (12-step end-to-end workflow).
// ---------------------------------------------------------------------------
export const CUSTOMER = 'PharmNXT EkUse Pvt. Ltd.'; // shown on the login screen only

export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];

// ---- QMS record types (flow chart step 1) -- each has a numbering prefix, categories and type-specific fields
const F = (id, label, type = 'text', extra = {}) => ({ id, label, type, ...extra });
export const TYPES = {
  complaint: {
    key: 'complaint', label: 'Complaint', prefix: 'CMP', tone: 'red', restricted: true,
    categories: ['Product quality', 'Packaging / labelling', 'Adverse event', 'Service / delivery'],
    fields: [F('customer', 'Customer / complainant', 'text', { req: true }), F('product', 'Product'), F('batch', 'Batch / lot no.'), F('source', 'Complaint source', 'select', { options: ['Customer', 'Distributor', 'Regulatory authority', 'Internal'] }), F('receivedOn', 'Date received', 'date')],
  },
  deviation: {
    key: 'deviation', label: 'Deviation', prefix: 'DV', tone: 'orange',
    categories: ['Minor', 'Major', 'Critical'],
    fields: [F('occurredOn', 'Date of occurrence', 'date', { req: true }), F('area', 'Area / equipment'), F('batch', 'Batch / product impacted'), F('containment', 'Immediate action / containment', 'textarea')],
  },
  capa: {
    key: 'capa', label: 'CAPA', prefix: 'CAPA', tone: 'green',
    categories: ['Corrective', 'Preventive', 'Corrective & Preventive'],
    fields: [F('source', 'CAPA source', 'select', { options: ['Deviation', 'Complaint', 'Audit', 'Trend / management review', 'Other'] }), F('rootCause', 'Root cause', 'textarea'), F('effCheck', 'Effectiveness check', 'select', { options: ['Required', 'Not required'] })],
  },
  change: {
    key: 'change', label: 'Change Control', prefix: 'CC', tone: 'blue',
    categories: ['Batch Record', 'Test Method', 'Specification', 'Equipment/Facility/Utility', 'SOP', 'Computer System', 'Labeling Component', 'Vendor', 'Protocol/Report', 'Other'],
    fields: [F('currentDoc', 'Current document / material / equipment no.'), F('proposedDoc', 'Proposed document / material / equipment no.'), F('currentState', 'Current state', 'textarea', { req: true }), F('proposedChange', 'Proposed change', 'textarea', { req: true }), F('justification', 'Justification', 'textarea', { req: true })],
  },
  audit: {
    key: 'audit', label: 'Audit', prefix: 'AUD', tone: 'navy',
    categories: ['Internal audit', 'Supplier audit', 'Regulatory inspection', 'Customer audit'],
    fields: [F('auditDate', 'Audit date', 'date'), F('auditee', 'Auditee / site'), F('scope', 'Scope', 'textarea')],
  },
  other: {
    key: 'other', label: 'Other QMS Event', prefix: 'QMS', tone: '',
    categories: ['General QMS event', 'Market / trend review', 'Management review'],
    fields: [F('eventDetail', 'Event details', 'textarea')],
  },
};
export const TYPE_LIST = Object.values(TYPES);

// ---- Record status lifecycle (flow chart section 13)
export const S = {
  DRAFT: 'Draft', UNDER_REVIEW: 'Under Review', RETURNED: 'Returned for Revision', PENDING_APPROVAL: 'Pending Approval',
  APPROVED: 'Approved', IN_PROGRESS: 'In Progress', PENDING_VERIFICATION: 'Pending Verification', VERIFIED: 'Verified',
  FINAL_QA_REVIEW: 'Final QA Review', CLOSED: 'Closed',
};
export const T = { PLANNED: 'Planned', NOT_STARTED: 'Not Started', IN_PROGRESS: 'In Progress', PENDING_VERIFICATION: 'Pending Verification', VERIFIED: 'Verified' };

// ---- Eight macro stages shown on every record (flow chart steps in brackets)
export const STAGES = [
  { n: 1, name: 'Initiation', flow: 'Steps 1–2' },
  { n: 2, name: 'Dept Head Review', flow: 'Step 3' },
  { n: 3, name: 'Formal Approval', flow: 'Step 4' },
  { n: 4, name: 'Actions Assigned', flow: 'Steps 5–6' },
  { n: 5, name: 'Implementation', flow: 'Steps 7–9' },
  { n: 6, name: 'Verification', flow: 'Step 10' },
  { n: 7, name: 'Final QA Closure', flow: 'Step 11' },
  { n: 8, name: 'Closed', flow: 'Step 12' },
];

export const ATTACHMENT_TYPES = ['Supporting document', 'Investigation report', 'Review attachment', 'Evidence', 'Verification record', 'Closure document'];
export const REF_TYPES = ['SOP', 'Training', 'Risk Assessment', 'Effectiveness Check'];

export const SETTINGS_DEFAULT = {
  reminderDays: [7, 3, 1],          // reminders before target date (configurable)
  extensionPromptDays: 1,           // extension-request prompt starts this many days before target
  escalation: { owner: true, head: true, qa: true },
  approverRole: 'QA Head',
};

// ---- Notification & escalation matrix (flow chart section 14) – shown in Notifications and Administration
export const MATRIX = [
  ['QMS record submitted', 'Email + in-system pop-up', 'User / Department Head'],
  ['Review assigned', 'Email + in-system pop-up', 'Reviewer'],
  ['Revision required / resubmission', 'Email + in-system pop-up', 'Initiator / Action Owner'],
  ['Review completed', 'Email + in-system pop-up', 'Initiator'],
  ['Approval required', 'Email + in-system pop-up', 'Approver (QA Head)'],
  ['Approval completed', 'Email + in-system pop-up', 'Initiator'],
  ['Task assigned', 'Email + in-system pop-up', 'Action Owner'],
  ['7 / 3 / 1 days before due', 'Reminder email + pop-up (configurable)', 'Action Owner'],
  ['Task incomplete before due date', 'Extension-request prompt: email + pop-up', 'Action Owner, Owner’s Dept Head, Reviewer, QA Head'],
  ['Due date reached', 'Email + pop-up due-date alert', 'Action Owner'],
  ['Task overdue', 'Escalation email + pop-up', 'Action Owner + Department Head + QA'],
  ['Extension requested', 'Email + pop-up; route for review', 'Owner’s Dept Head; notify Action Owner, Reviewer, QA Head'],
  ['Extension reviewed / comments added', 'Email + pop-up; route for approval', 'QA Head; notify Action Owner'],
  ['Extension approved / rejected / returned', 'Email + pop-up with decision and comments', 'Action Owner + Owner’s Dept Head + Reviewer + QA Head'],
  ['Closure submitted', 'Email + in-system pop-up', 'Reviewer / QA'],
  ['Closure rejected', 'Email + in-system pop-up', 'Action Owner'],
  ['Final closure', 'Email + in-system pop-up', 'Relevant stakeholders'],
];
