const { plan, prefix, keyFor, marked, slotsFor, enrich, preview } = require('./demo');
const { groupAircraft } = require('../static/hello-world/src/fleet');
const { evaluate, timestamp } = require('./conflict');

const stateKey = prefix + '-renewal';
const lockKey = stateKey + '-lock';
const clockKey = prefix + '-clock';
const target = ['deadline','eta','departure','deadline'];
const { createHash, randomUUID } = require('node:crypto');
const lifetime = 10 * 60 * 1000;
const markers = preview(0).flatMap((_,index) => slotsFor(index).map(slot => keyFor(index,slot)));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function renewalStatus(store) {
    const state = await store.get(stateKey);
    return { last:state?.last ?? null, pending:state?.pending ? {index:state.pending.index,anchor:state.pending.anchor} : null,
        anchor:await store.get(clockKey) ?? null };
}

// A label or aircraft ID alone cannot authorize an update. Check the immutable
// issue ID in the creation receipt, expected MGD type and exact demo marker.
function verify(issue, item) {
    const { receipt, marker, typeId, aircraftField, aircraftId } = item;
    const fields = issue?.fields;
    if (!receipt?.id || issue?.id !== receipt.id || !/^MGD-\d+$/.test(issue?.key) ||
        !fields || String(fields.issuetype?.id) !== typeId || fields[aircraftField] !== aircraftId ||
        !fields.summary?.startsWith('[MELGuard demo] ') || !marked(fields,marker) ||
        markers.some(other => other !== marker && marked(fields,other))) {
        throw new Error('Cannot verify ' + marker + '. Check the demo receipt, visibility, ID, type and marker. No unverified item will be changed.');
    }
}

// The preview has no server-side session. Rebuild its digest from Jira and KVS
// when the user confirms. Never accept field names, issue IDs or dates from the UI.
function authorize(snapshot) {
    if (!snapshot.config.canManage || !snapshot.config.canEdit) {
        throw new Error('Renewal requires administrator and Edit Issues permissions.');
    }
}

function revision(issue) {
    const updated = issue.fields.updated;
    if (timestamp(updated) == null) throw new Error('Missing or invalid Jira update timestamp on ' + issue.key + '. Refresh and check field access.');
    return updated;
}

// Ignore the one approved timestamp in the invariant hash. Its original and
// proposed values are checked separately, including on a lost Jira response.
function fingerprint(issue,item,receipt) {
    const f = issue.fields;
    const links = (f.issuelinks || []).map(link => [link.type?.id,link.inwardIssue?.key,link.outwardIssue?.key]).sort();
    return digest([item.marker,item.value,issue.id,issue.key,f.summary,f.status?.name,f.status?.statusCategory?.key,
        [...(f.labels || [])].sort(),links,item.field,receipt.id,receipt.index,receipt.position,
        receipt.model,receipt.origin,receipt.destination,
        item.columns.map(id => [id,id === item.field ? null : f[id]?.value ?? f[id] ?? null])]);
}

// MGD is a single-site installation. Fail closed on field drift for renewal
// only. Ordinary reads still discover Jira fields dynamically.
const verifiedFields = [
    {aircraftId:'customfield_10042',repairDuration:'customfield_10043'},
    {aircraftId:'customfield_10042',partName:'customfield_10048',eta:'customfield_10045'},
    {aircraftId:'customfield_10042',flightNumber:'customfield_10047',departure:'customfield_10046'},
];

