// Teacher's Pet on the web, for Android phones and any browser. Same server, classes and notes as the iPhone app.
import { api, openAccount, resetSession } from "./api.js";
import * as S from "./study.js";
import { sampleClass } from "./sample.js";

const APP_URL = location.origin + location.pathname;
const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const state = {
  me: null,
  classes: null,      // from the server
  details: {},        // class id -> full class (notes, transcript)
  error: null,
  wotd: 0,
  revealed: false,
  quiz: null,
  wordsFilter: "all",
  wordsQuery: "",
  open: null,         // the word open in the list
  pendingEmail: null,
  signIn: null,       // { email } once a sign-in code is on its way
  installPrompt: null,
  busy: false,
};

// MARK: Icons

const icon = {
  today: '<svg viewBox="0 0 24 24"><path d="M3 18h18M5 21h14M7.5 18a4.5 4.5 0 0 1 9 0M12 6V3M4.9 9.4 3 8M19.1 9.4 21 8M6.8 6.8 5.5 5M17.2 6.8 18.5 5"/></svg>',
  classes: '<svg viewBox="0 0 24 24"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v0A1.5 1.5 0 0 0 6.5 21H19M5 4.5v15"/></svg>',
  words: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="m9 15 3-8 3 8M10.2 12.5h3.6"/></svg>',
  friends: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9" r="2.5"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5M15.5 14.2c2.6-.3 4.8 1 5.5 4"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" class="fill"><path d="M4 9h3.5L12 5v14l-4.5-4H4z"/><path class="line" d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.5 7.5 0 0 1 0 10.4"/></svg>',
  slow: '<svg viewBox="0 0 24 24" class="fill"><path d="M3 15.5a7.5 6.8 0 0 1 15 0z"/><circle cx="20.2" cy="13" r="2.2"/><rect x="4.6" y="14.5" width="3.2" height="4" rx="1.3"/><rect x="13" y="14.5" width="3.2" height="4" rx="1.3"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>',
  bookmarked: '<svg viewBox="0 0 24 24" class="fill"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12v7.5h14V12"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v4h4"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>',
};

// MARK: Pieces

const eyebrow = (text) => `<p class="eyebrow">${esc(text)}</p>`;

function tiles(text, size = "m") {
  const chars = [...text].filter((c) => c.trim());
  return `<span class="tiles tiles-${size}" lang="zh-CN">${chars.map((c) => `<span class="tile"><span>${esc(c)}</span></span>`).join("")}</span>`;
}

function speakPair(text, { cantonese = false, small = false } = {}) {
  const arg = esc(JSON.stringify({ text, cantonese }));
  return `<span class="speak-pair${small ? " small" : ""}${cantonese ? " jade" : ""}">
    <button class="round" data-act="speak" data-arg="${arg}" aria-label="Read aloud">${icon.speaker}</button>
    <button class="round" data-act="speak-slow" data-arg="${arg}" aria-label="Read slowly">${icon.slow}</button>
  </span>`;
}

const speakOne = (text, cantonese = false) =>
  `<button class="round small${cantonese ? " jade" : ""}" data-act="speak" data-arg="${esc(JSON.stringify({ text, cantonese }))}" aria-label="Read aloud">${icon.speaker}</button>`;

/** The word in red inside its example sentence. */
function marked(sentence, word) {
  const at = sentence.indexOf(word);
  if (!word || at < 0) return esc(sentence);
  return `${esc(sentence.slice(0, at))}<em>${esc(word)}</em>${esc(sentence.slice(at + word.length))}`;
}

function weekSeals(size = "") {
  const days = S.lastSeven();
  return `<div class="seals ${size}" role="img" aria-label="${days.filter(Boolean).length} of the last 7 days done">${days.map((done, i) => {
    if (!done) return `<span class="seal back"></span>`;
    const dots = i + 1;
    return `<span class="seal"><span class="dots d${dots}">${"<i></i>".repeat(dots)}</span></span>`;
  }).join("")}</div>`;
}

function toast(message, kind = "") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  document.body.append(el);
  setTimeout(() => el.classList.add("out"), 3200);
  setTimeout(() => el.remove(), 3700);
}

const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
const fmtTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
function when(iso) {
  const d = new Date(iso);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today) / 86_400_000);
  const day = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : fmtDay.format(d);
  return `${day}, ${fmtTime.format(d)}`;
}

// MARK: Classes

function allClasses() {
  const list = [...(state.classes ?? [])];
  if (S.data.sample) list.push({ ...sampleClass, starts_at: S.data.sample, duration_minutes: 20, people: [], materials: [] });
  return list.sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
}

function nextClass() {
  const now = Date.now();
  return (state.classes ?? [])
    .filter((c) => Date.parse(c.starts_at) + c.duration_minutes * 60_000 > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
}

function statusLine(c) {
  if (c.sample) return "Sample class · notes ready";
  switch (c.status) {
    case "scheduled": return c.detail || (c.meet_url ? "The notetaker will join the call" : "Scheduled");
    case "inCall": return c.detail || "The notetaker is in the class";
    case "transcribing": return c.detail || "Writing the transcript…";
    case "processing": return c.notes_progress ? `Writing notes… ${c.notes_progress.toLocaleString()} characters` : "Writing notes…";
    case "ready": return "Notes ready";
    case "transcribed": return "Transcript ready · notes not written yet";
    case "failed": return c.error || "Something went wrong";
    default: return c.materials?.length ? "Files added · notes not written yet" : "Add the teacher's files to write notes";
  }
}
const busyStatus = (c) => ["inCall", "transcribing", "processing"].includes(c.status);

let syncing = null;
async function sync({ quiet = true } = {}) {
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      const [me, list] = await Promise.all([api.get("me"), api.get("classes")]);
      state.me = me;
      loadFriends({ quiet: true });
      state.classes = list.classes ?? [];
      S.noteClassDates(state.classes);
      state.error = null;
      const ids = new Set(state.classes.map((c) => c.id));
      for (const id of Object.keys(S.data.applied)) if (id !== "sample" && !ids.has(id)) S.forgetClass(id);
      for (const c of state.classes) {
        if (c.status === "ready" && S.data.applied[c.id] !== c.notes_version) {
          const full = await api.get(`classes/${c.id}`);
          state.details[c.id] = full;
          S.applyNotes(full);
        }
      }
    } catch (error) {
      state.error = error.message;
      if (!quiet) toast(error.message, "bad");
    } finally {
      syncing = null;
    }
    render({ background: true });
  })();
  return syncing;
}

async function loadClass(id) {
  if (id === "sample") return;
  try {
    const full = await api.get(`classes/${id}`);
    state.details[id] = full;
    const i = (state.classes ?? []).findIndex((c) => c.id === id);
    if (i >= 0) state.classes[i] = { ...state.classes[i], ...full };
    if (full.status === "ready") S.applyNotes(full);
  } catch (error) {
    state.details[id] = { error: error.message };
  }
  render({ background: true });
}

// MARK: Screens

