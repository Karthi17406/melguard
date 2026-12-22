# Install and try MELGuard in Jira Cloud

Open the installation link supplied with the submission as a site administrator. Select a disposable Jira Cloud site, review the permissions and install. As a Jira administrator, open **Settings → Apps → MELGuard**. Use synthetic data only. MELGuard supports planning decisions and cannot authorize dispatch or establish airworthiness.

## Option 1 · Launch interactive demo

Choose **Launch interactive demo** to open Overview with eight synthetic aircraft and 24 records. No MGD project, custom fields or work types are required. All nine views use the same synthetic snapshot. Jira links and writes are disabled.

1. Explore the VT-MGA dependencies in Fleet, the repair timeline in Maintenance Planner and the countdown in MEL Deadline Intelligence.
2. Open **What-If Simulator**, select **VT-MGA** and choose **Adjust scenario**. The pump arrives at hour six. A three-hour repair misses departure at hour seven by 120 minutes and the MEL deadline at hour eight by 60 minutes.
3. Click **-3h** under the pump ETA. Delay and breach fall to zero. Risk stays AMBER because the one-hour turnaround falls short of the two-hour buffer. Try another repair duration or departure to compare projected impact.
4. Choose **Pin alternative → Save pinned set**. Return to the same aircraft and **Load saved set** to inspect decision history. Changes are proposals and leave the fleet baseline intact.
5. In Conflicts open a recommendation, request approval and submit it. You can simulate either decision yourself. No person is contacted and no operational authorization is granted.
6. Choose **Reset demo** and confirm to restart the clock and discard session data. Reloading or switching workspaces also discards saved alternatives and simulated decisions.

## Option 2 · Configure workspace

Choose **Configure workspace** at launch or **Switch to live Jira workspace** from the demo. Live Rovo requires a configured Jira workspace and appropriate Rovo access.

Choose **Connect existing Jira project** to check an existing MGD project, or **Set up a Jira test project → Create the demo in Jira** for a dedicated test project. Only the key **MGD** is supported. If Jira hides an existing project, ask its administrator to check Browse Projects before creating anything. Resolve sign-in, permission or connection errors before retrying.

The checklist links to Jira settings. A Jira administrator configures the project manually. Select **Configure workspace** after each change to see what still needs attention. Keep contexts, schemes and screens specific to MGD. Reuse compatible fields and work types. Never modify a shared scheme or load synthetic issues into a real maintenance project.

1. Use an empty company-managed project with key MGD. If that key already contains real work, choose another site. In Jira administration create the work types below, associate them with the project's work type scheme, configure custom field contexts for MGD and the relevant types, and add them to Create, Edit and View screens. Names must match exactly. Give test users Browse Projects and visibility of all synthetic issues. Demo creation needs Create Issues, renewal needs Edit Issues, and setup requires MGD or Jira administration. The admin page itself requires Jira administration.
2. Add **Aircraft ID** as single-line text on all three types. For **Aircraft Defect** add **Repair Duration (Hours)** as number. For **Spare Part** add **Part Name** as text and **Spare Part ETA** as date-time. For **Upcoming Flight** add **Flight Number** as text and **Scheduled Departure** as date-time. Add **Maintenance Deadline** as date-time on Aircraft Defect for manual deadlines. See [additional mappings](../PHASE6.md). No custom field IDs should be copied from the developer site.
3. Choose **Configure workspace** to open **Overview**. For an existing project, skip demo creation. For a dedicated test project, expand **Demo setup**. On Overview expand Jira mappings and search results. Resolve missing fields, ambiguous Part Name mappings and required fields lacking defaults. Refresh. On a fresh empty project choose Load Demo Data, inspect the eight synthetic groups, leave the optional extra repair off and explicitly approve only the 24 previewed demo issues. Check the Jira search project = MGD against issue keys and counts. Wait for indexing before retrying. Never use creation to renew an existing demo.
4. For an old demo choose Renew demo schedule. Confirm the preview lists only receipt-backed synthetic issues, matching labels, IDs and types, unchanged links and no blockers. Record keys and old values. Cancel on any mismatch. Approve only if authorized, then refresh and compare the same keys to the preview. Do not edit unrelated records or change dates manually.

### Verify live functionality

The 24 issues created after approval are real Jira issues with synthetic content. Verify all 24 are visible before testing. If verification is pending, wait for indexing and refresh. The nine views and [Rovo checks](#rovo-acceptance) below require this Jira connection. Rovo also requires site access to the agent and can only use records visible to the signed-in user.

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
