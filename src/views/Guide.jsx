import React from 'react';
import { PlayCircle } from 'lucide-react';
import { userById } from '../data/people.js';
import { Button, Card, PageHead, Banner } from '../ui.jsx';

const SC = [
  { t: 'A. Raise and review a record (Steps 1–3)', steps: [['u_ananya', '/create', 'Create a Deviation – the QMS number is generated automatically. Save, plan an action in the Actions tab, then Submit for review.'], ['u_vikram', '/tasks', 'A pop-up appears. Open the record, add comments, then Return for Revision (comments mandatory) – or Recommend for Formal Approval.'], ['u_ananya', '/tasks', 'See the returned comments, revise and resubmit. Previous comments and revision history remain.']] },
  { t: 'B. Formal approval and task assignment (Steps 4–6)', steps: [['u_neha', '/tasks', 'Approve (e-signature) the pending Complaint – or Reject with comments. Planned actions activate automatically.'], ['u_ananya', '/records', 'Open CC-26-001 (Approved, no actions): create and assign actions with owner, priority, target date, documents and verification requirement.'], ['u_karan', '/tasks', 'The assigned task appears in My Tasks with its target date.']] },
  { t: 'C. Implementation, evidence and verification (Steps 7, 9–10)', steps: [['u_karan', '/tasks', 'Open an action: update status, enter remarks, upload evidence, link a QMS record, Submit for Verification.'], ['u_priya', '/tasks', 'Verify: Accept – or Reject with comments (returns to the owner for rework).'], ['u_ananya', '/tasks', 'When all actions are verified, Submit for Final QA Closure.'], ['u_neha', '/tasks', 'Final QA Review: close with comments – the record is locked (try also “Reject closure”).']] },
  { t: 'D. Reminders, overdue and escalation (Steps 8, 9A)', steps: [['u_rohit', '/admin', 'Use the “Demo date” chip (top bar): move forward +3 / +7 days. 7/3/1-day reminders, due-date alerts, the extension-request prompt, automatic OVERDUE and escalation are generated.'], ['u_arjun', '/actions', 'Overdue days are shown. Open the action and request an extension (reason + proposed date).'], ['u_vikram', '/extensions', 'Dept Head reviews and forwards (or returns) the extension.'], ['u_neha', '/extensions', 'QA Head approves (e-signature). Original target stays; new target becomes active and reminders restart.']] },
  { t: 'E. Linked records, attachments, audit trail (Sections 11–12, Audit)', steps: [['u_priya', '/records', 'Open DV-26-001 (Closed): Related Records → Open the CAPA / SOP / Training; Attachments → Open; Audit Trail shows prev/new values.'], ['u_amit', '/audit', 'Auditor: read-only inspection of the complete audit trail; Complaints are access-restricted for non-QA users.']] },
];
export default function Guide({ switchTo }) {
  return (
    <>
      <PageHead title="Demo Guide" sub="Suggested walk-throughs. Click “Switch” to sign in as the role for that step." />
      <Banner tone="info" icon={PlayCircle}>Every record shows a <b>progress guide</b> (Done so far · You are here · Next step), and each action shows who was notified. Use the top-right menu to switch roles at any time.</Banner>
      <div className="col mt" style={{ gap: 16 }}>{SC.map((s) => <Card key={s.t} title={s.t}>{s.steps.map(([u, p, txt], i) => <div key={i} className="qrow"><span><b>{i + 1}.</b> {txt}</span><Button sm onClick={() => switchTo(u, p)}>Switch to {userById(u).name.replace('Dr. ', '')}</Button></div>)}</Card>)}</div>
    </>
  );
}
