import React, { useEffect, useRef, useState } from 'react';
import { date, Drawer, DetailPanel, Empty, Icon, Issue } from './Operations';
import { Badge, Evidence } from './Intelligence';
import { Menu } from './Workspace';
import './Planning.css';

const hour = 3600000;
const scales = { Hourly:hour, Daily:24*hour, Weekly:168*hour };
const symbols = {repair:'▬', part:'◆', deadline:'▲', flight:'✈', ready:'│', delay:'!', completed:'✓', unknown:'?'};
const legend = { repair:'Repair', part:'Part ETA', deadline:'Deadline', flight:'Departure', ready:'Readiness',
    delay:'Conflict', completed:'Completed', unknown:'Incomplete' };

function tickLabel(value, scale) {
    const time = new Date(value);
    return scale === 'Hourly' ? time.toISOString().slice(11,16) :
        time.toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
}

function details(event) {
    return [event.key, event.label, date(event.at), event.end != null && '→ ' + date(event.end),
        event.kind === 'repair' && event.end != null && ((event.end-event.at)/hour).toFixed(2) + ' h',
        event.conflict && 'Conflict'].filter(Boolean).join(' · ');
}

// Place overlapping activities in separate tracks. Position is calculated in UTC
// milliseconds. A short bar has a minimum pointer target but the label is exact.
function place(events, start, step, pixels, width) {
    const ends = [];
    const placed = [];
    for (const event of events.filter(item => item.at != null).sort((a,b) => a.at-b.at)) {
        const raw = (event.at-start) / step * pixels;
        const bar = event.end != null;
        const finish = bar ? (event.end-start)/step*pixels : raw;
        if (finish < 0 || raw >= width) continue;
        const left = Math.max(0,raw - (bar ? 0 : 11));
        const size = Math.min(width-left,bar ? Math.max(22,finish-left) : 22);
        let lane = ends.findIndex(end => end + 4 <= left);
        if (lane < 0) lane = ends.length;
        ends[lane] = left + size;
        placed.push({ event, left, size, lane });
    }
    return { placed, height:Math.max(82,ends.length*27+18) };
}

// Use the resolver's visible relationships only. Never infer a dependency
// from matching registrations, adjacent timestamps or a nearby milestone.
function Dependencies({ placed, report, width, height }) {
    const positions = new Map(placed.map(item=>[item.event.kind+item.event.key,item]));
    const paths = [];
    for (const repair of report?.repairs || []) {
        const target = positions.get('repair'+repair.key);
        if (!target) continue;
        const sources = [...repair.parts.map(item=>'part'+item.key),
            ...(repair.prerequisites || []).map(key=>'repair'+key)];
        for (const source of sources) {
            const from = positions.get(source);
            if (!from || (from.event.kind==='repair' && from.event.end==null)) continue;
            const x = from.left+from.size/2;
            const y = 21+from.lane*27;
            const end = target.left+Math.min(16,target.size-2);
            const bottom = 21+target.lane*27;
            const bend = Math.max(y,bottom)+17;
            paths.push(<path key={source+repair.key} d={'M'+x+' '+y+' V'+bend+' H'+end+' V'+bottom}/>);
        }
    }
    return paths.length > 0 && <svg className="dependencies" width={width} height={height} aria-hidden="true">{paths}</svg>;
}

