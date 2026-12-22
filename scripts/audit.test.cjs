const test = require('node:test');
const assert = require('node:assert/strict');
const { service } = require('../src/service');
const { preview, keyFor, prefix } = require('../src/demo');
const { sections, groupAircraft } = require('../static/hello-world/src/fleet');

// Use independent Jira field names and schemas. No Forge credentials or network
// are needed. The fixture represents what Jira returns after a demo load.
const fields = [
    ['Aircraft ID','aircraftId','string'], ['Aircraft Model','model','string'],
    ['Repair Duration (Hours)','repairDuration','number'], ['Maintenance Deadline','deadline','datetime'],
    ['Earliest Repair Start','startAfter','datetime'], ['Required Spare Part','partReference','string'],
    ['Requires Spare Part','requiresPart','option'], ['Part Name','partName','string'],
    ['Spare Part ETA','eta','datetime'], ['Availability Status','availability','option'],
    ['Flight Number','flightNumber','string'], ['Scheduled Departure','departure','datetime'],
    ['Origin','origin','string'], ['Destination','destination','string'],
].map(([name,key,type],i) => ({ name,key,id:'customfield_'+(10100+i),schema:{type} }));
const associations = {1:[0,1,2,3,4,5,6],2:[0,1,7,8,9],3:[0,1,10,11,12,13]};

function fixture(admin = true,allowPlans = false) {
    const now = Date.now();
    const receipts = new Map([[prefix+'-clock',now]]);
    const issues = preview(now).flatMap((rows,i) => rows.map((row,j) => {
        const id = String(i*3+j+1);
        const marker = keyFor(i,['defect','part','flight'][j]);
        receipts.set(marker,{id,index:i,position:j});
        const values = {summary:row.summary,labels:[prefix,marker],issuetype:{id:String(j+1)},
            status:{name:'Open',statusCategory:{key:'new'}}};
        for (const field of fields) if (row[field.key] != null) values[field.id] = row[field.key];
        return {id,key:'MGD-'+id,fields:values};
    }));
    const writes = [];
    const write = (...args) => { writes.push(args); throw new Error('Unexpected write'); };
    const request = async (path,options) => {
        const ok = data => ({ok:true,json:async () => data});
        const type = new URL(path,'https://example.invalid').searchParams.get('workTypeId');
        if (path.endsWith('/search/jql')) {
            const query = JSON.parse(options.body);
            if (query.expand) return ok({issues:[],isLast:true});
            assert.equal(query.jql,'project = MGD ORDER BY key ASC');
            for (const field of fields) assert.ok(query.fields.includes(field.id));
            // Force a page break inside an aircraft's records.
            if (!query.nextPageToken) return ok({issues:issues.slice(0,11),isLast:false,nextPageToken:'second'});
            assert.equal(query.nextPageToken,'second');
            return ok({issues:issues.slice(11),isLast:true});
        }
        if (options.method !== 'GET') return write(path);
        if (path.endsWith('/project/MGD')) return ok({key:'MGD',id:'1'});
        if (path.includes('/issuetype/project')) return ok(sections.map(({type},i) => ({name:type,id:String(i+1)})));
        if (path.endsWith('/field')) return ok(fields);
        if (type) return ok({isLast:true,values:associations[type].map(i =>
            ({projectId:'1',workTypeId:type,fieldId:fields[i].id}))});
        throw new Error(path);
    };
    const allowed = {havePermission:true};
    const backend = service({request,permissions:async () => ({BROWSE_PROJECTS:allowed,ADMINISTER_PROJECTS:{havePermission:admin}}),
        store:{transact(){
            const batch = new Map();
            return {set(k,v){batch.set(k,v);return this;},async execute(){
                if (!allowPlans) return write();
                batch.forEach((value,key)=>receipts.set(key,value));
            }};
        },get:async key => receipts.get(key),set:allowPlans ? async (key,value)=>receipts.set(key,value) : write,delete:write},create:write,update:write});
    return {backend,issues,writes,now,receipts};
}

