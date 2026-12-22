const test = require('node:test');
const assert = require('node:assert/strict');
const { plan, rows } = require('./demo.cjs');

test('full and partial seed retries skip existing labels even after summary edits', () => {
    const issues = rows.map(({ label }, index) => ({ key: 'MGD-' + (index + 1), fields: { labels: [label] } }));
    assert.equal(plan([]).length, 9);
    assert.equal(plan(issues).filter(row => !row.existing).length, 0);
    assert.equal(plan(issues.slice(1)).filter(row => !row.existing).length, 1);
    assert.throws(() => plan([...issues, issues[0]]), /Duplicate/);
    assert.throws(() => plan([{ fields: { summary: rows[0].summary } }]), /Review/);
    assert.throws(() => plan([], [{ type: 'Spare Part', aircraftId: 'VT-ABC' }]), /Review/);
});
