const projectKey = 'MGD';

const sections = [
    {
        type: 'Aircraft Defect', title: 'Aircraft Defects',
        columns: [
            { label: 'Defect summary', key: 'summary' },
            { label: 'Repair Duration (Hours)', key: 'repairDuration' },
        ],
    },
    {
        type: 'Spare Part', title: 'Spare Parts',
        columns: [
            { label: 'Part Name', key: 'partName' },
            { label: 'Spare Part ETA', key: 'eta' },
        ],
    },
    {
        type: 'Upcoming Flight', title: 'Upcoming Flights',
        columns: [
            { label: 'Flight Number', key: 'flightNumber' },
            { label: 'Scheduled Departure', key: 'departure' },
        ],
    },
];

// Field IDs vary across sites and can even differ by work type within a project.
const requiredFields = [
    { key: 'aircraftId', name: 'Aircraft ID', expectedType: 'string' },
    { key: 'repairDuration', name: 'Repair Duration (Hours)', expectedType: 'number', workType: 'Aircraft Defect' },
    { key: 'partName', name: 'Part Name', expectedType: 'string', workType: 'Spare Part' },
    { key: 'eta', name: 'Spare Part ETA', expectedType: 'datetime', workType: 'Spare Part' },
    { key: 'flightNumber', name: 'Flight Number', expectedType: 'string', workType: 'Upcoming Flight' },
    { key: 'departure', name: 'Scheduled Departure', expectedType: 'datetime', workType: 'Upcoming Flight' },
];

// Optional fields are read only when the expected schema and the work type agree.
// Do not infer missing deadlines, part requirements or locations from summary text.
const optionalFields = [
    ['model','Aircraft Model','string'],
    ['deadline','Maintenance Deadline','datetime','Aircraft Defect'],
    ['engineerAt','Engineer Available From','datetime','Aircraft Defect'],
    ['hangarAt','Hangar Available From','datetime','Aircraft Defect'],
    ['reserve','Replacement Aircraft ID','string','Upcoming Flight'],
    ['startAfter','Earliest Repair Start','datetime','Aircraft Defect'],
    ['partReference','Required Spare Part','string','Aircraft Defect'],
    ['requiresPart','Requires Spare Part','string','Aircraft Defect'],
    ['availability','Availability Status','string','Spare Part'],
    ['origin','Origin','string','Upcoming Flight'],
    ['destination','Destination','string','Upcoming Flight'],
].map(([key,name,expectedType,workType]) => ({key,name,expectedType,workType,optional:true}));

const searchPath = '/rest/api/3/search/jql';
const jiraSchemaTypes = {
    'com.atlassian.jira.plugin.system.customfieldtypes:textfield': 'string',
    'com.atlassian.jira.plugin.system.customfieldtypes:float': 'number',
    'com.atlassian.jira.plugin.system.customfieldtypes:datetime': 'datetime',
};

async function readJira(requestJira, path, action, body) {
    const response = await requestJira(path, {
        method: body ? 'POST' : 'GET',
        headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
    });
    if (!response.ok) {
        const hint = [401, 403, 404].includes(response.status)
            ? ' Check that the development installation has Jira read access and that you can browse MGD.'
            : response.status === 429 ? ' Jira is rate limiting requests. Try again shortly.' : ' Try refreshing.';
        const error = new Error(`Could not ${action} (Jira HTTP ${response.status}).${hint}`);
        error.status = response.status;
        throw error;
    }
    const data = await response.json();
    if (data?.errorMessages?.length || data?.warningMessages?.length || Object.keys(data?.errors || {}).length) {
        throw new Error(`Could not ${action}: ${JSON.stringify(data.errorMessages?.length ? data.errorMessages : data.warningMessages || data.errors)}`);
    }
    if (path === searchPath && !Array.isArray(data?.issues)) throw new Error('Invalid Jira search response.');
    return data;
}

function findUnique(entries, name, kind) {
    const matches = entries.filter(entry => entry.name === name);
    if (matches.length !== 1) {
        const problem = matches.length ? 'is ambiguous' : 'is unavailable';
        throw Object.assign(new Error(`Jira ${kind} “${name}” ${problem}. Check the MGD configuration and your Jira access.`),
            { setupStage:kind === 'work type' ? 'types' : 'fields' });
    }
    return matches[0];
}

