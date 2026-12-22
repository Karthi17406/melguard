const { project, reserveFor } = require('./simulation');
const { timestamp } = require('./conflict');
const { settings } = require('./deadlines');

const hour = 3600000;
const iso = ms => new Date(ms).toISOString();

// Report only exact savings. A lower bound on a delay cannot be subtracted
// from another lower bound to obtain a reliable improvement.
function metrics(report) {
    const margins = report.repairs.map(r => r.deadline == null || r.completion == null ? null : (r.deadline-r.completion)/60000);
    return {
        completion:report.readiness,
        delay:report.readiness == null && !report.replacement ? null : report.delayMinutes,
        margin:margins.length && margins.every(Number.isFinite) ? Math.min(...margins) : null,
        status:report.severity,
        constraints:[...report.warnings,...(report.severity === 'GREEN' ? [] : [report.explanation])],
    };
}

function resolve(group, report, groups, now, buffer) {
    const options = [];
    const before = metrics(report);
    const policy = settings(now);
    const reserve = reserveFor(group,report,groups,now,buffer);
    const flight = report.flight;
    const repairs = report.repairs;
    const urgent = repairs.filter(r=>r.late || r.overdue || (r.deadline != null && policy.valid &&
        r.deadline-now <= policy.approachingHours*hour));
    const affected = report.flightRisk || urgent.length;
    const change = (key,field,ms) => [{key,field,value:iso(ms)}];

    function add(title,cause,action,approval,condition,changes=[],priority=0,missing=[]) {
        const result = changes.length ? project(group,report,changes,now,buffer,groups).simulated : report;
        const after = metrics(result);
        const movement = flight ? (result.flight.departure-flight.departure)/60000 : 0;
        after.movement = movement;
        const reduction = before.delay == null || after.delay == null ? null : before.delay-after.delay-movement;
        const gaps = [...new Set([...report.warnings,...missing])];
        const feasibility = !changes.length ? 'Review only' : report.warnings.length ? 'Evidence needed' : 'Conditional';
        options.push({title,cause,action,approval,condition,changes,after,reduction,gaps,feasibility,
            references:[...new Set([...report.keys,...(result.replacement?.keys || [])])],
            priority,rank:changes.length ? (report.warnings.length ? 1 : 2) : 0});
    }

    if (report.warnings.length) add('Request maintenance information','Missing or contradictory information',
        'Reconcile the flagged fields and blocking links with the issue owners. Refresh before replanning.',
        'Maintenance data owner','Use confirmed Jira evidence only.',[],2);
    if (urgent.length || report.flightRisk === 'RED') {
        const critical = urgent.some(r=>r.late || r.overdue || r.deadline-now <= policy.criticalHours*hour);
        add('Escalate to maintenance control',urgent.length ? urgent.map(r=>r.key+
            (r.overdue ? ' overdue' : r.late ? ' projected MEL violation' : ' approaching MEL deadline')).join(', ') :
            'Flight departs before maintenance can finish','Send the evidence and confirm ownership of the response.',
            'Maintenance control and operations','All MEL limits remain in force.',[],critical ? 4 : 1);
    }
    const seen = new Set();
    for (const repair of repairs) {
        const due = repair.late || repair.overdue;
        for (const part of repair.parts) {
            if (seen.has(part.key) || part.available || !(part.delayed || part.unconfirmed || (affected && part.eta > now))) continue;
            seen.add(part.key);
            const cause = part.key + (part.unconfirmed ? ' unconfirmed arrival' : part.delayed ? ' delayed delivery' : ' pending delivery');
            const proposed = part.eta > now ? change(part.key,'eta',now) : [];
            add('Expedite delivery · '+part.key,cause,'Confirm the earliest delivery with logistics. Preview assumes immediate availability.',
                'Logistics and maintenance control','Confirm transport and receiving inspection.',proposed,due ? 2 : 0,['Confirmed expedited ETA']);
            add('Investigate an approved supplier · '+part.key,cause,'Check approved stock, traceability and delivery time.',
                'Procurement and quality','No substitute is assumed approved.',[],0,['Approved supply and ETA']);
        }
        if (repair.prerequisites.length) add('Review task order · '+repair.key,'Maintenance dependencies · '+repair.prerequisites.join(', '),
            'Check independent work for parallel scheduling. Preserve all blocking links.','Maintenance planner',
            'The estimate already overlaps independent work.');
        for (const [field,label] of [['engineerAt','qualified engineer'],['hangarAt','hangar']]) {
            if (!(repair.resources[field] > now)) continue;
            add('Investigate another '+label+' · '+repair.key,label+' availability limits the start',
                'Check alternative availability from now. Confirm assignment before changing the plan.',
                'Maintenance resource coordinator','Verify qualifications, tooling and capacity.',change(repair.key,field,now),due ? 2 : 0,
                ['Confirmed '+label+' reservation']);
        }
    }
    if (report.flightRisk) {
        const cause = report.flightRisk === 'RED' ? 'Insufficient repair time before departure' : 'Insufficient operational buffer';
        const target = report.readiness == null ? null : report.readiness + buffer*hour + 60000;
        const clear = target && Number.isFinite(new Date(target).getTime()) && group.flights.every(item=>item.key === flight.key || (timestamp(item.departure) != null && (timestamp(item.departure)<now || timestamp(item.departure)>target)));
        add('Coordinate flight rescheduling',cause,'Review a departure beyond readiness and the planning buffer. Compare total schedule movement.',
            'Flight operations and scheduling','Moving departure does not recover the original slot or change MEL limits.',
            clear ? change(flight.key,'departure',target) : [],0,clear ? ['Revised departure slot'] : ['Confirmed readiness and clear rotation window']);
        add('Investigate replacement aircraft',cause,'Confirm the nominated aircraft, crew, route and availability.',
            'Fleet control and flight operations','Maintenance remains due on the original aircraft.',
            reserve ? [{key:flight.key,field:'replacement',value:reserve.aircraftId}] : [],0,
            reserve ? ['Return rotation and release'] : ['Visible nominated reserve with matching model, origin and schedule']);
    }
    // Order urgent reviews first, then feasibility and measured benefit.
    // Prefer fewer unresolved evidence gaps and residual constraints on ties.
    options.sort((a,b)=>b.priority-a.priority || b.rank-a.rank ||
        (b.reduction ?? -Infinity)-(a.reduction ?? -Infinity) || a.gaps.length-b.gaps.length ||
        a.after.constraints.length-b.after.constraints.length || a.title.localeCompare(b.title,'en'));
    return {before,options,reserve};
}

module.exports = {resolve,metrics};
