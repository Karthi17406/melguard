import React, { useEffect, useState } from 'react';
import { date } from './Operations';

const names = {eta:'Part ETA',deadline:'Maintenance deadline',departure:'Flight departure'};

function Risk({level}) {
    return <span className={'badge ' + level}>{level}</span>;
}

// Each line retains its issue key, including the optional second defect. Keep
// unavailable values explicit so the table never implies a default deadline.
function Times({row,proposed}) {
    const result = proposed ? row.after : row.before;
    return <>
        <Risk level={result.severity}/>
        {proposed && row.rehearsal && row.rehearsal.severity !== result.severity && <div>
            After 30 minutes if unchanged · <Risk level={row.rehearsal.severity}/>
            {row.rehearsal.warnings.map(message=><small key={message}>{message}</small>)}
        </div>}
        {row.changes.map(change => <div className="renewTime" key={change.key}>
            <small>{names[change.name]} · {change.key} · {change.source}</small>
            {date(proposed ? change.after : change.before)}
        </div>)}
        {result.repairs.map(repair => <div className="renewTime" key={repair.key}>
            <small>Repair completion · {repair.key}</small>
            {repair.completion == null ? 'Unknown' : date(repair.completion)}
        </div>)}
        {result.warnings.map(message => <div className="renewWarning" key={message}>{message}</div>)}
    </>;
}

export default function RenewalReview({review,busy,confirm,cancel}) {
    const [expired,setExpired] = useState(Date.now() >= review.expires);
    useEffect(() => {
        const timeout = setTimeout(() => setExpired(true),Math.max(0,review.expires-Date.now()));
        return () => clearTimeout(timeout);
    },[review.expires]);
    return <section className="renewReview" aria-label="Demo schedule preview">
        <div className="renewHeading">
            <div><small>MGD · Demonstration data only</small><h3>Review schedule renewal</h3></div>
            <div>Generated {new Date(review.generated).toISOString()}<small>Review by {date(review.expires)}</small></div>
        </div>
        <div className="renewStats">
            <strong>{review.rows.length} aircraft</strong>
            <span>{review.count} affected records</span>
            <span>{review.jira} Jira timestamps</span>
            <span>{review.count-review.jira} stored demo deadlines</span>
        </div>
        <p>Schedule reference · {new Date(review.proposed).toISOString()}. All times UTC. Only the listed demo dates will be updated. No issues will be created or deleted.</p>
        {review.unavailable.length > 0 && <details className="renewFields">
            <summary>Unavailable optional fields ({review.unavailable.length} field associations)</summary>
            <ul>{review.unavailable.map(name => <li key={name}>{name}</li>)}</ul>
        </details>}
        {review.warnings.map(message => <div className="renewWarning" key={message}>{message}</div>)}
        <table aria-label="Current and proposed demo schedules">
            <thead><tr><th>Aircraft</th><th>Current schedule</th><th>Proposed schedule</th></tr></thead>
            <tbody>{review.rows.map(row => <tr key={row.aircraftId}>
                <td data-label="Aircraft"><strong>{row.aircraftId}</strong></td>
                <td data-label="Current"><Times row={row}/></td>
                <td data-label="Proposed"><Times row={row} proposed/></td>
            </tr>)}</tbody>
        </table>
        {review.blocked && <p role="alert">Resolve the proposed schedule warnings before renewing.</p>}
        {expired && <p role="alert">Preview expired. Cancel and reopen to review a fresh snapshot.</p>}
        <div className="tools">
            <button className="primary" disabled={busy || expired || review.blocked} onClick={confirm}>Confirm demo renewal</button>
            <button disabled={busy} onClick={cancel}>Cancel</button>
        </div>
    </section>;
}
