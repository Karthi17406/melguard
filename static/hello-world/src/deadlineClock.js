// Shared by Forge and React. All times and durations are UTC milliseconds.
// Only the clock advances. The conflict engine owns the original repair estimate.
const hour = 3600000;
const levels = ['OVERDUE','CRITICAL','APPROACHING','UNKNOWN','ON TRACK','COMPLETED'];

function classify(row,policy,now) {
    const remaining = row.deadline == null ? null : row.deadline-now;
    const stale = now-policy.asOf >= policy.staleMs;
    const expired = row.parts.some(p => !p.available && p.eta != null && p.eta < now);
    const elapsed = row.estimate != null && row.estimate < now && row.active === true;
    const uncertain = expired || elapsed || row.contradiction;
    const completion = uncertain ? null : row.estimate;
    const margin = completion == null || remaining == null ? null : row.deadline-completion;
    const minimumMiss = row.lowerBound != null && remaining != null && row.lowerBound > row.deadline;
    const warnings = [...row.gaps];
    const actions = new Set();
    const flight = row.flight && row.flight.departure >= now ? row.flight : null;
    const flightExpired = !!row.flight && !flight;
    const flightMargin = flight && !uncertain && row.readiness != null ? flight.departure-row.readiness : null;
    if (expired) warnings.push('Part ETA has passed without confirmed delivery.');
    if (elapsed) warnings.push('Estimated finish has passed. Verify actual progress.');
    if (stale) warnings.push('Stale snapshot. Refresh to verify current status.');
    if (!policy.valid) warnings.push('Invalid deadline warning thresholds.');
    const complete = !warnings.length && completion != null && remaining != null;
    let status = 'UNKNOWN';
    // An explicit verified completion must come from the server. Jira workflow
    // status and resolution time alone cannot supply this evidence.
    if (row.verifiedCompletion != null && row.active === false && !row.contradiction &&
        row.verifiedCompletion <= policy.asOf) status = 'COMPLETED';
    else if (row.active === true && remaining != null && !row.contradiction) {
        if (remaining < 0) status = 'OVERDUE';
        else if (minimumMiss || (policy.valid && remaining <= policy.criticalHours*hour)) status = 'CRITICAL';
        else if (complete) status = remaining <= policy.approachingHours*hour ||
            margin <= policy.criticalHours*hour ? 'APPROACHING' : 'ON TRACK';
    }

    if (row.missingDependency) actions.add('Investigate the missing dependency with maintenance planning.');
    if (expired || row.parts.some(p => p.delayed || (!p.available && p.eta == null))) {
        actions.add('Verify delivery and recorded availability with the parts team.');
    }
    if (row.active && (minimumMiss || elapsed || row.duration == null)) actions.add('Review the estimated repair duration and start constraints.');
    if (['CRITICAL','OVERDUE','APPROACHING'].includes(status)) actions.add('Review the deadline and available margin with maintenance planning.');
    if (warnings.length) actions.add('Verify the missing or inconsistent evidence before relying on this forecast.');
    if (flight && row.flightRisk === 'RED') actions.add('Review the projected departure conflict with flight operations.');
    if (flight && row.flightRisk === 'AMBER') actions.add('Review the insufficient departure buffer with flight operations.');
    if (flightExpired) actions.add('Refresh to check the next departure.');
    return { ...row,status,remaining,stale,complete,expired,completion,margin,flight,flightMargin,flightExpired,
        overdue:status === 'OVERDUE' ? -remaining : null,
        overrun:margin == null ? null : Math.max(0,-margin),
        minimumOverrun:minimumMiss ? row.lowerBound-row.deadline : null,
        warnings,actions:[...actions] };
}

module.exports = { classify,levels };
