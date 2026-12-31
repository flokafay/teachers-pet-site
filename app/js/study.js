// What stays on this device: words, sentences, progress, streak, settings. Classes and notes live on the server.
const KEY = "tp.study.v1";
const DAY = 86_400_000;

const blank = () => ({
  words: {},        // by hanzi
  phrases: {},      // by Chinese text
  lessonItems: {},  // questions Claude wrote about a class, by id
  doneItems: [],
  applied: {},      // class id -> notes version already turned into words
  days: [],         // "YYYY-MM-DD" with the daily test done
  hiddenClasses: [], // class ids marked "Don't show"
  classDates: {},   // class id -> when it started: new words come newest class first
  xp: 0,
  settings: { sounds: true, length: 10, context: "", botName: "" },
});

export const data = load();

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved) return { ...blank(), ...saved, settings: { ...blank().settings, ...saved.settings } };
  } catch { /* start fresh */ }
  return blank();
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
}

const trim = (s) => (s ?? "").toString().trim();
export const hasCJK = (s) => /[\u3400-\u9fff]/.test(s ?? "");
const newID = () => crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);

function fresh(now = Date.now()) {
  return { reps: 0, lapses: 0, ease: 2.3, interval: 0, dueAt: now, lastAt: null, starred: false, starredAt: null, createdAt: now };
}

// MARK: Don't show

/** Words, sentences and classes marked "Don't show" stay out of tests and the words of the day. */
export const isHiddenClass = (id) => !!id && data.hiddenClasses.includes(id);
export const isShown = (item) => !item.hidden && !isHiddenClass(item.lessonID);

export function toggleHidden(item) {
  item.hidden = !item.hidden;
  save();
}

export function toggleHiddenClass(id) {
  data.hiddenClasses = isHiddenClass(id) ? data.hiddenClasses.filter((x) => x !== id) : [...data.hiddenClasses, id];
  save();
}

// MARK: Notes -> words, sentences and questions

/** Turns a class's notes into this device's words and sentences. Writing notes again replaces the class's
 *  words and sentences, except ones saved, already practised or marked "Don't show" (so they stay hidden). */
export function applyNotes(cls) {
  noteClassDates([cls]);
  const notes = cls.notes;
  if (!notes) return false;
  const version = cls.notes_version ?? 1;
  if (data.applied[cls.id] === version) return false;

  for (const [key, word] of Object.entries(data.words)) {
    if (word.lessonID === cls.id && !word.starred && !word.hidden && word.reps === 0 && word.lapses === 0) delete data.words[key];
  }
  for (const [key, phrase] of Object.entries(data.phrases)) {
    if (phrase.lessonID === cls.id && !phrase.starred && !phrase.hidden && phrase.reps === 0 && phrase.lapses === 0) delete data.phrases[key];
  }
  // A question that comes back unchanged keeps its id, so one already answered isn't asked again.
  const kept = {};
  for (const [key, item] of Object.entries(data.lessonItems)) {
    if (item.lessonID !== cls.id) continue;
    kept[`${item.prompt}\n${item.answer}`] = item;
    delete data.lessonItems[key];
  }

  const now = Date.now();
  for (const v of notes.vocab ?? []) {
    const hanzi = trim(v.hanzi);
    if (!hanzi || data.words[hanzi]) continue;
    data.words[hanzi] = {
      id: newID(), hanzi, pinyin: trim(v.pinyin), meaning: trim(v.meaning), pos: trim(v.part_of_speech),
      exZh: trim(v.example_zh), exPy: trim(v.example_pinyin), exEn: trim(v.example_en),
      canto: trim(v.cantonese), jyut: trim(v.jyutping), lessonID: cls.id, ...fresh(now),
    };
  }
  for (const s of notes.key_sentences ?? []) {
    const zh = trim(s.zh);
    if (!zh || data.phrases[zh]) continue;
    data.phrases[zh] = {
      id: newID(), zh, pinyin: trim(s.pinyin), english: trim(s.english), note: trim(s.note), lessonID: cls.id, ...fresh(now),
    };
  }
  (notes.quiz_items ?? []).forEach((q, index) => {
    const answer = trim(q.answer);
    const distractors = (q.distractors ?? []).map(trim).filter((d) => d && d !== answer).slice(0, 3);
    if (!answer || !distractors.length) return;
    const prompt = trim(q.prompt);
    const before = kept[`${prompt}\n${answer}`];
    const id = before?.id ?? `${cls.id}:${version}:${index}`;
    data.lessonItems[id] = {
      id, lessonID: cls.id, kind: q.kind, prompt, answer, distractors,
      explanation: trim(q.explanation), createdAt: Date.parse(cls.starts_at) || now,
      ...(before?.askedAt ? { askedAt: before.askedAt } : {}),
    };
  });
  data.applied[cls.id] = version;
  save();
  return true;
}

