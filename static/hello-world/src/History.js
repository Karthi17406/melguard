import React from 'react';
import {Issue} from './Operations';

export default function History({events=[],stale}) {
    return <details>
        <summary>Decision history · {events.length}</summary>
        <small>Internal planning only. No maintenance release or dispatch authority.</small>
        {stale && <p role="status">Evidence changed or unverified. Recheck assumptions.</p>}
        {!events.length && <p>No recorded events matching visible evidence.</p>}
        <ol>{events.map(item=><li key={item.id}>
            <strong>{item.from} → {item.to}</strong> · {item.actor}
            <small>{new Date(item.at).toISOString()} · Plan {item.planId.slice(0,8)}</small>
            {item.reason && <p>{item.reason}</p>}
            {item.proposed && <small>Projected delay (min) · {item.original?.delay ?? 'Unknown'} → {item.proposed.delay ?? 'Unknown'}</small>}
            <div className="related">{item.keys.map(key=><Issue key={key} item={{key}}/>)}</div>
        </li>)}</ol>
    </details>;
}
