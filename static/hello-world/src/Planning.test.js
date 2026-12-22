import { deadlines } from '../../../src/deadlines';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Workspace as App } from './App';
import { loadDashboard, call, groupAircraft } from './jira';
import { assess } from '../../../src/conflict';
import { comparePlans } from '../../../src/scenarios';
import { resolve } from '../../../src/resolution';
import { timeline } from '../../../src/timeline';

jest.mock('@forge/bridge', () => ({
    view:{getContext:async()=>({siteUrl:'https://test.atlassian.net'}),theme:{enable:async()=>{}}},
    router:{open:jest.fn()},
}));
jest.mock('./jira',()=>({...jest.requireActual('./fleet'),loadDashboard:jest.fn(),call:jest.fn()}));

const now = Date.now();
const at = h => new Date(now+h*3600000).toISOString();
const aircraftId = 'VT-TEST';
const records = [
    {type:'Aircraft Defect',model:'Airbus A320',summary:'Sensor fault',repairDuration:6,deadline:at(11),partIds:['2']},
    {type:'Spare Part',partName:'Sensor',eta:at(4)},
    {type:'Upcoming Flight',departure:at(8),flightNumber:'TEST001'},
].map((record,i)=>({...record,id:String(i+1),key:'MGD-'+(i+1),aircraftId,statusCategory:'new',status:'To Do'}));
const groups = groupAircraft(records);
const group = groups.get(aircraftId);
const assessment = assess(groups,now);
assessment.evidence[0].resolution = resolve(group,assessment.evidence[0],groups,now,2);
const find = selector => document.querySelector(selector);
const button = label => [...document.querySelectorAll('button')].find(b=>b.textContent===label);
const click = async label => act(async()=>{button(label).click();});
const tick = async ms => act(async()=>{jest.advanceTimersByTime(ms);});
let root;

beforeEach(async()=>{
    jest.useFakeTimers();
    global.IS_REACT_ACT_ENVIRONMENT = true;
    document.body.innerHTML = '<div id="root"></div>';
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    root = createRoot(find('#root'));
    call.mockReset().mockImplementation(async(name,{plans=[],...input})=>comparePlans(groups,input,plans,now,2));
    loadDashboard.mockResolvedValue({...assessment,deadlines:deadlines(records,assessment,now),records,now,visible:3,mapping:[],warnings:[],otherTypes:[],
        timelines:[timeline(group,assessment.evidence[0],now)],
        config:{blockers:[],options:[],canManage:true,canEdit:true,renewal:{anchor:now}}});
    await act(async()=>{root.render(<App/>);});
});
afterEach(()=>{
    act(()=>root.unmount());
    document.documentElement.removeAttribute('data-color-mode');
    jest.useRealTimers();
    delete global.IS_REACT_ACT_ENVIRONMENT;
});

test.each(['light','dark'])('planner in %s mode keeps sticky labels and controls outside the scrollable rail',async mode=>{
    document.documentElement.setAttribute('data-color-mode',mode);
    await click('Maintenance Planner');
    expect(find('.timeScroll .timeName button').textContent).toContain(aircraftId);
    expect(find('.timeScroll .timeTools')).toBeNull();
    expect(find('.timeScroll').scrollLeft).toBeGreaterThan(0);
    const start = find('.rail .repair').style.width;
    await act(async()=>find('[aria-label="Timeline zoom"]').click());
    await act(async()=>find('[aria-label="Zoom in"]').click());
    expect(find('.rail .repair').style.width).not.toBe(start);
    for (const label of ['Daily','Weekly','Hourly']) {
        await click(label);
        expect(button(label).getAttribute('aria-pressed')).toBe('true');
    }
    await click('Expand planner');
    expect(find('.planner.expanded')).toBeTruthy();
    await click('+ VT-TEST');
    expect(find('.eventList a').textContent).toBe('MGD-1');
    await act(async()=>{
        const select = find('[aria-label="Planner severity"]');
        select.value = 'GREEN';
        select.dispatchEvent(new Event('change',{bubbles:true}));
    });
    expect(find('.planner').textContent).toContain('No matching aircraft');
});

