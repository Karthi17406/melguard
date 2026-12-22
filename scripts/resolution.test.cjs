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

test('synthetic refresh recomputes both exposures from the updated ETA',()=>{
    const read = eta=>evaluate({...group,defects:[{...defect,repairDuration:3}],parts:[{...part,eta:at(eta)}]},now,0);
    const values = r=>[(r.readiness-now)/3600000,r.delayMinutes,Math.max(0,(r.readiness-r.repairs[0].deadline)/60000)];
    assert.deepEqual(values(read(6)),[9,120,60]);
    assert.deepEqual(values(read(3)),[6,0,0]);
});

test('projected impact distinguishes improvements, deterioration, reset and missing evidence',()=>{
    const eta = h=>compare([{field:'eta',key:part.key,value:at(h)}]).projected;
    assert.equal(eta(2).avoided,180);
    assert.equal(eta(2).resolved,1);
    assert.equal(eta(2).earlier,240);
    assert.equal(eta(9).avoided,-180);
    assert.equal(compare([]).projected.avoided,0);
    const slot = compare([{field:'departure',key:flight.key,value:at(12)}]);
    assert.equal(slot.projected.after.breaches,1);
    assert.equal(slot.projected.resolved,0);
    const {projectedImpact} = require('../src/impact');
    const before = slot.original;
    const other = {...before.repairs[0],key:'OTHER',late:false};
    assert.equal(projectedImpact(before,{...before,repairs:[other]}).resolved,0);
    assert.equal(projectedImpact(before,{...before,readiness:null}).avoided,null);
});

test('private history keeps legacy arrays, orders saves, hides stale evidence and scopes to actor',async()=>{
    const {privateHistory} = require('../src/history');
    const data = new Map();
    const store = {get:async key=>data.get(key),transact(){
        const writes = new Map();
        return {set(k,v){writes.set(k,v);return this;},async execute(){writes.forEach((v,k)=>data.set(k,v));}};
    }};
    const plans = [{name:'Baseline copy',changes:[]}];
    const result = compare([],plans);
    const run = (revision,save=false,actor='one')=>privateHistory(store,'legacy',actor,aircraftId,{...result,revision},plans,save);
    assert.deepEqual((await run('a')).history,[]);
    const first = await run('a',true);
    assert.deepEqual(first.history.map(e=>e.to),['Created','Saved']);
    assert.deepEqual(data.get('legacy'),plans);
    assert.equal((await run('b')).stale,true);
    assert.deepEqual((await run('b')).history,[]);
    assert.deepEqual((await run('a',false,'two')).history,[]);
    assert.deepEqual((await run('b',true)).history.map(e=>e.to),['Evidence changed','Saved']);
});

test('concurrent reviews retain one attributed decision and reason with chronological events',async()=>{
    const {review,attachReviewIds} = require('../src/review');
    const report = evaluate(group,now);
    report.resolution = resolve(group,report,groups,now,2);
    attachReviewIds(report,group);
    const values = new Map();
    const store = {get:async k=>values.get(k),set:async(k,v,options)=>{
        assert.equal(options.keyPolicy,'FAIL_IF_EXISTS');
        if (values.has(k)) throw new Error('exists');
        values.set(k,v);
    }};
    const reviewId = report.resolution.options[0].reviewId;
    const run = (operation,actor)=>review(store,report,true,actor,{reviewId,operation,reason:operation});
    await Promise.all([run('submit','owner'),run('submit','owner')]);
    await Promise.all([run('accept','first'),run('decline','second')]);
    const [entry] = await run('list','viewer');
    assert.equal(values.size,2);
    assert.equal(entry.history.length,2);
    assert.equal(entry.history[0].to,'Submitted');
    assert.equal(entry.history[1].reason,values.get('decision-'+reviewId).operation);
    assert.ok(entry.history[1].at>=entry.history[0].at);
    assert.notEqual(entry.history[1].actor,entry.history[0].actor);
    assert.notEqual(entry.history[1].id,entry.history[0].id);
});

test('history pages reach older batches and cannot cross private namespaces',async()=>{
    const {privateHistory} = require('../src/history');
    const rows = new Map();
    const store = {get:async key=>rows.get(key),transact:()=>({
        set(k,v){rows.set(k,v);return this;},async execute(){}
    })};
    const plans = [{name:'Base',changes:[]}];
    const result = {...compare([],plans),revision:'a'};
    const run = (save,cursor,actor='owner')=>privateHistory(store,'legacy',actor,aircraftId,result,plans,save,cursor);
    for(let i=0;i<8;i++) await run(true);
    const page = await run(false);
    assert.equal(page.history.length,6);
    const earlier = await run(false,page.nextCursor);
    assert.equal(earlier.nextCursor,null);
    assert.equal(new Set([...earlier.history,...page.history].map(e=>e.id)).size,9);
    await assert.rejects(run(false,page.nextCursor,'other'),/Reload/);
    await assert.rejects(run(false,'head'),/Invalid/);
});

test('past decisions are read-only, scoped to visible sources and never returned as current',async()=>{
    const {historicalReviews} = require('../src/review');
    const item = {aircraftId,keys:['MGD-1'],planId:'old',reason:'private',at:1};
    const store = {query:()=>({
        where(){return this;},limit(){return this;},cursor(value){assert.equal(value,'next');return this;},
        async getMany(){return {results:[{key:'request-old',value:{event:item}}]};}
    }),get:async()=>({operation:'accept',at:2})};
    const report = {aircraftId,keys:['MGD-1'],resolution:{options:[]}};
    const run = ()=>historicalReviews(store,report,'viewer','next');
    const [row] = (await run()).entries;
    assert.equal(row.stale,true);
    assert.equal(row.canReview,false);
    assert.equal(row.outcome,'Previously accepted');
    assert.equal(row.reason,undefined);
    report.keys=[];
    assert.deepEqual((await run()).entries,[]);
    report.keys=item.keys;
    report.resolution.options=[{reviewId:'old'}];
    assert.deepEqual((await run()).entries,[]);
    await assert.rejects(historicalReviews(store,report,null),/Sign in/);
});
