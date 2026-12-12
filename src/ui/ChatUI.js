// ChatUI.js
// The chat part of the meeting screen: a message log, quick-chat buttons, and a text box.
// Living players get the quick-chat buttons. Ghosts (frozen or voted-out players) only get the text box,
// and what they type is "ghost chat" that only other ghosts see (the host takes care of that).

// {X} = "pick a player first"
const QUICK_CHAT = [
  { text: 'I saw {X} near the well', needsPlayer: true },
  { text: 'I was doing tasks' },
  { text: '{X} is acting weird', needsPlayer: true },
  { text: 'I am not It' },
  { text: 'Who found the body?' },
  { text: 'Skip vote please' },
];

export class ChatUI {
  // options.maxLen: longest message. options.onSend(text): send it to the host.
  // options.getOthers(): the players you could point at, as [{ id, name }]
  constructor(parent, options) {
    this.options = options;
    this.mode = { quick: true, ghost: false, enabled: true };
    this.picking = null;                                  // a quick-chat line waiting for "who?"

    this.el = document.createElement('div');
    this.el.className = 'chat';
    this.el.innerHTML = `
      <div class="chat-log"></div>
      <div class="quick"></div>
      <div class="chat-row">
        <input class="chat-input" maxlength="${options.maxLen}" autocomplete="off" spellcheck="false">
        <button class="btn chat-send">Send</button>
      </div>`;
    parent.append(this.el);

    this.logEl = this.el.querySelector('.chat-log');
    this.quickEl = this.el.querySelector('.quick');
    this.input = this.el.querySelector('.chat-input');
    this.sendBtn = this.el.querySelector('.chat-send');

    this.sendBtn.addEventListener('click', () => this.sendTyped());
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.sendTyped(); });
    this.refresh();
  }

  // mode.quick: show the quick-chat buttons.  mode.ghost: this is ghost chat.  mode.enabled: can type at all
  setMode(mode) {
    Object.assign(this.mode, mode);
    this.picking = null;
    this.refresh();
  }

  refresh() {
    const { quick, ghost, enabled } = this.mode;
    this.input.disabled = !enabled;
    this.sendBtn.disabled = !enabled;
    this.input.placeholder = ghost ? 'Ghost chat (only ghosts see this)' : 'Say something...';
    this.quickEl.hidden = !(quick && enabled);
    if (!this.quickEl.hidden) this.renderQuick();
  }

  sendTyped() {
    const text = this.input.value.trim();
    if (!text || !this.mode.enabled) return;
    this.options.onSend(text);
    this.input.value = '';
  }

  // The row of quick-chat buttons, or (after tapping a "{X}" one) a row of names to choose from
  renderQuick() {
    this.quickEl.textContent = '';
    const add = (label, onClick, className = 'chip') => {
      const b = document.createElement('button');
      b.className = className;
      b.textContent = label;                              // textContent: player names are typed by other people
      b.addEventListener('click', onClick);
      this.quickEl.append(b);
    };

    if (this.picking) {
      add('Who?', () => {}, 'chip label-chip');
      for (const other of this.options.getOthers()) {
        add(other.name, () => {
          this.options.onSend(this.picking.text.replace('{X}', other.name));
          this.picking = null;
          this.renderQuick();
        });
      }
      add('Cancel', () => { this.picking = null; this.renderQuick(); }, 'chip cancel-chip');
      return;
    }
    for (const q of QUICK_CHAT) {
      const label = q.text.replace('{X}', '...');
      add(label, () => {
        if (q.needsPlayer) { this.picking = q; this.renderQuick(); }
        else this.options.onSend(q.text);
      });
    }
  }

  // One line in the log. who = { name, color } (color is a CSS colour)
  addMessage({ name, color, text, ghost }) {
    const row = document.createElement('div');
    row.className = ghost ? 'msg ghost' : 'msg';
    const from = document.createElement('span');
    from.className = 'from';
    from.style.color = color;
    from.textContent = ghost ? `${name} (ghost)` : name;
    row.append(from, ' ', text);                          // text added as a plain string: safe
    this.logEl.append(row);
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  destroy() {
    this.el.remove();
  }
}
