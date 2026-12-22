const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, assess, timestamp } = require('../src/conflict');
const { configure, creationFields, service } = require('../src/service');
const { enrich, seed, preview } = require('../src/demo');
const { groupAircraft, sections } = require('../static/hello-world/src/fleet');

const now = Date.UTC(2026,11,14,10);
const at = h => new Date(now + h * 3600000).toISOString();
const defect = { summary:'Pump inspection', id:'1', key:'MGD-1', active:true, repairDuration:2, deadline:at(5), requiresPart:false };
const flight = { flightNumber:'TEST101', key:'MGD-2', departure:at(8) };
const run = (change = {}, group = {}, buffer = 2) => evaluate({
    aircraftId:'VT-AAA', defects:[{ ...defect,...change }], flights:[flight], parts:[], ...group,
},now,buffer);

test('green and exact deadline equality', () => {
    assert.equal(run({ deadline:at(2) }).severity, 'GREEN');
    assert.equal(run().bufferMinutes,360);
});
test('amber missed deadline, including overdue with incomplete duration', () => {
    assert.equal(run({ deadline:at(1) }).severity,'AMBER');
    assert.equal(run({ deadline:at(-1),repairDuration:null }).severity,'AMBER');
});
test('planning buffer includes exact boundary and is configurable', () => {
    assert.equal(run({ repairDuration:6,deadline:at(8) }).severity,'AMBER');
    assert.equal(run({ repairDuration:6,deadline:at(8) },{},1).severity,'GREEN');
    assert.equal(run({ repairDuration:8,deadline:at(8) }).severity,'AMBER');
});
test('red overrides amber and reports delay', () => {
    const result = run({ repairDuration:9 });
    assert.equal(result.severity,'RED');
    assert.equal(result.delayMinutes,60);
    assert.equal(result.repairs[0].late,true);
});
test('red remains visible with another unknown estimate', () => {
    const report = run({}, {defects:[{...defect,repairDuration:10},{...defect,id:'2',key:'MGD-3',repairDuration:null}]});
    assert.equal(report.severity,'RED');
    assert.equal(report.readiness,null);
    assert.ok(report.warnings.length);
});
test('required part has no ETA, available part needs none, latest constraint wins', () => {
    const part = { id:'4',key:'MGD-4',partName:'Pump' };
    const change = { requiresPart:true,partIds:['4'] };
    assert.equal(run(change,{parts:[part]}).severity,'UNKNOWN');
    assert.equal(run(change,{parts:[{ ...part,status:'Available' }]}).severity,'GREEN');
    assert.equal(run({...change,startAfter:at(4)},{parts:[{...part,eta:at(3)}]}).readiness,Date.parse(at(6)));
    assert.equal(run(change,{parts:[{ ...part,eta:at(7) }]}).severity,'RED');
});
test('independent repair maximum and sequential linked repair', () => {
    const second = {...defect,id:'5',key:'MGD-5',repairDuration:4};
    assert.equal(run({}, {defects:[defect,second]}).readiness,Date.parse(at(4)));
    second.links = [{key:defect.key,blocks:true}];
    assert.equal(run({}, {defects:[second,defect]}).readiness,Date.parse(at(6)));
    assert.equal(run({}, {defects:[{...defect,links:[{key:second.key,blocks:true}]},second]}).severity,'UNKNOWN');
});
test('resolved defects excluded', () => {
    assert.equal(run({active:false,repairDuration:null,deadline:null}).severity,'GREEN');
});
test('missing duration, requirement, deadline or flight cannot be green', () => {
    for (const key of ['repairDuration','deadline','requiresPart']) assert.equal(run({[key]:undefined}).severity,'UNKNOWN');
    assert.equal(run({}, {flights:[]}).severity,'UNKNOWN');
    assert.equal(run({repairDuration:-1}).severity,'UNKNOWN');
});
test('reject invalid dates and ambiguous timezone, select next future flight', () => {
    assert.equal(timestamp('2026-02-30T12:00:00Z'),null);
    assert.equal(timestamp('2026-12-14T12:00'),null);
    assert.equal(run({deadline:'invalid'}).severity,'UNKNOWN');
    assert.equal(run({}, {flights:[flight,{departure:at(-1)},{departure:at(1)}]}).severity,'RED');
});
test('permission denial, malformed IDs and absent consent block actions before search', async () => {
    const app = service({permissions:async () => ({})});
    await assert.rejects(app.dashboard(),{status:403});
    await assert.rejects(app.getConflict('../'),/Invalid Aircraft/);
    await assert.rejects(app.getConflict('VT-AAA'),{status:403});
    await assert.rejects(app.loadDemo({index:0}),/approval/);
});
test('field metadata pages and validated duplicate selection', async () => {
    const items = ['customfield_10048','customfield_10049'].map(fieldId => ({fieldId,name:'Part Name',schema:{type:'string'}}));
    const meta = await creationFields(async startAt => ({startAt,total:2,fields:[items[startAt]]}));
    meta.set('labels',{});
    const mapping = () => [{type:'Spare Part',id:'7',fields:items.map(item => ({
        key:'partName',name:item.name,id:item.fieldId,expectedType:'string',readOnlyCandidate:true,
    }))}];
    const check = id => configure(mapping(),new Map([['7',meta]]),id,[]);
    assert.equal(check('customfield_99999').selected,undefined);
    assert.equal(check(items[1].fieldId).selected,items[1].fieldId);
    meta.delete(items[1].fieldId);
    assert.equal(check().selected,items[0].fieldId);
    await assert.rejects(creationFields(async () => ({total:1,fields:[]})),/Incomplete/);
});

