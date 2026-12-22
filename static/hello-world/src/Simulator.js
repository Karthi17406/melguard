import { PlanLibrary, Comparison } from './PlanLibrary';
import React, { useEffect, useState } from 'react';
import { Provider } from './provider';
import { date, Issue, Empty, DetailPanel } from './Operations';
import { Badge } from './Intelligence';
import { TimeGrid } from './Planner';

const HOUR = 3600000;
const inputTime = ms => ms == null ? '' : new Date(ms).toISOString().slice(0,16);
const minutes = value => value == null ? 'Unknown' : Number(value.toFixed(2)) + ' min';
const hours = value => value == null ? 'Unknown' : Number((value/60).toFixed(2)) + ' h';

function Assumptions({ reserve, report, changes, setChanges, now }) {
    const parts = new Map(report.repairs.flatMap(repair => repair.parts.map(part => [part.key,part])));
    function value(key,field,fallback) {
        const found = changes.find(item => item.key === key && item.field === field);
        return found ? found.value : fallback;
    }
    function edit(key,field,input) {
        setChanges(previous => {
            const rest = previous.filter(item => item.key !== key || item.field !== field);
            return input === '' ? rest : [...rest,{key,field,value:input}];
        });
    }
    const time = (key,field,ms) => value(key,field,ms == null ? '' : new Date(ms).toISOString());
    return <div className="assumptions">
        {report.flight && <fieldset><legend>Flight · <Issue item={report.flight}/></legend>
            <label>Departure · UTC<input type="datetime-local" value={time(report.flight.key,'departure',report.flight.departure).slice(0,16)}
                onChange={e=>edit(report.flight.key,'departure',e.target.value && e.target.value+'Z')}/></label>
            <label>Aircraft allocation<select value={value(report.flight.key,'replacement','')}
                onChange={e=>edit(report.flight.key,'replacement',e.target.value)}>
                <option value="">{report.aircraftId}</option>
                {reserve && <option value={reserve.aircraftId}>{reserve.aircraftId} · conditional</option>}
            </select></label>
            {!reserve && <small>No eligible nominated reserve visible. Verify model, origin and rotation.</small>}
        </fieldset>}
        {[...parts.values()].map(part => {
            const eta = time(part.key,'eta',part.eta);
            const ms = eta ? Date.parse(eta) : null;
            return <fieldset key={part.key}><legend>Part · <Issue item={part}/></legend>
                <strong>{part.name || 'Name unavailable'}</strong>
                <label>Arrival · UTC<input type="datetime-local" value={inputTime(ms)}
                    onChange={e => edit(part.key,'eta',e.target.value && e.target.value+'Z')}/></label>
                <div className="quick">{[-12,-6,-3,-1,1,3,6,12].map(n => <button key={n} disabled={ms == null}
                    aria-label={part.key+' '+Math.abs(n)+' hours '+(n < 0 ? 'earlier' : 'later')}
                    onClick={() => edit(part.key,'eta',new Date(ms+n*HOUR).toISOString())}>
                    {n>0?'+':''}{n}h</button>)}</div>
                {changes.some(c => c.key === part.key) && ms <= now && <small>Scenario assumes the part is available now. Repairs cannot start in the past.</small>}
            </fieldset>;
        })}
        {report.repairs.map(repair => {
            const duration = value(repair.key,'repairDuration',repair.duration ?? '');
            const after = time(repair.key,'startAfter',repair.startAfter);
            const adjust = e => edit(repair.key,'repairDuration',e.target.value === '' ? '' : Number(e.target.value));
            return <fieldset key={repair.key}><legend>Repair · <Issue item={repair}/></legend>
                <strong>{repair.summary}</strong>
                <label>Duration (h)<input type="number" min="0" max="8760" step="any" value={duration} onChange={adjust}/></label>
                <input aria-label={repair.key+' repair hours'} type="range" min="0" max={Math.max(24,Number(duration))} step="0.25"
                    value={duration} disabled={duration === ''} onChange={adjust}/>
                <label>Earliest start · UTC<input type="datetime-local" value={after.slice(0,16)}
                    onChange={e => edit(repair.key,'startAfter',e.target.value && e.target.value+'Z')}/></label>
                {['engineerAt','hangarAt'].map(field=><label key={field}>
                    {field==='engineerAt'?'Engineer':'Hangar'} available · UTC
                    <input type="datetime-local" value={time(repair.key,field,repair.resources?.[field]).slice(0,16)}
                        onChange={e=>edit(repair.key,field,e.target.value && e.target.value+'Z')}/>
                </label>)}
            </fieldset>;
        })}
        {!report.repairs.length && <small>No confirmed active repairs. Check defect status in Jira.</small>}
    </div>;
}