export function TimeGrid({ rows, now, open, simulate, paired = false }) {
    const [scale,setScale] = useState('Hourly');
    const [zoom,setZoom] = useState(1);
    const [center,setCenter] = useState(now);
    const [expanded,toggle] = useState([]);
    const [inspected,inspect] = useState(null);
    const [hint,setHint] = useState('');
    const [clock,setClock] = useState(Date.now);
    const scroll = useRef(null);
    useEffect(() => {
        const timer = setInterval(() => setClock(Date.now()),30000);
        return () => clearInterval(timer);
    },[]);
    const step = scales[scale];
    const pixels = [44,56,90,145][zoom];
    const width = pixels*72;
    const start = Math.floor(center/step)*step - 24*step;
    const offset = time => (time-start)/step*pixels;
    const current = offset(clock);
    function jump(time) {
        setCenter(time);
        if (scroll.current) scroll.current.scrollLeft = (24+(time%step)/step)*pixels-42;
    }
    useEffect(() => {
        if (scroll.current) scroll.current.scrollLeft = (24+(center%step)/step)*pixels-42;
    },[center,step,pixels]);
    const firstIssue = rows.find(row => ['RED','AMBER'].includes(row.severity) && row.focus != null);
    return <>
        <div className="tools timeTools">
            <div className="segments">{Object.keys(scales).map(name => <button key={name}
                aria-pressed={name === scale} onClick={() => setScale(name)}>{name}</button>)}</div>
            <Menu label="Timeline zoom">
            <button aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(zoom-1)}>Zoom out</button>
            <button aria-label="Zoom in" disabled={zoom === 3} onClick={() => setZoom(zoom+1)}>Zoom in</button></Menu>
            <button aria-label="Earlier time window" onClick={() => jump(center-8*step)}>←</button>
            <button onClick={() => jump(Date.now())}>Today</button>
            <button aria-label="Later time window" onClick={() => jump(center+8*step)}>→</button>
            {firstIssue && <button onClick={() => jump(firstIssue.focus)}>First conflict</button>}
            <small>Now · {date(clock)}</small>
        </div>
        <div className="planLegend">{Object.entries(legend).map(([kind,label]) =>
            <span key={kind}><b className={kind}>{symbols[kind]}</b> {label}</span>)}</div>
        <div className="timeScroll" tabIndex={0} role="region" ref={scroll}
            aria-label={paired ? 'Synchronized scenario timelines' : 'Maintenance timeline'}>
            <div className="timeSurface" style={{'--track':width+'px','--step':pixels+'px'}}>
                <div className="timeRow timeAxis">
                    <strong className="timeName">{paired ? 'Comparison' : 'Aircraft'} · UTC</strong>
                    <div className="ticks">{Array.from({length:72},(_,index) => {
                        const value = start + index*step;
                        return <span key={index}><small>{scale === 'Hourly' ? tickLabel(value,'Daily') : new Date(value).getUTCFullYear()}</small>
                            {tickLabel(value,scale)}</span>;
                    })}</div>
                </div>
                {rows.map(row => {
                    const id = row.plan || row.aircraftId;
                    const shown = expanded.includes(id);
                    const {placed,height} = place(row.events,start,step,pixels,width);
                    const incomplete = row.events.some(e => e.at == null || (e.kind === 'repair' && e.end == null));
                    return <React.Fragment key={id}>
                        <div className="timeRow" data-plan={row.plan}>
                            <div className="timeName">
                                <button aria-expanded={shown} onClick={() => toggle(shown ? expanded.filter(key => key !== id) : [...expanded,id])}>
                                    {shown ? '−' : '+'} {id}
                                </button>
                                {!paired && <small>{row.model || 'Model unknown'}</small>}
                                <Badge level={row.severity}/>
                                {row.report?.repairs.some(r=>r.overdue) && <small className="criticalText">Overdue</small>}
                                {row.report?.repairs.some(r=>r.late && !r.overdue) && <small className="criticalText">Projected miss</small>}
                                {incomplete && <small>Missing times</small>}
                                <div className="rowActions">
                                    {open && <button onClick={() => open(row)}>Details</button>}
                                    {simulate && <button aria-label={'Simulate Scenario for '+id} onClick={() => simulate(id)}>Simulate</button>}
                                    {row.focus != null && <button onClick={() => jump(row.focus)}>Focus</button>}
                                </div>
                            </div>
                            <div className="rail" style={{minHeight:height}}>
                                <Dependencies placed={placed} report={row.report} width={width} height={height}/>
                                {!placed.length && <small className="outside">No timed activities in this window</small>}
                                {placed.map(({event,left,size,lane}) => {
                                    const kind = event.kind === 'repair' && event.end == null ? 'unknown' : event.kind;
                                    const title = details(event);
                                    return <button key={event.kind + (event.key || '')}
                                        style={{left,width:size,top:9+lane*27}}
                                        className={'activity '+kind+(event.conflict ? ' flagged' : '')}
                                        title={title} aria-label={id + ' · ' + title}
                                        onMouseEnter={() => setHint(title)} onMouseLeave={() => setHint('')}
                                        onFocus={() => setHint(title)} onBlur={() => setHint('')}
                                        onClick={() => {
                                            if (open) open(row,event);
                                            else inspect({row,event});
                                        }}>
                                        {kind === 'repair' && size >= 56 ?
                                            <span>{event.key} · {((event.end-event.at)/hour).toFixed(1)} h</span> : symbols[kind]}
                                    </button>;
                                })}
                            </div>
                        </div>
                        {shown && <div className="eventList">
                            {row.events.map(event => <div key={event.kind+(event.key || '')}>
                                <b className={event.kind}>{symbols[event.kind]}</b>
                                {event.key && <Issue item={event}/>}
                                <span>{event.label} · {event.at == null ? 'Time unknown' : date(event.at)}
                                    {event.kind === 'repair' && <> → {event.end == null ? 'Unknown' : date(event.end)}</>}</span>
                                {event.at != null && <button onClick={() => jump(event.at)}>Locate</button>}
                            </div>)}
                        </div>}
                    </React.Fragment>;
                })}
                {current >= 0 && current < width && <div className="nowLine" style={{'--now':current+'px'}}><span>Now</span></div>}
            </div>
        </div>
        {inspected && <DetailPanel title={inspected.row.plan+' · '+inspected.row.aircraftId} close={()=>inspect(null)}>
            <strong>{details(inspected.event)}</strong>
            {inspected.event.key && <Issue item={inspected.event}/>}
            <Evidence report={inspected.row.report}/>
        </DetailPanel>}
        <small className="timeHint" role="status">{hint || 'Select an activity for details. Expand a row for exact UTC times and Jira links.'}</small>
    </>;
}

