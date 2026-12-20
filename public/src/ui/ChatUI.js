/**
 * Multiplayer Chat Box controller with Enter hotkey and safe text escaping.
 */
export class ChatUI {
  constructor(app) {
    this.app = app;
    this.chatBoxEl = document.getElementById('hud-chat-box');
    this.toggleBtn = document.getElementById('btn-chat-toggle');
    this.logEl = document.getElementById('chat-messages');
    this.inputEl = document.getElementById('chat-input');
    this.formEl = document.getElementById('chat-form');

    if (this.toggleBtn && this.chatBoxEl) {
      this.toggleBtn.addEventListener('click', () => {
        const collapsed = this.chatBoxEl.classList.toggle('collapsed');
        this.toggleBtn.textContent = collapsed ? '+' : '−';
        this.app.audio?.playSfx('ui_click');
      });
    }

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
    const isDanger = system && /(destroyed|blood moon|raid|boss|slain|died|fallen|siege)/i.test(text || '');
    div.className = `chat-msg${system ? (isDanger ? ' system danger' : ' system') : ''}`;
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
    if (this.chatBoxEl?.classList.contains('collapsed')) {
      this.chatBoxEl.classList.remove('collapsed');
      if (this.toggleBtn) this.toggleBtn.textContent = '−';
    }
    this.inputEl.focus();
  }

  clear() {
    this.logEl.innerHTML = '';
  }
}
