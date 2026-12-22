# MELGuard submission readiness · 22 December 2026

**Development release verified. Live demonstration and submission sign-off pending.**

The owner approved the proposed relative timing in principle, pending the live preview. This is not authorization to update records. No live Jira records were changed. No production deployment, permission expansion, public repository push or submission was performed.

## Release verification

| Check | Result |
| --- | --- |
| Backend | 88 passed, zero failed or skipped with `node --test scripts/*.test.cjs` |
| React | 55 passed in four suites with `CI=true npm test -- --watchAll=false --runInBand` from `static/hello-world` |
| Total | 143 tests passed, including six added since 4.8.0 |
| Production build | `npm run build` succeeded. Final JavaScript and CSS filenames match the pre-deployment build, `main.33b46db9.js` and `main.5dcfa0f4.css`. |
| Forge | Explicit lint and deployment lint passed. Final lint after test additions also reported no issues. |
| Development | `forge deploy --non-interactive -e development` deployed **4.9.0**. Installation list showed Jira development major 4 up to date. No upgrade needed. |
| Permissions | Existing read:jira-work, write:jira-work and storage:app retained. No new egress. |
| Live acceptance | Open. Forge installation status does not prove page rendering, data access or synchronization. |

The release uses the existing working tree, including previously uncommitted changes. The CLI warned that local Node 26 is outside its supported 22/24 range. Forge runtime remains Node 24. The build reported stale Browserslist data. Jest finished successfully after the existing React tooling's delayed Babel dependency warning. Plan a clean Node 24 checkout before publication.

## Proposed renewal · local evidence only

The real preview requires the signed-in admin's visible MGD snapshot **and** the installation's Forge receipts. macOS reported browser accessibility unavailable and the session had no connected Jira reader. The prior Chrome automation attempt was denied. No live read, review, simulated invocation or renewal is claimed here.

The table uses the real demo generator and conflict engine with synthetic records. The renewal preview test uses an in-memory store. T is the new server preview's UTC reference, not the time the judges open the app. Hours are offsets from T. Results assume active repairs, the default two-hour buffer, no extra constraints, and no arrival confirmations. The optional extra repair is excluded.

| Aircraft | Defect | ETA | Repair duration | Completion | MEL deadline | Departure | Status at T + 30 min |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| VT-MGA | Hydraulic pump leak | +6 | 3 h | +9 | +8 | +7 | RED · 120 min late |
| VT-MGB | Weather radar fault | +5 | 4 h | +9 | +11 | +8 | RED · 60 min late |
| VT-MGC | Landing light failure | +4 | 2 h | +6 | +5 | +11 | AMBER · deadline miss |
| VT-MGD | Cabin fan vibration | +6 | 2 h | +8 | +10 | +9 | AMBER · 1 h buffer |
| VT-MGE | Galley heater fault | +7 | 2 h | +9 | +12 | +10.5 | AMBER · 1.5 h buffer |
| VT-MGF | Seat control fault | +4 | 1 h | +5 | +8 | +12 | GREEN |
| VT-MGG | Cabin lighting fault | +5 | 1 h | +6 | +9 | +13 | GREEN |
| VT-MGH | Display unit fault | +0.25 | 2 h | Unknown | +11 | +15 | UNKNOWN · elapsed ETA without confirmation |

At T the fixture gives 2 RED, 3 AMBER and 3 GREEN. After 15 minutes, refresh to reveal VT-MGH's unconfirmed arrival. At T + 30 minutes the tested counts are **2 RED, 3 AMBER, 2 GREEN and 1 UNKNOWN**. Confirmed availability correctly keeps VT-MGH green in this fixture. Do not alter real evidence to force a status. Rehearse 20–45 minutes after T. Other estimates begin expiring at T + 4 hours. Absolute dates never roll forward automatically. For asynchronous judging, provide the recording and recheck data before scheduled sessions.

A standard renewal targets eight ETAs, eight departures and eight deadlines. In the fixture with receipt-only deadlines, this means 16 Jira timestamps and eight stored deadlines. Real counts depend on Jira fields and any existing additional VT-MGB repair. No issues are created or deleted by renewal. Interrupted 4.8.0 renewals retain their original six-hour VT-MGH ETA and require separate review.

## Mapping inventory and live gate

The 17 December inspection recorded 24 visible MGD issues. That snapshot's ETAs and departures had passed by 15 December. It cannot establish whether anyone renewed the schedules afterward.

| Historical ID | Expected association | Current status |
| --- | --- | --- |
| customfield_10042 | Aircraft ID on all three work types | Recheck 24/24 or actual visible count |
| customfield_10043 | Repair Duration (Hours) on Aircraft Defect | Recheck each active repair |
| customfield_10045 | Spare Part ETA on Spare Part | Check offset and confirmation |
| customfield_10046 | Scheduled Departure on Upcoming Flight | Check future flights |
| customfield_10047 | Flight Number on Upcoming Flight | Check each route |
| customfield_10048 | Part Name on Spare Part | Confirm intended field amid duplicates |

Maintenance Deadline, Requires Spare Part, Required Spare Part, Availability Status, Earliest Repair Start, Aircraft Model, Origin and Destination were previously unavailable to field queries. That can reflect access, layout or configuration. Verify them and the optional Engineer Available From, Hangar Available From and Replacement Aircraft ID. A verified stored demo deadline must be identified as such. Do not infer missing manual deadlines.

**Next evidence required** — Open Overview → Renew demo schedule. Capture the complete table, timestamps, issue keys, storage sources, warnings and counts. Cancel without confirming. Return the exact preview for owner review. If expired, regenerate and reconfirm before any write. Follow [the nine-view checklist](submission.md) to complete browser acceptance.

## Functional evidence

- The UI fixture exercises all nine tabs, filtering and navigation, planner zoom and window controls, linked records, light/dark behavior and Jira theme following. Actual contrast, browser layout, keyboard behavior and every live control remain manual checks.
- VT-MGA ranks escalation first. The hypothetical immediate delivery removes 120 minutes of projected delay. Rescheduling beyond the buffer alone moves the slot 241 minutes later, producing zero delay against the new slot but **121 additional minutes** against the original projected outcome. The deadline margin remains −60 minutes.
- Recommendation handoff, comparisons, reset, saved-plan isolation, loading failures and retry passed locally. Stale timeline rows now disappear while recalculating. Mocked Jira calls show no simulation writes and the original fixture stays unchanged. Verify live issue history separately.
- Review tests cover submission, self-review rejection, administrator checks, first decision retention and changed evidence. Forge stores actor IDs and times. The view now displays the decision timestamp and clears old results after a failed lookup. Only matching evidence is retrievable through the UI. This is not an immutable audit archive.
- No Rovo AI, automated Jira alerting, operational approval or dispatch authority is asserted.

[Architecture](../README.md#architecture) · [Recording script](demo-script.md) · [Submission checklist](submission.md)
