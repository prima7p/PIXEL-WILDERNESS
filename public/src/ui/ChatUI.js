/**
 * Multiplayer Chat Box controller with Enter hotkey and safe text escaping.
 */
export class ChatUI {
  constructor(app) {
    this.app = app;
    this.logEl = document.getElementById('chat-messages');
    this.inputEl = document.getElementById('chat-input');
    this.formEl = document.getElementById('chat-form');

    this.formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.inputEl.value.trim();
      if (!text) {
        this.inputEl.blur();
        return;
      }
      this.app.network.send('chat:send', { text });
      this.inputEl.value = '';
      this.inputEl.blur();
    });
  }

  addMessage({ sender, text, system = false }) {
    const div = document.createElement('div');
    div.className = `chat-msg${system ? ' system' : ''}`;
    if (system) {
      div.textContent = `[System] ${text}`;
    } else {
      const span = document.createElement('span');
      span.className = 'chat-sender';
      span.textContent = `${sender}: `;
      div.appendChild(span);
      div.appendChild(document.createTextNode(text));
    }
    this.logEl.appendChild(div);
    this.logEl.scrollTop = this.logEl.scrollHeight;
    while (this.logEl.children.length > 60) {
      this.logEl.removeChild(this.logEl.firstChild);
    }
  }

  focusInput() {
    this.inputEl.focus();
  }

  clear() {
    this.logEl.innerHTML = '';
  }
}
