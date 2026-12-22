# MELGuard

**Aircraft maintenance planning in Jira Cloud · Atlassian Forge · React Custom UI**

A hydraulic pump arrives in six hours. The repair takes three. Departure is in seven hours, and the recorded maintenance deadline is in eight. Which constraint matters first, and would changing the flight actually help?

MELGuard brings the defect, required part, flight and deadline into one timeline. In this example, maintenance finishes two hours after departure and one hour past the deadline. Moving the flight alone leaves the maintenance problem unresolved.

[Architecture](#architecture) · [Development setup](#development-setup) · [Demo script](docs/demo-script.md) · [Acceptance and submission](docs/submission.md) · [Release report](docs/readiness.md)

## The problem

Maintenance planners often have to reconcile separate Jira issues under time pressure. A part estimate can change, an unresolved task can block another repair, and a missing confirmation can make a precise countdown misleading. Teams need to see which evidence supports a forecast and which assumptions still need human review.

## How a planner uses MELGuard

1. **Overview and Fleet** show the current snapshot, aircraft priorities and evidence gaps. Refresh to read Jira again.
2. **Defects, Spare Parts and Flight Schedule** connect issue keys, durations, dependencies, delivery estimates and future departures. Follow a link to inspect the underlying record.
3. **Maintenance Planner** shows repair windows and dependencies on a UTC timeline, board or list. Independent tasks may overlap. Blocking tasks must finish first.
4. **MEL Deadline Intelligence** orders active work by recorded deadline and projected exposure. A countdown advances locally between snapshots.
5. **Conflicts** explains causes and ranks options by urgency, feasibility, projected delay reduction, evidence gaps and remaining constraints.
6. **What-If Simulator** compares the original plan, an editable proposal and up to eight pinned alternatives. Adjust delivery, repair time, resource availability or departure. A nominated replacement requires supporting evidence. The comparison includes movement from the original flight slot.

| Planning status | Interpretation |
| --- | --- |
| RED | The earliest defensible completion extends beyond the next departure. |
| AMBER | A deadline is overdue or projected to be missed, or the departure buffer is tight. |
| GREEN | The visible evidence supports a plan outside the configured risk thresholds. |
| UNKNOWN | Missing or inconsistent evidence prevents a reliable classification. A proven conflict can still take priority. |

**Human control is mandatory.** Statuses support scheduling decisions. They do not establish airworthiness, determine regulatory compliance, authorize dispatch or extend an MEL deadline. A maintenance deadline is supplied evidence, never inferred from a defect description.

## Architecture

~~~mermaid
flowchart TB
    U["Planner or reviewer"] --> J["Jira Cloud admin page · MELguard"]
    J --> UI["React Custom UI · nine views"]
    UI -->|"invoke via @forge/bridge"| R["Forge resolver · src/index.js"]
    R --> S["Service · src/service.js"]
    S -->|"asUser · visibility and permissions"| API["Jira REST API · MGD"]
    API -->|"Field metadata and visible issues"| F["fleet.js · normalize and group"]
    F --> E["Conflict and deadline engines"]
    E --> T["Timeline and ranked recommendations"]
    E --> P["Simulation · copies of one snapshot"]
    T --> UI
    P -->|"Compared outcomes"| UI
    S -->|"@forge/kvs"| K[("Forge KVS · mapping, receipts, saved plans, reviews")]
    S -->|"Explicit admin confirmation"| D["Demo creation or renewal"]
    D -->|"asUser · create or update"| API
    D --> K
~~~

The [manifest](manifest.yml) registers a single `jira:adminPage` and a Node.js 24 ARM64 resolver. React runs in [static/hello-world](static/hello-world/src). The server [service](src/service.js) reads Jira in the caller's context, checks associations and joins only visible records. [Conflict calculations](src/conflict.js), [recommendation ranking](src/resolution.js) and [scenario comparison](src/scenarios.js) are deterministic JavaScript. The simulator has no Jira issue update path.

| Scope | Purpose |
| --- | --- |
| `read:jira-work` | Read accessible MGD issues, work types, permissions and field metadata. |
| `write:jira-work` | Create explicitly approved demo issues or renew verified demo timestamps. |
| `storage:app` | Store mapping preferences, demo receipts, renewal state, private alternatives and internal reviews. |

Opening an approval draft does not submit it. Explicit submission records a request in Forge storage. A different MGD or Jira administrator can record a planning decision against matching evidence. The first decision is retained. Changed evidence can hide earlier requests. This is a limited review record, not a complete historical audit register.

## Development setup

Use an authorized contributor account for this existing single-site app, a Jira Cloud development site, Forge CLI, Node.js 24 and npm. Keep credentials outside the repository. From the directory containing [manifest.yml](manifest.yml), run the following commands.

~~~sh
pwd
forge whoami
npm ci
npm ci --prefix static/hello-world
node --test scripts/*.test.cjs
CI=true npm --prefix static/hello-world test -- --watchAll=false --runInBand
npm --prefix static/hello-world run build
forge lint
~~~

If authentication is missing, run `forge login` locally. The app needs its Forge iframe and bridge for live data. A standalone React server cannot reproduce the authenticated Jira session.

For an authorized development release, run the following from the app root after reviewing the manifest.

~~~sh
pwd
forge deploy --non-interactive -e development
forge install list --non-interactive
~~~

Only for an approved first installation, replace the site placeholder and run the following. Skip installation when the existing development installation is up to date.

~~~sh
pwd
forge install --non-interactive --site YOUR-SITE.atlassian.net --product jira --environment development
~~~

Open Jira administration → Apps → MELguard. Confirm access to the MGD project and compare **Overview → Jira mappings and search results** with the same user's Jira search.

## Data requirements

| Jira work type | Required custom fields | Additional planning evidence |
| --- | --- | --- |
| Aircraft Defect | Aircraft ID, Repair Duration (Hours) | Maintenance Deadline, Earliest Repair Start, Requires Spare Part, Required Spare Part, Engineer Available From, Hangar Available From |
| Spare Part | Aircraft ID, Part Name, Spare Part ETA | Availability Status |
| Upcoming Flight | Aircraft ID, Flight Number, Scheduled Departure | Origin, Destination, Replacement Aircraft ID |

Use text for identifiers, a numeric duration in hours and Jira date-time fields for timestamps. Aircraft Model is optional. A matching aircraft ID alone does not prove dependency. Use explicit blocking links, a visible required part reference, or verified demo receipts. Mark a genuinely independent repair with Requires Spare Part set to No. Check ambiguous Part Name mappings before any write. Renewal checks installation-specific IDs and fails closed on drift. See [field setup](PHASE6.md).

## Operating limits

- The default planning buffer is two hours. Deadline windows default to two and 24 hours. These are configurable planning thresholds.
- Forecasts depend on the visible snapshot. Refresh after edits. An elapsed ETA needs confirmation. Recorded demo dates remain fixed until an approved renewal.
- Alternative resource times are assumptions. The app does not book facilities, qualify staff or solve fleet-wide rotations.
- Private saved scenarios persist absolute times. Reloading rechecks current evidence. Validate any past ETA before comparing.
- Recommendations are rules-based. No Rovo AI, automatic Jira alerts or outbound approval notifications are implemented.
- Demo loading and renewal can affect real Jira issues. Follow the [approval gates](docs/submission.md) and use an authorized development site.
