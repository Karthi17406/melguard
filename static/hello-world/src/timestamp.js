// Jira offsets may omit the colon. Reject timezone-free values and calendar rollovers in both UI and resolver.
function timestamp(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,9})?)?(Z|[+-]\d\d:?\d\d)$/.test(value)) return null;
    const day = new Date(value.slice(0,10));
    const ms = Date.parse(value);
    return Number.isFinite(ms) && day.toISOString().startsWith(value.slice(0,10)) ? ms : null;
}

module.exports = { timestamp };