/** Remembers when each class started, so new words can come newest class first. */
export function noteClassDates(classes) {
  let changed = false;
  for (const c of classes ?? []) {
    const at = Date.parse(c.starts_at);
    if (c.id && at && data.classDates[c.id] !== at) { data.classDates[c.id] = at; changed = true; }
  }
  if (changed) save();
}

/** New words in the order tests take them: saved ones first, then the newest class's next word, then the
 *  classes take turns, more often the more new words they have left, each class's words in the order its notes
 *  gave them. So a long list keeps coming up after newer classes arrive, and no class waits for good.
 *  Words typed in by hand count as one class, newest first. */
function newWordOrder(words) {
  const saved = words.filter((w) => w.starred).sort((a, b) => b.createdAt - a.createdAt);
  const groups = new Map();
  for (const w of words) {
    if (w.starred) continue;
    const key = w.lessonID ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  }
  const classes = [...groups].map(([id, list]) => ({
    list: id ? list.sort((a, b) => a.createdAt - b.createdAt) : list.sort((a, b) => b.createdAt - a.createdAt),
    at: (id && data.classDates[id]) || Math.max(...list.map((w) => w.createdAt)),
  })).sort((a, b) => b.at - a.at);
  // Word i of a class with n new words sits at (i + 0.5) / n: bigger classes come up more often.
  const turns = classes.flatMap((c, rank) => c.list.map((w, i) => ({ w, rank, key: rank === 0 && i === 0 ? -1 : (i + 0.5) / c.list.length })));
  turns.sort((a, b) => a.key - b.key || a.rank - b.rank);
  return [...saved, ...turns.map((t) => t.w)];
}

/** A class the student left or deleted: drop what came from it, except saved or practised items. */
export function forgetClass(id) {
  for (const [key, word] of Object.entries(data.words)) {
    if (word.lessonID === id && !word.starred && word.reps === 0) delete data.words[key];
  }
  for (const [key, phrase] of Object.entries(data.phrases)) {
    if (phrase.lessonID === id && !phrase.starred && phrase.reps === 0) delete data.phrases[key];
  }
  for (const [key, item] of Object.entries(data.lessonItems)) if (item.lessonID === id) delete data.lessonItems[key];
  delete data.applied[id];
  data.hiddenClasses = data.hiddenClasses.filter((x) => x !== id);
  save();
}

// MARK: Reviewing

const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const isNew = (item) => item.reps === 0 && item.lapses === 0;
export const isDue = (item, now = Date.now()) => item.dueAt <= now;

/** A small SM-2 style scheduler. Saved items never wait more than 3 days. */
export function review(item, correct, now = Date.now()) {
  if (correct) {
    item.reps += 1;
    item.interval = item.reps === 1 ? 1 : item.reps === 2 ? 3 : Math.max(item.interval + 1, Math.round(item.interval * item.ease));
    item.ease = Math.min(3, item.ease + 0.05);
  } else {
    item.lapses += 1;
    item.reps = 0;
    item.interval = 1;
    item.ease = Math.max(1.3, item.ease - 0.2);
  }
  if (item.starred) item.interval = Math.min(item.interval, 3);
  const due = new Date(startOfDay(now));
  due.setDate(due.getDate() + item.interval);
  item.dueAt = due.getTime();
  item.lastAt = now;
}

