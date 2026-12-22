const {privateHistory,digest} = require('./history');
const {attachReviewIds,review,historicalReviews} = require('./review');
const { workspaceChecks, inspectFleet, groupAircraft, normalizeId } = require('../static/hello-world/src/fleet');
const { deadlines } = require('./deadlines');
const { assess } = require('./conflict');
const { seed, preview, enrich, prefix, demoVisibility } = require('./demo');

const { resolve } = require('./resolution');
const { comparePlans, validatePlans } = require('./scenarios');
const { validate } = require('./simulation');
const { timeline } = require('./timeline');
const { renew, renewalStatus, previewRenewal } = require('./renewal');

const mappingKey = 'MGD-part-name-v1';

// Associations describe where a field applies. Create metadata narrows that list
// to fields the caller can actually set on this work type's Jira Create screen.
async function creationFields(fetchPage) {
    const fields = new Map();
    for (;;) {
        const page = await fetchPage(fields.size);
        const entries = page.fields ?? page.values;
        if (!Array.isArray(entries) || (page.startAt != null && page.startAt !== fields.size)) throw new Error('Invalid Jira create metadata.');
        for (const item of entries) {
            const key = item.fieldId || item.key;
            if (!key || fields.has(key)) throw new Error('Duplicate or missing Jira create field ID.');
            fields.set(key, item);
        }
        if (Number.isInteger(page.total) ? fields.size >= page.total : page.isLast === true) return fields;
        if (!entries.length) throw new Error('Incomplete Jira create metadata.');
    }
}

function configure(mapping, metadata, saved, warnings) {
    const blockers = [];
    const spare = mapping.find(entry => entry.type === 'Spare Part');
    const candidates = spare.fields.filter(field => field.key === 'partName');
    const options = candidates.filter(field => {
        const item = metadata.get(spare.id)?.get(field.id);
        return item?.name === field.name && (item.schema?.type || field.catalogType) === 'string' &&
            (!item.operations || item.operations.includes('set'));
    }).map(field => field.id);
    if (candidates.length > 1) {
        // A project administrator's saved choice must remain stable for read-only
        // viewers. Jira Create metadata is user-specific and cannot override it.
        const validated = candidates.find(field => field.id === saved &&
            (field.catalogType === 'string' || options.includes(field.id)));
        const chosen = saved ? validated?.id : options.length === 1 ? options[0] : null;
        if (chosen) {
            spare.fields = spare.fields.filter(field => field.key !== 'partName' || field.id === chosen);
            spare.fields.find(field => field.id === chosen).readOnlyCandidate = false;
            const i = warnings.findIndex(text => text.startsWith('Spare Part has multiple Part Name'));
            if (i >= 0) warnings.splice(i,1);
            if (metadata.has(spare.id) && !options.includes(chosen)) {
                blockers.push('Saved Part Name ' + chosen + ' is unavailable for creation. Review the Spare Part Create screen or save a new mapping.');
            }
        } else if (saved) {
            blockers.push('The saved Part Name field no longer matches MGD. Verify and save a current field ID.');
        } else if (metadata.has(spare.id)) blockers.push(options.length ? 'Select the intended Part Name field and save the mapping.' :
            'Expose a short-text Part Name on the MGD Spare Part Create screen.');
    }
    if (candidates.length === 1 && saved && candidates[0].id !== saved) {
        blockers.push('Saved Part Name mapping changed. Confirm the replacement field before loading demo data.');
        warnings.push('Part Name mapping changed. Review the current field ID in Overview.');
    }
    for (const entry of mapping) {
        const fields = metadata.get(entry.id);
        if (!fields) continue;
        const supplied = new Set(['summary','labels','project','issuetype']);
        const labels = fields.get('labels');
        entry.canLabel = Boolean(labels && (!labels.operations || labels.operations.includes('set')));
        for (const field of entry.fields) {
            const item = fields.get(field.id);
            field.writable = Boolean(!field.readOnlyCandidate && item && item.name === field.name &&
                (item.schema?.type || field.catalogType) === field.expectedType && (!item.operations || item.operations.includes('set')));
            if (!field.writable && !field.optional && !field.readOnlyCandidate) {
                blockers.push(entry.type + ' · Check Create screen and type for ' + field.name + ' (' + field.id + ').');
            }
            if (field.writable && (!field.optional || ['model','origin','destination','deadline'].includes(field.key))) supplied.add(field.id);
        }
        for (const [id,item] of fields) {
            if (item.required && !item.hasDefaultValue && !supplied.has(id)) blockers.push(entry.type + ' · Set a default for required ' + item.name + ' (' + id + ').');
        }
    }
    return { options, review: Boolean(saved && !options.includes(saved)), selected: spare.fields.find(field => field.key === 'partName' && !field.readOnlyCandidate)?.id, blockers };
}