test('two Jira pages yield 24 distinct demo records, all field mappings and eight correct joins',async () => {
    const {backend,issues} = fixture();
    const data = await backend.dashboard();
    assert.equal(data.visible,24);
    assert.deepEqual(data.records.map(row => row.id),issues.map(row => row.id));
    for (const entry of data.mapping) {
        assert.deepEqual(Object.fromEntries(entry.fields.map(f => [f.key,f.id])),
            Object.fromEntries(associations[entry.id].map(i => [fields[i].key,fields[i].id])));
    }
    assert.deepEqual(data.counts,{total:8,RED:2,AMBER:3,GREEN:3,UNKNOWN:0});
    for (let i=0;i<8;i++) {
        const report = data.evidence.find(row => row.aircraftId === 'VT-MG'+'ABCDEFGH'[i]);
        assert.equal(report.repairs[0].key,'MGD-'+(3*i+1));
        assert.deepEqual(report.repairs[0].parts.map(p => p.key),['MGD-'+(3*i+2)]);
        assert.equal(report.flight.key,'MGD-'+(3*i+3));
    }
});

test('scenario uses only reads and subsequent dashboard sees Jira edits, never overrides',async () => {
    const {backend,issues,writes,now} = fixture();
    const original = structuredClone(issues);
    const changes = [{key:'MGD-2',field:'eta',value:new Date(now).toISOString()},
        {key:'MGD-1',field:'repairDuration',value:1},
        {key:'MGD-1',field:'startAfter',value:new Date(now+3600000).toISOString()}];
    const result = await backend.scenario({aircraftId:'VT-MGA',changes});
    assert.equal(result.original.severity,'RED');
    assert.equal(result.simulated.severity,'GREEN');
    await assert.rejects(backend.scenario({aircraftId:'VT-MGA',changes:[{...changes[0],key:'MGD-5'}]}),/linked/);
    assert.deepEqual(issues,original);
    const risk = async () => (await backend.dashboard()).evidence.find(r => r.aircraftId==='VT-MGA').severity;
    assert.equal(await risk(),'RED');
    issues[1].fields.customfield_10108 = new Date(now+3*3600000).toISOString();
    assert.equal(await risk(),'AMBER');
    for (const eta of [null,'invalid','2026-02-30T10:00:00Z']) {
        issues[1].fields.customfield_10108 = eta;
        assert.equal(await risk(),'UNKNOWN');
    }
    assert.deepEqual(writes,[]);
});

test('partial visibility warns the administrator about missing receipts',async () => {
    const {backend,issues} = fixture();
    issues.pop();
    const data = await backend.dashboard();
    assert.equal(data.visible,23);
    assert.match(data.warnings.join(' '),/not visible: 1 of 24/);
    assert.doesNotMatch(data.warnings.join(' '),/MGD-24/);
    issues.length = 0;
    assert.match((await backend.dashboard()).warnings.join(' '),/not visible: 24 of 24/);
});

test('receipt warnings respect permissions and ignore unrelated issue counts',async () => {
    for (const admin of [false,true]) {
        const {backend,issues} = fixture(admin);
        assert.doesNotMatch((await backend.dashboard()).warnings.join(' '),/Recorded demo/);
        issues[23] = {...issues[23],id:'99',key:'MGD-99'};
        const data = await backend.dashboard();
        assert.equal(data.visible,24);
        assert.equal(data.warnings.some(message => message.includes('not visible: 1 of 24')),admin);
    }
});

test('explicit No on a demo defect retains the contradictory Jira evidence',async () => {
    const {backend,issues} = fixture();
    issues[15].fields.customfield_10106 = {value:'No'};
    const data = await backend.dashboard();
    const report = data.evidence.find(r => r.aircraftId==='VT-MGF');
    assert.equal(report.severity,'UNKNOWN');
    assert.equal(report.repairs[0].parts[0].key,'MGD-17');
    assert.ok(report.warnings.some(message => message.includes('Requires Spare Part is No')));
});