async function assemble(snapshot,store,anchor,pending) {
    verifiedFields.forEach((required,index) => {
        for (const [key,id] of Object.entries(required)) {
            const matches = snapshot.mapping[index].fields.filter(f => f.key === key);
            if (matches.length !== 1 || matches[0].id !== id || matches[0].readOnlyCandidate) {
                throw new Error('Review the verified MGD mapping for ' + key + ' (' + id + ') before renewal.');
            }
        }
    });
    const seen = new Set();
    return Promise.all(preview(anchor).map(async ([first],index) => {
        const slots = slotsFor(index);
        const receipts = await Promise.all(slots.map(slot => store.get(keyFor(index,slot))));
        if (slots.length > 3 && !receipts[3] && snapshot.issues.some(i => marked(i.fields,keyFor(index,slots[3])))) {
            throw new Error('Missing receipt for the additional defect.');
        }
        const rows = plan(index,anchor,Boolean(receipts[3]));
        // Keep an interrupted 4.8.0 renewal bound to the original six-hour
        // ETA. Its approved fingerprint must still match before any write.
        if (pending && !pending.scheduleVersion && first.aircraftId === 'VT-MGH') {
            rows[1].eta = new Date(anchor+6*3600000).toISOString().replace('Z','+0000');
        }
        const items = rows.map((row,position) => {
            const receipt = receipts[position];
            const marker = keyFor(index,slots[position]);
            const entry = snapshot.mapping[position === 3 ? 0 : position];
            const matches = snapshot.issues.filter(issue => marked(issue.fields,marker));
            if (matches.length !== 1 || receipt?.index !== index || receipt.position !== position ||
                !receipt.id || seen.has(receipt.id)) {
                throw new Error('Missing or duplicate receipt or marker for ' + marker + '. Check the complete demo before renewal.');
            }
            seen.add(receipt.id);
            const issue = matches[0];
            const name = target[position];
            const field = entry.fields.find(f => f.key === name);
            const stored = name === 'deadline' && receipt.deadline != null && issue.fields[field?.id] == null;
            if (!stored && (!field || field.expectedType !== 'datetime' || !/^customfield_\d+$/.test(field.id))) {
                throw new Error('Check the Jira date-time mapping for ' + name + '.');
            }
            const item = { receipt,marker,typeId:entry.id,aircraftField:entry.fields.find(f => f.key === 'aircraftId')?.id,
                aircraftId:row.aircraftId,name,field:stored ? null : field.id,value:row[name],issue,
                columns:entry.fields.map(f => f.id).sort() };
            verify(issue,item);
            return item;
        });
        const records = snapshot.records.filter(r => r.aircraftId === first.aircraftId).map(r => ({...r}));
        if (records.length !== items.length || items.some(i => !records.some(r => r.id === i.receipt.id))) {
            throw new Error('Incomplete or overlapping demo records for ' + first.aircraftId + '.');
        }
        return {aircraftId:first.aircraftId,items,records};
    }));
}

function baseline(item) {
    return {id:item.receipt.id,hash:fingerprint(item.issue,item,item.receipt),updated:revision(item.issue),
        original:item.field ? item.issue.fields[item.field] ?? null : item.receipt.deadline};
}

function summarize(records,at,buffer) {
    const report = evaluate([...groupAircraft(records).values()][0],at,buffer);
    return {severity:report.severity,ready:report.readiness,warnings:report.warnings,
        repairs:report.repairs.map(r => ({key:r.key,completion:r.completion}))};
}

function signature(anchor,generated,buffer,entries) {
    return digest([anchor,generated,buffer,entries.map(e => [e.id,e.hash,e.updated,e.original])]);
}

async function previewRenewal({snapshot,store,now,bufferHours=2}) {
    authorize(snapshot);
    const anchor = await store.get(clockKey);
    const pending = (await store.get(stateKey))?.pending;
    if (!anchor || (pending && !pending.entries)) throw new Error('Review the missing or legacy renewal state before continuing.');
    const proposed = pending?.anchor ?? now;
    const batches = await assemble(snapshot,store,proposed,pending);
    const items = batches.flatMap(b => b.items);
    const entries = items.map(baseline);
    if (pending) {
        if (pending.entries.length !== items.length) throw new Error('Approved record set changed. Check the pending renewal.');
        if (pending.buffer !== bufferHours) throw new Error('Planning buffer changed during renewal. Review the pending operation.');
        items.forEach((item,i) => check(item,pending.entries[i],item.issue,item.receipt));
    }
    return buildReview({batches,now,proposed,anchor,pending,bufferHours,snapshot,items,entries});
}