function installation() {
    const values = new Map();
    const store = {
        get:async key => values.get(key),
        set:async (key,value,options) => {
            if (options?.keyPolicy === 'FAIL_IF_EXISTS' && values.has(key)) throw new Error('Reserved');
            values.set(key,value);
        },
        delete:async key => values.delete(key),
    };
    const mapping = sections.map((section,index) => ({id:String(index+1),type:section.type,
        fields:['aircraftId', ...section.columns.map(col => col.key).filter(key => key !== 'summary')]
            .map(key => ({key,id:key,writable:true})),
    }));
    const snapshot = {mapping,issues:[],records:[]};
    const create = async fields => {
        const id = String(snapshot.issues.length+1);
        const key = 'MGD-' + id;
        const item = {key,id,fields};
        snapshot.issues.push(item);
        snapshot.records.push({...fields,id,key,type:mapping[Number(fields.issuetype.id)-1].type,statusCategory:'new'});
        return item;
    };
    return {index:0,store,snapshot,create,now};
}

test('eight approved scenarios create exactly 24 items, retry skips all, UTC engine returns 2/3/3', async () => {
    const app = installation();
    for (let index=0;index<8;index++) {
        assert.equal((await seed({...app,index})).created.length,3);
        assert.equal((await seed({...app,index,now:now+5000})).skipped,3);
    }
    const {records} = app.snapshot;
    assert.equal(records.length,24);
    await enrich(records,app.store);
    const report = assess(groupAircraft(records),now);
    assert.deepEqual(report.counts, {total:8,RED:2,AMBER:3,GREEN:3,UNKNOWN:0});
    assert.equal(report.evidence[0].severity,'RED');
    assert.equal(report.evidence[7].severity,'GREEN');
    assert.equal(preview(now)[0][0].deadline,records[0].deadline);
});
test('partial rejection resumes at failed row', async () => {
    const app = installation();
    await assert.rejects(seed({...app,create:async fields => {
        if (app.snapshot.issues.length === 1) throw Object.assign(new Error('Denied'),{status:403});
        return app.create(fields);
    }}),/Denied/);
    assert.equal((await seed(app)).created.length,2);
    assert.equal(app.snapshot.issues.length,3);
});
test('lost create response recovers by label without repeat POST', async () => {
    const app = installation();
    await assert.rejects(seed({...app,create:async fields => {await app.create(fields);throw new Error('timeout');}}),/timeout/);
    assert.equal((await seed(app)).created.length,2);
    assert.equal(app.snapshot.issues.length,3);
});
test('concurrent clicks are reserved atomically', async () => {
    const app = installation();
    await Promise.allSettled([seed(app),seed(app)]);
    await seed(app);
    assert.equal(app.snapshot.issues.length,3);
});
test('non-demo records cannot be overwritten', async () => {
    const app = installation();
    app.snapshot.records.push({aircraftId:'VT-MGA'});
    await assert.rejects(seed(app),/non-demo/);
    assert.equal(app.snapshot.issues.length,0);
});