async function readAssociatedIds(read, project, workTypeId, type) {
    const action = `verify field associations for ${type} in ${project.key} (${project.style})`;
    const ids = new Set();
    let startAt = 0;
    for (;;) {
        const page = await read(
            `/rest/api/3/projects/fields?projectId=${project.id}&workTypeId=${workTypeId}&startAt=${startAt}&maxResults=50`,
            action,
        );
        const rows = page?.values;
        if (!Array.isArray(rows) || (page.startAt != null && page.startAt !== startAt)
            || rows.some(row => String(row?.projectId) !== String(project.id)
                || String(row?.workTypeId) !== workTypeId || typeof row?.fieldId !== 'string'
                || !row.fieldId || ids.has(row.fieldId))) {
            throw new Error(`Could not ${action}: Jira returned invalid association metadata.`);
        }
        rows.forEach(row => ids.add(row.fieldId));
        if (ids.size !== startAt + rows.length) {
            throw new Error(`Could not ${action}: Jira returned duplicate association rows.`);
        }
        startAt += rows.length;
        const hasTotal = Number.isInteger(page.total);
        if (page.isLast === true && hasTotal && startAt < page.total) {
            throw new Error(`Could not ${action}: Jira returned incomplete association metadata.`);
        }
        if (page.isLast === true || (hasTotal && startAt >= page.total)) return ids;
        if (!rows.length) throw new Error(`Could not ${action}: Jira returned incomplete association metadata.`);
    }
}

function checkFieldMetadata(data, fields, type, check) {
    return fields.filter(({ id, name, expectedType }) => {
        const actualName = data.names?.[id];
        const schema = data.schema?.[id];
        const actualType = schema?.type || jiraSchemaTypes[schema?.custom];
        const row = check?.fields.find(item=>item.id === id);
        if (actualType && actualType !== expectedType) {
            if (row) row.status = 'wrongType';
            throw Object.assign(new Error(`Verified Jira schema mismatch for “${name}” (${id}) on ${type}: Jira returned ${actualType}; expected ${expectedType}.`), {setupStage:'fields'});
        }
        if (actualName && actualName !== name) {
            if (row) row.status = 'unknown';
            throw Object.assign(new Error(`Jira field ${id} on ${type} has name “${actualName}”; expected “${name}”.`), {setupStage:'fields'});
        }
        if (row && actualType === expectedType) row.status = 'ready';
        return !actualName || !actualType;
    });
}

// Build the checklist from the same definitions used to read records. A field
// on one issue type says nothing about its association with another type.
function workspaceChecks() {
    return { project:false, types:sections.map(({type})=>({
        type, status:'pending',
        fields:[...requiredFields,optionalFields.find(field=>field.key === 'deadline')]
            .filter(field=>!field.workType || field.workType === type)
            .map(({name,key,expectedType,optional})=>({name,key,expectedType,optional:!!optional,status:'pending'})),
    })) };
}

