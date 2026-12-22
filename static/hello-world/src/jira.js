import { invoke, requestJira } from '@forge/bridge';
import { inspectFleet } from './fleet';

export { groupAircraft, sections } from './fleet';

export async function call(name, payload) {
    const result = await invoke(name, payload);
    if (result.error) throw Object.assign(new Error(result.error), { status:result.status, setupStage:result.setupStage, checks:result.checks });
    return result.data;
}

export const loadDashboard = () => call('dashboard');
// Retain the read-only integration for tests and callers that only need records.
export const loadFleet = async () => (await inspectFleet(requestJira)).records;
