import React, { useEffect, useState } from 'react';
import { Issue, Pages, Icon, Empty } from './Operations';
import { Badge } from './Intelligence';
import { classify, levels } from './deadlineClock';
import './DeadlineIntelligence.css';

const cards = ['ACTIVE','OVERDUE','CRITICAL','APPROACHING','ON TRACK','UNKNOWN'];
const labels = { ACTIVE:'Active defects',OVERDUE:'Overdue',CRITICAL:'Critical',APPROACHING:'Approaching',
    'ON TRACK':'On track',UNKNOWN:'Unknown',COMPLETED:'Completed' };
const local = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const zone = local.resolvedOptions().timeZone;

function Time({value}) {
    return value == null ? 'Unknown' : <time dateTime={new Date(value).toISOString()}
        title={new Date(value).toISOString()}>{local.format(value)}</time>;
}

export function duration(ms,seconds=false) {
    if (ms == null) return 'Unknown';
    const value = Math.abs(ms);
    if (!seconds && value > 0 && value < 60000) return '<1m';
    const hours = Math.floor(value/3600000);
    const minutes = Math.floor(value/60000)%60;
    return (hours ? hours+'h ' : '')+minutes+'m'+(seconds ? ' '+String(Math.floor(value/1000)%60).padStart(2,'0')+'s' : '');
}

// One interval for the whole page. Recompute from elapsed time, never from the
// number of ticks delivered. Background throttling cannot stretch a deadline.
function estimateTime(data) {
    // Some browser monotonic clocks pause during device sleep. Use wall
    // elapsed time as a fallback without trusting the local clock's UTC offset.
    return data.now + Math.max(0,performance.now()-data.receivedAt,Date.now()-data.receivedWall);
}

function useClock(data,refresh) {
    const [now,setNow] = useState(()=>estimateTime(data));
    useEffect(() => {
        const current = () => estimateTime(data);
        const tick = () => { if (!document.hidden) setNow(current()); };
        const resume = () => {
            if (document.hidden) return;
            tick();
            if (current()-data.now >= data.deadlines.policy.staleMs) refresh();
        };
        const timer = setInterval(tick,1000);
        document.addEventListener('visibilitychange',resume);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange',resume);
        };
    },[data,refresh]);
    return now;
}

function category(row) {
    if (row.missingDependency) return 'Missing';
    if (row.expired) return 'Unconfirmed';
    if (row.parts.some(part => part.delayed)) return 'Delayed';
    if (row.parts.some(part => !part.available)) return 'Waiting';
    if (row.parts.length) return 'Available';
    return row.requiresPart === false ? 'None' : 'Missing';
}

function matches(row,selection) {
    return !selection || (selection === 'ACTIVE' ? row.active === true : row.status === selection);
}

export function selectRows(rows,query,status,dependency,sort) {
    const term = query.trim().toLowerCase();
    const remaining = row => row.remaining ?? Infinity;
    return rows.filter(row => matches(row,status) && (!dependency || category(row) === dependency) &&
        [row.aircraftId,row.summary,row.key,row.flight?.number,row.flight?.key,...row.prerequisites,
            ...row.parts.flatMap(p=>[p.name,p.key])].join(' ').toLowerCase().includes(term))
        .sort((a,b) => (sort==='urgency' ? levels.indexOf(a.status)-levels.indexOf(b.status) : 0) ||
            remaining(a)-remaining(b) || a.key.localeCompare(b.key));
}

function Parts({row,now}) {
    if (!row.parts.length) return <span>{row.requiresPart === false && !row.missingDependency ? 'None required' : 'Unconfirmed'}</span>;
    return row.parts.map(part => {
        const missed = !part.available && part.eta != null && part.eta < now;
        return <div key={part.key}>
            {part.name || 'Unnamed part'} <Issue item={part}/>
            <small>{part.available ? 'Available' : <>{missed ? 'Unconfirmed' : part.delayed ? 'Delayed' : 'Waiting'} · ETA <Time value={part.eta}/></>}</small>
            {part.via && <small>Via {part.via}</small>}
        </div>;
    });
}

function Evidence({row,planner,simulate}) {
    return <div className="deadlineEvidence" id={'evidence-'+row.key}>
        <div><strong>Repair evidence</strong>
            <p>{row.complete ? 'Complete deadline evidence' : 'Incomplete deadline evidence'} · {row.stale ? 'Stale' : 'Current snapshot'}</p>
            <p>{row.duration == null ? 'Duration unknown' : row.duration+' h estimated repair'} · {row.source} deadline</p>
            {row.prerequisites.map(key => <div key={key}>Prerequisite <Issue item={{key}}/></div>)}
            <p>{row.overrun > 0 ? 'Projected deadline miss by '+duration(row.overrun) :
                row.minimumOverrun > 0 ? 'Minimum deadline miss of '+duration(row.minimumOverrun) :
                row.margin == null ? 'Deadline margin cannot be established.' : 'Estimated margin '+duration(row.margin)}</p>
            {row.flight ? <p>Departure <Time value={row.flight.departure}/> · {row.flightMargin == null ? 'Aircraft margin unknown' :
                duration(row.flightMargin)+(row.flightMargin < 0 ? ' projected delay' : ' aircraft margin')} · {row.bufferHours} h planning buffer</p> :
                <p>No upcoming departure established in this snapshot.</p>}
        </div>
        <div><strong>Evidence gaps and investigation</strong>
            <ul>{[...row.warnings,...row.actions].map(text => <li key={text}>{text}</li>)}</ul>
            {!row.warnings.length && !row.actions.length && <p>No additional investigation suggested by this snapshot.</p>}
            {row.aircraftId && <div className="tools">
                <button onClick={()=>planner(row.aircraftId)}>Open planner</button>
                <button disabled={!row.active} onClick={()=>simulate(row.aircraftId)}>Simulate scenario</button>
            </div>}
        </div>
    </div>;
}

