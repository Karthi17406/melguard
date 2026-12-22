import { timestamp } from './timestamp';
import React, { useEffect, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import { groupAircraft, sections } from './jira';

// Small stroke icons share a 24-unit grid so no font or external assets are needed.
const paths = {
    Sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    Moon:'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
    Sidebar:'M3 4h18v16H3zM9 4v16',
    'MEL Deadline Intelligence':'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
    'Maintenance Planner':'M3 4v16h18M7 7h7v3H7zM11 14h9v3h-9z',
    'What-If Simulator':'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zM13 10h4v4h-4zM8 16h4v4H8z',
    Overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    Fleet: 'M10.5 9V4q1.5-5 3 0v5l8 5v2l-8-2v4l3 2v2L12 21l-4.5 1v-2l3-2v-4l-8 2v-2z',
    Defects: 'M14 6a5 5 0 0 0-6 6L2 18l4 4 6-6a5 5 0 0 0 6-6l-4 3-3-3z',
    'Spare Parts': 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
    'Flight Schedule': 'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4M7 15h3m4 0h3',
    Conflicts: 'M10.5 4q1.5-2.5 3 0l9 15q.5 2-2 2h-17q-2.5 0-2-2zM12 9v5m0 3v.2',
    Refresh: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1',
    Close: 'M5 5l14 14M5 19 19 5',
    Next: 'M9 5l7 7-7 7',
    Search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
};

export function Icon({ name, size = 17 }) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function Empty({ icon, title, children }) {
    return <div className="empty"><Icon name={icon} size={24}/><strong>{title}</strong><div>{children}</div></div>;
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year:'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName:'short' });
const show = value => typeof value === 'number' || (typeof value === 'string' && value.trim()) ? value : '—';
const date = value => (typeof value === 'number' ? Number.isFinite(value) : Number.isFinite(timestamp(value))) ? clock.format(new Date(value)) : '—';
export const tabs = ['Overview', 'Fleet', 'Defects', 'Spare Parts', 'Flight Schedule', 'Maintenance Planner', 'What-If Simulator', 'MEL Deadline Intelligence', 'Conflicts'];
export const states = ['Active defects', 'No active defects', 'Status unknown'];

// Maintain the original issue counts. Only the departure preview filters out historical dates.
// An aircraft with incomplete defect metadata must never appear as cleared.
export function summarize(records, now) {
    const future = flights => flights.filter(item => (timestamp(item.departure) ?? -Infinity) >= now)
        .sort((a, b) => timestamp(a.departure) - timestamp(b.departure));
    const fleet = [...groupAircraft(records).values()].map(group => {
        const active = group.activeDefects.length;
        const unknown = !group.defects.length || group.defects.some(item => item.active == null);
        const linked = new Set(group.activeDefects.flatMap(item => item.requiredParts || []));
        return {
            ...group, active, unknown, linked: [...linked],
            state: active ? states[0] : unknown ? states[2] : states[1],
            departure: future(group.flights)[0]?.departure,
        };
    });
    const groups = sections.map(section => records.filter(row => row.type === section.type));
    const statuses = new Map();
    groups[0].forEach(({ status }) => {
        const name = status || 'Unknown';
        statuses.set(name, (statuses.get(name) || 0) + 1);
    });
    return { fleet, groups, statuses, flights: future(groups[2]) };
}

export const JiraSite = React.createContext('');

function Issue({ item }) {
    // A relative anchor is resolved by the browser against the Forge CDN when
    // copied. Use the host supplied by Jira for copying and the bridge for clicks.
    const site = React.useContext(JiraSite);
    const [failed, setFailed] = useState(false);
    if (site === null || item.key.startsWith('SAMPLE-')) return <span>Synthetic · {item.key}</span>;
    const url = '/browse/' + encodeURIComponent(item.key);
    return <><a href={site + url} onClick={event => {
        event.preventDefault();
        setFailed(false);
        router.open(url).catch(() => setFailed(true));
    }}>{item.key}</a>{failed && <span role="alert"> Unable to open issue</span>}</>;
}

export { date, Issue, Pages, Drawer };

export function Analytics({ model: { fleet, groups, statuses, flights } }) {
    const counts = states.map(state => fleet.filter(row => row.state === state).length);
    let offset = 0;
    return <div className="analytics">
        <section className="panel"><h2>Fleet maintenance</h2>
            {!fleet.length ? <Empty icon="Fleet" title="No aircraft to chart">Add Aircraft IDs to MGD work items.</Empty> :
                <div className="distribution">
                    <div className="ring"><svg viewBox="0 0 100 100" aria-hidden="true">
                        {counts.map((count, i) => {
                            const start = offset;
                            offset += count * 100 / fleet.length;
                            return <circle key={i} className={'color'+i} cx="50" cy="50" r="42" pathLength="100"
                                strokeDasharray={[(offset-start), 100].join(' ')} strokeDashoffset={-start}/>;
                        })}
                    </svg><b>{fleet.length}</b></div>
                    <div>{states.map((name,i) => <div className="line" key={name}><i className={'color'+i}/>{name}<b>{counts[i]}</b></div>)}</div>
                </div>}
        </section>
        <section className="panel"><h2>Defect status</h2>
            {!statuses.size ? <Empty icon="Defects" title="No defects to chart">Visible Jira statuses will appear here.</Empty> :
                <div className="bars">{[...statuses].map(([name,count]) => <div key={name}>
                    <div className="line">{name}<b>{count}</b></div>
                    <div className="track"><div style={{width: count * 100 / groups[0].length + '%'}}/></div>
                </div>)}</div>}
        </section>
        <section className="panel"><h2>Next departures</h2>
            {!flights.length ? <Empty icon="Flight Schedule" title="No future departures">Check Scheduled Departure in Jira.</Empty> :
                flights.slice(0,3).map(item => <div className="departure" key={item.key}>
                    <div><strong>{show(item.flightNumber)}</strong> · {show(item.aircraftId)}<small>{date(item.departure)}</small></div>
                    <Issue item={item}/>
                </div>)}
        </section>
    </div>;
}

function Pages({ rows, children }) {
    const [index, setIndex] = useState(0);
    const pages = Math.ceil(rows.length / 10);
    const page = Math.min(index, pages - 1);
    return <>{children(rows.slice(page*10, page*10+10))}
        {pages > 1 && <div className="pager"><button disabled={!page} onClick={() => setIndex(page-1)}>Previous</button>
            <span>Page {page+1} of {pages}</span><button disabled={page+1 === pages} onClick={() => setIndex(page+1)}>Next</button></div>}</>;
}

function Fields({ item, column }) {
    if (column.key === 'partName' && item.partNameConflict) return 'Conflicting values · check Jira';
    const value = item[column.key];
    if (value == null || value === '') return 'Unknown';
    return ['eta','departure','deadline','startAfter'].includes(column.key) ? date(value) : show(value);
}

// Forecasts belong to the next assessed flight only. Later flights and
// historical departures must not inherit this aircraft's current delay.
function delayText(report) {
    if (report?.delayMinutes == null) return 'Unknown';
    return (report.readiness == null ? '≥ ' : '')+Math.ceil(report.delayMinutes)+' min';
}

function Risk({report}) {
    return <span className={'badge '+(report?.severity || 'UNKNOWN')}>{report?.severity || 'UNKNOWN'}</span>;
}

function earliestDue(row) {
    return row.report?.repairs.reduce((first,r)=>Math.min(first,r.deadline ?? Infinity),Infinity) ?? Infinity;
}

export function Records({ rows, section, compact = false, reports=[] }) {
    const [selected,select] = useState(null);
    const [more,setMore] = useState(false);
    const byAircraft = new Map(reports.map(report=>[report.aircraftId,report]));
    const isDefect = section.type === 'Aircraft Defect';
    const isFlight = section.type === 'Upcoming Flight';
    const linkTitle = isDefect ? 'Required parts' : isFlight ? 'Ready / delay' : 'Required by';
    const columns = section.columns.filter(column => column.key !== 'summary');
    const additional = [
        ['deadline','Maintenance deadline'], ['engineer','Engineer'],
        ['startAfter','Earliest repair start'], ['availability','Availability'], ['origin','Origin'], ['destination','Destination'],
    ];
    for (const [key,label] of additional) {
        if ((key==='deadline' && isDefect) || rows.some(item => item[key] != null)) columns.push({key,label});
    }
    const visible = more ? columns : columns.filter(col=>!['origin','destination','engineer','startAfter'].includes(col.key));
    const report = selected && byAircraft.get(selected.aircraftId);
    return <section className="panel"><div className="tools"><h2>{section.title} <small>{rows.length}</small></h2>
        {!compact && rows.length>0 && <button aria-expanded={more} onClick={()=>setMore(!more)}>{more ? 'Show less' : 'Show more'}</button>}
        </div>
        {!rows.length ? <Empty icon={tabs[sections.indexOf(section)+2]} title={'No ' + section.title.toLowerCase()}>No matching Jira items are visible here.</Empty> :
            <Pages rows={rows}>{items => compact ? items.map(item =>
                <article key={item.key}><Issue item={item}/> · {show(item.status)}<p>{show(item.summary)}</p>
                    {columns.map(col => <small key={col.key}>{col.label} · <Fields item={item} column={col}/></small>)}
                </article>) :
                <div className="scroll" tabIndex={0} role="region" aria-label={section.title}>
                    <table><thead><tr><th>Issue</th><th>Aircraft ID</th><th>Summary</th>
                        {visible.map(col => <th key={col.key}>{col.label}</th>)}<th>{linkTitle}</th><th>Aircraft risk</th><th>Status</th></tr></thead>
                        <tbody>{items.map(item => {
                            const assessment = byAircraft.get(item.aircraftId);
                            const repair = isDefect && assessment?.repairs.find(r=>r.key===item.key);
                            const next = isFlight && assessment?.flight?.key === item.key;
                            const links = isDefect ? repair?.parts : assessment?.repairs.filter(r=>r.parts?.some(part=>part.key===item.key));
                            return <tr key={item.key} className="recordRow" onClick={e=>{
                                if (!e.target.closest('a,button')) select(item);
                            }}>
                                <td data-label="Issue"><Issue item={item}/></td>
                                <td data-label="Aircraft ID">{item.aircraftId || 'Missing ID'}</td>
                                <td data-label="Summary">
                                    <button className="recordTitle" aria-label={'Inspect '+item.key} onClick={()=>select(item)}>
                                        {item.summary || item.key}<Icon name="Next" size={13}/>
                                    </button>
                                    {repair && (repair.overdue || repair.late) && <small className="criticalText">{repair.overdue ? 'Overdue' : 'Projected miss'}</small>}
                                    {more && assessment && <small>{assessment.explanation}</small>}
                                </td>
                                {visible.map(col => <td key={col.key} data-label={col.label}><Fields item={item} column={col}/></td>)}
                                <td data-label={linkTitle}>{isFlight ? next ?
                                    <>{date(assessment.readiness)}<small>{delayText(assessment)}</small></> : 'Not assessed' :
                                    links?.length ? links.map(source=><div key={source.key}><Issue item={source}/></div>) :
                                    repair?.dependencyGap ? 'Missing link' : '—'}</td>
                                <td data-label="Aircraft risk">{isFlight && !next ? '—' : <Risk report={assessment}/>}</td>
                                <td data-label="Status">{show(item.status)}</td>
                            </tr>;
                        })}</tbody></table>
                </div>}</Pages>}
        {selected && <DetailPanel title={selected.key} close={()=>select(null)}>
            <h2>{selected.summary || section.type}</h2>
            <dl className="detailsList">
                <dt>Aircraft</dt><dd>{selected.aircraftId || 'Missing ID'}</dd>
                <dt>Status</dt><dd>{show(selected.status)}</dd>
                {columns.map(col=><React.Fragment key={col.key}>
                    <dt>{col.label}</dt><dd><Fields item={selected} column={col}/></dd>
                </React.Fragment>)}
            </dl>
            {report && <div><strong>Aircraft risk · {report.severity}</strong><p>{report.explanation}</p>
                {report.warnings.map(text=><p key={text} className="operationalWarning">{text}</p>)}
            </div>}
            <div><Issue item={selected}/></div>
        </DetailPanel>}
    </section>;
}

// Native modal behavior confines keyboard focus, supports Escape and restores focus on close.
export function DetailPanel({ title, close, children, wide=false, label='Close details' }) {
    const heading = React.useId();
    const ref = useRef(null);
    useEffect(() => {
        const panel = ref.current;
        panel.showModal();
        return () => panel.close();
    }, []);
    return <dialog ref={ref} onClose={close} className={wide ? "wideDrawer" : ""} aria-labelledby={heading}>
        <div className="drawerHead"><h2 id={heading}>{title}</h2>
            <button aria-label={label} onClick={() => ref.current.close()}><Icon name="Close"/></button></div>
        <div className="drawerBody">{children}</div>
    </dialog>;
}

function Drawer({ row, close, children }) {
    return <DetailPanel title={row.aircraftId} close={close} label="Close aircraft details">
            {children}
            {[row.defects,row.parts,row.flights].map((rows,i) =>
                <Records key={i} rows={rows} section={sections[i]} compact/>)}
    </DetailPanel>;
}

export function Fleet({ fleet, details }) {
    const [query,setQuery] = useState('');
    const [status,setStatus] = useState('');
    const [sort,setSort] = useState('aircraftId');
    const [selected,select] = useState(null);
    const rows = fleet.filter(row => row.aircraftId.includes(query.trim().toUpperCase()) && (!status || row.state === status))
        .sort((a,b) => {
            if (sort === 'due') return earliestDue(a)-earliestDue(b);
            if (sort === 'delay') return (b.report?.delayMinutes ?? -1)-(a.report?.delayMinutes ?? -1);
            if (sort === 'active') return b.active - a.active;
            if (sort === 'departure') return (timestamp(a.departure) || Infinity) - (timestamp(b.departure) || Infinity);
            return a.aircraftId.localeCompare(b.aircraftId, undefined, { numeric:true });
        });
    return <section className="panel">
        <div className="tools"><h2>Aircraft overview</h2>
            <label><Icon name="Search"/><input type="search" aria-label="Search aircraft ID" placeholder="Search aircraft ID" value={query} onChange={e => setQuery(e.target.value)}/></label>
            <select aria-label="Maintenance status" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="">All statuses</option>{states.map(name => <option key={name}>{name}</option>)}</select>
            <select aria-label="Sort aircraft" value={sort} onChange={e => setSort(e.target.value)}>
                <option value="aircraftId">ID · A–Z</option><option value="active">Most active defects</option><option value="departure">Earliest departure</option><option value="due">Earliest MEL</option><option value="delay">Longest delay</option></select>
        </div>
        {!fleet.length ? <Empty icon="Fleet" title="No aircraft registered">Set Aircraft ID on a visible MGD work item and refresh.</Empty> :
            !rows.length ? <Empty icon="Search" title="No matching aircraft"><button onClick={() => {setQuery('');setStatus('');}}>Clear filters</button></Empty> :
            <Pages rows={rows} key={JSON.stringify([query,status,sort])}>{items =>
                <div className="scroll" tabIndex={0} role="region" aria-label="Aircraft overview">
                    <table><thead><tr>{['Aircraft ID','Active defects','Required parts','Next departure','First active MEL','Delay','Planning risk','Details'].map(title => <th key={title}>{title}</th>)}</tr></thead>
                        <tbody>{items.map(row => <tr key={row.aircraftId} className="recordRow" onClick={e=>{
                            if (!e.target.closest('a,button')) select(row);
                        }}>
                            <td data-label="Aircraft ID"><strong>{row.aircraftId}</strong><small>{row.report?.model}</small></td><td data-label="Active defects">{row.unknown ? (row.active ? 'At least ' + row.active : 'Unknown') : row.active}{row.unknown && row.active>0 && <small>Incomplete</small>}</td>
                            <td data-label="Required parts">{row.linked.length ? row.linked.map(part => <div key={part.key}><Issue item={part}/></div>) : '—'}</td>
                            <td data-label="Next departure">{date(row.departure)}</td>
                            <td data-label="First active MEL">{Number.isFinite(earliestDue(row)) ? date(earliestDue(row)) : row.active ? 'Unknown' : '—'}
                                {row.report?.repairs.some(r=>r.deadline == null) && <small>Incomplete dates</small>}</td>
                            <td data-label="Delay">{delayText(row.report)}</td>
                            <td data-label="Planning risk"><Risk report={row.report}/></td><td data-label="Details"><button aria-label={'View '+row.aircraftId+' details'} onClick={() => select(row)}>View <Icon name="Next" size={14}/></button></td>
                        </tr>)}</tbody></table>
                </div>}</Pages>}
        {selected && <Drawer row={selected} close={() => select(null)}>{details && details(selected)}</Drawer>}
    </section>;
}