export function toggleStar(item, now = Date.now()) {
  item.starred = !item.starred;
  item.starredAt = item.starred ? now : null;
  if (item.starred && item.dueAt > now) item.dueAt = now;
  save();
}

// MARK: Streak

export const dayString = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function markDone() {
  const today = dayString();
  if (!data.days.includes(today)) data.days.push(today);
  save();
}

export const doneToday = () => data.days.includes(dayString());

export function streak(now = Date.now()) {
  const days = new Set(data.days);
  let count = 0;
  let t = now;
  if (!days.has(dayString(t))) t -= DAY; // today isn't over yet
  while (days.has(dayString(t))) { count++; t -= DAY; }
  return count;
}

/** The last seven days, oldest first: true where the test was done. */
export function lastSeven(now = Date.now()) {
  const days = new Set(data.days);
  return Array.from({ length: 7 }, (_, i) => days.has(dayString(now - (6 - i) * DAY)));
}

// MARK: Words of the day

/** Up to 5 a day: saved words first, then the rest, turned by day; words with an example come first. */
export function wordsOfTheDay(now = Date.now()) {
  const all = Object.values(data.words).filter(isShown);
  if (!all.length) return [];
  const dayNumber = Math.floor(startOfDay(now) / DAY);
  const turn = (list) => {
    const sorted = [...list].sort((a, b) => (b.exZh ? 1 : 0) - (a.exZh ? 1 : 0) || a.createdAt - b.createdAt);
    const withEx = sorted.filter((w) => w.exZh), without = sorted.filter((w) => !w.exZh);
    const rotate = (l) => (l.length ? l.map((_, i) => l[(i + dayNumber * 5) % l.length]) : []);
    return [...rotate(withEx), ...rotate(without)];
  };
  return [...turn(all.filter((w) => w.starred)), ...turn(all.filter((w) => !w.starred))].slice(0, 5);
}

export function practiseToday(now = Date.now()) {
  const words = Object.values(data.words).filter(isShown);
  const due = words.filter((w) => !isNew(w) && isDue(w, now)).length;
  const newCount = words.filter(isNew).length;
  return { due, newCount, total: words.length };
}

// MARK: The daily test

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

function choices(answer, candidates) {
  const seen = new Set([trim(answer)]);
  const distractors = [];
  for (const c of shuffle(candidates)) {
    if (!trim(c) || seen.has(trim(c))) continue;
    seen.add(trim(c));
    distractors.push(c);
    if (distractors.length === 3) break;
  }
  const options = shuffle([...distractors, answer]);
  return { options, answerIndex: options.indexOf(answer) };
}

function wordQuestion(item, pool, rotation) {
  const kinds = ["meaning", "reverse", "listen"];
  if (item.canto && item.canto !== item.hanzi) kinds.push("fromCantonese");
  const kind = isNew(item) ? "meaning" : kinds[(rotation + item.reps) % kinds.length];
  const others = pool.filter((w) => w.id !== item.id);
  const explanation = `${item.hanzi}  ${item.pinyin} — ${item.meaning}` + (item.canto && item.canto !== item.hanzi ? `\nCantonese: ${item.canto} ${item.jyut}` : "");
  const readings = Object.fromEntries(pool.filter((w) => w.pinyin).map((w) => [w.hanzi, w.pinyin]));
  if (item.canto) readings[item.canto] = item.jyut;
  const base = { wordID: item.hanzi, explanation, sayAfter: item.hanzi, saved: item.starred, readings };
  if (kind === "reverse") {
    return { ...base, kind, instruction: "How do you say…", prompt: item.meaning, promptHanzi: false, detail: item.pos || null, optionsHanzi: true, ...choices(item.hanzi, others.map((w) => w.hanzi)) };
  }
  if (kind === "listen") {
    return { ...base, kind, instruction: "Listen. Which word is it?", prompt: "", audio: item.hanzi, optionsHanzi: true, ...choices(item.hanzi, others.map((w) => w.hanzi)) };
  }
  if (kind === "fromCantonese") {
    return { ...base, kind, instruction: "In Cantonese you'd say this. In Mandarin?", prompt: item.canto, promptHanzi: true, detail: `粵 ${item.jyut}`, optionsHanzi: true, ...choices(item.hanzi, [...others.map((w) => w.hanzi), item.canto]) };
  }
  return { ...base, kind: "meaning", instruction: "What does it mean?", prompt: item.hanzi, promptHanzi: true, detail: item.pinyin, audio: item.hanzi, optionsHanzi: false, ...choices(item.meaning, others.map((w) => w.meaning)) };
}

