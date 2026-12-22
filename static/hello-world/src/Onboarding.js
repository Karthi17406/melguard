import React, { useState } from 'react';
import { Icon } from './Operations';
import { useAppearance } from './Workspace';
import { router, view } from '@forge/bridge';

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

function statusMessage(error) {
    if ([401,403].includes(error.status)) return 'Check Jira access. Ask an administrator for permission to browse MGD.';
    if (error.setupStage === 'project') return 'MGD was not found or is hidden. Check project access before creating it.';
    if (error.setupStage === 'types') return 'Review the work types assigned to MGD.';
    if (error.setupStage === 'fields') return 'Check the custom fields and their work type associations in MGD.';
    return 'Unable to load Jira data. Check your connection and try again.';
}

function Option({icon,title,description,items,children}) {
    return <section className="workspaceOption">
        <h2><Icon name={icon} size={19}/>{title}</h2>
        <p>{description}</p>
        <ul>{items.map(item=><li key={item}>{item}</li>)}</ul>
        {children}
    </section>;
}

export default function Onboarding({launch,configure,error,loading,updated,path,choose}) {
    const appearance = useAppearance();
    React.useEffect(()=>{
        view.theme.enable().catch(()=>console.warn('Using local theme.'));
    },[]);
    const demo = path === 'demo';
    const stage = error?.setupStage;
    // Only known configuration messages belong in the expandable details.
    // Never surface HTTP responses, transport errors or stack traces.
    const detail = ['fields','types'].includes(stage) && !/HTTP|\b[45]\d\d\b|\n/i.test(error.message);
    return <main className="mg setupPage" data-mode={appearance.mode}>
      <div className="welcome">
        <div className="productMark"><Icon name="Fleet" size={21}/>MELGuard</div>
        <h1>Set up your workspace</h1>
        <div className="workspaceChoices">
            <Option icon="Overview" title="Interactive demo"
                description="Explore a ready-to-use aviation maintenance workspace."
                items={['8 aircraft','24 synthetic records','All nine modules','No configuration required']}>
                <button className="launchDemo" onClick={launch}>Launch interactive demo</button>
            </Option>
            <Option icon="Maintenance Planner" title="Jira workspace"
                description="Connect your maintenance project and live records."
                items={['Live Jira integration','Persistent planning decisions','Rovo Maintenance Assistant']}>
                <button disabled={loading} onClick={configure}>Configure workspace</button>
            </Option>
        </div>
        {(loading || error) && <section className="workspaceStatus">
            <h2>Workspace status</h2>
            <div role={loading ? 'status' : 'alert'}>{loading ? 'Checking project MGD…' : statusMessage(error)}</div>
            {updated && <small>Last synced {new Date(updated).toUTCString()}</small>}
            {!loading && detail && <details><summary>Configuration details</summary>{error.message}</details>}
            {!loading && stage && <>
                <div className="welcomePaths">
                    <button aria-pressed={demo} onClick={() => choose('demo')}>Set up a Jira test project</button>
                    <button aria-pressed={path === 'existing'} onClick={() => choose('existing')}>Connect existing Jira project</button>
                </div>
                {path === 'existing' && <p>MELGuard connects only to project key MGD. Check Browse Projects and issue visibility.</p>}
                <details className="setupGuide" open={!!path}>
                    <summary>{demo ? 'Create the demo in Jira' : 'Jira setup checklist'} · Jira administrator</summary>
                    <ol>
                        <li><b>Prepare the maintenance project</b>
                            <p>Check access first. If MGD is absent, create a company-managed project with that key. Keep schemes and screens project-specific.</p>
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
                            <p>Choose Configure workspace again to open Overview. For a dedicated demo project only, choose Load Demo Data and review 24 synthetic issues. Creation requires separate approval, Create Issues and project or Jira administration.</p>
                        </li>
                    </ol>
                </details>
            </>}
        </section>}
      </div>
    </main>;
}
