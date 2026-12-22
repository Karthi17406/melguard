const { timestamp } = require('./conflict');
const { partState } = require('./operations');

// Keep absolute UTC times in the backend contract. Only scaling and clipping
// belong to the renderer. An untimed event is never plotted as "now".
function timeline(group, report, now) {
    const events = [];
    const add = (kind, key, label, at, end = null, conflict = false) => {
        events.push({ kind, key, label, at, end, conflict });
    };
    for (const repair of report.repairs) {
        add('repair', repair.key, repair.summary || repair.key, repair.start, repair.completion,
            repair.late || repair.overdue);
        add('deadline', repair.key, 'Maintenance deadline', repair.deadline, null, repair.late || repair.overdue);
    }
    for (const defect of group.defects) {
        if (defect.active === false) add('completed', defect.key, defect.summary, timestamp(defect.resolvedAt));
        if (defect.active == null) add('unknown', defect.key, 'Unknown defect status', null);
    }
    for (const item of group.parts) {
        const part = partState(item,now,timestamp);
        add('part', item.key, [part.name || item.key, part.available ? 'Available' : part.unconfirmed ?
            'Unconfirmed' : part.delayed ? 'Delayed' : 'ETA'].join(' · '), part.eta);
    }
    for (const flight of group.flights) {
        const departure = timestamp(flight.departure);
        if (departure == null || departure >= now) {
            add('flight', flight.key, flight.flightNumber || 'Departure', departure, null,
                flight.key === report.flight?.key && !!report.flightRisk);
        }
    }
    if (report.repairs.length || report.readiness == null) {
        add('ready', null, 'Estimated readiness', report.readiness);
    }
    if (report.delayMinutes > 0) {
        add('delay', report.flight.key, report.readiness == null ? 'Minimum delay' : 'Projected delay',
            report.flight.departure, report.flight.departure + report.delayMinutes * 60000, true);
    }
    return { aircraftId:group.aircraftId, model:report.model, severity:report.severity, events,
        focus:report.flightRisk ? report.flight.departure :
            report.repairs.find(r => r.late || r.overdue)?.deadline ?? report.readiness ?? now };
}

module.exports = { timeline };
