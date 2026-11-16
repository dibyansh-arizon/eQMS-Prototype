// Demo data is produced by running the real engine, so every record carries a
// consistent audit trail, approval history and notification history.
import * as E from './engine.js';
import { makeCtx, SETTINGS_DEFAULT } from './ctx.js';
import { userById } from './data/people.js';

export const SCHEMA_VERSION = 1;

export const REFS = [
  { id: 'SOP-QA-021', type: 'SOP', title: 'Deviation Management', status: 'Effective', version: '4.0', owner: 'Quality Assurance', date: '2026-02-01' },
  { id: 'SOP-MFG-012', type: 'SOP', title: 'Line Clearance Procedure', status: 'Effective', version: '5.0', owner: 'Manufacturing', date: '2026-04-15' },
  { id: 'TR-26-125', type: 'Training', title: 'Training on SOP-QA-021 v4.0', status: 'Completed', version: '1.0', owner: 'Quality Assurance', date: '2026-03-10' },
  { id: 'TR-26-131', type: 'Training', title: 'Aseptic gowning refresher', status: 'Scheduled', version: '1.0', owner: 'Manufacturing', date: '2026-12-05' },
  { id: 'RA-26-014', type: 'Risk Assessment', title: 'Risk assessment – filling line sensor failure', status: 'Approved', version: '2.0', owner: 'Quality Assurance', date: '2026-05-20' },
  { id: 'EC-26-010', type: 'Effectiveness Check', title: 'Effectiveness check – sensor calibration CAPA', status: 'In Progress', version: '1.0', owner: 'Quality Assurance', date: '2026-10-30' },
];