async function verifyWorkTypeFields(read, project, workTypeId, type, catalog, warnings, check) {
    const ids = await readAssociatedIds(read, project, workTypeId, type);
    function resolveField(field) {
        const candidates = catalog.filter(item => item.name === field.name && /^customfield_\d+$/.test(item.id));
        // Jira can expose multiple catalog entries with the same display name.
        // Treat the ID as identity and exclude fields scoped to a different project.
        const associated = candidates.filter(item => ids.has(item.id)
            && (item.scope?.project?.id == null || String(item.scope.project.id) === String(project.id)));
        const matches = [...new Map(associated.map(item => [item.id, item])).values()];
        const row = check?.fields.find(item=>item.key === field.key);
        if (row && !matches.length) row.status = candidates.length ? 'association' : 'missing';
        if (field.optional && !matches.length) return [];
        if (!matches.length) {
            throw Object.assign(new Error(`Missing Jira field association on ${type}: ${field.name} (${candidates.map(item => item.id).join(', ') || 'missing or inaccessible'}).`), {setupStage:'fields'});
        }
        // Jira can expose a Yes/No or availability choice as a single-select
        // object. Validate its schema first, then read its display value only.
        const allowOption = ['requiresPart', 'availability'].includes(field.key);
        const compatible = matches.filter(item => {
            const kind = item.schema?.type || jiraSchemaTypes[item.schema?.custom];
            return !kind || kind === field.expectedType || (allowOption && kind === 'option');
        });
        if (row) {
            if (!compatible.length) row.status = 'wrongType';
            else if (compatible.length > 1) row.status = 'ambiguous';
            else {
                row.id = compatible[0].id;
                const schema = compatible[0].schema;
                row.status = (schema?.type || jiraSchemaTypes[schema?.custom]) === field.expectedType ? 'ready' : 'unknown';
            }
        }
        if (allowOption && compatible.length === 1 && compatible[0].schema?.type === 'option') {
            return { ...field, id:compatible[0].id, expectedType:'option', catalogType:'option' };
        }
        if (field.optional && (compatible.length !== 1 || (compatible[0].schema?.type || jiraSchemaTypes[compatible[0].schema?.custom]) !== field.expectedType)) {
            warnings.push(`Check ${field.name} on ${type}. Expected one ${field.expectedType} field.`);
            return [];
        }
        // Part names are display-only. Never choose a write target based on issue
        // contents, and never apply this fallback to aircraft IDs or schedule inputs.
        if (field.key === 'partName' && compatible.length > 1) {
            const names = compatible.map(item => item.id).join(', ');
            warnings.push(`Spare Part has multiple Part Name fields (${names}). Only unambiguous values are shown. Review the Spare Part layout in MGD settings.`);
            return compatible.map(item => ({ ...field, id: item.id, catalogType: item.schema?.type || jiraSchemaTypes[item.schema?.custom], readOnlyCandidate: true }));
        }
        const { id, schema } = findUnique(compatible.length ? compatible : matches, field.name, 'field');
        checkFieldMetadata({ schema: { [id]: schema } }, [{ ...field, id }], type);
        return { ...field, id, catalogType: schema?.type || jiraSchemaTypes[schema?.custom] };
    }
    // Visit all field definitions on a failed setup check, but never run the
    // Jira issue search with a partially validated set of required fields.
    let fieldError;
    const fields = [...requiredFields,...optionalFields].filter(field=>!field.workType || field.workType === type)
        .flatMap(field=>{
            try { return resolveField(field); }
            catch (error) {
                if (!check) throw error;
                fieldError ||= error;
                return [];
            }
        });
    if (fieldError) throw fieldError;

    // Expanded metadata is an extra check against the configured types. A complete
    // association response is sufficient when Jira omits names or schemas.
    const sample = await read(searchPath, `find a visible ${type} issue for field metadata`, {
        jql: `project = ${project.key} AND issuetype = ${workTypeId} ORDER BY key ASC`,
        fields: ['issuetype', ...fields.map(({ id }) => id)],
        expand: 'names,schema',
        maxResults: 1,
    });
    const unresolved = checkFieldMetadata(sample, fields, type, check);
    const issueId = sample.issues[0]?.id;
    if (!issueId || !unresolved.length) return fields;

    const query = new URLSearchParams({ fields: unresolved.map(({ id }) => id).join(','), expand: 'names,schema' });
    try {
        const data = await read(`/rest/api/3/issue/${encodeURIComponent(issueId)}?${query}`,
            `read field metadata on ${type} issue ${issueId}`);
        checkFieldMetadata(data, unresolved, type, check);
    } catch (error) {
        if (![401, 403, 404].includes(error.status)) throw error;
        warnings.push(`Optional metadata for ${type} was inaccessible (HTTP ${error.status}). Using field associations.`);
    }
    return fields;
}

