import History from './History';
import React, { useState } from 'react';
import { call } from './jira';
import { date } from './Operations';
import { mins } from './Recommendations';

export function PlanLibrary({revision,aircraftId,plans,setPlans,changes,setChanges,initialName,pending}) {
    const [name,setName] = useState(initialName || '');
    const [audit,setAudit] = useState({});
    const [checked,setChecked] = useState(revision);
    const outdated = checked !== revision;
    const [message,setMessage] = useState('');
    const [busy,setBusy] = useState(false);
    async function sync(save,cursor) {
        setBusy(true);
        setMessage('');
        try {
            const data = await call('scenarioLibrary',save ? {aircraftId,plans} : {aircraftId,...(cursor ? {cursor} : {})});
            if (cursor) {
                setAudit({...data,history:[...(data.history || []),...audit.history]});
                return;
            }
            setChecked(revision);
            setAudit(data);
            if (!save) setPlans(data.plans);
            setMessage((save ? 'Saved ' : 'Loaded ')+data.plans.length+' alternatives.'+
                (data.skipped ? ' Outdated or inaccessible plans were excluded.' : ''));
        } catch (error) {
            setAudit({});
            setMessage(error.message);
        } finally {
            setBusy(false);
        }
    }
    return <section className="panel">
        <h2>Alternative plans · {plans.length}/8</h2>
        <p>Pin the current assumptions, then edit the proposal to compare another option. Saving replaces your private set for this aircraft. Loading replaces pinned plans and recalculates them from Jira.</p>
        <div className="tools">
            <input aria-label="Alternative name" placeholder="Alternative name" maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>
            <button disabled={busy || pending || !changes.length || plans.length>=8} onClick={()=>{
                setPlans([...plans,{name:name.trim() || 'Alternative '+(plans.length+1),changes}]);
                setName('');
                setMessage('');
            }}>Pin alternative</button>
            <button disabled={busy || pending} onClick={()=>sync(true)}>Save pinned set</button>
            <button disabled={busy} onClick={()=>sync(false)}>Load saved set</button>
        </div>
        {(audit.stale || outdated) && <p role="alert">Saved evidence changed or is unverified. Review before reuse.</p>}
        <History events={outdated ? [] : audit.history} stale={audit.stale || outdated}/>
        {!outdated && audit.nextCursor && <button disabled={busy} onClick={()=>sync(false,audit.nextCursor)}>Load earlier events</button>}
        {message && <p role="status">{message}</p>}
        {plans.map((plan,i)=><div className="tools" key={i}>
            <strong>{i+1} · {plan.name}</strong>
            <button disabled={busy} onClick={()=>{setChanges(plan.changes);setName(plan.name);}}>Use as proposal</button>
            <button disabled={busy} onClick={()=>{setPlans(plans.filter((_,j)=>j!==i));setMessage('');}}>Remove</button>
        </div>)}
    </section>;
}

export function Comparison({result}) {
    if (!result.comparison) return null;
    const rows = [...result.comparison,...result.alternatives.map(item=>item.values)];
    const names = ['Original','Proposed',...result.alternatives.map((item,i)=>(i+1)+' · '+item.name)];
    const columns = ['Plan','Aircraft for flight','Maintenance finish','Departure','Departure shift','Delay vs plan','Delay vs original slot','Net reduction','Min MEL margin','Status','Remaining constraints','Required review'];
    return <section className="panel">
        <h2>Compare alternatives</h2>
        <small>UTC · Maintenance and MEL margins always refer to the original aircraft. Net reduction includes departure changes. A negative value means more delay.</small>
        <div className="planScroll" tabIndex={0}>
            <table><thead><tr>{columns.map(text=><th key={text}>{text}</th>)}</tr></thead>
                <tbody>{rows.map((row,i)=><tr key={i}><th scope="row">{names[i]}</th>
                    {!row ? <td colSpan={11}>{result.alternatives[i-2].error}</td> : <>
                        <td data-label={columns[1]}>{row.allocation}</td><td data-label={columns[2]}>{date(row.completion)}</td><td data-label={columns[3]}>{date(row.flight?.departure)}</td>
                        <td data-label={columns[4]}>{mins(row.movement)}</td><td data-label={columns[5]}>{mins(row.delay)}</td><td data-label={columns[6]}>{mins(row.total)}</td>
                        <td data-label={columns[7]} className={row.reduction>0?'gain':row.reduction<0?'loss':''}>{mins(row.reduction)}</td>
                        <td data-label={columns[8]} className={row.margin<0?'loss':''}>{mins(row.margin)}</td><td data-label={columns[9]}>{row.status}</td>
                        <td data-label={columns[10]}>{row.constraints.join(' ') || 'No detected conflict'}</td><td data-label={columns[11]}>{row.approvals.join(', ') || 'Baseline'}</td>
                    </>}
                </tr>)}</tbody>
            </table>
        </div>
    </section>;
}
