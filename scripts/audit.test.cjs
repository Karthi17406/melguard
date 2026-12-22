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
