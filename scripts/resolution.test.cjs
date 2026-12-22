const test = require('node:test');
const assert = require('node:assert/strict');
const {resolve} = require('../src/resolution');
const {comparePlans} = require('../src/scenarios');
const {evaluate} = require('../src/conflict');

const now = Date.UTC(2026,11,22);
const at = h=>new Date(now+h*3600000).toISOString();
const aircraftId = 'VT-ABC';
const defect = {key:'MGD-1',id:'1',model:'A320',active:true,partIds:['2'],summary:'Repair',repairDuration:4,deadline:at(8)};
const part = {key:'MGD-2',id:'2',partName:'Sensor',eta:at(6)};
const flight = {key:'MGD-3',id:'3',departure:at(7),flightNumber:'A1',origin:'DEL',reserve:'VT-DEF'};
const group = {aircraftId,defects:[defect],parts:[part],flights:[flight]};
const groups = new Map([[aircraftId,group]]);
const actions = g=>resolve(g,evaluate(g,now),groups,now,2).options;
const compare = (changes,plans=[])=>comparePlans(groups,{aircraftId,changes},plans,now,2);

test('ranked actions are deterministic and escalation takes priority for a projected MEL miss',()=>{
    const options = actions(group);
    assert.deepEqual(actions(group),options);
    assert.match(options[0].title,/Escalate/);
    const expedite = options.find(item=>item.title.startsWith('Expedite'));
    assert.equal(expedite.reduction,180);
    assert.equal(expedite.after.margin,240);
    assert.equal(expedite.feasibility,'Conditional');
    assert.equal(expedite.references.length,3);
});
test('rescheduling alone cannot recover the original slot and alternatives share a baseline',()=>{
    const options = actions(group);
    const slot = options.find(item=>item.title.includes('rescheduling'));
    const copy = structuredClone(group);
    const result = compare(slot.changes,[{name:'Part',changes:[{field:'eta',key:part.key,value:at(1)}]}]);
    assert.equal(result.comparison[1].delay,0);
    assert.ok(result.comparison[1].reduction<0);
    assert.equal(result.alternatives[0].values.reduction,180);
    assert.equal(result.alternatives[0].line.events.find(e=>e.kind==='repair').end,Date.parse(at(5)));
    assert.deepEqual(group,copy);
});
test('independent resource limits preserve part timing and mandatory constraints',()=>{
    const g = {...group,defects:[{...defect,engineerAt:at(10),hangarAt:at(9),startAfter:at(8)}]};
    const options = actions(g);
    assert.equal(options.find(item=>item.title.includes('engineer')).reduction,60);
    assert.equal(options.find(item=>item.title.includes('hangar')).reduction,0);
    assert.equal(evaluate({...g,defects:[{...defect,engineerAt:'invalid'}]},now).readiness,null);
});
test('unknown dependencies do not acquire made-up savings',()=>{
    const options = actions({...group,parts:[]});
    assert.ok(options.some(item=>item.title.startsWith('Request')));
    assert.ok(options.every(item=>item.reduction===null));
});
test('replacement requires a nominated, visible compatible reserve and preserves MEL risk',()=>{
    const input = {aircraftId,changes:[{field:'replacement',key:flight.key,value:'VT-DEF'}]};
    assert.throws(()=>compare(input.changes),/Replacement/);
    const reserve = {aircraftId:'VT-DEF',defects:[{...defect,active:false,key:'MGD-4'}],parts:[],
        flights:[{...flight,departure:at(15),key:'MGD-5'}]};
    const fleet = new Map([...groups,[reserve.aircraftId,reserve]]);
    const result = comparePlans(fleet,input,[],now,2);
    assert.equal(result.comparison[1].allocation,'VT-DEF');
    assert.equal(result.comparison[1].margin,-120);
    assert.equal(result.comparison[1].status,'AMBER');
    reserve.flights[0].origin = 'BOM';
    assert.throws(()=>comparePlans(fleet,input,[],now,2),/Replacement/);
});
test('stale alternatives stay isolated and invalid inputs fail closed',()=>{
    const changes = [{field:'departure',key:'MGD-99',value:at(10)}];
    assert.ok(compare([],[{name:'Stale',changes}]).alternatives[0].error);
    assert.throws(()=>compare(changes));
    assert.throws(()=>compare([{...changes[0],key:flight.key,value:at(-1)}]));
    assert.throws(()=>compare([],Array(9).fill({name:'One',changes:[]})));
    assert.throws(()=>compare([],[{name:'Bad',changes:[{field:'deadline',key:defect.key,value:at(9)}]}]));
});

test('review audit preserves first decision and rejects self-review and non-admin review',async()=>{
    const {review,attachReviewIds} = require('../src/review');
    const report = evaluate(group,now);
    report.resolution = resolve(group,report,groups,now,2);
    attachReviewIds(report,group);
    const data = new Map();
    const store = {get:async key=>data.get(key),set:async (key,value,options)=>{
        assert.equal(options.keyPolicy,'FAIL_IF_EXISTS');
        if (data.has(key)) throw new Error('duplicate');
        data.set(key,value);
    }};
    const reviewId = report.resolution.options[0].reviewId;
    const run = (operation,account,admin=true)=>review(store,report,admin,account,{operation,reviewId});
    await run('submit','author');
    await assert.rejects(run('accept','author'),/different/);
    await assert.rejects(run('accept','user',false),/administrator/);
    const [entry] = await run('decline','reviewer');
    assert.equal(entry.state,'Declined');
    assert.ok(entry.decidedAt>=entry.at);
    assert.deepEqual(await run('accept','another'),[entry]);
    assert.equal(data.get('decision-'+reviewId).by,'reviewer');
    assert.equal(data.get('request-'+reviewId).by,'author');
});