async function buildReview({batches,now,proposed,anchor,pending,bufferHours,snapshot,items,entries}) {
    // Use the exact receipt snapshot that we validated. Re-reading storage for
    // enrichment here could mix evidence from different renewal operations.
    const receipts = new Map(items.map(item => [item.marker,item.receipt]));
    const rows = await Promise.all(batches.map(async batch => {
        await enrich(batch.records,{get:async key => receipts.get(key)});
        const changes = batch.items.map(item => ({key:item.issue.key,name:item.name,
            before:baseline(item).original,after:item.value,source:item.field ? 'Jira' : 'Demo receipt'}));
        const revised = batch.records.map(record => {
            const change = changes.find(c => c.key === record.key);
            return {...record,[change.name]:change.after};
        });
        const before = summarize(batch.records,now,bufferHours);
        // On recovery the schedule stays anchored to the approved time. Show
        // its current implications, including any ETAs that have since passed.
        const after = summarize(revised,now,bufferHours);
        // Show actual projected evidence at rehearsal time. Never change the
        // warning gate or mark the part available solely because its ETA passed.
        const rehearsal = !pending ? summarize(revised,proposed+30*60000,bufferHours) : null;
        return {aircraftId:batch.aircraftId,changes,before,after,rehearsal};
    }));
    return {anchor,generated:now,proposed,expires:now+lifetime,index:pending?.index ?? 0,
        operation:pending?.operation ?? signature(anchor,now,bufferHours,entries),
        count:items.length,jira:items.filter(i => i.field).length,rows,
        warnings:[...(snapshot.warnings || []),...(pending ? [
            'Resuming the original approved timestamps. Some changes may already be applied. Review any elapsed dates before continuing.'
        ] : [])],unavailable:snapshot.unavailable || [],
        blocked:!pending && rows.some(row => row.after.warnings.length > 0)};
}

function check(item,entry,issue,receipt) {
    verify(issue,item);
    if (!entry || entry.id !== receipt?.id || fingerprint(issue,item,receipt) !== entry.hash) {
        throw new Error('Cannot verify ' + item.issue.key + '. Receipt, mapping or planning inputs changed. Review before continuing.');
    }
    const current = item.field ? issue.fields[item.field] ?? null : receipt.deadline;
    const reached = timestamp(current) === timestamp(item.value);
    // Jira can change the updated timestamp on our own PUT. A KVS-only
    // deadline change must never change the Jira issue revision.
    const ownUpdate = item.field && entry.started && reached;
    const unchanged = current === entry.original && revision(issue) === entry.updated;
    const stored = !item.field && entry.started && reached && revision(issue) === entry.updated;
    if ((!unchanged && !ownUpdate && !stored) ||
        (entry.done && (!reached || revision(issue) !== entry.finalRevision))) {
        throw new Error(item.issue.key + ' changed since review. Stop and check Jira before continuing.');
    }
    return reached;
}

// Read in small groups to avoid bursting Jira requests. A direct issue read
// checks the current version even when JQL indexing is behind a manual edit.
async function inspect(items,entries,read,store,final=false) {
    for (let i=0;i<items.length;i+=4) {
        await Promise.all(items.slice(i,i+4).map(async (item,j) => {
            const entry = entries[i+j];
            const [live,receipt] = await Promise.all([read(item.receipt.id,item.columns),store.get(item.marker)]);
            const reached = check(item,entry,live,receipt);
            if (final && (!entry.done || !reached)) throw new Error('Incomplete reconciliation for ' + item.issue.key);
        }));
    }
}