export function buildSeed(base = new Date()) {
  const counters = { num: {} };
  const settings = { ...SETTINGS_DEFAULT };
  const outbox = [];
  const day = (n, h = 10) => { const d = E.addDays(base, n); d.setUTCHours(h, (Math.abs(n) * 7) % 50, 0, 0); return d > base ? new Date(base.getTime() - 60000 * (3 + (Math.abs(n * 7 + h) % 40))) : d; };
  const mk = (uid, n, h) => makeCtx(userById(uid), { settings, counters, now: day(n, h), outbox });
  const fut = (n) => E.isoDate(E.addDays(base, n));
  const recs = [];

  const make = (uid, d, type, o) => {
    const r = E.createRecord(mk(uid, d, 9), { type, category: o.category, title: o.title, description: o.description, priority: o.priority || 'Medium', targetDate: o.targetDate || fut(30), fields: o.fields || {}, related: [] });
    return r;
  };
  const task = (r, uid, d, p) => E.addTask(r, mk(uid, d, 11), { priority: 'Medium', verificationReq: 'QA reviews completion remarks and evidence', requiredDocs: '', verifierId: 'u_priya', ...p });
  const link = (r, uid, d, refId, label, kind = 'ref') => E.addRelated(r, mk(uid, d, 12), { kind, refId, label });
  const evid = (r, uid, d, tid, name) => E.addAttachment(r, mk(uid, d, 14), { name, docType: 'Evidence', version: '1.0', taskId: tid });
  const run = (r, uid, d, tid, status, remarks) => E.updateTask(r, mk(uid, d, 13), tid, { status, remarks });
  const send = (r, uid, d, tid, remarks) => E.submitForVerification(r, mk(uid, d, 15), tid, { remarks });
  const accept = (r, d, tid, c = 'Evidence reviewed – accepted.') => E.verifyTask(r, mk('u_priya', d, 11), tid, { decision: 'accept', comment: c });
  const reviewOk = (r, headId, d, c = 'Reviewed. Recommended for formal approval.') => E.reviewDecision(r, mk(headId, d, 10), { decision: 'recommend', comment: c });
  const approve = (r, d, c = 'Approved.') => E.approvalDecision(r, mk('u_neha', d, 11), { decision: 'approve', comment: c });

  // 1. DV-26-001 Deviation – CLOSED (full lifecycle, with linked CAPA/CC/SOP added later)
  let dv1 = make('u_ananya', -45, 'deviation', { category: 'Major', title: 'Filling machine sensor failure caused line stoppage (Batch B-2210)', description: 'The fill-volume sensor on Filling Line 2 failed during Batch B-2210, causing an unplanned stoppage of 40 minutes.', priority: 'High', targetDate: fut(-20), fields: { occurredOn: fut(-46), area: 'Filling Line 2', batch: 'B-2210', containment: 'Line stopped; batch quarantined pending QA disposition.' } });
  dv1 = task(dv1, 'u_ananya', -45, { description: 'Quarantine and re-test the affected batch B-2210', ownerId: 'u_karan', target: fut(-33), priority: 'High', requiredDocs: 'Re-test report' });
  dv1 = task(dv1, 'u_ananya', -45, { description: 'Replace and calibrate the fill-volume sensor', ownerId: 'u_nikhil', target: fut(-28), requiredDocs: 'Calibration certificate' });
  dv1 = E.submit(dv1, mk('u_ananya', -45, 12)); dv1 = reviewOk(dv1, 'u_vikram', -44); dv1 = approve(dv1, -43);
  dv1 = run(dv1, 'u_karan', -42, 'T-01', 'In Progress', 'Batch quarantined; re-test started.'); dv1 = evid(dv1, 'u_karan', -36, 'T-01', 'B-2210_retest_report.pdf'); dv1 = send(dv1, 'u_karan', -35, 'T-01', 'Re-test complete – results within specification.'); dv1 = accept(dv1, -34, 'T-01');
  dv1 = run(dv1, 'u_nikhil', -40, 'T-02', 'In Progress', 'Spare sensor ordered.'); dv1 = evid(dv1, 'u_nikhil', -30, 'T-02', 'Sensor_calibration_cert.pdf'); dv1 = send(dv1, 'u_nikhil', -29, 'T-02', 'Sensor replaced and calibrated.'); dv1 = accept(dv1, -28, 'T-02');
  dv1 = E.submitClosure(dv1, mk('u_ananya', -27, 10), { comment: 'All actions verified.' });
  dv1 = E.finalClosure(dv1, mk('u_neha', -26, 11), { decision: 'close', comment: 'Verified completion of all actions and documentation. Closed.' });
  recs.push(dv1);

  // 2. CAPA-26-001 – IN PROGRESS: reminders, an approved extension (history), an overdue task with a pending extension, one pending verification
  let capa = make('u_ananya', -22, 'capa', { category: 'Corrective & Preventive', title: 'Prevent recurrence of filling-line sensor failures', description: 'CAPA raised from DV-26-001 to prevent recurrence of fill-volume sensor failures.', priority: 'High', targetDate: fut(25), fields: { source: 'Deviation', rootCause: 'No preventive-maintenance schedule for fill-volume sensors.', effCheck: 'Required' } });
  capa = task(capa, 'u_ananya', -22, { description: 'Define preventive-maintenance plan for fill-volume sensors', ownerId: 'u_karan', target: fut(-6), priority: 'High' });
  capa = task(capa, 'u_ananya', -22, { description: 'Update calibration SOP and train maintenance staff', ownerId: 'u_nikhil', target: fut(10), requiredDocs: 'Revised SOP, training record' });
  capa = task(capa, 'u_ananya', -22, { description: 'Collect sensor failure trend data for the last 12 months', ownerId: 'u_arjun', target: fut(-3), priority: 'Medium' });
  capa = task(capa, 'u_ananya', -22, { description: 'Perform effectiveness check after 60 days', ownerId: 'u_sonal', target: fut(40), verificationReq: 'QA verifies the effectiveness-check report' });
  capa = E.submit(capa, mk('u_ananya', -21, 12)); capa = reviewOk(capa, 'u_vikram', -20); capa = approve(capa, -19);
  capa = run(capa, 'u_karan', -15, 'T-01', 'In Progress', 'Drafting the PM plan.');
  capa = E.requestExtension(capa, mk('u_karan', -9, 10), 'T-01', { reason: 'Vendor manual needed to define sensor PM intervals is delayed.', proposedDate: fut(4) });
  capa = E.extensionReview(capa, mk('u_vikram', -9, 15), 'T-01', { decision: 'forward', comment: 'Valid reason. Recommend one extension.' });
  capa = E.extensionDecision(capa, mk('u_neha', -8, 11), 'T-01', { decision: 'approve', comment: 'Approved until the new target date.' });
  capa = run(capa, 'u_nikhil', -6, 'T-02', 'In Progress', 'SOP revision drafted.'); capa = evid(capa, 'u_nikhil', -2, 'T-02', 'Calibration_SOP_draft_v2.docx'); capa = send(capa, 'u_nikhil', -1, 'T-02', 'SOP revised and training scheduled.');
  capa = run(capa, 'u_arjun', -10, 'T-03', 'In Progress', 'Collecting data from maintenance logs.');
  capa = E.requestExtension(capa, mk('u_arjun', -2, 10), 'T-03', { reason: 'Maintenance logs for two quarters are archived off-site.', proposedDate: fut(7) });
  capa = E.extensionReview(capa, mk('u_vikram', -1, 11), 'T-03', { decision: 'forward', comment: 'Please approve – data retrieval is in progress.' });
  capa = link(capa, 'u_ananya', -22, 'SOP-QA-021', 'SOP-QA-021 · Deviation Management'); capa = link(capa, 'u_ananya', -22, 'TR-26-125', 'TR-26-125 · Training on SOP-QA-021 v4.0'); capa = link(capa, 'u_ananya', -22, 'EC-26-010', 'EC-26-010 · Effectiveness check – sensor calibration CAPA');
  capa = E.addRelated(capa, mk('u_ananya', -22, 12), { kind: 'qms', refId: dv1.id, label: `${dv1.number} · ${dv1.title}` });
  dv1 = E.addRelated(dv1, mk('u_priya', -22, 12), { kind: 'qms', refId: capa.id, label: `${capa.number} · ${capa.title}` });
  dv1 = E.addRelated(dv1, mk('u_priya', -22, 12), { kind: 'ref', refId: 'SOP-QA-021', label: 'SOP-QA-021 · Deviation Management' });
  dv1 = E.addRelated(dv1, mk('u_priya', -22, 12), { kind: 'ref', refId: 'RA-26-014', label: 'RA-26-014 · Risk assessment – filling line sensor failure' });
  recs.push(capa);

  // 3. CC-26-001 – APPROVED, no actions yet (initiator must create and assign actions)
  let cc1 = make('u_ananya', -7, 'change', { category: 'Equipment/Facility/Utility', title: 'Replace end-of-life vision cameras on Packaging Line 3', description: 'Replace discontinued vision inspection cameras on Packaging Line 3.', priority: 'High', targetDate: fut(45), fields: { currentDoc: 'EQ-PKG-003', proposedDoc: 'EQ-PKG-003A', currentState: 'Cameras are discontinued and give frequent false rejects.', proposedChange: 'Install new cameras with electronic batch reconciliation.', justification: 'Eliminates false rejects and obsolescence risk.' } });
  cc1 = E.submit(cc1, mk('u_ananya', -7, 12)); cc1 = reviewOk(cc1, 'u_vikram', -6); cc1 = approve(cc1, -4, 'Approved. Create IQ/OQ and training actions.');
  cc1 = link(cc1, 'u_ananya', -4, 'SOP-MFG-012', 'SOP-MFG-012 · Line Clearance Procedure');
  recs.push(cc1);

  // 4. DV-26-002 – UNDER REVIEW (Vikram Rao's task)
  let dv2 = make('u_ananya', -1, 'deviation', { category: 'Minor', title: 'Temperature excursion in packaging area during weekend', description: 'The packaging area temperature reached 27°C for 3 hours (limit 25°C) during the weekend.', priority: 'Medium', targetDate: fut(20), fields: { occurredOn: fut(-3), area: 'Packaging Area 1', batch: 'None in process', containment: 'HVAC reset; no product exposed.' } });
  dv2 = task(dv2, 'u_ananya', -1, { description: 'Investigate HVAC alarm log and root cause', ownerId: 'u_nikhil', target: fut(12) });
  dv2 = E.submit(dv2, mk('u_ananya', -1, 14));
  recs.push(dv2);

  // 5. CMP-26-001 Complaint – PENDING APPROVAL (restricted record)
  let cm1 = make('u_pooja', -3, 'complaint', { category: 'Packaging / labelling', title: 'Customer reports blister pack with missing leaflet', description: 'Customer reported one carton of Metformin 500 mg without a patient information leaflet.', priority: 'High', targetDate: fut(15), fields: { customer: 'Veridian Therapeutics', product: 'Metformin HCl 500 mg', batch: 'M-8841', source: 'Customer', receivedOn: fut(-4) } });
  cm1 = task(cm1, 'u_pooja', -3, { description: 'Investigate packaging records for Batch M-8841', ownerId: 'u_karan', target: fut(8), priority: 'High', requiredDocs: 'Packaging BMR review' });
  cm1 = E.submit(cm1, mk('u_pooja', -3, 12)); cm1 = reviewOk(cm1, 'u_meenal', -2, 'Complaint is valid; recommend formal approval and investigation.');
  recs.push(cm1);

  // 6. CC-26-002 – RETURNED FOR REVISION (reviewer comments retained)
  let cc2 = make('u_pooja', -4, 'change', { category: 'Test Method', title: 'Revise HPLC assay method TM-021 mobile phase', description: 'Change the mobile phase buffer pH of the assay method.', priority: 'Medium', targetDate: fut(35), fields: { currentDoc: 'TM-021 v03', proposedDoc: 'TM-021 v04', currentState: 'Buffer pH 3.0.', proposedChange: 'Buffer pH 2.8.', justification: '' } });
  cc2.fields.justification = 'Improves peak symmetry.'; cc2 = E.submit(cc2, mk('u_pooja', -4, 12));
  cc2 = E.reviewDecision(cc2, mk('u_meenal', -2, 10), { decision: 'return', comment: 'Please attach the robustness study data and state the validation approach.' });
  recs.push(cc2);

  // 7. AUD-26-001 Audit – IN PROGRESS: extension waiting for the Owner's Department Head, one pending verification, one verified
  let au = make('u_pooja', -26, 'audit', { category: 'Supplier audit', title: 'Supplier audit – AlphaFoil Ltd (packaging film)', description: 'On-site supplier audit of the packaging film supplier.', priority: 'Medium', targetDate: fut(30), fields: { auditDate: fut(-30), auditee: 'AlphaFoil Ltd, Pune', scope: 'Quality system, change control, incoming inspection' } });
  au = task(au, 'u_pooja', -26, { description: 'Close audit observation 1 – calibration records gap', ownerId: 'u_nikhil', target: fut(6), priority: 'High' });
  au = task(au, 'u_pooja', -26, { description: 'Update approved vendor list with audit outcome', ownerId: 'u_karan', target: fut(12) });
  au = task(au, 'u_pooja', -26, { description: 'Issue audit report to supplier', ownerId: 'u_sonal', target: fut(-5), requiredDocs: 'Audit report' });
  au = E.submit(au, mk('u_pooja', -25, 12)); au = reviewOk(au, 'u_meenal', -24); au = approve(au, -23);
  au = run(au, 'u_nikhil', -10, 'T-01', 'In Progress', 'Collecting calibration certificates from supplier.');
  au = E.requestExtension(au, mk('u_nikhil', -1, 9), 'T-01', { reason: 'Supplier needs two more weeks to provide calibration certificates.', proposedDate: fut(20) });
  au = run(au, 'u_karan', -12, 'T-02', 'In Progress', 'Vendor list update in progress.'); au = evid(au, 'u_karan', -2, 'T-02', 'AVL_update_AlphaFoil.xlsx'); au = send(au, 'u_karan', -1, 'T-02', 'Approved vendor list updated.');
  au = run(au, 'u_sonal', -12, 'T-03', 'In Progress', 'Report in preparation.'); au = evid(au, 'u_sonal', -8, 'T-03', 'AlphaFoil_audit_report.pdf'); au = send(au, 'u_sonal', -7, 'T-03', 'Audit report issued.'); au = accept(au, -6, 'T-03');
  recs.push(au);

  // 8. DV-26-003 – FINAL QA REVIEW (QA Head closes)
  let dv3 = make('u_ananya', -30, 'deviation', { category: 'Minor', title: 'Incorrect label printed for Batch B-2188 (reprint)', description: 'Wrong expiry date printed on 120 labels; detected at line clearance.', priority: 'Medium', targetDate: fut(-5), fields: { occurredOn: fut(-31), area: 'Labelling', batch: 'B-2188', containment: 'Labels segregated and destroyed.' } });
  dv3 = task(dv3, 'u_ananya', -30, { description: 'Reconcile and destroy the incorrect labels', ownerId: 'u_karan', target: fut(-18) });
  dv3 = E.submit(dv3, mk('u_ananya', -30, 12)); dv3 = reviewOk(dv3, 'u_vikram', -29); dv3 = approve(dv3, -28);
  dv3 = run(dv3, 'u_karan', -26, 'T-01', 'In Progress', 'Labels reconciled.'); dv3 = evid(dv3, 'u_karan', -20, 'T-01', 'Label_reconciliation.pdf'); dv3 = send(dv3, 'u_karan', -19, 'T-01', 'Labels destroyed and reconciled.'); dv3 = accept(dv3, -18, 'T-01');
  dv3 = E.submitClosure(dv3, mk('u_ananya', -2, 10), { comment: 'Action verified. Please close.' });
  recs.push(dv3);

  // 9. QMS-26-001 Other – DRAFT
  let ot = make('u_ananya', 0, 'other', { category: 'Management review', title: 'Quarterly management-review follow-up items', description: 'Collect follow-up items from the Q3 management review.', priority: 'Low', targetDate: fut(60), fields: { eventDetail: 'Follow-up of Q3 management review.' } });
  recs.push(ot);

  // 10. CMP-26-002 Complaint – VERIFIED (initiator submits for final QA closure)
  let cm2 = make('u_pooja', -28, 'complaint', { category: 'Product quality', title: 'Tablet discolouration reported by distributor', description: 'Distributor reported slight discolouration on tablets from Batch M-8702.', priority: 'Medium', targetDate: fut(-4), fields: { customer: 'MediSure Distributors', product: 'Atorvastatin 10 mg', batch: 'M-8702', source: 'Distributor', receivedOn: fut(-29) } });
  cm2 = task(cm2, 'u_pooja', -28, { description: 'Test retained samples of Batch M-8702', ownerId: 'u_meenal', target: fut(-12), requiredDocs: 'Test report' });
  cm2 = E.submit(cm2, mk('u_pooja', -28, 12)); cm2 = reviewOk(cm2, 'u_meenal', -27); cm2 = approve(cm2, -26);
  cm2 = run(cm2, 'u_meenal', -24, 'T-01', 'In Progress', 'Samples under test.'); cm2 = evid(cm2, 'u_meenal', -14, 'T-01', 'M-8702_retained_sample_test.pdf'); cm2 = send(cm2, 'u_meenal', -13, 'T-01', 'Retained samples comply.'); cm2 = accept(cm2, -12, 'T-01');
  recs.push(cm2);

  // run the scheduler once so reminders / escalations exist for the seeded tasks
  const recs2 = recs.map((r) => E.schedule(r, mk('u_rohit', 0, 10)));
  recs2[0] = dv1; // dv1 carries the CAPA link added after its closure
  // seeded notifications are history: no pop-up storm; only recent ones stay unread
  outbox.forEach((n) => { n.popupShown = true; n.read = (base - new Date(n.at)) > 2 * 86400000; });
  const order = [8, 3, 4, 5, 2, 6, 7, 9, 1, 0].map((i) => i); // newest first
  void order;
  return { schema: SCHEMA_VERSION, counters, settings, refs: REFS, records: recs2.slice().reverse(), notifications: outbox.slice().reverse(), admin: [{ id: 'ad-1', at: day(-60).toISOString(), actor: 'Rohit Sinha', action: 'Demo data initialised', detail: 'System baseline created.' }], demoOffset: 0, seededAt: base.toISOString() };
}
