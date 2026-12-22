// This file runs only in a local Node process. Never bundle credentials or fixtures in Custom UI.
const { inspectFleet } = require('../static/hello-world/src/fleet');
const { createInterface } = require('node:readline/promises');
const fs = require('node:fs');
const site = 'https://YOUR-SITE.atlassian.net';
const date = '2027-03-16';
const at = time => `${date}T${time}:00.000+0530`;
const scenarios = [
    ['VT-ABC', 'Airbus A320', 'Hydraulic system component failure', 2, 'Hydraulic pump', '12:00', 'MG101', '10:00'],
    ['VT-DEF', 'Boeing 737', 'Landing light malfunction', 1, 'Landing light assembly', '09:00', 'MG102', '10:30'],
    ['VT-GHI', 'Airbus A321', 'Cabin lighting malfunction', 1, 'LED lighting module', '08:00', 'MG103', '14:00'],
];

const rows = scenarios.flatMap(([aircraftId, model, defect, repairDuration, partName, eta, flightNumber, departure]) => [
    ['Aircraft Defect', defect, { repairDuration }],
    ['Spare Part', partName, { partName, eta: at(eta) }],
    ['Upcoming Flight', flightNumber, { flightNumber, departure: at(departure) }],
].map(([type, title, values]) => ({
    type, summary: `${aircraftId} · ${model} · ${title}`,
    label: `melguard-demo-v1-${aircraftId}-${type.replace(' ', '-')}`.toLowerCase(),
    values: { aircraftId, ...values },
})));

function plan(issues, records = []) {
    return rows.map(row => {
        const matches = issues.filter(issue => issue.fields.labels?.includes(row.label)
            || issue.fields.summary === row.summary);
        if (matches.length > 1) throw new Error(`Duplicate demo identity: ${row.label}`);
        const existing = matches[0];
        if (existing && !existing.fields.labels?.includes(row.label)) {
            throw new Error(`Review matching summary on ${existing.key} before creating ${row.label}`);
        }
        if (!existing && records.some(record => record.type === row.type && record.aircraftId === row.values.aircraftId)) {
            throw new Error(`Review existing ${row.type} for ${row.values.aircraftId} before seeding.`);
        }
        return { ...row, existing: existing?.key };
    });
}

async function main() {
    console.table(rows.map(({ type, summary, label, values }) => ({ type, summary, label, ...values })));
    const { JIRA_EMAIL, JIRA_API_TOKEN } = process.env;
    if (!JIRA_EMAIL || !JIRA_API_TOKEN) {
        if (process.argv.includes('--apply')) throw new Error('Missing Jira credentials.');
        console.log('Offline preview only. Set JIRA_EMAIL and JIRA_API_TOKEN for live inspection.');
        return;
    }
    const authorization = 'Basic ' + Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString('base64');
    const request = (path, options) => fetch(site + path, {
        ...options, redirect: 'error', headers: { ...options.headers, Authorization: authorization },
    });
    const { mapping, issues, records, otherTypes, warnings } = await inspectFleet(request);
    console.log(site, 'MGD', { visible: issues.length, matched: records.length, otherTypes, warnings });
    console.dir(mapping, { depth: null });
    console.table(records.map(({ key, type, aircraftId, status, links }) =>
        ({ key, type, aircraftId, status, links: JSON.stringify(links) })));
    if (mapping.some(entry => entry.fields.some(field => field.readOnlyCandidate))) {
        throw new Error('Resolve duplicate Part Name fields in MGD before seeding. No writes attempted.');
    }
    const pending = plan(issues, records).filter(row => !row.existing);
    const payloads = pending.map(row => {
        const { id, fields } = mapping.find(entry => entry.type === row.type);
        return { project: { key: 'MGD' }, issuetype: { id }, summary: row.summary, labels: [row.label],
            ...Object.fromEntries(fields.map(field => [field.id, row.values[field.key]])) };
    });
    console.log('Proposed creates', JSON.stringify(payloads, null, 2));
    if (!payloads.length || !process.argv.includes('--apply')) return;
    if (!process.stdin.isTTY || Date.now() >= Date.parse(at('00:00'))) throw new Error('Requires interactive approval and a future demo date.');
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
        if (await prompt.question(`Type CREATE MGD to approve ${payloads.length} creates on ${site}: `) !== 'CREATE MGD') return;
    } finally {
        prompt.close();
    }
    for (const fields of payloads) {
        // Reserve locally before POST. If Jira times out or indexing lags, fail closed
        // on reruns until the operator has checked the result in Jira.
        const receipt = __dirname + '/.' + fields.labels[0] + '.receipt';
        fs.writeFileSync(receipt, 'pending', { flag: 'wx' });
        const response = await request('/rest/api/3/issue', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }),
        });
        const result = await response.json();
        if (!response.ok || !result.key) throw new Error(`Create failed HTTP ${response.status}: ${JSON.stringify(result)}`);
        fs.writeFileSync(receipt, result.key);
        console.log('Created', result.key);
    }
}

if (require.main === module) main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
module.exports = { rows, plan };