function phraseQuestion(phrase, pool, words, rotation) {
  const others = pool.filter((p) => p.id !== phrase.id);
  const explanation = [phrase.zh, phrase.pinyin, phrase.english, phrase.note].filter(Boolean).join("\n");
  const readings = Object.fromEntries([...words.filter((w) => w.exPy).map((w) => [w.exZh, w.exPy]), ...pool.filter((p) => p.pinyin).map((p) => [p.zh, p.pinyin])]);
  const base = { phraseID: phrase.zh, explanation, sayAfter: phrase.zh, saved: phrase.starred, readings };
  if (!isNew(phrase) && (rotation + phrase.reps) % 2 === 1) {
    return { ...base, kind: "sentenceListen", instruction: "Listen. Which sentence is it?", prompt: "", audio: phrase.zh, optionsHanzi: true, ...choices(phrase.zh, [...others.map((p) => p.zh), ...words.map((w) => w.exZh)]) };
  }
  return { ...base, kind: "sentenceMeaning", instruction: "What does this sentence mean?", prompt: phrase.zh, promptHanzi: true, detail: phrase.pinyin, audio: phrase.zh, optionsHanzi: false, ...choices(phrase.english, [...others.map((p) => p.english), ...words.map((w) => w.exEn)]) };
}

function lessonQuestion(item) {
  const options = shuffle([...item.distractors, item.answer]);
  const instruction = { grammar: "Grammar", cloze: "Fill in the blank", translate: "Say it in Mandarin", from_cantonese: "From Cantonese to Mandarin" }[item.kind] ?? "What does it mean?";
  return {
    kind: "lesson", instruction, prompt: item.prompt, promptHanzi: false, detail: "From your class", options,
    answerIndex: options.indexOf(item.answer), optionsHanzi: hasCJK(item.answer), lessonItemID: item.id,
    explanation: item.explanation, sayAfter: hasCJK(item.answer) ? item.answer : null, readings: {},
  };
}

/** The daily test (10 questions): 4 places kept for new words (newest class first, then the classes take turns),
 *  saved words that are due first, up to 2 sentences, up to 2 questions Claude wrote about recent classes (5 once
 *  no new words wait), and the rest for words that are due. Another test the same day moves on: what was already
 *  asked today comes last, only to fill it up. The saved drill: only saved words and sentences. */
