import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { router } from '@forge/bridge';
import App from './App';
import { loadDashboard, call } from './jira';
import { summarize } from './Operations';

jest.mock('@forge/bridge', () => ({
    view: { getContext:async () => ({siteUrl:'https://test.atlassian.net/'}), theme: { enable: async () => {} } },
    router: { open: jest.fn(async () => {}) },
}));
jest.mock('./jira', () => ({ ...jest.requireActual('./fleet'), loadDashboard: jest.fn(), call:jest.fn() }));

const records = [
    { key: 'MGD-1', type: 'Aircraft Defect', aircraftId: 'VT-ABC', status: 'In progress',
        statusCategory: 'indeterminate', links: [{ relationship: 'is blocked by', key: 'MGD-2' }] },
    { key: 'MGD-2', type: 'Spare Part', aircraftId: 'VT-ABC' },
    { key: 'MGD-3', type: 'Upcoming Flight', aircraftId: 'VT-ABC', flightNumber: 'MG101', departure: '2099-01-01T06:30:00Z' },
    { key: 'MGD-4', type: 'Aircraft Defect', aircraftId: 'VT-DEF', status: 'Done', statusCategory: 'done' },
    { key: 'MGD-5', type: 'Aircraft Defect', aircraftId: 'VT-GHI' },
    { key: 'MGD-6', type: 'Upcoming Flight', aircraftId: 'VT-ABC', departure: '2000-01-01T00:00:00Z' },
];
const data = { records, now: Date.now(), visible:records.length,
    config:{blockers:[],options:[]}, counts:{ RED:1, UNKNOWN:1, GREEN:1, AMBER:0, total:3 },
    evidence:['RED','UNKNOWN','GREEN'].map((severity,i) => ({ severity, aircraftId:['VT-ABC','VT-GHI','VT-DEF'][i],
        keys:['MGD-2'], repairs:[], warnings:[], actions:[] })), mapping: [], warnings: [], otherTypes: [] };
