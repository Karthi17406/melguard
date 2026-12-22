const { evaluate, timestamp } = require('./conflict');
const { timeline } = require('./timeline');

function checkObject(input, allowed) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(key => !allowed.includes(key))) throw new Error('Unsupported scenario input.');
}

function validate(input, synthetic = false) {
    checkObject(input, ['aircraftId','changes']);
    if (typeof input.aircraftId !== 'string' || input.aircraftId.length > 80 ||
        !/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(input.aircraftId)) throw new Error('Invalid Aircraft ID.');
    if (!Array.isArray(input.changes) || input.changes.length > 100) throw new Error('Invalid scenario changes.');
    const seen = new Set();
    for (const change of input.changes) {
        checkObject(change, ['key','field','value']);
        const {key,field,value} = change;
        if (typeof key !== 'string' || !(synthetic ? /^SAMPLE-\d+$/ : /^MGD-\d+$/).test(key) ||
            !['eta','repairDuration','startAfter','engineerAt','hangarAt','departure','replacement'].includes(field) || seen.has(key + field)) {
            throw new Error('Invalid or repeated planning field.');
        }
        seen.add(key + field);
        if (field === 'replacement') {
            if (typeof value !== 'string' || value.length > 80 || !/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(value)) throw new Error('Invalid replacement.');
        } else if (field === 'repairDuration') {
            if (!Number.isFinite(value) || value < 0 || value > 8760) throw new Error('Repair duration must be between 0 and 8760 hours.');
        } else if (timestamp(value) == null) throw new Error('Enter a valid date and time with a UTC offset.');
    }
}

// Only overlay the permitted properties on copies of records from the caller's
// own snapshot. A shared part is updated once for all dependent repairs.
function apply(group, changes, report, now) {
    const defects = group.defects.map(item => ({...item}));
    const parts = group.parts.map(item => ({...item}));
    const flights = group.flights.map(item => ({...item}));
    const linked = new Set(report.repairs.flatMap(repair => repair.parts.map(item => item.key)));
    for (const {key,field,value} of changes) {
        if (field === 'departure' || field === 'replacement') {
            if (key !== report.flight?.key) throw new Error('Next flight changed. Refresh before comparing.');
            if (field === 'departure') {
                if (timestamp(value) < now || flights.some(f => f.key !== key && timestamp(f.departure) >= now &&
                    timestamp(f.departure) <= timestamp(value))) throw new Error('Choose a future departure before the following flight.');
                flights.find(item => item.key === key).departure = value;
            }
        } else if (field === 'eta') {
            const part = parts.find(item => item.key === key);
            if (!part || !linked.has(key)) throw new Error('Part is no longer linked to an active repair. Refresh the planner.');
            part.eta = value;
            // An explicit hypothetical arrival is distinct from a stale Jira ETA.
            part.availability = timestamp(value) <= now ? 'Available' : 'Expected';
        } else {
            const defect = defects.find(item => item.key === key && item.active === true);
            if (!defect) throw new Error('Repair missing, inaccessible or resolved. Refresh the planner.');
            defect[field] = value;
        }
    }
    return { ...group, defects, parts, flights };
}

function compare(before, after) {
    const difference = (a,b) => a == null || b == null ? null : a - b;
    const exact = before.readiness != null && after.readiness != null;
    return {
        minutesSaved: exact ? (before.readiness - after.readiness) / 60000 : null,
        delayReduction: exact ? difference(before.delayMinutes,after.delayMinutes) : null,
        from:before.severity, to:after.severity,
        deadlineChanges:after.repairs.map(item => {
            const prior = before.repairs.find(r => r.key === item.key);
            return { key:item.key, before:difference(item.deadline,prior.completion),
                after:difference(item.deadline,item.completion) };
        }),
    };
}