export function buildQuiz(mode = "daily", now = Date.now()) {
  const length = data.settings.length || 10;
  // What is marked "Don't show" (or comes from a class marked so) is left out, answers and decoys too.
  const words = Object.values(data.words).filter(isShown);
  const phrases = Object.values(data.phrases).filter((p) => p.english && isShown(p));
  const byDue = (a, b) => (a.starred ? 0 : 1) - (b.starred ? 0 : 1) || a.dueAt - b.dueAt;
  const questions = [];

  if (mode === "saved") {
    const savedWords = words.filter((w) => w.starred).sort((a, b) => a.dueAt - b.dueAt);
    const lines = phrases.filter((p) => p.starred).sort((a, b) => a.dueAt - b.dueAt);
    const lineSlots = Math.min(lines.length, Math.max(Math.floor(length / 3), length - savedWords.length));
    lines.slice(0, lineSlots).forEach((p, i) => questions.push(phraseQuestion(p, phrases, words, i)));
    savedWords.slice(0, length - questions.length).forEach((w, i) => questions.push(wordQuestion(w, words, i)));
    return shuffle(questions);
  }

  const today = startOfDay(now);
  const askedToday = (t) => (t ?? 0) >= today;
  const done = new Set(data.doneItems);
  const items = Object.values(data.lessonItems).filter((q) => !isHiddenClass(q.lessonID));
  const recent = items.filter((q) => !done.has(q.id) && !askedToday(q.askedAt)).sort((a, b) => b.createdAt - a.createdAt);
  // Every grammar point of a class has its own question, so they all come up in turn.
  const grammar = recent.filter((q) => q.kind === "grammar");
  const others = recent.filter((q) => q.kind !== "grammar");
  // Every daily test keeps a few places for new words (4 of 10), so new classes' words really come up.
  const fresh = words.filter(isNew);
  const newPlaces = words.length >= 2 ? Math.min(fresh.length, Math.max(2, Math.round(length * 0.4))) : 0;
  const newWords = newWordOrder(fresh);
  const room = length - newPlaces;
  // Class questions, grammar and the rest taking turns: up to 5, or a third of the other places while new
  // words wait, so words already learned still get their reviews.
  const turns = [grammar[0], grammar[1], others[0], grammar[2], others[1]].filter(Boolean);
  const classCap = newPlaces ? Math.max(1, Math.floor(room / 3)) : 5;
  const classItems = words.length >= 2 ? turns.slice(0, classCap) : [...grammar, ...others].slice(0, length);
  classItems.forEach((q) => questions.push(lessonQuestion(q)));
  const laterTest = items.some((q) => askedToday(q.askedAt)) || words.some((w) => askedToday(w.lastAt)) || phrases.some((p) => askedToday(p.lastAt));

  const dueLines = phrases.filter((p) => isDue(p, now) && !askedToday(p.lastAt)).sort(byDue);
  const lineSlots = Math.min(dueLines.length, Math.max(1, Math.floor(length / 5)) + (dueLines[0]?.starred ? 1 : 0),
    Math.max(0, room - questions.length));
  dueLines.slice(0, lineSlots).forEach((p, i) => questions.push(phraseQuestion(p, phrases, words, i)));

  if (words.length < 2) return shuffle(questions);
  const slots = Math.max(0, length - questions.length);
  const due = words.filter((w) => !isNew(w) && isDue(w, now) && !askedToday(w.lastAt)).sort(byDue);
  // Saved words that are due come first; the other due words leave the new words their places.
  const savedDue = due.filter((w) => w.starred);
  let picked = savedDue.slice(0, slots);
  picked = picked.concat(due.filter((w) => !w.starred).slice(0, Math.max(0, slots - newPlaces - picked.length)));
  // A later test the same day takes as many new words as fit.
  const newQuota = laterTest ? slots : Math.max(newPlaces, Math.floor(slots / 2));
  picked = picked.concat(newWords.slice(0, Math.max(0, Math.min(newQuota, slots - picked.length))));
  if (picked.length < slots) {
    // Then more new words, then the words practised longest ago, and only last the ones already asked today.
    const ids = new Set(picked.map((w) => w.id));
    const order = (w) => (askedToday(w.lastAt) ? 1 : 0);
    const practised = words.filter((w) => !ids.has(w.id) && !isNew(w))
      .sort((a, b) => order(a) - order(b) || (a.lastAt ?? 0) - (b.lastAt ?? 0));
    picked = picked.concat([...newWords.filter((w) => !ids.has(w.id)), ...practised].slice(0, slots - picked.length));
  }
  picked.forEach((w, i) => questions.push(wordQuestion(w, words, i)));
  return shuffle(questions);
}

/** Records an answer the first time a question is asked (retries don't move the schedule). */
/** "Don't show" on a test question: its word or sentence leaves tests and the word of the day;
 *  a class question counts as done, so it isn't asked again. */
export function hideQuestion(question) {
  if (question.wordID && data.words[question.wordID]) data.words[question.wordID].hidden = true;
  if (question.phraseID && data.phrases[question.phraseID]) data.phrases[question.phraseID].hidden = true;
  if (question.lessonItemID && !data.doneItems.includes(question.lessonItemID)) data.doneItems.push(question.lessonItemID);
  save();
}

