const test = require('node:test');
const assert = require('node:assert/strict');
const { simulate } = require('../src/simulation');
const { timeline } = require('../src/timeline');
const { evaluate,assess } = require('../src/conflict');
const { seed, enrich, prefix } = require('../src/demo');
const { renew,renewalStatus,previewRenewal } = require('../src/renewal');
const { groupAircraft,sections } = require('../static/hello-world/src/fleet');

const now = Date.UTC(2026,11,14,6);
const at = h => new Date(now+h*3600000).toISOString();
const aircraftId = 'VT-TEST';
const repair = {key:'MGD-1',id:'1',summary:'Sensor fault',active:true,repairDuration:6,partIds:['2'],deadline:at(11)};
const part = {key:'MGD-2',id:'2',partName:'Sensor',eta:at(4),status:'Delayed'};
const flight = {key:'MGD-3',id:'3',flightNumber:'TEST001',departure:at(8)};
const group = {aircraftId,model:'Model',defects:[repair],parts:[part],flights:[flight]};
const eta = h => ({key:part.key,field:'eta',value:at(h)});
const duration = h => ({key:repair.key,field:'repairDuration',value:h});
const run = (changes,source=group) => simulate(source,{aircraftId,changes},now);

test('timeline includes repair, delayed ETA, deadline, flight, readiness and conflict', () => {
    const original = timeline(group,evaluate(group,now),now);
    assert.deepEqual(original.events.map(e=>e.kind),['repair','deadline','part','flight','ready','delay']);
    assert.match(original.events[2].label,/Delayed/);
    assert.equal(original.events[0].at,Date.parse(at(4)));
    assert.equal(original.events[0].end,Date.parse(at(10)));
    assert.equal(original.focus,Date.parse(at(8)));
});
test('separate timeline rows preserve resolved times and missing estimates', () => {
    const second = {...group,aircraftId:'VT-SECOND',defects:[{...repair,active:false,resolvedAt:at(-2)}]};
    const rows = [group,second].map(g=>timeline(g,evaluate(g,now),now));
    assert.notEqual(rows[0].aircraftId,rows[1].aircraftId);
    assert.equal(rows[1].events.find(e=>e.kind==='completed').at,Date.parse(at(-2)));
    const unknown = run([],{...group,parts:[{...part,eta:null}]});
    assert.equal(unknown.timelines[0].events.find(e=>e.kind==='part').at,null);
    // Even the earliest possible completion hits the buffer boundary.
    assert.equal(unknown.simulated.severity,'AMBER');
    assert.equal(unknown.simulated.readiness,null);
    assert.ok(unknown.simulated.warnings.length);
    assert.equal(run([duration(1)],{...group,parts:[{...part,eta:null}]}).simulated.severity,'UNKNOWN');
    assert.equal(unknown.impact.minutesSaved,null);
});
test('red to amber, three hours saved and exact latest delivery cutoff', () => {
    const result = run([eta(1)]);
    assert.equal(result.original.severity,'RED');
    assert.equal(result.simulated.severity,'AMBER');
    assert.equal(result.impact.minutesSaved,180);
    assert.equal(result.impact.delayReduction,120);
    assert.equal(result.simulated.bufferMinutes,60);
    assert.equal(run([]).recommendations[0].latest,Date.parse(at(2)));
});
test('red to green, amber to green and green to red use the same engine', () => {
    assert.equal(run([duration(1)]).simulated.severity,'GREEN');
    const amber = run([duration(1)],{...group,parts:[{...part,eta:at(1)}]});
    assert.equal(amber.original.severity,'AMBER');
    assert.equal(amber.simulated.severity,'GREEN');
    const green = run([eta(9)],{...group,defects:[{...repair,repairDuration:1}]});
    assert.equal(green.original.severity,'GREEN');
    assert.equal(green.simulated.severity,'RED');
    assert.equal(green.impact.minutesSaved,-300);
});
test('multiple repairs share one ETA, prerequisites shift together', () => {
    const other = {...repair,key:'MGD-4',id:'4',repairDuration:1,links:[{blocks:true,key:repair.key}]};
    const report = run([eta(2)],{...group,defects:[repair,other]});
    assert.equal(report.simulated.readiness,Date.parse(at(9)));
    assert.ok(report.simulated.repairs.every(r=>r.parts[0].eta===Date.parse(at(2))));
    assert.equal(report.recommendations[0].latest,Date.parse(at(1)));
});
test('other unresolved defect prevents recovery by ETA alone', () => {
    const second = {...repair,key:'MGD-4',id:'4',partIds:[],requiresPart:false,repairDuration:9};
    const report = run([eta(1)],{...group,defects:[repair,second]});
    assert.equal(report.simulated.severity,'RED');
    assert.equal(report.recommendations[0].latest,null);
    assert.match(report.recommendations[0].reason,/other repairs/);
});
test('exact deadline boundary, UTC offsets and explicit start constraints', () => {
    const change = {key:repair.key,field:'startAfter',value:'2026-12-14T16:30:00+0530'};
    const report = run([change]);
    assert.equal(report.simulated.repairs[0].late,false);
    assert.equal(report.impact.deadlineChanges[0].after,0);
    assert.equal(report.simulated.readiness,Date.parse(at(11)));
    assert.equal(run([eta(-1)]).simulated.repairs[0].start,now);
});
test('missing deadline cannot silently produce green and invalid inputs fail closed', () => {
    assert.equal(run([duration(1)],{...group,defects:[{...repair,deadline:null}]}).simulated.severity,'UNKNOWN');
    for (const changes of [[duration(-1)],[duration(Infinity)],[duration('2')],[eta(2),eta(3)],
        [{...eta(1),value:'2026-02-31T00:00Z'}],[{...eta(1),value:'2026-12-14T10:00'}],
        [{...eta(1),field:'deadline'}],[{...eta(1),key:'MGD-99'}],[{...eta(1),id:42}],null]) {
        assert.throws(()=>run(changes));
    }
    assert.throws(()=>simulate(group,{aircraftId,changes:[],flight},now));
});
test('reset restores the baseline and never mutates original records', () => {
    const copy = structuredClone(group);
    run([eta(1),duration(1)]);
    assert.deepEqual(group,copy);
    const reset = run([]);
    assert.deepEqual(reset.original,reset.simulated);
    assert.deepEqual(reset.timelines[0],reset.timelines[1]);
});

