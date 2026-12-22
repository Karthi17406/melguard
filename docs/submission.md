# Final submission and Jira acceptance checklist

Release candidate **4.9.0** · [Readiness report](readiness.md) · [Video script](demo-script.md)

Check boxes only after observing the result. Keep screenshots, UTC times and issue keys in a private evidence folder. Redact identities and tenant details before sharing. Use the existing development installation and the same Jira account for UI and JQL comparisons.

## 1 · Access and schedule gate

- [x] Development deploy, installation check, automated tests, build and Forge lint completed.
- [ ] Open Jira administration → Apps → MELguard. Hard-refresh with Cmd + Shift + R or Ctrl + Shift + R. Check for the 30-minute projection in a fresh renewal preview. Record the last successful UTC sync. If the app requests expanded scopes, stop.
- [ ] In Jira advanced search, run `project = MGD ORDER BY key ASC`, then `project = MGD AND issuetype IN ("Aircraft Defect", "Spare Part", "Upcoming Flight") ORDER BY key ASC`. Compare totals with Overview → Jira mappings and search results. Check all pages. Distinguish unrelated types, restricted records and invalid aircraft IDs.
- [ ] For **each** registration VT-MGA through VT-MGH, record defect, part and flight keys, work types, status, active duration, part dependency, ETA, availability, flight number, departure, deadline and source. Compare against [the preview table](readiness.md). Eight standard triples give 24 items. An already-approved extra VT-MGB repair gives 25. Do not assume consecutive keys.
- [ ] Confirm associated field IDs against the [mapping inventory](readiness.md). Verify inward Blocks direction or explicit required part reference. Verify receipt-only deadlines in the renewal preview. Treat missing evidence as unresolved. Never select duplicate Part Name mappings by population alone.
- [ ] Compare the latest scheduled departure and ETA with current UTC. An elapsed ETA requires confirmation. If the data is expired, use **Overview → Renew demo schedule** only to preview. If the button says Resume renewal, stop and inspect the prior operation. Do not start a new load.
- [ ] Capture the generated UTC reference, expiry, all current and proposed timestamps, Jira versus receipt counts, missing fields, planned statuses and warnings. **Cancel** and obtain explicit owner approval of the exact changes before any write. The preview expires after ten minutes. Reopen and reconfirm changed values. A blocked preview must remain blocked.
- [ ] After a separately approved renewal, refresh and compare every updated value with the approved preview. Verify issue IDs and count are unchanged. Rehearse approximately 30 minutes after the reference. If approval is absent, keep Jira unchanged and mark the live demo pending.

## 2 · Nine live views

| Done | View | Action and pass condition |
| --- | --- | --- |
| ☐ | Overview | Refresh twice. Check loading state, advances in sync time, stable totals and no duplicates. Try metric cards, watch lists, Incomplete, search by key, severity, sort and clear. Compare a linked issue with Jira. |
| ☐ | Fleet | Search by registration, select maintenance status, change sort, use a nonsense query then Clear filters. Open View, inspect related issues, close with Escape and confirm focus returns. |
| ☐ | Defects | Toggle Show more and Show less. Select a summary, compare hours, deadline and evidence with its Jira issue, then close. |
| ☐ | Spare Parts | Inspect part name, status, ETA offset and linked issue. Compare one available or expected part with the unconfirmed case when present. |
| ☐ | Flight Schedule | Check flight number and departure. Confirm past issues remain in history and do not appear as upcoming. Exercise record details and pagination where available. |
| ☐ | Maintenance Planner | Search VT-MGA and filter RED. Switch timeline, board and list. Test Hourly, Daily, Weekly, zoom, earlier/later, Today, First conflict, Focus, expand, Locate and detail controls. Confirm the repair follows its part. Open Simulate and verify registration. |
| ☐ | What-If Simulator | Follow the comparison procedure below. Test aircraft selector, Adjust/Hide, quick ETA adjustments, duration slider and number input, UTC constraints, departure, reset, pin, use, remove and comparison drawer. Verify stale results disappear while recalculating. |
| ☐ | MEL Deadline Intelligence | Exercise status cards, search, deadline and part filters, sorting, Clear filters and issue details. Compare UTC and local time for one instant. Observe countdown, stale warning after five minutes and refresh on tab return. Open planner and simulator for the selected aircraft. |
| ☐ | Conflicts | Filter and sort. Expand Recommended Actions. Verify escalation ranks first for the VT-MGA projected miss. Inspect cause, assumptions, approvals, constraints, missing evidence and supporting links. Test both Preview in Simulator and Compare Alternatives. |