function Column({ title, report }) {
    return <section className="panel scenarioColumn">
        <h2>{title} <Badge level={report.severity}/></h2>
        <p>{report.explanation}</p>
        <dl>
            <dt>Readiness</dt><dd>{date(report.readiness)}</dd>
            <dt>Flight {report.flight?.number}</dt><dd>{date(report.flight?.departure)}</dd>
            <dt>Estimated delay</dt><dd>{report.readiness == null && report.delayMinutes > 0 && 'At least '}{minutes(report.delayMinutes)}</dd>
            <dt>Planning buffer</dt><dd>{minutes(report.bufferMinutes)}</dd>
        </dl>
        {report.repairs.map(repair => <article key={repair.key}>
            <Issue item={repair}/> · {repair.duration ?? 'Unknown'} h · {repair.summary}
            {repair.parts.map(part => <small key={part.key}>{part.key} · ETA {date(part.eta)} {part.available && '· Available'}</small>)}
            <small>Start {date(repair.start)} · Finish {date(repair.completion)}</small>
            <small>Due {date(repair.deadline)} {repair.overdue ? '· Overdue' : repair.late ? '· Projected miss' : ''}</small>
        </article>)}
        {report.warnings.map(text => <p className="check" key={text}>Check · {text}</p>)}
    </section>;
}

function warningMessages(report) {
    // Keep conservative classifications visible even with the detail drawer closed.
    const messages = new Set(report.warnings);
    if (report.severity !== 'GREEN' && report.explanation) messages.add(report.explanation);
    if (report.readiness == null) messages.add('Readiness unknown. Verify the missing inputs.');
    for (const repair of report.repairs) {
        if (repair.overdue || repair.late) messages.add(repair.key + (repair.overdue ? ' · Overdue' : ' · Projected miss'));
    }
    return [...messages];
}

function Warnings({ title, messages }) {
    return messages.length > 0 && <div className="operationalWarning">
        <strong>{title}</strong>
        {messages.map(text=><p key={text}>{text}</p>)}
    </div>;
}

function Projection({values,original,simulated}) {
    if (!values) return null;
    const {before,after,resolved,avoided,earlier,bufferChange} = values;
    const count = n=>n ?? 'Unknown';
    const delta = key=>before[key] == null || after[key] == null ? null : before[key]-after[key];
    const rows = [
        ['Flight delay', 'delay', avoided, minutes],
        ['Maintenance finish', 'finish', earlier, date],
        ['Departure buffer', 'buffer', bufferChange, minutes],
        ['MEL breaches', 'breaches', delta('breaches'), count],
        ['Conflicts', 'conflicts', delta('conflicts'), count],
    ];
    // A changed schedule can mask a maintenance deadline miss. Pair each
    // repair by issue key and show its own overrun even when delay is zero.
    const parts = report=>new Map(report.repairs.flatMap(r=>r.parts.map(p=>[p.key,p])));
    const proposedParts = parts(simulated);
    const breach = r=>r?.completion == null || r.deadline == null ? null : Math.max(0,(r.completion-r.deadline)/60000);
    return <div className="projection">
        <table aria-label="Projected operational impact">
            <thead><tr><th>Measure</th><th>Baseline</th><th>Simulated</th><th>Improvement</th></tr></thead>
            <tbody>
                <tr><th scope="row">Planning risk</th><td data-label="Baseline"><Badge level={original.severity}/></td>
                    <td data-label="Simulated"><Badge level={simulated.severity}/></td><td data-label="Improvement">—</td></tr>
                {[...parts(original)].map(([key,part])=><tr key={key}>
                    <th scope="row">ETA · <Issue item={part}/></th>
                    <td data-label="Baseline">{date(part.eta)}</td>
                    <td data-label="Simulated">{date(proposedParts.get(key)?.eta)}</td>
                    <td data-label="Improvement">—</td></tr>)}
                {original.repairs.map(r=>{
                    const a = breach(r);
                    const b = breach(simulated.repairs.find(item=>item.key===r.key));
                    const gain = a == null || b == null ? null : a-b;
                    return <tr className="outcomeRow" key={r.key}><th scope="row">MEL breach · <Issue item={r}/></th>
                        <td data-label="Baseline">{minutes(a)}</td><td data-label="Simulated">{minutes(b)}</td>
                        <td data-label="Improvement" className={gain>0?'gain':gain<0?'loss':''}>{minutes(gain)}{gain<0 && ' · worse'}</td></tr>;
                })}
                {rows.map(([label,key,value,format])=><tr className={key === 'delay' ? 'outcomeRow' : undefined} key={key}>
                <th scope="row">{label}</th><td data-label="Baseline">{format(before[key])}</td>
                <td data-label="Simulated">{format(after[key])}</td>
                <td data-label="Improvement" className={value>0?'gain':value<0?'loss':''}>
                    {format===count ? count(value) : minutes(value)}{value<0 && ' · worse'}
                </td></tr>)}</tbody>
        </table>
        <small>Delay avoided vs proposed schedule · {minutes(avoided)} · Matching breaches resolved · {count(resolved)}.
            Net delay below includes departure shifts. Projections only.</small>
    </div>;
}