function service({ request, permissions, meta, store, create, read, update, bufferHours = 2 }) {
    // Rebuild the fixture for each invocation. The browser can supply a clock
    // and proposed changes but never a Jira snapshot or a storage key.
    function syntheticRecords(now) {
        const types = ['Aircraft Defect', 'Spare Part', 'Upcoming Flight'];
        return preview(now).flatMap((rows, index) => rows.map((row, position) => {
            const id = String(index * 3 + position + 1);
            return { ...row, id, key:'SAMPLE-' + id, type:types[position], status:'Open', statusCategory:'new', links:[],
                ...(position === 0 && { requiresPart:true, partIds:[String(Number(id)+1)] }) };
        }));
    }

    function interactiveDemo({anchor,scenario}) {
        const now = Date.now();
        const start = anchor ?? Math.ceil(now / 60000) * 60000;
        if (!Number.isSafeInteger(start) || Math.abs(now-start)>86400000) throw new Error('Reset demo to restart the planning clock.');
        const records = syntheticRecords(start);
        if (scenario) {
            const {plans=[],...input} = scenario;
            validate(input,true);
            return comparePlans(groupAircraft(records),input,plans,now,bufferHours,true);
        }
        return {synthetic:true,anchor:start,records,now,warnings:[],config:{},...analyze(records,now)};
    }

    function sampleWorkspace() {
        const now = Date.now();
        const records = syntheticRecords(now);
        const summarize = rows => assess(groupAircraft(rows), now, bufferHours).evidence.map(report => ({
            aircraftId:report.aircraftId, delay:report.delayMinutes,
            breach:report.repairs.some(repair => repair.late), severity:report.severity,
        }));
        const part = records[1];
        const earlier = records.map(row => row === part ? { ...row, eta:new Date(now + 3 * 3600000).toISOString() } : row);
        return { total:records.length, bufferHours, fleet:summarize(records), part:part.partName,
            alternative:summarize(earlier).find(row => row.aircraftId === part.aircraftId) };
    }

    async function snapshot(checks) {
        // Jira may conceal a project from a user without Browse Projects.
        // Only project discovery 404s can route to setup, never a search or field API outage.
        let access;
        try {
            access = await permissions();
        } catch (error) {
            if (error.status === 404) error.setupStage = 'project';
            throw error;
        }
        if (!access?.BROWSE_PROJECTS?.havePermission) throw Object.assign(new Error('MGD requires Browse Projects. Check project access and issue security.'), { status:403 });
        const canCreate = Boolean(access.CREATE_ISSUES?.havePermission);
        const canManage = Boolean(access.ADMINISTER_PROJECTS?.havePermission || access.ADMINISTER?.havePermission);
        const blockers = [];
        if (!canCreate) blockers.push('Ask the MGD administrator for Create Issues permission.');
        if (!canManage) blockers.push('An MGD project or Jira administrator must load the demo or save a mapping.');
        const metadata = new Map();
        async function readForms(entries) {
            if (!canCreate) return;
            await Promise.all(entries.map(async entry=>{
                try {
                    metadata.set(entry.id,await creationFields(start=>meta(entry.id,start)));
                } catch (error) {
                    blockers.push(entry.type + ' · ' + error.message);
                }
            }));
        }

        // Create metadata describes this user's Create form only. It cannot
        // establish Edit/View access or replace the project association check.
        function checkScreens(mapping = []) {
            for (const type of checks?.types || []) {
                const entry = mapping.find(item=>item.type === type.type);
                const form = metadata.get(type.id);
                for (const field of type.fields) {
                    const mapped = entry?.fields.filter(item=>item.key === field.key);
                    const selected = mapped?.length === 1 ? mapped[0] : null;
                    const id = selected?.id || field.id;
                    if (!id) continue;
                    const input = form?.get(id);
                    if (selected?.catalogType === field.expectedType) field.status = 'ready';
                    field.screen = 'unknown';
                    if (!form) continue;
                    if (!input) field.screen = 'absent';
                    else if (input.name === field.name && input.schema?.type && input.schema.type !== field.expectedType) {
                        field.status = 'wrongType';
                    } else if (input.name === field.name && (input.schema?.type === field.expectedType || field.status === 'ready')
                        && (!input.operations || input.operations.includes('set'))) {
                        field.screen = 'ready';
                        if (selected && field.status === 'unknown') field.status = 'ready';
                    }
                }
            }
        }

        let config;
        const result = await inspectFleet(request, async (mapping, warnings) => {
            await readForms(mapping);
            config = configure(mapping, metadata, await store.get(mappingKey), warnings);
            config.blockers.unshift(...blockers);
            config.canManage = canManage;
            config.canEdit = Boolean(access.EDIT_ISSUES?.havePermission);
            checkScreens(mapping);
        },checks).catch(async error=>{
            // A missing field prevents a dashboard read. The remaining valid
            // associations can still be checked without querying any records.
            if (checks && error.partialMappings) {
                await readForms(checks.types.filter(row=>row.status === 'ready' && row.id));
                checkScreens();
            }
            throw error;
        });
        // A zero-row search establishes visibility only. Never elevate to asApp
        // to count issues hidden by project security or user-specific restrictions.
        config.samples = config.selected ? [] : config.options.map(id => ({
            id, populated: result.issues.filter(issue => issue.fields.issuetype.id === result.mapping[1].id &&
                typeof issue.fields[id] === 'string' && issue.fields[id].trim()).length,
        }));
        // A visible defect can mention an inaccessible key in a text field
        // or link. Keep the uncertainty, never forward the hidden identifier.
        const visibleAircraft = new Set(result.records.map(row=>row.aircraftId).filter(Boolean));
        const visible = new Map(result.records.map(row => [row.key,row]));
        for (const row of result.records) {
            if (row.reserve && !visibleAircraft.has(normalizeId(row.reserve))) delete row.reserve;
            if (row.partReference) {
                const part = visible.get(row.partReference.trim().toUpperCase());
                if (part?.type !== 'Spare Part' || part.aircraftId !== row.aircraftId) {
                    delete row.partReference;
                    row.missingDependency = true;
                }
            }
            if (row.links) row.links = row.links.filter(link => {
                if (visible.has(link.key)) return true;
                if (link.blocks || link.relationship === 'is blocked by') row.missingDependency = true;
                return false;
            });
        }
        return { ...result, config };
    }

    function analyze(records,now) {
        const groups = groupAircraft(records);
        const assessment = assess(groups, now, bufferHours);
        for (const report of assessment.evidence) {
            const group = groups.get(report.aircraftId);
            report.resolution = resolve(group,report,groups,now,bufferHours);
            attachReviewIds(report,group,groups);
        }
        assessment.deadlines = deadlines(records,assessment,now);
        assessment.timelines = assessment.evidence.map(report => timeline(groups.get(report.aircraftId),report,now));
        return assessment;
    }

    async function dashboard() {
        const checks = workspaceChecks();
        try {
            const result = await loadWorkspace(checks);
            return {...result,checks};
        } catch (error) {
            // Return only checklist evidence, never Jira issue contents from a failed read.
            error.checks = checks;
            throw error;
        }
    }

    async function loadWorkspace(checks) {
        const { records, issues, mapping, warnings, otherTypes, config, unavailable } = await snapshot(checks);
        // Jira visibility is user-specific. Compare IDs even on nonempty pages,
        // and expose only aggregate receipt counts to administrators.
        const prior = config.canManage && await demoVisibility(issues, store);
        if (prior?.missing) {
            warnings.push(`Browse Projects confirmed. Recorded demo items not visible: ${prior.missing} of ${prior.recorded}. Check indexing, issue security and deleted or moved items. Do not recreate them.`);
        } else if (prior?.pending) {
            warnings.push('Browse Projects confirmed. Demo creation is pending. Check Jira indexing and retry the approved load.');
        } else if (!issues.length) {
            warnings.push('Browse Projects confirmed. Jira returned no visible MGD items. Check issue security before treating the project as empty.');
        }
        await enrich(records,store);
        const now = Date.now();
        const assessment = analyze(records,now);
        if (config.canManage) config.renewal = await renewalStatus(store);
        return { records, mapping, warnings, otherTypes, config, unavailable, visible:issues.length,
            now, ...assessment };
    }

    async function getConflict(aircraftId) {
        if (typeof aircraftId !== 'string' || aircraftId.length > 80 || !normalizeId(aircraftId)) throw new Error('Invalid Aircraft ID.');
        const result = await dashboard();
        const item = result.evidence.find(row => row.aircraftId === normalizeId(aircraftId));
        if (!item) throw new Error('Aircraft missing or inaccessible.');
        return item;
    }

    async function saveMapping(fieldId) {
        const { config } = await snapshot();
        if (!config.canManage || !config.options.includes(fieldId)) throw new Error('Mapping requires an administrator and a validated Spare Part field ID.');
        await store.set(mappingKey, fieldId);
        return fieldId;
    }

    async function loadDemo(payload) {
        if (payload?.approval !== 'CREATE MGD DEMO') throw new Error('Explicit demo approval required.');
        const data = await snapshot();
        if (data.config.blockers.length) throw new Error(data.config.blockers.join(' '));
        if ((await renewalStatus(store)).pending) throw new Error('Finish the pending demo renewal first.');
        return seed({ index:payload.index, store, snapshot:data, create, now:Date.now(),
            extended:payload.extraApproval === 'ADD VT-MGB REPAIR' });
    }

    async function scenario({plans=[],...input}) {
        validatePlans(input.aircraftId,plans);
        validate(input);
        const { records } = await snapshot();
        await enrich(records,store);
        const groups = groupAircraft(records);
        const result = comparePlans(groups,input,plans,Date.now(),bufferHours);
        const group = groups.get(input.aircraftId);
        result.revision = digest([group,bufferHours,group.flights.map(f=>groups.get(f.reserve?.trim().toUpperCase()))]);
        return result;
    }

    // Account ID comes from Forge context, never from the browser. Store only
    // overrides and labels. Recheck every referenced issue on save and load.
    async function library({aircraftId,plans,cursor},accountId) {
        validate({aircraftId,changes:[]});
        if (!accountId) throw new Error('Sign in to Jira.');
        const key = 'plans-v1-'+accountId+'-'+aircraftId;
        const entries = plans === undefined ? await store.get(key) || [] : plans;
        validatePlans(aircraftId,entries);
        const result = await scenario({aircraftId,changes:[],plans:entries});
        const valid = entries.filter((plan,i)=>!result.alternatives[i].error);
        if (plans !== undefined) {
            if (valid.length !== entries.length) throw new Error('Remove outdated alternatives before saving.');
        }
        // Do not disclose historical details when a referenced record disappeared.
        if (!valid.length && entries.length) return {plans:[],skipped:entries.length};
        const audit = await privateHistory(store,key,accountId,aircraftId,result,valid,plans !== undefined,cursor);
        return {plans:valid,skipped:entries.length-valid.length,...audit};
    }

    async function reviewAction(input,accountId) {
        const data = await dashboard();
        const report = data.evidence.find(item=>item.aircraftId === input.aircraftId);
        if (!report) throw new Error('Aircraft missing or inaccessible.');
        if (input.operation === 'history') return historicalReviews(store,report,accountId,input.cursor);
        return review(store,report,data.config.canManage,accountId,input);
    }

    async function reviewRenewal() {
        const data = await snapshot();
        return previewRenewal({snapshot:data,store,now:Date.now(),bufferHours});
    }

    async function renewDemo(input) {
        const data = await snapshot();
        return renew({input,store,snapshot:data,read,update,now:Date.now(),bufferHours});
    }

    return { dashboard, interactiveDemo, sampleWorkspace, reviewAction, library, getConflict, saveMapping, loadDemo, scenario, reviewRenewal, renewDemo,
        preview: async () => preview(await store.get(prefix + '-clock') || Date.now()) };
}

module.exports = { service, configure, creationFields };
