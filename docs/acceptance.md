# Judge installation and live acceptance

Use a disposable Jira Cloud site and synthetic records only. Record the site role, app version, UTC time, visible issue count, result and sanitized screenshots for each check. These are expected results pending a live run.

## Owner and judge setup

1. After production deployment open [Developer Console](https://developer.atlassian.com/console/myapps/), choose the existing MELGuard app → Distribution → Edit. Verify the production version, Jira selection, contact and support details, absence of licensing and Marketplace submission. For judges outside the owner organization choose Sharing, save and copy the installation link. Anyone with the link or app ID could install while external sharing is on. Keep it available through judging. See [Forge distribution](https://developer.atlassian.com/platform/forge/distribute-your-apps/).
2. In a separate browser profile, a non-contributor site administrator opens that generated link, selects a Jira Cloud site, reviews permissions and installs. Confirm it appears under Manage apps. A Jira administrator opens Settings → Apps → MELguard. Record whether a fresh install works. Do not substitute the development settings URL.
3. Use an empty company-managed project with key MGD. If that key already contains real work, choose another site. In Jira administration create the work types below, associate them with the project's work type scheme, configure custom field contexts for MGD and the relevant types, and add them to Create, Edit and View screens. Names must match exactly. Give test users Browse Projects and visibility of all synthetic issues. Demo creation needs Create Issues, renewal needs Edit Issues, and setup requires MGD or Jira administration. The admin page itself requires Jira administration.
4. Add **Aircraft ID** as single-line text on all three types. For **Aircraft Defect** add **Repair Duration (Hours)** as number. For **Spare Part** add **Part Name** as text and **Spare Part ETA** as date-time. For **Upcoming Flight** add **Flight Number** as text and **Scheduled Departure** as date-time. Add **Maintenance Deadline** as date-time on Aircraft Defect for manual deadlines. See [additional mappings](../PHASE6.md). No custom field IDs should be copied from the developer site.
5. On Overview expand Jira mappings and search results. Resolve missing fields, ambiguous Part Name mappings and required fields lacking defaults. Refresh. On a fresh empty project choose Load Demo Data, inspect the eight synthetic groups, leave the optional extra repair off and explicitly approve only the 24 previewed demo issues. Check the Jira search project = MGD against issue keys and counts. Wait for indexing before retrying. Never use creation to renew an existing demo.
6. For an old demo choose Renew demo schedule. Confirm the preview lists only receipt-backed synthetic issues, matching labels, IDs and types, unchanged links and no blockers. Record keys and old values. Cancel on any mismatch. Approve only if authorized, then refresh and compare the same keys to the preview. Do not edit unrelated records or change dates manually.

## Nine-view test

Open Chrome DevTools → Console, clear it and preserve the log. Repeat key flows in both themes and at widths 390, 768 and 1440 px using device emulation. Tab through controls, use Enter to open nodes and Escape to close dialogs. Check wrapping, contrast, time-grid scrolling, focus return and console exceptions.

1. **Overview** — Refresh and compare last synced UTC to Jira. Cycle Manual to Every 5 min. Watch DevTools Network for one refresh after five minutes plus up to 30 seconds. Hide the tab for one interval and return. Check a single catch-up refresh. Temporarily set Network offline, refresh and verify the stale warning and unchanged timestamp. Restore online, retry and return to Manual.
2. **Fleet** — Open VT-MGA → Aircraft context graph. Expand the repair and blocking part, open its Jira link and match the source key, ETA and aircraft. Check Explore in What-If selects the same aircraft.
3. **Defects** — Match summary, status, duration and recorded deadline to the issue. Verify missing evidence is visible.
4. **Spare Parts** — Compare ETA and availability against Jira. An elapsed ETA alone cannot prove arrival.
5. **Flight Schedule** — Verify the next visible future flight and UTC departure.
6. **Maintenance Planner** — Check timeline, board and list. Inspect repair order and visible dependencies. Independent tasks can overlap.
7. **MEL Deadline Intelligence** — Check countdown progression, threshold, overdue and incomplete states against the source deadline.
8. **Conflicts** — Inspect cause, linked issues, proposed changes and limits. With two authorized Jira administrators submit one recommendation as A. Confirm A cannot decide it. As B accept with a reason. Decline a different submission and verify both outcomes survive reload. After an authorized demo renewal changes evidence, open Historical reviews → Check past reviews and page through results. Old decisions must be stale with no approval controls.
9. **What-If Simulator** — For the synthetic +6 h part, 3 h repair, +7 h flight and +8 h deadline, expect +9 h finish, 120 min delay and 60 min deadline breach. Move only the simulated ETA three hours earlier. Expect +6 h finish, zero delay, one matched breach resolved and a 60 min departure buffer. Verify the default two-hour threshold still shows risk. Pin eight alternatives, refresh, save, reload, use as proposal and reset. Check Decision history and Load earlier events after seven saves. Confirm a different account cannot load the private plans. Compare Jira history before and after simulation.

## Rovo acceptance

Confirm Rovo Chat is available to each test account and the site administrator permits agents. In Jira open Chat → Agents and select MELGuard Maintenance Assistant. If unavailable record the site access limitation. Do not claim agent verification. Use a private session, fresh synthetic records and no sensitive prompts.

| Ask | Compare against |
|---|---|
| Which aircraft requires immediate maintenance attention? | maintenance-context and Overview priorities |
| Why is VT-MGA projected to experience a flight delay? | maintenance-context and Fleet dependencies, part key and departure |
| What happens if the required spare part arrives three hours earlier? | forecast-eta and Simulator. Supply exact UTC ETA, registration and issue key when prompted |
| Which maintenance deadlines are at risk? | maintenance-context and deadline queue. Check truncation |
| What alternative plans have been saved? | saved-options and the caller's saved set by position |

Inspect action details if available. Require issue references, matching calculations and explicit uncertainty. Repeat under restricted Jira visibility. Compare Jira issue histories and saved plans before and after. Do not record a pass based only on an agent name or plausible prose.
