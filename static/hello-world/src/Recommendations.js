import History from './History';
import { Provider } from './provider';
import React, { useState } from 'react';
import { date, Issue } from './Operations';

export const mins = value => value == null ? 'Unknown' : Number(value.toFixed(2))+' min';

function Action({item,report,simulate,alternatives,review,busy}) {
    const {synthetic} = React.useContext(Provider);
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
            <button aria-expanded={links} onClick={()=>setLinks(!links)}>{synthetic ? 'View synthetic records' : 'View Supporting Jira Issues'}</button>
            <button aria-expanded={draft} onClick={()=>setDraft(!draft)}>{synthetic ? 'Request simulated approval' : 'Request Approval'}</button>
        </div>
        {links && <div className="related">{item.references.map(key=><Issue key={key} item={{key}}/>)}</div>}
        {draft && <div><p>Approval draft · submit to MELGuard only. No Jira updates or notifications.</p>
            <button disabled={busy} onClick={()=>review('submit',item.reviewId)}>{synthetic ? 'Simulate submission' : 'Submit for internal review'}</button>
            <textarea aria-label="Approval request draft" rows={7} readOnly onFocus={e=>e.target.select()} value={[
                synthetic && 'Synthetic exercise · No operational authority',
                'Review requested from '+approval+' for '+report.aircraftId,item.title,item.cause,item.action,
                assumptions,condition,...gaps,'Estimated completion '+date(after.completion)+' · MEL margin '+mins(after.margin),
                'Net delay reduction '+mins(item.reduction),item.references.join(', '),'Planning only. No dispatch authorization.'
            ].filter(Boolean).join('\n')}/>
        </div>}
    </article>;
}

function PastReviews({aircraftId}) {
    const {call} = React.useContext(Provider);
    const [page,setPage] = useState(null);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState('');
    async function load(cursor) {
        setBusy(true);
        setError('');
        try {
            const next = await call('reviewAction',{operation:'history',aircraftId,cursor});
            setPage({...next,entries:[...(cursor ? page.entries : []),...next.entries].sort((a,b)=>b.at-a.at)});
        } catch (failure) {
            setPage(null);
            setError(failure.message);
        } finally {
            setBusy(false);
        }
    }
    return <details>
        <summary>Historical reviews</summary>
        <small>Evidence changed. These decisions grant no current approval.</small>
        <button disabled={busy} onClick={()=>load()}>Check past reviews</button>
        {error && <p role="alert">{error}</p>}
        {page && !page.entries.length && <p>No visible historical requests on pages checked.</p>}
        {page?.entries.map(item=><article key={item.id}>
            <strong>Stale · {item.outcome}</strong>
            <small>Requested {date(item.at)} · Plan {item.id.slice(0,8)}</small>
            {item.decidedAt && <small>Decision recorded {date(item.decidedAt)}</small>}
            <div className="related">{item.keys.map(key=><Issue key={key} item={{key}}/>)}</div>
        </article>)}
        {page?.nextCursor && <button disabled={busy} onClick={()=>load(page.nextCursor)}>Next review page</button>}
    </details>;
}

export default function Recommendations({report,simulate}) {
    const {call} = React.useContext(Provider);
    const [reasons,setReasons] = useState({});
    const [entries,setEntries] = useState(null);
    const [error,setError] = useState('');
    const [busy,setBusy] = useState(false);
    async function review(operation,reviewId) {
        setBusy(true);
        setError('');
        try {
            setEntries(await call('reviewAction',{aircraftId:report.aircraftId,operation,reviewId,...(reasons[reviewId] ? {reason:reasons[reviewId]} : {})}));
        } catch (failure) {
            setEntries(null);
            setError(failure.message);
        } finally {
            setBusy(false);
        }
    }
    const options = report.resolution?.options;
    if (!simulate || !options) return null;
    const past = <PastReviews key={report.aircraftId} aircraftId={report.aircraftId}/>;
    if (!options.length) return past;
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
                <History events={entry.history}/>
                {entry.canReview && <label>Decision reason<input maxLength={300} value={reasons[entry.id] || ''}
                    onChange={e=>setReasons({...reasons,[entry.id]:e.target.value})}/></label>}
                {entry.canReview && <div className="tools">
                    <button disabled={busy} onClick={()=>review('accept',entry.id)}>Accept for planning</button>
                    <button disabled={busy} onClick={()=>review('decline',entry.id)}>Decline</button>
                </div>}
            </article>)}
        </div>}
        {past}
        {options.map((item,index)=><Action review={review} busy={busy} key={index} item={item} report={report} simulate={simulate}
            alternatives={options.filter(other=>other!==item && other.changes.length).slice(0,8)
                .map(other=>({name:other.title.slice(0,120),changes:other.changes}))}/>)}
    </details>;
}