async function inspectFleet(request, configure, checks) {
    const read = readJira.bind(null, request);
    const project = await read(`/rest/api/3/project/${projectKey}`, 'verify the MGD project').catch(error => {
        if (error.status === 404) error.setupStage = 'project';
        throw error;
    });
    if (project.key !== projectKey || !/^\d+$/.test(project.id)) {
        throw new Error('Jira did not return the expected MGD project.');
    }
    if (checks) checks.project = true;
    if (checks) for (const row of checks.types) row.status = 'unknown';
    const issueTypes = await read(`/rest/api/3/issuetype/project?projectId=${project.id}`, 'read MGD work types');
    if (!Array.isArray(issueTypes)) throw new Error('Invalid Jira work types.');
    // Only consult the caller-visible site catalogue for types absent from
    // MGD. An inaccessible catalogue cannot establish that a type is missing.
    if (checks) {
        const absent = checks.types.filter(row=>!issueTypes.some(item=>item.name === row.type));
        let siteTypes;
        if (absent.length) {
            try { siteTypes = await read('/rest/api/3/issuetype', 'check visible work types'); }
            catch { /* Project associations can still be checked independently. */ }
        }
        for (const row of checks.types) {
            const matches = issueTypes.filter(item=>item.name === row.type);
            if (!matches.length) {
                row.status = !Array.isArray(siteTypes) ? 'unknown' :
                    siteTypes.some(item=>item.name === row.type) ? 'association' : 'missing';
            } else if (matches.length !== 1) row.status = 'ambiguous';
            else row.status = /^\d+$/.test(matches[0].id) ? 'ready' : 'unknown';
        }
    }
    const sectionByType = new Map();
    let typeError;
    for (const section of sections) {
        try {
            const {id} = findUnique(issueTypes,section.type,'work type');
            if (!/^\d+$/.test(id)) throw new Error('Invalid Jira work type ID for '+section.type);
            if (sectionByType.has(String(id))) throw new Error('Duplicate Jira work type IDs.');
            sectionByType.set(String(id),section);
            if (checks) checks.types.find(row=>row.type === section.type).id = String(id);
        } catch (error) {
            if (!checks) throw error;
            typeError ||= error;
            for (const row of checks.types) {
                if (row.type === section.type && row.status === 'ready') row.status = 'unknown';
            }
        }
    }
    if (!sectionByType.size) throw typeError;
    for (const row of checks?.types || []) {
        if (row.status === 'ready') for (const field of row.fields) field.status = 'unknown';
    }
    const catalog = await read('/rest/api/3/field', 'discover Jira fields');
    if (!Array.isArray(catalog)) throw new Error('Invalid Jira field catalog.');
    const warnings = [];
    // Wait for sibling checks before returning a partial checklist. Do not
    // search for records if any required mapping failed validation.
    const results = await Promise.allSettled([...sectionByType].map(async ([id,section])=>{
        const check = checks?.types.find(row=>row.type === section.type);
        const fields = await verifyWorkTypeFields(read,project,id,section.type,catalog,warnings,check);
        return {id,type:section.type,fields};
    }));
    const failure = results.find(result=>result.status === 'rejected');
    if (typeError || failure) {
        const error = typeError || failure.reason;
        if (checks && error.setupStage) error.partialMappings = true;
        throw error;
    }
    const mapping = results.map(result=>result.value);
    if (configure) await configure(mapping, warnings);
    const byId = new Map(mapping.map(entry => [entry.id, entry]));
    // Search the whole project to distinguish a visible but unrelated backlog from no visible issues.
    const jql = 'project = MGD ORDER BY key ASC';
    const fields = ['summary', 'issuetype', 'status', 'issuelinks', 'labels', 'assignee', 'resolutiondate', 'updated',
        ...new Set(mapping.flatMap(entry => entry.fields.map(field => field.id)))];
    const otherTypes = new Set();
    const issues = new Map();
    const records = new Map();
    const seenTokens = new Set();
    let nextPageToken;

    do {
        const page = await read(searchPath, 'load MGD issues', {
            jql, fields, maxResults: 100, nextPageToken,
        });
        for (const issue of page.issues) {
            const values = issue.fields ?? {};
            const typeId = String(values.issuetype?.id);
            if (!issue.id || !/^MGD-\d+$/.test(issue.key) || !/^\d+$/.test(typeId)) throw new Error('Invalid Jira issue identity or work type.');
            issues.set(issue.id, issue);
            const section = byId.get(typeId);
            if (!section) {
                if (!values.issuetype.name || sections.some(item => item.type === values.issuetype.name)) {
                    throw new Error(`Unexpected work type ID ${typeId} on ${issue.key}.`);
                }
                otherTypes.add(values.issuetype.name);
                continue;
            }
            const customValues = Object.fromEntries(section.fields
                .filter(field => !field.readOnlyCandidate)
                .map(({ key, id, expectedType }) => {
                    const raw = values[id];
                    const value = expectedType === 'option' ? raw?.value : raw;
                    if (['string','option'].includes(expectedType) && value != null && typeof value !== 'string') {
                        throw new Error(`Invalid Jira value for ${id} on ${issue.key}. Check its field type.`);
                    }
                    return [key, value];
                }));
            const alternatives = section.fields.filter(field => field.readOnlyCandidate);
            if (alternatives.length) {
                const names = new Set(alternatives.map(field => values[field.id])
                    .filter(value => typeof value === 'string' && value.trim())
                    .map(value => value.trim()));
                if (names.size === 1) customValues.partName = [...names][0];
                if (names.size > 1) customValues.partNameConflict = true;
            }
            if (typeof customValues.requiresPart === 'string') {
                const value = customValues.requiresPart.trim().toLowerCase();
                customValues.requiresPart = value === 'no' ? false : value === 'yes' ? true : null;
            }
            records.set(issue.id, {
                labels: values.labels || [],
                engineer: values.assignee?.displayName,
                resolvedAt: values.resolutiondate,
                id: issue.id,
                key: issue.key,
                type: section.type,
                summary: values.summary,
                status: values.status?.name,
                ...customValues,
                aircraftId: normalizeId(customValues.aircraftId),
                statusCategory: values.status?.statusCategory?.key,
                links: values.issuelinks?.map(link => ({
                    key: (link.inwardIssue || link.outwardIssue)?.key,
                    blocks: Boolean(link.inwardIssue && link.type?.name === 'Blocks'),
                    relationship: link.inwardIssue ? link.type?.inward : link.type?.outward,
                })),
            });
        }
        // Jira date-time values are carried through as strings, including the original offset.
        nextPageToken = page.isLast ? undefined : page.nextPageToken;
        if ((page.isLast != null && typeof page.isLast !== 'boolean')
            || (page.isLast === true && page.nextPageToken)
            || (page.isLast === false && !nextPageToken) || (nextPageToken && typeof nextPageToken !== 'string')) {
            throw new Error('Incomplete Jira search pagination.');
        }
        if (nextPageToken) {
            if (seenTokens.has(nextPageToken)) throw new Error('Jira returned a repeated page token. Try refreshing.');
            seenTokens.add(nextPageToken);
        }
    } while (nextPageToken);

    const unavailable = mapping.flatMap(entry => optionalFields
        .filter(field => (!field.workType || field.workType === entry.type) &&
            !entry.fields.some(mapped => mapped.key === field.key))
        .map(field => entry.type + ' · ' + field.name));
    return { unavailable, warnings, records: [...records.values()], mapping, issues: [...issues.values()], otherTypes: [...otherTypes] };
}

