import React, { useState } from 'react';
import { workspaceChecks } from './fleet';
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

const labels = {ready:'Ready',pending:'Pending',unknown:'Unable to verify',ambiguous:'Multiple matching fields',
    missing:'Missing field',wrongType:'Incorrect field type',association:'Missing work type association'};
const formats = {string:'text',number:'number',datetime:'date and time'};

function Indicator({status}) {
    return <span className="checkMark" data-state={status} aria-hidden="true">
        {status === 'ready' ? '✓' : status === 'pending' ? '–' : '!'}
    </span>;
}

function Step({title,status,children}) {
    return <details className="setupStep" open={status === 'attention'}>
        <summary><Indicator status={status}/>{title}
            <span>{status === 'ready' ? 'Complete' : status === 'pending' ? 'Pending' : 'Needs attention'}</span>
        </summary>
        <div>{children}</div>
    </details>;
}

function Checklist({checks,error,loading,connected,updated,configure,enter,launch}) {
    const {project,types} = checks;
    const fields = types.flatMap(type=>type.fields);
    const required = fields.filter(field=>!field.optional);
    const screensKnown = fields.some(field=>['ready','absent'].includes(field.screen));
    const deadline = fields.find(field=>field.key === 'deadline');
    const state = items=>items.every(item=>item.status === 'ready') ? 'ready' :
        items.every(item=>item.status === 'pending') ? 'pending' : 'attention';
    const projectState = project ? 'ready' : error ? 'attention' : 'pending';
    const typeState = state(types);
    const fieldState = required.some(field=>field.screen === 'absent') ? 'attention' : state(required);
    const mapped = [projectState,typeState,fieldState].every(value=>value === 'ready');
    const ready = mapped && connected;
    const finalState = ready ? 'ready' : mapped && error ? 'attention' : 'pending';
    const count = [projectState,typeState,fieldState,finalState].filter(value=>value === 'ready').length;
    const typeLabels = {...labels,missing:'Missing work type in visible catalog',association:'Not associated with MGD',ambiguous:'Duplicate work type name'};
    return <>
        <h1>{ready ? 'Your workspace is ready!' : 'Set up your workspace'}</h1>
        <section className="workspaceStatus">
            <div role={error ? 'alert' : 'status'}>
                {loading ? 'Checking MGD in Jira…' : error ? statusMessage(error) : ready ?
                    'MELGuard is successfully connected to your Jira maintenance project.' :
                    'Jira records are accessible. Review the unresolved mappings below.'}
            </div>
            {error && updated && <small>Last synced {new Date(updated).toUTCString()}</small>}
            <label className="setupProgress">{count} of 4 steps complete
                <progress max="4" value={count}/>
            </label>
            <Step title="Maintenance project" status={projectState}>
                <p>{project ? 'Maintenance project detected successfully.' : 'Check that project MGD exists and you have Browse Projects access.'}</p>
                <JiraSettings path="/jira/projects">Projects</JiraSettings>
            </Step>
            <Step title="Work types" status={typeState}>
                {types.map(row=><div className="setupRow" key={row.type}>
                    <Indicator status={row.status}/><span>{row.type}</span><span>{typeLabels[row.status]}</span>
                </div>)}
                <JiraSettings path="/secure/admin/ViewIssueTypes.jspa">Work types</JiraSettings>
                <JiraSettings path="/secure/admin/ManageIssueTypeSchemes!default.jspa">Work type schemes</JiraSettings>
            </Step>
            <Step title="Custom fields and screens" status={fieldState}>
                <p>Checks cover visible fields and work types. {screensKnown ? 'Check Edit and View screens manually.' : 'Unable to verify screens. Check Create, Edit and View in Jira.'}</p>
                {types.map(row=><div key={row.type}>
                    <h3>{row.type}</h3>
                    {row.fields.map(field=><div className="setupRow" key={field.key}>
                        <Indicator status={field.screen === 'absent' ? 'attention' : field.status}/>
                        <span>{field.name} ({formats[field.expectedType]}){field.optional && ' · Optional'}</span>
                        <span>{field.status === 'ready' && field.screen === 'absent' ? 'Check Create screen' : field.status === 'ready' && field.screen !== 'ready' ? 'Mapping ready' : labels[field.status]}
                            {field.status === 'ready' && screensKnown && <small>{field.screen === 'ready' ? 'On Create screen' :
                                field.screen === 'absent' ? 'Missing from Create · verify screen association' : 'Create screen · Unable to verify'}</small>}
                        </span>
                    </div>)}
                </div>)}
                <JiraSettings path="/secure/admin/ViewCustomFields.jspa">Custom fields</JiraSettings>
                <JiraSettings path="/secure/admin/ViewFieldScreens.jspa">Screens</JiraSettings>
            </Step>
            <Step title="Verify workspace" status={finalState}>
                <p>{connected ? 'Jira returned a live MGD snapshot.' : 'Verify again after updating Jira. This check only reads your workspace.'}</p>
            </Step>
            {connected && deadline?.status !== 'ready' && <p className="setupHint">Manual MEL countdowns need Maintenance Deadline on Aircraft Defect.</p>}
            {connected && required.some(field=>field.screen === 'absent') &&
                <p className="setupHint">Some fields are missing from Create. Review Custom fields and screens before entering records.</p>}
            <div className="welcomePaths">
                {connected && <button className="primary openLive" onClick={enter}>Open live workspace</button>}
                <button className={connected ? 'verify' : 'verify primary'} disabled={loading} onClick={configure}>Verify workspace</button>
                <button onClick={launch}>Launch interactive demo</button>
            </div>
        </section>
    </>;
}

export default function Onboarding({launch,configure,error,loading,updated,data,verifying,enter}) {
    const appearance = useAppearance();
    React.useEffect(()=>{
        view.theme.enable().catch(()=>console.warn('Using local theme.'));
    },[]);
    // Never present an earlier successful read as current after a failed retry.
    const checks = loading ? workspaceChecks() : (error ? error.checks : data?.checks) || workspaceChecks();
    return <main className="mg setupPage" data-mode={appearance.mode}>
      <div className="welcome">
        <div className="productMark"><Icon name="Fleet" size={21}/>MELGuard</div>
        {verifying ? <Checklist checks={checks} error={error} loading={loading} updated={updated}
            connected={!!data && !loading && !error && !data.synthetic} enter={enter} launch={launch} configure={configure}/> : <>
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
        </>}
      </div>
    </main>;
}
