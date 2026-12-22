const {event,present} = require('./history');
const { createHash } = require('node:crypto');

// Bind the request to the caller's visible evidence and recommendation, not
// a client-supplied issue list. A changed snapshot needs a fresh review.
// Exclude moving forecast times so a clock tick alone cannot invalidate it.
function attachReviewIds(report,group,groups) {
    const revision = createHash('sha256').update(JSON.stringify([
        group.defects,group.parts,group.flights,report.bufferHours,report.severity,
    ])).digest('hex');
    for (const option of report.resolution.options) {
        const evidence = [revision,option.title,option.cause,option.references,option.approval];
        // A reserve can lose eligibility without changing any original issue.
        // Keep existing IDs for ordinary recommendations.
        const swap = option.changes.find(c=>c.field === 'replacement');
        if (swap && groups) evidence.push(groups.get(swap.value));
        option.reviewId = createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
    }
}

// KVS holds the request and its independent review separately. Conditional
// creation keeps retries idempotent and prevents competing decisions.
async function recordOnce(store,key,value) {
    try {
        await store.set(key,value,{keyPolicy:'FAIL_IF_EXISTS'});
    } catch (error) {
        if (!await store.get(key)) throw error;
    }
}

async function review(store,report,canManage,accountId,{operation,reviewId,reason=''}) {
    if (!accountId) throw new Error('Sign in to Jira.');
    const options = report.resolution.options;
    const option = options.find(item=>item.reviewId === reviewId);
    if (operation !== 'list' && !option) throw new Error('Evidence changed. Refresh before requesting review.');
    if (typeof reason !== 'string' || reason.length > 300) throw new Error('Invalid decision reason.');
    const record = (from,to)=>event(accountId,report.aircraftId,reviewId,reviewId,option.references,
        from,to,reason.trim(),report.resolution.before,option.after);
    if (operation === 'submit') {
        await recordOnce(store,'request-'+reviewId,{by:accountId,at:Date.now(),changes:option.changes,event:record('Draft','Submitted')});
    } else if (['accept','decline'].includes(operation)) {
        const request = await store.get('request-'+reviewId);
        if (!canManage || !request || request.by === accountId) throw new Error('A different MGD or Jira administrator must review this request.');
        await recordOnce(store,'decision-'+reviewId,{by:accountId,at:Date.now(),operation,event:record('Submitted',operation === 'accept'?'Approved':'Rejected')});
    } else if (operation !== 'list') throw new Error('Unknown review operation.');
    const entries = [];
    for (const item of options) {
        const id = item.reviewId;
        const request = await store.get('request-'+id);
        if (!request) continue;
        const decision = await store.get('decision-'+id);
        entries.push({id,title:item.title,at:request.at,changes:request.changes,
            history:present([request.event,decision?.event].filter(Boolean)),
            decidedAt:decision?.at ?? null,
            state:decision ? (decision.operation === 'accept' ? 'Accepted for planning' : 'Declined') : 'Pending',
            canReview:!decision && canManage && request.by !== accountId});
    }
    return entries;
}
// Existing request keys are hashes with no aircraft index. Page the fixed
// prefix and recheck every source against the caller's current Jira snapshot.
// Never return stale free text, original assumptions or action permissions.
async function historicalReviews(store,report,accountId,cursor) {
    if (!accountId) throw new Error('Sign in to Jira.');
    if (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length>4096)) {
        throw new Error('Invalid history page.');
    }
    const current = new Set(report.resolution.options.map(option=>option.reviewId));
    const visible = new Set(report.keys);
    let query = store.query().where('key',{condition:'BEGINS_WITH',values:['request-']}).limit(10);
    if (cursor) query = query.cursor(cursor);
    const {results,nextCursor} = await query.getMany();
    const entries = [];
    for (const {key,value} of results) {
        const item = value.event;
        if (!item || item.aircraftId !== report.aircraftId || key !== 'request-'+item.planId ||
            current.has(item.planId) || !item.keys?.length || !item.keys.every(k=>visible.has(k))) continue;
        const decision = await store.get('decision-'+item.planId);
        entries.push({id:item.planId,at:item.at,keys:item.keys,stale:true,canReview:false,
            decidedAt:decision?.at ?? null,
            outcome:!decision ? 'Pending at expiry' : decision.operation === 'accept' ? 'Previously accepted' : 'Previously declined'});
    }
    return {entries,nextCursor:nextCursor || null};
}
module.exports = {attachReviewIds,review,historicalReviews};
