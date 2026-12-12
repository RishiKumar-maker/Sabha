// RoleCard.js
// The private card each player sees at the start: "You are a Kid" or "You are It".
// Plain HTML on top of the game. Only YOUR role is ever shown here.

import { ROLE_INFO } from '../game/Roles.js';

export class RoleCard {
  constructor(root) {
    this.root = root;
    this.el = null;
    this.countEl = null;
  }

  // role = 'kid' or 'it'. partnerName = the other It's name (only an It with a partner has one)
  show(role, partnerName) {
    if (this.el) return;                                  // already showing
    const info = ROLE_INFO[role];

    const el = document.createElement('div');
    el.className = 'role-card';
    el.style.setProperty('--role-color', info.color);

    const panel = document.createElement('div');
    panel.className = 'role-panel';

    const add = (tag, className, text) => {
      const node = document.createElement(tag);
      node.className = className;
      node.textContent = text;                            // textContent: names are typed by other people
      panel.append(node);
      return node;
    };
    add('p', 'role-sub', info.subtitle);
    add('h2', 'role-title', info.title);
    add('p', 'role-goal', info.goal);
    if (partnerName) add('p', 'role-partner', `The other It is ${partnerName}. Keep it secret!`);
    this.countEl = add('p', 'role-count', '');

    el.append(panel);
    this.root.append(el);
    this.el = el;
  }

  setSeconds(n) {
    if (this.countEl) this.countEl.textContent = `Starting in ${n}`;
  }

  hide() {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
    this.countEl = null;
  }

  destroy() {
    this.hide();
  }
}
