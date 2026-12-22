import { JiraSettings } from './Onboarding';
import ContextGraph from './ContextGraph';
import Recommendations from './Recommendations';
import React, { useState } from 'react';
import RenewalReview from './RenewalReview';
import Watch from './Watch';
import { call } from './jira';
import { Icon, Empty, Issue, Pages, Drawer, date } from './Operations';

const labels = { RED:'Flight conflicts', AMBER:'Maintenance risks', UNKNOWN:'Unknown risk', GREEN:'No detected conflicts' };

export function Badge({ level }) {
    return <span className={'badge ' + level}>{level}</span>;
}

export function Evidence({ report, simulate }) {
    if (!report) return null;
    const { flight, readiness, repairs, warnings, actions, bufferMinutes, delayMinutes } = report;
    return <section className="panel evidence">
        <h2><Badge level={report.severity}/> {report.model}</h2>
        {simulate && <button className="primary" onClick={() => simulate(report.aircraftId)}>Simulate Scenario</button>}
        <ContextGraph report={report} simulate={simulate}/>
        <p>{report.explanation}</p>
        <div>Estimated readiness <strong>{readiness == null ? 'Unknown' : date(readiness)}</strong></div>
        {flight ? <div>Next flight · <Issue item={flight}/> {flight.number} · {date(flight.departure)}
            {flight.origin && flight.destination && <small>{flight.origin} → {flight.destination}</small>}
        </div> : <div>No visible future departure</div>}
        <small>Active defects · {repairs.length} · Planning buffer · {report.bufferHours} h</small>
        {bufferMinutes != null && <div>Maintenance buffer · {Math.floor(bufferMinutes)} min</div>}
        {delayMinutes > 0 && <div>Estimated delay · {readiness == null && 'at least '}{Number(delayMinutes.toFixed(2)) || '<0.01'} min</div>}
        {repairs.map(repair => <article key={repair.key}>
            <Issue item={repair}/> {repair.summary}
            {repair.status && <small>{repair.status}</small>}
            {repair.startAfter != null && <small>Earliest allowed start · {date(repair.startAfter)}</small>}
            {repair.prerequisites?.map(key => <small key={key}>Blocked by <Issue item={{key}}/></small>)}
            {repair.engineer && <small>Assigned to {repair.engineer}</small>}
            {repair.parts.map(part => <p key={part.key}><Issue item={part}/> {part.name || 'Required part'} · {part.available ? 'Available' : 'ETA ' + date(part.eta)}
                {part.delayed && ' · Delayed'}{part.unconfirmed && ' · Arrival unconfirmed'}</p>)}
            <p>Start · {date(repair.start)} · {repair.duration ?? '—'} h</p>
            <p>Completion · {repair.completion == null ? 'Unknown' : date(repair.completion)}</p>
            {repair.completion == null && repair.earliestCompletion != null &&
                <small>Cannot finish before {date(repair.earliestCompletion)}</small>}
            <p>Deadline · {date(repair.deadline)} {repair.overdue ? '· Overdue' : repair.late ? '· Projected miss' : ''}</p>
        </article>)}
        {warnings.map(text => <p key={text}><strong>Check</strong> · {text}</p>)}
        <Recommendations report={report} simulate={simulate}/>
        {actions.map(text => <small key={text}>{text}</small>)}
        <small>Independent repairs run in parallel unless linked. Planning estimates only. No dispatch authorization.</small>
    </section>;
}

// All rows share a 24-hour ruler starting at the last successful snapshot.
// Keep out-of-window and missing times out of the plot, never clamp to "now".
function RepairWindow({report,now}) {
    const end = now + 86400000;
    const position = ms=>100*(ms-now)/(end-now)+'%';
    const departure = report.flight?.departure;
    const finish = report.readiness;
    if (finish == null || departure == null || Math.min(finish,departure)>end) return null;
    return <span className="windowTrack" aria-hidden="true" title="Next 24 hours · readiness bar and departure marker">
        <i style={{width:position(Math.min(finish,end))}}/>
        {finish>departure && departure<end && <i className="lateSegment" style={{left:position(departure),right:100*(end-Math.min(finish,end))/(end-now)+'%'}}/>}
        {departure<=end && <b style={{left:position(departure)}}/>}
    </span>;
}

