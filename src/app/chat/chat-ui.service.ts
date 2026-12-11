import { Injectable, signal } from '@angular/core';

/** Whether the chat is open. The mascot toggles it; the chat host shows the panel. */
@Injectable({ providedIn: 'root' })
export class ChatUiService {
  readonly open = signal(false);
  /** Whether the visitor has opened the chat at least once this visit. */
  readonly used = signal(false);

  /** Set by the mascot: a closing animation that runs before the panel goes (none: closes at once). */
  beforeClose?: () => Promise<unknown> | undefined;
  private closing = false;

  toggle(): void {
    if (this.open()) { this.close(); return; }
    this.open.set(true);
    this.used.set(true);
  }

  /** Closes the chat (after the closing animation, if any) and hands keyboard focus back to the mascot. */
  close(): void {
    if (!this.open() || this.closing) return;
    const done = () => {
      this.closing = false;
      this.open.set(false);
      document.getElementById('guide-hit')?.focus();
    };
    const anim = this.beforeClose?.();
    if (!anim) { done(); return; }
    this.closing = true;
    anim.catch(() => {}).then(done);
  }
}