async function fixture(extended=false, jiraDeadline=false) {
    const data = new Map();
    const store = {get:async k=>structuredClone(data.get(k)),
        transact() {
            const changes = new Map();
            return {
                set(k,v) { changes.set(k,v); return this; },
                async execute() { for (const [k,v] of changes) data.set(k,structuredClone(v)); },
            };
        },delete:async k=>data.delete(k),
        set:async (k,v,options)=>{
            if (options?.keyPolicy === 'FAIL_IF_EXISTS' && data.has(k)) throw new Error('locked');
            data.set(k,structuredClone(v));
        }};
    const ids = {aircraftId:'customfield_10042',repairDuration:'customfield_10043',partName:'customfield_10048',
        eta:'customfield_10045',departure:'customfield_10046',flightNumber:'customfield_10047',deadline:'customfield_7'};
    const mapping = sections.map((section,i)=>({type:section.type,id:String(i+1),
        fields:['aircraftId',...section.columns.map(c=>c.key).filter(k=>k!=='summary'),...(jiraDeadline && i===0?['deadline']:[])]
            .map(key=>({key,id:ids[key],expectedType:['eta','departure','deadline'].includes(key)?'datetime':'string',writable:true}))}));
    const snapshot = {issues:[],records:[],mapping,config:{canEdit:true,canManage:true}};
    const create = async fields=>{
        const id = String(snapshot.issues.length+1);
        fields.updated=at(0);
        const issue = {id,key:'MGD-'+id,fields};
        snapshot.issues.push(issue);
        const entry = mapping[Number(fields.issuetype.id)-1];
        snapshot.records.push({id,key:issue.key,summary:fields.summary,labels:fields.labels,type:entry.type,statusCategory:'new',
            ...Object.fromEntries(entry.fields.map(f=>[f.key,fields[f.id]]))});
        return issue;
    };
    const read = async id=>snapshot.issues.find(issue=>issue.id===id);
    const writes=[];
    const update = async (id,fields)=>{
        writes.push(id);
        const issue = await read(id);
        Object.assign(issue.fields,fields);
        for (const [key,column] of Object.entries(ids)) {
            if (column in fields) snapshot.records.find(row=>row.id===id)[key]=fields[column];
        }
    };
    for (let index=0;index<8;index++) await seed({snapshot,store,index,create,now,extended});
    const app = {snapshot,store,create,read,update,writes,now:now+86400000};
    const {operation,generated} = await previewRenewal(app);
    return {...app,input:{index:0,anchor:now,operation,generated,approval:'RENEW MGD DEMO'}};

}

