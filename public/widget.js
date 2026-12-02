/*!
 * Baton chat widget. Add to any page:
 *   <script src="https://YOUR-BATON-HOST/widget.js" data-business="your-business-id" defer></script>
 *
 * Optional:
 *   data-title="Chat with us"        the name in the header
 *   data-subtitle="…"                the line under it
 *   data-greeting="Hi! Ask me…"      a little note by the button, shown once per visit
 *   data-avatar="AM"                 up to 3 letters for the avatar (otherwise an icon)
 *   data-theme="tech"                terminal-style button, mono details, dot grid
 *   data-mode="light"                light or dark; by default it follows the device (visitors can switch)
 *   data-color="#0a84ff"             the main colour
 *   data-api="https://host/api"      if the API lives somewhere else
 */
(() => {
  'use strict';
  const script = document.currentScript;
  if (!script) return;
  const d = script.dataset;
  const business = d.business;
  if (!business) {
    console.warn('Baton: add data-business="your-business-id" to the widget script tag.');
    return;
  }
  const api = (d.api || new URL(script.src, location.href).origin + '/api').replace(/\/$/, '');
  const base = `${api}/businesses/${encodeURIComponent(business)}`;
  const tech = d.theme === 'tech';
  const title = d.title || 'Chat with us';
  const subtitle = d.subtitle || 'Online · replies in seconds';
  const greeting = d.greeting || '';
  const initials = (d.avatar || '').trim().slice(0, 3);
  const color = (value, fallback) => (/^#[0-9a-f]{3,8}$/i.test(value || '') ? value : fallback);
  const accent = color(d.color, tech ? '#7c5cff' : '#0a84ff');
  const accent2 = tech ? '#22d3ee' : `color-mix(in srgb, ${accent} 70%, #000)`;
  const MAX = 2000;
  const storeKey = `baton:${business}`;
  const touch = matchMedia('(pointer: coarse)').matches;
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  const MODE_KEY = 'baton:mode'; // shared with the page, so a site's own light/dark switch can drive it
  const savedMode = () => {
    try { return localStorage.getItem(MODE_KEY); } catch { return null; }
  };
  let mode = ['light', 'dark'].includes(savedMode()) ? savedMode() : ['light', 'dark'].includes(d.mode) ? d.mode : 'auto';
  const DARK = `--page: #000000; --card: #1c1c1e; --incoming: #26262a; --text: #f5f5f7; --muted: #8e8e93; --line: rgba(84, 84, 88, .55);
    --glass: rgba(22, 22, 24, .74); --shadow: 0 30px 80px -20px rgba(0, 0, 0, .9), 0 0 0 .5px rgba(255, 255, 255, .1);`;

  const store = {
    load() {
      try { return JSON.parse(sessionStorage.getItem(storeKey) || 'null') || {}; } catch { return {}; }
    },
    save(value) {
      try { sessionStorage.setItem(storeKey, JSON.stringify({ ...store.load(), ...value })); } catch { /* private mode */ }
    },
  };

  const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${body}</svg>`;
  const stroke = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
  const ICON = {
    chat: svg('<path d="M12 3.5c-4.97 0-9 3.36-9 7.5 0 2.4 1.35 4.53 3.45 5.9-.2 1.3-.85 2.45-1.9 3.35 1.95.1 3.75-.5 5.15-1.6.74.15 1.5.25 2.3.25 4.97 0 9-3.36 9-7.5S16.97 3.5 12 3.5z"/>'),
    down: svg('<path d="M6 9.5l6 6 6-6"/>', stroke),
    up: svg('<path d="M12 19V6M6 11.5L12 5.5l6 6"/>', stroke),
    expand: svg('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', stroke),
    shrink: svg('<path d="M4 14h6v6M20 10h-6V4M10 14l-7 7M14 10l7-7"/>', stroke),
    close: svg('<path d="M7 7l10 10M17 7L7 17"/>', stroke),
    code: svg('<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5"/>', stroke),
    sun: svg('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>', stroke),
    moon: svg('<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>', stroke),
    spark: svg('<path d="M12 2.8l2.1 5.1 5.1 2.1-5.1 2.1L12 17.2l-2.1-5.1L4.8 10l5.1-2.1zM18.6 15.4l.95 2.25 2.25.95-2.25.95-.95 2.25-.95-2.25-2.25-.95 2.25-.95z"/>'),
  };

  // ── UI ──────────────────────────────────────────────────────────────────
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;z-index:2147483000;right:0;bottom:0;';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
<style>
  :host {
    --accent: ${accent}; --accent-2: ${accent2};
    --grad: linear-gradient(135deg, var(--accent), var(--accent-2));
    --page: #f2f2f7; --card: #ffffff; --incoming: #e9e9eb; --text: #1c1c1e; --muted: #8e8e93; --line: rgba(60, 60, 67, .14);
    --glass: rgba(249, 249, 251, .78); --shadow: 0 30px 80px -20px rgba(0, 0, 0, .35), 0 0 0 .5px rgba(0, 0, 0, .08);
    --sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    --mono: ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Code", Menlo, Consolas, monospace;
    font: 15px/1.42 var(--sans); color: var(--text); -webkit-font-smoothing: antialiased; letter-spacing: -.01em;
  }
  @media (prefers-color-scheme: dark) { :host(:not([data-mode="light"])) { ${DARK} } }
  :host([data-mode="dark"]) { ${DARK} }
  * { box-sizing: border-box; }
  svg { display: block; width: 100%; height: 100%; fill: currentColor; }
  button { font: inherit; color: inherit; }

  /* The button that opens the chat */
  .launcher { position: fixed; right: 24px; bottom: 24px; width: 62px; height: 62px; padding: 0; border: 0; cursor: pointer;
    border-radius: 20px; color: #fff; background: var(--grad);
    box-shadow: 0 14px 34px -10px color-mix(in srgb, var(--accent) 75%, transparent), inset 0 1px 0 rgba(255,255,255,.25);
    transition: transform .25s cubic-bezier(.3, 1.4, .5, 1), border-radius .25s; }
  .launcher:hover { transform: translateY(-2px) scale(1.05); }
  .launcher:active { transform: scale(.94); }
  .launcher:focus-visible { outline: 3px solid color-mix(in srgb, var(--accent) 45%, transparent); outline-offset: 4px; }
  .launcher.open { border-radius: 50%; }
  .launcher > span { position: absolute; inset: 0; display: grid; place-items: center; transition: transform .3s ease, opacity .2s ease; }
  .launcher .icon-open svg { width: 28px; height: 28px; }
  .launcher .icon-close { opacity: 0; transform: rotate(-90deg) scale(.6); }
  .launcher .icon-close svg { width: 26px; height: 26px; }
  .launcher.open .icon-open { opacity: 0; transform: rotate(90deg) scale(.6); }
  .launcher.open .icon-close { opacity: 1; transform: none; }
  .term { font: 700 21px/1 var(--mono); letter-spacing: -.04em; }
  .term i { font-style: normal; animation: caret 1.1s steps(1) infinite; }
  .ring { position: absolute; inset: -5px; border-radius: 24px; pointer-events: none;
    border: 2px solid color-mix(in srgb, var(--accent) 55%, transparent); animation: ring 2.8s ease-out infinite; }
  .launcher.open .ring, .launcher.seen .ring { display: none; }
  .badge { position: absolute; top: -6px; right: -6px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px;
    font: 700 12px/22px var(--sans); text-align: center; color: #fff; background: #ff3b30; border: 2.5px solid var(--page); }
  .badge[hidden] { display: none; }

  .peek { position: fixed; right: 24px; bottom: 100px; max-width: 280px; padding: 12px 34px 12px 14px; border-radius: 16px;
    background: var(--glass); -webkit-backdrop-filter: saturate(180%) blur(24px); backdrop-filter: saturate(180%) blur(24px);
    box-shadow: var(--shadow); font-size: 14px; cursor: pointer; animation: rise .4s cubic-bezier(.2, .9, .3, 1.15) both; }
  .peek[hidden] { display: none; }
  .peek b { display: block; font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 2px; }
  .peek .x { position: absolute; top: 8px; right: 8px; width: 22px; height: 22px; padding: 5px; border: 0; border-radius: 50%;
    background: var(--incoming); color: var(--muted); cursor: pointer; }

  /* The chat window */
  .panel { position: fixed; right: 24px; bottom: 100px; width: 440px; height: min(700px, calc(100vh - 128px));
    display: flex; flex-direction: column; overflow: hidden; border-radius: 26px; background: var(--page); box-shadow: var(--shadow);
    transform-origin: bottom right; animation: open .34s cubic-bezier(.2, .9, .3, 1.1);
    transition: width .3s cubic-bezier(.2, .9, .3, 1), height .3s cubic-bezier(.2, .9, .3, 1); }
  .panel.wide { width: min(760px, calc(100vw - 48px)); height: min(860px, calc(100vh - 128px)); }
  .panel[hidden] { display: none; }
  .panel.tech { background-image: radial-gradient(color-mix(in srgb, var(--text) 9%, transparent) 1px, transparent 1.2px);
    background-size: 20px 20px; }

  header { position: absolute; inset: 0 0 auto; z-index: 2; display: flex; align-items: center; gap: 12px; padding: 14px 14px 14px 16px;
    background: var(--glass); -webkit-backdrop-filter: saturate(180%) blur(24px); backdrop-filter: saturate(180%) blur(24px);
    border-bottom: .5px solid var(--line); }
  .avatar { position: relative; flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center;
    color: #fff; background: var(--grad); font: 650 16px/1 var(--sans); letter-spacing: 0; }
  .avatar svg { width: 22px; height: 22px; }
  .avatar::after { content: ''; position: absolute; right: 0; bottom: 0; width: 12px; height: 12px; border-radius: 50%;
    background: #34c759; border: 2.5px solid var(--card); }
  .heading { flex: 1; min-width: 0; }
  .heading strong { display: block; font-size: 16.5px; font-weight: 650; letter-spacing: -.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .heading small { display: block; font-size: 12.5px; color: var(--muted); }
  .tech .heading small { font-family: var(--mono); font-size: 11.5px; letter-spacing: 0; }
  .tool { flex: none; width: 32px; height: 32px; padding: 8px; border: 0; border-radius: 50%; cursor: pointer; color: var(--muted);
    background: color-mix(in srgb, var(--text) 7%, transparent); transition: background .15s, color .15s; }
  .tool:hover { color: var(--text); background: color-mix(in srgb, var(--text) 12%, transparent); }

  .log { flex: 1; overflow-y: auto; padding: 84px 18px 12px; display: flex; flex-direction: column; overscroll-behavior: contain; }
  .stamp { align-self: center; margin: 8px 0 6px; font-size: 11.5px; font-weight: 600; color: var(--muted); }
  .stamp span { font-weight: 400; }
  .tech .stamp { font-family: var(--mono); font-weight: 500; letter-spacing: 0; }
  .msg { display: flex; flex-direction: column; align-items: flex-start; max-width: 80%; margin-top: 12px; animation: msg .34s cubic-bezier(.2, .9, .3, 1.2) both; }
  .wide .msg { max-width: 70%; }
  .msg.cont { margin-top: 3px; }
  .who { display: flex; align-items: center; gap: 6px; margin: 0 0 4px 12px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .tag { padding: 1px 6px; border-radius: 6px; font: 600 10px/1.5 var(--mono); letter-spacing: .04em; text-transform: uppercase;
    color: var(--accent); background: color-mix(in srgb, var(--accent) 13%, transparent); }
  .bubble { padding: 9px 14px; border-radius: 20px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15.5px; }
  .bubble a { color: inherit; text-underline-offset: 2px; }
  .msg.bot .bubble { background: var(--incoming); }
  .msg.owner .bubble { background: var(--card); box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--accent) 55%, transparent); }
  .msg.visitor { align-self: flex-end; align-items: flex-end; transform-origin: bottom right; }
  .msg.visitor .bubble { color: #fff; background: var(--grad); }
  .msg.bot:not(.cont) .bubble, .msg.owner:not(.cont) .bubble { border-top-left-radius: 8px; }
  .msg.visitor:not(.cont) .bubble { border-top-right-radius: 8px; }
  .receipt { margin: 3px 6px 0 0; font-size: 11px; font-weight: 500; color: var(--muted); }
  .receipt.failed { color: #ff3b30; }
  .msg.system { align-self: center; align-items: center; max-width: 100%; margin: 14px 0 4px; }
  .msg.system .bubble { padding: 0; font-size: 12.5px; color: var(--muted); background: none; text-align: center; }
  .tech .msg.system .bubble { font-family: var(--mono); font-size: 11.5px; letter-spacing: 0; }

  .typing { align-self: flex-start; display: flex; gap: 5px; margin-top: 12px; padding: 13px 15px; border-radius: 20px;
    border-top-left-radius: 8px; background: var(--incoming); animation: msg .3s cubic-bezier(.2, .9, .3, 1.2) both; }
  .typing[hidden] { display: none; }
  .typing i { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); animation: dots 1.3s infinite ease-in-out; }
  .typing i:nth-child(2) { animation-delay: .18s; }
  .typing i:nth-child(3) { animation-delay: .36s; }

  .chips { display: flex; gap: 8px; padding: 4px 18px 12px; overflow-x: auto; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chips:empty { display: none; }
  .chips button { flex: none; padding: 8px 14px; border-radius: 999px; cursor: pointer; font-size: 14px; font-weight: 550;
    color: var(--accent); background: var(--card); border: 0; box-shadow: 0 0 0 1px var(--line), 0 2px 8px -4px rgba(0,0,0,.15);
    animation: msg .34s cubic-bezier(.2, .9, .3, 1.2) both; transition: transform .15s, background .15s, color .15s; }
  .chips button:hover { color: #fff; background: var(--accent); }
  .chips button:active { transform: scale(.95); }

  .composer { padding: 10px 14px calc(12px + env(safe-area-inset-bottom)); background: var(--glass);
    -webkit-backdrop-filter: saturate(180%) blur(24px); backdrop-filter: saturate(180%) blur(24px); border-top: .5px solid var(--line); }
  form { display: flex; align-items: flex-end; gap: 8px; padding: 5px 5px 5px 16px; border-radius: 22px; background: var(--card);
    box-shadow: 0 0 0 1px var(--line); transition: box-shadow .2s; }
  form:focus-within { box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--accent) 70%, transparent), 0 0 0 5px color-mix(in srgb, var(--accent) 14%, transparent); }
  textarea { flex: 1; min-width: 0; max-height: 168px; padding: 7px 0; border: 0; outline: 0; resize: none; background: none;
    color: var(--text); font: 15.5px/1.4 var(--sans); letter-spacing: -.01em; }
  textarea::placeholder { color: var(--muted); }
  .send { flex: none; width: 34px; height: 34px; padding: 7px; border: 0; border-radius: 50%; cursor: pointer; color: #fff;
    background: var(--grad); transition: transform .2s cubic-bezier(.3, 1.4, .5, 1), opacity .2s; }
  .send:disabled { opacity: .3; cursor: default; transform: scale(.88); }
  .meta { display: flex; justify-content: space-between; gap: 8px; padding: 7px 6px 0; font-size: 11px; color: var(--muted); }
  .meta .hint, .meta .count { font-family: var(--mono); letter-spacing: 0; }
  .meta .count[hidden] { display: none; }
  .meta .count.full { color: #ff3b30; }
  .meta b { font-weight: 650; }

  @keyframes open { from { opacity: 0; transform: translateY(16px) scale(.94); } }
  @keyframes msg { from { opacity: 0; transform: translateY(10px) scale(.96); } }
  @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
  @keyframes dots { 0%, 60%, 100% { opacity: .35; transform: none; } 30% { opacity: .9; transform: translateY(-4px); } }
  @keyframes caret { 50% { opacity: 0; } }
  @keyframes ring { 0% { opacity: .9; transform: scale(.92); } 70%, 100% { opacity: 0; transform: scale(1.25); } }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
  @media (max-width: 520px) {
    .panel, .panel.wide { right: 0; bottom: 0; width: 100vw; height: 100dvh; border-radius: 0; }
    header { padding-top: calc(14px + env(safe-area-inset-top)); }
    .log { padding-top: calc(84px + env(safe-area-inset-top)); }
    .launcher.open, .peek, .expand { display: none; }
  }
</style>
<div class="peek" hidden role="button" tabindex="0"><b></b><span class="peek-text"></span>
  <button class="x" type="button" aria-label="Dismiss">${ICON.close}</button></div>
<button class="launcher" type="button" aria-label="Open chat">
  <span class="icon-open">${tech ? '<span class="term">&gt;<i>_</i></span>' : ICON.chat}</span>
  <span class="icon-close">${ICON.down}</span>
  <span class="ring"></span><span class="badge" hidden></span>
</button>
<section class="panel${tech ? ' tech' : ''}" role="dialog" hidden>
  <header>
    <div class="avatar"></div>
    <div class="heading"><strong class="title"></strong><small class="subtitle"></small></div>
    <button class="tool mode" type="button"></button>
    <button class="tool expand" type="button" aria-label="Make the chat bigger">${ICON.expand}</button>
    <button class="tool close" type="button" aria-label="Close chat">${ICON.close}</button>
  </header>
  <div class="log" role="log" aria-live="polite"><div class="typing" hidden aria-label="Typing"><i></i><i></i><i></i></div></div>
  <div class="chips"></div>
  <div class="composer">
    <form><textarea rows="1" maxlength="${MAX}" placeholder="Message" aria-label="Message"></textarea>
      <button class="send" type="submit" aria-label="Send" disabled>${ICON.up}</button></form>
    <div class="meta"><span class="hint">${touch ? '' : '⏎ send · ⇧⏎ new line'}</span><span class="count" hidden></span><span>Powered by <b>Baton</b></span></div>
  </div>
</section>`;

  const $ = (selector) => root.querySelector(selector);
  const launcher = $('.launcher');
  const badge = $('.badge');
  const peek = $('.peek');
  const panel = $('.panel');
  const log = $('.log');
  const typing = $('.typing');
  const chips = $('.chips');
  const form = $('form');
  const input = $('textarea');
  const sendButton = $('.send');
  const counter = $('.count');
  const expand = $('.expand');
  const modeButton = $('.mode');
  $('.title').textContent = title;
  $('.subtitle').textContent = tech ? `● ${subtitle}` : subtitle;
  panel.setAttribute('aria-label', title);
  if (initials) $('.avatar').textContent = initials;
  else $('.avatar').innerHTML = tech ? ICON.code : ICON.spark;

  // ── State ───────────────────────────────────────────────────────────────
  let conversationId = store.load().conversationId || null;
  let seen = 0; // the newest event received (shown, or waiting its turn)
  let stream = null;
  let poller = null;
  let starting = null;
  let last = null; // who sent the newest message, to group a run of messages
  let unread = 0;
  let queue = Promise.resolve(); // messages are shown one at a time, in order
  /** The visitor's messages already on screen, waiting for the server's copy (which is then skipped). */
  const mine = [];
  /** Set from the moment the visitor sends until the assistant's answer is on screen. */
  let awaiting = null;
  let receipt = null;

  const sleepUntil = (at) => new Promise((resolve) => setTimeout(resolve, Math.max(0, at - Date.now())));
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  // How a reply "feels": a beat to read the message, then typing for about as long as a quick typist would need.
  const READ_MS = 300;
  const typingMs = (text) => Math.min(1500, 450 + String(text).length * 8);

  /** Text with links made clickable, without ever parsing it as HTML. */
  function fill(el, text) {
    String(text).split(/(https?:\/\/[^\s<>"')]+)/g).forEach((part, i) => {
      if (i % 2 === 1) {
        const a = document.createElement('a');
        a.href = part;
        a.textContent = part;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        el.append(a);
      } else if (part) {
        el.append(document.createTextNode(part));
      }
    });
  }

  const scrollDown = () => log.scrollTo({ top: log.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  function setTyping(on) {
    typing.hidden = !on;
    if (on) {
      log.append(typing); // always last
      scrollDown();
    }
  }

  function setReceipt(row, text, failed = false) {
    receipt?.remove();
    receipt = null;
    if (!row) return;
    receipt = document.createElement('div');
    receipt.className = `receipt${failed ? ' failed' : ''}`;
    receipt.textContent = text;
    row.append(receipt);
  }

  // ── Showing messages ────────────────────────────────────────────────────
  function receive(e) {
    if (!e || typeof e.id !== 'number' || e.id <= seen) return;
    seen = e.id;
    // Already shown the moment it was sent.
    if (e.from === 'visitor' && mine.length && mine[0].text === e.text) {
      mine.shift();
      return;
    }
    queue = queue.then(() => show(e)).catch(() => undefined);
  }

  async function show(e) {
    // The assistant's answer to what the visitor just asked: read it, type for a moment, then reply.
    // A person's messages (and everything while a person has the chat) appear the moment they're sent.
    const waitingFor = awaiting;
    if (e.from === 'bot' && waitingFor) {
      const readAt = waitingFor.since + READ_MS;
      await sleepUntil(readAt);
      if (receipt && waitingFor.row && receipt.parentNode === waitingFor.row) receipt.textContent = 'Read';
      setTyping(true);
      await sleepUntil(Math.max(Date.now() + 250, readAt + typingMs(e.text)));
      if (awaiting === waitingFor) awaiting = null;
      setTyping(false);
    }
    if (e.from !== 'visitor') setReceipt(null);
    append(e);
  }

  function append(e) {
    if (!log.querySelector('.stamp')) {
      const stamp = document.createElement('div');
      stamp.className = 'stamp';
      const at = e.at ? new Date(e.at) : new Date();
      const day = at.toDateString() === new Date().toDateString() ? 'Today' : at.toLocaleDateString();
      stamp.append(`${day} `);
      const t = document.createElement('span');
      t.textContent = time.format(at);
      stamp.append(t);
      log.insertBefore(stamp, typing);
    }
    const key = `${e.from}:${e.name || ''}`;
    const row = document.createElement('div');
    row.className = `msg ${e.from}`;
    if (key === last && e.from !== 'system') row.classList.add('cont');
    else if (e.from === 'bot' || e.from === 'owner') row.append(label(e));
    last = key;
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    fill(bubble, e.text);
    row.append(bubble);
    log.insertBefore(row, typing);
    scrollDown();
    if (e.from === 'bot') showChips(e.options);
    else if (e.from !== 'system') showChips(null);
    if (panel.hidden && (e.from === 'bot' || e.from === 'owner')) setUnread(unread + 1);
    return row;
  }

  /** Who's talking, so a visitor always knows whether it's the assistant or a person. */
  function label(e) {
    const who = document.createElement('div');
    who.className = 'who';
    const name = document.createElement('span');
    name.textContent = e.from === 'owner' ? e.name || 'Team' : 'Assistant';
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = e.from === 'owner' ? 'Person' : 'AI';
    who.append(name, tag);
    return who;
  }

  function showChips(options) {
    chips.textContent = '';
    (options || []).forEach((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.label;
      b.style.animationDelay = `${i * 60}ms`;
      b.addEventListener('click', () => choose(o));
      chips.append(b);
    });
  }

  function setUnread(n) {
    unread = n;
    badge.hidden = !n;
    badge.textContent = n > 9 ? '9+' : String(n);
  }

  // ── Server ──────────────────────────────────────────────────────────────
  function request(path, body) {
    return fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
  }

  function start() {
    starting ||= (async () => {
      awaiting = { since: Date.now() - READ_MS }; // nothing to read yet: just type the greeting
      const res = await request('/conversations');
      if (!res.ok) throw new Error(`Couldn't start a chat (${res.status})`);
      conversationId = (await res.json()).conversationId;
      seen = 0;
      last = null;
      mine.length = 0;
      log.replaceChildren(typing);
      store.save({ conversationId });
      listen();
    })()
      .catch((e) => {
        awaiting = null;
        throw e;
      })
      .finally(() => (starting = null));
    return starting;
  }

  function restart() {
    stream?.close();
    stream = null;
    conversationId = null;
    return start();
  }

  function listen() {
    stream?.close();
    stream = new EventSource(`${base}/conversations/${conversationId}/stream?after=${seen}`);
    stream.onmessage = (m) => {
      try { receive(JSON.parse(m.data)); } catch { /* ignore a bad event */ }
    };
    stream.onopen = stopPolling;
    stream.onerror = startPolling;
  }

  // If the live stream drops (some proxies block it), poll until it's back.
  function startPolling() {
    poller ||= setInterval(catchUp, 4000);
  }
  function stopPolling() {
    clearInterval(poller);
    poller = null;
  }
  async function catchUp() {
    if (!conversationId) return;
    const res = await fetch(`${base}/conversations/${conversationId}/events?after=${seen}`).catch(() => null);
    if (!res) return;
    if (res.status === 404) {
      stopPolling();
      await restart();
      return;
    }
    if (res.ok) (await res.json()).data.forEach(receive);
  }

  /** Shows the visitor's message straight away, then sends it. */
  async function say(text, path, body) {
    if (!conversationId) await start().catch(() => undefined);
    const row = append({ from: 'visitor', text });
    setReceipt(row, 'Sending…');
    const sent = { text };
    mine.push(sent);
    awaiting = { since: Date.now(), row };
    try {
      if (!conversationId) throw new Error('No chat');
      let res = await request(`/conversations/${conversationId}${path}`, body);
      if (res.status === 404) {
        // The chat expired (Baton restarted): start a new one, keeping the message on screen.
        await restart();
        log.insertBefore(row, typing);
        mine.push(sent);
        awaiting = { since: Date.now(), row };
        res = await request(`/conversations/${conversationId}${path}`, body);
      }
      if (!res.ok) throw new Error(`Send failed (${res.status})`);
      if (receipt?.parentNode === row && receipt.textContent === 'Sending…') receipt.textContent = 'Delivered';
      const result = await res.json();
      // A person has the chat, or is checking the assistant's draft: no typing dots, their reply comes when it comes.
      if (result.waiting) awaiting = null;
      // Goodbyes have been said: the assistant read this one, and lets it be.
      if (result.quiet) {
        awaiting = null;
        if (receipt?.parentNode === row) receipt.textContent = 'Read';
      }
    } catch {
      awaiting = null;
      const i = mine.indexOf(sent);
      if (i >= 0) mine.splice(i, 1);
      setReceipt(row, 'Not delivered. Please try again.', true);
      return;
    }
    await catchUp(); // in case the stream is slow or blocked
  }

  // ── Wiring ──────────────────────────────────────────────────────────────
  async function open() {
    panel.hidden = false;
    peek.hidden = true;
    store.save({ opened: true });
    launcher.classList.add('open', 'seen');
    launcher.setAttribute('aria-label', 'Close chat');
    setUnread(0);
    if (!touch) input.focus();
    scrollDown();
    if (!conversationId) {
      await start().catch(() => append({ from: 'system', text: "Couldn't connect. Please try again in a moment." }));
    } else if (!stream) listen();
  }

  function close() {
    panel.hidden = true;
    launcher.classList.remove('open');
    launcher.setAttribute('aria-label', 'Open chat');
  }

  function grow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 168)}px`;
    const n = input.value.length;
    sendButton.disabled = !input.value.trim();
    counter.hidden = n < MAX * 0.8;
    counter.textContent = `${n}/${MAX}`;
    counter.classList.toggle('full', n >= MAX);
  }

  function submit() {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    grow();
    void say(text, '/messages', { text });
  }

  function choose(option) {
    showChips(null);
    void say(option.label, '/choices', { questionId: option.questionId });
  }

  launcher.addEventListener('click', () => (panel.hidden ? open() : close()));
  $('.close').addEventListener('click', close);
  expand.addEventListener('click', () => {
    const wide = panel.classList.toggle('wide');
    expand.innerHTML = wide ? ICON.shrink : ICON.expand;
    expand.setAttribute('aria-label', wide ? 'Make the chat smaller' : 'Make the chat bigger');
    store.save({ wide });
  });
  if (store.load().wide) expand.click();

  // Light or dark: follows the device until the visitor (or the page) picks one.
  function applyMode() {
    if (mode === 'auto') delete host.dataset.mode;
    else host.dataset.mode = mode;
    const dark = mode === 'dark' || (mode === 'auto' && prefersDark.matches);
    modeButton.innerHTML = dark ? ICON.sun : ICON.moon;
    modeButton.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }
  modeButton.addEventListener('click', () => {
    mode = host.dataset.mode === 'dark' || (!host.dataset.mode && prefersDark.matches) ? 'light' : 'dark';
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* private mode */ }
    applyMode();
  });
  prefersDark.addEventListener('change', applyMode);
  window.addEventListener('baton:mode', (event) => {
    if (['light', 'dark', 'auto'].includes(event.detail)) {
      mode = event.detail;
      applyMode();
    }
  });
  applyMode();
  if (store.load().opened) launcher.classList.add('seen');
  input.addEventListener('input', grow);
  input.addEventListener('keydown', (event) => {
    // Enter sends on a keyboard; on phones Enter adds a line and the button sends.
    if (event.key === 'Enter' && !event.shiftKey && !touch && !event.isComposing) {
      event.preventDefault();
      submit();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });

  // A small hello by the button, once per visit.
  if (greeting && !store.load().opened) {
    $('.peek b').textContent = title;
    $('.peek-text').textContent = greeting;
    setTimeout(() => panel.hidden && (peek.hidden = false), 2500);
    peek.addEventListener('click', (event) => {
      peek.hidden = true;
      if (!event.target.closest('.x')) open();
      else store.save({ opened: true });
    });
    peek.addEventListener('keydown', (event) => event.key === 'Enter' && open());
  }
})();
