// Forge supplies identity as a separate argument. Ignore model-provided
// identities, URLs, JQL and operations. Each branch has a fixed read path.
async function calculate(api,mode,input,context) {
    const actor = context?.accountId;
    const unavailable = {error:'Insufficient accessible evidence. Check Jira permissions and inputs.'};
    if (!actor) return unavailable;
    try {
        const {aircraftId,partKey,eta} = input;
        if (mode === 'simulate') {
            const result = await api.scenario({aircraftId,changes:[{field:'eta',key:partKey,value:eta}]});
            // Only report a numerical overrun when both timestamps are known.
            const deadlineImpact = report=>report.repairs.map(r=>({key:r.key,
                breachMinutes:r.deadline == null || r.completion == null ? null :
                    Math.max(0,(r.completion-r.deadline)/60000)}));
            return {hypothetical:true,aircraftId,partKey,eta,
                originalDeadlines:deadlineImpact(result.original),proposedDeadlines:deadlineImpact(result.simulated),
                proposedRisk:result.simulated.severity,keys:result.original.keys,asOf:result.now,
                projected:result.projected,remaining:result.simulated.warnings};
        }
        if (mode === 'plans') {
            const {plans,stale,skipped} = await api.library({aircraftId},actor);
            const result = await api.scenario({aircraftId,changes:[],plans});
            const decisions = await api.reviewAction({aircraftId,operation:'list'},actor);
            return {hypothetical:true,keys:result.original.keys,stale,skipped,
                alternatives:result.alternatives.map((item,index)=>({position:index+1,
                    delayFromOriginalSlot:item.values?.total ?? null,margin:item.values?.margin ?? null,
                    status:item.values?.status || 'Unknown'})),
                decisions:decisions.map(d=>({title:d.title,state:d.state,reason:d.history?.find(e=>
                    ['Approved','Rejected'].includes(e.to))?.reason || 'No reason recorded'}))};
        }
        if (mode !== 'context') return unavailable;
        const {evidence,deadlines,now} = await api.dashboard();
        const selected = evidence.filter(row=>!aircraftId || row.aircraftId === aircraftId);
        if (!selected.length) return unavailable;
        const rows = selected.slice(0,20).map(r=>({
            aircraftId:r.aircraftId,keys:r.keys,status:r.severity,forecast:r.explanation,
            delayMinutes:r.readiness == null ? null : r.delayMinutes,departure:r.flight?.departure,
            gaps:r.warnings,repairs:r.repairs.map(task=>({key:task.key,completion:task.completion,
                prerequisites:task.prerequisites,parts:task.parts.map(({key,eta,available})=>({key,eta,available})),
                deadline:task.deadline,deadlineStatus:deadlines.rows.find(item=>item.key===task.key)?.status})),
            recommendations:r.resolution.options.slice(0,3).map(o=>({title:o.title,keys:o.references,netMinutes:o.reduction})),
        }));
        return {asOf:now,rows,truncated:selected.length>rows.length};
    } catch {
        return unavailable;
    }
}
// Resolve the site through Jira itself. Never build a link from an agent
// input or expose a key that was not returned by a permission-checked read.
async function answer(api,mode,input,context,readSite) {
    const result = await calculate(api,mode,input,context);
    if (result.error || !readSite) return result;
    const keys = result.keys || result.rows.flatMap(row=>[
        ...row.keys,...row.recommendations.flatMap(option=>option.keys),
    ]);
    try {
        const site = new URL(await readSite());
        if (site.protocol !== 'https:' || !site.hostname.endsWith('.atlassian.net')) return result;
        const sources = [...new Set(keys)].filter(key=>/^MGD-\d+$/.test(key))
            .map(key=>({key,url:site.origin+'/browse/'+key}));
        return {...result,sources};
    } catch {
        // A failed metadata request must not replace valid calculation output.
        return result;
    }
}
module.exports = {answer};