## 3 · Evidence and controls

- [ ] **No-write proof.** Before simulating, save the Jira issue keys, timestamps, Updated values and Activity → History for the VT-MGA triple. Use Preview in Simulator for expedited delivery and verify the ETA field is populated. Reopen Conflicts and select Compare Alternatives. Inspect the original, proposed and rescheduled rows on one timeline.
- [ ] Set the hypothetical ETA to three hours before the original. Expect +6 h completion, +7 h departure and +8 h deadline relative to the reference. Delay falls from 120 to 0 minutes, minimum margin becomes +120 minutes, and a one-hour buffer remains AMBER. A reschedule alone must leave the original maintenance margin negative. Reset, refresh Jira and compare the saved fields and history. Investigate any difference before claiming isolation.
- [ ] **Storage writes require an intentional test.** Use an authorized disposable test account before replacing a saved set. Pin two options, save, reload, verify recalculation and confirm another user cannot load the set. Avoid overwriting anyone's existing saved plans.
- [ ] **Internal review.** Request Approval first opens a draft. With authorization for the internal storage test, submit once as account A. Check review requests → Pending. A cannot self-review. Account B must be a different MGD or Jira administrator with matching evidence. Accept for planning or decline. Refresh as A, verify request and decision times, state and original assumptions. Check that a repeat cannot reverse the first decision. Confirm Jira history is unchanged. There is no global historical review browser.
- [ ] **Permissions.** With a restricted account, verify hidden dependencies do not expose issue keys or produce false readiness. Test inaccessible data only with an authorized test account. Do not alter permissions or records to manufacture errors.
- [ ] **Themes and navigation.** Toggle the sidebar and each group. Visit every view using keyboard navigation. Test Light, Dark, System and Follow Jira under Theme preferences. Change Jira appearance while following it, reload and verify an explicit override persists where storage is available. Test narrow and wide frames, contrast, dialog dismissal, focus, timeline scrolling, table headings and readable status text.
- [ ] **Failure recovery.** With no writes in progress, temporarily select Offline in the browser network panel, then Refresh. Verify failure is visible and the last successful sync is retained. Restore Online and Retry. Check empty filters, disabled controls, pagination and interrupted calculations. Leave creation, renewal confirmation and mapping changes untouched unless separately approved.

## 4 · Submission gate

- [ ] Check the exact organizer rules, eligibility, deadline and timezone, track, disclosures, repository visibility, license requirements, judging access, video duration and hosting. No specific event rules were supplied.
- [ ] Review Git changes including untracked source, tests and docs. Include both lockfiles. Exclude credentials, tenant-specific evidence, personal data, build artifacts and unrelated files. Verify the README diagram renders and links work from a clean checkout.
- [ ] Arrange authorized judge access to the development site and Jira admin page. Test the actual reviewer account. A private Jira URL alone is insufficient. Provide a sanitized recording if allowed.
- [ ] Rehearse the four statuses and check data freshness just before judging. Record the [script](demo-script.md), add captions, verify audio and duration, and test the video link in a signed-out browser.
- [ ] Complete the submission title, problem, solution, Forge components, limitations, team credits and links. State explicitly that approval is for planning only. Avoid claims of Rovo, automated notifications, dispatch clearance or verified live behavior without evidence.
- [ ] Obtain owner sign-off, publish only approved materials, submit and retain confirmation. No submission or repository publication has been performed by this validation.

## Final submission gate

Use the [judge setup and verification checklist](acceptance.md) and [Marketplace decision](marketplace.md). The [official rules](https://codegeist2026.devpost.com/rules) specify December 22 at noon Pacific, December 23 at 01:30 IST. Submit English materials, a working external installation link, configuration instructions and a public YouTube demonstration under five minutes. Use permitted assets. Retain access throughout judging. Select Apps for Specialized Industries. Omit unverified bonus claims.

**Project pitch** — Airline maintenance planners can lose a flight slot even when a spare arrives before departure. MELGuard joins Jira records into an explainable repair forecast, separates departure pressure from MEL deadline exposure and compares hypothetical changes before independent planning review. Forge Custom UI hosts the workflow, Forge functions calculate results using caller-visible Jira evidence and Forge KVS stores assumptions and independent decisions.
