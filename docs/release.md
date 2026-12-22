# Codegeist release candidate

The final local run passed 95 backend and 60 React tests, 155 total. The production build and Forge lint passed. New tests cover private cursor isolation, access beyond six batches, filtered review pages and read-only historical outcomes. No schema migration or scope change is required. The [acceptance guide](acceptance.md) supersedes earlier history limits below. Browser verification and judge access remain pending. See the [Marketplace gate](marketplace.md) before distribution changes.

# MELGuard development release 4.11.0

22 December 2026 · Development deployed · Live acceptance pending

The [4.9.0 readiness report](readiness.md) remains historical evidence. Follow the [nine-view checklist](submission.md) before recording. The local baseline included 37 pending files. The original tests passed, as did the React production build and Forge lint. No Jira records were edited during verification.

| Check | Baseline | Final |
| --- | --- | --- |
| Backend | 88 passed | 93 passed |
| React | 55 passed | 59 passed |
| Total | 143 | 152 |
| Production build | Passed | Passed |
| Forge lint | Passed | Passed |
| Development | Existing major 4 | 4.10.0 core, then 4.11.0 with agent |

Reproduce with the [README commands](../README.md#development-setup). The local Forge CLI 16.1.0 warned about the unsupported local Node version. Use Node 24 for a clean release checkout. The build reported stale Browserslist data and the existing Babel preset dependency warning. No dependencies, Jira fields, scopes, egress rules or app IDs changed. The development installation reports major 4 up to date. No upgrade indicated.

## Verification and limitations

- **Synchronization** tests cover temporary failure, access denial, hidden tabs, overlapping reads, changed evidence and retaining edits with eight pins. The fixed synthetic clock produced 9 h completion, 120 min delay and 60 min deadline breach. Changing ETA from +6 h to +3 h produced 6 h completion and zero delay or breach with a zero-hour buffer. At the ordinary two-hour threshold a one-hour margin remains tight. Manual mode checks age on focus. A full page reload or leaving the simulator clears unsaved assumptions. Recheck any missing aircraft after a visibility change.
- **Impact** tests cover worsening, unchanged and improved projections, different defect identities, missing readiness and a departure shift with a remaining deadline miss. Unknown quantities stay unknown. There is no measured savings or outcome feed.
- **Graph** tests exercise Fleet selection, multiple defects, blocking part highlighting, a visible prerequisite, missing data, inaccessible keys and a source link. The tree shows active work and the next visible flight. Check the actual dialog at narrow widths, with keyboard navigation and both themes before recording.
- **History** tests use in-memory storage and cover isolation, changed evidence, separate authorized reviewers, approval, rejection and concurrent first-decision retention. Test actual Forge KVS with two permitted accounts. Private saves retain the plans-v1 array. A transaction writes the array, a history-v1 head and a new UUID batch. The UI reads up to six linked batches, restricted to matching evidence. Private sets are last-writer-wins across simultaneous tabs. Plan identity follows saved assumptions and name. Creation is recorded on first persistence, supersession and evidence changes on subsequent saves. No background audit or withdrawal operation exists.
- Review requests and decisions keep existing conditional creation keys and add an event inside each new value. Current-evidence recommendation reviews are separate from private saved sets. Older records remain readable without synthetic events. Reserve changes can invalidate earlier replacement reviews. Stale reviews are hidden rather than archived in a separate browser. Raw account IDs stay in Forge storage for attribution. Review retention and privacy requirements before production. This is internal scheduling support only.
- **Rovo** appears in deployed version details as melguard-maintenance with three GET actions. Synthetic tests exercised the read paths without writes. Agent registration does not establish chat availability, entitlement, accuracy or bonus eligibility. The fleet response includes at most 20 aircraft. Do not present a truncated list as exhaustive. Never share restricted source information in an unauthorized conversation.

## Live acceptance

Chrome automation returned error -1743 and macOS accessibility was disabled. No authenticated Jira or Rovo session was available to this run. No live rendering, renewal, KVS decision, natural-language answer or judge access has been verified.

1. In signed-in Jira administration open Apps → MELguard. Compare visible MGD records and mappings to Jira. In a dedicated demo project use only approved synthetic records. Check the preview before any separately authorized demo creation or renewal. Keep live operational records unchanged.
2. Walk the [demo script](demo-script.md). Check both refresh modes and the graph. Compare the same issue keys in Planner, Deadlines, Conflicts and Simulator. Change only the hypothetical ETA. Confirm the remaining margin and original-slot movement. Save a private set and use another authorized administrator for a planning review.
3. In Rovo chat select MELGuard Maintenance Assistant. Ask “Which aircraft need attention?”, “Which part blocks this repair?”, “What if this part arrived at [explicit UTC time]?” and “Why was this recommendation declined?” Compare issue keys, dates, status, projected minutes and decision reason with the dashboard. Repeat with restricted access and check for missing-evidence responses.
4. Confirm both themes, keyboard focus, mobile layout, existing private plans and review visibility. Capture the results before claiming acceptance. No planning result authorizes dispatch or determines airworthiness.

## Production and judge installation

Production and sharing remain off the release path until live acceptance and separate owner approval. After approval, run the README tests and build from the reviewed checkout. From the Forge app root run the following.

~~~sh
pwd
forge lint
forge deploy --non-interactive -e production
forge install list --non-interactive
~~~

For an approved first installation on an owner-controlled site use `forge install --non-interactive --site YOUR-SITE.atlassian.net --product jira --environment production`. For an existing installation requiring a major upgrade, add `--upgrade` after reviewing permissions. Development data and receipts do not establish a working production configuration.

For external judges, follow [Atlassian’s distribution guide](https://developer.atlassian.com/platform/forge/distribute-your-apps/). After approval, open Developer Console → MELGuard → Distribution. Select Sharing for external administrators, choose Jira, review the app details and save. Copy the generated link. Anyone with the link may be able to install, so restrict its circulation. Test on a separate Jira site as a non-contributor site administrator. Configure the MGD project, work types and fields from the README. Verify demo access and Rovo entitlement separately. A development admin URL is not an installation link. No link was generated.

## Change inventory

New backend files are src/assistant.js, src/history.js and src/impact.js. New React files are ContextGraph.js and History.js in static/hello-world/src.

Updated manifest.yml, src/index.js, src/review.js, src/scenarios.js, src/service.js, scripts/audit.test.cjs and scripts/resolution.test.cjs. React changes cover App.js, App.test.js, Intelligence.js, PlanLibrary.js, Planning.test.js, Recommendations.js, Simulator.js and Workspace.css. Updated README.md and added this report. No remote push or local commit was made.