test('fleet and risk engine agree on normalized manual part references',async () => {
    const {backend,issues} = fixture();
    issues[0].fields.labels = [];
    issues[0].fields.customfield_10105 = ' mgd-2 ';
    const data = await backend.dashboard();
    const group = groupAircraft(data.records).get('VT-MGA');
    assert.equal(data.evidence.find(r => r.aircraftId==='VT-MGA').repairs[0].parts[0].key,'MGD-2');
    assert.deepEqual(group.defects[0].requiredParts.map(p => p.key),['MGD-2']);
    issues[0].fields.customfield_10105 = ' mgd-5 ';
    const changed = await backend.dashboard();
    assert.deepEqual(groupAircraft(changed.records).get('VT-MGA').defects[0].requiredParts,[]);
});

test('restricted dashboard, conflict and simulator never return inaccessible receipt IDs or keys',async()=>{
    const {backend,issues,receipts}=fixture(false);
    issues.splice(1,1);
    receipts.get(keyFor(0,'part')).id='hidden-id-94901';
    issues[0].fields.customfield_10105='MGD-94901';
    issues[0].fields.issuelinks=[{inwardIssue:{key:'MGD-94902'},type:{name:'Blocks'}}];
    const data=await backend.dashboard();
    const report=await backend.getConflict('VT-MGA');
    const scenario=await backend.scenario({aircraftId:'VT-MGA',changes:[]});
    assert.doesNotMatch(JSON.stringify([data,report,scenario]),/hidden-id-94901|MGD-9490[12]/);
    assert.deepEqual(data.records[0].partIds,[]);
    assert.match(report.warnings.join(' '),/missing or inaccessible/);
    assert.equal(report.readiness,null);
});

test('receipt joins require a visible matching part, type, slot and aircraft',async()=>{
    for (const invalid of ['marker','aircraft','type','position','none']) {
        const {backend,issues,receipts}=fixture(false);
        if (invalid==='marker') issues[1].fields.labels=[];
        if (invalid==='aircraft') issues[1].fields.customfield_10100='VT-MGB';
        if (invalid==='type') issues[1].fields.issuetype.id='3';
        if (invalid==='position') receipts.get(keyFor(0,'part')).position=0;
        const data=await backend.dashboard();
        assert.deepEqual(data.records[0].partIds,invalid==='none'?['2']:[]);
    }
});

test('private saved assumptions are isolated by account and rechecked after visibility changes',async()=>{
    const {backend,issues,writes} = fixture(false,true);
    const aircraftId = 'VT-MGA';
    const plans = [{name:'Part',changes:[{field:'eta',key:'MGD-2',value:new Date().toISOString()}]}];
    await backend.library({aircraftId,plans},'account-one');
    assert.deepEqual((await backend.library({aircraftId},'account-two')).plans,[]);
    assert.deepEqual((await backend.library({aircraftId},'account-one')).plans,plans);
    issues.splice(1,1);
    assert.deepEqual(await backend.library({aircraftId},'account-one'),{plans:[],skipped:1});
    assert.deepEqual(writes,[]);
});

test('request needs current evidence, independent administrator review and no Jira writes',async()=>{
    const {backend,issues,writes} = fixture(true,true);
    const aircraftId = 'VT-MGA';
    const {reviewId} = (await backend.getConflict(aircraftId)).resolution.options[0];
    const submit = {aircraftId,reviewId,operation:'submit'};
    const accept = {...submit,operation:'accept'};
    assert.equal((await backend.reviewAction(submit,'owner'))[0].state,'Pending');
    await assert.rejects(backend.reviewAction(accept,'owner'),/different/);
    assert.equal((await backend.reviewAction(accept,'reviewer'))[0].state,'Accepted for planning');
    issues[0].fields.summary = 'Changed repair';
    await assert.rejects(backend.reviewAction(submit,'owner'),/Evidence changed/);
    assert.deepEqual(writes,[]);
});

