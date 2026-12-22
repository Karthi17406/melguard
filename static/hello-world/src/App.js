import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { view } from '@forge/bridge';
import { loadDashboard, sections } from './jira';
import { Analytics, Empty, Fleet, Icon, JiraSite, Records, summarize, tabs } from './Operations';
import { Demo, Priority, Evidence } from './Intelligence';
import './App.css';
import DeadlineIntelligence from './DeadlineIntelligence';
import Planner from './Planner';
import Simulator from './Simulator';
import { Appearance, Navigation, useAppearance } from './Workspace';
import './Workspace.css';

function Failure({ error, refresh }) {
    const denied = [401,403,404].includes(error.status);
    const config = !error.status && /association|ambiguous|mismatch|unavailable|work type|expected MGD/.test(error.message);
    return <section role="alert" className="panel failure">
        <Empty icon="Conflicts" title={denied ? 'Check Jira access and project visibility' :
            config ? 'Check MGD configuration' : 'Unable to load Jira data'}>
            <p>{error.message}</p><button onClick={refresh}>Retry</button>
        </Empty>
    </section>;
}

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
    const index = tabs.indexOf(tab) - 2;
    const overview = tab === 'Overview';
    return <>
        {data.warnings.map(message => <div role="status" key={message}>{message}</div>)}
        {!data.records.length && !data.warnings.some(message => message.startsWith('Browse Projects confirmed')) && <div role="status" className="notice"><Icon name="Search"/>
            {data.otherTypes.length ? 'Only other work types are visible in MGD: ' + data.otherTypes.join(', ') :
                'No visible work items in MGD. Check project contents and issue security in Jira.'}</div>}
        {data.records.some(record => !record.aircraftId) && <div className="notice">Items without a valid Aircraft ID are excluded from fleet totals.</div>}
        {overview && <Demo config={data.config} {...controls}/>}
        {(overview || tab === 'Conflicts') && <Priority simulate={controls.simulate} data={data} fleet={model.fleet} overview={overview}/>}
        {tab === 'MEL Deadline Intelligence' && data.deadlines &&
            <DeadlineIntelligence data={data} planner={controls.planner} simulate={controls.simulate} refresh={controls.refresh}/>}
        {tab === 'Maintenance Planner' && <Planner initialAircraft={controls.planningId} data={data} model={model} simulate={controls.simulate}/>}
        {tab === 'What-If Simulator' && <Simulator proposal={controls.proposal} data={data} selected={controls.aircraft} select={controls.setAircraft}/>}
        {overview && <Analytics model={model}/>}
        {tab === 'Fleet' && <Fleet fleet={model.fleet.map(row => ({ ...row, severity:data.evidence.find(item => item.aircraftId === row.aircraftId)?.severity }))}
            details={row => <Evidence simulate={controls.simulate} report={data.evidence.find(item => item.aircraftId === row.aircraftId)}/>}/>}
        {index >= 0 && index < sections.length && <Records reports={data.evidence} rows={model.groups[index]} section={sections[index]}/>}
        <Diagnostics data={data}/>
        <small>Maintenance planning only. Scheduling data does not establish airworthiness.</small>
    </>;
}

export default function App() {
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

    const refresh = useCallback(async () => {
        setProposal(null);
        setLoading(true);
        setError(null);
        try {
            const result = await loadDashboard();
            setData({...result,receivedAt:performance.now(),receivedWall:Date.now()});
            // A failed request must leave the last successful timestamp intact.
            setUpdated(result.now);
        } catch (failure) {
            setError(failure instanceof Error ? failure : new Error('Forge could not reach Jira. Check your Jira access.'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        view.getContext().then(({siteUrl}) => {
            const url = new URL(siteUrl);
            if (url.protocol === 'https:') setSite(url.origin);
        }).catch(() => console.warn('Jira site URL unavailable. Open issues using the Jira bridge.'));
        view.theme.enable().catch(() => console.warn('Jira theme unavailable. Using local theme.'));
        refresh();
    }, [refresh]);

    return <main className="mg" data-mode={appearance.mode} data-compact={compact}>
        <header>
            <button className="railToggle" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
                onClick={()=>setCompact(!compact)}><Icon name="Sidebar"/></button>
            <div className="logo"><svg viewBox="0 0 40 44" aria-hidden="true">
                <path d="M20 2 37 8v13q0 12-17 21Q3 33 3 21V8Z" fill="#2563EB"/>
                <g transform="translate(8 8)" color="white"><Icon name="Fleet" size={24}/></g>
            </svg></div>
            <div><h1>MELGuard</h1><small>Maintenance intelligence</small></div>
            <div className="project">Project <b>MGD</b></div>
            <div className="connection" role="status">
                <span className={loading ? 'loading' : error ? 'failed' : 'connected'}>
                    {loading ? 'Checking Jira' : error ? 'Jira request failed' : 'Jira connected'}
                </span>
                <small>{updated ? 'Updated ' + new Date(updated).toUTCString() : 'No successful sync yet'}</small>
            </div>
            <button className="primary" disabled={loading || busy} onClick={refresh}><Icon name="Refresh"/>Refresh</button>
            <Appearance {...appearance}/>
        </header>
        <div className="workbench">
        <Navigation tab={tab} busy={busy} compact={compact} navigate={name=>{setProposal(null);setPlanningId('');navigate(name);}}/>
        <div className="content" key={tab} aria-busy={loading}>
            {loading ? <div className="skeleton" aria-hidden="true">{Array.from({length:6}, (_,i) => <div key={i}/>)}</div> :
                error ? <Failure error={error} refresh={refresh}/> :
                <JiraSite.Provider value={site}>
                    <Dashboard data={data} tab={tab} controls={{busy,setBusy,notice,setNotice,refresh,planner,planningId,simulate,aircraft,proposal,setAircraft:id=>{setProposal(null);setAircraft(id);}}} updated={updated}/>
                </JiraSite.Provider>}
        </div>
        </div>
    </main>;
}