async function renew({input,store,snapshot,read,update,now,bufferHours=2,clock=Date.now}) {
    authorize(snapshot);
    const size = preview(now).length;
    if (input?.approval !== 'RENEW MGD DEMO' || !Number.isInteger(input.index) ||
        input.index < 0 || input.index >= size || typeof input.operation !== 'string' ||
        !Number.isSafeInteger(input.generated)) throw new Error('Confirm a reviewed preview before updating.');
    const owner = randomUUID();
    // KVS has no conditional delete for ordinary keys. Stop well before the
    // two-minute TTL and leave an uncertain lease to expire instead of deleting it.
    const stop = clock()+90000;
    await store.set(lockKey,owner,{keyPolicy:'FAIL_IF_EXISTS',ttl:{value:2,unit:'MINUTES'}});
    async function guard() {
        if (await store.get(lockKey) !== owner || clock() >= stop) throw new Error('Renewal lock expired or ownership changed. Refresh to resume.');
    }
    try {
        const state = await store.get(stateKey) || {};
        const anchor = await store.get(clockKey);
        if (state.completed === input.operation && state.anchor === anchor) return {done:true,last:state.last};
        let pending = state.pending;
        if (!anchor || input.anchor !== anchor || input.index !== (pending?.index ?? 0) ||
            (pending && (input.operation !== pending.operation || bufferHours !== pending.buffer))) {
            throw new Error('Demo schedule changed. Refresh before retrying.');
        }
        if (input.generated > now || (!pending && input.generated <= anchor) ||
            now-input.generated >= lifetime) {
            throw new Error('Preview expired or invalid. Generate a fresh preview.');
        }
        const proposed = pending?.anchor ?? input.generated;
        const batches = await assemble(snapshot,store,proposed,pending);
        const items = batches.flatMap(b => b.items);
        if (pending && (items.length !== pending.entries.length ||
            items.some((item,i) => pending.entries[i].id !== item.receipt.id))) {
            throw new Error('The approved demo record set changed. Review the pending renewal.');
        }
        if (!pending) {
            const entries = items.map(baseline);
            if (signature(anchor,proposed,bufferHours,entries) !== input.operation) {
                throw new Error('Demo schedule changed since preview. Review a fresh preview.');
            }
            const review = await buildReview({batches,now:proposed,proposed,anchor,bufferHours,snapshot,items,entries});
            if (review.blocked || review.operation !== input.operation) throw new Error('Resolve planning warnings before renewal.');
            await inspect(items,entries,read,store);
            pending = {scheduleVersion:2,operation:input.operation,anchor:proposed,buffer:bufferHours,index:0,entries};
        }
        async function save() {
            await guard();
            await store.set(stateKey,{last:state.last ?? null,pending});
        }
        for (const item of batches[input.index].items) {
            const entry = pending.entries[items.indexOf(item)];
            if (!entry.started) {
                // A persisted intent lets a retry recognize a successful PUT
                // whose response never reached the resolver.
                entry.started = true;
                await save();
            }
            await guard();
            const [receipt,current] = await Promise.all([store.get(item.marker),read(item.receipt.id,item.columns)]);
            if (!check(item,entry,current,receipt)) {
                // Recheck ownership after the network reads. Jira and KVS
                // cannot share an atomic compare-and-update transaction.
                await guard();
                if (item.field) await update(item.receipt.id,{[item.field]:item.value});
                else await store.set(item.marker,{...receipt,deadline:item.value});
            }
            const live = await read(item.receipt.id,item.columns);
            if (!check(item,entry,live,await store.get(item.marker))) throw new Error('Change not yet visible. Resume to verify.');
            entry.done = true;
            entry.finalRevision = revision(live);
            await save();
        }
        if (input.index+1 < size) {
            pending.index++;
            await save();
            return {done:false,index:pending.index};
        }
        await inspect(items,pending.entries,read,store,true);
        await guard();
        // Keep the clock and completion receipt atomic even if the final
        // acknowledgement is lost. Replays receive the saved success result.
        await store.transact().set(clockKey,proposed).set(stateKey,{
            last:now,pending:null,completed:input.operation,anchor:proposed
        }).execute();
        return {done:true,last:now};
    } finally {
        if (await store.get(lockKey) === owner && clock() < stop) await store.delete(lockKey);
    }
}

module.exports = {renew,renewalStatus,previewRenewal};
