import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Workspace as App } from './App';
import { loadDashboard, call, groupAircraft } from './jira';
import { assess } from '../../../src/conflict';
import { deadlines } from '../../../src/deadlines';
import { timeline } from '../../../src/timeline';
import { duration } from './DeadlineIntelligence';
import { router } from '@forge/bridge';

jest.mock('@forge/bridge',()=>({
    view:{getContext:async()=>({siteUrl:'https://test.atlassian.net'}),theme:{enable:async()=>{}}},
    router:{open:jest.fn(async()=>{})}
}));
jest.mock('./jira',()=>({...jest.requireActual('./fleet'),loadDashboard:jest.fn(),call:jest.fn()}));

const now=Date.UTC(2026,11,15,12);
const at=seconds=>new Date(now+seconds*1000).toISOString();
const base={statusCategory:'new',status:'Open',aircraftId:'VT-AAA'};
const defect={...base,type:'Aircraft Defect',summary:'Demo lighting',requiresPart:false,repairDuration:1};
const records=[
    {...defect,deadline:at(7202),demoDeadline:true,verifiedDemo:true},
    {...base,type:'Upcoming Flight',flightNumber:'MG101',departure:at(12000)},
    {...defect,aircraftId:'VT-BBB',summary:'Demo cabin fan',requiresPart:true,partIds:['4'],deadline:at(120000)},
    {...base,aircraftId:'VT-BBB',type:'Spare Part',partName:'Fan unit',availability:'Delayed',eta:at(10)},
    {...defect,aircraftId:'VT-CCC',deadline:at(18000),repairDuration:8}
].map((row,i)=>({...row,key:'MGD-'+(i+1),id:String(i+1)}));
const groups=groupAircraft(records);
const assessment=assess(groups,now);
const data={...assessment,records,now,visible:records.length,config:{blockers:[],options:[]},mapping:[],warnings:[],otherTypes:[],
    deadlines:deadlines(records,assessment,now),timelines:assessment.evidence.map(r=>timeline(groups.get(r.aircraftId),r,now))};
const find=selector=>document.querySelector(selector);
const click=async selector=>act(async()=>find(selector).click());
const tab=async label=>act(async()=>[...document.querySelectorAll('nav button')].find(b=>b.textContent===label).click());
const tick=ms=>act(async()=>jest.advanceTimersByTime(ms));
const keys=()=>[...document.querySelectorAll('.deadlineRecord button[aria-expanded]')].map(b=>b.textContent);
async function change(selector,value) {
    await act(async()=>{
        const element=find(selector);
        const input=element.tagName==='INPUT';
        const proto=input?HTMLInputElement.prototype:HTMLSelectElement.prototype;
        Object.getOwnPropertyDescriptor(proto,'value').set.call(element,value);
        element.dispatchEvent(new Event(input?'input':'change',{bubbles:true}));
    });
}

let root;
beforeEach(async()=>{
    jest.useFakeTimers();
    global.IS_REACT_ACT_ENVIRONMENT=true;
    document.body.innerHTML='<div id="root"></div>';
    root=createRoot(find('#root'));
    loadDashboard.mockReset().mockResolvedValue(data);
    call.mockReset();
    router.open.mockResolvedValue(undefined);
    await act(async()=>root.render(<App/>));
    await tab('MEL Deadline Intelligence');
});
afterEach(()=>{
    act(()=>root.unmount());
    jest.useRealTimers();
    delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('queue orders by urgency then remaining time and filters by text and dependency',async()=>{
    expect(keys()).toEqual(['VT-CCC','VT-AAA','VT-BBB']);
    await change('.deadlineFilters label:nth-child(4) select','remaining');
    expect(keys()[0]).toBe('VT-AAA');
    for (const search of ['vt-bbb','cabin fan','mgd-4']) {
        await change('.deadlineFilters input',search);
        expect(keys()).toEqual(['VT-BBB']);
    }
    await change('.deadlineFilters input','');
    await change('.deadlineFilters label:nth-child(3) select','Delayed');
    expect(keys()).toEqual(['VT-BBB']);
    await click('.deadlineFilters button');
    await click('.deadlineCards .CRITICAL');
    expect(keys()).toEqual(['VT-CCC']);
    await change('.deadlineFilters label:nth-child(2) select','APPROACHING');
    expect(keys()).toEqual(['VT-AAA']);
});

test('one shared timer crosses thresholds and rechecks elapsed ETAs without network reads',async()=>{
    expect(duration(7202000,true)).toBe('2h 0m 02s');
    expect(find('.deadlineCards .CRITICAL strong').textContent).toBe('1');
    expect(document.body.textContent).toContain('Forge demo');
    await tick(2000);
    expect(find('.deadlineCards .CRITICAL strong').textContent).toBe('2');
    await tick(9000);
    expect(document.body.textContent).toContain('Unconfirmed · ETA');
    expect(loadDashboard).toHaveBeenCalledTimes(1);
    expect(call).not.toHaveBeenCalled();
    await tab('Fleet');
    expect(jest.getTimerCount()).toBe(0);
    await tick(301000);
    await act(async()=>document.dispatchEvent(new Event('visibilitychange')));
    expect(loadDashboard).toHaveBeenCalledTimes(1);
});

test('stale snapshots warn and returning to the tab requests one new snapshot',async()=>{
    await tick(300000);
    expect(find('[role=alert]').textContent).toContain('Stale snapshot');
    await act(async()=>document.dispatchEvent(new Event('visibilitychange')));
    expect(loadDashboard).toHaveBeenCalledTimes(2);
});

test('visible evidence opens the correct Jira issue and preserves aircraft in both destination views',async()=>{
    await click('[aria-label="Details for MGD-3"]');
    expect(find('#evidence-MGD-3').textContent).toContain('Verify delivery');
    await click('[href$="/browse/MGD-4"]');
    expect(router.open).toHaveBeenCalledWith('/browse/MGD-4');
    await click('#evidence-MGD-3 button:first-child');
    expect(find('[aria-label="Find aircraft"]').value).toBe('VT-BBB');
    await tab('MEL Deadline Intelligence');
    await click('[aria-label="Details for MGD-1"]');
    await click('#evidence-MGD-1 button:last-child');
    expect(find('[aria-label="Scenario aircraft"]').value).toBe('VT-AAA');
});
