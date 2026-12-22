// Count one conflict per affected deadline and one for the next departure
// (including a tight buffer). Warnings are evidence gaps, not extra incidents.
function exposure(report) {
    const complete = report.repairs.every(r=>r.deadline != null && r.completion != null);
    const misses = report.repairs.filter(r=>r.late || r.overdue).map(r=>r.key);
    const known = report.readiness != null && complete && !report.warnings.length;
    return {
        misses, breaches:known ? misses.length : null,
        conflicts:known && report.flight ? misses.length + Number(Boolean(report.flightRisk)) : null,
        delay:report.readiness != null || report.replacement ? report.delayMinutes : null,
        buffer:report.bufferMinutes,
        finish:report.readiness,
    };
}

function projectedImpact(original,proposed) {
    const before = exposure(original);
    const after = exposure(proposed);
    const difference = (a,b)=>Number.isFinite(a) && Number.isFinite(b) ? a-b : null;
    // A disappearing defect or a different deadline cannot establish recovery.
    const resolved = before.breaches == null || after.breaches == null ? null :
        before.misses.filter(key=>proposed.repairs.some(r=>r.key === key &&
            r.deadline === original.repairs.find(item=>item.key === key).deadline && !after.misses.includes(key))).length;
    const saved = difference(before.finish,after.finish);
    return {before,after,resolved,avoided:difference(before.delay,after.delay),
        bufferChange:difference(after.buffer,before.buffer),earlier:saved == null ? null : saved/60000};
}
module.exports = {projectedImpact};