test('renewal updates only existing demo times, keeps 2/3/3 and optional extra defect',async()=>{
    for (const extended of [false,true]) {
        const app=await fixture(extended,extended);
        if (extended) assert.equal((await seed({...app,index:1,extended})).created.length,0);
        for (let i=0;i<8;i++) {
            app.input.index=i;
            await renew(app);
        }
        assert.equal(app.snapshot.issues.length,extended?25:24);
        assert.equal(app.writes.length,extended?25:16);
        assert.equal((await renewalStatus(app.store)).last,app.now);
        await enrich(app.snapshot.records,app.store);
        const groups = groupAircraft(app.snapshot.records);
        assert.deepEqual(assess(groups,app.now).counts,{total:8,RED:2,AMBER:3,GREEN:3,UNKNOWN:0});
        if (extended) assert.equal(groups.get('VT-MGB').activeDefects.length,2);
    }
});
test('renewal rejects forged labels, altered identity, missing permissions and missing consent',async()=>{
    const app=await fixture();
    await assert.rejects(renew({...app,input:{index:0}}),/Confirm/);
    app.snapshot.config.canEdit=false;
    await assert.rejects(renew(app),/permission/);
    app.snapshot.config.canEdit=true;
    const fake=structuredClone(app.snapshot.issues[23]);
    fake.id='888';
    app.snapshot.issues[23]=fake;
    await assert.rejects(renew(app),/Cannot verify/);
    assert.deepEqual(app.writes,[]);
});
test('renewal verifies live markers and resumes the same step without duplicate writes',async()=>{
    const app=await fixture();
    await assert.rejects(renew({...app,read:async id=>({...await app.read(id),fields:{}})}),/Cannot verify/);
    assert.equal(app.writes.length,0);
    await assert.rejects(renew({...app,update:async(id,values)=>{
        if (id==='3') throw new Error('interrupted');
        return app.update(id,values);
    }}),/interrupted/);
    assert.equal((await renewalStatus(app.store)).pending.index,0);
    await renew({...app,now:app.now+10000});
    assert.deepEqual(app.writes,['2','3']);
    assert.equal((await renewalStatus(app.store)).pending.anchor,app.now);
    await assert.rejects(renew(app),/schedule changed/);
    assert.equal(await app.store.get(prefix+'-clock'),now);
});

async function finish(app,start=0,end=8) {
    for (let index=start;index<end;index++) await renew({...app,input:{...app.input,index}});
}

test('preview is read only and a changed buffer affects calculated classifications',async()=>{
    const app=await fixture();
    const original=structuredClone(app.snapshot);
    const readonly={...app.store,set:assert.fail,delete:assert.fail,transact:assert.fail};
    const result=await previewRenewal({...app,store:readonly,bufferHours:0});
    assert.equal(result.rows[3].after.severity,'GREEN');
    assert.equal(result.rows[0].changes[0].source,'Demo receipt');
    assert.equal(result.count,24);
    assert.equal(result.jira,16);
    assert.deepEqual(app.snapshot,original);
    assert.deepEqual(app.writes,[]);
    await assert.rejects(renew({...app,bufferHours:0}),/changed/);
    await renew({...app,bufferHours:0,input:{...app.input,operation:result.operation}});
});

