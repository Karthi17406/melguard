// UTC hour offsets from the installation's first approved load. All three Jira
// records share one stable aircraft identity. No updates to existing issues.
const scenarios = [
    // ID, model, defect, part, ETA, duration, deadline, departure, origin, destination
    ['VT-MGA','Airbus A320','Hydraulic pump leak','Hydraulic pump',6,3,8,7,'DEL','BOM'],
    ['VT-MGB','Boeing 737','Weather radar fault','Radar processor',5,4,11,8,'BLR','DEL'],
    ['VT-MGC','Airbus A321','Landing light failure','Landing light assembly',4,2,5,11,'MAA','COK'],
    ['VT-MGD','Airbus A320neo','Cabin fan vibration','Recirculation fan',6,2,10,9,'BOM','HYD'],
    ['VT-MGE','Boeing 787','Galley heater fault','Heater module',7,2,12,10.5,'DEL','DXB'],
    ['VT-MGF','Airbus A321neo','Seat control fault','Seat controller',4,1,8,12,'COK','BLR'],
    ['VT-MGG','ATR 72','Cabin lighting fault','LED module',5,1,9,13,'HYD','GOI'],
    // Allow the delivery estimate to pass during staging. The normal conflict
    // engine will ask for confirmation unless Jira reports the part available.
    ['VT-MGH','Airbus A350','Display unit fault','Display unit',0.25,2,11,15,'DEL','SIN'],
];
const prefix = 'melguard-intel-v1';
const keyFor = (index, slot) => prefix + '-' + index + '-' + slot;
// Team-managed layouts can omit Labels. In that case include the same unique
// marker in the generated summary. Only a KVS receipt can establish ownership.
function marked(fields, marker) {
    return fields.labels?.includes(marker) || fields.summary?.endsWith(' [' + marker + ']');
}

const slots = ['defect','part','flight'];

const slotsFor = index => index === 1 ? [...slots, 'independent'] : slots;

function plan(index, anchor, extended = false) {
    const [aircraftId,model,summary,partName,eta,repairDuration,deadline,departure,origin,destination] = scenarios[index];
    const time = hours => new Date(anchor + hours * 3600000).toISOString().replace('Z','+0000');
    const flightNumber = 'MG' + (801 + index);
    const rows = [
        { aircraftId, model, summary, repairDuration, deadline:time(deadline) },
        { aircraftId, model, summary:partName, partName, eta:time(eta) },
        { aircraftId, model, summary:flightNumber + ' ' + origin + ' – ' + destination,
            flightNumber, origin, destination, departure:time(departure) },
    ];
    if (extended && index === 1) {
        rows.push({aircraftId, model, summary:'Independent cabin panel repair', repairDuration:9, deadline:time(11)});
    }
    return rows;
}

function preview(anchor) {
    return scenarios.map((_, i) => plan(i, anchor));
}

