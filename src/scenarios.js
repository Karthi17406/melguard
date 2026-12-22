const { projectedImpact } = require('./impact');
const { simulate, project, validate } = require('./simulation');
const { metrics } = require('./resolution');
const { timeline } = require('./timeline');

function validatePlans(aircraftId, plans, synthetic = false) {
    if (!Array.isArray(plans) || plans.length > 8) throw new Error('Compare up to eight alternatives.');
    for (const plan of plans) {
        if (!plan || typeof plan.name !== 'string' || !plan.name.trim() || plan.name.length > 120 ||
            Object.keys(plan).some(key=>!['name','changes'].includes(key))) throw new Error('Invalid plan name.');
        validate({aircraftId,changes:plan.changes},synthetic);
    }
}

// All rows are evaluated against one caller-visible snapshot and one clock.
// Never reuse old outcomes when re-opening saved assumptions.
function comparePlans(groups,input,plans,now,buffer,synthetic = false) {
    validatePlans(input.aircraftId,plans,synthetic);
    const group = groups.get(input.aircraftId);
    const result = simulate(group,input,now,buffer,groups,synthetic);
    const {original,simulated} = result;
    result.projected = projectedImpact(original,simulated);
    function row(report,changes) {
        const values = metrics(report);
        const movement = original.flight && report.flight ? (report.flight.departure-original.flight.departure)/60000 : null;
        const total = values.delay == null || movement == null ? null : Math.max(0,values.delay+movement);
        const baseline = metrics(original).delay;
        const approvals = new Set(changes.map(({field})=>({
            departure:'Flight operations and scheduling',replacement:'Fleet control and flight operations',
            eta:'Logistics and maintenance control',engineerAt:'Resource coordinator',hangarAt:'Resource coordinator',
        }[field] || 'Maintenance control')));
        return {...values,movement,total,reduction:baseline == null || total == null ? null : baseline-total,
            approvals:[...approvals],flight:report.flight,allocation:report.replacement?.aircraftId || report.aircraftId};
    }
    result.comparison = [row(original,[]),row(simulated,input.changes)];
    // Keep the existing impact card consistent with the original-slot column.
    result.impact.delayReduction = result.comparison[1].reduction;
    result.alternatives = plans.map(plan=>{
        try {
            const {revised,simulated:report} = project(group,original,plan.changes,now,buffer,groups);
            return {name:plan.name,report,line:timeline(revised,report,now),values:row(report,plan.changes)};
        } catch {
            // A stale saved alternative must not suppress valid current results.
            return {name:plan.name,error:'Stale or inaccessible assumptions. Remove this plan and refresh.'};
        }
    });
    return result;
}
module.exports = {comparePlans,validatePlans};
