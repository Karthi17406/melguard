// This module has no Forge dependencies. Both dashboard and single-aircraft reads
// calculate from the same permission-filtered snapshot, with one UTC clock per run.
const { partState, commandCenter } = require('./operations');
const HOUR = 3600000;
const order = ['RED', 'AMBER', 'UNKNOWN', 'GREEN'];

const { timestamp } = require('../static/hello-world/src/timestamp');

function evaluate(group, now, bufferHours = 2) {
    if (!Number.isFinite(bufferHours) || bufferHours < 0 || !Number.isFinite(now)) throw new Error('Invalid planning parameters.');
    const warnings = new Set();
    const warn = message => warnings.add(message);
    const { aircraftId, defects, flights, parts } = group;
    const records = [...defects, ...parts, ...flights];
    const models = [...new Set(records.map(item => item.model).filter(Boolean))];
    if (models.length > 1) warn('Conflicting aircraft models.');
    if (!defects.length) warn('No visible defect history to assess.');
    const future = [];
    for (const flight of flights) {
        const departure = timestamp(flight.departure);
        if (departure == null) warn(flight.key + ' · Missing or invalid departure.');
        else if (departure >= now) future.push({ key: flight.key, number: flight.flightNumber, departure,
            origin:flight.origin, destination:flight.destination });
    }
    const flight = future.sort((a,b) => a.departure - b.departure)[0] || null;
    if (!flight) warn('No future flight scheduled or visible.');
    else if (!flight.number?.trim()) warn(flight.key + ' · Missing flight number.');

    const byId = new Map(records.map(item => [String(item.id), item]));
    const byKey = new Map(records.map(item => [item.key, item]));
    const estimates = new Map();
    const visiting = new Set();
    const cyclic = new Set();
    let uncertain = false;
    // Independent repairs run in parallel. A Jira Blocks edge adds a prerequisite.
    // Keep known completions even when another repair is missing data.
    function estimate(defect) {
        if (estimates.has(defect.id)) return estimates.get(defect.id);
        if (visiting.has(defect.id)) {
            // Summing durations around a cycle would turn the traversal order into
            // an arbitrary delay. Keep each member's independent constraints only.
            const path = [...visiting];
            path.slice(path.indexOf(defect.id)).forEach(id => cyclic.add(id));
            warn(defect.key + ' · Circular repair dependency.');
            return null;
        }
        visiting.add(defect.id);
        // Keep evidence scoped to this repair. Consumers must not have to
        // parse display text or inherit a different defect's data gaps.
        const issues = [];
        const problem = message => {
            issues.push(message);
            warn(defect.key + ' · ' + message);
        };
        let dependencyGap = false;
        if (!defect.summary?.trim()) problem('Missing defect summary.');
        const deadline = timestamp(defect.deadline);
        if (deadline == null) problem('Missing or invalid maintenance deadline.');
        const duration = defect.repairDuration;
        const validHours = Number.isFinite(duration) && duration >= 0;
        if (!validHours) problem('Missing or invalid repair duration.');
        const constraint = defect.startAfter == null ? now : timestamp(defect.startAfter);
        if (constraint == null) problem('Invalid repair start constraint.');
        // Track a provable lower bound independently from the exact estimate.
        // A missing ETA cannot make a nine-hour repair fit a six-hour window.
        let earliestStart = Math.max(now, constraint ?? now);
        let startKnown = constraint != null;
        // Resource times are independent lower bounds. Earlier availability cannot
        // override a mandatory start, a prerequisite or a required part.
        const resources = {};
        for (const [field,label] of [['engineerAt','engineer'],['hangarAt','hangar']]) {
            if (defect[field] == null) continue;
            const at = timestamp(defect[field]);
            if (at == null) {
                problem('Invalid ' + label + ' availability.');
                startKnown = false;
            } else {
                resources[field] = at;
                earliestStart = Math.max(earliestStart,at);
            }
        }
        if (defect.deadlineConflict) problem('Jira and demonstration deadlines disagree.');
        const dependencies = new Set();
        if (defect.missingDependency) dependencies.add(undefined);
        for (const link of defect.links || []) {
            if (link.blocks || link.relationship === 'is blocked by') dependencies.add(byKey.get(link.key));
        }
        for (const id of defect.partIds || []) dependencies.add(byId.get(String(id)));
        if (defect.partReference) dependencies.add(byKey.get(defect.partReference.trim().toUpperCase()));
        const required = [];
        const prerequisites = [];
        for (const item of dependencies) {
            if (!item) {
                dependencyGap = true;
                problem('Required dependency is missing or inaccessible.');
                startKnown = false;
            } else if (parts.includes(item)) {
                const part = partState(item, now, timestamp);
                const { available, eta } = part;
                required.push(part);
                if (!part.name?.trim() || item.partNameConflict) problem(item.key + ' · Verify required part name.');
                if (!available && eta == null) {
                    problem(item.key + ' has no valid part ETA.');
                    startKnown = false;
                } else if (!available) {
                    earliestStart = Math.max(earliestStart, eta);
                    if (part.unconfirmed) {
                        problem(item.key + ' ETA has passed. Confirm availability or update the ETA.');
                        startKnown = false;
                    }
                }
            } else if (defects.includes(item) && item.active === false) {
                continue;
            } else if (defects.includes(item) && item.active === true) {
                prerequisites.push(item.key);
                const prior = estimate(item);
                if (prior?.completion == null) startKnown = false;
                if (prior && !(cyclic.has(defect.id) && cyclic.has(item.id))) earliestStart = Math.max(earliestStart, prior.earliestCompletion);
            } else {
                dependencyGap = true;
                problem('Unverified dependency ' + item.key);
                startKnown = false;
            }
        }
        if (!required.length && defect.requiresPart !== false) {
            dependencyGap = true;
            problem('Confirm the required part or explicitly set Requires Spare Part to No.');
            startKnown = false;
        }
        if (required.length && defect.requiresPart === false) {
            problem('Requires Spare Part is No but a linked part blocks the repair.');
        }
        const start = startKnown ? earliestStart : null;
        const end = validHours ? earliestStart + duration * HOUR : null;
        const validEnd = end != null && Number.isFinite(new Date(end).getTime());
        if (end != null && !validEnd) problem('Invalid repair completion.');
        const completion = startKnown && validEnd ? end : null;
        // Without a valid duration, only the earliest possible start is established.
        const earliestCompletion = validEnd ? end : earliestStart;
        const result = { key: defect.key, resources, issues, dependencyGap, summary: defect.summary, engineer: defect.engineer,
            status:defect.status, startAfter:defect.startAfter == null ? null : constraint, prerequisites,
            duration: validHours ? duration : null, start, completion, earliestCompletion, deadline, parts: required,
            overdue: deadline != null && deadline < now,
            late: deadline != null && earliestCompletion > deadline };
        visiting.delete(defect.id);
        estimates.set(defect.id, result);
        return result;
    }
    for (const defect of defects) {
        if (defect.active === true) estimate(defect);
        else if (defect.active == null) {
            uncertain = true;
            warn(defect.key + ' · Unknown defect status.');
        }
    }
    // Surface the longest blocking repair first, not the first Jira search hit.
    const repairs = [...estimates.values()].sort((a,b) => b.earliestCompletion - a.earliestCompletion);
    const lowerBound = repairs.reduce((latest, item) => Math.max(latest, item.earliestCompletion), now);
    const readiness = !defects.length || uncertain || repairs.some(item => item.completion == null) ? null : lowerBound;
    const delay = flight ? Math.max(0, (lowerBound - flight.departure) / 60000) : 0;
    const bufferMinutes = flight && readiness != null ? (flight.departure - readiness) / 60000 : null;
    const reasons = [];
    if (delay) reasons.push(`Repairs extend ${readiness == null ? 'at least ' : ''}${Number(delay.toFixed(2)) || '<0.01'} min past departure.`);
    for (const item of repairs) {
        if (item.overdue || item.late) reasons.push(item.key + (item.overdue ? ' is overdue.' : ' finishes after its deadline.'));
    }
    const inBuffer = flight && repairs.length && !delay && (readiness != null || lowerBound > now)
        && flight.departure - lowerBound <= bufferHours * HOUR;
    const flightRisk = delay ? 'RED' : inBuffer ? 'AMBER' : null;
    if (inBuffer) {
        reasons.push(`Readiness is within the ${bufferHours} h planning buffer or later.`);
    }
    const severity = delay ? 'RED' : reasons.length ? 'AMBER' : warnings.size ? 'UNKNOWN' : 'GREEN';
    const actions = [];
    if (warnings.size) actions.push('Verify missing or inconsistent Jira data.');
    if (repairs.some(item => item.overdue || item.late)) actions.push('Review deadline exposure with maintenance planning.');
    if (repairs.some(item => item.parts.some(part => part.delayed || part.unconfirmed))) {
        actions.push('Confirm the latest delivery estimate with the parts team.');
    }
    if (flightRisk) actions.push('Review repair estimates and part availability.', 'Coordinate with flight operations.');
    return { aircraftId, model: models.length === 1 ? models[0] : null, severity, readiness, flight,
        repairs, flightRisk, bufferMinutes, bufferHours, delayMinutes: delay || (bufferMinutes == null ? null : 0),
        keys: records.map(item => item.key), warnings: [...warnings], actions,
        explanation: reasons.join(' ') || (warnings.size ? 'Insufficient data for a reliable assessment.' : 'No conflict detected in visible records.') };
}

function assess(groups, now, bufferHours) {
    const evidence = [...groups.values()].map(group => evaluate(group, now, bufferHours));
    evidence.sort((a,b) => order.indexOf(a.severity) - order.indexOf(b.severity)
        || (a.flight?.departure ?? Infinity) - (b.flight?.departure ?? Infinity));
    const counts = Object.fromEntries(order.map(level => [level, evidence.filter(row => row.severity === level).length]));
    return { evidence, watch: commandCenter(groups, evidence, now, timestamp), counts: { ...counts, total: evidence.length } };
}

module.exports = { assess, evaluate, timestamp };
