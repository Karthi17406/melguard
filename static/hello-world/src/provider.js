import React from 'react';
import {call,loadDashboard} from './jira';

export const live = {load:loadDashboard,call};
export const Provider = React.createContext(live);

// One instance per mounted demo. No fallback to the live resolver names,
// including when an old response arrives after reset or a workspace switch.
export function createDemo() {
    const library = new Map();
    const requests = new Map();
    let snapshot;
    const calculate = scenario => call('interactiveDemo',{anchor:snapshot?.anchor,scenario});

    function review(report,{operation,reviewId,reason}) {
        const options = report.resolution.options;
        const option = options.find(item=>item.reviewId === reviewId);
        const entries = () => options.map(item=>requests.get(item.reviewId)).filter(Boolean);
        if (operation === 'list') return entries();
        if (operation === 'history') {
            return {entries:[...requests.values()].filter(item=>item.aircraftId === report.aircraftId &&
                !options.some(current=>current.reviewId === item.id))};
        }
        if (!option) throw new Error('Refresh to review current recommendations.');
        const prior = requests.get(reviewId);
        const at = Date.now();
        const outcome = {submit:'Submitted',accept:'Approved',decline:'Rejected'}[operation];
        if (!outcome || (operation === 'submit' ? prior : !prior?.canReview)) return entries();
        const event = {id:reviewId+operation,planId:reviewId,at,reason,actor:'Simulation',
            aircraftId:report.aircraftId,keys:report.keys,original:report.resolution.before,
            proposed:option.after,from:prior ? 'Submitted' : 'Draft',to:outcome};
        requests.set(reviewId,{...event,id:reviewId,title:option.title,changes:option.changes,
            at:prior?.at ?? at,decidedAt:prior ? at : null,canReview:!prior,
            state:'Simulated · '+outcome,outcome,history:[...(prior?.history || []),event]});
        return entries();
    }

    return {
        synthetic:true,
        async load() {
            snapshot = await calculate();
            return snapshot;
        },
        async call(name,input) {
            const {aircraftId,plans} = input;
            const report = snapshot.evidence.find(row=>row.aircraftId === aircraftId);
            if (!report) throw new Error('Unknown synthetic aircraft.');
            if (name === 'simulate') return calculate(input);
            if (name === 'reviewAction') return review(report,input);
            if (name !== 'scenarioLibrary') throw new Error('Unavailable in demo mode.');
            const saved = library.get(aircraftId) || {plans:[],history:[]};
            if (!plans) return saved;
            // Validate pins and obtain projected outcomes from the same engine
            // as the comparison table before changing the session library.
            const result = await calculate({aircraftId,plans,changes:[]});
            if (result.alternatives.some(item=>item.error)) throw new Error('Review invalid alternatives.');
            const events = (plans.length ? plans : [null]).map((plan,index)=>({
                id:saved.history.length+index,aircraftId,keys:report.keys,actor:'Simulation',
                at:Date.now(),planId:plan?.name || 'Set',from:'Draft',to:plan ? 'Saved' : 'Cleared',
                original:result.comparison[0],proposed:result.alternatives[index]?.values
            }));
            const next = {plans,history:[...saved.history,...events]};
            library.set(aircraftId,next);
            return next;
        }
    };
}