test('assistant reads only caller-visible synthetic records, simulates and lists without mutation',async()=>{
    const {answer} = require('../src/assistant');
    const {backend,writes} = fixture();
    const context = {accountId:'reader'};
    const input = {aircraftId:'VT-MGA',accountId:'spoofed',operation:'accept'};
    assert.ok((await answer(backend,'context',input,{})).error);
    const result = await answer(backend,'context',input,context);
    assert.equal(result.rows.length,1);
    assert.ok(result.rows[0].keys.includes('MGD-2'));
    assert.ok((await answer(backend,'context',{aircraftId:'MISSING'},context)).error);
    const forecast = await answer(backend,'simulate',{...input,partKey:'MGD-2',
        eta:new Date(Date.now()+3600000).toISOString()},context);
    assert.equal(forecast.hypothetical,true);
    assert.ok(forecast.projected.avoided>0);
    assert.deepEqual((await answer(backend,'plans',input,context)).alternatives,[]);
    assert.deepEqual(writes,[]);
});

test('synthetic assistant forecast reproduces both deadline and flight impacts with verified sources',async()=>{
    const {answer} = require('../src/assistant');
    const {backend,now,writes} = fixture();
    const site = async()=> 'https://example.atlassian.net';
    const actor = {accountId:'reader'};
    const input = {aircraftId:'VT-MGA',partKey:'MGD-2',eta:new Date(now+3*3600000).toISOString()};
    const context = await answer(backend,'context',input,actor,site);
    const row = context.rows[0];
    assert.equal(row.repairs[0].parts[0].key,input.partKey);
    assert.equal((row.repairs[0].completion-row.repairs[0].deadline)/60000,60);
    assert.ok(row.recommendations.length);
    assert.ok(context.sources.some(s=>s.url==='https://example.atlassian.net/browse/MGD-2'));
    const forecast = await answer(backend,'simulate',input,actor,site);
    const {before,after,resolved} = forecast.projected;
    assert.deepEqual([before.delay,after.delay,before.breaches,after.breaches,resolved],[120,0,1,0,1]);
    assert.equal(after.buffer,60);
    assert.equal(forecast.proposedRisk,'AMBER');
    assert.equal(forecast.originalDeadlines[0].breachMinutes,60);
    assert.equal(forecast.proposedDeadlines[0].breachMinutes,0);
    assert.deepEqual(writes,[]);
});

test('assistant omits unavailable links and never resolves sources for unauthorized requests',async()=>{
    const {answer} = require('../src/assistant');
    const {backend,issues} = fixture();
    const input = {aircraftId:'VT-MGA',baseUrl:'https://untrusted.invalid'};
    let reads=0;
    const site = async()=>{reads++;return 'https://example.atlassian.net';};
    assert.ok((await answer(backend,'context',input,{},site)).error);
    assert.equal(reads,0);
    issues.splice(1,1);
    const result = await answer(backend,'context',input,{accountId:'reader'},site);
    assert.ok(!result.sources.some(s=>s.key==='MGD-2'));
    assert.ok(!JSON.stringify(result).includes('untrusted.invalid'));
});

test('configured empty synthetic project seeds 24 issues with six fields and no duplicate writes',async()=>{
    const {seed} = require('../src/demo');
    const rows = new Map();
    const store = {get:async key=>rows.get(key),set:async(key,value)=>rows.set(key,value)};
    const mapping = [[0,2],[0,7,8],[0,10,11]].map((ids,i)=>({
        id:String(i+1),type:sections[i].type,canLabel:false,
        fields:ids.map(j=>({...fields[j],writable:true}))
    }));
    const issues = [];
    const create = async fields=>{
        const id = String(issues.length+1);
        const issue = {id,key:'MGD-'+id,fields};
        issues.push(issue);
        return issue;
    };
    const now = Date.now();
    const load = index=>seed({index,store,create,now,snapshot:{mapping,issues,records:[]}});
    for(let i=0;i<8;i++) assert.equal((await load(i)).created.length,3);
    for(let i=0;i<8;i++) assert.equal((await load(i)).skipped,3);
    assert.equal(issues.length,24);
    assert.equal(Date.parse(rows.get(keyFor(0,'defect')).deadline),now+8*3600000);
});

