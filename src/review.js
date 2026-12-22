const { createHash } = require('node:crypto');

// Bind the request to the caller's visible evidence and recommendation, not
// a client-supplied issue list. A changed snapshot needs a fresh review.
// Exclude moving forecast times so a clock tick alone cannot invalidate it.
function attachReviewIds(report,group) {
    const revision = createHash('sha256').update(JSON.stringify([
        group.defects,group.parts,group.flights,report.bufferHours,report.severity,
    ])).digest('hex');
    for (const option of report.resolution.options) {
        option.reviewId = createHash('sha256').update(JSON.stringify([
            revision,option.title,option.cause,option.references,option.approval,
        ])).digest('hex');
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

async function review(store,report,canManage,accountId,{operation,reviewId}) {
    if (!accountId) throw new Error('Sign in to Jira.');
    const options = report.resolution.options;
    const option = options.find(item=>item.reviewId === reviewId);
    if (operation !== 'list' && !option) throw new Error('Evidence changed. Refresh before requesting review.');
    if (operation === 'submit') {
        await recordOnce(store,'request-'+reviewId,{by:accountId,at:Date.now(),changes:option.changes});
    } else if (['accept','decline'].includes(operation)) {
        const request = await store.get('request-'+reviewId);
        if (!canManage || !request || request.by === accountId) throw new Error('A different MGD or Jira administrator must review this request.');
        await recordOnce(store,'decision-'+reviewId,{by:accountId,at:Date.now(),operation});
    } else if (operation !== 'list') throw new Error('Unknown review operation.');
    const entries = [];
    for (const item of options) {
        const id = item.reviewId;
        const request = await store.get('request-'+id);
        if (!request) continue;
        const decision = await store.get('decision-'+id);
        entries.push({id,title:item.title,at:request.at,changes:request.changes,
            decidedAt:decision?.at ?? null,
            state:decision ? (decision.operation === 'accept' ? 'Accepted for planning' : 'Declined') : 'Pending',
            canReview:!decision && canManage && request.by !== accountId});
    }
    return entries;
}
module.exports = {attachReviewIds,review};