// For a fixed set of durations and constraints, moving one arrival later cannot
// improve readiness. Search at millisecond precision, re-running the engine each time
// so shared dependencies and prerequisite chains remain in the calculation.
function recommendations(group, report, now, bufferHours) {
    const suggestions = [];
    if (!report.flight || report.warnings.length || !report.flightRisk) return suggestions;
    const linked = new Map(report.repairs.flatMap(r => r.parts.map(p => [p.key,p])));
    for (const [key,part] of linked) {
        if (part.available || part.eta == null) continue;
        const canFinish = time => {
            const revised = apply(group,[{key,field:'eta',value:new Date(time).toISOString()}],report,now);
            const candidate = evaluate(revised,now,bufferHours);
            return candidate.readiness != null && candidate.readiness <= report.flight.departure;
        };
        if (!canFinish(now)) {
            suggestions.push({ key, latest:null, reason:'Even immediate availability cannot avoid the delay. Check other repairs and start constraints.' });
            continue;
        }
        let low = now;
        let high = report.flight.departure;
        while (high - low > 1) {
            const middle = Math.floor((low + high) / 2);
            if (canFinish(middle)) low = middle;
            else high = middle;
        }
        const latest = canFinish(high) ? high : low;
        suggestions.push({key, latest, earlierMinutes:Math.max(0,(part.eta-latest)/60000)});
    }
    return suggestions;
}

// A planner must explicitly nominate a reserve in Jira. Matching model alone
// cannot establish availability. Keep the original aircraft's MEL exposure.
function reserveFor(group, report, groups, now, bufferHours) {
    const flight = group.flights.find(item => item.key === report.flight?.key);
    const candidate = groups?.get(flight?.reserve?.trim().toUpperCase());
    if (!candidate || candidate.aircraftId === group.aircraftId || !report.model?.trim() || !flight.origin?.trim() || !flight.flightNumber?.trim()) return null;
    const check = evaluate(candidate,now,bufferHours);
    if (check.model !== report.model || check.warnings.length || check.severity !== 'GREEN' ||
        check.flight.origin !== flight.origin || check.flight.departure <= report.flight.departure + bufferHours*3600000 ||
        check.readiness > report.flight.departure) return null;
    return {aircraftId:candidate.aircraftId,ready:check.readiness,keys:check.keys};
}

function project(group, original, changes, now, bufferHours, groups) {
    const revised = apply(group,changes,original,now);
    const simulated = evaluate(revised,now,bufferHours);
    const swap = changes.find(item => item.field === 'replacement');
    if (swap) {
        const reserve = reserveFor(group,simulated,groups,now,bufferHours);
        if (!reserve || reserve.aircraftId !== swap.value) throw new Error('Replacement lacks current matching Jira evidence.');
        simulated.replacement = reserve;
        simulated.delayMinutes = 0;
        simulated.bufferMinutes = (simulated.flight.departure-reserve.ready)/60000;
        simulated.flightRisk = simulated.bufferMinutes <= bufferHours*60 ? 'AMBER' : null;
        simulated.warnings.push('Verify rotation, return time, capacity, crew and release with flight operations.');
        simulated.severity = simulated.flightRisk || simulated.repairs.some(r=>r.late || r.overdue) ? 'AMBER' : 'UNKNOWN';
        simulated.explanation = 'Conditional allocation to '+reserve.aircraftId+'. Maintenance times remain for '+group.aircraftId+'.';
    }
    return {revised,simulated};
}

function simulate(group, input, now, bufferHours = 2, groups, synthetic = false) {
    validate(input,synthetic);
    if (!group || group.aircraftId !== input.aircraftId) throw new Error('Aircraft missing or inaccessible.');
    const original = evaluate(group,now,bufferHours);
    const {revised,simulated} = project(group,original,input.changes,now,bufferHours,groups);
    return { now, original, simulated, impact:compare(original,simulated),
        recommendations:simulated.replacement ? [] : recommendations(revised,simulated,now,bufferHours),
        timelines:[timeline(group,original,now),timeline(revised,simulated,now)] };
}

module.exports = { simulate, validate, project, reserveFor };