function Impact({ result }) {
    const [compare,setCompare] = useState(false);
    const { impact, recommendations, simulated } = result;
    const originalWarnings = warningMessages(result.original);
    const scenarioWarnings = warningMessages(simulated);
    const shared = originalWarnings.filter(text=>scenarioWarnings.includes(text));
    return <section className="panel impact">
        <div className="tools"><h2>Projected impact</h2>
            <button onClick={()=>setCompare(true)}>View comparison</button>
        </div>
        <Projection values={result.projected} original={result.original} simulated={simulated}/>
        <div className="impactStats">
            <span>Readiness · {impact.minutesSaved == null ? 'Unknown' : impact.minutesSaved === 0 ? 'Unchanged' : hours(Math.abs(impact.minutesSaved)) + (impact.minutesSaved < 0 ? ' lost' : ' saved')}</span>
            <span>Net delay {impact.delayReduction < 0 ? 'increase' : 'reduction'} · {minutes(impact.delayReduction == null ? null : Math.abs(impact.delayReduction))}</span>
            <span>Flight · {simulated.replacement && simulated.replacement.aircraftId+" · conditional · "}{simulated.flightRisk || (simulated.bufferMinutes == null ? 'Unknown' : 'Outside risk window')}</span>
        </div>
        <Warnings title="Both plans" messages={shared}/>
        <Warnings title="Original" messages={originalWarnings.filter(text=>!shared.includes(text))}/>
        <Warnings title="Simulated" messages={scenarioWarnings.filter(text=>!shared.includes(text))}/>
        {compare && <DetailPanel wide title="Scenario comparison" close={()=>setCompare(false)}>
            <div className="comparisonColumns">
                <Column title="Original" report={result.original}/>
                <Column title="Simulated" report={simulated}/>
            </div>
            {impact.deadlineChanges.map(change => <small key={change.key}>{change.key} · Deadline margin {minutes(change.before == null ? null : change.before/60000)} → {minutes(change.after == null ? null : change.after/60000)}</small>)}
            {(recommendations.length > 0 || simulated.actions.length > 0) && <h2>Investigate next</h2>}
            {recommendations.map(item => <p key={item.key}><Issue item={item}/> · {item.latest == null ? item.reason :
                <>Latest arrival to avoid a flight delay · <strong>{date(item.latest)}</strong>.
                    {item.earlierMinutes > 0 && ' Investigate delivery '+minutes(Math.ceil(item.earlierMinutes))+' earlier.'}</>}</p>)}
            {recommendations.length > 0 && <small>Each cutoff changes one ETA and recomputes all repairs until readiness reaches departure. This allows zero margin and does not guarantee meeting deadlines or the {simulated.bufferHours} h buffer.</small>}
            {simulated.actions.map(action => <p key={action}>{action}</p>)}
        </DetailPanel>}
    </section>;
}

