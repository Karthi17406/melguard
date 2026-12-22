const { timestamp } = require('./conflict');
const { classify } = require('../static/hello-world/src/deadlineClock');

// These configurable windows are demonstration planning settings. There is no
// implicit legal deferral period. An invalid configuration cannot yield ON TRACK.
function settings(asOf,env=process.env) {
    const hours = (input,fallback) => input == null ? fallback :
        String(input).trim() === '' ? NaN : Number(input);
    const criticalHours = hours(env.DEADLINE_CRITICAL_HOURS,2);
    const approachingHours = hours(env.DEADLINE_APPROACHING_HOURS,24);
    const valid = Number.isFinite(criticalHours) && Number.isFinite(approachingHours) &&
        criticalHours >= 0 && criticalHours < approachingHours;
    return {asOf,criticalHours:valid ? criticalHours : null,approachingHours:valid ? approachingHours : null,
        valid,staleMs:5*60000};
}

// Follow visible prerequisites to include indirect parts. Deduplicate shared
// parts and avoid recursing indefinitely when Jira contains a dependency cycle.
function dependencies(root,repairs) {
    const visited = new Set();
    const parts = new Map();
    function visit(repair) {
        if (!repair || visited.has(repair.key)) return;
        visited.add(repair.key);
        for (const part of repair.parts) if (!parts.has(part.key)) {
            parts.set(part.key,{...part,via:repair.key === root.key ? null : repair.key});
        }
        for (const key of repair.prerequisites) visit(repairs.get(key));
    }
    visit(root);
    return {parts:[...parts.values()],visited};
}

// Build one row per visible defect from the SAME assessment as the planner.
// Keep ungrouped defects in the queue for data-quality investigation.
function deadlines(records,assessment,now,env) {
    const policy = settings(now,env);
    const reports = new Map(assessment.evidence.map(report => [report.aircraftId,{
        report,repairs:new Map(report.repairs.map(r => [r.key,r]))
    }]));
    const rows = [];
    for (const defect of records) {
        if (defect.type !== 'Aircraft Defect') continue;
        const {report,repairs} = reports.get(defect.aircraftId) || {};
        const repair = repairs?.get(defect.key);
        const {parts,visited} = dependencies(repair,repairs);
        const active = ['new','indeterminate'].includes(defect.statusCategory) ? true :
            defect.statusCategory === 'done' ? false : null;
        const deadline = timestamp(defect.deadline);
        const gaps = new Set();
        if (!report) gaps.add('Missing or invalid aircraft registration.');
        if (deadline == null) gaps.add('Missing or invalid maintenance deadline.');
        if (active == null) gaps.add('Unknown defect status.');
        if (active === false) gaps.add('Jira closed. Maintenance completion is unverified.');
        const resolution = timestamp(defect.resolvedAt);
        const inconsistent = defect.resolvedAt != null &&
            (active !== false || resolution == null || resolution > now);
        if (inconsistent) gaps.add('Resolution timestamp contradicts workflow or snapshot time.');
        if (defect.deadlineConflict) gaps.add('Jira and stored demonstration deadlines disagree.');
        let missingDependency = !!defect.missingDependency;
        for (const key of visited) {
            const prerequisite = repairs.get(key);
            if (prerequisite.dependencyGap) missingDependency = true;
            for (const message of prerequisite.issues) {
                gaps.add(key === defect.key ? message : key + ' · ' + message);
            }
        }
        if (active && repair?.completion == null) gaps.add('Repair completion cannot be established.');
        const row = {
            key:defect.key,summary:defect.summary,aircraftId:defect.aircraftId,active,deadline,
            source:defect.demoDeadline ? 'Forge demo' : defect.deadline != null ? 'Jira' : 'Unavailable',
            demo:!!defect.verifiedDemo,contradiction:!!defect.deadlineConflict || inconsistent,
            // No approved maintenance completion evidence is mapped in MGD.
            // Leave this unset until a verified, defect-specific source exists.
            verifiedCompletion:null,estimate:repair?.completion ?? null,lowerBound:repair?.earliestCompletion ?? null,
            duration:repair?.duration ?? null,requiresPart:defect.requiresPart,parts,missingDependency,
            prerequisites:repair?.prerequisites || [],gaps:[...gaps],
            readiness:report?.readiness ?? null,flight:report?.flight ?? null,
            schedulingRisk:report?.severity || 'UNKNOWN',flightRisk:report?.flightRisk ?? null,
            bufferHours:report?.bufferHours ?? null
        };
        rows.push(classify(row,policy,now));
    }
    return {policy,rows};
}

module.exports = { deadlines,settings };