test('only project discovery 404s trigger setup, access errors and outages stay distinct', async () => {
    for (const status of [404, 403, 401, 503]) {
        const backend = service({permissions:async () => { throw Object.assign(new Error('Jira'), {status}); }});
        await assert.rejects(backend.dashboard(), error =>
            error.status === status && error.setupStage === (status === 404 ? 'project' : undefined));
    }
    const permissions = async () => ({BROWSE_PROJECTS:{havePermission:true}});
    const missing = async () => ({ok:false,status:404});
    await assert.rejects(service({permissions,request:missing}).dashboard(), {setupStage:'project'});
    const project = {ok:true,json:async () => ({id:'1',key:'MGD'})};
    const request = async path => path.endsWith('/MGD') ? project : missing();
    await assert.rejects(service({permissions,request}).dashboard(), error => error.status === 404 && !error.setupStage);
    const partial = async path => path.endsWith('/MGD') ? project : {ok:true,json:async () => []};
    await assert.rejects(service({permissions,request:partial}).dashboard(), {setupStage:'types'});
});

test('onboarding preview computes the synthetic ETA alternative without Jira or storage', () => {
    const sample = service({}).sampleWorkspace();
    assert.equal(sample.total,24);
    assert.equal(sample.fleet.length,8);
    const original = sample.fleet.find(row => row.aircraftId === 'VT-MGA');
    assert.deepEqual([original.delay,original.breach,sample.alternative.delay,sample.alternative.breach],[120,true,0,false]);
});

// Exercise ordinary Jira records through project discovery, field association,
// pagination and service validation. Replace every seeded row and clear KVS
// before the first read so no demo receipt can supply a deadline or part link.
function manualWorkspace() {
    const app = fixture(true,true);
    app.receipts.clear();
    const at = hours => new Date(app.now + hours*3600000).toISOString();
    const record = (number,type,summary,values) => ({
        id:String(number),key:'MGD-'+number,
        fields:{summary,issuetype:{id:type},status:{name:'Open',statusCategory:{key:'new'}},
            customfield_10100:'TEST-MG01',...values},
    });
    const part = record(721,'2','Hydraulic pump',{customfield_10107:'Hydraulic pump',customfield_10108:at(5)});
    const defect = record(734,'1','Pump leak',{customfield_10102:3,customfield_10103:at(10),
        issuelinks:[{type:{name:'Blocks',inward:'is blocked by'},inwardIssue:{key:part.key}}]});
    const flight = record(756,'3','TMG01',{customfield_10110:'TMG01',customfield_10111:at(7)});
    app.issues.splice(0,app.issues.length,part,defect,flight);
    return {...app,part,defect,flight,at};
}

test('manual Blocks link drives the planner, MEL margin, ranking and refreshed departure',async()=>{
    const {backend,flight,at,writes}=manualWorkspace();
    for (const [departure,expected] of [[7,60],[7.5,30]]) {
        flight.fields.customfield_10111=at(departure);
        const data=await backend.dashboard();
        const [r]=data.evidence;
        const [row]=data.deadlines.rows;
        assert.equal(data.records.some(item=>item.verifiedDemo),false);
        assert.equal(data.counts.total,1);
        assert.equal(r.aircraftId,'TEST-MG01');
        assert.deepEqual([r.repairs[0].start,r.readiness],[Date.parse(at(5)),Date.parse(at(8))]);
        assert.deepEqual([r.delayMinutes,r.bufferMinutes,r.bufferHours,r.severity],[expected,-expected,2,'RED']);
        assert.deepEqual([row.source,row.status,row.margin,row.flightMargin],['Jira','APPROACHING',7200000,-expected*60000]);
        const delay=data.timelines[0].events.find(event=>event.kind==='delay');
        assert.deepEqual([delay.at,delay.end],[Date.parse(at(departure)),r.readiness]);
        const [first,second]=r.resolution.options;
        assert.equal(first.title,'Escalate to maintenance control');
        assert.equal(second.title,'Expedite delivery · MGD-721');
        assert.equal(second.reduction,expected);
        assert.match(second.cause,/MGD-721 pending delivery/);
    }
    assert.deepEqual(writes,[]);
});

