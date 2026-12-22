import React, { useState } from 'react';
import { router } from '@forge/bridge';
import { call } from './jira';
import './Onboarding.css';

// Keep navigation relative to the current installation. No project configuration
// is written through these links. Jira checks the administrator's permissions.
export function JiraSettings({ path, children }) {
    const [failed, setFailed] = useState(false);
    return <>
        <button type="button" onClick={async () => {
            try { await router.open(path); setFailed(false); }
            catch { setFailed(true); }
        }}>{children} ↗</button>
        {failed && <small role="alert">Open Jira settings manually and select {children}.</small>}
    </>;
}

function Sample({ sample }) {
    const [earlier, setEarlier] = useState(false);
    const baseline = sample.fleet.find(row => row.aircraftId === sample.alternative.aircraftId);
    const selected = earlier ? sample.alternative : baseline;
    return <section className="welcomeSample">
        <strong>Read-only preview · {sample.total} synthetic records · {sample.fleet.length} aircraft</strong>
        <h2>{selected.aircraftId} · {sample.part}</h2>
        <p>The repair takes 3 hours. Departure is in 7 hours and the MEL deadline is in 8 hours.</p>
        <button aria-pressed={earlier} onClick={() => setEarlier(!earlier)}>
            {earlier ? 'Reset to 6-hour ETA' : 'Try a 3-hour part ETA'}</button>
        <p role="status"><strong>Projected delay · {selected.delay} min</strong> · {selected.breach ?
            'Projected MEL breach' : 'No projected MEL breach'} · {selected.severity} risk</p>
        {earlier && <p>Repair now finishes one hour before departure. Planning buffer · {sample.bufferHours} h.</p>}
        <details><summary>Baseline fleet risks</summary>
            {sample.fleet.map(row => <p key={row.aircraftId}>{row.aircraftId} · {row.severity} · {row.delay ?? 'Unknown'} min delay</p>)}
        </details>
        <small>Planning example only. No Jira records, saved plans or Rovo access in this preview.</small>
    </section>;
}

export default function Onboarding({ error, refresh, loading, path, choose }) {
    const [sample, setSample] = useState(null);
    const [pending, setPending] = useState(false);
    const [failed, setFailed] = useState(false);
    const stage = error.setupStage;
    const demo = path === 'demo';
    async function preview() {
        setPending(true);
        setFailed(false);
        try { setSample(await call('sampleWorkspace')); }
        catch { setFailed(true); }
        finally { setPending(false); }
    }
    return <section className="welcome panel" aria-busy={loading}>
        <strong>MELGuard · Maintenance planning</strong>
        <h1>Welcome to MELGuard</h1>
        <p role="status">{loading ? 'Checking Jira permissions and workspace configuration…' :
            stage === 'project' ? 'MGD was not found or is hidden from your account. Check access before creating a project.' :
                'MGD found. ' + error.message}</p>
        <div className="welcomePaths">
            <button className="primary" aria-pressed={demo} onClick={() => choose('demo')}>Set up demo workspace</button>
            <button aria-pressed={path === 'existing'} onClick={() => choose('existing')}>Connect existing Jira project</button>
        </div>
        {demo && <>
            <h2>Explore without configuring Jira</h2>
            {sample ? <Sample sample={sample}/> :
                <button disabled={pending} onClick={preview}>{pending ? 'Calculating…' : 'Preview 24 synthetic records'}</button>}
            {failed && <p role="alert">Preview unavailable. Try again.</p>}
        </>}
        {path === 'existing' && <p>This release connects only to project key <b>MGD</b>. Ask its administrator for Browse Projects and issue access. Connecting is read-only. Skip demo creation.</p>}
        <div className="tools">
            <button disabled={loading} onClick={refresh}>{loading ? 'Checking…' : 'Check Jira setup'}</button>
            <small>{stage === 'project' ? 'Waiting for visible MGD project' :
                stage === 'types' ? 'Browse access confirmed · Check work types' : 'Browse access and work types confirmed · Check fields'}</small>
        </div>
        <details className="setupGuide" open={!!path || stage !== 'project'}>
            <summary>{demo ? 'Create the demo in Jira' : 'Jira setup checklist'} · Jira administrator</summary>
            <ol>
                <li><b>Prepare the maintenance project</b>
                    <p>Check for MGD first. If available, create a dedicated company-managed project with key MGD. Use only project-specific schemes and screens. Never change a shared scheme.</p>
                    <JiraSettings path="/jira/projects">Projects</JiraSettings>
                </li>
                <li><b>Configure work types</b>
                    <p>Reuse matching standard types or create Aircraft Defect, Spare Part and Upcoming Flight. Assign all three to the MGD work type scheme.</p>
                    <JiraSettings path="/secure/admin/ViewIssueTypes.jspa">Work types</JiraSettings>{' '}
                    <JiraSettings path="/secure/admin/ManageIssueTypeSchemes!default.jspa">Work type schemes</JiraSettings>
                </li>
                <li><b>Configure custom fields and screens</b>
                    <p>Check names and types before creating fields. Limit new contexts to MGD and the listed types. Add fields to their Create, Edit and View screens.</p>
                    <p>All three · Aircraft ID (text)<br/>
                    Aircraft Defect · Repair Duration (Hours) (number)<br/>
                    Spare Part · Part Name (text), Spare Part ETA (date and time)<br/>
                    Upcoming Flight · Flight Number (text), Scheduled Departure (date and time)</p>
                    <JiraSettings path="/secure/admin/ViewCustomFields.jspa">Custom fields</JiraSettings>{' '}
                    <JiraSettings path="/secure/admin/ViewFieldScreens.jspa">Screens</JiraSettings>
                </li>
                <li><b>Verify the workspace</b>
                    <p>Check Jira setup again to open Overview. For a dedicated demo project only, choose Load Demo Data and review 24 synthetic issues. Creation requires separate approval, Create Issues and project or Jira administration.</p>
                </li>
            </ol>
            <button disabled={loading} onClick={refresh}>Retry</button>
        </details>
    </section>;
}
