const {createHash,randomUUID} = require('node:crypto');
const digest = value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Use installation storage for attribution. Only an opaque actor label crosses
// the bridge, so a timeline cannot be used as a directory of account IDs.
function event(actor,aircraftId,planId,revision,keys,from,to,reason,original,proposed) {
    const summary = row=>row && ({delay:row.delay ?? null,finish:row.completion ?? null,status:row.status});
    return {id:randomUUID(),actor,aircraftId,planId,revision,keys,at:Date.now(),from,to,
        reason:reason || '',original:summary(original),proposed:summary(proposed)};
}

function present(events) {
    return events.map(({actor,...item})=>({...item,
        actor:'Planner '+digest(actor).slice(0,8)}));
}

// Each private save appends a UUID-keyed batch in the same transaction as
// the legacy array and its current evidence marker. Keep historical outcomes
// hidden when their supporting snapshot no longer matches.
async function privateHistory(store,key,actor,aircraftId,result,plans,save,cursor) {
    // A cursor can only select a UUID inside this viewer's aircraft namespace.
    if (cursor !== undefined && (save || typeof cursor !== 'string' ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(cursor))) {
        throw new Error('Invalid history page.');
    }
    const prefix = 'history-v1-'+digest([actor,aircraftId])+'-';
    const head = prefix+'head';
    const previous = await store.get(head);
    const revision = result.revision;
    const keys = result.original.keys;
    let current = previous;
    if (save) {
        // Removing an earlier pin must not change the identity of later pins.
        const occurrences = new Map();
        const ids = plans.map(plan=>{
            const base = digest([aircraftId,plan.name,plan.changes]);
            const ordinal = occurrences.get(base) || 0;
            occurrences.set(base,ordinal+1);
            return digest([base,ordinal]);
        });
        const events = [];
        const add = (id,from,to,index)=>events.push(event(actor,aircraftId,id,revision,keys,from,to,'',
            result.comparison[0],result.alternatives[index]?.values));
        for (const id of previous?.ids || []) {
            if (!ids.includes(id)) add(id,'Saved','Superseded');
        }
        ids.forEach((id,index)=>{
            const exists = previous?.ids.includes(id);
            if (!exists) add(id,'Draft','Created',index);
            if (exists && revision !== previous.revision) add(id,'Saved','Evidence changed',index);
            add(id,exists ? (revision === previous.revision ? 'Saved':'Evidence changed') : 'Created','Saved',index);
        });
        const batch = randomUUID();
        current = {batch,revision,ids};
        await store.transact().set(key,plans).set(head,current)
            .set(prefix+batch,{events,previous:previous?.batch || null}).execute();
    }
    const history = [];
    let batch = cursor ?? current?.batch;
    // Bound each invocation while preserving access to the full chain.
    for (let i=0;batch && i<6;i++) {
        const page = await store.get(prefix+batch);
        if (!page) throw new Error('History changed. Reload saved plans.');
        history.unshift(...page.events.filter(item=>item.revision === revision && item.keys.every(k=>keys.includes(k))));
        batch = page.previous;
    }
    return {nextCursor:batch || null,history:present(history),stale:!!plans.length && current?.revision !== revision};
}

module.exports = {event,present,privateHistory,digest};