test('activity opens details, paired plans debounce edits, reset restores original',async()=>{
    await click('Maintenance Planner');
    await act(async()=>find('.rail .repair').click());
    expect(find('dialog').textContent).toContain('Sensor fault');
    await click('Simulate Scenario');
    await tick(0);
    expect(find('.simulationNotice').textContent).toContain('Planning simulation only');
    expect(find('#assumptions')).toBeNull();
    expect(find('.scenarioColumn')).toBeNull();
    await click('Adjust scenario');
    await click('-1h');
    await click('-1h');
    await click('-1h');
    expect(call).toHaveBeenCalledTimes(1);
    await tick(400);
    expect(find('.impact').textContent).toContain('3 h saved');
    await click('View comparison');
    expect(find('.scenarioColumn:last-child .badge').textContent).toBe('AMBER');
    expect(document.querySelectorAll('.timeScroll .rail')).toHaveLength(2);
    await act(async()=>find('dialog').dispatchEvent(new Event('close')));
    await click('Reset Scenario');
    await tick(0);
    expect(call).toHaveBeenLastCalledWith('simulate',{aircraftId,changes:[]});
    await click('View comparison');
    expect(find('.scenarioColumn:last-child .badge').textContent).toBe('RED');
    expect(call.mock.calls.every(([method])=>method==='simulate')).toBe(true);
});

function renewalReview() {
    const current = {severity:'UNKNOWN',warnings:['Missing deadline'],repairs:[{key:'MGD-1',completion:null}]};
    return {generated:now,expires:now+600000,proposed:now,operation:'reviewed',anchor:now-5000,index:0,
        count:3,jira:2,unavailable:['Aircraft Defect · Maintenance Deadline'],warnings:[],
        rows:[{aircraftId,before:current,after:{...current,severity:'AMBER',warnings:[]},
            changes:['deadline','eta','departure'].map((name,i)=>({name,key:'MGD-'+(i+1),
                source:i ? 'Jira':'Demo receipt',before:at(i),after:at(i+1)}))}]};
}

test('cancel renewal never writes',async()=>{
    call.mockResolvedValueOnce(renewalReview());
    await click('Renew demo schedule');
    expect(button('Confirm demo renewal')).toBeTruthy();
    await click('Cancel');
    expect(call.mock.calls).toEqual([['reviewRenewal']]);
    expect(find('.renewReview')).toBeNull();
});

test('an older calculation cannot overwrite reset',async()=>{
    let finish;
    call.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    await click('What-If Simulator');
    await tick(0);
    await click('Adjust scenario');
    await click('Reset Scenario');
    await tick(0);
    await act(async()=>finish(null));
    expect(find('.impact')).toBeTruthy();
});

test('renewal shows sources, missing fields and risks and sends only the reviewed operation',async()=>{
    call.mockResolvedValueOnce(renewalReview()).mockResolvedValueOnce({done:true});
    await click('Renew demo schedule');
    const panel = find('.renewReview');
    for (const item of ['VT-TEST','MGD-1','MGD-2','MGD-3','UNKNOWN','AMBER','Demo receipt',
        'Aircraft Defect · Maintenance Deadline','Repair completion','Missing deadline','3 affected records']) {
        expect(panel.textContent).toContain(item);
    }
    await click('Confirm demo renewal');
    expect(call).toHaveBeenLastCalledWith('renewDemo',{index:0,operation:'reviewed',generated:now,
        anchor:now-5000,approval:'RENEW MGD DEMO'});
});

test('expired and invalid schedules cannot be confirmed',async()=>{
    call.mockResolvedValueOnce({...renewalReview(),blocked:true}).mockResolvedValueOnce(renewalReview());
    await click('Renew demo schedule');
    expect(button('Confirm demo renewal').disabled).toBe(true);
    await click('Cancel');
    await click('Renew demo schedule');
    await tick(600001);
    expect(button('Confirm demo renewal').disabled).toBe(true);
    expect(call.mock.calls.every(([name])=>name==='reviewRenewal')).toBe(true);
});

test('planner views share evidence and the timeline links only the required part',async()=>{
    await click('Maintenance Planner');
    expect(document.querySelectorAll('.dependencies path')).toHaveLength(1);
    await click('Board');
    expect(find('.riskBoard button').textContent).toContain(aircraftId);
    await click('List');
    expect(find('.planList .badge').textContent).toBe('RED');
    await act(async()=>find('.planList button').click());
    expect(find('dialog').textContent).toContain('Sensor fault');
});

