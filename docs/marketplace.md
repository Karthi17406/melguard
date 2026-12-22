# MELGuard Marketplace preparation

**Draft for owner and legal review. Do not submit the judge registration.**

[Forge sharing rules](https://developer.atlassian.com/platform/forge/distribute-your-apps/) exclude apps submitted for listing or licensed in the manifest. Treat submission itself as the cutoff for relying on a judge link. The [Codegeist rules](https://codegeist2026.devpost.com/rules) require working installation access and accept a listing or review ticket URL for the Marketplace bonus. Separate entries must be substantially different. The rules do not expressly approve two identical registrations as evidence for one entry.

Ask the organizers in writing before registering anything else: “May a single Codegeist project use an unlicensed Forge ID for judge installation and a second Forge ID built from the identical commit for Marketplace review? Will that second ID’s ticket qualify for the same submission?” Preserve the answer and both IDs if approved. Do not enter two identical projects. Without confirmation prioritize judge access and omit this bonus.

## Listing copy

**MELGuard**

Trace aircraft maintenance delays from part arrival to departure.

**Short description**

Connect aircraft defects, spare parts and flights in Jira. Compare repair forecasts against recorded MEL deadlines and review alternatives.

**Full description**

A spare part can arrive before departure and still leave too little time to complete a repair. MELGuard brings the records behind that decision into a Jira administration page for aviation maintenance planners.

Open an aircraft to inspect the required part, blocking tasks, resource constraints and next flight. Follow source links to check the inputs. Compare projected completion against the flight and recorded maintenance deadline independently. Missing evidence is flagged for review.

Change a hypothetical arrival time, repair duration or departure. Compare up to eight pinned alternatives, examine delay and deadline effects, and save private assumptions. Submit a recommendation to a different administrator for internal planning review. Simulations leave Jira schedules unchanged.

Requires Jira Cloud administration access and the configured MGD project. MELGuard supports planning only. It cannot certify airworthiness, grant maintenance release or authorize dispatch.

### Three highlights and screenshot captions

1. **Trace a blocking part** — Expand an aircraft’s context graph to see which visible Jira records connect a repair to its required part and next flight.
2. **Compare two deadlines** — Inspect the departure and recorded MEL deadline together to see why moving a flight may leave a repair overdue.
3. **Measure a proposed change** — Compare original and proposed delay, maintenance finish and remaining conflicts before requesting human review.

Capture real Jira UI with synthetic data, hide identifiers and supply descriptive alt text. Use three 1840 × 900 primary images and 580 × 330 focused crops. Keep titles within 50 characters and captions and summaries within 220. Check the current [listing guidelines](https://developer.atlassian.com/platform/marketplace/marketplace-app-listing-principles/) and uploader before publishing. Obtain rights for every asset. Screenshots and logo still need owner approval.

## Partner and ticket procedure

1. Sign in to Marketplace with the publishing account. Create or join a [Marketplace Partner profile](https://developer.atlassian.com/platform/marketplace/creating-a-marketplace-listing/) with authority to publish. Provide real identity, business, support and security contacts. Complete required two-step verification, [identity and business checks](https://developer.atlassian.com/platform/marketplace/partner-due-diligence/) and any requested questionnaires. Provide payment and tax information only if required by the chosen commercial model.
2. Finalize public HTTPS support, terms, privacy and documentation pages. Check [cloud approval requirements](https://developer.atlassian.com/platform/marketplace/app-approval-guidelines/), [security requirements](https://developer.atlassian.com/platform/marketplace/security-requirements/) and [Privacy & Security disclosures](https://developer.atlassian.com/platform/marketplace/security-privacy-tab/). Validate installation, upgrade, uninstall, user data handling, incident response and vulnerability remediation. No certification is claimed.
3. Only with organizer confirmation and explicit owner authorization, open [Publish a new app](https://marketplace.atlassian.com/manage/apps/create). Choose the authorized partner and Forge app. Cross-check the production app ID against the approved Marketplace target. Stop if the judge ID is selected. Complete Jira Cloud compatibility, pricing, listing copy, assets, support, legal URLs, privacy and security questions, release notes and reviewer instructions. Include the MGD setup and synthetic walkthrough.
4. Have the authorized representative review and accept the applicable partner agreement and submit for approval. Save confirmation. Open the linked review request from the confirmation or Marketplace approval email. If necessary sign in as the submitter to [Ecosystem support](https://ecosystem.atlassian.net/servicedesk/customer/portals) → Requests → Created by me. Match the app, partner and submission date. Copy the actual approval request URL, verify organizer access and provide it in Devpost. If no request appears, contact Marketplace support with the submission receipt. A draft, generic support ticket or verification ticket is insufficient. Ticket timing is not guaranteed.

## Privacy notice draft

[Publisher legal name] provides MELGuard to Jira Cloud customers. Contact [privacy address]. Effective [date]. The app reads permitted MGD issue keys, summaries, statuses, assignment and link metadata, scheduling fields, project configuration and permissions to calculate forecasts and support review. Jira access uses the caller's identity. Forge storage holds field selections, synthetic issue receipts and schedules, account-linked private assumptions, review reasons, Jira references, timestamps, evidence fingerprints and calculation summaries. Review actor labels are pseudonymous. Raw account IDs remain stored for attribution. A theme preference may persist in browser local storage.

The manifest declares no external egress. Forge and Jira process application data. When Rovo is used, prompts and selected action results are handled by Atlassian services under the applicable site settings. Users should avoid personal or sensitive free text in plan names, prompts and reasons. Support correspondence may use separate systems the publisher must disclose before launch.

There is no general event expiry or self-service history erasure feature. Changing saved plans can leave historical events. Uninstall must not be described as immediate deletion. Before publication specify actual retention periods, deletion and access procedures, platform recovery periods, legal bases, subprocessors, transfer arrangements and applicable rights. Validate account-data reporting obligations. Direct requests to [privacy contact] and the customer's Jira administrator.

## End-user terms draft

[Publisher] permits authorized users of the subscribing organization to use MELGuard under [commercial terms] for internal scheduling support. Customers control their project configuration, data permissions and authorized reviewers. Use only data you are entitled to process. Demo writes create or update Jira records and should be limited to a dedicated test project.

Forecasts depend on supplied evidence. Qualified personnel must verify aircraft status, applicable maintenance limits and authorizations independently. A planning decision does not release an aircraft. Do not use this software to bypass maintenance or regulatory procedures. Access depends on Jira, Forge and optional Rovo availability. Before acceptance finalize fees, cancellation, ownership, support, warranties, liability, governing law, dispute procedures, termination, data retrieval and mandatory consumer rights with counsel.

## Support and permission disclosure

Follow the [installation and troubleshooting checklist](acceptance.md). For missing data verify Browse Projects, issue security, project key, work types, schemas and field contexts. For stale data refresh and confirm the UTC timestamp. For missing plans verify account, aircraft and visible sources. For a missing agent check site entitlement and admin settings. Send [support channel] the version, UTC time, steps and redacted screenshot. Never send API tokens, account IDs or operational records. Publish support hours and escalation contacts before listing.

- read:jira-work reads accessible work items and project and field metadata.
- write:jira-work permits approved synthetic creation and renewal. Simulation and agent actions do not write Jira issues.
- storage:app persists installation settings, receipts, plans and review events. Private saves use caller-specific keys. Review authority is checked server-side. History is an internal planning record with no regulatory or tamper-proof guarantee.
