import { call } from './jira';
import React, { useState } from 'react';
import { date, Issue } from './Operations';

export const mins = value => value == null ? 'Unknown' : Number(value.toFixed(2))+' min';

function Action({item,report,simulate,alternatives,review,busy}) {
    const [links,setLinks] = useState(false);
    const [draft,setDraft] = useState(false);
    const {after,changes,approval,condition,gaps} = item;
    const plan = {name:item.title.slice(0,120),changes};
    const assumptions = changes.map(change=>change.key+' · '+change.field+' '+change.value).join(', ');
    return <article>
        <h3>{item.title}</h3>
        <strong>{item.feasibility} · {item.cause}</strong>
        <p>{item.action}</p>
        <small>Required review · {approval}</small>
        <small>Constraints · {condition} {after.constraints.join(' ')}</small>
        <small>Missing information · {gaps.join(' ') || 'No additional gaps identified'}</small>
        <small>{assumptions || 'No numerical change assumed. Preview shows the baseline.'}</small>
        <div className="outcomes">
            <span>Current delay <b>{mins(report.resolution.before.delay)}</b></span>
            <span>Proposed delay <b>{mins(after.delay)}</b></span>
            <span>Departure shift <b>{mins(after.movement)}</b></span>
            <span>Net reduction <b>{mins(item.reduction)}</b></span>
            <span>Completion <b>{date(after.completion)}</b></span>
            <span>Minimum MEL margin <b>{mins(after.margin)}</b></span>
        </div>
        <div className="tools">
            <button onClick={()=>simulate(report.aircraftId,{plan,plans:[]})}>Preview in Simulator</button>
            <button onClick={()=>simulate(report.aircraftId,{plan,plans:alternatives})}>Compare Alternatives</button>
            <button aria-expanded={links} onClick={()=>setLinks(!links)}>View Supporting Jira Issues</button>
            <button aria-expanded={draft} onClick={()=>setDraft(!draft)}>Request Approval</button>
        </div>
        {links && <div className="related">{item.references.map(key=><Issue key={key} item={{key}}/>)}</div>}
        {draft && <div><p>Approval draft · submit to MELGuard only. No Jira updates or notifications.</p>
            <button disabled={busy} onClick={()=>review('submit',item.reviewId)}>Submit for internal review</button>
            <textarea aria-label="Approval request draft" rows={7} readOnly onFocus={e=>e.target.select()} value={[
                'Review requested from '+approval+' for '+report.aircraftId,item.title,item.cause,item.action,
                assumptions,condition,...gaps,'Estimated completion '+date(after.completion)+' · MEL margin '+mins(after.margin),
                'Net delay reduction '+mins(item.reduction),item.references.join(', '),'Planning only. No dispatch authorization.'
            ].filter(Boolean).join('\n')}/>
        </div>}
    </article>;
}

export default function Recommendations({report,simulate}) {
    const [entries,setEntries] = useState(null);
    const [error,setError] = useState('');
    const [busy,setBusy] = useState(false);
    async function review(operation,reviewId) {
        setBusy(true);
        setError('');
        try {
            setEntries(await call('reviewAction',{aircraftId:report.aircraftId,operation,reviewId}));
        } catch (failure) {
            setEntries(null);
            setError(failure.message);
        } finally {
            setBusy(false);
        }
    }
    const options = report.resolution?.options;
    if (!options?.length || !simulate) return null;
    return <details className="recommendations">
        <summary>Recommended Actions · {options.length}</summary>
        <small>Ranked by urgency, feasibility, net time saved and remaining evidence gaps. Confirm all approvals with your team.</small>
        <button disabled={busy} onClick={()=>review('list')}>Check review requests</button>
        {error && <p role="alert">{error}</p>}
        {entries && <div role="status">
            <small>Requests for matching current evidence only. Internal planning review grants no maintenance or dispatch authority.</small>
            {!entries.length && <p>No matching requests.</p>}
            {entries.map(entry=><article key={entry.id}>
                <strong>{entry.title} · {entry.state}</strong>
                <small>Requested {date(entry.at)}</small>
                {entry.decidedAt && <small>Decision recorded {date(entry.decidedAt)}</small>}
                {entry.changes.map(c=><small key={c.key+c.field}>{c.key} · {c.field} · {c.value}</small>)}
                {entry.canReview && <div className="tools">
                    <button disabled={busy} onClick={()=>review('accept',entry.id)}>Accept for planning</button>
                    <button disabled={busy} onClick={()=>review('decline',entry.id)}>Decline</button>
                </div>}
            </article>)}
        </div>}
        {options.map((item,index)=><Action review={review} busy={busy} key={index} item={item} report={report} simulate={simulate}
            alternatives={options.filter(other=>other!==item && other.changes.length).slice(0,8)
                .map(other=>({name:other.title.slice(0,120),changes:other.changes}))}/>)}
    </details>;
}