test('missing receipts, duplicate markers and unrelated overlapping records stop renewal',async()=>{
    const app=await fixture();
    await app.store.delete(prefix+'-7-part');
    await assert.rejects(previewRenewal(app),/Missing/);
    const duplicate=await fixture();
    duplicate.snapshot.issues.push({...duplicate.snapshot.issues[1],id:'999',key:'MGD-999'});
    await assert.rejects(renew(duplicate),/duplicate/);
    const overlap=await fixture();
    overlap.snapshot.records.push({...overlap.snapshot.records[0],id:'999',key:'MGD-999'});
    await assert.rejects(renew(overlap),/overlapping/);
    assert.deepEqual([...app.writes,...duplicate.writes,...overlap.writes],[]);
});

test('expired, future or modified preview tokens cannot start renewal',async()=>{
    const app=await fixture();
    for (const now of [app.now+600000,app.now-1]) await assert.rejects(renew({...app,now}),/expired/);
    await assert.rejects(renew({...app,input:{...app.input,operation:'changed'}}),/changed/);
    assert.deepEqual(app.writes,[]);
});

test('updated timestamp, ETA or duration edited outside the search snapshot aborts preflight',async()=>{
    for (const [id,key,value] of [['24','updated',at(10)],['23','customfield_10045',at(10)],['22','customfield_10043',14]]) {
        const app=await fixture();
        const read=async keyId=>{
            const live=structuredClone(await app.read(keyId));
            if (keyId===id) live.fields[key]=value;
            return live;
        };
        await assert.rejects(renew({...app,read}),/changed/);
        assert.equal((await renewalStatus(app.store)).pending,null);
        assert.deepEqual(app.writes,[]);
    }
});

test('renewal never releases another owner or writes after the lease safety window',async()=>{
    for (const steal of [true,false]) {
        const app=await fixture();
        const key=prefix+'-renewal-lock';
        let elapsed=0;
        const read=async id=>{
            if (steal) await app.store.set(key,'successor');
            else elapsed=120001;
            return app.read(id);
        };
        await assert.rejects(renew({...app,read,clock:()=>elapsed}),/lock expired/);
        const owner=await app.store.get(key);
        assert.ok(owner);
        if (steal) assert.equal(owner,'successor');
        assert.deepEqual(app.writes,[]);
    }
});

test('a lost PUT response resumes with identical dates and completed requests replay without writes',async()=>{
    const app=await fixture();
    await assert.rejects(renew({...app,update:async(id,values)=>{
        await app.update(id,values);
        throw new Error('lost response');
    }}),/lost response/);
    const review=await previewRenewal({...app,now:app.now+1000});
    assert.equal(review.operation,app.input.operation);
    assert.equal(review.proposed,app.now);
    await finish(app);
    assert.equal((await renew(app)).done,true);
    assert.equal(app.writes.length,16);
    assert.equal(new Set(app.writes).size,16);
});

test('reconciliation checks prior aircraft before committing the new clock',async()=>{
    const app=await fixture();
    await finish(app,0,7);
    app.snapshot.issues[1].fields.customfield_10045=at(2);
    await assert.rejects(finish(app,7),/changed/);
    assert.equal((await renewalStatus(app.store)).pending.index,7);
    assert.equal(await app.store.get(prefix+'-clock'),now);
});

test('interrupted final transaction resumes without another Jira update',async()=>{
    const app=await fixture();
    await finish(app,0,7);
    const transact=app.store.transact;
    app.store.transact=()=>{throw new Error('storage interruption');};
    await assert.rejects(finish(app,7),/storage interruption/);
    assert.equal(await app.store.get(prefix+'-clock'),now);
    app.store.transact=transact;
    await finish(app,7);
    assert.equal(app.writes.length,16);
    assert.equal((await renewalStatus(app.store)).pending,null);
});

test('missing stored deadline cannot be invented when Jira has no mapped deadline',async()=>{
    const app=await fixture();
    const marker=prefix+'-0-defect';
    const receipt=await app.store.get(marker);
    delete receipt.deadline;
    await app.store.set(marker,receipt);
    await assert.rejects(previewRenewal(app),/date-time mapping/);
});

