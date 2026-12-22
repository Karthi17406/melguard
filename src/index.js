import { answer } from './assistant';
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { service } from './service';

const resolver = new Resolver();

// Only accept the fixed routes emitted by the shared Jira reader. No client
// supplies an arbitrary URL, JQL fragment, issue payload or storage key.
function request(path, options) {
    const { pathname, searchParams } = new URL(path, 'https://jira.invalid');
    const user = api.asUser();
    switch (pathname) {
        case '/rest/api/3/project/MGD': return user.requestJira(route`/rest/api/3/project/MGD`, options);
        case '/rest/api/3/issuetype': return user.requestJira(route`/rest/api/3/issuetype`, options);
        case '/rest/api/3/field': return user.requestJira(route`/rest/api/3/field`, options);
        case '/rest/api/3/issuetype/project': return user.requestJira(route`/rest/api/3/issuetype/project?${searchParams}`, options);
        case '/rest/api/3/projects/fields': return user.requestJira(route`/rest/api/3/projects/fields?${searchParams}`, options);
        case '/rest/api/3/search/jql': return user.requestJira(route`/rest/api/3/search/jql`, options);
        default: {
            const match = pathname.match(/^\/rest\/api\/3\/issue\/(\d+)$/);
            if (!match) throw new Error('Unsupported Jira endpoint.');
            return user.requestJira(route`/rest/api/3/issue/${match[1]}?${searchParams}`, options);
        }
    }
}

async function jira(path, fields, method = 'POST') {
    const response = await api.asUser().requestJira(path, fields ? {
        method, headers: { 'Content-Type':'application/json', Accept:'application/json' },
        body: JSON.stringify({fields}),
    } : { headers: { Accept:'application/json' } });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const detail = [...(data.errorMessages || []), ...Object.entries(data.errors || {}).map(([key,value]) => key + ' · ' + value)];
        throw Object.assign(new Error(`Jira HTTP ${response.status} · ${detail.join(' ') || 'Check MGD permissions and Create screen.'}`), { status:response.status });
    }
    return response.status === 204 ? null : response.json();
}

const operations = service({
    request, store:kvs,
    bufferHours: Number(process.env.PLANNING_BUFFER_HOURS ?? 2),
    permissions: async () => (await jira(route`/rest/api/3/mypermissions?projectKey=MGD&permissions=BROWSE_PROJECTS,CREATE_ISSUES,EDIT_ISSUES,ADMINISTER_PROJECTS,ADMINISTER`)).permissions,
    meta: (id,start) => jira(route`/rest/api/3/issue/createmeta/MGD/issuetypes/${id}?startAt=${start}&maxResults=50`),
    // Direct checks need only the fields used for demo identity, scheduling
    // and revision checks. Avoid fetching comments and other unrelated data.
    read: (id,columns) => {
        const fields = ['summary','updated','issuetype','status','issuelinks','labels',...columns].join(',');
        return jira(route`/rest/api/3/issue/${id}?${new URLSearchParams({fields})}`);
    },
    update: (id,fields) => jira(route`/rest/api/3/issue/${id}`,fields,'PUT'),
    create: fields => jira(route`/rest/api/3/issue`,fields),
});

// Use an explicit envelope because Forge otherwise replaces resolver exceptions
// with a generic message. Never forward stacks, request headers or credentials.
function register(name, run) {
    resolver.define(name, async ({ payload, context }) => {
        if (!context.accountId) return { error:'Sign in to Jira.', status:401 };
        try {
            return { data:await run(payload || {},context.accountId) };
        } catch (error) {
            return { error:error.message || 'MELGuard request failed.', status:error.status, setupStage:error.setupStage, checks:error.checks };
        }
    });
}

resolver.define('getText', () => 'Hello, world!');
register('dashboard', operations.dashboard);
register('interactiveDemo', operations.interactiveDemo);
register('sampleWorkspace', operations.sampleWorkspace);
register('get-conflict', payload => operations.getConflict(payload.aircraftId));
register('saveMapping', payload => operations.saveMapping(payload.fieldId));
register('previewDemo', operations.preview);
register('loadDemo', operations.loadDemo);
register('simulate', operations.scenario);
register('reviewAction',operations.reviewAction);
register('scenarioLibrary',operations.library);
register('reviewRenewal', operations.reviewRenewal);
register('renewDemo', operations.renewDemo);

export const handler = resolver.getDefinitions();

// These handlers expose no resolver dispatch or mutation capability to Rovo.
const readSite = async ()=>(await jira(route`/rest/api/3/serverInfo`)).baseUrl;
export const riskContext = (payload,context)=>answer(operations,'context',payload,context,readSite);
export const forecastEta = (payload,context)=>answer(operations,'simulate',payload,context,readSite);
export const savedOptions = (payload,context)=>answer(operations,'plans',payload,context,readSite);