function Record({row,now,planner,simulate}) {
    const [open,setOpen] = useState(false);
    return <article className="deadlineRecord">
        <div className="deadlineGrid">
            <div data-field="Aircraft / defect">
                <button aria-expanded={open} aria-controls={open ? 'evidence-'+row.key : undefined}
                    aria-label={'Details for '+row.key} onClick={()=>setOpen(!open)}>
                    <Icon name="Next" size={14}/>{row.aircraftId || 'Unassigned'}
                </button>
                <div>{row.summary || 'Description unavailable'}</div>
                <Issue item={row}/> {row.demo && <small className="demoTag">Demo</small>}
            </div>
            <div data-field="Deadline status">
                <span className={'deadlineBadge '+row.status.replace(' ','')}>{row.status}</span>
                <small>{row.source}</small>
            </div>
            <div data-field="Time remaining">
                <strong>{row.remaining == null || row.status === 'COMPLETED' ? '—' :
                    duration(row.remaining,true)+(row.remaining < 0 ? ' past' : ' left')}</strong>
                <small><Time value={row.deadline}/></small>
            </div>
            <div data-field="Required part"><Parts row={row} now={now}/></div>
            <div data-field="Repair finish">
                <Time value={row.completion}/>
                <small className={row.margin < 0 || row.minimumOverrun > 0 ? "criticalText" : ""}>{row.margin == null ? row.minimumOverrun > 0 ? 'At least '+duration(row.minimumOverrun)+' over' : 'Margin unknown' :
                    duration(row.margin)+(row.margin < 0 ? ' overrun' : ' margin')}</small>
            </div>
            <div data-field="Flight / aircraft risk">
                {row.flight ? <><strong>{row.flight.number || 'Flight unknown'}</strong> <Issue item={row.flight}/></> : 'No future flight'}
                <small><Badge level={row.schedulingRisk}/> at assessment</small>
            </div>
        </div>
        {open && <Evidence row={row} planner={planner} simulate={simulate}/>}
    </article>;
}

export default function DeadlineIntelligence({data,planner,simulate,refresh}) {
    const now = useClock(data,refresh);
    const [query,setQuery] = useState('');
    const [status,setStatus] = useState('');
    const [dependency,setDependency] = useState('');
    const [sort,setSort] = useState('urgency');
    const {policy,rows} = data.deadlines;
    const current = rows.map(row => classify(row,policy,now));
    const filtered = selectRows(current,query,status,dependency,sort);
    const stale = now-policy.asOf >= policy.staleMs;
    return <section className="deadlinePage">
        <div className="deadlineHeading">
            <div><h2>Deadline watch</h2>
                <small>Local time · {zone} · Snapshot <Time value={policy.asOf}/></small></div>
            <small>{policy.valid ? 'Planning windows · Critical ≤ '+policy.criticalHours+' h · Approaching ≤ '+policy.approachingHours+' h' : 'Invalid warning windows'}</small>
        </div>
        <small>Planning only · Check MEL compliance and dispatch authority separately.</small>
        {stale && <div role="alert" className="notice">Stale snapshot. Refresh to verify dates, availability and flight risk.</div>}
        {current.some(r=>r.expired || (r.estimate != null && r.estimate < now) ||
            r.flightExpired) &&
            <div role="status" className="notice">A forecast time has passed. Refresh for updated evidence.</div>}
        <div className="deadlineCards">{cards.map(value =>
            <button key={value} aria-pressed={status===value} className={value.replace(' ','')}
                onClick={()=>setStatus(status===value?'':value)}>
                <span>{labels[value]}</span><strong>{current.filter(r=>matches(r,value)).length}</strong>
            </button>)}</div>
        <div className="panel deadlineQueue">
            <div className="tools"><h2>Maintenance priority queue</h2><small>{filtered.length} of {rows.length} defects</small></div>
            <div className="deadlineFilters">
                <label>Search<input type="search" placeholder="Aircraft, defect or issue key" value={query} onChange={e=>setQuery(e.target.value)}/></label>
                <label>Deadline status<select value={status} onChange={e=>setStatus(e.target.value)}>
                    <option value="">All statuses</option>{['ACTIVE',...levels].map(level=><option key={level} value={level}>{labels[level]}</option>)}
                </select></label>
                <label>Part dependency<select value={dependency} onChange={e=>setDependency(e.target.value)}>
                    <option value="">All dependencies</option>{['Waiting','Delayed','Available','Unconfirmed','Missing','None'].map(name=><option key={name}>{name}</option>)}
                </select></label>
                <label>Sort by<select value={sort} onChange={e=>setSort(e.target.value)}>
                    <option value="urgency">Urgency</option><option value="remaining">Time remaining</option>
                </select></label>
                <button onClick={()=>{setQuery('');setStatus('');setDependency('');}}>Clear filters</button>
            </div>
            {!filtered.length ? <Empty icon="Search" title={rows.length ? 'No matching defects' : 'No visible defects'}>
                {rows.length ? 'Adjust or clear the queue filters.' : 'Check MGD issue visibility and refresh.'}
            </Empty> : <>
                <div className="deadlineGrid deadlineColumns" aria-hidden="true">
                    <span>Aircraft / defect</span><span>Deadline status</span><span>Time remaining</span>
                    <span>Required part</span><span>Repair finish</span><span>Flight / aircraft risk</span>
                </div>
                <Pages key={JSON.stringify([query,status,dependency,sort])} rows={filtered}>{page=>page.map(row=>
                    <Record key={row.key} row={row} planner={planner} simulate={simulate} now={now}/>)}</Pages>
            </>}
        </div>
    </section>;
}