test('saved create mapping feeds the permission-filtered get-conflict service', async () => {
    const app = installation();
    const fields = [
        ['Aircraft ID','string'],['Repair Duration (Hours)','number'],['Part Name','string'],
        ['Part Name','string'],['Spare Part ETA','datetime'],['Flight Number','string'],
        ['Scheduled Departure','datetime'],['Maintenance Deadline','datetime'],
    ].map(([name,type],i) => ({id:'customfield_'+i,name,schema:{type}}));
    const associated = {1:[0,1,7],2:[0,2,3,4],3:[0,5,6]};
    const issues = [
        {id:'11',key:'MGD-11',fields:{issuetype:{id:'1'},customfield_0:'VT-AAA',customfield_1:6,
            customfield_7:new Date(Date.now()+36000000).toISOString(),status:{statusCategory:{key:'new'}},
            issuelinks:[{type:{name:'Blocks',inward:'is blocked by'},inwardIssue:{key:'MGD-12'}}]}},
        {id:'12',key:'MGD-12',fields:{issuetype:{id:'2'},customfield_0:'VT-AAA',customfield_3:'Pump',
            status:{name:'Available'}}},
        {id:'13',key:'MGD-13',fields:{issuetype:{id:'3'},customfield_0:'VT-AAA',customfield_5:'XX1',
            customfield_6:new Date(Date.now()+3600000).toISOString()}},
    ];
    const request = async (path,options) => {
        const url = new URL(path,'https://example.invalid');
        const type = url.searchParams.get('workTypeId');
        const ok = value => ({ok:true,json:async () => value});
        if (path.endsWith('/project/MGD')) return ok({key:'MGD',id:'1'});
        if (path.includes('/issuetype/project')) return ok(sections.map(({type},i) => ({name:type,id:String(i+1)})));
        if (path.endsWith('/field')) return ok(fields);
        if (type) return ok({isLast:true,values:associated[type].map(i => ({projectId:'1',workTypeId:type,fieldId:fields[i].id}))});
        if (path.endsWith('search/jql')) return ok({isLast:true,issues:JSON.parse(options.body).expand ? [] : issues});
        throw new Error(path);
    };
    const allowed = {havePermission:true};
    const backend = service({store:app.store,request,permissions:async () => ({
        BROWSE_PROJECTS:allowed,CREATE_ISSUES:allowed,ADMINISTER_PROJECTS:allowed,
    }),meta:async id => ({fields:[{key:'labels'},...associated[id].map(i => ({...fields[i],fieldId:fields[i].id}))],isLast:true})});
    await assert.rejects(backend.saveMapping('customfield_1'),/validated/);
    await backend.saveMapping('customfield_3');
    assert.equal((await backend.dashboard()).config.blockers.length,0);
    const result = await backend.getConflict('vt-aaa');
    assert.equal(result.severity,'RED');
    assert.equal(result.repairs[0].parts[0].name,'Pump');
});

test('saved Part Name applies for readers without create access and never switches silently', () => {
    const fields = ['customfield_10048','customfield_10049'].map(id => ({
        id, key:'partName', name:'Part Name', catalogType:'string', expectedType:'string', readOnlyCandidate:true,
    }));
    const mapping = () => [{ id:'2', type:'Spare Part',fields:structuredClone(fields) }];
    const saved = fields[1].id;
    const read = mapping();
    const config = configure(read,new Map(),saved,[]);
    assert.equal(config.selected,saved);
    assert.deepEqual(read[0].fields.map(field => field.id),[saved]);
    assert.equal(read[0].fields[0].writable,undefined);
    const other = new Map([['2',new Map([['labels',{}],[fields[0].id,{name:'Part Name'}]])]]);
    const restricted = configure(mapping(),other,saved,[]);
    assert.equal(restricted.selected,saved);
    assert.ok(restricted.blockers.length);
    assert.equal(restricted.review,true);
});

test('missing ETA preserves a provable minimum delay and deadline overrun', () => {
    const result = run({requiresPart:true,partIds:['4'],repairDuration:9},{parts:[{id:'4',key:'MGD-4'}]});
    assert.equal(result.severity,'RED');
    assert.equal(result.delayMinutes,60);
    assert.equal(result.readiness,null);
    assert.equal(result.repairs[0].completion,null);
    assert.equal(result.repairs[0].earliestCompletion,Date.parse(at(9)));
    assert.equal(result.repairs[0].late,true);
    assert.match(result.explanation,/at least/);
    assert.ok(result.warnings.length);
});

test('a past ETA without confirmed availability is stale, not a known arrival', () => {
    const item = {id:'4',key:'MGD-4',partName:'Pump',eta:at(-1),status:'Delayed'};
    const needsPart = {partIds:['4'],requiresPart:true};
    assert.equal(run(needsPart,{parts:[item]}).severity,'UNKNOWN');
    assert.equal(run(needsPart,{parts:[{...item,availability:'Available'}]}).severity,'GREEN');
});

test('missing duration and a known late start retain the confirmed deadline risk', () => {
    const result = run({repairDuration:null,startAfter:at(5.5)});
    assert.equal(result.severity,'AMBER');
    assert.equal(result.readiness,null);
    assert.equal(result.repairs[0].late,true);
});