function Scenario({ baseline, adjusting, proposal, snapshot, revision }) {
    const {call} = React.useContext(Provider);
    const [changes,setChanges] = useState(proposal?.plan.changes || []);
    const [plans,setPlans] = useState(proposal?.plans || []);
    const [result,setResult] = useState(null);
    const [error,setError] = useState('');
    const [pending,setPending] = useState(true);
    const [retry,setRetry] = useState(0);
    const aircraftId = baseline.aircraftId;
    useEffect(() => {
        // The Forge bridge does not cancel a resolver in flight. Ignore any old
        // response after a new edit, reset, aircraft change or navigation.
        let current = true;
        setPending(true);
        setResult(null);
        setError('');
        const timer = setTimeout(async () => {
            try {
                const next = await call('simulate',{aircraftId,changes,...(plans.length ? {plans} : {})});
                if (current) setResult(next);
            } catch (failure) {
                if (current) setError(failure.message || 'Unable to calculate. Refresh and retry.');
            } finally {
                if (current) setPending(false);
            }
        },changes.length ? 400 : 0);
        return () => { current = false; clearTimeout(timer); };
    },[aircraftId,changes,plans,retry,snapshot,call]);
    const impactVisible = result && !pending && !error;
    return <>
        <div className="scenarioSplit" data-adjusting={adjusting}>
        {adjusting && <section className="panel" id="assumptions">
            <div className="tools"><h2>Scenario inputs · UTC</h2>
                <button onClick={() => setChanges([])}>Reset Scenario</button>
            </div>
            <Assumptions reserve={baseline.resolution?.reserve} report={result?.original || baseline} changes={changes} setChanges={setChanges} now={result?.now || Date.now()}/>
            <small>Clear to restore baseline values. Past ETAs assume immediate availability.</small>
        </section>}
        <div className="resultPane" aria-busy={pending}>
        {!adjusting && changes.length > 0 && <small>{changes.length} temporary changes applied</small>}
        {(pending || error) && <Warnings title="Baseline snapshot" messages={warningMessages(baseline)}/>}
        {pending && <div role="status">Recalculating both plans…</div>}
        {error && <div role="alert" className="panel">{error} <button onClick={() => setRetry(n=>n+1)}>Retry</button></div>}
        {!result && pending && <div className="skeleton" aria-hidden="true"><div/><div/></div>}
        {impactVisible && <Impact result={result}/>}
        </div>
        </div>
        <PlanLibrary revision={revision} aircraftId={aircraftId} plans={plans} setPlans={setPlans} changes={changes} setChanges={setChanges}
            initialName={proposal?.plan.name} pending={pending || !!error}/>
        {impactVisible && <div className="scenarioResults">
            <Comparison result={result}/>
            <section className="panel planner">
                <div className="tools"><h2>Maintenance comparison</h2><small>Calculated {date(result.now)}</small></div>
                <TimeGrid paired now={result.now} rows={result.timelines.map((row,i) => ({...row,report:i ? result.simulated : result.original,plan:i ? 'Simulated' : 'Original'}))
                    .concat((result.alternatives || []).flatMap((item,i)=>item.error ? [] :
                        [{...item.line,report:item.report,plan:(i+1)+' · '+item.name}]))}/>
            </section>
        </div>}
    </>;
}

export default function Simulator({ data, selected, select, proposal }) {
    const [adjusting,setAdjusting] = useState(!!proposal);
    // Keep the current aircraft stable even if a different risk moves to the top.
    const [initial] = useState(data.evidence[0]?.aircraftId);
    const report = data.evidence.find(item => item.aircraftId === (selected || initial));
    const current = report || data.evidence[0];
    return <>
        <section className="panel simulationNotice">
            <div className="tools"><h2>Scenario aircraft</h2>
                {current && <select aria-label="Scenario aircraft" value={report?.aircraftId || ""} onChange={e=>select(e.target.value)}>
                    {!report && <option value="">Select visible aircraft</option>}
                    {data.evidence.map(row => <option value={row.aircraftId} key={row.aircraftId}>{row.aircraftId} · {row.model || row.severity}</option>)}
                </select>}
                {report && <button className="primary" aria-expanded={adjusting} aria-controls="assumptions"
                    onClick={()=>setAdjusting(!adjusting)}>{adjusting ? 'Hide assumptions' : 'Adjust scenario'}</button>}
            </div>
            <small>Planning simulation only · No Jira edits or dispatch authority. Save plans before leaving.</small>
        </section>
        {report ? <Scenario revision={data.revision} snapshot={data.now} proposal={proposal} adjusting={adjusting} key={report.aircraftId} baseline={report}/> : <Empty icon="Fleet" title="No visible aircraft">Check MGD aircraft IDs and refresh.</Empty>}
    </>;
}
