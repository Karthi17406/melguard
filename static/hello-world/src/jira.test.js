import { requestJira } from '@forge/bridge';
import { groupAircraft, loadFleet } from './jira';

import { inspectFleet } from './fleet';

const loadDashboard = () => inspectFleet(requestJira);

jest.mock('@forge/bridge', () => ({ requestJira: jest.fn() }));

const workTypes = [
    { id: '10', name: 'Aircraft Defect' },
    { id: '11', name: 'Spare Part' },
    { id: '12', name: 'Upcoming Flight' },
];

const fields = [
    { fieldId: 'customfield_10042', name: 'Aircraft ID', schema: { type: 'string' } },
    { fieldId: 'customfield_10043', name: 'Repair Duration (Hours)', schema: { type: 'number' } },
    { fieldId: 'customfield_10044', name: 'Part Name', schema: { type: 'string' } },
    { fieldId: 'customfield_10045', name: 'Spare Part ETA', schema: { type: 'datetime' } },
    { fieldId: 'customfield_10047', name: 'Flight Number', schema: { type: 'string' } },
    { fieldId: 'customfield_10046', name: 'Scheduled Departure', schema: { type: 'datetime' } },
    { fieldId: 'customfield_20044', name: 'Part Name', schema: { type: 'string' } },
    { fieldId: 'customfield_30044', name: 'Part Name', schema: { type: 'number' } },
    { fieldId: 'customfield_40044', name: 'Part Name', scope: { project: { id: '99' } } },
];

const timestamp = '2026-12-13T18:30:00.000+0530';

function setJiraResponses({ spareFields = [0, 2, 3], flightFields = [0, 4, 5], defectFields = [0, 1],
    spareMetadataDenied = false, noSpareIssues = false, splitPartMetadata = false,
    partSchema = fields[2].schema, defectMetadataEmpty = false, associationDenied = false,
    search, malformedAssociations = false } = {}) {
    const associated = { '10': defectFields, '11': spareFields, '12': flightFields };
    const defect = { id: '101', key: 'MGD-1', fields: {
        issuetype: { id: '10' }, customfield_10042: ' VT-ABC ', customfield_10043: 0,
    } };
    const part = { id: '102', key: 'MGD-2', fields: {
        issuetype: { id: '11' }, customfield_10044: 'Fuel pump', customfield_10045: timestamp,
    } };
    const ok = data => ({ ok: true, status: 200, json: async () => data });

    requestJira.mockImplementation(async (path, options) => {
        const { pathname, searchParams } = new URL(path, 'https://jira.example');
        if (pathname.endsWith('/field')) return ok(fields.map(field => ({ ...field, id: field.fieldId })));
        if (pathname.endsWith('/project/MGD')) return ok({ key: 'MGD', id: '7', style: 'next-gen' });
        if (pathname.endsWith('/issuetype/project')) return ok(workTypes);
        if (pathname.endsWith('/projects/fields')) {
            expect(searchParams.get('projectId')).toBe('7');
            const workTypeId = searchParams.get('workTypeId');
            const startAt = Number(searchParams.get('startAt'));
            if (workTypeId === '10') {
                if (associationDenied) return { ok: false, status: 403 };
                if (malformedAssociations) return ok({ isLast: true });
            }
            const ids = associated[workTypeId].map(index => fields[index].fieldId);
            if (workTypeId === '10' && defectMetadataEmpty) {
                ids.push(...Array.from({ length: 15 }, (_, index) => `customfield_${10000 + index}`));
            }
            return ok({ total: ids.length, values: ids.slice(startAt, startAt + 1).map(fieldId => ({
                projectId: 7, workTypeId: Number(workTypeId), fieldId,
            })) });
        }
        expect(pathname).not.toContain('/createmeta/');
        if (pathname.includes('/issue/')) {
            const typeId = pathname.split('/').pop();
            const entries = associated[typeId].map(index => fields[index]);
            expect(searchParams.get('expand')).toBe('names,schema');
            if (spareMetadataDenied && typeId === '11') return { ok: false, status: 403 };
            return ok({
                names: Object.fromEntries(entries.map(field => [field.fieldId, field.name])),
                schema: Object.fromEntries(entries
                    .filter(field => !splitPartMetadata || field !== fields[2])
                    .map(field => [field.fieldId, field.schema])),
            });
        }
        expect(pathname).toBe('/rest/api/3/search/jql');
        const query = JSON.parse(options.body);
        const typeId = query.jql.match(/issuetype = (\d+)/)?.[1];
        if (typeId) {
            expect(query.expand).toBe('names,schema');
            if (typeId === '10' && defectMetadataEmpty) {
                return ok({ issues: [], names: {}, schema: {} });
            }
            const entries = associated[typeId].map(index => fields[index]);
            const expanded = typeId === '11' && (splitPartMetadata || noSpareIssues);
            return ok({
                issues: typeId === '11' && noSpareIssues ? [] : [{ id: typeId }],
                ...(expanded && {
                    names: Object.fromEntries(entries
                        .filter(field => !splitPartMetadata || field !== fields[2])
                        .map(field => [field.fieldId, field.name])),
                    schema: Object.fromEntries(entries.map(field =>
                        [field.fieldId, field === fields[2] ? partSchema : field.schema])),
                }),
            });
        }

        expect(query.jql).toContain('project = MGD ORDER BY key ASC');
        if (search) return ok(search);
        if (query.nextPageToken === 'second') return ok({ issues: [part], isLast: true });
        return ok({ issues: [...(defectMetadataEmpty ? [] : [defect]), ...(noSpareIssues ? [] : [part])],
            nextPageToken: noSpareIssues ? undefined : 'second' });
    });
}

