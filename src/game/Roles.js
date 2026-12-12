// Roles.js
// Who can be what. No Phaser code: the host uses it to hand out roles,
// and the role card on every player's screen uses it for the words.

export const ROLES = {
  KID: 'kid',   // Bachcha: the majority. Does tasks, survives, votes.
  IT: 'it',     // Chor: secret. Freezes kids by touching them.
};

// Words and colour for the role card
export const ROLE_INFO = {
  kid: {
    title: 'Bachcha',
    subtitle: 'You are a Kid',
    goal: 'Stay unfrozen, do your tasks, and work out who is It.',
    color: '#9ad66f',
  },
  it: {
    title: 'Chor',
    subtitle: 'You are It',
    goal: 'Secretly freeze the kids by touching them. Do not get caught.',
    color: '#ff9162',
  },
};

// 1 It for 4 to 6 players, 2 It for 7 to 8 players
export function itCount(playerCount) {
  return playerCount >= 7 ? 2 : 1;
}

// Hand out roles. ids = the player ids. mustBeIt = an id that has to be It (practice mode), or null.
// Returns a Map: player id -> 'kid' or 'it'.
export function assignRoles(ids, mustBeIt = null) {
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {          // shuffle (Fisher-Yates)
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (mustBeIt !== null) {                              // put the chosen player first in line
    order.splice(order.indexOf(mustBeIt), 1);
    order.unshift(mustBeIt);
  }
  const roles = new Map();
  const its = itCount(order.length);
  order.forEach((id, i) => roles.set(id, i < its ? ROLES.IT : ROLES.KID));
  return roles;
}