function normalizeId(value) {
    const id = typeof value === 'string' && value.trim().toUpperCase();
    return id && /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(id) && !['UNKNOWN', 'NONE', 'NULL', 'TBD', 'NA'].includes(id) ? id : null;
}

// A shared aircraft does not establish a dependency. Keep explicit links separate
// from candidate parts and leave scheduling estimates unknown until planning rules exist.
function groupAircraft(records) {
    const aircraft = new Map();
    for (const record of records) {
        const aircraftId = normalizeId(record.aircraftId);
        if (!aircraftId) continue;
        if (!aircraft.has(aircraftId)) aircraft.set(aircraftId, {
            aircraftId, defects: [], parts: [], flights: [],
        });
        const group = aircraft.get(aircraftId);
        if (record.type === 'Aircraft Defect') group.defects.push({
            ...record, active: ['new','indeterminate','done'].includes(record.statusCategory) ? record.statusCategory !== 'done' : null,
            estimatedCompletion: null,
        });
        if (record.type === 'Spare Part') group.parts.push({
            ...record, expectedAt: record.eta ?? null, availableAt: null,
        });
        if (record.type === 'Upcoming Flight') group.flights.push({ ...record, bufferMinutes: null });
    }
    for (const group of aircraft.values()) {
        group.activeDefects = group.defects.filter(defect => defect.active);
        for (const defect of group.defects) {
            const keys = (defect.links || []).filter(link => link.blocks || link.relationship === 'is blocked by').map(link => link.key);
            // Match the conflict engine's key comparison without modifying the
            // Jira value or looking outside this aircraft's visible parts.
            const reference = defect.partReference?.trim().toUpperCase();
            defect.requiredParts = group.parts.filter(part => keys.includes(part.key) ||
                defect.partIds?.includes(part.id) || (reference && reference === part.key));
        }
    }
    return aircraft;
}

module.exports = { workspaceChecks, inspectFleet, groupAircraft, sections, normalizeId };