function todayScreen() {
  const streak = S.streak();
  const next = nextClass();
  const words = S.wordsOfTheDay();
  const all = Object.keys(S.data.words).length;
  const total = Object.values(S.data.words).filter(S.isShown).length;
  const quizSize = total ? S.buildQuiz("daily").length : 0;
  const { due, newCount } = S.practiseToday();
  const saved = Object.values(S.data.words).filter((w) => w.starred && S.isShown(w)).length
    + Object.values(S.data.phrases).filter((p) => p.starred && S.isShown(p)).length;

  let test;
  if (all && !total) {
    test = `<article class="card">
      ${eyebrow("Daily test")}
      <h2 class="display">Every word is set to Don't show.</h2>
      <p class="soft">Bring some back to build your test.</p>
      <button class="button ghost" data-act="hidden-words">Hidden words</button>
    </article>`;
  } else if (!total) {
    test = `<article class="card">
      ${eyebrow("Daily test")}
      <h2 class="display">Your daily test is built from your classes.</h2>
      <p class="soft">Add a class, or try the sample class to see how it works.</p>
      <div class="stack">
        <a class="button" href="#/add">Add a class</a>
        <button class="button ghost" data-act="add-sample">Try the sample class</button>
      </div>
    </article>`;
  } else if (S.doneToday()) {
    test = `<article class="card done">
      ${eyebrow("Daily test")}
      <div class="big-line"><span class="big">今日完成</span></div>
      <p class="romanization">jīnrì wánchéng</p>
      <p class="soft">Done for today. Come back tomorrow to keep the streak.</p>
      <div class="row-buttons">
        <button class="button ghost" data-act="quiz" data-arg="daily">Practise again</button>
        ${saved ? `<button class="button ghost" data-act="quiz" data-arg="saved">Saved drill · ${saved}</button>` : ""}
      </div>
    </article>`;
  } else {
    const parts = [];
    if (due) parts.push(`${due} to review`);
    if (newCount && !due) parts.push(quizSize <= newCount ? "All new" : `${Math.min(newCount, quizSize)} new`);
    else if (newCount) parts.push(`${Math.min(newCount, Math.max(0, quizSize - due))} new`);
    parts.push(`about ${Math.max(1, Math.round(quizSize * 0.3))} minute${quizSize * 0.3 >= 1.5 ? "s" : ""}`);
    test = `<article class="card">
      ${eyebrow("Daily test")}
      <div class="big-line"><span class="big num">${quizSize}</span><span class="big-label">${quizSize === 1 ? "question" : "words to practise today"}</span></div>
      <p class="soft">${esc(parts.join(" · "))}</p>
      <button class="button" data-act="quiz" data-arg="daily">Start today's test</button>
      ${saved ? `<button class="link center" data-act="quiz" data-arg="saved">Saved drill · ${saved}</button>` : ""}
    </article>`;
  }

  return `<section class="screen today">
    <header class="streak-head">
      <h1 class="streak-line"><span class="streak-num">${streak}</span> <span>day streak</span></h1>
      <div class="streak-row">${weekSeals()}<a class="add-link" href="#/add">${icon.plus}<span>Add a class</span></a></div>
    </header>
    ${next ? `<a class="card next" href="#/class/${next.id}">
        ${eyebrow("Next class")}
        <p class="next-when">${esc(when(next.starts_at))}</p>
        <p class="next-title">${esc(next.title)}</p>
        <p class="soft small">${esc(statusLine(next))}</p>
      </a>` : ""}
    ${test}
    ${friendStreaksCard()}
    ${state.me && !signedIn() ? signInCard() : ""}
    ${words.length ? wordsOfTheDayCard(words) : ""}
    ${state.error && !state.classes ? `<p class="note bad">${esc(state.error)}</p>` : ""}
  </section>`;
}

function wordsOfTheDayCard(words) {
  const index = Math.min(state.wotd, words.length - 1);
  const w = words[index];
  const revealed = state.revealed;
  const reading = w.exPy;
  return `<article class="card wotd">
    <div class="card-head">${eyebrow(words.length === 1 ? "Word of the day" : "Words of the day")}
      <span class="card-tools"><button class="icon-button" data-act="hide-wotd" data-arg="${esc(w.hanzi)}" aria-label="Don't show ${esc(w.hanzi)}">${icon.eyeOff}</button><button class="icon-button${w.starred ? " on" : ""}" data-act="star-word" data-arg="${esc(w.hanzi)}" aria-label="${w.starred ? "Saved" : "Save"}">${w.starred ? icon.bookmarked : icon.bookmark}</button></span>
    </div>
    <div class="wotd-page" data-swipe="wotd">
      <div class="wotd-word">
        <button class="plain" data-act="reveal">${tiles(w.hanzi, [...w.hanzi].length > 3 ? "s" : "l")}</button>
        <div class="wotd-side">
          <p class="romanization big-py">${esc(w.pinyin)}</p>
          ${revealed ? `<p class="meaning">${esc(w.meaning)}</p>` : `<button class="reveal" data-act="reveal">Tap to reveal</button>`}
          ${speakPair(w.hanzi)}
        </div>
      </div>
      ${w.exZh ? `<div class="example">
        <div class="example-text">
          <p class="hanzi-line" lang="zh-CN">${marked(w.exZh, w.hanzi)}</p>
          ${reading ? `<p class="romanization">${esc(reading)}</p>` : ""}
          ${revealed && w.exEn ? `<p class="english">${esc(w.exEn)}</p>` : ""}
        </div>
        ${speakOne(w.exZh)}
      </div>` : ""}
      ${revealed && w.canto && w.canto !== w.hanzi ? `<div class="canto"><span class="yue">粵</span><span class="hanzi-line" lang="zh-HK">${esc(w.canto)}</span><span class="romanization">${esc(w.jyut)}</span><span class="soft small">in Cantonese</span>${speakOne(w.canto, true)}</div>` : ""}
    </div>
    ${words.length > 1 ? `<div class="pager">
      <button class="round arrow" data-act="wotd" data-arg="-1" ${index === 0 ? "disabled" : ""} aria-label="Previous word">${icon.left}</button>
      <span class="dots-row">${words.map((_, i) => `<i class="${i === index ? "on" : ""}"></i>`).join("")}</span>
      <button class="round arrow" data-act="wotd" data-arg="1" ${index === words.length - 1 ? "disabled" : ""} aria-label="Next word">${icon.right}</button>
    </div>` : ""}
    ${wotdNote()}
  </article>`;
}

/** After "Don't show" on a word of the day: a moment's note with Undo. */
function wotdNote() {
  const w = state.wotdHidden && S.data.words[state.wotdHidden];
  if (!w || !w.hidden) return "";
  return `<p class="wotd-note" role="status">${icon.eyeOff}<span>${esc(w.hanzi)} (${esc(w.pinyin)}) won't show again</span><button class="link" data-act="unhide-wotd" data-arg="${esc(w.hanzi)}">Undo</button></p>`;
}

function classesScreen() {
  const list = allClasses();
  const now = Date.now();
  const coming = list.filter((c) => !c.sample && Date.parse(c.starts_at) + c.duration_minutes * 60_000 > now).reverse();
  const past = list.filter((c) => !coming.includes(c));
  const row = (c) => {
    const d = new Date(c.starts_at);
    return `<a class="class-row" href="#/class/${esc(c.id)}">
      <span class="date-tile"><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(undefined, { month: "short" }))}</small></span>
      <span class="class-text"><span class="class-title">${esc(c.title)}</span>
        <span class="class-status ${c.status === "failed" ? "bad" : busyStatus(c) ? "busy" : ""}">${S.isHiddenClass(c.id) ? `<span class="hidden-mark" aria-label="Not in your tests">${icon.eyeOff}</span>` : ""}${esc(statusLine(c))}</span></span>
      ${icon.right}
    </a>`;
  };
  return `<section class="screen">
    <header class="screen-head"><h1>Classes</h1><a class="button small" href="#/add">${icon.plus}Add</a></header>
    ${state.classes === null && !state.error ? `<p class="soft">Loading your classes…</p>` : ""}
    ${state.error && state.classes === null ? `<p class="note bad">${esc(state.error)} <button class="link" data-act="sync">Try again</button></p>` : ""}
    ${coming.length ? `<h2 class="group">Coming up</h2><div class="list card flat">${coming.map(row).join("")}</div>` : ""}
    ${past.length ? `<h2 class="group">Past</h2><div class="list card flat">${past.map(row).join("")}</div>` : ""}
    ${state.classes && !list.length ? `<article class="card empty">
        <p class="display">No classes yet.</p>
        <p class="soft">Paste a Google Meet link and a notetaker joins your class, listens and writes the notes. Or add the teacher's slides.</p>
        <a class="button" href="#/add">Add a class</a>
        <button class="button ghost" data-act="add-sample">Try the sample class</button>
      </article>` : ""}
    <form class="card flat join" data-form="join">
      <label for="join-code">Got a class code from a classmate?</label>
      <div class="inline"><input id="join-code" name="code" placeholder="K7QM-X4PA" autocomplete="off" autocapitalize="characters" required><button class="button small">Join</button></div>
    </form>
  </section>`;
}

