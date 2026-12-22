import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { view } from '@forge/bridge';
import { Provider, live, createDemo } from './provider';
import { sections } from './jira';
import { Analytics, Fleet, Icon, JiraSite, Records, summarize, tabs } from './Operations';
import { Demo, Priority, Evidence } from './Intelligence';
import './App.css';
import DeadlineIntelligence from './DeadlineIntelligence';
import Planner from './Planner';
import Simulator from './Simulator';
import { Appearance, Menu, Navigation, useAppearance } from './Workspace';
import './Workspace.css';
import './Control.css';
import './Operational.css';
import Onboarding from './Onboarding';

function Diagnostics({ data }) {
    return <details className="panel">
        <summary>Jira mappings and search results</summary>
        {data.mapping.some(entry => entry.type === 'Aircraft Defect' && !entry.fields.some(field => field.key === 'deadline')) &&
            <p>Manual defects need a Maintenance Deadline date-time field on Aircraft Defect. Only demo records can use a stored deadline.</p>}
        {data.unavailable?.length > 0 && <>
            <strong>Unavailable optional fields</strong>
            <p>Check Jira field contexts, schemas and visibility before creating any field.</p>
            <ul>{data.unavailable.map(name => <li key={name}>{name}</li>)}</ul>
        </>}
        <p>Visible MGD items: {data.visible} · Matched: {data.records.length}</p>
        {data.mapping.map(entry => <p key={entry.id}><strong>{entry.type} ({entry.id})</strong> · {entry.fields.map(field =>
            field.name + ' (' + field.id + ')').join(', ')}</p>)}
    </details>;
}

function Dashboard({ data, updated, tab, controls }) {
    const model = useMemo(() => summarize(data.records, updated), [data, updated]);
    const reports = useMemo(()=>new Map(data.evidence.map(r=>[r.aircraftId,r])),[data.evidence]);
    const index = tabs.indexOf(tab) - 2;
    const overview = tab === 'Overview';
    return <>
        {data.warnings.map(message => <div role="status" key={message}>{message}</div>)}
        {!data.records.length && !data.warnings.some(message => message.startsWith('Browse Projects confirmed')) && <div role="status" className="notice"><Icon name="Search"/>
            {data.otherTypes.length ? 'Only other work types are visible in MGD: ' + data.otherTypes.join(', ') :
                'No visible work items in MGD. Check project contents and issue security in Jira.'}</div>}
        {data.records.some(record => !record.aircraftId) && <div className="notice">Items without a valid Aircraft ID are excluded from fleet totals.</div>}
        {overview && !data.synthetic && !data.records.length && <p>Add Aircraft Defect, Spare Part and Upcoming Flight issues in MGD with the same Aircraft ID. Link the part as blocking the defect. In a dedicated test project, you can preview and approve synthetic records under Demo setup.</p>}
        {overview && !data.synthetic && <details className="setupStrip" open={!data.records.length || !!data.config.renewal?.pending || !!controls.notice}>
            <summary>Demo setup{data.config.renewal?.pending ? ' · Renewal incomplete' : !data.records.length ? ' · Project connected' : ''}</summary>
            <Demo records={data.records} config={data.config} {...controls}/>
        </details>}
        {(overview || tab === 'Conflicts') && <Priority simulate={controls.simulate} data={data} fleet={model.fleet} overview={overview}/>}
        {tab === 'MEL Deadline Intelligence' && data.deadlines &&
            <DeadlineIntelligence data={data} planner={controls.planner} simulate={controls.simulate} refresh={controls.refresh}/>}
        {tab === 'Maintenance Planner' && <Planner initialAircraft={controls.planningId} data={data} model={model} simulate={controls.simulate}/>}
        {tab === 'What-If Simulator' && <Simulator proposal={controls.proposal} data={data} selected={controls.aircraft} select={controls.setAircraft}/>}
        {overview && <details className="secondary"><summary>Fleet breakdown</summary><Analytics model={model}/></details>}
        {tab === 'Fleet' && <Fleet fleet={model.fleet.map(row => ({ ...row, report:reports.get(row.aircraftId) }))}
            details={row => <Evidence simulate={controls.simulate} report={reports.get(row.aircraftId)}/>}/>}
        {index >= 0 && index < sections.length && <Records reports={data.evidence} rows={model.groups[index]} section={sections[index]}/>}
        {!data.synthetic && <Diagnostics data={data}/>}
        {overview && !data.synthetic && <details className="secondary"><summary>Ask Rovo</summary>
            <p>In Jira Chat → Agents, select MELGuard Maintenance Assistant if available.</p>
            <p>“Which deadlines are at risk?” · “Which parts are blocking this repair?”</p>
        </details>}
        <small>Maintenance planning only. Scheduling data does not establish airworthiness.</small>
    </>;
}