export function recordAnswer(question, correct) {
  if (question.retry) return;
  if (question.wordID && data.words[question.wordID]) review(data.words[question.wordID], correct);
  if (question.phraseID && data.phrases[question.phraseID]) review(data.phrases[question.phraseID], correct);
  if (question.lessonItemID && data.lessonItems[question.lessonItemID]) data.lessonItems[question.lessonItemID].askedAt = Date.now();
  if (question.lessonItemID && correct && !data.doneItems.includes(question.lessonItemID)) data.doneItems.push(question.lessonItemID);
  save();
}

// MARK: Sound

let voices = [];
const loadVoices = () => { voices = window.speechSynthesis?.getVoices() ?? []; };
loadVoices();
window.speechSynthesis?.addEventListener?.("voiceschanged", loadVoices);

/** Reads Chinese aloud with the device's best voice: Mandarin (zh-CN) or Cantonese (zh-HK). */
/** Jyutping has tone numbers (keoi5); pinyin has tone marks. */
const isJyutping = (reading) => /\d/.test(reading ?? "");

/** True for words and sentences from a Cantonese class (their reading is Jyutping). */
function isCantoneseLine(text) {
  const line = text.trim();
  for (const w of Object.values(data.words)) {
    if (w.hanzi === line && isJyutping(w.pinyin)) return true;
    if (w.exZh === line && isJyutping(w.exPy)) return true;
  }
  return Object.values(data.phrases).some((p) => p.zh === line && isJyutping(p.pinyin));
}

export function speak(text, { slow = false, cantonese = false } = {}) {
  const synth = window.speechSynthesis;
  if (!synth || !text) return;
  synth.cancel();
  cantonese = cantonese || isCantoneseLine(text);
  const lang = cantonese ? "zh-HK" : "zh-CN";
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  const match = voices.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(lang.toLowerCase()));
  utterance.voice = match.find((v) => /google|premium|enhanced|natural/i.test(v.name)) ?? match[0] ?? null;
  utterance.rate = slow ? 0.55 : 0.95;
  synth.speak(utterance);
}

const effects = {};
export function playEffect(name) {
  if (!data.settings.sounds) return;
  const audio = effects[name] ?? (effects[name] = new Audio(`sounds/${name}.wav`));
  audio.volume = name === "finish" ? 0.9 : 0.75;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

// MARK: Pinyin for Chinese the notes didn't spell out

const vowel = "aeiouüvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ";
const syllable = new RegExp(`(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?[${vowel}]+(?:ng(?![${vowel}])|n(?![${vowel}])|r(?![${vowel}]))?`, "gi");
const cjkChars = (s) => [...s].filter((c) => hasCJK(c));
const syllables = (py) => py.toLowerCase().replace(/[^a-zü' āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g, " ").match(syllable) ?? [];

/** Character -> pinyin, learnt from the words and sentences on this device. */
function characterReadings() {
  const map = {};
  const learn = (zh, py) => {
    const chars = cjkChars(zh), sy = syllables(py ?? "");
    if (chars.length && chars.length === sy.length) chars.forEach((c, i) => { map[c] ??= sy[i]; });
  };
  for (const w of Object.values(data.words)) { learn(w.hanzi, w.pinyin); learn(w.exZh, w.exPy); }
  for (const p of Object.values(data.phrases)) learn(p.zh, p.pinyin);
  return map;
}

/** Pinyin for Chinese text: a known word or sentence, else character by character when every one is known. */
export function readingOf(text) {
  const t = trim(text);
  if (!hasCJK(t)) return null;
  if (data.words[t]?.pinyin) return data.words[t].pinyin;
  if (data.phrases[t]?.pinyin) return data.phrases[t].pinyin;
  const map = characterReadings();
  const chars = cjkChars(t);
  return chars.every((c) => map[c]) ? chars.map((c) => map[c]).join(chars.length > 4 ? " " : "") : null;
}