function classScreen(id) {
  const base = allClasses().find((c) => c.id === id);
  const full = id === "sample" ? base : state.details[id];
  if (!base && !full) {
    if (state.classes === null) return `<section class="screen"><p class="soft">Loading…</p></section>`;
    return `<section class="screen"><a class="back" href="#/classes">${icon.left}Classes</a><p class="note">This class isn't in your list any more.</p></section>`;
  }
  const c = { ...base, ...(full && !full.error ? full : {}) };
  const notes = c.notes;
  const people = (c.people ?? []).filter((p) => !p.me).map((p) => p.name);
  const actions = [];
  if (c.status === "failed") actions.push(`<button class="button small" data-act="retry" data-arg="${esc(id)}">Try again</button>`);
  if (!c.sample && ["draft", "transcribed"].includes(c.status) && (c.materials?.length || c.has_recording || c.segment_count)) {
    actions.push(`<button class="button small" data-act="write-notes" data-arg="${esc(id)}">Write the notes</button>`);
  }

  const vocab = notes?.vocab ?? [];
  return `<section class="screen class">
    <a class="back" href="#/classes">${icon.left}Classes</a>
    <header class="class-head">
      <h1>${esc(c.title)}</h1>
      <p class="soft">${esc(when(c.starts_at))} · ${c.duration_minutes} min${people.length ? ` · with ${esc(people.join(", "))}` : ""}</p>
      ${c.meet_url ? `<a class="soft small link-out" href="${esc(c.meet_url)}" target="_blank" rel="noopener">${esc(c.meet_url.replace(/^https:\/\//, ""))}</a>` : ""}
    </header>
    <div class="status-card ${c.status === "failed" ? "bad" : busyStatus(c) ? "busy" : c.status === "ready" ? "ok" : ""}">
      <p>${esc(statusLine(c))}</p>
      ${actions.length ? `<div class="row-buttons">${actions.join("")}</div>` : ""}
    </div>
    ${S.isHiddenClass(id) ? hiddenNotice("Not in your tests", "show-class", id) : ""}
    ${full?.error ? `<p class="note bad">${esc(full.error)}</p>` : ""}
    ${!full && id !== "sample" ? `<p class="soft">Loading the notes…</p>` : ""}
    ${notes ? `
      <article class="card">
        ${eyebrow("Summary")}
        <p class="summary">${esc(notes.summary)}</p>
        ${(notes.sections ?? []).map((s) => `<h3>${esc(s.heading)}</h3><ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`).join("")}
      </article>
      ${vocab.length ? `<article class="card">${eyebrow(`Words · ${vocab.length}`)}<div class="vocab">${vocab.map(vocabRow).join("")}</div></article>` : ""}
      ${(notes.key_sentences ?? []).length ? `<article class="card">${eyebrow("Sentences")}${notes.key_sentences.map(sentenceRow).join("")}</article>` : ""}
      ${(notes.grammar_points ?? []).length ? `<article class="card">${eyebrow("Grammar")}${notes.grammar_points.map((g) => `
        <div class="grammar"><p class="pattern" lang="zh-CN">${esc(g.pattern)}</p><p>${esc(g.explanation)}</p>
        ${g.example_zh ? `<div class="example"><div class="example-text"><p class="hanzi-line" lang="zh-CN">${esc(g.example_zh)}</p><p class="romanization">${esc(g.example_pinyin)}</p><p class="english">${esc(g.example_en)}</p></div>${speakOne(g.example_zh)}</div>` : ""}</div>`).join("")}</article>` : ""}
    ` : ""}
    ${c.sample ? "" : materialsCard(c)}
    ${(c.segments ?? []).length ? `<details class="card transcript"><summary>${eyebrow("Transcript")}</summary>${transcript(c.segments)}</details>` : ""}
    <div class="class-actions">
      ${notes ? `<button class="button ghost" data-act="show-class" data-arg="${esc(id)}">${S.isHiddenClass(id) ? `${icon.eye}Show again in tests` : `${icon.eyeOff}Don't show in tests`}</button>` : ""}
      ${c.sample ? `<button class="button ghost" data-act="remove-sample">Remove the sample class</button>` : `
      <button class="button ghost" data-act="invite" data-arg="${esc(id)}">${icon.share}Invite classmates</button>
      <button class="link bad center" data-act="leave" data-arg="${esc(id)}">${c.members > 1 ? "Leave this class" : "Delete this class"}</button>`}
    </div>
  </section>`;
}

function hideButton(item, act, key) {
  if (!item) return "";
  // Shows the state, like a layer's eye: open while it's in tests, crossed out once it isn't.
  return `<button class="icon-button eye-toggle" data-act="${act}" data-arg="${esc(key)}" aria-pressed="${item.hidden ? "true" : "false"}" aria-label="${item.hidden ? "Not in your tests. Show again" : "In your tests. Don't show"}">${item.hidden ? icon.eyeOff : icon.eye}</button>`;
}

function hiddenNotice(text, act, arg) {
  return `<p class="hidden-notice"><span>${icon.eyeOff}${esc(text)}</span><button class="link" data-act="${act}" data-arg="${esc(arg)}">Show again</button></p>`;
}

function vocabRow(v) {
  const word = S.data.words[v.hanzi.trim()];
  const saved = word?.starred;
  return `<div class="vocab-row${word?.hidden ? " is-hidden" : ""}">
    ${tiles(v.hanzi, "s")}
    <div class="vocab-text"><p class="romanization">${esc(v.pinyin)}</p><p>${esc(v.meaning)}</p>
      ${v.cantonese && v.cantonese !== v.hanzi ? `<p class="soft small"><span class="yue">粵</span> ${esc(v.cantonese)} ${esc(v.jyutping)}</p>` : ""}</div>
    <div class="vocab-tools">${speakOne(v.hanzi)}${hideButton(word, "hide-word", v.hanzi.trim())}<button class="icon-button${saved ? " on" : ""}" data-act="star-word" data-arg="${esc(v.hanzi.trim())}" aria-label="${saved ? "Saved" : "Save"}">${saved ? icon.bookmarked : icon.bookmark}</button></div>
  </div>`;
}

function sentenceRow(s) {
  const phrase = S.data.phrases[s.zh.trim()];
  const saved = phrase?.starred;
  return `<div class="example sentence${phrase?.hidden ? " is-hidden" : ""}">
    <div class="example-text"><p class="hanzi-line" lang="zh-CN">${esc(s.zh)}</p><p class="romanization">${esc(s.pinyin)}</p><p class="english">${esc(s.english)}</p>${s.note ? `<p class="soft small">${esc(s.note)}</p>` : ""}</div>
    <div class="vocab-tools">${speakOne(s.zh)}${hideButton(phrase, "hide-phrase", s.zh.trim())}<button class="icon-button${saved ? " on" : ""}" data-act="star-phrase" data-arg="${esc(s.zh.trim())}" aria-label="${saved ? "Saved" : "Save"}">${saved ? icon.bookmarked : icon.bookmark}</button></div>
  </div>`;
}

function transcript(segments) {
  let out = "";
  let open = false;
  for (const s of segments) {
    if (s.break_before || !open) {
      if (open) out += "</p>";
      out += `<p class="turn">${s.speaker ? `<b>${esc(s.speaker)}</b> ` : ""}`;
      open = true;
    }
    const tag = s.variety === "cantonese" ? "yue" : s.variety === "english" ? "en" : "zh";
    out += `<span class="seg ${tag}">${esc(s.text)}</span> `;
  }
  return out + (open ? "</p>" : "");
}

function materialsCard(c) {
  const files = c.materials ?? [];
  return `<article class="card">
    ${eyebrow("Teacher's files")}
    ${files.map((m) => `<div class="file-row">${icon.file}<button class="plain file-name" data-act="open-file" data-arg="${esc(c.id)}/${esc(m.id)}">${esc(m.name)}</button>
      ${m.added_by_me ? `<button class="icon-button" data-act="remove-file" data-arg="${esc(c.id)}/${esc(m.id)}" aria-label="Remove ${esc(m.name)}">${icon.close}</button>` : ""}</div>`).join("")}
    <label class="button ghost small file-pick">${icon.plus}Add slides, notes or photos
      <input type="file" accept=".pdf,.pptx,.docx,.txt,.md,image/*" data-change="upload" data-arg="${esc(c.id)}" multiple hidden></label>
    <p class="soft small">PDF, PowerPoint, Word, photos or text. The notes use them with the class transcript.</p>
    <label class="instructions">How should the notes help?
      <textarea data-change="instructions" data-arg="${esc(c.id)}" rows="2" maxlength="2000" placeholder="e.g. Teach me to read this in Cantonese">${esc(c.instructions ?? "")}</textarea></label>
  </article>`;
}

function addScreen() {
  const now = new Date();
  now.setMinutes(Math.ceil(now.getMinutes() / 15) * 15, 0, 0);
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const address = state.me?.mail?.address;
  return `<section class="screen">
    <a class="back" href="#/classes">${icon.left}Classes</a>
    <header class="screen-head"><h1>Add a class</h1></header>
    <form class="card form" data-form="add-class">
      <label>Google Meet link<input name="meet" type="url" inputmode="url" placeholder="https://meet.google.com/abc-defg-hij"></label>
      <p class="soft small">A notetaker joins the call at the start time, listens and writes the notes. Leave it empty to make notes from the teacher's files.</p>
      <label>Name<input name="title" placeholder="Mandarin class" maxlength="200"></label>
      <label>How should the notes help? <span class="soft">(optional)</span><textarea name="instructions" rows="2" maxlength="2000" placeholder="e.g. Teach me to read this in Cantonese"></textarea></label>
      <div class="two"><label>Day<input name="date" type="date" value="${date}" required></label><label>Starts<input name="time" type="time" value="${time}" required></label></div>
      <label>Length<select name="duration">${[30, 45, 60, 90, 120].map((m) => `<option value="${m}" ${m === 60 ? "selected" : ""}>${m} minutes</option>`).join("")}</select></label>
      <button class="button" ${state.busy ? "disabled" : ""}>Add the class</button>
    </form>
    ${address ? `<article class="card flat">
      ${eyebrow("Classes in Google Calendar")}
      <p>Add <b class="copyable">${esc(address)}</b> as a guest to your class in Google Calendar and the notetaker joins every time.</p>
      <p class="soft small">Calendar invites need your email confirmed in <a href="#/settings">Settings</a>.</p>
    </article>` : ""}
  </section>`;
}

function wordsScreen() {
  const all = Object.values(S.data.words).sort((a, b) => b.createdAt - a.createdAt);
  const q = state.wordsQuery.trim().toLowerCase();
  const hiddenCount = all.filter((w) => !S.isShown(w)).length;
  const list = all.filter((w) => (state.wordsFilter === "saved" ? w.starred : state.wordsFilter === "hidden" ? !S.isShown(w) : true))
    .filter((w) => !q || w.hanzi.includes(q) || w.pinyin.toLowerCase().includes(q) || w.meaning.toLowerCase().includes(q)
      || w.pinyin.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q));
  const savedCount = all.filter((w) => w.starred).length;
  return `<section class="screen">
    <header class="screen-head"><h1>Words</h1><span class="soft">${all.length} word${all.length === 1 ? "" : "s"}</span></header>
    ${all.length ? `<div class="filters">
      <input class="search" type="search" placeholder="Search characters, pinyin or English" value="${esc(state.wordsQuery)}" data-input="words-query">
      <div class="segmented" role="tablist">
        <button class="${state.wordsFilter === "all" ? "on" : ""}" data-act="words-filter" data-arg="all">All</button>
        <button class="${state.wordsFilter === "saved" ? "on" : ""}" data-act="words-filter" data-arg="saved">Saved · ${savedCount}</button>
        ${hiddenCount || state.wordsFilter === "hidden" ? `<button class="${state.wordsFilter === "hidden" ? "on" : ""}" data-act="words-filter" data-arg="hidden">Hidden · ${hiddenCount}</button>` : ""}
      </div></div>` : `<article class="card empty"><p class="soft">Words from your classes show up here.</p><button class="button ghost" data-act="add-sample">Try the sample class</button></article>`}
    <div class="word-list">${list.map(wordRow).join("")}</div>
    ${all.length && !list.length ? `<p class="soft center">${state.wordsFilter === "saved" && !q ? "Tap the bookmark on words you want to hone." : state.wordsFilter === "hidden" && !q ? "Nothing hidden." : "No words match."}</p>` : ""}
  </section>`;
}

function wordRow(w) {
  const open = state.open === w.hanzi;
  const progress = S.isNew(w) ? "New" : w.lapses && w.reps < 3 ? "Missed lately" : `Next review ${new Date(w.dueAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  const shown = S.isShown(w);
  return `<div class="word-row${open ? " open" : ""}${shown ? "" : " is-hidden"}">
    <button class="plain word-main" data-act="open-word" data-arg="${esc(w.hanzi)}">
      <span class="word-hanzi" lang="zh-CN">${esc(w.hanzi)}</span>
      <span class="word-text"><span class="romanization">${esc(w.pinyin)}</span><span class="word-meaning">${esc(w.meaning)}</span></span>
      ${shown ? "" : `<span class="hidden-mark" aria-label="Not in your tests">${icon.eyeOff}</span>`}
    </button>
    <button class="icon-button${w.starred ? " on" : ""}" data-act="star-word" data-arg="${esc(w.hanzi)}" aria-label="${w.starred ? "Saved" : "Save"}">${w.starred ? icon.bookmarked : icon.bookmark}</button>
    ${open ? `<div class="word-more">
      <div class="word-big">${tiles(w.hanzi, "m")}${speakPair(w.hanzi, { small: true })}</div>
      ${w.exZh ? `<div class="example"><div class="example-text"><p class="hanzi-line" lang="zh-CN">${marked(w.exZh, w.hanzi)}</p>${w.exPy ? `<p class="romanization">${esc(w.exPy)}</p>` : ""}<p class="english">${esc(w.exEn)}</p></div>${speakOne(w.exZh)}</div>` : ""}
      ${w.canto && w.canto !== w.hanzi ? `<div class="canto"><span class="yue">粵</span><span class="hanzi-line" lang="zh-HK">${esc(w.canto)}</span><span class="romanization">${esc(w.jyut)}</span>${speakOne(w.canto, true)}</div>` : ""}
      <p class="soft small">${esc(w.hidden ? "Not in your tests" : !shown ? "Its class isn't in your tests" : progress)}${w.pos ? ` · ${esc(w.pos)}` : ""}</p>
      <button class="button ghost small" data-act="hide-word" data-arg="${esc(w.hanzi)}">${w.hidden ? `${icon.eye}Show again in tests` : `${icon.eyeOff}Don't show in tests`}</button>
    </div>` : ""}
  </div>`;
}

function friendsScreen() {
  const profile = state.me?.profile;
  return `<section class="screen">
    <header class="screen-head"><h1>Friends</h1></header>
    <article class="card">
      ${eyebrow("Your friend code")}
      <p class="code">${esc(profile?.friend_code ?? "····-····")}</p>
      <p class="soft small">Friends can add you to their classes and share notes.</p>
      <button class="button ghost" data-act="share-code" ${profile ? "" : "disabled"}>${icon.share}Share your code</button>
    </article>
    <form class="card flat join" data-form="add-friend">
      <label for="friend-code">Add a friend by their code</label>
      <div class="inline"><input id="friend-code" name="code" placeholder="K7QM-X4PA" autocomplete="off" autocapitalize="characters" required><button class="button small">Add</button></div>
    </form>
    <div id="friends-list">${friendsList()}</div>
  </section>`;
}

let friends = null;
function friendsList() {
  if (friends === null) return `<p class="soft">Loading…</p>`;
  if (!friends.length) return `<p class="soft center">No friends yet.</p>`;
  return `<div class="list card flat">${friends.map((f) => friendRow(f, true)).join("")}</div>
    <p class="soft small">Days together counts the days in a row you've both done the daily test.</p>`;
}

/** A friend: whether they've done today's test, their own streak, and the days in a row you've both done it. */
function friendRow(f, removable = false) {
  const together = f.together ?? 0;
  return `<div class="friend-row"><span class="avatar">${esc([...f.name][0] ?? "?")}</span>
    <span class="grow"><span class="friend-name">${esc(f.name || "A friend with no name yet")}</span>
      <span class="friend-status">${f.done_today ? `<span class="ok">${icon.check}Done today</span>` : "Not done today"}${f.streak ? ` · <span>${f.streak}-day streak</span>` : ""}</span></span>
    <span class="together${f.together_today ? " on" : ""}"><b>${together}</b><small>${together === 1 ? "day together" : "days together"}</small></span>
    ${removable ? `<button class="icon-button soft-x" data-act="unfriend" data-arg="${esc(f.id)}" aria-label="Remove ${esc(f.name || "this friend")}">${icon.close}</button>` : ""}</div>`;
}

/** Up to three friends and the days in a row you've both done the daily test. Opens Friends. */
function friendStreaksCard() {
  if (!friends?.length) return "";
  const shown = [...friends].sort((a, b) => (b.together ?? 0) - (a.together ?? 0)
    || Number(Boolean(b.done_today)) - Number(Boolean(a.done_today)) || a.name.localeCompare(b.name)).slice(0, 3);
  return `<a class="card friend-streaks" href="#/friends">
    <div class="card-head">${eyebrow("Friend streaks")}${friends.length > shown.length ? `<span class="more">All ${friends.length}</span>` : ""}</div>
    ${shown.map((f) => friendRow(f)).join("")}
  </a>`;
}

/** Sends the days this browser finished the daily test, then loads friends with their streaks. */
async function loadFriends({ quiet = false } = {}) {
  try {
    const today = S.dayString();
    if (S.data.days.length) await api.post("me/days", { days: S.data.days.slice(-1500), today }).catch(() => {});
    friends = (await api.get(`friends?today=${today}`)).friends ?? [];
  } catch (error) {
    friends ??= [];
    if (!quiet) toast(error.message, "bad");
  }
  render({ background: true });
}

// MARK: Signing in

const EMAIL = "tp.email";
const signedIn = () => Boolean(state.me?.profile?.email || state.me?.profile?.apple);
const signedInAs = () => localStorage.getItem(EMAIL) || state.me?.profile?.email || "";

function signInCard() {
  if (state.signIn) {
    return `<article class="card form sign-in">
      ${eyebrow("Sign in")}
      <p class="soft small">Code sent to ${esc(state.signIn.email)}.</p>
      <form data-form="sign-in-code" class="inline"><input name="code" inputmode="numeric" maxlength="7" placeholder="6-digit code" required autocomplete="one-time-code"><button class="button small">Sign in</button></form>
      <button class="link" data-act="sign-in-again">Use another email</button>
    </article>`;
  }
  return `<article class="card form sign-in">
    ${eyebrow("Sign in")}
    <p class="soft small">With the email your class invites go to. Classes sent to it are added on their own, on any phone or computer.</p>
    <form data-form="sign-in" class="inline"><input name="email" type="email" placeholder="you@example.com" required autocomplete="email"><button class="button small">Send code</button></form>
  </article>`;
}

function accountCard() {
  if (!state.me) return "";
  if (!signedIn()) return signInCard();
  return `<article class="card form">
    ${eyebrow("Account")}
    <div class="file-row"><span class="grow">${esc(signedInAs() || "Signed in with Apple")}</span><button class="link" data-act="sign-out">Sign out</button></div>
  </article>`;
}

function settingsScreen() {
  const st = S.data.settings;
  const me = state.me;
  const emails = me?.mail?.emails ?? [];
  return `<section class="screen">
    <header class="screen-head"><h1>Settings</h1></header>
    ${accountCard()}
    <form class="card form" data-form="rename">
      <label>Your name<span class="inline"><input name="name" value="${esc(me?.profile?.name ?? "")}" maxlength="60" placeholder="Shown to classmates"><button class="button small">Save</button></span></label>
    </form>
    <article class="card form">
      ${eyebrow("Daily test")}
      <label class="toggle"><span>Sound effects</span><input type="checkbox" data-change="sounds" ${st.sounds ? "checked" : ""}></label>
      <label>Questions per test<select data-change="length">${[5, 10, 15, 20].map((n) => `<option ${n === st.length ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    </article>
    <article class="card form">
      ${eyebrow("Notes")}
      <label>What the course is about<textarea data-change="context" rows="3" placeholder="Beginner Mandarin, taught in English. Teacher sometimes uses Cantonese.">${esc(st.context)}</textarea></label>
      <label>Notetaker's name in the call<input data-change="botName" value="${esc(st.botName)}" placeholder="Teacher's Pet Notetaker" maxlength="100"></label>
    </article>
    <article class="card form">
      ${eyebrow("Google Calendar invites")}
      <p class="soft small">Confirm the email your classes are sent to. Then add ${esc(me?.mail?.address ?? "the notetaker")} as a guest to the class and it joins on its own.</p>
      ${emails.map((e) => `<div class="file-row"><span class="grow">${esc(e.email)}</span><span class="${e.confirmed ? "ok" : "soft"} small">${e.confirmed ? "Confirmed" : "Waiting for code"}</span>
        <button class="icon-button" data-act="remove-email" data-arg="${esc(e.email)}" aria-label="Remove ${esc(e.email)}">${icon.close}</button></div>`).join("")}
      ${state.pendingEmail ? `<form data-form="confirm-email" class="inline"><input name="code" inputmode="numeric" placeholder="Code from the email" required autocomplete="one-time-code"><button class="button small">Confirm</button></form>`
        : `<form data-form="add-email" class="inline"><input name="email" type="email" placeholder="you@example.com" required><button class="button small">Add</button></form>`}
    </article>
    ${state.installPrompt ? `<article class="card flat"><p>Put Teacher's Pet on your home screen.</p><button class="button" data-act="install">Install the app</button></article>` : ""}
    <article class="card flat about">
      <p class="soft small">This web app keeps your words and progress in this browser. Clearing the browser's data resets them.</p>
      <p class="small"><a href="../privacy.html">Privacy</a> · <a href="../">Help</a></p>
      <button class="link bad" data-act="delete-account">Delete my account</button>
    </article>
  </section>`;
}

// MARK: The test

function startQuiz(mode) {
  const questions = S.buildQuiz(mode);
  if (!questions.length) {
    toast(mode === "saved" ? "Tap the bookmark on words and sentences you want to hone, then drill them here." : "Add a class first. Your daily test is built from its words and sentences.");
    return;
  }
  state.quiz = { mode, questions, index: 0, selected: null, firstTotal: 0, firstCorrect: 0, xp: 0, finished: false };
  location.hash = "#/quiz";
  afterQuestion();
}

function afterQuestion() {
  const q = state.quiz?.questions[state.quiz.index];
  if (q && (q.kind === "listen" || q.kind === "sentenceListen")) setTimeout(() => S.speak(q.audio), 250);
}

function quizScreen() {
  const quiz = state.quiz;
  if (!quiz) return `<section class="screen"><p class="soft">No test running.</p><a class="button" href="#/today">Back to Today</a></section>`;
  if (quiz.finished) {
    return `<section class="quiz finish">
      <div class="stamp">
        <p class="streak-line"><span class="streak-num">${S.streak()}</span> <span>day streak</span></p>
        ${weekSeals("large")}
      </div>
      <p class="big-hanzi" lang="zh-CN">今日完成</p>
      <p class="romanization">jīnrì wánchéng</p>
      <p class="display soft">${quiz.mode === "saved" ? "Saved drill done." : "Today's test is done."}</p>
      <div class="stats">
        <div><b>${quiz.firstCorrect}/${quiz.firstTotal}</b>${eyebrow("first try")}</div>
        <div><b>+${quiz.xp}</b>${eyebrow("XP")}</div>
        <div><b>${S.data.xp}</b>${eyebrow("total XP")}</div>
      </div>
      <button class="button" data-act="quiz-done">Done</button>
    </section>`;
  }
  const q = quiz.questions[quiz.index];
  const answered = quiz.selected !== null;
  const correct = answered && quiz.selected === q.answerIndex;
  const progress = quiz.index / quiz.questions.length;
  const reading = (o) => q.readings?.[o] || (q.kind === "fromCantonese" && o === q.prompt ? null : S.readingOf(o));
  let prompt;
  if (q.kind === "listen" || q.kind === "sentenceListen") {
    prompt = `<div class="listen"><button class="play" data-act="speak" data-arg="${esc(JSON.stringify({ text: q.audio }))}" aria-label="Play again">${icon.speaker}</button>
      <button class="round big" data-act="speak-slow" data-arg="${esc(JSON.stringify({ text: q.audio }))}" aria-label="Play slowly">${icon.slow}</button></div>`;
  } else if (q.promptHanzi && [...q.prompt].length <= 6) {
    prompt = tiles(q.prompt, [...q.prompt].length > 3 ? "m" : "xl");
  } else if (q.promptHanzi) {
    prompt = `<p class="prompt-hanzi" lang="zh-CN">${esc(q.prompt)}</p>`;
  } else {
    prompt = `<p class="prompt-text">${esc(q.prompt)}</p>`;
  }
  const showDetail = q.detail && (!(q.kind === "listen") || answered);
  return `<section class="quiz">
    <div class="quiz-top">
      <button class="icon-button" data-act="quiz-end" aria-label="End test">${icon.close}</button>
      <div class="progress"><i style="width:${Math.max(3, progress * 100)}%"></i></div>
      <span class="count">${Math.min(quiz.index + 1, quiz.questions.length)}/${quiz.questions.length}</span>
      <button class="quiz-hide" data-act="quiz-hide" aria-label="${q.lessonItemID ? "Don't ask this question again" : "Don't show this again"}">${icon.eyeOff}<span>Don't show</span></button>
    </div>
    ${quiz.note ? `<p class="quiz-note" role="status">${icon.eyeOff}${esc(quiz.note)}</p>` : ""}
    <div class="quiz-prompt">
      <p class="eyebrow">${q.saved ? `<span class="saved-mark">${icon.bookmarked}</span>` : ""}${esc(q.instruction)}</p>
      ${prompt}
      ${showDetail ? `<p class="${q.kind === "meaning" || q.kind === "sentenceMeaning" ? "romanization big-py" : "soft"}">${esc(q.detail)}</p>` : ""}
      ${(q.kind === "meaning" || q.kind === "sentenceMeaning") && q.audio ? speakPair(q.audio) : ""}
      ${q.kind === "fromCantonese" ? speakPair(q.prompt, { cantonese: true }) : ""}
    </div>
    <div class="options${q.optionsHanzi ? " hanzi" : ""}">
      ${q.options.map((o, i) => {
        const cls = !answered ? "" : i === q.answerIndex ? "correct" : i === quiz.selected ? "wrong" : "dim";
        return `<button class="option ${cls}" data-act="choose" data-arg="${i}" ${answered ? "disabled" : ""}>
          <span ${q.optionsHanzi ? 'lang="zh-CN"' : ""}>${esc(o)}</span>${q.optionsHanzi && reading(o) ? `<small class="romanization">${esc(reading(o))}</small>` : ""}</button>`;
      }).join("")}
    </div>
    ${answered ? `<div class="feedback ${correct ? "ok" : "bad"}">
      <p class="verdict">${correct ? `${icon.check}正确 <span class="romanization">(zhèngquè)</span> Correct` : `${icon.close}Not quite`}</p>
      ${!correct ? `<p class="answer">Answer: ${esc(q.options[q.answerIndex])}${reading(q.options[q.answerIndex]) ? ` (${esc(reading(q.options[q.answerIndex]))})` : ""}</p>` : ""}
      ${q.explanation ? `<p class="explain">${esc(q.explanation).replace(/\n/g, "<br>")}</p>` : ""}
      <button class="button ${correct ? "jade" : ""}" data-act="next">Continue</button>
    </div>` : ""}
  </section>`;
}

function choose(index) {
  const quiz = state.quiz;
  const q = quiz.questions[quiz.index];
  if (quiz.selected !== null) return;
  quiz.selected = index;
  const correct = index === q.answerIndex;
  S.recordAnswer(q, correct);
  S.playEffect(correct ? "correct" : "wrong");
  if (!q.retry) { quiz.firstTotal++; if (correct) quiz.firstCorrect++; }
  quiz.xp += correct ? (q.retry ? 5 : 10) : 0;
  if (!correct) {
    const answer = q.options[q.answerIndex];
    const options = [...q.options].sort(() => Math.random() - 0.5);
    quiz.questions.push({ ...q, retry: true, options, answerIndex: options.indexOf(answer) });
  }
  render();
  document.querySelector(".feedback")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/** "Don't show" on the question on screen: it (and its retry) leaves this test and future ones. */
function hideQuestion() {
  const quiz = state.quiz;
  const q = quiz.questions[quiz.index];
  if (!q) return;
  S.hideQuestion(q);
  window.speechSynthesis?.cancel();
  const same = (o) => (q.wordID && o.wordID === q.wordID) || (q.phraseID && o.phraseID === q.phraseID) || (q.lessonItemID && o.lessonItemID === q.lessonItemID);
  quiz.questions = [...quiz.questions.slice(0, quiz.index), ...quiz.questions.slice(quiz.index + 1).filter((o) => !same(o))];
  quiz.selected = null;
  const word = q.sayAfter, py = word && (q.readings?.[word] || S.readingOf(word));
  const note = q.lessonItemID ? "This question won't come up again"
    : word && py && [...word].length <= 6 ? `${word} (${py}) won't show again` : "Won't show again";
  quiz.note = note;
  setTimeout(() => { if (state.quiz === quiz && quiz.note === note) { quiz.note = null; render({ background: true }); } }, 2200);
  if (quiz.index >= quiz.questions.length) {
    quiz.finished = true;
    S.data.xp += quiz.xp;
    // A test where every question was set to "Don't show" doesn't count for the streak.
    if (quiz.mode === "daily" && quiz.firstTotal > 0) { S.markDone(); loadFriends({ quiet: true }); } else S.save();
    setTimeout(() => S.playEffect("finish"), 200);
  }
  render();
  window.scrollTo(0, 0);
  if (!quiz.finished) afterQuestion();
}

function nextQuestion() {
  const quiz = state.quiz;
  window.speechSynthesis?.cancel();
  quiz.index++;
  quiz.selected = null;
  if (quiz.index >= quiz.questions.length) {
    quiz.finished = true;
    S.data.xp += quiz.xp;
    if (quiz.mode === "daily") { S.markDone(); loadFriends({ quiet: true }); } else S.save();
    setTimeout(() => S.playEffect("finish"), 200);
  }
  render();
  window.scrollTo(0, 0);
  afterQuestion();
}

// MARK: Actions

async function busy(work) {
  state.busy = true;
  render({ background: true });
  try { return await work(); } catch (error) { toast(error.message, "bad"); return null; } finally { state.busy = false; render({ background: true }); }
}

async function share(title, text, url) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return; } catch (error) { if (error.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(url ? `${text} ${url}` : text); toast("Copied. Paste it in a message."); } catch { prompt("Copy this:", url ?? text); }
}

const fileTypeOf = (file) => {
  const n = file.name.toLowerCase();
  if (n.endsWith(".pdf")) return "pdf";
  if (n.endsWith(".pptx")) return "pptx";
  if (n.endsWith(".docx")) return "docx";
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("text/") || /\.(txt|md)$/.test(n)) return "text";
  return null;
};

/** Photos go up as JPEG, at most 2400 px on the long side. */
async function asJPEG(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

const actions = {
  speak: (arg) => { const { text, cantonese } = JSON.parse(arg); S.speak(text, { cantonese }); },
  "speak-slow": (arg) => { const { text, cantonese } = JSON.parse(arg); S.speak(text, { cantonese, slow: true }); },
  reveal: () => { state.revealed = !state.revealed; render(); },
  "hide-wotd": (arg) => {
    const w = S.data.words[arg];
    if (!w || w.hidden) return;
    S.toggleHidden(w);
    window.speechSynthesis?.cancel();
    state.wotdHidden = arg;
    state.revealed = false;
    state.wotd = Math.min(state.wotd, Math.max(0, S.wordsOfTheDay().length - 1));
    render();
    setTimeout(() => { if (state.wotdHidden === arg) { state.wotdHidden = null; render({ background: true }); } }, 8000);
  },
  "unhide-wotd": (arg) => {
    const w = S.data.words[arg];
    if (w?.hidden) S.toggleHidden(w);
    state.wotdHidden = null;
    render();
  },
  wotd: (arg) => { state.wotd = Math.max(0, state.wotd + Number(arg)); state.revealed = false; render(); },
  "star-word": (arg) => { const w = S.data.words[arg]; if (w) { S.toggleStar(w); render(); } else toast("This word comes in with the class's notes."); },
  "star-phrase": (arg) => { const p = S.data.phrases[arg]; if (p) { S.toggleStar(p); render(); } },
  "hide-word": (arg) => { const w = S.data.words[arg]; if (w) { S.toggleHidden(w); render(); } },
  "hide-phrase": (arg) => { const p = S.data.phrases[arg]; if (p) { S.toggleHidden(p); render(); } },
  "show-class": (id) => { S.toggleHiddenClass(id); render(); },
  "hidden-words": () => { state.wordsFilter = "hidden"; location.hash = "#/words"; },
  quiz: (arg) => startQuiz(arg),
  choose: (arg) => choose(Number(arg)),
  next: () => nextQuestion(),
  "quiz-hide": () => hideQuestion(),
  "quiz-end": () => { if (state.quiz.index === 0 || confirm("End the test? Your answers so far are kept.")) { state.quiz = null; location.hash = "#/today"; } },
  "quiz-done": () => { state.quiz = null; location.hash = "#/today"; },
  "add-sample": () => {
    S.data.sample = new Date(Date.now() - 86_400_000).toISOString();
    S.applyNotes(sampleClass);
    location.hash = "#/class/sample";
  },
  "remove-sample": () => { delete S.data.sample; S.forgetClass("sample"); location.hash = "#/classes"; },
  sync: () => sync({ quiet: false }),
  "words-filter": (arg) => { state.wordsFilter = arg; render(); },
  "open-word": (arg) => { state.open = state.open === arg ? null : arg; render(); },
  retry: (id) => busy(async () => { await api.post(`classes/${id}/retry`); toast("Trying again."); await loadClass(id); }),
  "write-notes": (id) => busy(async () => { await api.post(`classes/${id}/notes`); toast("Writing the notes. This takes a minute or two."); await loadClass(id); pollSoon(); }),
  invite: (id) => busy(async () => {
    const { code } = await api.post(`classes/${id}/invite`);
    const c = allClasses().find((x) => x.id === id);
    await share("Teacher's Pet class", `Join my class "${c?.title ?? "Mandarin"}" on Teacher's Pet. Class code ${code}:`, `${APP_URL}#/join/${code}`);
  }),
  leave: (id) => {
    const c = allClasses().find((x) => x.id === id);
    if (!confirm(c?.members > 1 ? "Leave this class? Classmates keep it." : "Delete this class and its notes? Words you saved or practised stay.")) return;
    busy(async () => {
      await api.delete(`classes/${id}`);
      S.forgetClass(id);
      state.classes = (state.classes ?? []).filter((x) => x.id !== id);
      location.hash = "#/classes";
    });
  },
  "open-file": (arg) => busy(async () => {
    const [cid, mid] = arg.split("/");
    const tab = window.open("", "_blank");
    const { url } = await api.get(`classes/${cid}/materials/${mid}`);
    if (tab) tab.location = url; else location.href = url;
  }),
  "remove-file": (arg) => {
    if (!confirm("Remove this file?")) return;
    const [cid, mid] = arg.split("/");
    busy(async () => { await api.delete(`classes/${cid}/materials/${mid}`); await loadClass(cid); });
  },
  "share-code": () => share("Teacher's Pet", `Add me on Teacher's Pet. My friend code is ${state.me.profile.friend_code}:`, `${APP_URL}#/friend/${state.me.profile.friend_code}`),
  unfriend: (id) => {
    if (!confirm("Remove this friend?")) return;
    busy(async () => { await api.delete(`friends/${id}`); await loadFriends(); });
  },
  "remove-email": (email) => busy(async () => { await api.delete(`me/emails/${encodeURIComponent(email)}`); await sync(); }),
  install: async () => { const p = state.installPrompt; state.installPrompt = null; await p?.prompt(); render(); },
  "sign-in-again": () => { state.signIn = null; render(); },
  "sign-out": () => {
    if (!confirm("Sign out? Your words and progress stay in this browser.")) return;
    resetSession();
    localStorage.removeItem(EMAIL);
    state.me = null;
    state.classes = null;
    state.details = {};
    render();
    sync({ quiet: false });
  },
  "delete-account": () => {
    if (!confirm("Delete your account? You leave every class and your friends lose you. This can't be undone.")) return;
    busy(async () => {
      await api.delete("me");
      resetSession();
      localStorage.removeItem(EMAIL);
      localStorage.removeItem("tp.study.v1");
      location.replace(APP_URL);
      location.reload();
    });
  },
};

const forms = {
  join: (form) => busy(async () => {
    const c = await api.post("classes/join", { code: form.get("code") });
    toast(`You're in "${c.title}".`, "ok");
    await sync();
    location.hash = `#/class/${c.id}`;
  }),
  "add-friend": (form) => busy(async () => {
    const res = await api.post("friends", { code: form.get("code") });
    toast(res.already ? "You're already friends." : `${res.friend?.name ?? "Friend"} added.`, "ok");
    await loadFriends();
  }),
  "add-class": (form) => busy(async () => {
    const startsAt = new Date(`${form.get("date")}T${form.get("time")}`);
    const meet = (form.get("meet") || "").trim();
    const body = {
      title: (form.get("title") || "").trim() || "Mandarin class",
      starts_at: startsAt.toISOString(),
      duration_minutes: Number(form.get("duration")),
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      context: S.data.settings.context,
      instructions: (form.get("instructions") || "").trim(),
      bot_name: S.data.settings.botName || undefined,
    };
    if (meet) body.meet_url = meet;
    const c = await api.post("classes", body);
    state.classes = [c, ...(state.classes ?? []).filter((x) => x.id !== c.id)];
    state.details[c.id] = c;
    location.hash = `#/class/${c.id}`;
  }),
  rename: (form) => busy(async () => { await api.patch("me", { name: form.get("name") }); toast("Saved.", "ok"); await sync(); }),
  "add-email": (form) => busy(async () => {
    const email = String(form.get("email")).trim();
    await api.post("me/emails", { email });
    state.pendingEmail = email;
    toast(`We sent a code to ${email}.`);
    await sync();
  }),
  "sign-in": (form) => busy(async () => {
    const email = String(form.get("email")).trim().toLowerCase();
    await api.post("sign-in", { email });
    state.signIn = { email };
    toast(`We sent a code to ${email}.`);
    render();
  }),
  "sign-in-code": (form) => busy(async () => {
    const { email } = state.signIn;
    const res = await api.post("sign-in/confirm", { email, code: String(form.get("code")).trim() });
    if (res.token_hash) {
      // The address belongs to an account already: open it here, and bring this browser's classes into it.
      const previous = await openAccount(res.token_hash);
      if (previous?.accessToken) await api.post("me/merge", { previous_token: previous.accessToken }).catch(() => {});
    }
    localStorage.setItem(EMAIL, email);
    state.signIn = null;
    state.details = {};
    toast(`Signed in as ${email}.`, "ok");
    await sync({ quiet: false });
  }),
  "confirm-email": (form) => busy(async () => {
    await api.post("me/emails/confirm", { email: state.pendingEmail, code: String(form.get("code")).trim() });
    state.pendingEmail = null;
    toast("Email confirmed.", "ok");
    await sync();
  }),
};

const changes = {
  sounds: (el) => { S.data.settings.sounds = el.checked; S.save(); if (el.checked) S.playEffect("correct"); },
  length: (el) => { S.data.settings.length = Number(el.value); S.save(); },
  context: (el) => { S.data.settings.context = el.value.trim(); S.save(); },
  botName: (el) => { S.data.settings.botName = el.value.trim(); S.save(); },
  instructions: async (el) => {
    const id = el.dataset.arg;
    const text = el.value.trim();
    await busy(async () => {
      const c = await api.patch(`classes/${id}`, { instructions: text });
      state.details[id] = { ...(state.details[id] ?? {}), ...c };
      toast("Saved.", "ok");
      if (c.status === "ready" && confirm("Write the notes again with these instructions?")) {
        await api.post(`classes/${id}/notes`);
        toast("Writing the notes. This takes a minute or two.");
        await loadClass(id);
        pollSoon();
      }
    });
  },
  upload: async (el) => {
    const id = el.dataset.arg;
    const files = [...el.files];
    el.value = "";
    await busy(async () => {
      for (const file of files) {
        const type = fileTypeOf(file);
        if (!type) { toast(`${file.name}: Teacher's Pet reads PDFs, PowerPoint and Word files, photos and text.`, "bad"); continue; }
        const body = type === "image" ? await asJPEG(file) : file;
        const res = await api.post(`classes/${id}/materials`, { name: file.name, file_type: type, bytes: body.size, kind: "other" });
        await api.upload(body, res.upload.url, res.upload.content_type);
      }
      await loadClass(id);
      const c = state.details[id];
      if (c && c.status !== "processing" && confirm("Write the notes from these files now?")) {
        await api.post(`classes/${id}/notes`);
        toast("Writing the notes. This takes a minute or two.");
        await loadClass(id);
        pollSoon();
      }
    });
  },
};

document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-act]");
  if (!el || el.disabled) return;
  event.preventDefault();
  actions[el.dataset.act]?.(el.dataset.arg, el);
});
document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  // Closes the keyboard, and lets the screen redraw once the form's work is done.
  if (form.contains(document.activeElement)) document.activeElement.blur();
  forms[form.dataset.form]?.(new FormData(form), form);
});
document.addEventListener("change", (event) => {
  const el = event.target.closest("[data-change]");
  if (el) changes[el.dataset.change]?.(el);
});
document.addEventListener("input", (event) => {
  if (event.target.dataset.input === "words-query") {
    state.wordsQuery = event.target.value;
    const list = document.querySelector(".word-list");
    const pos = event.target.selectionStart;
    render();
    const input = document.querySelector("[data-input=words-query]");
    input?.focus();
    input?.setSelectionRange(pos, pos);
    void list;
  }
});

