// Demo data is produced by running the real workflow engine, so every record
// carries a consistent audit trail, approval history and notification history.
import * as E from './engine.js';
import { makeCtx, SETTINGS_DEFAULT } from './ctx.js';
import { userById } from './data/people.js';

export const SCHEMA_VERSION = 2;

// Generic demo master documents (SOP, training, risk assessment, validation)
export const REFS = [
  { id: 'SOP-QA-001', type: 'SOP', title: 'Deviation Management', status: 'Effective', version: '4.0', owner: 'Quality Assurance', date: '2026-02-01' },
  { id: 'SOP-PRD-012', type: 'SOP', title: 'Line Clearance Procedure', status: 'Effective', version: '5.0', owner: 'Production', date: '2026-04-15' },
  { id: 'SOP-QC-007', type: 'SOP', title: 'Operation of HPLC Systems', status: 'Effective', version: '3.0', owner: 'Quality Control', date: '2026-01-20' },
  { id: 'SOP-ENG-004', type: 'SOP', title: 'Preventive Maintenance of Filling Equipment', status: 'Effective', version: '2.0', owner: 'Engineering', date: '2026-03-02' },
  { id: 'TR-26-014', type: 'Training', title: 'Training on SOP-QA-001 v4.0', status: 'Completed', version: '1.0', owner: 'Training', date: '2026-03-10' },
  { id: 'TR-26-031', type: 'Training', title: 'Line clearance refresher', status: 'Scheduled', version: '1.0', owner: 'Training', date: '2026-12-15' },
  { id: 'RA-26-003', type: 'Risk Assessment', title: 'Risk assessment – filling-line sensor failure', status: 'Approved', version: '2.0', owner: 'Quality Assurance', date: '2026-05-20' },
  { id: 'VAL-26-008', type: 'Validation', title: 'IQ/OQ protocol – vision inspection system', status: 'Draft', version: '0.1', owner: 'Validation', date: '2026-11-20' },
];