test('manual alternatives recalculate, save privately and require a separate reviewer',async()=>{
    const {backend,at,issues,writes}=manualWorkspace();
    const original=structuredClone(issues);
    const aircraftId='TEST-MG01';
    const changes=[{key:'MGD-721',field:'eta',value:at(3)}];
    const result=await backend.scenario({aircraftId,changes});
    assert.deepEqual(result.comparison.map(row=>[row.completion,row.delay,row.margin,row.status]),
        [[Date.parse(at(8)),60,120,'RED'],[Date.parse(at(6)),0,240,'AMBER']]);
    assert.equal(result.simulated.bufferMinutes,60);
    assert.equal(result.recommendations[0].latest,Date.parse(at(4)));
    const plans=[{name:'Earlier delivery',changes}];
    await backend.library({aircraftId,plans},'owner');
    assert.deepEqual((await backend.library({aircraftId},'owner')).plans,plans);
    assert.deepEqual((await backend.library({aircraftId},'other')).plans,[]);
    const option=(await backend.dashboard()).evidence[0].resolution.options[1];
    const input={aircraftId,reviewId:option.reviewId};
    await backend.reviewAction({...input,operation:'submit'},'owner');
    const accept={...input,operation:'accept'};
    await assert.rejects(backend.reviewAction(accept,'owner'),/different/);
    const [decision]=await backend.reviewAction(accept,'reviewer');
    assert.equal(decision.state,'Accepted for planning');
    assert.deepEqual(decision.history.map(event=>event.to),['Submitted','Approved']);
    assert.deepEqual(issues,original);
    assert.deepEqual(writes,[]);
});

test('manual incomplete inputs never invent an arrival, readiness or deadline',async()=>{
    const {backend,part,defect,at}=manualWorkspace();
    for(const eta of [null,'invalid','2026-02-30T13:00:00Z','2026-12-23T10:00']) {
        part.fields.customfield_10108=eta;
        const [r]=(await backend.dashboard()).evidence;
        assert.deepEqual([r.repairs[0].start,r.readiness,r.delayMinutes,r.severity],[null,null,null,'UNKNOWN']);
    }
    part.fields.customfield_10108=at(5);
    delete defect.fields.customfield_10103;
    const data=await backend.dashboard();
    const [deadline]=data.deadlines.rows;
    assert.deepEqual([deadline.status,deadline.margin,deadline.source],['UNKNOWN',null,'Unavailable']);
    assert.equal(data.evidence[0].delayMinutes,60);
    defect.fields.issuelinks=[];
    const [unlinked]=(await backend.dashboard()).evidence;
    assert.equal(unlinked.repairs[0].dependencyGap,true);
    assert.equal(unlinked.readiness,null);
    assert.equal(unlinked.repairs[0].parts.length,0);
});

test('shared manual registration groups parallel defects without duplicating the part',async()=>{
    const {backend,part,defect,issues,at}=manualWorkspace();
    const another=structuredClone(defect);
    another.key='MGD-809';
    another.id='809';
    another.fields.customfield_10100=' test-mg01 ';
    another.fields.customfield_10102=4;
    issues.push(another);
    part.fields.customfield_10108=at(8);
    const data=await backend.dashboard();
    const [r]=data.evidence;
    assert.equal(data.counts.total,1);
    assert.equal(r.repairs.length,2);
    assert.equal(data.deadlines.rows.length,2);
    assert.equal(data.records.filter(row=>row.type==='Spare Part').length,1);
    assert.deepEqual([r.readiness,r.delayMinutes,r.resolution.before.margin],[Date.parse(at(12)),300,-120]);
    assert.equal(r.resolution.options.filter(o=>o.title.startsWith('Expedite delivery')).length,1);
});

