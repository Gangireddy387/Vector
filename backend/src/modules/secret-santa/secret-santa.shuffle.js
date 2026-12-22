/**
 * Assigns each person someone else. A shuffled circle never gives anyone themselves,
 * and every person is gifted by exactly one other person.
 */
export function shuffleAssignments(userIds, random = Math.random) {
  const people = [...new Set(userIds.filter(Boolean))];
  if (people.length < 3) throw new Error('Secret Santa needs at least 3 people');
  for (let index = people.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [people[index], people[swap]] = [people[swap], people[index]];
  }
  return people.map((userId, index) => ({ userId, assignedUserId: people[(index + 1) % people.length] }));
}
