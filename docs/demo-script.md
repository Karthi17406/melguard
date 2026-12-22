# MELGuard | Three-minute demo

**Story** — Can a later departure fix a maintenance deadline miss?

Record a development demonstration using verified demo data. Use the [rehearsal checks](submission.md) first. Target 2:55 plus a five-second end card. These timings are editorial choices. Confirm the organizer's current video length, hosting, captions and required disclosures before uploading. If the measured values differ, use the screen values and adjust the narration. Never present fixture footage as a live Jira run.

### 0:00–0:18 · The decision

**Show** VT-MGA in the planner, with its part, repair, flight and deadline visible. Keep the cursor on the deadline marker.

**Say** “All aircraft and Jira records in this demo are synthetic. A hydraulic pump is on its way. The repair takes three hours. Our aircraft is scheduled to leave two hours before maintenance can finish. Moving the flight sounds tempting. But would that fix the maintenance problem?”

### 0:18–0:42 · Establish the evidence

**Show** Overview → Refresh. Open Fleet → VT-MGA → Aircraft context graph. Expand the blocking dependency and follow one linked part into Jira. Show the original ETA, then return.

**Say** “MELGuard brings maintenance planning into Jira. Here are the defect, the part this repair depends on, and the next flight. Each one traces back to an issue this planner can inspect. The time at the top tells us when the team last checked Jira.”

### 0:42–1:06 · Separate the two risks

**Show** Maintenance Planner → search VT-MGA → expand the row → select the repair. Open MEL Deadline Intelligence and search the same registration.

**Say** “The part gates the start of the repair. Follow the bar to the right. Completion falls two hours after departure and one hour beyond the recorded maintenance deadline. Those are two different constraints. The countdown shows why maintenance control needs to review this case now.”

### 1:06–1:31 · Explain the recommendations

**Show** Conflicts → VT-MGA → Recommended Actions. Pause on escalation, then expand the supporting Jira issues for expedited delivery.

**Say** “MELGuard puts escalation first because the deadline is exposed. Below it are options to investigate. Each shows what would need to change, who should review it, and what evidence is missing. Earlier delivery is conditional. Nobody has promised that pump will arrive sooner.”

### 1:31–2:10 · Compare alternatives

**Show** On Expedite delivery choose Compare Alternatives. Show the original and proposed rows plus the rescheduling alternative. Point to net reduction and MEL margin. Set arrival to three hours earlier than the original Jira ETA using the UTC input. Pin it as “Three hours earlier”. Show the synchronized timeline and projected impact table.

**Say** “Let's compare. Moving the departure beyond the repair makes delay against the new schedule look like zero. But the original slot is still lost, and the repair is still an hour late against its deadline. Now suppose logistics can deliver three hours earlier. With the same repair duration, the work finishes one hour before departure and two hours before the deadline. Projected delay falls from 120 minutes to zero. The projected 60-minute deadline breach is resolved. The remaining turnaround is still inside our planning buffer, so the aircraft stays amber.”

### 2:10–2:34 · Preserve uncertainty

**Show** Reset Scenario. Return to the original Jira part and its activity history. Show VT-MGH under Incomplete if the part remains unconfirmed.

**Say** “Reset restores the original projection. The Jira estimate and history are unchanged. Here's a different case. The delivery estimate has passed, but nobody has confirmed arrival. MELGuard shows unknown and asks for evidence. An ETA alone cannot establish availability.”

### 2:34–2:55 · Keep the decision human

**Show** Open Request Approval on a recommendation. Show only the draft, or a previously authorized review with anonymized timestamps. Cut to the architecture diagram.

**Say** “A planner can request an independent review inside MELGuard. Forge runs the calculations and stores the review separately from Jira issues. The team can see what changed in a scenario and what still needs confirmation. Maintenance control retains responsibility. MELGuard never authorizes dispatch or certifies airworthiness.”

### 2:55–3:00 · End card

**MELGuard · Trace the evidence. Compare the options. Keep people in control.**

For a shorter limit, trim the Jira detour, the pinned alternative and the architecture cut. Retain the original-slot comparison and the human decision. For additional time, show a verified two-account review or the UNKNOWN evidence in detail. Hide personal information, browser tabs, account IDs and credentials throughout.
