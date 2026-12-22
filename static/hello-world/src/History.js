import React from 'react';
import {Issue} from './Operations';

export default function History({events=[],stale}) {
    return <details>
        <summary>Decision history · {events.length}</summary>
        <small>Internal planning only. No maintenance release or dispatch authority.</small>
        {stale && <p role="status">Evidence changed or unverified. Recheck assumptions.</p>}
        {!events.length && <p>No recorded events matching visible evidence.</p>}
        <ol className="decisionLog">{events.map(item=><li key={item.id}>
            <time dateTime={new Date(item.at).toISOString()}>{new Date(item.at).toISOString().slice(0,19).replace('T',' ')} UTC</time>
            <div><strong>{item.aircraftId}</strong> · Plan {item.planId.slice(0,8)}</div>
            <span className="outcome" data-state={item.to}>{item.from} → {item.to}</span>
            <span className="logActor"> · {item.actor}</span>
            {item.reason && <p>{item.reason}</p>}
            {item.proposed && <small>Projected delay (min) · {item.original?.delay ?? 'Unknown'} → {item.proposed.delay ?? 'Unknown'}</small>}
            <div className="related">{item.keys.map(key=><Issue key={key} item={{key}}/>)}</div>
        </li>)}</ol>
    </details>;
}