export function buildSeed(base = new Date()) {
  const counters = { num: {} };
  const settings = { ...SETTINGS_DEFAULT };
  const outbox = [];
  const db = {};
  const put = (r) => { db[r.id] = r; return r; };
  const day = (n, h = 10) => { const d = E.addDays(base, n); d.setUTCHours(h, (Math.abs(n) * 7) % 50, 0, 0); return d > base ? new Date(base.getTime() - 60000 * (3 + (Math.abs(n * 7 + h) % 40))) : d; };
  const fut = (n) => E.isoDate(E.addDays(base, n));
  const mk = (uid, n, h = 10) => makeCtx(userById(uid), { settings, counters, now: day(n, h), outbox, records: Object.values(db) });
  const run = (fn, rec, uid, n, h, ...args) => { const c = mk(uid, n, h); const r = fn(rec, c, ...args); put(r); c.created.forEach(put); return r; };
  const create = (uid, n, type, form) => put(E.createRecord(mk(uid, n, 9), { priority: 'Medium', targetDate: fut(30), related: [], ...form, type }));
  const submit = (r, n) => run(E.submit, r, r.initiatorId, n, 12);
  const act = (r, uid, n, payload, h = 11) => run(E.act, r, uid, n, h, payload);
  const P = (r, key, label) => r.parallel[key].participants.find((p) => p.label === label);
  const assess = (r, key, label, n, payload) => { const p = P(r, key, label); return run(E.assess, r, p.userId, n, 14, key, p.id, payload); };
  const task = (r, uid, n, p) => run(E.addTask, r, uid, n, 11, { priority: 'Medium', verificationReq: 'QA reviews completion remarks and evidence', requiredDocs: '', ...p });
  const work = (r, uid, n, tid, remarks) => run(E.updateTask, r, uid, n, 13, tid, { status: 'In Progress', remarks });
  const evid = (r, uid, n, tid, name) => run(E.addAttachment, r, uid, n, 14, { name, docType: 'Evidence', version: '1.0', taskId: tid });
  const send = (r, uid, n, tid, remarks) => run(E.submitForVerification, r, uid, n, 15, tid, { remarks });
  const verify = (r, uid, n, tid, c = 'Evidence reviewed – accepted.') => run(E.verifyTask, r, uid, n, 11, tid, { decision: 'accept', comment: c });
  const finish = (r, ownerId, n, tid, file, remarks, verifier = 'u_priya') => { r = work(r, ownerId, n - 3, tid, 'Work started.'); r = evid(r, ownerId, n - 1, tid, file); r = send(r, ownerId, n - 1, tid, remarks); return verify(r, verifier, n, tid); };
  const link = (r, uid, n, refId, label) => run(E.addRelated, r, uid, n, 12, { kind: 'ref', refId, label });
  const child = (r, type) => Object.values(db).find((x) => x.parentId === r.id && x.type === type);

  // ============ CAPA-26-001 – standalone CAPA, all actions verified, effectiveness check now due
  let ca1 = create('u_pooja', -112, 'capa', { category: 'Trend', title: 'Recurring HPLC column-pressure failures in QC', description: 'Trend review shows 6 HPLC runs aborted for high column pressure in the last quarter.', priority: 'Medium', targetDate: fut(-20), fields: { scope: 'QC laboratory – HPLC systems', dept: 'Quality Control' } });
  ca1 = submit(ca1, -112);
  ca1 = act(ca1, 'u_meenal', -111, { decision: 'forward', comment: 'Problem statement and scope are clear.' });
  ca1 = act(ca1, 'u_priya', -110, { decision: 'accept', values: { duplicate: 'No duplicate found', classification: 'Minor', risk: 'Medium', owner: 'u_pooja', team: ['u_meenal'] } });
  ca1 = act(ca1, 'u_pooja', -108, { decision: 'submit', values: { reuse: 'No', method: ['5-Why', 'Data review'], category: 'Method', rootCause: 'Mobile-phase filtration step not defined in SOP-QC-007; particulates reach the column.' } });
  ca1 = task(ca1, 'u_pooja', -107, { description: 'Add mobile-phase filtration step to SOP-QC-007', ownerId: 'u_meenal', target: fut(-100), actionType: 'Corrective' });
  ca1 = task(ca1, 'u_pooja', -107, { description: 'Train QC analysts on the revised SOP', ownerId: 'u_pooja', target: fut(-96), actionType: 'Preventive', verifierId: 'u_priya' });
  ca1 = act(ca1, 'u_pooja', -107, { decision: 'submit', values: { effRequired: 'Yes', effCriteria: 'No pressure-related aborted runs for 3 months', effMethod: 'Trend data review', effPeriod: 90, effResponsible: 'u_pooja', raiseCC: 'No' } });
  ca1 = act(ca1, 'u_meenal', -106, { decision: 'forward', comment: 'RCA and plan adequate.' });
  ca1 = act(ca1, 'u_neha', -105, { decision: 'approve', values: { adequacy: ['Root cause adequate', 'Actions address root cause', 'Due dates verified', 'Effectiveness plan adequate'] }, comment: 'Approved.' });
  ca1 = finish(ca1, 'u_meenal', -101, 'T-01', 'SOP-QC-007_v4_draft.pdf', 'SOP revised and made effective.');
  ca1 = finish(ca1, 'u_pooja', -92, 'T-02', 'Training_attendance_HPLC.pdf', 'All 8 analysts trained.');
  ca1 = link(ca1, 'u_pooja', -92, 'SOP-QC-007', 'SOP-QC-007 · Operation of HPLC Systems');

  // ============ DEV-26-001 – CLOSED: full deviation lifecycle incl. parallel investigation + parallel impact assessment and a linked CAPA
  let dv1 = create('u_ananya', -61, 'deviation', { category: 'Unplanned', title: 'Fill-volume sensor failure stopped Filling Line 2 (Batch A-2210)', description: 'The fill-volume sensor on Filling Line 2 failed during Batch A-2210, causing an unplanned stoppage of 40 minutes.', priority: 'High', targetDate: fut(-20), fields: { area: 'Production', occurredOn: `${fut(-61)}T08:30`, detectedOn: `${fut(-61)}T08:40`, product: 'Product A 500 mg tablets', batch: 'A-2210', equipment: 'Filling Line 2', document: 'SOP-ENG-004', containment: 'Line stopped; batch A-2210 quarantined pending QA disposition; supervisor informed.' } });
  dv1 = submit(dv1, -61);
  dv1 = act(dv1, 'u_vikram', -60, { decision: 'forward', comment: 'Facts and immediate action confirmed.' });
  dv1 = act(dv1, 'u_priya', -59, { decision: 'accept', values: { duplicate: 'No duplicate or repeat found', classification: 'Major', investigators: ['u_karan', 'u_nikhil'], impactDepts: ['Production', 'Quality Control', 'Quality Assurance', 'Engineering'], investigationDue: fut(-52), batchImpact: 'Yes' } });
  dv1 = assess(dv1, 'investigation', 'Karan Patel', -57, { decision: 'Investigation submitted', values: { method: ['Records & data review', 'Interviews', '5-Why'], category: 'Machine', rootCause: 'Batch record and line logs show the sensor drifted out of tolerance; no preventive-maintenance interval is defined for fill-volume sensors.' } });
  dv1 = assess(dv1, 'investigation', 'Nikhil Verma', -56, { decision: 'Investigation submitted', values: { method: ['Fishbone', 'Records & data review'], category: 'Machine', rootCause: 'Sensor cable connector corroded; sensor not part of SOP-ENG-004 PM schedule.' } });
  dv1 = assess(dv1, 'impact', 'Production', -55, { decision: 'No impact', values: { areas: ['Product quality / other batches'] }, comment: 'Only A-2210 was on the line.' });
  dv1 = assess(dv1, 'impact', 'Quality Control', -55, { decision: 'Impact with actions', values: { areas: ['Product quality / other batches'] }, actions: [{ description: 'Re-test fill volume of retained samples of A-2210', ownerId: 'u_pooja', target: fut(-45), priority: 'High', actionType: 'Correction' }] });
  dv1 = assess(dv1, 'impact', 'Quality Assurance', -54, { decision: 'No impact', values: { areas: ['Regulatory', 'Data integrity'] } });
  dv1 = assess(dv1, 'impact', 'Engineering', -54, { decision: 'Impact with actions', values: { areas: ['Validation / qualification status'] }, actions: [{ description: 'Replace and calibrate the fill-volume sensor', ownerId: 'u_nikhil', target: fut(-44), priority: 'High', actionType: 'Correction' }] });
  dv1 = act(dv1, 'u_karan', -53, { decision: 'submit', values: { correction: 'Sensor replaced; line re-qualified before restart.', capaDecision: 'Raise CAPA (linked)', raiseCC: 'No' } });
  dv1 = act(dv1, 'u_vikram', -52, { decision: 'forward', comment: 'Investigation report reviewed.' });
  dv1 = act(dv1, 'u_neha', -51, { decision: 'approve', values: { disposition: 'Release', approvalNote: 'Release subject to QC re-test.' }, comment: 'Approved.' });
  let ca2 = child(dv1, 'capa');
  dv1 = finish(dv1, 'u_pooja', -46, 'T-01', 'A-2210_fill_volume_retest.pdf', 'Re-test complete – all results within specification.');
  dv1 = finish(dv1, 'u_nikhil', -44, 'T-02', 'Sensor_calibration_certificate.pdf', 'Sensor replaced and calibrated.');
  dv1 = link(dv1, 'u_priya', -44, 'RA-26-003', 'RA-26-003 · Risk assessment – filling-line sensor failure');

  // ============ CAPA-26-002 (raised from DEV-26-001) – IN PROGRESS with extension history, an overdue action with a pending extension and one pending verification
  ca2 = submit(ca2, -50);
  ca2 = act(ca2, 'u_vikram', -49, { decision: 'forward', comment: 'Agreed.' });
  ca2 = act(ca2, 'u_priya', -48, { decision: 'accept', values: { duplicate: 'No duplicate found', classification: 'Major', risk: 'High', owner: 'u_karan', team: ['u_nikhil', 'u_arjun'] } });
  ca2 = act(ca2, 'u_karan', -46, { decision: 'submit', values: { reuse: 'Yes', method: ['5-Why', 'Fishbone'], category: 'Machine', rootCause: E.prefillFor(ca2, mk('u_karan', -46), E.stageDef(ca2, 'rca')).rootCause } });
  ca2 = task(ca2, 'u_karan', -45, { description: 'Define preventive-maintenance interval for fill-volume sensors', ownerId: 'u_karan', target: fut(-12), priority: 'High', actionType: 'Corrective' });
  ca2 = task(ca2, 'u_karan', -45, { description: 'Add sensors to SOP-ENG-004 and train maintenance staff', ownerId: 'u_nikhil', target: fut(10), actionType: 'Preventive', requiredDocs: 'Revised SOP, training record' });
  ca2 = task(ca2, 'u_karan', -45, { description: 'Collect sensor failure trend data for the last 12 months', ownerId: 'u_arjun', target: fut(-3), actionType: 'Preventive' });
  ca2 = act(ca2, 'u_karan', -45, { decision: 'submit', values: { effRequired: 'Yes', effCriteria: 'No sensor-related stoppage in 3 months', effMethod: 'Recurrence check', effPeriod: 90, effResponsible: 'u_priya', raiseCC: 'No' } });
  ca2 = act(ca2, 'u_vikram', -44, { decision: 'forward', comment: 'RCA and plan agreed.' });
  ca2 = act(ca2, 'u_neha', -43, { decision: 'approve', values: { adequacy: ['Root cause adequate', 'Actions address root cause', 'Due dates verified', 'Effectiveness plan adequate'] }, comment: 'Approved.' });
  ca2 = work(ca2, 'u_karan', -30, 'T-01', 'Drafting the PM interval.');
  ca2 = run(E.requestExtension, ca2, 'u_karan', -14, 10, 'T-01', { reason: 'Vendor manual needed to define sensor PM intervals is delayed.', proposedDate: fut(-2) });
  ca2 = run(E.extensionReview, ca2, 'u_vikram', -14, 15, 'T-01', { decision: 'forward', comment: 'Valid reason. Recommend one extension.' });
  ca2 = run(E.extensionDecision, ca2, 'u_neha', -13, 11, 'T-01', { decision: 'approve', comment: 'Approved until the new target date.' });
  ca2 = work(ca2, 'u_nikhil', -6, 'T-02', 'SOP revision drafted.');
  ca2 = evid(ca2, 'u_nikhil', -2, 'T-02', 'SOP-ENG-004_v3_draft.docx');
  ca2 = send(ca2, 'u_nikhil', -1, 'T-02', 'SOP revised and training scheduled.');
  ca2 = work(ca2, 'u_arjun', -10, 'T-03', 'Collecting data from maintenance logs.');
  ca2 = run(E.requestExtension, ca2, 'u_arjun', -2, 10, 'T-03', { reason: 'Maintenance logs for two quarters are archived off-site.', proposedDate: fut(7) });
  ca2 = run(E.extensionReview, ca2, 'u_vikram', -1, 11, 'T-03', { decision: 'forward', comment: 'Please approve – data retrieval is in progress.' });
  ca2 = link(ca2, 'u_karan', -43, 'SOP-ENG-004', 'SOP-ENG-004 · Preventive Maintenance of Filling Equipment');

  // DEV-26-001 closes once its linked CAPA is approved (closure rule)
  dv1 = act(dv1, 'u_ananya', -42, { decision: 'submit', comment: 'All actions verified.' });
  dv1 = act(dv1, 'u_neha', -41, { decision: 'close', values: { finalClass: 'Major', trend: 'Machine', recurrence: 'First occurrence', closureNote: 'All actions verified; linked CAPA approved and in progress. Closed.' } });

  // ============ CC-26-001 – AT PARALLEL DEPARTMENTAL IMPACT ASSESSMENT (7 departments at once)
  let cc1 = create('u_ananya', -9, 'change', { category: 'Equipment / Facility / Utility', title: 'Replace end-of-life vision cameras on Blister Packing Line 3', description: 'Replace discontinued vision-inspection cameras with a new model including electronic reject reconciliation.', priority: 'High', targetDate: fut(60), fields: { changeType: 'Permanent', proposedClass: 'Major', currentState: 'Cameras are discontinued and give frequent false rejects.', proposedChange: 'Install new cameras and inspection software with electronic reject reconciliation.', justification: 'Eliminates false rejects and obsolescence risk.', affected: ['Equipment', 'Systems', 'Documents'], affectedDetail: 'Blister Packing Line 3; SOP-PRD-012' } });
  cc1 = submit(cc1, -9);
  cc1 = act(cc1, 'u_vikram', -8, { decision: 'forward', comment: 'Endorsed – needed before the next campaign.' });
  cc1 = act(cc1, 'u_priya', -7, { decision: 'accept', values: { checks: ['Complete', 'Justification adequate', 'No duplicate change control'], classification: 'Major', assessDepts: ['Production', 'Engineering', 'Validation', 'Quality Control', 'Packaging', 'EHS', 'Training'], assessmentDue: fut(2) } });
  cc1 = assess(cc1, 'impact', 'Production', -6, { decision: 'Accept with action', values: { impact: ['Documents / SOPs', 'Training'] }, comment: 'Line downtime of 3 days to be planned.', actions: [{ description: 'Update SOP-PRD-012 line-clearance steps for the new cameras', ownerId: 'u_karan', target: fut(40), actionType: 'Implementation' }] });
  cc1 = assess(cc1, 'impact', 'Engineering', -5, { decision: 'Accept with action', values: { impact: ['Validation / qualification'] }, actions: [{ description: 'Install cameras and complete installation checks', ownerId: 'u_nikhil', target: fut(30), actionType: 'Implementation' }, { description: 'Add cameras to the preventive-maintenance plan', ownerId: 'u_nikhil', target: fut(45), actionType: 'Implementation' }] });
  cc1 = assess(cc1, 'impact', 'EHS', -5, { decision: 'Accept without action', values: { impact: ['EHS'] }, comment: 'No EHS impact – low-voltage equipment.' });
  cc1 = assess(cc1, 'impact', 'Validation', -4, { decision: 'Request clarification', values: {}, comment: 'Will the inspection software store reject images electronically (data-integrity scope for CSV)?' });
  cc1 = assess(cc1, 'impact', 'Quality Control', -3, { decision: 'Not acceptable', values: {}, comment: 'No challenge-test set is defined for the new cameras; reject detection capability cannot be confirmed.' });
  cc1 = run(E.addComment, cc1, 'u_priya', -3, 15, { text: 'QC raised a capability concern – QA to resolve after discussion with Engineering.' });
  cc1 = link(cc1, 'u_ananya', -7, 'VAL-26-008', 'VAL-26-008 · IQ/OQ protocol – vision inspection system');

  // ============ CC-26-002 – AT QA RISK ASSESSMENT & FINAL APPROVAL (parallel assessment, regulatory review and consolidation complete)
  let cc2 = create('u_pooja', -20, 'change', { category: 'Test Method', title: 'Revise HPLC assay method mobile-phase pH (Product B)', description: 'Change the mobile-phase buffer pH of the assay method from 3.0 to 2.8.', priority: 'Medium', targetDate: fut(40), fields: { changeType: 'Permanent', proposedClass: 'Minor', currentState: 'Buffer pH 3.0 gives peak tailing.', proposedChange: 'Buffer pH 2.8 with revised system-suitability limits.', justification: 'Improves peak symmetry and robustness.', affected: ['Documents', 'Products'], affectedDetail: 'Product B 10 mg tablets – assay method' } });
  cc2 = submit(cc2, -20);
  cc2 = act(cc2, 'u_meenal', -19, { decision: 'forward', comment: 'Endorsed.' });
  cc2 = act(cc2, 'u_priya', -18, { decision: 'accept', values: { checks: ['Complete', 'Justification adequate', 'No duplicate change control'], classification: 'Minor', assessDepts: ['Quality Control', 'Validation', 'Regulatory Affairs', 'Training'], assessmentDue: fut(-12) } });
  cc2 = assess(cc2, 'impact', 'Quality Control', -17, { decision: 'Accept with action', values: { impact: ['Documents / SOPs'] }, actions: [{ description: 'Revise the assay test method and specification sheet', ownerId: 'u_pooja', target: fut(15), actionType: 'Implementation' }] });
  cc2 = assess(cc2, 'impact', 'Validation', -16, { decision: 'Accept with action', values: { impact: ['Validation / qualification'] }, actions: [{ description: 'Execute partial method validation (robustness, specificity)', ownerId: 'u_deepa', target: fut(10), actionType: 'Implementation' }] });
  cc2 = assess(cc2, 'impact', 'Regulatory Affairs', -16, { decision: 'Accept without action', values: { impact: ['Regulatory filing'] }, comment: 'Covered in regulatory review.' });
  cc2 = assess(cc2, 'impact', 'Training', -15, { decision: 'Accept with action', values: { impact: ['Training'] }, actions: [{ description: 'Train QC analysts on the revised method', ownerId: 'u_pooja', target: fut(20), actionType: 'Training' }] });
  cc2 = act(cc2, 'u_meera', -13, { decision: 'submit', values: { filing: 'Notification', customerApproval: 'Yes', customerOwner: 'u_sonal', raNote: 'Minor analytical change – annual notification. Contract customer approval required per quality agreement.' } });
  cc2 = task(cc2, 'u_pooja', -12, { description: 'Include the change in the annual regulatory notification', ownerId: 'u_sonal', target: fut(35), actionType: 'Regulatory' });
  cc2 = run(E.addAttachment, cc2, 'u_pooja', -11, 12, { name: 'Customer_approval_signed.pdf', docType: 'Customer approval evidence', version: '1.0' });
  cc2 = act(cc2, 'u_pooja', -11, { decision: 'submit', values: { consNote: 'All departmental and regulatory actions consolidated; customer approval attached.' } });
  cc2 = link(cc2, 'u_pooja', -11, 'SOP-QC-007', 'SOP-QC-007 · Operation of HPLC Systems');

  // ============ CC (temporary ID) – RETURNED FOR REVISION by the Department Head before QA screening
  let cc3 = create('u_ananya', -4, 'change', { category: 'SOP', title: 'Temporary change: manual line-clearance checklist on Line 1', description: 'Use a paper checklist for 30 days while the electronic checklist is upgraded.', priority: 'Low', targetDate: fut(30), fields: { changeType: 'Temporary', proposedClass: 'Minor', validTo: fut(10), currentState: 'Electronic line-clearance checklist.', proposedChange: 'Paper checklist (controlled form) for 30 days.', justification: 'Electronic system upgrade.', affected: ['Documents'] } });
  cc3 = submit(cc3, -4);
  cc3 = act(cc3, 'u_vikram', -3, { decision: 'return', comment: 'Attach the controlled form and state how the records will be reconciled after the upgrade.' });

  // ============ DEV-26-002 – UNDER DEPARTMENT HEAD REVIEW
  let dv2 = create('u_ananya', -1, 'deviation', { category: 'Unplanned', title: 'Temperature excursion in packaging hall during the weekend', description: 'The packaging hall reached 27 °C for 3 hours (limit 25 °C) during the weekend.', priority: 'Medium', targetDate: fut(20), fields: { area: 'Packaging', occurredOn: `${fut(-2)}T22:00`, detectedOn: `${fut(-1)}T07:30`, product: 'Not applicable', equipment: 'HVAC AHU-07', containment: 'HVAC reset; no product was exposed.' } });
  dv2 = submit(dv2, -1);

  // ============ DEV-26-003 – CRITICAL, batch on HOLD, at PARALLEL IMPACT ASSESSMENT
  let dv3 = create('u_pooja', -8, 'deviation', { category: 'Unplanned', title: 'Out-of-specification dissolution result – Product B batch B-0915', description: 'Dissolution at 30 min below specification for 2 of 6 units on the release test.', priority: 'Critical', targetDate: fut(22), fields: { area: 'Quality Control', occurredOn: `${fut(-8)}T09:00`, detectedOn: `${fut(-8)}T11:00`, product: 'Product B 10 mg tablets', batch: 'B-0915', equipment: 'Compression Machine CM-04', document: 'SOP-QC-007', containment: 'Batch B-0915 placed on hold; adjacent batches reviewed.' } });
  dv3 = submit(dv3, -8);
  dv3 = act(dv3, 'u_meenal', -8, { decision: 'forward', comment: 'Confirmed; OOS investigation phase 1 found no lab error.' });
  dv3 = act(dv3, 'u_priya', -7, { decision: 'accept', values: { duplicate: 'No duplicate or repeat found', classification: 'Critical', investigators: ['u_meenal', 'u_karan'], impactDepts: ['Production', 'Quality Control', 'Quality Assurance', 'Warehouse', 'Regulatory Affairs'], investigationDue: fut(-1), batchImpact: 'Yes' } });
  dv3 = assess(dv3, 'investigation', 'Meenal Shah', -5, { decision: 'Investigation submitted', values: { method: ['Linked OOS / lab investigation', 'Records & data review'], category: 'Material', rootCause: 'Phase 2 OOS: granule hardness above range; binder lot from a new source.' } });
  dv3 = assess(dv3, 'investigation', 'Karan Patel', -4, { decision: 'Investigation submitted', values: { method: ['5-Why', 'Records & data review'], category: 'Material', rootCause: 'Compression force raised to compensate for granule flow; new binder lot not trialled.' } });
  dv3 = assess(dv3, 'impact', 'Quality Control', -3, { decision: 'Impact with actions', values: { areas: ['Product quality / other batches'] }, actions: [{ description: 'Test dissolution of the 2 other batches made with the same binder lot', ownerId: 'u_pooja', target: fut(5), priority: 'High', actionType: 'Correction' }] });
  dv3 = assess(dv3, 'impact', 'Quality Assurance', -2, { decision: 'No impact', values: { areas: ['Data integrity'] } });
  dv3 = assess(dv3, 'impact', 'Regulatory Affairs', -2, { decision: 'Request clarification', values: {}, comment: 'Has any batch made with this binder lot been released to a regulated market?' });

  // ============ CMP-26-001 – Complaint (restricted) at PARALLEL INVESTIGATION by departments
  let cm1 = create('u_pooja', -6, 'complaint', { category: 'Packaging / label', title: 'Carton received without patient information leaflet', description: 'Hospital pharmacy reported one carton without the patient information leaflet.', priority: 'High', targetDate: fut(24), fields: { source: 'Hospital / pharmacy', complainant: 'Customer A – hospital pharmacy', product: 'Product A 500 mg tablets', batch: 'A-8841', expiry: fut(600), quantity: '1 carton', receivedOn: fut(-6), sample: 'Yes', adverseEvent: 'No' } });
  cm1 = submit(cm1, -6);
  cm1 = run(E.acknowledge, cm1, 'u_pooja', -6, 15, { channel: 'Email' });
  cm1 = act(cm1, 'u_meenal', -5, { decision: 'forward', comment: 'Complaint details complete.' });
  cm1 = act(cm1, 'u_priya', -5, { decision: 'accept', values: { repeat: 'No repeat found', classification: 'Major', healthHazard: 'Low', investigators: ['u_farhan'], invDepts: ['Packaging', 'Production', 'Quality Control'], investigationDue: fut(4), immediate: 'None' } });
  cm1 = assess(cm1, 'investigation', 'Production', -3, { decision: 'Findings submitted', values: { checks: ['Batch record review'], findings: 'Batch record complete; leaflet reconciliation within limits.' } });

  // ============ CMP-26-002 – Complaint approved, at RESPONSE TO COMPLAINANT
  let cm2 = create('u_pooja', -30, 'complaint', { category: 'Quality defect', title: 'Tablet discolouration reported by distributor', description: 'Distributor reported slight discolouration on tablets of batch B-0702.', priority: 'Medium', targetDate: fut(-2), fields: { source: 'Distributor', complainant: 'Distributor B', product: 'Product B 10 mg tablets', batch: 'B-0702', receivedOn: fut(-31), sample: 'Yes', adverseEvent: 'No' } });
  cm2 = submit(cm2, -30);
  cm2 = run(E.acknowledge, cm2, 'u_pooja', -30, 15, { channel: 'Email' });
  cm2 = act(cm2, 'u_meenal', -29, { decision: 'forward' });
  cm2 = act(cm2, 'u_priya', -28, { decision: 'accept', values: { repeat: 'No repeat found', classification: 'Minor', healthHazard: 'No health hazard', investigators: ['u_meenal'], invDepts: ['Quality Control', 'Warehouse'], investigationDue: fut(-18), immediate: 'None' } });
  cm2 = assess(cm2, 'investigation', 'Quality Control', -22, { decision: 'Findings submitted', values: { checks: ['Retention-sample testing', 'Returned-sample testing'], findings: 'Retained and returned samples comply; discolouration is surface oxidation of the coating after storage above 30 °C.' } });
  cm2 = assess(cm2, 'investigation', 'Warehouse', -21, { decision: 'Findings submitted', values: { checks: ['Related deviations / OOS / changes / complaints'], findings: 'Distributor storage temperature log shows excursions to 34 °C.' } });
  cm2 = act(cm2, 'u_meenal', -19, { decision: 'submit', values: { rootCause: 'Storage at the distributor above labelled conditions.', otherBatches: 'No', marketAction: 'No action', regNotify: 'No', rationale: 'Product complies; cosmetic effect caused by storage conditions outside our control.', followUp: 'No – justification recorded' } });
  cm2 = act(cm2, 'u_meenal', -18, { decision: 'forward', comment: 'Report reviewed.' });
  cm2 = task(cm2, 'u_neha', -17, { description: 'Send storage-condition reminder to all distributors', ownerId: 'u_rahul', target: fut(5), actionType: 'Preventive' });
  cm2 = act(cm2, 'u_neha', -17, { decision: 'approve', values: { conclusion: 'Not confirmed', draftResponse: 'Dear Distributor B, our investigation found the product complies with specification. The discolouration is linked to storage above the labelled temperature; please review your storage conditions.' } });

  // ============ AUD-26-001 – Supplier audit at AUDITEE RESPONSE (observation owners responding)
  let au1 = create('u_priya', -20, 'audit', { category: 'Supplier', title: 'Supplier audit – packaging-film supplier (Supplier X)', description: 'On-site audit of the primary packaging-film supplier.', priority: 'Medium', targetDate: fut(40), fields: { auditeeDept: 'Warehouse', vendor: 'Supplier X – packaging film', scope: 'Quality system, change control, incoming inspection, calibration', leadAuditor: 'u_priya', team: 'Priya Nair, Rahul Gupta', plannedStart: fut(-12), plannedEnd: fut(-11), unplanned: 'No' } });
  au1 = submit(au1, -20);
  au1 = act(au1, 'u_neha', -19, { decision: 'forward', comment: 'Plan approved.' });
  au1 = act(au1, 'u_suresh', -18, { decision: 'submit', values: { coordinator: 'u_rahul', ackNote: 'Supplier confirmed the dates.' } });
  au1 = run(E.addObservation, au1, 'u_priya', -12, 15, { description: 'Calibration records for two film-thickness gauges were overdue.', area: 'QC laboratory', clause: 'Calibration', evidence: 'Gauge log GT-02, GT-05', cls: 'Major' });
  au1 = run(E.addObservation, au1, 'u_priya', -12, 16, { description: 'Supplier change-notification procedure does not define notification timelines.', area: 'Quality system', clause: 'Change control', evidence: 'Supplier procedure QP-11', cls: 'Minor' });
  au1 = run(E.addObservation, au1, 'u_priya', -11, 11, { description: 'Incoming resin lots released before the CoA review was signed.', area: 'Incoming inspection', clause: 'Material release', evidence: 'Lot records R-552, R-560', cls: 'Major' });
  au1 = act(au1, 'u_priya', -11, { decision: 'submit', values: { checklist: 'Yes', meetings: 'Yes' } }, 17);
  au1 = act(au1, 'u_neha', -9, { decision: 'forward', comment: 'Report approved and issued.' });
  au1 = run(E.assignObservation, au1, 'u_suresh', -8, 10, 'OBS-01', 'u_nikhil');
  au1 = run(E.assignObservation, au1, 'u_suresh', -8, 10, 'OBS-02', 'u_rahul');
  au1 = run(E.respondObservation, au1, 'u_nikhil', -4, 11, 'OBS-01', { rootCause: 'Supplier calibration schedule not linked to their maintenance system.', correction: 'Both gauges calibrated; certificates received.', capaProposal: 'Supplier to link calibration schedule to the maintenance system; verify at the next audit.', due: fut(30) });

  // ============ AUD-26-002 – Internal audit in IMPLEMENTATION: extension waiting for the Dept Head, one action pending verification, one observation → linked CAPA
  let au2 = create('u_priya', -40, 'audit', { category: 'Internal', title: 'Internal audit – Production (GMP self-inspection)', description: 'Scheduled internal GMP audit of the Production department.', priority: 'Medium', targetDate: fut(30), fields: { auditeeDept: 'Production', scope: 'Line clearance, batch documentation, cleaning', leadAuditor: 'u_priya', team: 'Priya Nair', plannedStart: fut(-34), plannedEnd: fut(-34), unplanned: 'No' } });
  au2 = submit(au2, -40);
  au2 = act(au2, 'u_neha', -39, { decision: 'forward', comment: 'Approved as per annual plan.' });
  au2 = act(au2, 'u_vikram', -38, { decision: 'submit', values: { coordinator: 'u_arjun' } });
  au2 = run(E.addObservation, au2, 'u_priya', -34, 12, { description: 'Line-clearance records for two batches missing the second signature.', area: 'Packaging Line 1', clause: 'Line clearance', evidence: 'Batch records A-2190, A-2195', cls: 'Major' });
  au2 = run(E.addObservation, au2, 'u_priya', -34, 13, { description: 'Cleaning-status labels not updated on two idle machines.', area: 'Compression area', clause: 'Equipment status', evidence: 'Photos', cls: 'Minor' });
  au2 = run(E.addObservation, au2, 'u_priya', -34, 14, { description: 'Repeated gaps in batch-record review before QA release.', area: 'Batch documentation', clause: 'Documentation', evidence: '5 of 20 records reviewed', cls: 'Major' });
  au2 = act(au2, 'u_priya', -34, { decision: 'submit', values: { checklist: 'Yes', meetings: 'Yes' } }, 16);
  au2 = act(au2, 'u_neha', -33, { decision: 'forward', comment: 'Report issued.' });
  ['OBS-01', 'OBS-03'].forEach((o) => { au2 = run(E.assignObservation, au2, 'u_vikram', -32, 10, o, 'u_karan'); });
  au2 = run(E.assignObservation, au2, 'u_vikram', -32, 10, 'OBS-02', 'u_arjun');
  au2 = run(E.respondObservation, au2, 'u_karan', -28, 11, 'OBS-01', { rootCause: 'Second checker often unavailable on night shift.', correction: 'Records completed and reviewed.', capaProposal: 'Revise SOP-PRD-012 so the shift supervisor can act as second checker.', due: fut(5) });
  au2 = run(E.respondObservation, au2, 'u_arjun', -28, 12, 'OBS-02', { rootCause: 'Status labels not part of the shift hand-over.', correction: 'Labels updated.', capaProposal: 'Add status labels to the hand-over checklist.', due: fut(-2) });
  au2 = run(E.respondObservation, au2, 'u_karan', -27, 11, 'OBS-03', { rootCause: 'Review workload not planned.', correction: 'Backlog reviewed.', capaProposal: 'Raise CAPA for batch-record review planning.', due: fut(45) });
  ['OBS-01', 'OBS-02', 'OBS-03'].forEach((o) => { au2 = run(E.reviewObservation, au2, 'u_priya', -26, 11, o, { decision: 'accept', comment: 'Adequate.' }); });
  au2 = act(au2, 'u_priya', -26, { decision: 'accept', comment: 'Responses accepted.' });
  au2 = run(E.setObsOutcome, au2, 'u_priya', -25, 10, 'OBS-01', { outcome: 'Direct action', actionOwner: 'u_karan', actionDue: fut(5) });
  au2 = run(E.setObsOutcome, au2, 'u_priya', -25, 10, 'OBS-02', { outcome: 'Direct action', actionOwner: 'u_arjun', actionDue: fut(-2) });
  au2 = run(E.setObsOutcome, au2, 'u_priya', -25, 10, 'OBS-03', { outcome: 'Linked CAPA' });
  au2 = act(au2, 'u_priya', -25, { decision: 'submit' }, 11);
  au2 = work(au2, 'u_karan', -10, 'T-01', 'Drafting the SOP revision.');
  au2 = run(E.requestExtension, au2, 'u_karan', -1, 9, 'T-01', { reason: 'SOP revision needs Training department review before issue.', proposedDate: fut(19) });
  au2 = work(au2, 'u_arjun', -12, 'T-02', 'Checklist being revised.');
  au2 = evid(au2, 'u_arjun', -3, 'T-02', 'Shift_handover_checklist_v2.pdf');
  au2 = send(au2, 'u_arjun', -3, 'T-02', 'Status labels added to the hand-over checklist.');

  // ============ QMS-26-001 – configurable event (common workflow) – DRAFT
  let ot = create('u_ananya', 0, 'other', { category: 'Self-inspection', title: 'Quarterly self-inspection of the Production warehouse area', description: 'Self-inspection follow-up items for the production staging area.', priority: 'Low', targetDate: fut(60), fields: { eventDetail: 'Staging area labelling and segregation.' } });

  void [ca1, ca2, dv1, cc1, cc2, cc3, dv2, dv3, cm1, cm2, au1, au2, ot];
  // run the scheduler once so reminders / escalations exist for seeded items
  const sctx = mk('u_rohit', 0, 10);
  const records = Object.values(db).map((r) => E.schedule(r, sctx)).sort((a, b) => (a.history.slice(-1)[0].at < b.history.slice(-1)[0].at ? 1 : -1));
  // seeded notifications are history: no pop-up storm; only recent ones stay unread
  outbox.forEach((n) => { n.popupShown = true; n.read = (base - new Date(n.at)) > 2 * 86400000; });
  return { schema: SCHEMA_VERSION, counters, settings, refs: REFS, records, notifications: outbox.slice().reverse(), admin: [{ id: 'ad-1', at: day(-120).toISOString(), actor: 'Rohit Sinha', action: 'Demo data initialised', detail: 'System baseline created.' }], demoOffset: 0, seededAt: base.toISOString() };
}