test('simulation after renewal keeps reconciled Jira values and stored deadlines intact',async()=>{
    const app=await fixture();
    await finish(app);
    const original=structuredClone(app.snapshot);
    const receipt=await app.store.get(prefix+'-0-defect');
    const records=structuredClone(app.snapshot.records);
    await enrich(records,app.store);
    const group=groupAircraft(records).get('VT-MGA');
    const result=simulate(group,{aircraftId:'VT-MGA',changes:[{field:'repairDuration',key:'MGD-1',value:1}]},app.now);
    assert.equal(result.simulated.repairs[0].duration,1);
    assert.deepEqual(app.snapshot,original);
    assert.deepEqual(await app.store.get(prefix+'-0-defect'),receipt);
});

test('renewal refuses mapping drift from the verified MGD spare part field',async()=>{
    const app=await fixture();
    app.snapshot.mapping[1].fields.find(f=>f.key==='partName').id='customfield_10049';
    await assert.rejects(previewRenewal(app),/customfield_10048/);
    assert.deepEqual(app.writes,[]);
});

test('a manual edit after preflight is never overwritten by the next item',async()=>{
    const app=await fixture();
    let calls=0;
    const read=async id=>{
        const issue=await app.read(id);
        if (id==='2' && ++calls===2) issue.fields.customfield_10045=at(99);
        return issue;
    };
    await assert.rejects(renew({...app,read}),/changed since review/);
    assert.deepEqual(app.writes,[]);
    assert.equal((await app.read('2')).fields.customfield_10045,at(99));
});

test('a concurrent renewal cannot acquire a held lock or remove the first owner',async()=>{
    const app=await fixture();
    const key=prefix+'-renewal-lock';
    await app.store.set(key,'first');
    await assert.rejects(renew(app),/locked/);
    assert.equal(await app.store.get(key),'first');
    assert.deepEqual(app.writes,[]);
});

test('final reconciliation accepts Jira revisions from our updates but detects subsequent edits',async()=>{
    for (const edit of [false,true]) {
        const app=await fixture();
        const update=app.update;
        app.update=async(id,values)=>{
            await update(id,values);
            (await app.read(id)).fields.updated=at(26);
        };
        await finish(app,0,7);
        if (edit) {
            (await app.read('2')).fields.updated=at(27);
            await assert.rejects(finish(app,7),/changed since review/);
        } else {
            await finish(app,7);
            assert.equal((await renewalStatus(app.store)).pending,null);
        }
    }
});

test('missing Jira update metadata blocks approval instead of disabling stale edit checks',async()=>{
    const app=await fixture();
    delete app.snapshot.issues[0].fields.updated;
    await assert.rejects(previewRenewal(app),/update timestamp/);
    assert.deepEqual(app.writes,[]);
});

test('an expired interrupted run requires a fresh review while keeping the original approved schedule',async()=>{
    const app=await fixture();
    await renew(app);
    const delayed={...app,now:app.now+7200000,input:{...app.input,index:1}};
    await assert.rejects(renew(delayed),/expired/);
    const review=await previewRenewal(delayed);
    assert.equal(review.proposed,app.now);
    assert.equal(review.operation,app.input.operation);
    assert.equal(review.index,1);
    delayed.input.generated=review.generated;
    await finish(delayed,1);
    assert.equal(await app.store.get(prefix+'-clock'),app.now);
    assert.equal(app.writes.length,16);
});

test('renewal preview stages four evidence-based statuses without writes and respects confirmed arrivals',async()=>{
    const app = await fixture();
    const before = structuredClone(app.snapshot);
    const review = await previewRenewal(app);
    assert.equal(review.blocked,false);
    assert.deepEqual(review.rows.map(row=>row.rehearsal.severity),
        ['RED','RED','AMBER','AMBER','AMBER','GREEN','GREEN','UNKNOWN']);
    const last = review.rows[7];
    assert.equal(Date.parse(last.changes[1].after),app.now+15*60000);
    assert.match(last.rehearsal.warnings.join(' '),/Confirm availability/);
    assert.deepEqual(app.snapshot,before);
    assert.deepEqual(app.writes,[]);
    app.snapshot.records.find(r=>r.key===last.changes[1].key).availability='Available';
    assert.equal((await previewRenewal(app)).rows[7].rehearsal.severity,'GREEN');
});