// Swipe between words of the day.
let touchX = null;
document.addEventListener("touchstart", (e) => { touchX = e.target.closest("[data-swipe]") ? e.touches[0].clientX : null; }, { passive: true });
document.addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) < 50) return;
  const count = S.wordsOfTheDay().length;
  const next = state.wotd + (dx < 0 ? 1 : -1);
  if (next < 0 || next >= count) return;
  state.wotd = next;
  state.revealed = false;
  render();
  document.querySelector(".wotd-page")?.classList.add(dx < 0 ? "from-right" : "from-left");
});

// MARK: Routing

function route() {
  const [name = "today", arg] = location.hash.replace(/^#\/?/, "").split("/");
  return { name: name || "today", arg: arg ? decodeURIComponent(arg) : undefined };
}

const tabs = [["today", "Today"], ["classes", "Classes"], ["words", "Words"], ["friends", "Friends"], ["settings", "Settings"]];
let lastRoute = "";

function render({ background = false } = {}) {
  const focused = document.activeElement;
  if (background && focused && app.contains(focused) && /INPUT|TEXTAREA|SELECT/.test(focused.tagName)) return;
  const r = route();
  const key = `${r.name}/${r.arg ?? ""}`;
  const screens = {
    today: todayScreen, classes: classesScreen, class: () => classScreen(r.arg), add: addScreen,
    words: wordsScreen, friends: friendsScreen, settings: settingsScreen, quiz: quizScreen,
  };
  const screen = (screens[r.name] ?? todayScreen)();
  const tab = r.name === "class" || r.name === "add" ? "classes" : r.name;
  app.innerHTML = r.name === "quiz" ? screen : `${screen}
    <nav class="tabbar">${tabs.map(([id, label]) => `<a href="#/${id}" class="${tab === id ? "on" : ""}" aria-label="${label}">${icon[id]}<span>${label}</span></a>`).join("")}</nav>`;
  document.body.classList.toggle("in-quiz", r.name === "quiz");
  if (key !== lastRoute) { window.scrollTo(0, 0); lastRoute = key; }
}

window.addEventListener("hashchange", async () => {
  const r = route();
  if (r.name === "join" && r.arg) {
    history.replaceState(null, "", "#/classes");
    render();
    forms.join(new Map([["code", r.arg]]));
    return;
  }
  if (r.name === "friend" && r.arg) {
    history.replaceState(null, "", "#/friends");
    render();
    loadFriends();
    forms["add-friend"](new Map([["code", r.arg]]));
    return;
  }
  if (r.name === "quiz" && !state.quiz) { startQuiz("daily"); return; }
  render();
  if (r.name === "class" && r.arg) loadClass(r.arg);
  if (r.name === "friends") loadFriends();
});

// Keep classes fresh: often while a notetaker or notes are working, else now and then.
let timer = null;
function pollSoon() {
  clearTimeout(timer);
  const working = (state.classes ?? []).some((c) => busyStatus(c) || (c.status === "scheduled" && Math.abs(Date.parse(c.starts_at) - Date.now()) < 3_600_000));
  timer = setTimeout(async () => {
    await sync();
    const r = route();
    if (r.name === "class" && r.arg) await loadClass(r.arg);
    pollSoon();
  }, working ? 20_000 : 300_000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { sync(); pollSoon(); } });

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.installPrompt = event;
  render({ background: true });
});

if ("serviceWorker" in navigator && !["localhost", "127.0.0.1"].includes(location.hostname)) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

window.dispatchEvent(new HashChangeEvent("hashchange"));
sync().then(pollSoon);