export default function App() {
    const [source,setSource] = useState(null);
    const [generation,restart] = useState(0);
    function open(next) {
        setSource(next);
        restart(value=>value+1);
    }
    // The initial choice is independent of live Jira discovery. Remounting
    // the provider also isolates any pending live request from a new demo.
    if (!source) return <Onboarding launch={()=>open(createDemo())} configure={()=>open(live)}/>;
    return <Provider.Provider value={source}>
        <Workspace key={generation} open={open} verifyFirst/>
    </Provider.Provider>;
}

export function Workspace({open,verifyFirst=false}) {
    const source = React.useContext(Provider);
    const demo = source.synthetic;
    const [confirm,setConfirm] = useState(false);
    const appearance = useAppearance();
    const [compact,setCompact] = useState(false);
    const [site,setSite] = useState('');
    const [busy,setBusy] = useState(false);
    const [notice,setNotice] = useState('');
    const [tab, navigate] = useState('Overview');
    const [aircraft,setAircraft] = useState('');
    const [planningId,setPlanningId] = useState('');
    const planner = id => {
        setPlanningId(id);
        navigate('Maintenance Planner');
    };
    const [proposal,setProposal] = useState(null);
    const simulate = (id,request=null) => {
        setProposal(request);
        setAircraft(id);
        navigate('What-If Simulator');
    };
    const [data, setData] = useState(null);
    const [updated, setUpdated] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Configuration starts only when the user selects live Jira. The successful
    // dashboard read is the snapshot opened by the final wizard action.
    const [entered,setEntered] = useState(!verifyFirst);
    const flight = useRef(false);
    const [interval,setIntervalMinutes] = useState(0);
    const [aged,setAged] = useState(false);
    const refresh = useCallback(async () => {
        // A ref closes the gap before React renders a disabled refresh button.
        if (flight.current) return;
        flight.current = true;
        setLoading(true);

        try {
            const result = await source.load();
            setError(null);
            setAged(false);
            const receivedAt = performance.now();
            setData(previous => {
                const changed = previous && JSON.stringify(previous.records) !== JSON.stringify(result.records);
                return {...result,receivedAt,receivedWall:Date.now(),changed,
                    revision:(previous?.revision || 0) + (changed ? 1 : 0)};
            });
            // A failed request must leave the last successful timestamp intact.
            setUpdated(result.now);
            return result;
        } catch (failure) {
            if (failure?.setupStage) {
                setEntered(false);
                navigate('Overview');
                setNotice('');
                setData(null);
                setProposal(null);
                setAircraft('');
                setPlanningId('');
            }
            // Permission or configuration failures must never expose cached records.
            if ((failure?.status && failure.status < 500 && failure.status !== 429) ||
                /permission|access|forbidden|visibility|association|ambiguous|sign in/i.test(failure?.message || '')) {
                setData(null);
                if (verifyFirst) setEntered(false);
            }
            setError(failure instanceof Error ? failure : new Error('Forge could not reach Jira. Check your Jira access.'));
        } finally {
            flight.current = false;
            setLoading(false);
        }
    }, [source,verifyFirst]);

    useEffect(() => {
        if (!demo) view.getContext().then(({siteUrl}) => {
            const url = new URL(siteUrl);
            if (url.protocol === 'https:') setSite(url.origin);
        }).catch(() => console.warn('Jira site URL unavailable. Open issues using the Jira bridge.'));
        view.theme.enable().catch(() => console.warn('Jira theme unavailable. Using local theme.'));
        refresh();
    }, [refresh,demo]);

    useEffect(() => {
        if (!data) return;
        // Manual mode has no background timer. Recheck freshness on return.
        if (!interval) {
            const checkAge = () => setAged(Date.now()-data.receivedWall >= 600000);
            checkAge();
            window.addEventListener('focus',checkAge);
            return () => window.removeEventListener('focus',checkAge);
        }
        const age = setTimeout(()=>setAged(true),Math.max(0,data.receivedWall+Math.max(interval,10)*60000-Date.now()));
        if (busy) return () => clearTimeout(age);
        let next = data.receivedWall + interval*60000;
        const check = () => {
            if (!document.hidden && Date.now() >= next) {
                next = Date.now()+interval*60000;
                refresh();
            }
        };
        const timer = setInterval(check,30000);
        document.addEventListener('visibilitychange',check);
        return () => {
            clearTimeout(age);
            clearInterval(timer);
            document.removeEventListener('visibilitychange',check);
        };
    },[interval,busy,data,refresh]);

    if (!demo && (!data || !entered)) return <Onboarding launch={()=>open(createDemo())} configure={refresh}
        verifying error={error} loading={loading} updated={updated} data={data}
        enter={()=>{navigate('Overview');setEntered(true);}}/>;

    return <main className="mg" data-mode={appearance.mode} data-compact={compact}>
        <header>
            <button className="railToggle" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
                onClick={()=>setCompact(!compact)}><Icon name="Sidebar"/></button>
            <div className="logo"><svg viewBox="0 0 40 44" aria-hidden="true">
                <path d="M20 2 37 8v13q0 12-17 21Q3 33 3 21V8Z" fill="#2563EB"/>
                <g transform="translate(8 8)" color="white"><Icon name="Fleet" size={24}/></g>
            </svg></div>
            <strong className="brand">MELGuard</strong>
            <h1>{tab === 'MEL Deadline Intelligence' ? 'MEL deadlines' : tab}</h1>
            {demo ? <>
                <strong className="demoBadge">Demo mode</strong>

                {confirm ? <>
                    <button onClick={()=>open(createDemo())}>Confirm reset · discard plans and reviews</button>
                    <button onClick={()=>setConfirm(false)}>Cancel</button>
                </> : <Menu label="Demo controls">
                    <button disabled={loading} onClick={refresh}>Refresh demo</button>
                    <button onClick={()=>setConfirm(true)}>Reset demo</button>
                </Menu>}
                <button className="liveSwitch" onClick={()=>open(live)}>Switch to live Jira workspace</button>
            </> : <>
            <div className="project"><b>MGD</b>{data?.records.some(r=>r.verifiedDemo) && <span> · Demo data present</span>}</div>
            <div className="connection" role="status">
                <span className={loading ? 'loading' : error ? 'failed' : 'connected'}>
                    {loading ? (data ? 'Refreshing' : 'Checking Jira') : error ? 'Refresh failed' : 'Jira connected'}
                </span>
                <small>{updated ? 'Last synced ' + new Date(updated).toUTCString() : 'No successful sync yet'}</small>
            </div>
            <button aria-label="Automatic refresh" title="Cycle refresh interval" onClick={()=>setIntervalMinutes(({0:10,10:30,30:5,5:0})[interval])}>
                {interval ? 'Every '+interval+' min' : 'Manual'}
            </button>
            <button className="primary" disabled={loading || busy} onClick={refresh}><Icon name="Refresh"/>Refresh</button>
            {open && <button disabled={busy} onClick={()=>open(createDemo())}>Launch interactive demo</button>}
            </>}
            <Appearance {...appearance}/>
        </header>
        <div className="workbench">
        <Navigation tab={tab} busy={busy} compact={compact} navigate={name=>{setProposal(null);setPlanningId('');navigate(name);}}/>
        <div className="content" key={tab} aria-busy={loading}>
            {demo && <small className="demoNote">Synthetic aircraft and records · Simulated approvals only · Live Rovo requires a configured Jira workspace and Rovo access.</small>}
            {demo && error && <div role="alert">{error.message} <button onClick={refresh}>Retry demo</button></div>}
            {data && !demo && (error || aged) && <div role="alert" className="notice">Data may be outdated. Refresh before making decisions.</div>}
            {data?.changed && !error && <small>Jira records changed · Check saved assumptions and earlier reviews.</small>}
            {!data && loading ? <div className="skeleton" aria-hidden="true">{Array.from({length:6}, (_,i) => <div key={i}/>)}</div> :
                !data && error ? null :
                <JiraSite.Provider value={demo ? null : site}>
                    <Dashboard key={tab === 'What-If Simulator' ? tab : data.now} data={data} tab={tab} controls={{busy,setBusy,notice,setNotice,refresh,planner,planningId,simulate,aircraft,proposal,setAircraft:id=>{setProposal(null);setAircraft(id);}}} updated={updated}/>
                </JiraSite.Provider>}
        </div>
        </div>
    </main>;
}
