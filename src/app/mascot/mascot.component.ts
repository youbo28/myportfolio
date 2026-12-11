import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, effect, inject } from '@angular/core';
import { I18nService } from '../core/i18n.service';
import { ThemeService } from '../services/theme.service';
import { GuideService } from '../core/guide.service';
import type { GuideApi } from './guide.engine';
import { ChatUiService } from '../chat/chat-ui.service';
import { ChatService } from '../chat/chat.service';

/**
 * The 3D guide. three.js and the engine load in their own chunk after the page is up.
 * The guide is also the chat: #guide-hit is a real button the engine keeps on top of it.
 */
@Component({
  selector: 'app-mascot',
  template: `
<canvas id="guide3d" aria-hidden="true"></canvas>
<button id="guide-hit" type="button" (click)="openChat()" [attr.aria-label]="i18n.ui('chat.open')"
  [attr.aria-expanded]="chat.open()" aria-controls="chat-panel"></button>
<!-- the bubble overlaps the guide's hit area, so a click on it opens the chat too (not the × button) -->
<div id="bubble" role="status" aria-live="polite" style="cursor:pointer" (click)="$any($event.target).closest('#hide') || openChat()"><span id="btext"></span><button id="hide" type="button" [attr.aria-label]="i18n.ui('guide.hide')">×</button></div>
<button id="recall" type="button" hidden [attr.aria-label]="i18n.ui('guide.show')"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 3a9 9 0 1 0 6.4 13.3A7.2 7.2 0 0 1 14.5 3Z" fill="currentColor"/></svg></button>
<div id="chat-arrow" hidden aria-hidden="true"><span>{{ i18n.ui('chat.arrow') }}</span></div>
<div id="horizon" aria-hidden="true"><div class="fill"></div></div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MascotComponent {
  readonly i18n = inject(I18nService);
  readonly chat = inject(ChatUiService);
  private conversation = inject(ChatService);
  private theme = inject(ThemeService);
  private guide = inject(GuideService);
  private api?: GuideApi;

  /** Opening the chat: the guide swoops to the corner first, then the panel takes shape. */
  openChat(): void {
    if (this.chat.open() || !this.api) { this.chat.toggle(); return; }
    this.api.swoop((at) => { this.burstAt = at; if (!this.chat.open()) this.chat.toggle(); });
  }
  private burstAt?: { x: number; y: number };
  private readonly rm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Opening: the burst's sparkles fly out and draw the panel's outline, then the panel fills in where they
   * landed (a fade with reduced motion).
   */
  private grow(panel: Element): void {
    const at = this.burstAt;
    this.burstAt = undefined;
    if (this.rm() || !at || !this.api) { panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); return; }
    this.api.swarm(at, panel.getBoundingClientRect());
    panel.animate([{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0)' }],
      { duration: 450, delay: 480, easing: 'ease-out', fill: 'backwards' });
  }

  /** Closing: the panel breaks into sparkles that fly back into the guide; the guide then swirls home. */
  private shrink(): Promise<unknown> | undefined {
    const panel = document.querySelector('.chat'), hit = document.getElementById('guide-hit');
    if (this.rm() || !this.api || !panel || !hit) return undefined;
    const h = hit.getBoundingClientRect();
    this.api.swarm({ x: h.left + h.width / 2, y: h.top + h.height / 2 }, panel.getBoundingClientRect(), true);
    return panel.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(8px)' }],
      { duration: 300, easing: 'ease-in', fill: 'forwards' }).finished.then(() => new Promise((r) => setTimeout(r, 350)));
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.stopListening?.(); this.stopNudge?.(); this.api?.destroy(); });

    this.chat.beforeClose = () => this.shrink();
    // The guide is the chat: while it's open, it flies to the panel and sits there.
    let wasOpen = false;
    effect(() => {
      const open = this.chat.open();
      if (!this.api) return;
      if (!open) { this.api.undock(); if (wasOpen) this.api.swoopBack(); wasOpen = false; return; }
      wasOpen = true;
      const waitForPanel = () => {
        const panel = document.querySelector('.chat');
        if (panel) { this.api?.dock(panel); this.grow(panel); }
        else if (this.chat.open()) requestAnimationFrame(waitForPanel);
      };
      waitForPanel();
    });

    // While an answer is typed out in the chat, the guide's mouth moves.
    effect(() => {
      this.conversation.messages();
      if (this.conversation.status() === 'typing') this.api?.talk();
    });

    // A new language: the guide re-reads its lines and looks surprised.
    effect(() => {
      this.i18n.content();
      this.api?.relabel();
    });

    afterNextRender(async () => {
      const { createGuide } = await import('./guide.engine');
      const start = () => {
        if (!this.i18n.content()) { setTimeout(start, 50); return; }
        this.api = createGuide({
          getLang: () => this.i18n.lang(),
          getContent: () => this.i18n.content(),
          mode: () => this.theme.mode(),
          applyTheme: (next) => this.theme.apply(next),
          // a visitor who goes quiet is invited to chat, until they have used it
          idleLine: () => (this.chat.used() ? null : this.i18n.ui('chat.nudgeShort')),
        });
        this.theme.registerSwitcher((next) => this.api!.switchTheme(next));
        this.guide.connect(this.api);
        this.listenForHover(this.api);
        this.nudges(this.api);
      };
      start();
    });
  }

  /**
   * Companion mode: when the visitor rests the mouse on (or focuses, or taps) something
   * marked with data-say, the guide points at it and talks about it.
   */
  private listenForHover(api: GuideApi): void {
    const find = (t: EventTarget | null) => (t instanceof Element ? t.closest('[data-say]') : null);
    const text = (el: Element) => el.getAttribute('data-say') ?? '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: Element | null = null;
    const ac = new AbortController();
    const opts = { signal: ac.signal, passive: true } as const;

    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      const el = find(e.target);
      if (!el || el === last) return;
      last = el;
      clearTimeout(timer);
      // wait for the mouse to settle so passing over things doesn't make it chatter
      timer = setTimeout(() => api.hoverSay(el, text(el)), 350);
    }, opts);
    document.addEventListener('pointerout', (e) => {
      const el = find(e.target);
      if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
      clearTimeout(timer);
      api.hoverEnd(el);
      if (last === el) last = null;
    }, opts);
    // keyboard users get the same companion
    document.addEventListener('focusin', (e) => {
      const el = find(e.target);
      if (el) api.hoverSay(el, text(el));
    }, opts);
    document.addEventListener('focusout', (e) => {
      const el = find(e.target);
      if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) api.hoverEnd(el);
    }, opts);
    // phones have no hover: a tap on something that isn't a link makes it talk
    document.addEventListener('click', (e) => {
      if (!matchMedia('(hover: none)').matches) return;
      const el = find(e.target);
      if (el && !(e.target instanceof Element && e.target.closest('a,button,input,textarea'))) api.hoverSay(el, text(el), 6000);
    }, opts);
    this.stopListening = () => ac.abort();
  }
  private stopListening?: () => void;

  /**
   * Invitations to chat, until the visitor opens it: a few seconds after every page load (with the
   * pointing hand), now and then while scrolling, and on reaching Contact. The engine adds the arrow
   * again when the visitor stays idle for 10 s. The guide comes to the mouse and says
   * "click me to start a chat". At most 3 per visit, at least 45 s apart (Contact: 15 s).
   */
  private nudges(api: GuideApi): void {
    const KEY = 'chat-nudges', MAX = 3, GAP = 45_000;
    let count = 0;
    try { count = Number(sessionStorage.getItem(KEY)) || 0; } catch {}
    let last = -Infinity;
    const invite = (line: string, gap = GAP): boolean => {
      if (this.chat.used() || count >= MAX || performance.now() - last < gap) return false;
      if (!api.nudge(this.i18n.ui(line))) return false;
      count++; last = performance.now();
      try { sessionStorage.setItem(KEY, String(count)); } catch {}
      return true;
    };

    // on arrival, once its hello has been read
    // The pointing hand shows on every page load (until the chat is opened); only the
    // spoken invitation counts toward the per-visit limit.
    const arrival = setTimeout(() => {
      invite('chat.nudgeShort');
      if (!this.chat.used()) api.showArrow();
    }, 5000);

    // while scrolling: after the visitor has moved a good way down the page
    let from = scrollY;
    const onScroll = () => {
      if (Math.abs(scrollY - from) < innerHeight * 1.2) return;
      from = scrollY;
      invite('chat.nudgeShort');
    };
    addEventListener('scroll', onScroll, { passive: true });

    // on reaching Contact, the longer invitation
    let io: IntersectionObserver | undefined;
    const contact = document.getElementById('contact');
    if (contact && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting) && invite('chat.nudge', 15_000)) io?.disconnect();
      }, { threshold: 0.35 });
      io.observe(contact);
    }

    this.stopNudge = () => { clearTimeout(arrival); removeEventListener('scroll', onScroll); io?.disconnect(); };
  }
  private stopNudge?: () => void;
}