export function Priority({ data, fleet, overview, simulate }) {
    const [query,setQuery] = useState('');
    const [level,setLevel] = useState('');
    const [sort,setSort] = useState('severity');
    const [selected,select] = useState(null);
    // Use the same next-flight and active repair evidence as the planner.
    const due = data.watch?.deadlines.filter(item=>item.deadline >= data.now) || [];
    const urgent = row=>row.severity === 'RED' || row.repairs.some(r=>r.overdue || r.late);
    const delayed = row=>row.delayMinutes > 0;
    // A known flight conflict takes precedence over a missing deadline in
    // the risk engine. Count evidence gaps independently of that severity.
    const filters = {
        incomplete:row=>row.severity === 'UNKNOWN' || row.warnings.length > 0,
        critical:urgent,
        due:row=>due.some(item=>item.aircraftId===row.aircraftId),
        delayed,
    };
    const rows = data.evidence.filter(item => (overview || item.severity !== 'GREEN') &&
        (!level || (filters[level] ? filters[level](item) : level === item.severity)) && [item.aircraftId,item.model,item.flight?.number,...item.keys,
            ...item.repairs.flatMap(r => [r.summary,r.engineer,...(r.parts || []).map(part => part.name)])].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
    if (sort === 'departure') rows.sort((a,b) => (a.flight?.departure ?? Infinity) - (b.flight?.departure ?? Infinity));
    const levels = Object.keys(labels).filter(key => overview || key !== 'GREEN');
    const counts = data.counts;
    const reports = new Map(data.evidence.map(report => [report.aircraftId,report]));
    return <>
        {overview && <div className="metrics">
            {[
                ['', 'Aircraft monitored', counts.total, data.synthetic ? 'Synthetic fleet' : 'Visible in MGD'],
                ['critical','Critical risks',data.evidence.filter(urgent).length,'Flight or MEL conflicts'],
                ['due','MEL deadlines',data.watch ? due.length : '—','Next '+(data.watch?.deadlineWindowHours || 24)+' h · defects'],
                ['delayed','Projected delays',data.evidence.filter(delayed).length,'Upcoming flights'],
            ].map(([key,label,value,hint])=><button key={key} className={'panel metric '+key}
                aria-pressed={level===key} onClick={()=>{setLevel(key);setQuery('');}}>
                <span>{label}</span><b>{value}</b><small>{hint}</small>
                <Icon name={({critical:'Conflicts',due:'MEL Deadline Intelligence',delayed:'Flight Schedule'})[key] || 'Fleet'} size={18}/>
            </button>)}
        </div>}
        {overview && data.watch && <Watch watch={data.watch} reports={reports} select={select}/>}
        <section className="panel queue">
            <div className="tools">
                <h2>{overview ? 'Fleet priority' : 'Active exceptions'}</h2>
                <button onClick={() => {setLevel('incomplete');setQuery('');}}>Incomplete · {data.evidence.filter(filters.incomplete).length}</button>
                <label><Icon name="Search"/><input type="search" aria-label="Search priority list" placeholder="Aircraft, flight, issue" value={query} onChange={e => setQuery(e.target.value)}/></label>
                <select aria-label="Severity" value={level} onChange={e => setLevel(e.target.value)}>
                    <option value="">All severities</option>
                    <option value="incomplete">Incomplete data</option>
                    {overview && <><option value="critical">Critical risks</option><option value="due">Upcoming MEL</option><option value="delayed">Projected delays</option></>}{levels.map(key => <option key={key}>{key}</option>)}</select>
                <select aria-label="Priority order" value={sort} onChange={e => setSort(e.target.value)}>
                    <option value="severity">Severity first</option><option value="departure">Next departure</option></select>
            </div>
            <small className="trackLegend"><i/> Readiness <b/> Departure · 24 h from assessment</small>
            {!rows.length ? <Empty icon="Fleet" title={level || query ? 'No matching aircraft' : 'No aircraft in this view'}>
                {level || query ? <button onClick={() => {setLevel('');setQuery('');}}>Clear filters</button> : 'Check visible MGD work items and Aircraft IDs.'}
            </Empty> :
                <Pages rows={rows} key={JSON.stringify([level,query,sort])}>{items => items.map(row =>
                    <article className="priority" key={row.aircraftId}>
                        <button className="priorityRow" onClick={() => select(row)}>
                            <span><Badge level={row.severity}/><strong>{row.aircraftId}</strong><small>{row.model || 'Model unavailable'}</small></span>
                            <span>{row.repairs[0]?.summary || 'No confirmed active defect'}<small>{overview && row.severity!=='GREEN' ? row.resolution?.options.find(option=>option.reduction>0)?.title || row.explanation : row.explanation}</small>
                                {!overview && row.repairs.flatMap(r=>r.parts || []).filter(p=>!p.available).slice(0,1).map(p=>
                                    <small key={p.key}>Required · {p.name || p.key} · ETA {date(p.eta)}</small>)}
                                {row.warnings.length > 0 && <small>{row.warnings[0]}</small>}</span>
                            <span className="delayValue" data-late={row.delayMinutes > 0}><small>Delay</small>{row.delayMinutes == null ? 'Unknown' :
                                (row.readiness == null ? '≥ ' : '')+Math.ceil(row.delayMinutes)+' min'}</span>
                            <span><small>Ready · UTC</small>{date(row.readiness)}
                                <RepairWindow report={row} now={data.now}/></span>
                            <span><small>{row.flight?.number || 'Next departure'}</small>{date(row.flight?.departure)}</span>
                            <Icon name="Next"/>
                        </button>
                        <details><summary>Times and records</summary>
                        {row.repairs.filter(r=>r.overdue || r.late).map(r=><small key={r.key} className="criticalText">
                            {r.key} · {r.overdue ? 'Overdue' : 'Projected miss'} · {date(r.deadline)}
                        </small>)}
                        {row.repairs.some(repair => repair.deadline != null) && <small className="comparison">
                            {row.repairs.filter(repair => repair.deadline != null).map(repair =>
                                <span key={repair.key}>{repair.key} · Finish {date(repair.completion)} · Due {date(repair.deadline)}</span>)}
                        </small>}
                        <div className="related">{row.keys.map(key => <Issue item={{key}} key={key}/>)}</div></details>
                        {!overview && <Recommendations report={row} simulate={simulate}/>}
                    </article>)}</Pages>}
        </section>
        {selected && <Drawer row={fleet.find(row => row.aircraftId === selected.aircraftId)} close={() => select(null)}>
            <Evidence simulate={simulate} report={selected}/>
        </Drawer>}
    </>;
}

// Each approved step creates at most one aircraft's three issues. The parent
// disables navigation while work is in progress so the progress state stays visible.
// Search can lag behind a successful create. Re-evaluate the exact receipt
// slots on each dashboard refresh, including the optional independent repair.
function demoStatus(notice, records) {
    if (!notice?.expected) return notice;
    const { created, skipped, expected } = notice;
    const verified = new Set(records.filter(row => row.verifiedDemo)
        .map(row => row.aircraftId + '/' + row.demoSlot));
    const count = expected.filter(key => verified.has(key)).length;
    const check = count === expected.length ? 'Workspace verified · ' + count + ' synthetic issues visible.' :
        'Verification pending · ' + count + ' of ' + expected.length + ' visible. Refresh after indexing and check issue access.';
    return `${created} Jira items created · ${skipped} already recorded. ${check}`;
}

export function Demo({ records, config, refresh, busy, setBusy, notice, setNotice }) {
    const [preview,setPreview] = useState(null);
    const [choice,setChoice] = useState('');
    const [extra,setExtra] = useState(false);
    const [review,setReview] = useState(null);
    const renewal = config.renewal;
    // Viewing the proposed scenarios is read-only. Keep the Jira write gate on
    // the approval step and let the resolver independently recheck each batch.
    const blocked = config.blockers.length > 0;
    async function run(task) {
        setBusy(true);
        setNotice('');
        try { await task(); }
        catch (error) { setNotice(error.message || 'Request failed. Review Jira and retry.'); }
        finally { setBusy(false); }
    }
    async function renew() {
        let index = review.index;
        try {
            while (true) {
                setNotice('Renewing demo aircraft ' + (index+1) + ' of 8…');
                const result = await call('renewDemo',{index,anchor:review.anchor,operation:review.operation,generated:review.generated,approval:'RENEW MGD DEMO'});
                if (result.done) break;
                index = result.index;
            }
            setNotice('Demo schedule renewed and verified. Refresh again if Jira is still indexing.');
        } catch (error) {
            setNotice('Renewal stopped. ' + error.message + ' Resolve the issue and resume from Overview.');
        }
        setReview(null);
        await refresh();
    }
    async function create() {
        let created = 0;
        let skipped = 0;
        for (let index=0; index<preview.length; index++) {
            setNotice(`Creating synthetic demo records · Aircraft ${index+1} of ${preview.length} · ${created} created · ${skipped} already recorded`);
            try {
                const result = await call('loadDemo', { index, approval:'CREATE MGD DEMO', ...(extra && index === 1 && {extraApproval:'ADD VT-MGB REPAIR'}) });
                created += result.created.length;
                skipped += result.skipped;
            } catch (error) {
                throw new Error(`${created} created in prior steps. ${error.message} Retry after checking the cause.`);
            }
        }
        setNotice('Verifying workspace against visible Jira records…');
        setPreview(null);
        const result = await refresh();
        const expected = preview.flatMap(([defect], index) =>
            ['defect','part','flight', ...(extra && index === 1 ? ['independent'] : [])]
                .map(slot => defect.aircraftId + '/' + slot));
        if (result) setNotice({created, skipped, expected});
        else setNotice('Could not verify created issues. Check Jira access and refresh before retrying.');
    }
    return <section className="panel demo">
        <div className="tools"><h2>Synthetic records · MGD</h2>
            <button className="primary" disabled={busy || !!review} aria-expanded={!!preview}
                onClick={() => preview ? setPreview(null) : run(async () => setPreview(await call('previewDemo')))}>
                {preview ? 'Close preview' : 'Load Demo Data'}
            </button>
            {renewal?.anchor && <button disabled={busy || !!preview || !!review || !config.canEdit}
                onClick={() => run(async () => setReview(await call('reviewRenewal')))}>{renewal.pending ? 'Resume renewal' : 'Renew demo schedule'}</button>}
        </div>
        {renewal?.anchor && <small>Last demo renewal · {renewal.last ? date(renewal.last) : 'Never'}
            {!config.canEdit && ' · Edit Issues permission required to renew.'}</small>}
        {renewal?.pending && <p role="alert">Partial demo renewal · {renewal.pending.index} of 8 aircraft processed. Schedule data may be mixed until completed.</p>}
        {review && <RenewalReview review={review} busy={busy}
            confirm={() => run(renew)} cancel={() => setReview(null)}/>}
        {(config.options.length > 1 || (config.review && config.options.length === 1)) && config.canManage && <div className="tools">
            <span>Spare Part · Part Name {config.selected && '· ' + config.selected}</span>
            {config.samples?.map(sample => <small key={sample.id}>{sample.id} · {sample.populated} populated</small>)}
            <select aria-label="Part Name field" value={choice} disabled={busy} onChange={e => setChoice(e.target.value)}>
                <option value="">Choose verified ID</option>{config.options.map(id => <option key={id}>{id}</option>)}</select>
            <button disabled={!choice || busy} onClick={() => run(async () => {
                await call('saveMapping',{fieldId:choice});
                setNotice('Saved Part Name mapping for MGD.');
                await refresh();
            })}>Save mapping</button>
        </div>}
        {blocked && <div className="demoSetup" role="status" id="demo-setup">
            <strong>{preview ? 'Preview only · Jira creation needs setup' : 'Demo setup required before creating issues'}</strong>
            <ul>{config.blockers.map(text => <li key={text}>{text}</li>)}</ul>
            <button disabled={busy} onClick={refresh}>Recheck Jira setup</button>
            <JiraSettings path="/secure/admin/ViewFieldScreens.jspa">Screens</JiraSettings>{' '}
            <JiraSettings path="/secure/admin/ViewCustomFields.jspa">Custom fields</JiraSettings>{' '}
        </div>}
        {preview && <>
            <p>Review up to {extra ? 25 : 24} new [MELGuard demo] items in MGD. Times are approximate until the first approval. Existing items will be skipped.</p>
            <label className="extraDemo"><input type="checkbox" checked={extra} disabled={busy} onChange={e => setExtra(e.target.checked)}/>
                Include an additional VT-MGB demo defect · Independent cabin panel repair, 9 h, due 11 h after demo start. This creates at most one additional Jira issue.</label>
            {preview.map(([defect,part,flight]) => <article key={defect.aircraftId}>
                <strong>{defect.aircraftId}</strong> · {defect.model} · {defect.summary} · {defect.repairDuration} h
                <small>{part.partName} · ETA {date(part.eta)} · Deadline {date(defect.deadline)} · {flight.flightNumber} {flight.origin} → {flight.destination} · {date(flight.departure)}</small>
            </article>)}
            <div className="tools"><button disabled={busy || blocked} aria-describedby={blocked ? "demo-setup" : undefined} className="primary" onClick={() => run(create)}>Approve and create in MGD</button>
                <button disabled={busy} onClick={() => setPreview(null)}>Cancel</button></div>
        </>}
        <div role="status">{demoStatus(notice, records)}</div>
    </section>;
}
