# MELGuard Privacy Policy

**Developer** — [Karthi (@Karthi17406)](https://github.com/Karthi17406)

**Public contact** — [MELGuard GitHub Issues](https://github.com/Karthi17406/melguard/issues)

**Last updated** — 22 December 2026

MELGuard is an aviation maintenance planning app for Jira Cloud. This policy covers the installed Forge app. Features such as the Rovo Maintenance Assistant and extended decision history depend on the installed version and site settings.

## What MELGuard accesses and why

MELGuard uses the signed-in user's Jira permissions to read the MGD project. It checks project access, work types, field definitions and creation permissions to match Jira records to planning inputs and determine which actions are available.

| Information | How MELGuard uses it |
| --- | --- |
| Atlassian account ID, Jira permissions and administrator status | Identify the caller, keep saved plans separate and check who may submit or decide a review. |
| Jira site address, project and issue IDs, keys, types, summaries, labels, statuses, links, assignee details including display name, update and resolution times | Open source issues, group records, show assignments, identify dependencies and check for changes. |
| Aircraft identifiers and models, defect details, repair duration, deadlines, resource availability, part names, delivery estimates, flight numbers, routes and schedules | Calculate forecasts, explain conflicts and compare hypothetical changes. |
| Plan names, assumptions, review requests, reasons and decisions | Save alternatives and document internal planning decisions. |

Jira responses, issue summaries and text you enter can contain personal information. Avoid unnecessary names, sensitive information and credentials. The app can read project records during refresh, simulation, plan retrieval and assistant actions. The interface displays selected information from those reads.

## What is stored and who can see it

**Jira.** Source issues remain in Jira under your organization's controls. Authorized demo creation and schedule renewal can create or update synthetic Jira issues. Simulations do not update Jira issues.

**Forge Key-Value Store (KVS).** MELGuard uses Atlassian-hosted storage associated with the app installation.

- Configuration and demo records include field selections, issue references, creation receipts, schedule timestamps, renewal progress and evidence used to check changes.
- Saved alternatives include names and overrides. The current set is keyed by the user's Atlassian account ID and aircraft identifier. Loading it checks current access to the supporting records. Private in this context means the app separates users' saved sets.
- Internal reviews are shared with users who can access the relevant review and supporting Jira evidence. A different authorized administrator can record the first decision. The app stores account IDs, request and decision times, changes and outcomes.
- Where decision history is available, events can also contain actor IDs, plan and aircraft references, Jira keys, reasons, evidence fingerprints and before-and-after calculation summaries. The interface uses pseudonymous actor labels. Raw account IDs remain in storage. Changes in access or evidence can hide historical details without erasing them.

**Browser.** The interface may save your appearance preference in local storage. You can clear it through your browser's site-data controls. Temporary scenario edits are separate from explicitly saved alternatives and submitted reviews.

## Rovo and external processing

Where enabled, Atlassian Rovo processes your conversation and can call MELGuard's read-only actions with your account context and inputs such as an aircraft ID, issue key or proposed arrival time. Actions use the app's Jira access checks and calculation engine. Results can include issue references, dependencies, deadlines, forecasts, recommendations, comparisons of your saved alternatives and reasons for visible decisions. Consider who can see the conversation before using or sharing it.

MELGuard's actions do not write chat transcripts to KVS. Atlassian manages Rovo conversation processing separately. Rovo can use third-party hosted models. See [Atlassian's AI information](https://www.atlassian.com/trust/ai) and [Rovo data privacy guidance](https://support.atlassian.com/rovo/docs/rovo-data-privacy-and-usage-guidelines/).

The Forge app declares no external network egress and has no direct integration with an external AI or advertising service. Jira, Forge and optional Rovo process data as part of providing their services. If you open a GitHub issue, GitHub hosts the information you post and anyone can read it.

## Retention and deletion

MELGuard has no general automatic expiry period for saved plans, demo receipts, configuration or review history. Records can persist while the app is installed. Removing a pinned plan changes the working set. Save the revised set, including an empty set, to replace the current saved plans for that aircraft. Prior history and separately submitted decisions can remain. The app has no self-service history erasure control.

Uninstalling does not immediately erase all data. [Atlassian's Forge storage documentation](https://developer.atlassian.com/platform/forge/storage-reference/) describes a 28-day retention period after uninstall and a 21-day window to request recovery. Recovery is not guaranteed. These periods apply to Forge-hosted storage. Jira issues, browser preferences, Rovo conversations and support correspondence have separate controls.

## Privacy requests

To request access, correction or deletion of MELGuard data, contact your Jira site administrator privately. Identify the site, record type and request through your organization’s approved channel. Do not send passwords, API tokens or complete maintenance records. Do not post personal information in a public GitHub issue. Your Jira administrator can help identify the installation and handle requests concerning Jira issues and permissions. Requests concerning Atlassian account or Rovo data may also require Atlassian's assistance.

If developer assistance is needed, use the public contact above only to ask how to arrange a private conversation. Do not include your site address, account identifiers, issue keys or request details in the public message.

## Aviation use

MELGuard provides planning estimates. Check source records and assumptions independently. Its forecasts, assistant responses and internal decisions cannot certify airworthiness, extend a maintenance deadline, release an aircraft or authorize dispatch.