test('all nine views open from the same Jira snapshot',async()=>{
    for (const label of ['Fleet','Defects','Spare Parts','Flight Schedule','Maintenance Planner','What-If Simulator','MEL Deadline Intelligence','Conflicts','Overview']) {
        const tab = find('nav button[aria-label="'+label+'"]');
        await act(async()=>tab.click());
        await tick(1);
        expect(tab.getAttribute('aria-current')).toBe('page');
        if (label==='MEL Deadline Intelligence') expect(find('.deadlinePage').textContent).toContain('MGD-1');
        expect(find('.content').textContent).not.toMatch(/NaN|Invalid Date|undefined/);
    }
});

test('recommended actions open a draft and compare numeric options in synchronized rows',async()=>{
    await click('Conflicts');
    const card = [...document.querySelectorAll('.recommendations article')].find(el=>el.textContent.includes('Expedite delivery'));
    const use = label=>act(async()=>[...card.querySelectorAll('button')].find(b=>b.textContent===label).click());
    await use('Request Approval');
    expect(card.querySelector('textarea').value).toContain('MGD-2');
    expect(call).not.toHaveBeenCalled();
    await use('Compare Alternatives');
    await tick(400);
    expect(find('#assumptions')).toBeTruthy();
    expect(find('.planScroll').textContent).toContain('Coordinate flight rescheduling');
    expect(document.querySelectorAll('.timeScroll .rail')).toHaveLength(3);
    await click('Pin alternative');
    await tick(400);
    expect(document.querySelectorAll('.timeScroll .rail')).toHaveLength(4);
    call.mockResolvedValueOnce({plans:[],skipped:0});
    await click('Save pinned set');
    expect(call.mock.calls.at(-1)[0]).toBe('scenarioLibrary');
});

test('expedite preview populates ETA, hides stale timeline on edit and recovers from failure',async()=>{
    await click('Conflicts');
    const card = [...document.querySelectorAll('.recommendations article')].find(el=>el.textContent.includes('Expedite delivery'));
    const use = label=>act(async()=>[...card.querySelectorAll('button')].find(b=>b.textContent===label).click());
    await use('View Supporting Jira Issues');
    expect(card.querySelector('.related').textContent).toContain('MGD-2');
    await use('Preview in Simulator');
    await tick(400);
    expect(call).toHaveBeenLastCalledWith('simulate',{aircraftId,changes:[{key:'MGD-2',field:'eta',value:at(0)}]});
    expect(find('.planScroll').textContent).toContain('120 min');
    call.mockRejectedValueOnce(new Error('Jira unavailable'));
    await click('+1h');
    expect(find('.timeScroll')).toBeNull();
    await tick(400);
    expect(find('[role="alert"]').textContent).toContain('Jira unavailable');
    await click('Retry');
    await tick(400);
    expect(find('.timeScroll')).toBeTruthy();
    expect(call.mock.calls.every(([name])=>name==='simulate')).toBe(true);
});

test('review queue displays pending and decision times, then clears stale decisions on failure',async()=>{
    await click('Conflicts');
    const panel = find('.recommendations');
    const use = label=>act(async()=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label).click());
    const entry = {id:'sample',title:'Escalate to maintenance control',at:now,changes:[],state:'Pending',canReview:true};
    call.mockResolvedValueOnce([entry]);
    await use('Check review requests');
    expect(panel.textContent).toContain('Pending');
    call.mockResolvedValueOnce([{...entry,canReview:false,state:'Accepted for planning',decidedAt:now+60000}]);
    await use('Accept for planning');
    expect(call).toHaveBeenLastCalledWith('reviewAction',{aircraftId,operation:'accept',reviewId:'sample'});
    expect(panel.textContent).toContain('Decision recorded');
    expect(panel.textContent).toContain('Accepted for planning');
    call.mockRejectedValueOnce(new Error('Evidence changed'));
    await use('Check review requests');
    expect(panel.textContent).toContain('Evidence changed');
    expect(panel.textContent).not.toContain('Decision recorded');
});

test('load pinned assumptions, reuse them, remove and reset without a save',async()=>{
    await click('What-If Simulator');
    await tick(0);
    const plan = {name:'Earlier sensor',changes:[{key:'MGD-2',field:'eta',value:at(1)}]};
    call.mockResolvedValueOnce({plans:[plan],skipped:0});
    await click('Load saved set');
    await tick(0);
    expect(find('.planScroll').textContent).toContain(plan.name);
    await click('Use as proposal');
    await tick(400);
    expect(find('.impact').textContent).toContain('3 h saved');
    await click('Remove');
    await tick(400);
    expect(find('.planScroll').textContent).not.toContain(plan.name);
    await click('Adjust scenario');
    await click('Reset Scenario');
    await tick(0);
    expect(call.mock.calls.filter(([method])=>method==='scenarioLibrary')).toEqual([['scenarioLibrary',{aircraftId}]]);
});

