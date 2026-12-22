import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {tabs} from './Operations';
import {call,loadDashboard} from './jira';
import {createDemo} from './provider';
import {service} from '../../../src/service';

jest.mock('./jira',()=>({...jest.requireActual('./fleet'),call:jest.fn(),loadDashboard:jest.fn()}));
jest.mock('@forge/bridge',()=>({view:{theme:{enable:async()=>{}},getContext:async()=>({siteUrl:'https://test.invalid'})}}));

// No Jira reader, permissions, KVS or writer is available to this service.
beforeEach(()=>{
    call.mockImplementation(async (name,input)=>{
        expect(name).toBe('interactiveDemo');
        return service({}).interactiveDemo(input);
    });
});

test('launch without MGD, navigate all nine views, reset and connect',async()=>{
    global.IS_REACT_ACT_ENVIRONMENT=true;
    document.body.innerHTML='<div id="root"></div>';
    const root=createRoot(document.querySelector('#root'));
    const click = text=>act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(text) || b.getAttribute('aria-label')===text).click());
    try {
        await act(async()=>root.render(<App/>));
        await click('Launch interactive demo');
        expect(document.querySelector('h1').textContent).toBe('Overview');
        expect(tabs).toHaveLength(9);
        for (const tab of tabs) {
            await act(async()=>document.querySelector('nav [aria-label="'+tab+'"]').click());
            expect(document.querySelector('[aria-current="page"]').getAttribute('aria-label')).toBe(tab);
            expect(document.querySelector('a[href*="/browse/"],.setupStrip')).toBeNull();
            expect(document.body.textContent).not.toContain('Last synced');
        }
        await click('What-If Simulator');
        await click('Adjust scenario');
        await click('SAMPLE-2 3 hours earlier');
        await act(async()=>new Promise(resolve=>setTimeout(resolve,500)));
        expect(document.querySelector('.planScroll').textContent).toContain('AMBER');
        await click('Pin alternative');
        await act(async()=>new Promise(resolve=>setTimeout(resolve,500)));
        await click('Save pinned set');
        expect(document.body.textContent).toContain('Saved 1 alternatives');
        await click('Demo controls');
        await click('Reset demo');
        await click('Confirm reset');
        expect(document.querySelector('h1').textContent).toBe('Overview');
        expect(loadDashboard).not.toHaveBeenCalled();
        expect(call.mock.calls.every(([name])=>name==='interactiveDemo')).toBe(true);
        loadDashboard.mockRejectedValueOnce(Object.assign(new Error('Missing'),{setupStage:'project'}));
        await click('Switch to live');
        expect(loadDashboard).toHaveBeenCalledTimes(1);
        expect(document.body.textContent).toContain('MGD was not found');
        expect(document.body.textContent).not.toContain('VT-MGA');
    } finally {
        act(()=>root.unmount());
        delete global.IS_REACT_ACT_ENVIRONMENT;
    }
});

test('dynamic comparison, session plans, simulated reviews and isolation',async()=>{
    const demo=createDemo();
    const {records,evidence,anchor}=await demo.load();
    expect(records).toHaveLength(24);
    expect(evidence).toHaveLength(8);
    const aircraftId='VT-MGA';
    const changes=[{key:'SAMPLE-2',field:'eta',value:new Date(anchor+10800000).toISOString()}];
    const plans=[{name:'Earlier',changes}];
    const {comparison}=await demo.call('simulate',{aircraftId,changes,plans});
    expect(comparison.map(x=>[x.delay,x.margin,x.status])).toEqual([[120,-60,'RED'],[0,120,'AMBER']]);
    await demo.call('scenarioLibrary',{aircraftId,plans});
    expect((await demo.call('scenarioLibrary',{aircraftId})).plans).toEqual(plans);
    const {reviewId}=evidence.find(r=>r.aircraftId===aircraftId).resolution.options[0];
    const review=(source,operation)=>source.call('reviewAction',{aircraftId,operation,reviewId});
    await review(demo,'submit');
    expect((await review(demo,'accept'))[0].history.map(e=>e.to)).toEqual(['Submitted','Approved']);
    for (const name of ['saveMapping','renewDemo','loadDemo','dashboard']) {
        await expect(demo.call(name,{aircraftId})).rejects.toThrow('Unavailable');
    }
    const fresh=createDemo();
    await fresh.load();
    expect((await fresh.call('scenarioLibrary',{aircraftId})).plans).toEqual([]);
    expect(await review(fresh,'list')).toEqual([]);
});

test.each([
    ['missing project',{status:404,setupStage:'project'}],
    ['missing field associations',{setupStage:'fields'}],
    ['insufficient permissions',{status:403}],
    ['connectivity failure',{status:503}],
    ['configured workspace',null]
])('demo remains independent after Jira discovery with %s',async(label,failure)=>{
    global.IS_REACT_ACT_ENVIRONMENT=true;
    document.body.innerHTML='<div id="root"></div>';
    const root=createRoot(document.querySelector('#root'));
    loadDashboard.mockReset();
    if (failure) {
        const message = failure.setupStage==='fields' ? 'Missing Jira field association on Spare Part' : 'Jira HTTP '+failure.status;
        loadDashboard.mockRejectedValueOnce(Object.assign(new Error(message),failure));
    } else {
        loadDashboard.mockResolvedValueOnce({...service({}).interactiveDemo({}),synthetic:false,
            records:[],mapping:[],otherTypes:[],config:{blockers:[],options:[]}});
    }
    try {
        await act(async()=>root.render(<App/>));
        expect(document.querySelector('h1').textContent).toBe('Set up your workspace');
        expect(document.querySelector('.setupGuide,.workspaceStatus')).toBeNull();
        expect(loadDashboard).not.toHaveBeenCalled();
        await act(async()=>document.querySelector('.workspaceOption:last-child button').click());
        expect(document.body.textContent).not.toContain('Jira HTTP');
        if (failure) expect(document.querySelector('.workspaceStatus')).toBeTruthy();
        else expect(document.body.textContent).toContain('Jira connected');
        const launch=[...document.querySelectorAll('button')].find(b=>b.textContent==='Launch interactive demo');
        await act(async()=>launch.click());
        expect(document.querySelector('h1').textContent).toBe('Overview');
        expect(document.querySelector('.demoBadge')).toBeTruthy();
        for (const name of tabs) {
            await act(async()=>document.querySelector('nav [aria-label="'+name+'"]').click());
            expect(document.querySelector('nav [aria-current="page"]').getAttribute('aria-label')).toBe(name);
        }
        expect(loadDashboard).toHaveBeenCalledTimes(1);
    } finally {
        act(()=>root.unmount());
        delete global.IS_REACT_ACT_ENVIRONMENT;
    }
});
