import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shuffleAssignments } from '../src/modules/secret-santa/secret-santa.shuffle.js';

describe('shuffleAssignments', () => {
  it('gives each person someone else and covers everyone once', () => {
    const people = ['a', 'b', 'c', 'd', 'e'];
    const pairs = shuffleAssignments(people, () => 0.42);
    assert.equal(pairs.length, people.length);
    const givers = pairs.map((pair) => pair.userId).sort();
    const receivers = pairs.map((pair) => pair.assignedUserId).sort();
    assert.deepEqual(givers, [...people].sort());
    assert.deepEqual(receivers, [...people].sort());
    for (const pair of pairs) assert.notEqual(pair.userId, pair.assignedUserId);
  });

  it('needs at least 3 people', () => {
    assert.throws(() => shuffleAssignments(['a', 'b']), /at least 3/);
  });

  it('drops duplicate ids before assigning', () => {
    const pairs = shuffleAssignments(['a', 'a', 'b', 'c'], () => 0.1);
    assert.equal(pairs.length, 3);
  });
});
