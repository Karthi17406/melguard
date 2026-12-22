import React from 'react';
import { date, Issue } from './Operations';

// A nested list gives screen readers the same relationships as the CSS tree.
// Only the engine's validated dependency edges can become child nodes.
function Node({label,item,risk,detail,children}) {
    return <li>
        <details>
            <summary className={risk ? 'loss' : ''}>{label}{item && ' · '+item.key}</summary>
            {detail && <div>{detail}</div>}
            {item && <div>Open in Jira · <Issue item={item}/></div>}
        </details>
        {children && <ul>{children}</ul>}
    </li>;
}

export default function ContextGraph({report,simulate}) {
    const {aircraftId,repairs,flight,delayMinutes} = report;
    return <details className="contextGraph">
        <summary>Aircraft context graph · {aircraftId}</summary>
        <ul>
            <Node label={aircraftId+' · '+report.severity} detail={report.explanation}>
                {repairs.map(r=>{
                    const conflict = r.late || r.overdue || (flight && r.earliestCompletion > flight.departure);
                    const breach = r.completion != null && r.deadline != null ?
                        r.completion > r.deadline ? Math.ceil((r.completion-r.deadline)/60000)+' min past deadline' :
                            Math.floor((r.deadline-r.completion)/60000)+' min margin' : 'Deadline impact unknown';
                    return <Node key={r.key} label="Defect" item={r} detail={r.summary} risk={conflict}>
                        <Node label={'Repair · '+(r.duration == null ? 'Duration unknown' : r.duration+' h')+' → '+date(r.completion)} detail={'Starts '+date(r.start)} risk={conflict}/>
                        {r.parts.map(p=>{
                            const blocking = !p.available && p.eta != null && p.eta === r.start;
                            return <Node key={p.key} item={p} risk={blocking && conflict}
                                label={(blocking?'Blocks start':p.available?'Available':'Requires')+' · '+(p.name || 'Unnamed part')}
                                detail={(p.status || 'Availability unknown')+' · ETA '+date(p.eta)}/>;
                        })}
                        {r.issues?.map(message=><li key={message}>{message}</li>)}
                        {r.dependencyGap && <li>Dependency missing or inaccessible</li>}
                        {r.prerequisites?.map(key=>report.keys.includes(key) &&
                            <Node key={key} label="Depends on repair" item={{key}} detail="Must finish before this repair"/>)}
                        {Object.entries(r.resources || {}).map(([key,value])=>
                            <Node key={key} label={key==='engineerAt'?'Engineer':'Hangar'} detail={date(value)}/>)}
                        <Node label={r.deadline == null?'MEL deadline unknown':'MEL · '+date(r.deadline)}
                            risk={r.overdue || r.late} detail={breach}/>
                    </Node>;
                })}
                {flight ? <Node label={'Assigned flight · '+(flight.number || 'Unknown')} item={flight}
                    detail={'Departure '+date(flight.departure)}/> : <li>No visible future departure</li>}
                <Node label={'Projected delay · '+(delayMinutes == null?'Unknown':
                    (report.readiness == null?'At least ':'')+Number(delayMinutes.toFixed(2))+' min')}
                    risk={!!report.flightRisk} detail={report.explanation}/>
            </Node>
        </ul>
        {simulate && <button onClick={()=>simulate(aircraftId)}>Explore in What-If</button>}
    </details>;
}