let root;
const find = selector => document.querySelector(selector);
const click = async selector => act(async () => { find(selector).click(); });

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(find('#root'));
    router.open.mockResolvedValue(undefined);
    loadDashboard.mockReset().mockResolvedValue(data);
});
afterEach(() => {
    act(() => root.unmount());
    delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('keeps historical issue counts, explicit links and unknown defect states', () => {
    const model = summarize(records, Date.now());
    expect(model.groups[2]).toHaveLength(2);
    expect(model.flights).toEqual([records[2]]);
    expect(model.fleet.map(row => row.state)).toEqual(['Active defects','No active defects','Status unknown']);
    expect(model.fleet[0].linked[0].key).toBe('MGD-2');
});

test('opens linked Jira records and navigates from metrics', async () => {
    await act(async () => root.render(<App/>));
    expect(find('.related a').href).toBe('https://test.atlassian.net/browse/MGD-2');
    await click('.related a');
    expect(router.open).toHaveBeenCalledWith('/browse/MGD-2');
    await click('.metric:nth-child(2)');
    expect(document.querySelectorAll('.priorityRow')).toHaveLength(1);
    await click('nav button[aria-label="Conflicts"]');
    expect(document.querySelectorAll('.priorityRow')).toHaveLength(2);
    await click('nav button[aria-label="Defects"]');
    expect(find('nav [aria-current]').textContent).toBe('Defects');
    expect(document.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(find('nav button[aria-label="Conflicts"]').disabled).toBe(false);
});

test('filters aircraft and opens the associated records in a dialog', async () => {
    // jsdom does not implement the native dialog API.
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    await act(async () => root.render(<App/>));
    await click('nav button[aria-label="Fleet"]');
    act(() => {
        const select = find('select');
        select.value = 'Status unknown';
        select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1);
    await click('td button');
    expect(find('dialog').textContent).toContain('MGD-5');
    expect(find('dialog').textContent).not.toContain('MGD-1');
});

test('shows an empty state and keeps the last sync timestamp when refresh fails', async () => {
    loadDashboard.mockResolvedValueOnce({ ...data, records: [], evidence: [], visible:0 });
    await act(async () => root.render(<App/>));
    expect(document.body.textContent).toContain('No visible work items');
    expect(find('circle')).toBeNull();
    const updated = find('.connection small').textContent;
    loadDashboard.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status:403 }));
    await click('.primary');
    expect(find('[role=alert]').textContent).toContain('Check Jira access');
    expect(find('.connection small').textContent).toBe(updated);
    expect(find('.metrics')).toBeNull();
    await click('.failure button');
    expect(find('.metrics')).toBeTruthy();
});

test('demo requires a separate approval after the preview and refreshes the snapshot', async () => {
    const row = [{aircraftId:'VT-AAA'}, {}, {}];
    call.mockResolvedValueOnce([row]).mockResolvedValueOnce({created:['MGD-1'],skipped:2});
    await act(async () => root.render(<App/>));
    await click('.demo button');
    expect(call.mock.calls).toEqual([['previewDemo']]);
    expect(find('.demo').textContent).toContain('Approve and create');
    await click('.demo article + .tools button');
    expect(call).toHaveBeenLastCalledWith('loadDemo',{index:0,approval:'CREATE MGD DEMO'});
    expect(loadDashboard).toHaveBeenCalledTimes(2);
    expect(find('.demo').textContent).toContain('1 Jira items created');
});

test('blocked Jira writes still allow a demo preview and an explicit setup recheck', async () => {
    loadDashboard.mockResolvedValueOnce({...data,config:{options:[],blockers:['Check Create Issues permission.']}});
    call.mockClear().mockResolvedValueOnce([[{aircraftId:'VT-MGA'},{},{}]]);
    await act(async () => root.render(<App/>));
    expect(find('.demo button').disabled).toBe(false);
    await click('.demo button');
    expect(find('.demo').textContent).toContain('VT-MGA');
    expect(find('#demo-setup').textContent).toContain('Create Issues');
    expect(find('.demo article + .tools button').disabled).toBe(true);
    await click('#demo-setup button');
    expect(find('#demo-setup')).toBeNull();
    expect(call.mock.calls).toEqual([['previewDemo']]);
});

test('renders backend watch results and opens the associated manual aircraft evidence', async () => {
    // Exercise the real assessment response shape without shipping fixtures to Jira.
    const { assess } = require('../../../src/conflict');
    const { groupAircraft } = require('./fleet');
    const now = Date.UTC(2026,11,14,10);
    const at = hours => new Date(now + hours * 3600000).toISOString();
    const manual = [
        {...records[0],id:'1',summary:'Sensor error',engineer:'Casey',deadline:at(8),repairDuration:3},
        {...records[1],id:'2',partName:'Pressure sensor',availability:'Delayed',eta:at(5)},
        {...records[2],id:'3',departure:at(6)},
    ];
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    loadDashboard.mockResolvedValueOnce({...data,now,records:manual,...assess(groupAircraft(manual),now)});
    await act(async () => root.render(<App/>));
    expect(find('.watchRow').textContent).toContain('120 min past departure');
    await click('.watchViews button:nth-child(2)');
    expect(find('.watchRow').textContent).toContain('Casey');
    await click('.watchViews button:nth-child(3)');
    expect(find('.watchRow').textContent).toContain('Pressure sensor');
    await click('.watchViews button:nth-child(4)');
    expect(find('.watchRow').textContent).toContain('MG101');
    await click('.watchRow button');
    expect(find('dialog').textContent).toContain('Assigned to Casey');
    expect(find('dialog').textContent).toContain('Estimated delay · 120 min');
    expect(find('dialog').textContent).toContain('Pressure sensor');
    expect(find('dialog').textContent).toContain('MGD-3');
});

test('Refresh replaces the rendered departure with the updated Jira snapshot', async () => {
    await act(async () => root.render(<App/>));
    expect(document.body.textContent).toContain('MG101');
    loadDashboard.mockResolvedValueOnce({...data,now:data.now+60000,
        records:records.map(row => row.key === 'MGD-3' ? {...row,flightNumber:'MG999'} : row)});
    await click('.primary');
    expect(loadDashboard).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain('MG999');
    expect(document.body.textContent).not.toContain('MG101');
});

test('Fleet distinguishes missing defect history from completed work', () => {
    // Both aircraft have zero known active defects, but only VT-DEF has
    // visible evidence that its defect was completed.
    const { fleet } = summarize([records[2],records[3]], data.now);
    expect(fleet[0]).toMatchObject({aircraftId:'VT-ABC',unknown:true,state:'Status unknown'});
    expect(fleet[1]).toMatchObject({aircraftId:'VT-DEF',unknown:false,state:'No active defects'});
});

test('appearance follows Jira initially, persists an override and respects system selection',async()=>{
    document.documentElement.dataset.colorMode = 'dark';
    try {
        await act(async()=>root.render(<App/>));
        expect(find('.mg').dataset.mode).toBe('dark');
        await click('[aria-label="Switch to light mode"]');
        await act(async()=>root.render(null));
        await act(async()=>root.render(<App/>));
        expect(find('.mg').dataset.mode).toBe('light');
        await click('[aria-label="Theme preferences"]');
        await click('.menuPanel button:nth-child(2)');
        expect(localStorage.getItem('melguard.appearance')).toBe('system');
        expect(document.documentElement.dataset.colorMode).toBe('dark');
    } finally {
        localStorage.removeItem('melguard.appearance');
        await act(async()=>{ delete document.documentElement.dataset.colorMode; });
    }
});

test('sidebar groups and compact navigation preserve the selected page',async()=>{
    await act(async()=>root.render(<App/>));
    await click('.groupLabel');
    expect(find('.groupLabel').getAttribute('aria-expanded')).toBe('false');
    await click('[aria-label="Collapse sidebar"]');
    await click('nav [aria-label="Fleet"]');
    await click('[aria-label="Expand sidebar"]');
    expect(find('.groupLabel').getAttribute('aria-expanded')).toBe('true');
    expect(find('nav [aria-current]').textContent).toBe('Fleet');
});

test.each([['Defects','MGD-1'],['Spare Parts','MGD-2'],['Flight Schedule','MGD-3']])(
    '%s opens the selected record without leaving the current view',async(name,key)=>{
        HTMLDialogElement.prototype.showModal = function () { this.open=true; };
        HTMLDialogElement.prototype.close = function () { this.open=false; };
        await act(async()=>root.render(<App/>));
        await click('nav [aria-label="'+name+'"]');
        await click('[aria-label="Inspect '+key+'"]');
        expect(find('dialog a').href).toBe('https://test.atlassian.net/browse/'+key);
        expect(find('nav [aria-current]').textContent).toBe(name);
        expect(call).not.toHaveBeenCalledWith('simulate',expect.anything());
    });