test('manual project without Browse Projects denies reads before any issue request',async()=>{
    const app=service({permissions:async()=>({BROWSE_PROJECTS:{havePermission:false}}),
        request:async()=>assert.fail('Unexpected Jira read')});
    await assert.rejects(app.dashboard(),{status:403});
    await assert.rejects(app.scenario({aircraftId:'TEST-MG01',changes:[]}),{status:403});
});

// Separate the Jira site catalog from the project's associations. Supplying
// metadata alone must never allow a search with a broken required mapping.
function wizardFixture({projectTypes=sections,siteTypes=sections,catalog=fields,links=associations,screen=fields}={}) {
    const types = rows=>rows.map(({type})=>({name:type,id:String(sections.findIndex(s=>s.type===type)+1)}));
    const ok = data=>({ok:true,json:async()=>data});
    const request = async (path,options)=>{
        const type = new URL(path,'https://example.invalid').searchParams.get('workTypeId');
        if (path.endsWith('/project/MGD')) return ok({key:'MGD',id:'1'});
        if (path.includes('/issuetype/project')) return ok(types(projectTypes));
        if (path.endsWith('/issuetype')) return siteTypes ? ok(types(siteTypes)) : {ok:false,status:403};
        if (path.endsWith('/field')) return ok(catalog);
        if (type) return ok({isLast:true,values:links[type].map(i=>({workTypeId:type,projectId:'1',fieldId:fields[i].id}))});
        if (path.endsWith('/search/jql') && options.method==='POST') return ok({isLast:true,issues:[]});
        throw new Error('Unexpected route '+path);
    };
    const allowed={havePermission:true};
    return service({request,permissions:async()=>({BROWSE_PROJECTS:allowed,CREATE_ISSUES:allowed}),
        store:{get:async()=>undefined},meta:async()=>({isLast:true,fields:screen.map(f=>({...f,fieldId:f.id}))})});
}

test('wizard distinguishes missing, unassociated and inaccessible work types',async()=>{
    for (const siteTypes of [sections.slice(0,2),null]) {
        const backend=wizardFixture({projectTypes:sections.slice(0,1),siteTypes});
        await assert.rejects(backend.dashboard(),error=>{
            assert.equal(error.checks.project,true);
            assert.deepEqual(error.checks.types.map(row=>row.status),
                siteTypes ? ['ready','association','missing'] : ['ready','unknown','unknown']);
            return error.setupStage==='types';
        });
    }
});

test('wizard reports all broken mappings together without treating missing evidence as ready',async()=>{
    const catalog=structuredClone(fields);
    catalog[2].schema.type='string';
    catalog[8].schema={};
    const backend=wizardFixture({screen:catalog,catalog:catalog.filter(f=>f.key!=='flightNumber'),links:{...associations,2:[7,8,9]}});
    await assert.rejects(backend.dashboard(),error=>{
        const [defect,part,flight]=error.checks.types;
        const status=(type,key)=>type.fields.find(field=>field.key===key).status;
        assert.equal(status(defect,'repairDuration'),'wrongType');
        assert.equal(status(part,'aircraftId'),'association');
        assert.equal(status(part,'eta'),'unknown');
        assert.equal(status(flight,'flightNumber'),'missing');
        assert.equal(status(flight,'departure'),'ready');
        assert.equal(flight.fields.find(field=>field.key==='departure').screen,'ready');
        return error.setupStage==='fields';
    });
});

test('wizard distinguishes Create availability and optional deadline from validated read mappings',async()=>{
    const result=await wizardFixture({catalog:fields.filter(f=>f.key!=='deadline'),
        screen:fields.filter(f=>f.key!=='departure')}).dashboard();
    const rows=result.checks.types.flatMap(row=>row.fields);
    assert.equal(rows.filter(row=>!row.optional && row.status==='ready').length,8);
    assert.equal(rows.find(row=>row.key==='deadline').status,'missing');
    assert.equal(rows.find(row=>row.key==='departure').screen,'absent');
    assert.equal(rows.find(row=>row.key==='eta').screen,'ready');
    const readOnly=await fixture(false).backend.dashboard();
    assert.equal(readOnly.checks.types[0].fields[0].screen,'unknown');
});