beforeEach(() => requestJira.mockReset());

test('discovers team-managed fields by association and preserves paginated records', async () => {
    setJiraResponses();
    const records = await loadFleet();
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({ aircraftId: 'VT-ABC', repairDuration: 0 });
    expect(records[1]).toMatchObject({ partName: 'Fuel pump', eta: timestamp });
    expect(requestJira.mock.calls.some(([path]) => path === '/rest/api/3/field')).toBe(true);
});

test('reports Part Name associated with the wrong work type', async () => {
    setJiraResponses({ spareFields: [0, 3], defectFields: [0, 1, 2] });
    await expect(loadFleet()).rejects.toThrow(/Missing Jira field association on Spare Part.*Part Name/);
});

test('checks the Aircraft ID association on Upcoming Flight', async () => {
    setJiraResponses({ flightFields: [4, 5] });
    await expect(loadFleet()).rejects.toThrow(/Missing Jira field association on Upcoming Flight.*Aircraft ID/);
});

test('reports a missing Part Name association when no work type exposes the field', async () => {
    setJiraResponses({ spareFields: [0, 3] });
    await expect(loadFleet()).rejects.toThrow(/Missing Jira field association on Spare Part.*Part Name.*customfield_10044/);
});

test('uses expanded search metadata for a work type with no visible issues', async () => {
    setJiraResponses({ noSpareIssues: true });
    await expect(loadFleet()).resolves.toHaveLength(1);
});

test('combines the Part Name from issue detail with the schema from enhanced search', async () => {
    setJiraResponses({ splitPartMetadata: true });
    await expect(loadFleet()).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ partName: 'Fuel pump' })]));
});

test('recognizes a Jira text field schema identified by its explicit custom type key', async () => {
    setJiraResponses({ splitPartMetadata: true, partSchema: {
        custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield',
    } });
    await expect(loadFleet()).resolves.toHaveLength(2);
});

test('uses the configured type when issue metadata omits the Part Name schema', async () => {
    setJiraResponses({ splitPartMetadata: true, partSchema: null });
    await expect(loadFleet()).resolves.toHaveLength(2);
});

test('uses the configured mapping after an optional issue-detail access denial', async () => {
    setJiraResponses({ spareMetadataDenied: true });
    await expect(loadFleet()).resolves.toHaveLength(2);
});

test('rejects an independently verified schema mismatch', async () => {
    setJiraResponses({ splitPartMetadata: true, partSchema: { type: 'number' } });
    await expect(loadFleet()).rejects.toThrow(/Verified Jira schema mismatch.*Part Name.*Jira returned number; expected string/);
});

test('accepts HTTP 200 with no Aircraft Defect issues, names, or types when associations are confirmed', async () => {
    setJiraResponses({ defectMetadataEmpty: true });
    await expect(loadFleet()).resolves.toEqual([expect.objectContaining({ key: 'MGD-2', partName: 'Fuel pump' })]);
});

test('reports an unverified association on HTTP 403 separately from a missing field', async () => {
    setJiraResponses({ associationDenied: true });
    await expect(loadFleet()).rejects.toThrow(/Could not verify field associations for Aircraft Defect.*HTTP 403/);
});

test('does not treat malformed association metadata as a confirmed absence', async () => {
    setJiraResponses({ malformedAssociations: true });
    await expect(loadFleet()).rejects.toThrow(/Could not verify field associations for Aircraft Defect.*invalid association metadata/);
});

test('uses discovered IDs and separates other work types from an empty project', async () => {
    const original = fields[0].fieldId;
    try {
        fields[0].fieldId = 'customfield_88888';
        setJiraResponses({ search: { issues: [
            { id: '1', key: 'MGD-1', fields: { issuetype: workTypes[2], customfield_88888: ' vt-ghi ' } },
            { id: '2', key: 'MGD-2', fields: { issuetype: { id: '99', name: 'Task' } } },
        ] } });
        const result = await loadDashboard();
        expect(result.records).toMatchObject([{ type: 'Upcoming Flight', aircraftId: 'VT-GHI' }]);
        expect(result.otherTypes).toEqual(['Task']);
    } finally {
        fields[0].fieldId = original;
    }
});