async function reserve(store, key, value) {
    try {
        await store.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch (error) {
        if (await store.get(key)) throw new Error('Another load reserved ' + key + '. Refresh and retry.');
        throw error;
    }
}

// One scenario per invocation limits Forge runtime. A durable reservation precedes
// each POST. After a lost response only reconcile by exact marker, never repost blindly.
async function seed({ index, store, snapshot, create, now, extended = false }) {
    if (!Number.isInteger(index) || !scenarios[index]) throw new Error('Invalid demo index.');
    const { mapping, issues, records } = snapshot;
    const key = prefix + '-clock';
    let anchor = await store.get(key);
    if (!anchor) {
        anchor = now;
        await reserve(store, key, now);
    }
    const rows = plan(index, anchor, extended);
    const created = [];
    const skipped = [];
    let unverified = 0;
    const markers = slotsFor(index).map(slot => keyFor(index,slot));
    if (records.some(row => row.aircraftId === rows[0].aircraftId && !markers.some(marker => marked(row,marker)))) {
        throw new Error('Existing non-demo aircraft ' + rows[0].aircraftId + ' would overlap this scenario. No changes made to it.');
    }
    for (const [position,row] of rows.entries()) {
        const marker = markers[position];
        const entry = mapping[position === 3 ? 0 : position];
        const receipt = await store.get(marker);
        const matches = issues.filter(issue => marked(issue.fields,marker));
        const summary = '[MELGuard demo] ' + row.aircraftId + ' · ' + row.summary;
        const taggedSummary = summary + ' [' + marker + ']';
        if (matches.length > 1 || matches.some(issue => String(issue.fields.issuetype.id) !== entry.id ||
            (receipt?.id ? receipt.id !== issue.id : ![summary,taggedSummary].includes(issue.fields.summary)))) {
            throw new Error('Review conflicting Jira demo marker ' + marker + '.');
        }
        if (receipt?.id) {
            // Search can lag after a POST. A stored ID prevents a duplicate, but
            // it does not prove that this user can still see the issue.
            if (!matches.length) unverified++;
            skipped.push(marker);
            continue;
        }
        if (!receipt && matches.length) throw new Error('Unrecognized Jira marker ' + marker + '. Review before creating demo data.');
        if (receipt && !matches.length) throw new Error('Pending creation for ' + marker + '. Wait for Jira indexing and retry. If still missing, verify the prior request before clearing its reservation.');
        const metadata = { index, position, model: row.model };
        for (const name of ['deadline','origin','destination']) {
            if (row[name] && !entry.fields.some(field => field.key === name && field.writable)) metadata[name] = row[name];
        }
        if (matches.length) {
            await store.set(marker, { ...receipt, id: matches[0].id });
            skipped.push(marker);
            continue;
        }
        const fields = { project:{ key:'MGD' }, issuetype:{ id:entry.id }, summary };
        if (entry.canLabel === false) fields.summary = taggedSummary;
        else fields.labels = [prefix,marker];
        for (const field of entry.fields) {
            if (field.readOnlyCandidate) throw new Error('Choose a validated Part Name field first.');
            if (field.writable && row[field.key] != null) fields[field.id] = row[field.key];
        }
        await reserve(store, marker, metadata);
        let issue;
        try {
            issue = await create(fields);
        } catch (error) {
            // A definitive rejection is safe to retry. Network/5xx outcomes are uncertain.
            if ([400,401,403,404,422,429].includes(error.status)) await store.delete(marker);
            throw new Error(`${marker} · ${error.message} Created in this step: ${created.join(', ') || 'none'}.`);
        }
        if (!issue?.id || !issue.key) throw new Error('Creation response incomplete for ' + marker);
        await store.set(marker, { ...metadata, id:issue.id });
        created.push(issue.key);
    }
    return { created, skipped:skipped.length, unverified };
}

// Only report aggregate visibility to an administrator. Never expose a hidden
// issue's key, summary or metadata through the installation's demo receipts.
async function demoVisibility(issues,store) {
    if (!await store.get(prefix + '-clock')) return null;
    const seen = new Set(issues.map(issue => issue.id));
    const receipts = await Promise.all(scenarios.flatMap((_,i) =>
        slotsFor(i).map(slot => store.get(keyFor(i,slot)))));
    const recorded = receipts.filter(row => row?.id);
    return {
        recorded:recorded.length,
        pending:receipts.filter(row => row && !row.id).length,
        missing:recorded.filter(row => !seen.has(row.id)).length,
    };
}

async function enrich(records, store) {
    // Join only receipts whose issue IDs are already visible to this Jira user.
    const visible = new Map(records.map(row => [row.id,row]));
    await Promise.all(scenarios.map(async ([aircraftId], index) => {
        const names = slotsFor(index);
        if (!records.some(item => item.aircraftId === aircraftId && names.some(slot => marked(item,keyFor(index,slot))))) return;
        const receipts = await Promise.all(names.map(slot => store.get(keyFor(index,slot))));
        // An installation receipt is shared across users. Only the caller's
        // Jira snapshot can authorize either endpoint of a dependency.
        const types = ['Aircraft Defect','Spare Part','Upcoming Flight','Aircraft Defect'];
        const verified = receipts.map((receipt,position) => {
            const candidate = visible.get(receipt?.id);
            if (receipt?.index !== index || receipt.position !== position ||
                candidate?.type !== types[position] || candidate.aircraftId !== aircraftId ||
                !marked(candidate,keyFor(index,names[position]))) return null;
            return candidate;
        });
        receipts.forEach((receipt,position) => {
            const row = verified[position];
            if (!row) return;
            row.verifiedDemo = true;
            row.demoSlot = names[position];
            if (receipt.deadline && row.type === 'Aircraft Defect') {
                // Never mask a malformed Jira value by filling in the demo date.
                row.demoDeadline = row.deadline == null;
                row.deadlineConflict = !row.demoDeadline && Date.parse(row.deadline) !== Date.parse(receipt.deadline);
            }
            for (const name of ['model','deadline','origin','destination']) {
                if (receipt[name] && row[name] == null) row[name] = receipt[name];
            }
            if (position === 3 && row.requiresPart == null) row.requiresPart = false;
            if (position === 0) {
                // A receipt supplies the default, while an explicit Jira No must
                // reach the engine alongside the part link so it can flag the conflict.
                if (row.requiresPart == null) row.requiresPart = true;
                row.partIds = verified[1] ? [verified[1].id] : [];
                if (!verified[1]) row.missingDependency = true;
            }
        });
    }));
}

module.exports = { seed, enrich, preview, prefix, demoVisibility, plan, slotsFor, keyFor, marked };
