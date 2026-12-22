# MEL Deadline Intelligence • local Phase 5B.2

Planning support only. The thresholds below are demonstration defaults. They do not define permitted deferrals, regulatory MEL compliance, airworthiness or dispatch authorization.

[Light](light.png) · [Dark with evidence](dark.png) · [Narrow viewport](mobile.png)

The screenshots use an offline bridge and the existing eight demonstration scenarios anchored to 15 December 2026 at 12:00 UTC. The connection label identifies this offline preview. They are not evidence of deployment or of current Jira or Forge values.

## Inputs and classification

The dashboard resolver builds one row per visible defect from the existing assessment. It does not scan Jira a second time. Aircraft risk remains the snapshot classification. Deadline status is computed per defect and can change as the clock advances. The next departure margin uses aircraft readiness across all repairs. Maintenance margin uses the individual repair finish. A lower bound is labeled as a minimum rather than an exact forecast.

The server reads DEADLINE_CRITICAL_HOURS (default 2) and DEADLINE_APPROACHING_HOURS (default 24). Both must be finite, nonnegative hours with critical strictly below approaching. Invalid configuration raises an evidence warning and prevents threshold-dependent classifications. PLANNING_BUFFER_HOURS remains independent. No Forge variable was changed.

* OVERDUE requires an active defect with a trusted deadline earlier than now.
* CRITICAL includes a proven projected miss or time remaining at or below the critical threshold. A due time exactly equal to now is critical. A proven risk retains its evidence gaps.
* UNKNOWN covers unverified activity, contradictory dates, missing deadlines and insufficient forecasts without an established risk. A stale snapshot cannot establish ON TRACK.
* APPROACHING covers remaining time at or below the approaching threshold, or a nonnegative maintenance margin at or below the critical threshold. Zero margin does not imply an overrun.
* ON TRACK requires complete, fresh deadline evidence and adequate margin. A flight can still be at risk.
* COMPLETED is reserved for independently verified completion evidence. There is no approved source in the current MGD model. A Done status or resolution time alone cannot establish completion.

Jira dates take precedence. A missing value may use a matching receipt for a visible, correctly marked demo defect. Malformed Jira values remain invalid. Disagreement is flagged. Hidden dependencies are represented by a generic evidence gap. The six existing field mappings and optional-field diagnostics remain unchanged.

## Manual checks after an authorized development release

1. Open MEL Deadline Intelligence. Check the UTC sync time, local timezone, planning windows and counts. Compare defect totals to the same user's visible Jira records. Do not expect the offline example dates on a live site.
2. Filter by a summary card. Search by aircraft, defect, part key and flight key. Compare urgency and time remaining. Clear filters and expand a record. Verify linked evidence, source and margin. Use a narrow window, keyboard and both Jira themes.
3. Check that countdowns advance without periodic Jira calls and the repair finish stays fixed. When an unconfirmed ETA passes the dependent estimate becomes uncertain. A passed departure is removed and refresh is suggested. At five minutes the snapshot is stale. Returning to a visible tab after that point requests a refresh. A failed refresh uses the existing access and retry screen.
4. Open planner and verify the aircraft filter. Return, expand the same aircraft, open the simulator and verify its selected registration. Use Reset Scenario and compare issue history. Do not renew any dates.
5. Compare authorized and restricted accounts in a controlled development installation. Verify that a hidden dependency yields a generic warning without a hidden part ID, key or receipt details in the response. Confirm a fully visible relationship remains intact.

Phase 5B.1 deployed acceptance, receipt and renewal state verification remain open. No live configuration or schedule changes are part of this change.
