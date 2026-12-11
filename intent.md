# Intent — Portfolio (frontend + backend)

> This file describes the whole project. The same copy lives in the parent folder and in each repo.
> When you change it, update all three copies.

## Layout

```
portfolio/
├── intent.md     ← this file
├── myportfolio/  ← Angular site (github.com/youbo28/myportfolio, deployed on Netlify)
└── backend/      ← portfolio-bot, a Cloudflare Worker (github.com/youbo28/portfolio-bot)
```

Specs live in `myportfolio/docs/specs/`. Work is tracked as GitHub issues: backend issues in portfolio-bot, frontend issues in myportfolio.

## Purpose

The personal portfolio of **Razali Ayoub** (غزالي أيوب), a Full-Stack Developer specialized in **Java Spring Boot** and **Angular**. It is live at [ayoubrazali.netlify.app](https://ayoubrazali.netlify.app).

1. **Introduce me.** Say who I am, what I do and what I care about.
2. **Show my work.** Real projects with screenshots, stacks, live links and GitHub.
3. **Show my background.** Experience, education and skills, each with a personal story.
4. **Make contact easy.** Email, contact form and social links.
5. **Talk with visitors.** A chatbot behind the mascot answers questions about me. *(planned)*
6. **Learn.** The backend is a hands-on project for LLM routing and LLM security. Its main goal is a **fallback chain** across free providers.

## Audience

- Recruiters and hiring managers (first), then freelance clients
- Developers and viewers of my YouTube channel (LEAF CODE)
- English, French, German and Arabic speakers

---

## Frontend — `myportfolio/`

### Sections
One scrolling page: Hero → About → Skills → Projects → Experience → Education → Contact.

### The guide (mascot)
- A 3D crescent moon in dark mode and a sun in light mode (three.js, lazy-loaded).
- Floating hands with no arms and an expressive mouth. Professional, not kawaii.
- **It is me**: it always speaks in the first person.
- Glides slowly and smoothly to the section being read, without overshooting or vibrating.
- **Companion mode**: when the visitor hovers, focuses or taps something marked `data-say` (skills, projects, jobs, education, form fields, social links), it flies next to that element and talks about it.
- Reacts to events: copying the email, sending the form, changing language. Switching the theme plays a sunset or moonrise.
- *(planned)* Clicking it opens the chat (see Backend). It doesn't always say "message me": it sometimes proposes something ("want to see a project?") or asks something playful ("how's your day going?").

### Other features
- **4 languages** (EN / FR / DE / AR) with Arabic RTL, through `@jsverse/transloco`. All content lives in `src/assets/i18n/*.json`.
- **Light / dark theme**, saved in `localStorage` (`portfolio-theme`).
- **Skills** as a scrolling logo marquee (Simple Icons, plus drawn glyphs where there's no brand logo).
- **Projects** with real screenshots (`src/assets/projects/*.webp`).
- **Contact form** posting to a Netlify Function (`/.netlify/functions/sendEmail`), plus a copyable email.
- **YouTube announcement** modal on the first visit only (`youtube-modal-shown`).

### Stack
Angular 21 (standalone, signals, OnPush) · plain SCSS with CSS variables · three.js · Transloco · `@fontsource` · `simple-icons` · Netlify.

---

## Backend — `backend/` (portfolio-bot) *(planned)*

The chatbot behind the mascot. It's a separate repo, so it stands on its own as a project.

### Architecture
```
Angular (Netlify) ──POST /chat──▶ Cloudflare Worker (TypeScript, free tier)
                                    │
                                    ▼
                          Cloudflare AI Gateway  ── logs, analytics, provider keys
                                    │
          Groq ──▶ Gemini ──▶ OpenRouter (free models) ──▶ Workers AI
                                    │
                    all busy ──▶ canned reply with my email
```

### Decisions
- **Runtime:** a TypeScript Cloudflare Worker on the free tier. No Spring Boot and no Heroku: the free tier doesn't expire.
- **Gateway only:** the Worker never calls a provider directly. Every model call goes through Cloudflare AI Gateway.
- **Models:** hosted free providers only: Groq, Gemini, OpenRouter free models, and Workers AI (no key needed). No self-hosting and no fine-tuning. One account per provider.
- **Fallback chain (the main goal):** in that order. If a provider is rate-limited (429), over quota, times out or returns 5xx, the next one is tried. Switching is only possible before the first word is streamed. It is built first, right after the scaffold.
- **Knowledge:** a hand-written `profile.md` in the backend repo, bundled into the Worker when it's deployed. It contains only public information and isn't synced with the frontend JSON.
- **Context:** the Worker is **stateless**. The browser keeps the chat history and sends the last few messages with each request. The Worker re-validates it: only `user` and `assistant` roles, length caps, and never a `system` message from the client. Switching models mid-chat is invisible to the visitor.
- **Language:** the bot replies in the language of the question. Canned messages use the site's language.
- **No visitor login.**

### Protection and guardrails (OWASP Top 10 for LLM Applications)
1. **CORS:** only the portfolio's domain is allowed.
2. **Per-IP rate limit:** for example, 10 messages a minute and 50 a day.
3. **Cloudflare Turnstile:** an invisible bot check.
4. **Input limits:** message length and history size, with junk input rejected.
5. **Prompt injection:**
   - normalise the text, then match patterns in all four languages
   - run **Llama Prompt Guard 2** on Groq, in parallel with the main call so it adds no wait
   - wrap the visitor's text in delimiters
   - a canary token in the system prompt
6. **Harmful content:** run **Llama Guard** on the question, in parallel with the main call.
7. **Output:** checked with code while it streams. Only my own links and email are allowed, there's no HTML, and the length is capped. There's no model check on the reply, so streaming stays instant.
8. **Limited damage:** no secrets in the prompt and no tools, so a hijacked bot can only say things.
9. **Refusals** are a light, polite canned line, never an error page.

### Secrets
Provider keys (Groq, Gemini, OpenRouter) are stored in AI Gateway's **Provider Keys**, not in the Worker. Authenticated Gateway is on, and the Worker's only secret is the gateway token `CF_AIG_TOKEN`, sent in the `cf-aig-authorization` header. It is set with `wrangler secret put` and kept in `.dev.vars` locally. Nothing secret is ever committed. `.dev.vars.example` holds placeholders.

Guardrails come **last**, after the chat works end to end and is deployed.

---

## Design principles
- Professional first, with the playful touches coming from the mascot.
- Responsive, accessible and usable with a keyboard.
- Lightweight: static frontend, serverless backend, free tiers only.
- Easy to maintain: content in JSON (frontend) and Markdown (bot).

## Non-goals
- No blog or CMS.
- No user accounts.
- No self-hosted or fine-tuned models.
- No paid infrastructure.

## Running locally

**Frontend**
```bash
cd myportfolio
npm install
npm start      # http://localhost:4200
```

**Backend** *(once it's created)*
```bash
cd backend
npm install
npx wrangler dev
```
