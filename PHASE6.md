# MELGuard phase 6

The local build preserves the nine Jira admin views. No new scopes or external services are required. Live Jira verification, schedule renewal and deployment remain outstanding.

## Check the data first

Open Overview and expand **Jira mappings and search results**. Compare visible results with the same Jira user's MGD search. Check the field context, work type, schema and visibility before creating a field. Preserve the verified Part Name mapping if multiple fields share that name.

| Work type | Field | Expected Jira type |
|---|---|---|
| Aircraft Defect | Maintenance Deadline, Earliest Repair Start | Date and time |
| Aircraft Defect | Engineer Available From, Hangar Available From | Date and time |
| Aircraft Defect | Required Spare Part | Text containing the MGD key |
| Aircraft Defect | Requires Spare Part | Text or single choice, Yes or No |
| Spare Part | Availability Status | Text or single choice |
| Upcoming Flight | Replacement Aircraft ID, Origin, Destination | Text |
| Relevant work types | Aircraft Model | Text |

The planner also reads inward Blocks links. Matching registrations alone do not establish a part dependency. A verified demo receipt can supply a missing demo deadline. A conflict between the receipt and Jira needs review. Use the existing schedule renewal preview for old demo records. Only confirm a renewal with explicit authorization. Loading new demo issues is unnecessary for renewal.

## Review a conflict

Open **Conflicts → Recommended Actions** or inspect an aircraft. Options are ordered by urgency, feasibility, net delay reduction, evidence gaps and remaining constraints. Immediate delivery and immediate resource availability are hypothetical limits. A review without numeric changes opens the baseline. Approval roles are suggested planning contacts subject to the operator's own process.

**Request Approval** opens a draft. **Submit for internal review** creates a Forge storage record. Another MGD or Jira administrator with matching evidence can open **Check review requests** for that aircraft and accept for planning or decline. No messages are sent. The first decision is retained for the same evidence. Changed evidence can hide older requests. This is not a historical approval register. Internal acceptance never changes a schedule, releases an aircraft or grants dispatch authority.

## Compare plans

Use **Preview in Simulator** or **Compare Alternatives**. Pin up to eight alternatives in addition to the original and proposed plans. **Reset Scenario** resets the editable proposal. **Save pinned set** replaces the current user's saved set for that aircraft, including when empty. **Load saved set** replaces pinned alternatives and recomputes against current Jira data. Stale or inaccessible alternatives are excluded. Times are absolute UTC instants, so review past ETAs before using saved plans.

The delay against the proposed slot measures maintenance overrun. Net reduction includes slot movement against the original departure. A later slot alone cannot recover time. The minimum margin covers all active repairs and remains unknown if any margin is missing.

Resource inputs model earliest availability per repair. They do not reserve people or facilities or optimize a shared roster. A replacement requires explicit nomination, visible compatible model and origin, readiness, and separation from its next flight. Its rotation, capacity, crew and release still require independent confirmation. Maintenance and MEL exposure remain attached to the original aircraft.

## Local validation

Run `node --test scripts/*.test.cjs` in the repository root. In `static/hello-world`, run `CI=true npm test -- --watchAll=false --runInBand` and `npm run build`. Run `forge lint` from the app root after restoring Forge authentication. Local tests use simulated Jira and storage responses. Verify both accounts, live field mappings, restricted records and schedule preview in the development installation before accepting the release.
