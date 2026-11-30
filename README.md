# Arizon eQMS – Prototype v2.0
Clickable, role-based demonstration of an electronic Quality Management System: **Deviation · CAPA · Change Control · Complaint · Audit · configurable QMS events**, all running on one configurable workflow engine.

> Demonstration software – not validated. All persons, products, parties and documents in the demo data are fictitious. Data is stored locally (browser + `data/eqms-db.json` when run with `npm run dev`).

## Run
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
npm test         # 81 workflow-engine checks
```
Node 18+. Sign in as any user; switch role at any time from the top-right menu. **Administration → Demo data → Reset** restores the starting scenario (sign in as Rohit Sinha). The **Demo Guide** page has role-switching walk-throughs.

## What changed in v2.0
| Area | v1.0 | v2.0 |
|---|---|---|
| Workflow | One generic 8-stage flow for every event type | Event-specific workflow templates (stage list per type) on one engine; tracker, guide and permissions follow the template |
| **Parallel departmental impact assessment** | Not available | All designated Department Heads assess simultaneously; per-department decision (accept without / with action, request clarification, not acceptable); clarification loop with the initiator; QA resolution of “not acceptable”; QA can add / remove / reassign departments; completed assessments stay valid when one is returned; overdue assessments escalate; actions merge automatically into one list (source kept); record moves on automatically when all are complete |
| Parallel investigation | – | Deviation investigators and complaint departments investigate in parallel; QA / Dept Head can request more information from one investigator only |
| QA screening & classification | – | Duplicate / repeat check, Minor / Major / Critical, investigators and departments assigned, batch HOLD, critical alert to QA Head + management |
| Change Control | Common flow | Temporary draft ID → official number at QA screening, Dept Head endorsement, parallel assessment, regulatory review (filing / customer approval), consolidation, QA risk assessment (S × P × D) with overall due date, initiator verification, closure questions, temporary-change expiry reminder |
| Deviation | Common flow | Late-report flag, parallel investigation, parallel impact assessment, CAPA decision (linked CAPA / CC raised on approval), DH review of the report, batch disposition, closure rule for linked CAPA |
| CAPA | Common flow | Screening with owner/team, RCA (reuse from source), action plan with correction / corrective / preventive, CC dependency (actions wait for CC approval), effectiveness check with waiting period, not-effective → re-open or new linked CAPA |
| Complaint | Common flow | Adverse-event alert, acknowledgement, health-hazard assessment, invalid-complaint closure, recall / field-action evaluation event, market-action decision, response to complainant, re-open if not satisfied |
| Audit | Common flow | Plan approval, auditee acknowledgement (reschedule keeps original date), observations, report, per-observation owner response, QA accept / return per observation, linked CAPA or direct action per observation, follow-up audit |
| Terminal states | Closed | Closed · Rejected · Cancelled / Void (QA Head, justification + e-signature) |
| Extra actions after approval | Allowed freely | Need QA authorization |

## Workflow templates
| Event type | Stages |
|---|---|
| Deviation | Report → Dept Head review → QA screening & classification → Investigation (parallel) → Impact assessment (parallel) → CAPA decision → Dept Head review of report → QA approval → Implementation → QA closure |
| CAPA | Initiation → Dept Head review → QA screening → Root cause → Action plan → Dept Head review → QA approval → Implementation → Effectiveness check → QA closure |
| Change Control | Initiation → Dept Head endorsement → QA screening → Parallel departmental impact assessment → Regulatory review → Consolidation → QA risk approval → Implementation → QA closeout |
| Complaint | Logging → Dept Head review → QA screening → Investigation (parallel) → Market action & CAPA decision → Dept Head review → QA approval → Response → Actions → QA closure |
| Audit | Planning → Plan approval → Acknowledgement → Execution → Report → Auditee response → QA review → CAPA & actions → Implementation → Follow-up → QA closure |
| Other QMS event | Initiation → Dept Head review → Formal approval → Implementation → QA closure |

All templates are in `src/data/config.js` (`WF`) and are shown read-only under **Administration → Workflow templates**. Department lists for parallel assessment per change category, timelines, reminder days, escalation, closure rule and customer-approval timing are configurable under **Administration**.

## Pre-loaded scenario
- **CC-26-001** – parallel impact assessment in progress across 7 departments: some complete, one clarification waiting on the initiator, one “not acceptable” waiting on QA, others pending.
- **CC-26-002** – parallel assessment, regulatory review and consolidation complete; waiting for QA risk approval.
- **CC-TMP-26-003** – temporary change returned by the Dept Head (temporary draft ID).
- **DEV-26-001** – closed deviation with full history and linked CAPA-26-002.
- **DEV-26-002** – at Department Head review. **DEV-26-003** – critical, batch on HOLD, at parallel impact assessment.
- **CAPA-26-001** – effectiveness check due. **CAPA-26-002** – in progress with extension history, an overdue action with a pending extension and an action pending verification. **CAPA-26-003** – raised from an audit observation (draft).
- **CMP-26-001** – restricted complaint at parallel investigation. **CMP-26-002** – at response to complainant.
- **AUD-26-001** – auditee response in progress. **AUD-26-002** – implementation with an extension waiting for the Dept Head.
- **QMS-26-001** – configurable event (draft).

## Demo clock
Top-bar **Demo date** chip: +1 / +3 / +7 / +30 days generates reminders, due alerts, automatic OVERDUE, assessment escalation, effectiveness-due and temporary-change reminders; switch to the recipients to see their pop-ups.

## Open points to confirm before build
1. Which approvals sit with QA vs QA Head at each stage (prototype: screening = QA, approvals and closure = QA Head).
2. Closure rule for a parent while its linked CAPA is open (prototype default: linked CAPA must be approved – configurable).
3. Change Control customer approval before QA final approval or as an implementation action (prototype default: before approval – configurable).
4. Default timelines per classification, numbering format and scope, e-signature method and meanings, integration scope.

## Structure
`src/data/config.js` event types, workflow templates, statuses, matrix · `src/data/people.js` demo users and departments · `src/engine.js` workflow engine (stages, parallel assessment, tasks, extensions, observations, scheduler, journey) · `src/seed.js` demo data built by the engine · `src/views/*` screens · `tests/`.
