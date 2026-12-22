// Build the command center from the same user-visible snapshot as the engine.
// Never join a part to a defect based on an aircraft registration alone.
const deadlineWindowHours = 24;

function partState(part, now, parseTime) {
    const status = (part.availability?.trim() || part.status?.trim() || '');
    const available = /^available$/i.test(status);
    const eta = parseTime(part.eta);
    return {
        key: part.key, name: part.partName, status, eta, available,
        delayed: /^delayed$/i.test(status),
        // A missed estimate is evidence to check, not proof of a late delivery.
        unconfirmed: !available && eta != null && eta < now,
    };
}

function commandCenter(groups, reports, now, parseTime) {
    const attention = [];
    const deadlines = [];
    const parts = [];
    const flights = [];
    const horizon = now + deadlineWindowHours * 3600000;
    for (const report of reports) {
        const { aircraftId, severity, repairs, flight } = report;
        const overdue = repairs.some(item => item.overdue);
        if (severity === 'RED' || overdue) {
            attention.push({ aircraftId, severity, overdue, departure: flight?.departure });
        }
        for (const repair of repairs) {
            if (repair.deadline != null && repair.deadline <= horizon) {
                deadlines.push({ aircraftId, key:repair.key, deadline:repair.deadline,
                    engineer:repair.engineer, overdue:repair.overdue, late:repair.late });
            }
        }
        // Count an inventory item once, including when several repairs need it.
        // Unlinked parts may need investigation but cannot affect readiness.
        for (const item of groups.get(aircraftId).parts) {
            const part = partState(item, now, parseTime);
            if (!part.delayed && !part.unconfirmed) continue;
            const linked = repairs.filter(repair => repair.parts.some(p => p.key === part.key));
            parts.push({ ...part, aircraftId, requiredBy:linked.map(repair => repair.key) });
        }
        // Only the next flight is assessed. A missed deadline by itself does
        // not mean the flight is projected to depart late.
        if (report.flightRisk) {
            flights.push({ ...flight, aircraftId, severity:report.flightRisk,
                bufferMinutes:report.bufferMinutes, delayMinutes:report.delayMinutes,
                minimum: report.readiness == null });
        }
    }
    deadlines.sort((a,b) => a.deadline - b.deadline);
    parts.sort((a,b) => (a.eta ?? Infinity) - (b.eta ?? Infinity));
    flights.sort((a,b) => a.departure - b.departure);
    return { attention, deadlines, parts, flights, deadlineWindowHours };
}

module.exports = { partState, commandCenter };