test('priority filter recovers from empty results and planner window controls remain usable',async()=>{
    await click('Conflicts');
    const filter = find('[aria-label="Severity"]');
    await act(async()=>{
        filter.value='UNKNOWN';
        filter.dispatchEvent(new Event('change',{bubbles:true}));
    });
    expect(find('.content').textContent).toContain('No matching aircraft');
    await click('Clear filters');
    expect(find('.priorityRow')).toBeTruthy();
    await click('Maintenance Planner');
    for (const name of ['Earlier time window','Later time window']) {
        await act(async()=>find('[aria-label="'+name+'"]').click());
    }
    await click('Today');
    await click('First conflict');
    await click('Focus');
    await click('+ VT-TEST');
    await click('Locate');
    expect(find('.eventList')).toBeTruthy();
});

test('changed Jira snapshot preserves edits and all eight pins while recalculating impact',async()=>{
    await click('What-If Simulator');
    await tick(0);
    await click('Adjust scenario');
    await click('-1h');
    await tick(400);
    for (let i=0;i<8;i++) {
        await click('Pin alternative');
        await tick(400);
    }
    expect(button('Pin alternative').disabled).toBe(true);
    const previous = call.mock.calls.at(-1)[1];
    const updated = records.map(row=>row.key==='MGD-2'?{...row,eta:at(3)}:row);
    const refreshed = groupAircraft(updated);
    loadDashboard.mockResolvedValueOnce({...assessment,records:updated,now:now+1000,mapping:[],warnings:[],otherTypes:[],config:{}});
    call.mockImplementationOnce(async(name,{plans,...input})=>comparePlans(refreshed,input,plans,now+1000,2));
    await click('Refresh');
    await tick(400);
    expect(call).toHaveBeenLastCalledWith('simulate',previous);
    expect(previous.plans).toHaveLength(8);
    expect(find('.projection').textContent).toContain('Delay avoided vs proposed schedule · 0 min');
    expect(document.body.textContent).toContain('Saved evidence changed');
});

test('historical reviews page past filtered results without offering approval',async()=>{
    await click('Conflicts');
    const panel = find('.recommendations');
    const use = label=>act(async()=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label).click());
    call.mockResolvedValueOnce({entries:[],nextCursor:'page2'});
    await use('Check past reviews');
    call.mockResolvedValueOnce({entries:[{id:'old',at:now,keys:['MGD-1'],outcome:'Previously accepted'}]});
    await use('Next review page');
    expect(call).toHaveBeenLastCalledWith('reviewAction',{aircraftId,operation:'history',cursor:'page2'});
    expect(panel.textContent).toContain('Stale · Previously accepted');
    expect(panel.textContent).not.toContain('Accept for planning');
    expect(panel.textContent).not.toContain('Next review page');
});

test('overview filters visible departures and shows a synchronized readiness window',async()=>{
    expect(find('.metric.delayed b').textContent).toBe('1');
    expect(find('.lateSegment')).toBeTruthy();
    await act(async()=>find('.metric.delayed').click());
    expect(find('[aria-label="Severity"]').value).toBe('delayed');
    expect(find('.priorityRow').textContent).toContain('120 min');
    await click('Fleet');
    expect(find('[data-label="Delay"]').textContent).toBe('120 min');
    expect(find('[data-label="First active MEL"]').textContent).toContain('UTC');
    await click('Flight Schedule');
    expect(find('[data-label="Ready / delay"]').textContent).toContain('120 min');
});

test('comparison exposes per-defect MEL minutes alongside both risk labels',async()=>{
    await click('What-If Simulator');
    await tick(0);
    await click('Adjust scenario');
    await click('-3h');
    await tick(400);
    expect(find('.projection').textContent).toContain('MEL breach · MGD-1');
    expect(find('.projection').textContent).toContain('ETA · MGD-2');
    expect(find('.projection .RED')).toBeTruthy();
    expect(find('.projection .AMBER')).toBeTruthy();
});
