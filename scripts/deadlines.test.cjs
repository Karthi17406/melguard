const test = require('node:test');
const assert = require('node:assert/strict');
const { assess } = require('../src/conflict');
const { deadlines } = require('../src/deadlines');
const { classify } = require('../static/hello-world/src/deadlineClock');
const { groupAircraft } = require('../static/hello-world/src/fleet');
const { enrich,keyFor } = require('../src/demo');

const now = Date.UTC(2026,11,15,12);
const hour = 3600000;
const at = hours => new Date(now + hours*hour).toISOString();
const base = {aircraftId:'VT-MGA',statusCategory:'new'};
const defect = {...base,type:'Aircraft Defect',id:'1',key:'MGD-1',requiresPart:false,repairDuration:3,
    summary:'Demo inspection',deadline:at(32)};
const part = {...base,type:'Spare Part',id:'2',key:'MGD-2',partName:'Demo sensor',eta:at(1)};
const flight = {...base,type:'Upcoming Flight',id:'3',key:'MGD-3',flightNumber:'TEST',departure:at(10)};

function project(records,env={}) {
    return deadlines(records,assess(groupAircraft(records),now),now,env);
}
const row = (change={},extra=[flight],env) => project([{...defect,...change},...extra],env).rows[0];

test('exact boundaries distinguish overdue, critical, approaching and on track',()=>{
    for (const [hours,expected] of [[-1,'OVERDUE'],[0,'CRITICAL'],[2,'CRITICAL'],[2.01,'APPROACHING'],
        [24,'APPROACHING'],[24.01,'ON TRACK']]) {
        const result=row({deadline:at(hours),repairDuration:1});
        assert.equal(result.status,expected);
        assert.equal(result.remaining,Math.round(hours*hour));
    }
    assert.equal(row({deadline:at(-1)}).overdue,hour);
});

test('projected misses are critical even outside the approaching window',()=>{
    const result=row({repairDuration:35});
    assert.equal(result.status,'CRITICAL');
    assert.equal(result.margin,-3*hour);
    assert.equal(result.overrun,3*hour);
    assert.equal(row({repairDuration:32}).overrun,0);
    assert.equal(row({repairDuration:32}).status,'APPROACHING');
});

test('unavailable or invalid deadlines remain unknown including impossible dates and missing offsets',()=>{
    for (const deadline of [null,'','2026-02-30T12:00:00Z','2026-12-15T14:00','bad']) {
        const result=row({deadline});
        assert.equal(result.status,'UNKNOWN');
        assert.equal(result.margin,null);
        assert.equal(result.overrun,null);
    }
});

test('timezone offsets and UTC identify the same instant',()=>{
    for (const deadline of ['2026-12-15T19:30:00+05:30','2026-12-15T09:00:00-0500',at(2)]) {
        assert.equal(row({deadline}).remaining,2*hour);
    }
});

test('configurable demonstration thresholds fail closed when invalid',()=>{
    const env={DEADLINE_CRITICAL_HOURS:'4',DEADLINE_APPROACHING_HOURS:'6'};
    assert.equal(row({deadline:at(4)},[],env).status,'CRITICAL');
    assert.equal(row({deadline:at(9)},[],env).status,'ON TRACK');
    for (const value of ['6','-1','','bad']) {
        assert.equal(row({},[],{...env,DEADLINE_CRITICAL_HOURS:value}).status,'UNKNOWN');
    }
});

test('deadline status remains distinct from aircraft flight scheduling risk',()=>{
    const late=row({},[{...flight,departure:at(1)}]);
    assert.equal(late.status,'ON TRACK');
    assert.equal(late.flightRisk,'RED');
    assert.equal(late.flightMargin,-2*hour);
    const tight=row({deadline:at(2)});
    assert.equal(tight.status,'CRITICAL');
    assert.equal(tight.flightRisk,null);
    assert.equal(row({},[]).status,'ON TRACK');
});