export default function Planner({ data, model, simulate, initialAircraft='' }) {
    const [query,setQuery] = useState(initialAircraft);
    const [level,setLevel] = useState('');
    const [wide,setWide] = useState(false);
    const [selected,setSelected] = useState(null);
    const [event,setEvent] = useState(null);
    const [layout,setLayout] = useState('Timeline');
    const reports = new Map(data.evidence.map(report=>[report.aircraftId,report]));
    const rows = data.timelines.filter(row => (!level || row.severity === level) &&
        [row.aircraftId,row.model,...row.events.map(item => item.label)].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(row=>({...row,report:reports.get(row.aircraftId)}));
    useEffect(() => {
        const escape = e => { if (e.key === 'Escape' && !selected) setWide(false); };
        window.addEventListener('keydown',escape);
        return () => window.removeEventListener('keydown',escape);
    },[selected]);
    return <section className={'panel planner'+(wide ? ' expanded' : '')}>
        <div className="tools">
            <h2>Schedule · UTC</h2>
            <label><Icon name="Search"/><input type="search" aria-label="Find aircraft" placeholder="Aircraft or activity" value={query} onChange={e => setQuery(e.target.value)}/></label>
            <select aria-label="Planner severity" value={level} onChange={e => setLevel(e.target.value)}>
                <option value="">All severities</option>{['RED','AMBER','UNKNOWN','GREEN'].map(value => <option key={value}>{value}</option>)}</select>
            <button aria-pressed={wide} onClick={() => setWide(!wide)}>{wide ? 'Exit expanded' : 'Expand planner'}</button>
        </div>
        <div className="segments viewMode">{['Timeline','List','Board'].map(name=>
            <button key={name} aria-pressed={layout===name} onClick={()=>setLayout(name)}>{name}</button>)}</div>
        {rows.length ? layout !== 'Timeline' ? <PlanOverview rows={rows} board={layout==='Board'}
            inspect={row=>{setSelected(row);setEvent(null);}}/> : <TimeGrid rows={rows} now={data.now} simulate={simulate} open={(row,activity) => {
            setSelected(row); setEvent(activity);
        }}/> : <Empty icon="Fleet" title="No matching aircraft">Check the filters and visible Aircraft IDs.</Empty>}
        {selected && <Drawer row={model.fleet.find(row => row.aircraftId === selected.aircraftId)} close={() => setSelected(null)}>
            {event && <strong>{details(event)}</strong>}
            <Evidence report={data.evidence.find(row => row.aircraftId === selected.aircraftId)} simulate={simulate}/>
        </Drawer>}
    </section>;
}

// Every presentation uses the same filtered snapshot and severity. Board
// columns are read-only, since moving an aircraft cannot change its risk.
function PlanOverview({ rows, board, inspect }) {
    const groups = board ? ['RED','AMBER','UNKNOWN','GREEN'] : ['All aircraft'];
    return <div className={board ? 'riskBoard' : 'planList'}>
        {groups.map(group=>{
            const items = rows.filter(row=>!board || row.severity===group);
            return <section key={group}>
                <h3 className={board ? group : undefined}>{group} · {items.length}</h3>
                {items.map(row=><button key={row.aircraftId} onClick={()=>inspect(row)}>
                    <strong>{row.aircraftId}</strong><Badge level={row.severity}/>
                    <span>{row.report?.explanation}
                        {row.report?.repairs.map(r=><small key={r.key}>{r.key} · {r.duration == null ? 'Duration unknown' : r.duration+' h'}
                            {r.prerequisites?.length>0 && ' · After '+r.prerequisites.join(', ')}</small>)}
                    </span>
                    <small>Ready · {row.report?.readiness == null ? 'Unknown' : date(row.report.readiness)}</small>
                    {row.report?.repairs.filter(r=>r.overdue || r.late).map(r=>
                        <span className="criticalText" key={r.key}>{r.key} · {r.overdue ? 'Overdue' : 'Projected miss'}</span>)}
                    {row.report?.warnings.map(text=><small key={text}>{text}</small>)}
                </button>)}
                {!items.length && <small>No matching aircraft</small>}
            </section>;
        })}
    </div>;
}
