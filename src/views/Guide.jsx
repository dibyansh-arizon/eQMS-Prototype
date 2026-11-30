import React from 'react';
import { PlayCircle } from 'lucide-react';
import { userById } from '../data/people.js';
import { Button, Card, PageHead, Banner } from '../ui.jsx';

const SC = [
  { t: 'A. Parallel departmental impact assessment – Change Control CC-26-001', steps: [
    ['u_saurabh', '/assessments', 'Head of Validation: the request for clarification is waiting on the initiator. Open the board to see all seven departments working in parallel.'],
    ['u_ananya', '/tasks', 'Initiator: “Answer clarification – Validation”. Answer it – only that assessment is reopened; others continue.'],
    ['u_saurabh', '/tasks', 'Validation completes the assessment: “Accept with action” and add an action item for any employee in any department.'],
    ['u_neha', '/tasks', 'QA Head: resolve QC’s “Not acceptable” (resolve with justification, ask to reassess, return to initiator or reject).'],
    ['u_anjali', '/tasks', 'Training, then Packaging (Farhan Qureshi): complete the last assessments. When all are complete the system merges every action item and moves the change to Regulatory review automatically.'],
    ['u_meera', '/tasks', 'Regulatory review: filing / customer approval; then the initiator consolidates and can send a specific assessment back for correction.'],
  ] },
  { t: 'B. QA risk approval and implementation – CC-26-002', steps: [
    ['u_neha', '/tasks', 'Open CC-26-002: review the consolidated action list (with sources), complete severity × probability × detectability and approve with e-signature. Actions activate only now.'],
    ['u_deepa', '/tasks', 'Action owner: upload evidence and submit. For Change Control the initiator verifies – no separate Dept Head verification.'],
    ['u_pooja', '/tasks', 'Initiator: verify each action, then “Verify & submit to QA”; QA Head completes the pre-filled closure questions and closes.'],
  ] },
  { t: 'C. Deviation – parallel investigation and impact assessment (DEV-26-002 / DEV-26-003)', steps: [
    ['u_vikram', '/tasks', 'Dept Head reviews DEV-26-002 (recommend / return / reject with justification).'],
    ['u_priya', '/tasks', 'QA screening: classify via risk matrix, assign investigators (parallel), select impact-assessment departments; Critical → immediate alert.'],
    ['u_meera', '/tasks', 'DEV-26-003 (Critical, batch on HOLD): Regulatory asks for clarification; Production and Warehouse are still assessing.'],
    ['u_karan', '/tasks', 'After impact assessment: CAPA decision – raise linked CAPA / Change Control (created automatically on QA approval with a two-way link).'],
  ] },
  { t: 'D. CAPA – effectiveness check (CAPA-26-001) and extension control (CAPA-26-002)', steps: [
    ['u_pooja', '/tasks', 'CAPA-26-001: the effectiveness check is due. Effective → QA closure; not effective → re-open or raise a new linked CAPA.'],
    ['u_neha', '/extensions', 'CAPA-26-002: approve the pending extension (original target date stays; new date becomes active).'],
    ['u_rohit', '/', 'Use the “Demo date” chip (+1 / +3 / +7 / +30 days): reminders, due alerts, automatic OVERDUE, assessment escalation and effectiveness reminders are generated.'],
  ] },
  { t: 'E. Complaint and Audit', steps: [
    ['u_farhan', '/tasks', 'CMP-26-001 (restricted): Packaging submits its investigation findings in parallel with QC.'],
    ['u_pooja', '/tasks', 'CMP-26-002: record the response to the complainant (not satisfied → re-open).'],
    ['u_suresh', '/tasks', 'AUD-26-001: auditee Dept Head assigns OBS-03 and owners respond; QA then accepts / returns each response and decides linked CAPA or direct action.'],
    ['u_vikram', '/tasks', 'AUD-26-002: review the owner’s extension request (Dept Head → QA Head).'],
  ] },
];
export default function Guide({ switchTo }) {
  return (
    <>
      <PageHead title="Demo Guide" sub="Suggested walk-throughs. Click “Switch” to sign in as the role for that step." />
      <Banner tone="info" icon={PlayCircle}>Every record shows its own stage tracker and a <b>progress guide</b> (Done so far · You are here · Next step). After each action a message confirms who was notified and where the record is now. Use the top-right menu to switch roles at any time.</Banner>
      <div className="col mt" style={{ gap: 16 }}>{SC.map((s) => <Card key={s.t} title={s.t}>{s.steps.map(([u, p, txt], i) => <div key={i} className="qrow"><span><b>{i + 1}.</b> {txt}</span><Button sm onClick={() => switchTo(u, p)}>Switch to {userById(u).name.replace('Dr. ', '')}</Button></div>)}</Card>)}</div>
    </>
  );
}