test('Done alone, a resolution date, reopening and contradictory dates cannot prove completion',()=>{
    for (const change of [{statusCategory:'done'},{statusCategory:'done',resolvedAt:at(-1)},
        {statusCategory:'done',resolvedAt:at(1)},{resolvedAt:at(-1)},{deadlineConflict:true}]) {
        assert.equal(row(change).status,'UNKNOWN');
    }
    const {rows,policy}=project([{...defect,statusCategory:'done'}]);
    const verified={...rows[0],verifiedCompletion:now-1,gaps:[]};
    assert.equal(classify(verified,policy,now).status,'COMPLETED');
    assert.equal(classify({...verified,verifiedCompletion:now+1},policy,now).status,'UNKNOWN');
});

test('missing dependencies and missing or stale ETAs retain uncertainty and known risks',()=>{
    const linked={requiresPart:true,partIds:['2']};
    for (const other of [[],[{...part,eta:null}],[{...part,eta:at(-1)}]]) {
        assert.equal(row(linked,other).status,'UNKNOWN');
        assert.equal(row({...linked,deadline:at(-1)},other).status,'OVERDUE');
        const minimum=row({...linked,repairDuration:35},other);
        assert.equal(minimum.status,'CRITICAL');
        assert.equal(minimum.minimumOverrun,3*hour);
        assert.equal(minimum.overrun,null);
    }
    const delayed=row(linked,[{...part,availability:'Delayed'}]);
    assert.match(delayed.actions.join(' '),/delivery/);
    assert.equal(delayed.margin,28*hour);
});

test('multiple independent defects retain distinct margins and a shared aircraft readiness',()=>{
    const {rows}=project([defect,{...defect,id:'4',key:'MGD-4',repairDuration:7,deadline:at(6)},flight]);
    assert.equal(rows.length,2);
    assert.deepEqual(rows.map(r=>r.status),['ON TRACK','CRITICAL']);
    assert.deepEqual(rows.map(r=>r.margin),[29*hour,-hour]);
    assert.deepEqual(rows.map(r=>r.flightMargin),[3*hour,3*hour]);
});

test('elapsed ETA invalidates both a direct dependency and a downstream forecast',()=>{
    const {rows,policy}=project([{...defect,partIds:['2'],requiresPart:true},
        {...defect,id:'4',key:'MGD-4',links:[{blocks:true,key:'MGD-1'}]},
        {...part,eta:new Date(now+1000).toISOString()},flight]);
    for (const r of rows) {
        const current=classify(r,policy,now+1001);
        assert.equal(current.status,'UNKNOWN');
        assert.equal(current.completion,null);
        assert.equal(current.flightMargin,null);
    }
    assert.equal(rows[1].parts[0].via,'MGD-1');
});

test('a shared clock never restarts repairs and stale data cannot be on track',()=>{
    const {rows,policy}=project([defect,{...flight,departure:new Date(now+1000).toISOString()}]);
    const result=classify(rows[0],policy,now+1001);
    assert.equal(result.remaining,32*hour-1001);
    assert.equal(result.completion,now+3*hour);
    assert.equal(result.flight,null);
    assert.equal(classify(rows[0],policy,now+policy.staleMs).status,'UNKNOWN');
});

test('only a visible verified demo can use a stored deadline, never replacing an invalid Jira value',async()=>{
    const marker=keyFor(0,'defect');
    const store={get:async k=>k===marker ? {id:'1',index:0,position:0,deadline:at(32)}:null};
    for (const deadline of [null,'bad',at(28),at(32)]) {
        const records=[{...defect,deadline,labels:[marker]}];
        await enrich(records,store);
        const result=project(records).rows[0];
        assert.equal(result.source,deadline==null?'Forge demo':'Jira');
        assert.equal(result.deadline,deadline==='bad'?null:Date.parse(deadline || at(32)));
        if (deadline===at(28) || deadline==='bad') assert.equal(result.status,'UNKNOWN');
    }
    assert.equal(row({deadline:null}).source,'Unavailable');
});

test('ungrouped defects remain in the data quality queue',()=>{
    const result=row({aircraftId:null});
    assert.equal(result.status,'UNKNOWN');
    assert.match(result.warnings.join(' '),/registration/);
});