test('counts distinct valid aircraft and uses explicit links only', () => {
    const groups = groupAircraft([
        { aircraftId: 'VT-ABC', type: 'Aircraft Defect', statusCategory: 'new', links: [{ relationship: 'is blocked by', key: 'MGD-2' }] },
        { aircraftId: ' vt-abc ', type: 'Spare Part', key: 'MGD-2' },
        { aircraftId: 'VT-ABC', type: 'Spare Part', key: 'MGD-3' },
        {}, { aircraftId: ' ' }, { aircraftId: 'N/A' },
    ]);
    expect(groups.size).toBe(1);
    expect(groups.get('VT-ABC').activeDefects[0].requiredParts).toMatchObject([{ key: 'MGD-2', availableAt: null }]);
});

test('empty project', async () => {
    setJiraResponses({ search: { issues: [] } });
    await expect(loadFleet()).resolves.toEqual([]);
});

test.each([{ values: [] }, { issues: [], isLast: false }, { issues: [{}] }])('rejects broken search %j', async search => {
    setJiraResponses({ search });
    await expect(loadFleet()).rejects.toThrow();
});

test('filters incompatible Part Name fields and fields scoped to another project', async () => {
    setJiraResponses({ spareFields: [0, 3, 7, 8, 2] });
    const result = await loadDashboard();
    expect(result.warnings).toEqual([]);
    expect(result.records[1].partName).toBe('Fuel pump');
});

test('duplicate text fields keep the fleet visible without choosing a write target', async () => {
    const issues = [['', 'Pump'], ['Pump', ' Pump '], ['Pump', 'Lamp'], [null, null]].map(([a,b], i) => ({
        id: String(i+1), key: 'MGD-' + (i+1), fields: {
            issuetype: workTypes[1], customfield_10044: a, customfield_20044: b,
        },
    }));
    setJiraResponses({ spareFields: [0, 6, 3, 2], search: { issues } });
    const result = await loadDashboard();
    expect(result.warnings[0]).toMatch(/multiple Part Name fields.*10044.*20044/);
    expect(result.mapping[1].fields.filter(field => field.readOnlyCandidate)).toHaveLength(2);
    expect(result.records.map(row => row.partName)).toEqual(['Pump', 'Pump', undefined, undefined]);
    expect(result.records[2].partNameConflict).toBe(true);
    expect(result.records[3].partNameConflict).toBeUndefined();
});

test('manual Jira single-select fields, deadline, engineer and explicit part reference survive discovery', async () => {
    const offset = fields.length;
    fields.push(
        { fieldId:'customfield_9001', name:'Availability Status', schema:{type:'option'} },
        { fieldId:'customfield_9002', name:'Requires Spare Part', schema:{type:'option'} },
        { fieldId:'customfield_9003', name:'Maintenance Deadline', schema:{type:'datetime'} },
        { fieldId:'customfield_9004', name:'Required Spare Part', schema:{type:'string'} },
    );
    try {
        setJiraResponses({ spareFields:[0,2,3,offset],defectFields:[0,1,offset+1,offset+2,offset+3],search:{issues:[
            {id:'1',key:'MGD-1',fields:{issuetype:workTypes[0],assignee:{displayName:'Casey'},
                customfield_10042:'VT-XYZ',customfield_9002:{value:'Yes'},customfield_9003:timestamp,
                customfield_9004:'MGD-2',status:{statusCategory:{key:'new'}}}},
            {id:'2',key:'MGD-2',fields:{issuetype:workTypes[1],customfield_10042:'VT-XYZ',customfield_9001:{value:'Delayed'}}},
        ]}});
        const {records} = await loadDashboard();
        expect(records[0]).toMatchObject({requiresPart:true,deadline:timestamp,engineer:'Casey'});
        expect(groupAircraft(records).get('VT-XYZ').activeDefects[0].requiredParts[0]).toMatchObject({key:'MGD-2',availability:'Delayed'});
    } finally {
        fields.splice(offset);
    }
});

test('associated deadline with only a Jira custom datetime schema remains usable',async()=>{
    const index = fields.push({fieldId:'customfield_552',name:'Maintenance Deadline',
        schema:{custom:'com.atlassian.jira.plugin.system.customfieldtypes:datetime'}})-1;
    try {
        setJiraResponses({defectFields:[0,1,index]});
        expect((await loadDashboard()).mapping[0].fields).toContainEqual(expect.objectContaining({key:'deadline',id:'customfield_552'}));
    } finally { fields.pop(); }
});