test('missing visibility after successful creates does not trigger duplicate writes or disclose hidden keys', async () => {
    const app = installation();
    await seed(app);
    app.snapshot.issues = [];
    app.snapshot.records = [];
    const result = await seed(app);
    assert.deepEqual(result,{created:[],skipped:3,unverified:3});
    const { demoVisibility } = require('../src/demo');
    assert.deepEqual(await demoVisibility([],app.store),{recorded:3,pending:0,missing:3});
});

test('demo can run without Labels on Create and still reconcile a lost response', async () => {
    const app = installation();
    const metadata = new Map(app.snapshot.mapping.map(entry => [entry.id,new Map(
        entry.fields.map(field => [field.id,{name:field.name,operations:['set']}]))]));
    assert.deepEqual(configure(app.snapshot.mapping,metadata,null,[]).blockers,[]);
    await assert.rejects(seed({...app,create:async fields => {
        assert.equal(fields.labels,undefined);
        await app.create(fields);
        throw new Error('timeout');
    }}),/timeout/);
    assert.equal((await seed(app)).created.length,2);
    assert.equal((await seed(app)).skipped,3);
    await enrich(app.snapshot.records,app.store);
    assert.equal(app.snapshot.records[0].partIds[0],app.snapshot.records[1].id);
    assert.equal(app.snapshot.issues.length,3);
});

test('fresh demo watch keeps deadline-only amber separate from flight risk', async () => {
    const app = installation();
    for (let index = 0; index < 8; index++) await seed({...app,index});
    await enrich(app.snapshot.records,app.store);
    const { watch } = assess(groupAircraft(app.snapshot.records),now);
    assert.deepEqual(watch.attention.map(row => row.aircraftId),['VT-MGA','VT-MGB']);
    assert.deepEqual(watch.flights.map(row => row.number),['MG801','MG802','MG804','MG805']);
    assert.equal(watch.deadlines.length,8);
    assert.equal(watch.deadlines[0].aircraftId,'VT-MGC');
    assert.equal(watch.deadlines[0].late,true);
    assert.equal(watch.parts.length,0);
});

test('manually linked defects share a delayed part, due times include 24h and exclude done work', () => {
    const aircraftId = 'VT-XYZ';
    const base = { ...defect,aircraftId,type:'Aircraft Defect',statusCategory:'new',requiresPart:true,
        links:[{blocks:true,key:'MGD-4'}],engineer:'Casey',deadline:at(24) };
    const records = [base,
        {...base,id:'7',key:'MGD-7',deadline:at(24.01),repairDuration:5},
        {...base,id:'8',key:'MGD-8',statusCategory:'done',deadline:at(-1)},
        {aircraftId,id:'4',key:'MGD-4',type:'Spare Part',availability:'Delayed',eta:at(4),partName:'Sensor'},
        {aircraftId,id:'5',key:'MGD-5',type:'Spare Part',status:'To Do',eta:at(-1),partName:'Unlinked pump'},
        {aircraftId,id:'6',key:'MGD-6',type:'Spare Part',status:'Available',eta:at(-1)},
        {...flight,aircraftId,id:'2',type:'Upcoming Flight'}];
    const {watch,evidence} = assess(groupAircraft(records),now);
    assert.equal(watch.parts.length,2);
    assert.equal(watch.parts[0].unconfirmed,true);
    assert.equal(watch.parts[0].delayed,false);
    assert.deepEqual(watch.parts[0].requiredBy,[]);
    assert.deepEqual(watch.parts[1].requiredBy.sort(),['MGD-1','MGD-7']);
    assert.equal(watch.deadlines.length,1);
    assert.equal(watch.deadlines[0].engineer,'Casey');
    assert.equal(watch.flights[0].delayMinutes,60);
    assert.equal(evidence[0].repairs[0].key,'MGD-7');
    assert.equal(evidence[0].repairs.length,2);
});

test('overdue maintenance deserves immediate attention without a known flight conflict', () => {
    const group = {aircraftId:'VT-XYZ',defects:[{...defect,deadline:at(-1)}],parts:[],flights:[flight]};
    const {watch} = assess(new Map([[group.aircraftId,group]]),now);
    assert.equal(watch.attention[0].severity,'AMBER');
    assert.equal(watch.attention[0].overdue,true);
    assert.equal(watch.flights.length,0);
});

test('missing identifying data or contradictory part requirements cannot return green', () => {
    assert.equal(run({summary:' '}).severity,'UNKNOWN');
    assert.equal(run({},{flights:[{...flight,flightNumber:null}]}).severity,'UNKNOWN');
    const part = {id:'4',key:'MGD-4',status:'Available'};
    assert.equal(run({requiresPart:true,partIds:['4']},{parts:[part]}).severity,'UNKNOWN');
    assert.equal(run({requiresPart:false,partIds:['4']},{parts:[{...part,partName:'Sensor'}]}).severity,'UNKNOWN');
});
