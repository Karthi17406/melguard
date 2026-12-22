import React, { useState } from 'react';
import { Icon, Issue, Pages, date } from './Operations';

// These are independent views of one backend snapshot. Selecting a work item
// always opens the same aircraft details used by the priority list.
function describe(view, item, report) {
    switch (view) {
        case 'attention':
            return [report.repairs?.length === 1 && report.repairs[0].summary ? report.repairs[0].summary :
                (item.overdue ? 'Overdue maintenance' : 'Flight conflict'), report.explanation];
        case 'deadlines':
            return [item.overdue ? 'Overdue' : item.late ? 'Projected miss' : 'Due',
                [date(item.deadline),item.engineer].filter(Boolean).join(' · ')];
        case 'parts':
            return [item.delayed ? 'Delayed' : 'Arrival unconfirmed',
                [item.name || item.key, item.eta == null ? 'Missing ETA' : 'ETA ' + date(item.eta),
                    item.requiredBy.length ? 'Required by ' + item.requiredBy.join(', ') : 'No active link'].join(' · ')];
        case 'flights':
            return [item.number || item.key, date(item.departure) + ' · ' +
                (item.delayMinutes > 0 ? (item.minimum ? 'At least ' : '') + Math.ceil(item.delayMinutes) + ' min late'
                    : item.bufferMinutes == null ? 'Buffer at risk' : Math.floor(item.bufferMinutes) + ' min buffer')];
        default:
            return [];
    }
}

export default function Watch({ watch, reports, select }) {
    const [view, setView] = useState('attention');
    const options = [
        ['attention','Immediate attention','Conflicts','Aircraft with a flight conflict or overdue maintenance'],
        ['deadlines','Maintenance deadlines','Defects',`Overdue and due in the next ${watch.deadlineWindowHours} hours · UTC`],
        ['parts','Delayed parts & ETA checks','Spare Parts','Marked delayed or past ETA without an availability confirmation'],
        ['flights','Flights at risk','Fleet','Next departures with a projected delay or a tight repair buffer'],
    ];
    const rows = watch[view];
    const description = options.find(([id]) => id === view)[3];
    return <section className="panel watch" aria-label="Operations watch">
        <div className="watchViews">
            {options.map(([id,label,icon]) => <button key={id} aria-pressed={view === id}
                onClick={() => setView(id)}>
                <Icon name={icon}/><span>{label}</span><b>{watch[id].length}</b>
            </button>)}
        </div>
        <small>{description}</small>
        {!rows.length ? <p role="status">No matching items in this snapshot.</p> :
            <Pages rows={rows} key={view}>{items => items.map(item => {
                const report = reports.get(item.aircraftId);
                const [title, detail] = describe(view,item,report);
                return <div className="watchRow" data-view={view} key={item.key || item.aircraftId}>
                    <button onClick={() => select(report)}>
                        <strong>{item.aircraftId}</strong>
                        <span>{title}</span><small>{detail}</small><Icon name="Next" size={15}/>
                    </button>
                    {item.key && <Issue item={item}/>}
                </div>;
            })}</Pages>}
    </section>;
}
