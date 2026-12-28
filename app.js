// JavaScript = 画面の「動き」。スタンプ、ポイント計算、保存をしています。
'use strict';

/* ========== 1. 最初に入っている内容 ==========
   一度アプリを開いたあとは、端末に保存された内容が優先されます。
   変えたいときは、アプリの「おうちの ひと」画面から変えてください。 */
// 並び: 絵, 文言, もらえるポイント, スペシャルかどうか
// 漢字のすぐあとに ( ) で読みを書くと、ルビ(ふりがな)になります
const FIRST_TASKS = [
  ['🥁', 'ドラムの 練習(れんしゅう)をした', 1, false],
  ['✏️', 'お勉強(べんきょう)をした', 1, false],
  ['👕', '脱(ぬ)いだ服(ふく)を 洗濯機(せんたくき)に 入(い)れた', 1, false],
  ['🦷', '歯磨(はみが)きをした', 1, false],
  ['🍚', 'ご飯(はん)を 40分(ぷん)で食(た)べた', 1, false],
  ['🛏️', '22時(じ)に 寝室(しんしつ)へ行(い)った', 1, false],
  ['🧹', 'ママの お手伝(てつだ)いをした', 1, true],
];
const FIRST_REWARDS = [
  ['🍪', 'おやつ', 5],
  ['🛝', '公園(こうえん)', 10],
  ['📺', '好(す)きな 動画(どうが)', 15],
];
const EMOJIS = ('🥁 🎹 🎵 ✏️ 📖 🎒 👕 🧦 👟 🦷 🛁 🚽 🍚 🥕 🥛 🧹 🧸 🍽️ 🛏️ ⏰ 🌱 🐶 🏃 ⚽ ' +
  '🍪 🍦 🍰 🍭 🍔 🍓 🛝 📺 🎮 🎬 🎨 🎡 🚗 🚃 🏊 🎁 📚 ❤️').split(' ');

/* ========== 2. 保存(localStorage=ブラウザの中のメモ帳) ========== */
const SAVE_KEY = 'stamp-app';
const HISTORY_MAX = 200;

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const makeTask = ([emoji, label, points, special]) => ({ id: newId(), emoji, label, points, special });
const makeReward = ([emoji, label, cost]) => ({ id: newId(), emoji, label, cost });

// 日づけを '2026-12-28' の形にする
function dateKey(d) {
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
const today = () => dateKey(new Date());

/* 記録の形
   合計ポイントは直接おぼえず、「start + 毎日のスタンプ + ボーナス + 交換や修正」から毎回計算します。
   こうすると、2台のスマホで同じものを押しても二重に数えません。
   days['2026-12-28'] = {
     got:   { やることのid: 押したもの },   … 同じidは1つしか入らない
     bonus: 全部できたボーナス,
     all:   全部できたか,
     tx:    { id: 交換やポイント修正 },
   } */
function firstState() {
  const s = {
    v: 4, pin: '',
    bonus: 1,    // 全部できた日のボーナスポイント(0ならなし)
    sound: true, // 音を鳴らすか(これだけは共有せず、端末ごとに決める)
    tasks: FIRST_TASKS.map(makeTask),
    rewards: FIRST_REWARDS.map(makeReward),
    start: 0,    // 日ごとの記録を始める前に持っていたポイント
    old: [],     // 日ごとの記録を始める前の、りれき
    days: {},
  };
  s.points = countPoints(s);
  return s;
}
const blankDay = () => ({ got: {}, bonus: 0, all: false, tx: {} });

function countPoints(s) {
  let sum = s.start;
  for (const day of Object.values(s.days)) {
    sum += day.bonus;
    for (const x of Object.values(day.got)) sum += x.points;
    for (const x of Object.values(day.tx)) sum += x.delta;
  }
  return Math.max(0, sum);
}

const toCount = (v, min) => Math.min(9999, Math.max(min, Math.floor(Number(v)) || 0));

// 前の版(ひらがな表記)の記録を、ポイントやスタンプを残したまま新しい形に直す
const OLD_LABELS = {
  'ドラムの れんしゅう': FIRST_TASKS[0][1],
  'おべんきょう': FIRST_TASKS[1][1],
  'おきがえを せんたくきに いれた': FIRST_TASKS[2][1],
  'はみがき できた': FIRST_TASKS[3][1],
  'ごはんを 40ぷんで たべた': FIRST_TASKS[4][1],
  'ママの おてつだい': FIRST_TASKS[6][1],
  'こうえん': FIRST_REWARDS[1][1],
  'すきな どうが': FIRST_REWARDS[2][1],
};
function upgrade(s) {
  const rename = (x) => ({ ...x, label: OLD_LABELS[x.label] || x.label });
  const tasks = s.tasks.map((t) => ({ ...rename(t), points: 1, special: t.label === 'ママの おてつだい' }));
  if (!tasks.some((t) => String(t.label).includes('22時'))) {
    const at = tasks.findIndex((t) => t.special);
    tasks.splice(at < 0 ? tasks.length : at, 0, makeTask(FIRST_TASKS[5]));
  }
  const st = s.stamps || {};
  const got = Object.fromEntries((Array.isArray(st.ids) ? st.ids : []).map((id) => [id, 1]));
  return { ...s, tasks, rewards: s.rewards.map(rename), stamps: { date: st.date, got } };
}

// (前の版の形)その日の記録をひとつ作る。all は「スペシャル以外を全部できたか」
function makeDay(tasks, got) {
  const normal = tasks.filter((t) => !t.special);
  return {
    all: normal.length > 0 && normal.every((t) => got[t.id] > 0),
    done: tasks.filter((t) => got[t.id] > 0)
      .map((t) => ({ emoji: t.emoji, label: t.label, points: got[t.id], special: t.special })),
  };
}

// 前の版の記録を読む
function readOldState(s) {
  if (!s || !Array.isArray(s.tasks) || !Array.isArray(s.rewards) || !Number.isFinite(s.points)) {
    throw new Error('データの形が違います');
  }
  if (!(s.v >= 2)) s = upgrade(s);
  const item = (x) => ({ id: String(x.id || newId()), emoji: String(x.emoji || '⭐'), label: String(x.label || '') });
  const st = s.stamps || {};
  const tasks = s.tasks.map((t) => ({ ...item(t), points: toCount(t.points, 1), special: t.special === true }));
  const got = Object.fromEntries(Object.entries(st.got || {}).map(([id, n]) => [id, toCount(n, 1)]));
  const date = String(st.date || '');
  // カレンダーがなかった版の記録なら、最後に押した日の分だけカレンダーに入れる
  const days = s.days || (Object.keys(got).length ? { [date]: makeDay(tasks, got) } : {});
  return {
    v: 3,
    bonus: s.bonus === undefined ? 1 : toCount(s.bonus, 0),
    sound: s.sound !== false,
    pin: /^\d{4}$/.test(s.pin) ? s.pin : '',
    points: toCount(s.points, 0),
    tasks,
    rewards: s.rewards.map((r) => ({ ...item(r), cost: toCount(r.cost, 1) })),
    stamps: { date, got, bonus: toCount(st.bonus, 0) },
    days: Object.fromEntries(Object.entries(days)
      .filter(([key, d]) => /^\d{4}-\d\d-\d\d$/.test(key) && d && Array.isArray(d.done))
      .map(([key, d]) => [key, {
        all: d.all === true,
        done: d.done.map((x) => ({ emoji: String(x.emoji), label: String(x.label), points: toCount(x.points, 0), special: x.special === true })),
      }])),
    history: (Array.isArray(s.history) ? s.history : []).slice(0, HISTORY_MAX)
      .map((h) => ({ at: Number(h.at) || 0, text: String(h.text), delta: Number(h.delta) || 0 })),
  };
}

const BONUS_NAME = '全部クリアボーナス';
const OLD_BONUS_NAME = '全部できたボーナス'; // 前の版の記録を読むため

// 前の版の記録を、合計ポイントを変えずに今の形に直す
function toDailyState(s) {
  const days = {};
  for (const [date, d] of Object.entries(s.days)) {
    const logs = s.history.filter((h) => dateKey(new Date(h.at)) === date);
    const day = blankDay();
    // 押したあとに文言を変えていたら、名前では見つからない。最後に押した日の分は、残りの id から探す
    const rest = date === s.stamps.date
      ? Object.keys(s.stamps.got).filter((id) => !d.done.some((x) => s.tasks.some((t) => t.id === id && t.label === x.label))) : [];
    d.done.forEach((x, i) => {
      const task = s.tasks.find((t) => t.label === x.label) || s.tasks.find((t) => t.id === rest[0] && rest.shift());
      const log = logs.find((h) => h.delta > 0 && h.text === plain(x.label));
      day.got[task ? task.id : 'old' + i] = { ...x, at: log ? log.at : new Date(`${date}T12:00:00`).getTime() + i };
    });
    day.all = d.all;
    day.bonus = date === s.stamps.date ? s.stamps.bonus
      : Math.max(0, logs.filter((h) => h.text.includes(OLD_BONUS_NAME)).reduce((sum, h) => sum + h.delta, 0));
    for (const h of logs) {
      if (h.text.startsWith('ごほうび: ') || h.text === 'ポイントの修正') day.tx[newId()] = { at: h.at, text: h.text, delta: h.delta };
    }
    days[date] = day;
  }
  const next = { ...s, v: 4, start: 0, days, old: s.history.filter((h) => !days[dateKey(new Date(h.at))]) };
  let sum = 0;
  for (const day of Object.values(days)) {
    sum += day.bonus;
    for (const x of Object.values(day.got)) sum += x.points;
    for (const x of Object.values(day.tx)) sum += x.delta;
  }
  next.start = s.points - sum;
  return next;
}

// 読みこんだデータの形をたしかめる。おかしければエラーにする
function checkState(raw) {
  const s = raw && raw.v >= 4 ? raw : toDailyState(readOldState(raw));
  if (!Array.isArray(s.tasks) || !Array.isArray(s.rewards)) throw new Error('データの形が違います');
  const item = (x) => ({ id: String(x.id || newId()), emoji: String(x.emoji || '⭐'), label: String(x.label || '') });
  const whole = (n) => Math.trunc(Number(n)) || 0;
  const mapOf = (box, fn) => Object.fromEntries(Object.entries(box || {}).map(([id, x]) => [id, fn(x)]));
  const log = (h) => ({ at: whole(h.at), text: String(h.text), delta: whole(h.delta) });
  const days = {};
  for (const [date, d] of Object.entries(s.days || {})) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !d) continue;
    days[date] = {
      got: mapOf(d.got, (x) => ({ emoji: String(x.emoji), label: String(x.label), points: toCount(x.points, 0), special: x.special === true, at: whole(x.at) })),
      bonus: toCount(d.bonus, 0),
      all: d.all === true,
      tx: mapOf(d.tx, log),
    };
  }
  const next = {
    v: 4,
    pin: /^\d{4}$/.test(s.pin) ? s.pin : '',
    bonus: s.bonus === undefined ? 1 : toCount(s.bonus, 0),
    sound: s.sound !== false,
    tasks: s.tasks.map((t) => ({ ...item(t), points: toCount(t.points, 1), special: t.special === true })),
    rewards: s.rewards.map((r) => ({ ...item(r), cost: toCount(r.cost, 1) })),
    start: whole(s.start),
    old: (Array.isArray(s.old) ? s.old : []).slice(0, HISTORY_MAX).map(log),
    days,
  };
  next.points = countPoints(next);
  return next;
}

function load() {
  let text = null;
  try {
    text = localStorage.getItem(SAVE_KEY);
    if (text) return checkState(JSON.parse(text));
  } catch (e) {
    // 壊れたデータは上書きせず、別の名前で残しておく
    try { if (text) localStorage.setItem(SAVE_KEY + '-broken', text); } catch (e2) { /* 保存できない端末 */ }
  }
  return firstState();
}

function save() {
  state.points = countPoints(state);
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (e) {
    toast('この ブラウザでは 記録(きろく)を 保存(ほぞん)できません');
  }
  pushChanges(); // 共有しているときは、変わった所をネットにも送る
}

let state; // いまの記録。最後の「はじまり」で読みこむ

const todayLog = () => state.days[today()] || blankDay();
function openToday() { // 今日の記録に書きこむとき用
  if (!state.days[today()]) state.days[today()] = blankDay();
  return state.days[today()];
}

let shownDay = today();
// 日づけが変わったら true を返す(スタンプは日ごとなので、自動で空に戻る)
function checkNewDay() {
  if (shownDay === today()) return false;
  shownDay = today();
  return true;
}

// 交換やポイントの修正を記録する(0より小さくはしない)
function addPoints(delta, text) {
  openToday().tx[newId()] = { at: Date.now(), text, delta: Math.max(delta, -state.points) };
  save();
}

const isDone = (task) => Boolean(todayLog().got[task.id]);

// スペシャル以外を全部できたか
function isAll(tasks, got) {
  const normal = tasks.filter((t) => !t.special);
  return normal.length > 0 && normal.every((t) => got[t.id]);
}
const allDone = () => isAll(state.tasks, todayLog().got);

// 「全部できた」になったときに印とボーナスをつける。ボーナスは1日1回だけ
function markAll(day) {
  day.all = true;
  if (!day.bonus) day.bonus = state.bonus;
}

// スタンプをつける。これで「全部できた」になったら true を返す
function addStamp(task) {
  const before = allDone();
  const day = openToday();
  day.got[task.id] = { emoji: task.emoji, label: task.label, points: task.points, special: task.special, at: Date.now() };
  const completed = !before && allDone();
  if (completed) markAll(day);
  save();
  return completed;
}
// 取り消すと、押したときにもらったポイントも消える
function removeStamp(task) {
  const day = openToday();
  delete day.got[task.id];
  if (!task.special) { // 全部ではなくなったので、ボーナスも戻す
    day.all = false;
    day.bonus = 0;
  }
  save();
}

// りれき。新しい順にならべる
function makeHistory() {
  const list = [...state.old];
  for (const day of Object.values(state.days)) {
    const got = Object.values(day.got);
    for (const x of got) list.push({ at: x.at, text: plain(x.label), delta: x.points });
    if (day.bonus) list.push({ at: Math.max(0, ...got.map((x) => x.at)) + 1, text: BONUS_NAME, delta: day.bonus });
    list.push(...Object.values(day.tx));
  }
  return list.sort((a, b) => b.at - a.at).slice(0, HISTORY_MAX);
}

/* ========== 共有のしくみ ==========
   ネットとのやりとりは sync.js が担当します。ここでは「どこが変わったか」を調べて、合わせます。
   shadow = 最後にネットと合わせたときの記録。今の記録と比べると、まだ送っていない変更が分かります。 */
const SHADOW_KEY = 'stamp-app-shadow';
const SHARED = ['tasks', 'rewards', 'bonus', 'pin', 'start', 'old'];
const copy = (x) => JSON.parse(JSON.stringify(x));
// 中身が同じか。{a,b} と {b,a} のような順番の違いは気にしない
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
}

// from から to への変更を、1か所ずつの一覧にする。value が undefined なら「消す」
function findChanges(from, to) {
  const list = [];
  for (const k of SHARED) if (!same(from[k], to[k])) list.push({ date: null, path: [k], value: copy(to[k]) });
  for (const date of new Set([...Object.keys(from.days), ...Object.keys(to.days)])) {
    const a = from.days[date] || blankDay();
    const b = to.days[date] || blankDay();
    for (const k of ['bonus', 'all']) if (a[k] !== b[k]) list.push({ date, path: [k], value: b[k] });
    for (const k of ['got', 'tx']) {
      for (const id of new Set([...Object.keys(a[k]), ...Object.keys(b[k])])) {
        if (!same(a[k][id], b[k][id])) list.push({ date, path: [k, id], value: b[k][id] && copy(b[k][id]) });
      }
    }
  }
  return list;
}
function applyChanges(target, list) {
  for (const { date, path, value } of list) {
    if (date && !target.days[date]) target.days[date] = blankDay();
    let box = date ? target.days[date] : target;
    if (path.length === 2) box = box[path[0]];
    const key = path[path.length - 1];
    if (value === undefined) delete box[key];
    else box[key] = copy(value);
  }
}

const share = {
  mode: 'off',   // off=使っていない / busy=準備中 / on=共有中 / wait=電波待ち / login=ログインが必要 / error=エラー
  text: '',
  send: null,    // sync.js が入れる: 変更をネットに送る
  login: null, logout: null, reset: null, // sync.js が入れる
};
let shadow = null;
function setShadow(next) {
  shadow = next && copy(next);
  try {
    if (shadow) localStorage.setItem(SHADOW_KEY, JSON.stringify(shadow));
    else localStorage.removeItem(SHADOW_KEY);
  } catch (e) { /* 保存できない端末 */ }
}
function loadShadow() {
  try { return checkState(JSON.parse(localStorage.getItem(SHADOW_KEY))); } catch (e) { return null; }
}

function pushChanges() {
  if (!shadow || !share.send) return;
  const list = findChanges(shadow, state);
  if (!list.length) return;
  const undo = findChanges(state, shadow); // 送れなかったとき、「まだ送っていない」に戻すため
  setShadow(state);
  share.send(list, undo);
}

// ネットから届いた記録に、まだ送っていない変更を足して、今の記録にする
function receiveShared(remote) {
  const before = state;
  const next = checkState({ ...remote, v: 4, sound: state.sound });
  const mine = findChanges(shadow, state);
  shadow = copy(next);
  applyChanges(next, mine);
  state = next;
  const day = state.days[today()];
  if (day && !day.all && isAll(state.tasks, day.got)) markAll(day); // 2台で分けて押して、全部そろったとき
  setShadow(shadow);
  save();
  if (!same(before, state)) renderSoon();
}

function setShare(mode, text) {
  if (share.mode === mode && share.text === text) return;
  share.mode = mode;
  share.text = text;
  $('#share-warn').hidden = !(shadow && (mode === 'login' || mode === 'error'));
  if (view === 'parent') renderSoon();
}

// 文字を入力している最中は、画面の作り直しを待つ
let renderWaiting = false;
const isTyping = () => view === 'parent' && document.activeElement && document.activeElement.matches('#parent-body input');
function renderSoon() {
  if (isTyping()) renderWaiting = true;
  else { renderWaiting = false; render(); }
}

/* ========== 3. 画面づくりの小さな道具 ========== */
const $ = (selector) => document.querySelector(selector);

// 部品をひとつ作る。例: el('button', { class: 'task' }, 'もじ')
function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key === 'onclick' || key === 'onchange' || key === 'disabled' || key === 'value') node[key] = value;
    else node.setAttribute(key, value);
  }
  if (tag === 'button') node.type = 'button';
  node.append(...children);
  return node;
}

// 「練習(れんしゅう)」を、ルビつきの文字に変える
const RUBY = /([\u3400-\u9fff々]+)[(（]([ぁ-ゖァ-ヺー]+)[)）]/g;
// 文言の中の空白は「ここで改行してよい」という印。画面には出さない(英単語の間だけは残す)
function splitWords(text) {
  const words = text.split(/[ 　]+/).filter(Boolean);
  const isAscii = (ch) => /[!-~]/.test(ch);
  return words.map((word, i) => ({
    word,
    gap: i > 0 && isAscii(words[i - 1].slice(-1)) && isAscii(word[0]) ? ' ' : '',
  }));
}
const plain = (text) => splitWords(text).map((w) => w.gap + w.word).join('').replace(RUBY, '$1');

// ルビをひとつ作る。読みが長いときは小さくして、となりの文字にかぶらないようにする
function makeRuby(base, reading) {
  const rt = el('span', { class: 'rt', 'aria-hidden': 'true' }, reading);
  const width = [...base].reduce((sum, ch) => sum + (/[!-~]/.test(ch) ? 0.5 : 1), 0); // 数字は半分の幅
  const size = (width + 0.5) / reading.length;
  if (size < 0.5) rt.style.fontSize = `${Math.max(0.3, size)}em`;
  return el('span', { class: 'ruby' }, base, rt);
}
function rich(text) {
  const nodes = [];
  splitWords(text).forEach(({ word, gap }, i) => {
    if (i) nodes.push(gap || el('wbr', {}));
    const span = el('span', { class: 'word' }); // まとまりの途中では改行しない
    let last = 0;
    for (const m of word.matchAll(RUBY)) {
      word.slice(last, m.index).split('★').forEach((part, n) => span.append(...(n ? [pointStar()] : []), part));
      span.append(makeRuby(m[1], m[2]));
      last = m.index + m[0].length;
    }
    // ★ は、ポイントの星の絵にする
    word.slice(last).split('★').forEach((part, n) => span.append(...(n ? [pointStar()] : []), part));
    nodes.push(span);
  });
  return nodes;
}

/* --- ドット絵 --- */
const INK = [26, 28, 44]; // ドット絵のふちの色
const iconCache = {};
// 絵文字を小さく描き直して、ドット絵にする。grid は、たてよこのドットの数
function pixelIcon(emoji, grid = 24) {
  const key = grid + emoji;
  try {
    if (!iconCache[key]) iconCache[key] = drawPixelIcon(emoji, grid);
    return el('img', { class: 'pixel', src: iconCache[key], alt: '', draggable: 'false' });
  } catch (e) {
    return el('span', { class: 'pixel-text' }, emoji); // 描けない端末では、絵文字のまま出す
  }
}
function drawPixelIcon(emoji, grid) {
  const size = 160;
  const big = document.createElement('canvas');
  big.width = big.height = size;
  const pen = big.getContext('2d', { willReadFrequently: true });
  pen.font = '110px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(emoji, size / 2, size / 2);
  // 絵のある範囲をさがす
  const src = pen.getImageData(0, 0, size, size).data;
  let [x1, y1, x2, y2] = [size, size, -1, -1];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (src[(y * size + x) * 4 + 3] < 40) continue;
      x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
    }
  }
  if (x2 < 0) throw new Error('絵が描けません');
  // ふちの1ドットを残して、小さな紙に縮める(1ドットの色は、その範囲の平均)
  const w = x2 - x1 + 1;
  const h = y2 - y1 + 1;
  const cell = Math.max(w, h) / (grid - 2);
  const left = x1 - (cell * grid - w) / 2;
  const top = y1 - (cell * grid - h) / 2;
  const small = document.createElement('canvas');
  small.width = small.height = grid;
  const smallPen = small.getContext('2d');
  const image = smallPen.createImageData(grid, grid);
  const solid = [];
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let [r, g, b, a, n] = [0, 0, 0, 0, 0];
      for (let y = Math.floor(top + gy * cell); y < top + (gy + 1) * cell; y++) {
        for (let x = Math.floor(left + gx * cell); x < left + (gx + 1) * cell; x++) {
          n++;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          const i = (y * size + x) * 4;
          const alpha = src[i + 3] / 255;
          r += src[i] * alpha; g += src[i + 1] * alpha; b += src[i + 2] * alpha; a += alpha;
        }
      }
      if (a / n < 0.45) continue;
      const at = gy * grid + gx;
      solid[at] = true;
      const step = (v) => Math.min(255, Math.round(v / a / 32) * 32); // 色の数を減らす
      image.data.set([step(r), step(g), step(b), 255], at * 4);
    }
  }
  // まわりに濃い色のふちをつける
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const at = y * grid + x;
      if (solid[at]) continue;
      if ((x > 0 && solid[at - 1]) || (x < grid - 1 && solid[at + 1]) || solid[at - grid] || solid[at + grid]) {
        image.data.set([...INK, 255], at * 4);
      }
    }
  }
  smallPen.putImageData(image, 0, 0);
  return small.toDataURL();
}

// ポイントの星。絵文字は端末ごとに形が違うので、自分で描いた同じ絵をどこでも使う
// # = ふち、Y = 金色、W = 明るい所、O = かげ
const STAR = [
  '.......##.......', '......#WY#......', '......#WY#......', '.....#WYYY#.....',
  '.....#WYYY#.....', '######WYYY######', '#WWWWYYYYYYYYYO#', '.#YYYYYYYYYYYO#.',
  '..#YYYYYYYYYO#..', '...#YYYYYYYO#...', '...#YYYYYYYO#...', '..#YYYYYYYYYO#..',
  '..#YYYYYYYYYO#..', '.#YYYYO##YYYYO#.', '.#YYO##..##YYO#.', '.####......####.',
];
const STAR_COLORS = { '#': '#3a2a10', Y: '#ffc91f', W: '#fff3b0', O: '#f08c00' };
const starUrl = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 16 16" shape-rendering="crispEdges">${
    STAR.map((line, y) => [...line].map((ch, x) => (ch === '.' ? ''
      : `<rect x="${x}" y="${y}" width="1" height="1" fill="${STAR_COLORS[ch]}"/>`)).join('')).join('')}</svg>`);
const pointStar = () => el('img', { class: 'star', src: starUrl, alt: '★', draggable: 'false' });

// ポイントの数字。1 = ぬるドット(よこ3 × たて5)
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001010010', '111101111101111', '111101111001111'];
function pixelNumber(n) {
  const text = String(n);
  let dots = '';
  [...text].forEach((ch, k) => [...DIGITS[ch]].forEach((dot, i) => {
    if (dot === '1') dots += `<rect x="${k * 4 + (i % 3)}" y="${Math.floor(i / 3)}" width="1" height="1"/>`;
  }));
  const box = el('span', { 'aria-hidden': 'true' });
  box.innerHTML = `<svg viewBox="0 0 ${text.length * 4 - 1} 5" shape-rendering="crispEdges" fill="currentColor">${dots}</svg>`;
  return [box, el('span', { class: 'sr-only' }, text)]; // 読み上げ用に、ふつうの数字も入れておく
}

let toastTimer;
// center を true にすると、画面の中央に大きく出す
function toast(text, center = false, ms = 1800) {
  $('#toast').classList.toggle('center', center);
  $('#toast').replaceChildren(...rich(text));
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), ms);
}

let focusBefore = null;
let dialogLocked = false; // true の間は、外側を押しても閉じない(必ずどちらかを選んでほしいとき)
function openDialog(label, ...children) {
  dialogLocked = false;
  if ($('#overlay').hidden) focusBefore = document.activeElement;
  $('#dialog').setAttribute('aria-label', label);
  $('#dialog').replaceChildren(...children);
  $('#overlay').hidden = false;
  $('#dialog').focus();
}
function closeDialog() {
  $('#overlay').hidden = true;
  if (focusBefore && focusBefore.isConnected) focusBefore.focus();
}

// 「はい / やめる」をきく
function ask({ emoji = '', title, text = '', yes, no, onYes }) {
  const choices = el('div', { class: 'choices' });
  if (no) choices.append(el('button', { onclick: closeDialog }, ...rich(no)));
  choices.append(el('button', { class: 'main', onclick: () => { closeDialog(); if (onYes) onYes(); } }, ...rich(yes)));
  openDialog(plain(title), el('div', { class: 'big' }, emoji ? pixelIcon(emoji) : ''), el('h2', {}, ...rich(title)), el('p', {}, ...rich(text)), choices);
}

let view = 'home';
function show(name) {
  view = name;
  parentPage = null;
  hideUndo();
  stopConfetti();
  $('#toast').classList.remove('show');
  for (const v of ['home', 'rewards', 'calendar', 'parent']) $('#view-' + v).hidden = v !== name;
  window.scrollTo(0, 0);
  render();
}

function render() {
  document.querySelectorAll('.points-num').forEach((n) => { n.replaceChildren(...pixelNumber(state.points)); });
  if (view === 'home') renderHome();
  if (view === 'rewards') renderRewards();
  if (view === 'calendar') renderCalendar();
  if (view === 'parent') renderParent();
}

/* ========== 4. やること画面 ========== */
// やることのカードに押す、横長の「クリア」スタンプ。ここだけはドット絵にせず、なめらかに描く
function clearStamp() {
  const box = el('span', { class: 'stamp', 'aria-hidden': 'true' });
  box.innerHTML = `<svg viewBox="0 0 120 54">
    <rect x="0" y="0" width="120" height="54" rx="11" fill="#fff"/>
    <rect x="5" y="5" width="110" height="44" rx="7" fill="none" stroke="#e6202c" stroke-width="5"/>
    <rect x="11" y="11" width="98" height="32" rx="3" fill="none" stroke="#e6202c" stroke-width="1.5"/>
    <text x="60" y="36.5" text-anchor="middle" font-size="27" font-weight="bold" fill="#e6202c">クリア</text></svg>`;
  return box;
}

// カレンダーの「全部クリアした日」につける、赤い花まるの絵
function stampPicture(text, size) {
  let petals = '';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    petals += `<circle cx="${50 + 36 * Math.cos(a)}" cy="${50 + 36 * Math.sin(a)}" r="11"/>`;
  }
  const box = el('span', { class: 'stamp', 'aria-hidden': 'true' });
  box.innerHTML = `<svg viewBox="0 0 100 100">
    <g fill="#fff" stroke="#fff" stroke-width="5">${petals}</g>
    <g fill="#e8303a">${petals}<circle cx="50" cy="50" r="38"/></g>
    <circle cx="50" cy="50" r="34" fill="#fff"/>
    <circle cx="50" cy="50" r="30.5" fill="none" stroke="#e8303a" stroke-width="2"/>
    <text x="50" y="${50 + size * 0.37}" text-anchor="middle" font-size="${size}" font-weight="bold" fill="#d81e2c">${text}</text></svg>`;
  return box;
}

function taskButton(task, i, justStamped) {
  const done = isDone(task);
  const button = el('button', {
    class: `task ${task.special ? 'special' : 'c' + (i % 6)}${done ? ' done' : ''}`,
    'data-id': task.id,
    'aria-pressed': String(done),
    'aria-label': `${plain(task.label)} ${task.points}ポイント`,
    onclick: () => pressTask(task.id),
  },
  el('span', { class: 'pic' }, el('span', { class: 'emoji' }, pixelIcon(task.emoji))),
  el('span', { class: 'words' },
    ...(task.special ? [el('span', { class: 'tag' }, ...rich('スペシャル！ あった日(ひ)だけ'))] : []),
    el('span', { class: 'label' }, ...rich(task.label))),
  el('span', { class: 'worth' }, pointStar(), String(done ? todayLog().got[task.id].points : task.points)));
  if (done) {
    const stamp = clearStamp();
    if (task.id === justStamped) stamp.classList.add('new');
    button.firstChild.append(stamp);
  }
  return button;
}

// 文字の場所を、いちばん行数の多いカードに合わせる(絵の高さがそろう)
function alignCards() {
  const grid = $('#task-grid');
  grid.style.removeProperty('--words-height');
  const heights = [...grid.querySelectorAll('.words')].map((w) => w.offsetHeight);
  grid.style.setProperty('--words-height', `${Math.max(0, ...heights)}px`);
}

function renderHome(justStamped) {
  // スペシャルは毎日あるとは限らないので、「全部できた」の数には入れない
  const normal = state.tasks.filter((t) => !t.special);
  const special = state.tasks.filter((t) => t.special);
  const doneCount = state.tasks.filter(isDone).length;
  $('#cheer').replaceChildren(...rich(
    allDone() ? '全部(ぜんぶ)クリア！'
      : doneCount ? `今日(きょう)は ${doneCount}個(こ) クリア！` : 'クリアしたら 押(お)してね'));
  // ゲージ: できた数だけ光る(スペシャルは入れない)
  const filled = normal.filter(isDone).length;
  $('#gauge').replaceChildren(...normal.map((t, i) => el('i', { class: i < filled ? 'on' : '' })));
  $('#gauge').classList.toggle('full', allDone());
  // 全部できたときのボーナスの案内(ボーナスが0の設定なら出さない)
  const won = todayLog().bonus;
  $('#bonus-note').hidden = !(won || (state.bonus && normal.length && !allDone()));
  $('#bonus-note').replaceChildren(...rich(won ? `ボーナス\u00a0★+${won} もらったよ！` : `全部(ぜんぶ)クリアで ボーナス\u00a0★+${state.bonus}`));
  $('#task-grid').replaceChildren(...normal.map((t, i) => taskButton(t, i, justStamped)));
  $('#special-list').replaceChildren(...special.map((t, i) => taskButton(t, i, justStamped)));
  alignCards();
}

const focusTask = (id) => {
  const button = [...document.querySelectorAll('.task')].find((b) => b.dataset.id === id);
  if (button) button.focus({ preventScroll: true });
};

function pressTask(id) {
  checkNewDay();
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return render();
  if (isDone(task)) {
    toast('今日(きょう)は もう 押(お)したよ！', true);
    return;
  }
  const completed = addStamp(task);
  playPon();
  buzz(40);
  render();
  renderHome(id); // 今押したものだけ「ぽん」と動かす
  const num = $('#view-home .points-num');
  num.classList.remove('bump');
  void num.offsetWidth; // 動きを最初からやり直すためのおまじない
  num.classList.add('bump');
  focusTask(id);
  showUndo(task);
  if (completed) celebrate();
}

// 押した直後だけ「取り消す」を出す
const UNDO_SECONDS = 5;
let undoTimer;
let undoId = null;
function showUndo(task) {
  undoId = task.id;
  $('#undo-text').replaceChildren(...rich(`やったね！ ★+${task.points}`));
  $('#undo').hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, UNDO_SECONDS * 1000);
}
function hideUndo() {
  clearTimeout(undoTimer);
  undoId = null;
  $('#undo').hidden = true;
}
function pressUndo() {
  const id = undoId;
  const task = state.tasks.find((t) => t.id === id);
  hideUndo();
  checkNewDay();
  if (task && isDone(task)) {
    stopConfetti();
    removeStamp(task);
    toast('取(と)り消(け)したよ');
  }
  render();
  focusTask(id);
}

/* ========== 5. ごほうび画面 ========== */
function renderRewards() {
  const list = state.rewards.map((reward) => {
    const lack = reward.cost - state.points;
    return el('button', { class: 'reward' + (lack <= 0 ? ' ready' : ''), onclick: () => pressReward(reward.id) },
      el('span', { class: 'pic' }, pixelIcon(reward.emoji)),
      el('span', {},
        el('span', { class: 'label' }, ...rich(reward.label)),
        el('span', { class: 'cost' }, ...rich(`★${reward.cost} ポイント`)),
        el('span', { class: 'cost' }, ...rich(lack <= 0 ? '交換(こうかん)できるよ！' : `あと ${lack} ポイント`))));
  });
  $('#reward-list').replaceChildren(...(list.length ? list : [el('p', { class: 'empty' }, ...rich('ご褒美(ほうび)は まだ ないよ'))]));
}

function pressReward(id) {
  const reward = state.rewards.find((r) => r.id === id);
  if (!reward) return;
  if (state.points < reward.cost) {
    toast(`あと ${reward.cost - state.points} ポイント 貯(た)めよう！`);
    return;
  }
  ask({
    emoji: reward.emoji,
    title: `${reward.label}と 交換(こうかん)する？`,
    text: `★${reward.cost} ポイント 使(つか)うよ`,
    yes: '交換(こうかん)！', no: 'やめる',
    onYes: () => {
      if (state.points < reward.cost) return render();
      addPoints(-reward.cost, `ご褒美: ${plain(reward.label)}`);
      render();
      ask({ emoji: '🎉', title: 'やったね！', text: `${reward.label}！ おうちの人(ひと)に 見(み)せてね`, yes: '閉(と)じる' });
    },
  });
}

/* ========== 6. カレンダー画面 ========== */
const DAY_READING = {
  1: 'ついたち', 2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか',
  9: 'ここのか', 10: 'とおか', 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか',
};
let calMonth = today().slice(0, 7); // 見ている月。例: '2026-12'

function moveMonth(n) {
  const [y, m] = calMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  calMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  render();
}

function renderCalendar() {
  const [y, m] = calMonth.split('-').map(Number);
  const now = today();
  const oldest = Object.keys(state.days).filter((k) => Object.keys(state.days[k].got).length).sort()[0] || now;
  $('#cal-title').replaceChildren(...rich(`${y}年(ねん) ${m}月(がつ)`));
  $('#cal-prev').disabled = calMonth <= oldest.slice(0, 7);
  $('#cal-next').disabled = calMonth >= now.slice(0, 7);

  const cells = [];
  for (let i = 0; i < new Date(y, m - 1, 1).getDay(); i++) cells.push(el('span', {})); // 1日の前の空き
  const last = new Date(y, m, 0).getDate();
  let count = 0;
  for (let d = 1; d <= last; d++) {
    const key = `${calMonth}-${String(d).padStart(2, '0')}`;
    const day = state.days[key];
    const done = day ? Object.values(day.got).sort((a, b) => a.at - b.at) : [];
    const cls = 'cal-day' + (key === now ? ' today' : '') + (key > now ? ' future' : '');
    const number = el('span', { class: 'cal-num' }, String(d));
    if (!done.length) { cells.push(el('span', { class: cls }, number)); continue; } // できなかった日は何も出さない
    count += done.length;
    const mark = day.all ? stampPicture('★', 40) : el('span', { class: 'cal-count' }, String(done.length));
    const cell = el('button', {
      class: cls, 'aria-label': `${m}月${d}日 ${done.length}個${day.all ? ' 全部クリア' : ''}`,
      onclick: () => openDay(m, d, done, day.all),
    }, number, mark);
    if (done.some((x) => x.special)) cell.append(el('span', { class: 'cal-special' }));
    cells.push(cell);
  }
  $('#cal-grid').replaceChildren(...cells);
  $('#cal-sum').replaceChildren(...rich(count ? `${m}月(がつ)の スタンプは ${count}個(こ)！` : 'スタンプを 押(お)すと ここに 残(のこ)るよ'));
}

function openDay(m, d, done, all) {
  const title = el('h2', {}, ...rich(`${m}月(がつ)`),
    el('span', { class: 'day-name' }, makeRuby(`${d}日`, DAY_READING[d] || 'にち')));
  const list = el('ul', { class: 'day-list' }, ...done.map((x) =>
    el('li', {}, el('span', { class: 'pic' }, pixelIcon(x.emoji)), el('span', {}, ...rich(x.label)))));
  const parts = [title];
  if (all) parts.push(el('p', {}, ...rich('★ 全部(ぜんぶ)クリアした日(ひ) ★')));
  openDialog(`${m}月${d}日`, ...parts, list,
    el('div', { class: 'choices' }, el('button', { class: 'main', onclick: closeDialog }, ...rich('閉(と)じる'))));
}

/* ========== 7. 音とお祝い ==========
   昔のゲーム機のように、少ない種類の音(メロディー2つ、低音1つ、ザッという音1つ)で作っています。
   ctx = 音を作る機械、out = 音の出口、t = 鳴らす時刻(秒)、f = 音の高さ、len = 長さ、vol = 大きさ */

// ピコピコした音のもと(パルス波)。duty を変えると音色が変わる。0.5 = 丸い音、0.125 = 細い音
function makePulse(ctx, duty) {
  const size = 48;
  const real = new Float32Array(size);
  for (let n = 1; n < size; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(Math.PI * n * duty);
  return ctx.createPeriodicWave(real, new Float32Array(size));
}

// 音をひとつ鳴らす。音量は、昔のゲーム機のように階段状に小さくする
function chip(ctx, out, t, f, len, vol, duty, vibrato = 0) {
  const wave = ctx.createOscillator();
  const gain = ctx.createGain();
  if (duty) wave.setPeriodicWave(makePulse(ctx, duty));
  else wave.type = 'triangle'; // 低音用のやわらかい音
  wave.frequency.setValueAtTime(f, t);
  if (vibrato) { // のばす音を細かくゆらす
    for (let x = 0.2; x < len; x += 1 / 30) {
      wave.frequency.setValueAtTime(f * (1 + vibrato * Math.sin(x * 2 * Math.PI * 6)), t + x);
    }
  }
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    gain.gain.setValueAtTime(vol * (duty ? 1 - (i / steps) * 0.75 : 1), t + (len * i) / steps);
  }
  gain.gain.setValueAtTime(vol * (duty ? 0.25 : 1), t + len * 0.98);
  gain.gain.linearRampToValueAtTime(0, t + len);
  wave.connect(gain).connect(out);
  wave.start(t);
  wave.stop(t + len + 0.02);
}

// ザッという音(太鼓のかわり)
function chipDrum(ctx, out, t, len, vol) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let value = 0;
  for (let i = 0; i < data.length; i++) {
    if (i % 6 === 0) value = Math.random() < 0.5 ? -1 : 1; // 粗いノイズにする
    data[i] = value * (1 - i / data.length) ** 2;
  }
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  gain.gain.value = vol;
  source.connect(gain).connect(out);
  source.start(t);
}

// 楽譜。[何番目の拍, 何拍ぶん, 音の高さ]。TEMPO は1拍の秒数
const TEMPO = 0.12;
const LEAD = [ // ド ミ ソ ドー ラ ド シ レ ドーーー
  [0, 1, 523], [1, 1, 659], [2, 1, 784], [3, 2, 1047], [5, 1, 880], [6, 1, 1047], [7, 1, 988], [8, 1, 1175], [9, 9, 1047],
];
const HARMONY = [
  [0, 1, 392], [1, 1, 523], [2, 1, 659], [3, 2, 784], [5, 1, 698], [6, 1, 880], [7, 1, 784], [8, 1, 988],
];
const BASS = [[0, 1, 262], [1, 1, 262], [2, 1, 262], [3, 2, 262], [5, 2, 175], [7, 2, 196], [9, 6, 131]];
const DRUMS = [[0, 0.05, 0.06], [1, 0.05, 0.06], [2, 0.05, 0.06], [3, 0.12, 0.12], [5, 0.05, 0.06], [6, 0.05, 0.06], [7, 0.12, 0.12], [8, 0.12, 0.12], [9, 0.35, 0.16]];

function writeFanfare(ctx, out, t) {
  for (const [at, beats, f] of LEAD) chip(ctx, out, t + at * TEMPO, f, beats * TEMPO * 0.95, 0.2, 0.25, beats > 4 ? 0.008 : 0);
  for (const [at, beats, f] of HARMONY) chip(ctx, out, t + at * TEMPO, f, beats * TEMPO * 0.95, 0.1, 0.125);
  for (const [at, beats, f] of BASS) chip(ctx, out, t + at * TEMPO, f, beats * TEMPO * 0.9, 0.28, 0);
  for (const [at, len, vol] of DRUMS) chipDrum(ctx, out, t + at * TEMPO, len, vol);
  // 最後は「ドミソド」をすばやくくり返して、キラキラさせる
  const sparkle = [523, 659, 784, 1047];
  for (let i = 0; i < 24; i++) chip(ctx, out, t + 9 * TEMPO + i * 0.04, sparkle[i % 4], 0.038, 0.11 * (1 - i / 28), 0.125);
}
function writePon(ctx, out, t) { // ピロリン
  chip(ctx, out, t, 659, 0.05, 0.22, 0.25);
  chip(ctx, out, t + 0.05, 784, 0.05, 0.22, 0.25);
  chip(ctx, out, t + 0.1, 1047, 0.24, 0.24, 0.25);
}

function writeTap(ctx, out, t) { // ピッ(メニューなどのボタン用。小さめ)
  chip(ctx, out, t, 880, 0.045, 0.12, 0.5);
}

// スマホをブルッと震わせる。Androidだけで動く(iPhoneのブラウザには、振動の命令がない)
function buzz(ms) {
  try { navigator.vibrate(ms); } catch (e) { /* 震えない端末 */ }
}

let audio = null;
let fanfareVolume = null;
function play(write, delay = 0) {
  if (!state.sound) return null;
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
    const volume = audio.createGain();
    volume.connect(audio.destination);
    write(audio, volume, audio.currentTime + 0.02 + delay);
    return volume;
  } catch (e) { return null; } // 音が出せない端末でも、スタンプは押せるようにする
}
const playPon = () => play(writePon);
const playTap = () => play(writeTap);
function playFanfare(delay = 0) {
  stopFanfare();
  fanfareVolume = play(writeFanfare, delay);
}
// 途中で取り消したときは、すっと小さくして止める
function stopFanfare() {
  if (fanfareVolume) fanfareVolume.gain.setTargetAtTime(0, audio.currentTime, 0.05);
  fanfareVolume = null;
}

let confettiTimer;
function stopConfetti() {
  clearTimeout(confettiTimer);
  stopFanfare();
  $('#confetti').replaceChildren();
}
function celebrate() {
  const bonus = todayLog().bonus;
  toast('全部(ぜんぶ)クリア！' + (bonus ? ` ボーナス\u00a0★+${bonus}` : ''), true, 3500);
  stopConfetti();
  playFanfare(0.4); // 押した音のあとに鳴らす
  const colors = ['#ff004d', '#ffd23f', '#29adff', '#00e436', '#ff77a8', '#ffffff'];
  $('#confetti').append(...Array.from({ length: 60 }, (_, i) => {
    const piece = el('i', {});
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 0.9}s`;
    piece.style.animationDuration = `${2 + Math.random() * 1.4}s`;
    return piece;
  }));
  confettiTimer = setTimeout(stopConfetti, 4600);
}

/* ========== 8. 暗証番号 ==========
   子どもの誤操作を防ぐための簡単なロックです(本格的なセキュリティではありません) */
function pinPad(title, note, onDone, onForgot) {
  let typed = '';
  const dots = el('p', { class: 'pin-dots', 'aria-hidden': 'true' });
  const draw = () => { dots.textContent = '●'.repeat(typed.length) + '○'.repeat(4 - typed.length); };
  const press = (n) => {
    if (typed.length >= 4) return;
    typed += n;
    draw();
    if (typed.length === 4) setTimeout(() => onDone(typed), 150);
  };
  const key = (n) => el('button', { onclick: () => press(n) }, n);
  const pad = el('div', { class: 'keypad' }, ...'123456789'.split('').map(key),
    el('button', { class: 'key-word', onclick: closeDialog }, 'やめる'), key('0'),
    el('button', { class: 'key-word', onclick: () => { typed = typed.slice(0, -1); draw(); } }, '1つ消す'));
  draw();
  const parts = [el('h2', {}, title), el('p', { class: 'note' }, note), dots, pad];
  if (onForgot) parts.push(el('button', { class: 'link-btn', onclick: onForgot }, '番号を忘れたとき'));
  openDialog(title, ...parts);
}

function choosePin(onDone, note = '数字4つ。忘れないものにしてください') {
  pinPad('新しい暗証番号を決める', note, (first) => {
    pinPad('もう一度入れてください', '確認のため、同じ番号を入れます', (second) => {
      if (first !== second) return choosePin(onDone, '番号が違いました。最初からお願いします');
      state.pin = first;
      save();
      closeDialog();
      onDone();
    });
  });
}

function openParent(note = '大人の人が入れてください') {
  if (!state.pin) return choosePin(() => show('parent'));
  pinPad('暗証番号', note, (typed) => {
    if (typed !== state.pin) return openParent('番号が違います。もう一度どうぞ');
    closeDialog();
    show('parent');
  }, forgotPin);
}

// 番号を忘れても記録を消さずに済むよう、大人向けの計算で決め直せるようにする
function forgotPin() {
  const a = 12 + Math.floor(Math.random() * 8);
  const b = 6 + Math.floor(Math.random() * 4);
  const input = el('input', { inputmode: 'numeric', 'aria-label': '答え', autocomplete: 'off' });
  const check = () => {
    if (Number(input.value.normalize('NFKC')) === a * b) choosePin(() => show('parent'));
    else { closeDialog(); toast('答えが違います'); }
  };
  openDialog('番号を忘れたとき', el('h2', {}, `${a} × ${b} の答えは？`),
    el('p', { class: 'note' }, '正解すると番号を決め直せます。記録は消えません。'), input,
    el('div', { class: 'choices' }, el('button', { onclick: closeDialog }, 'やめる'), el('button', { class: 'main', onclick: check }, '答える')));
}

/* ========== 9. おうちの人の画面 ========== */
function panel(title, ...children) {
  return el('section', { class: 'panel' }, el('h2', {}, title), ...children);
}

// 設定の一覧。[名前(英語), 絵, 題名, 右に出す短い説明, 中身を作る関数]
const PARENT_MENU = [
  ['毎日使う', [
    ['today', '✅', '今日のスタンプ', () => `${Object.keys(todayLog().got).length}個`, () => todayPanel()],
    ['points', '⭐', 'ポイントの修正', () => String(state.points), () => pointsPanel()],
    ['history', '📜', '履歴', () => '', () => historyPanel()],
  ]],
  ['内容を決める', [
    ['tasks', '📝', 'やること', () => `${state.tasks.length}個`,
      () => itemsPanel('やること', 'tasks', () => makeTask(['⭐', '新(あたら)しい やること', 1, false]), 'points')],
    ['rewards', '🎁', 'ご褒美', () => `${state.rewards.length}個`,
      () => itemsPanel('ご褒美', 'rewards', () => makeReward(['🎁', '新(あたら)しい ご褒美(ほうび)', 10]), 'cost')],
    ['party', '🎉', 'お祝いと音', () => (state.sound ? '音あり' : '音なし'), () => partyPanel()],
  ]],
  ['アプリの設定', [
    ['share', '📱', 'スマホで共有', () => ({ on: '共有中', wait: '電波待ち', busy: '準備中', login: '要ログイン', error: '停止中' }[share.mode] || 'オフ'), () => sharePanel()],
    ['backup', '💾', 'バックアップ', () => '', () => backupPanel()],
    ['pin', '🔑', '暗証番号', () => '', () => panel('暗証番号',
      el('button', { class: 'p-btn', onclick: () => choosePin(() => toast('番号を変えました')) }, '暗証番号を変える'))],
  ]],
];
let parentPage = null; // 開いている項目。null = 一覧
const wideScreen = matchMedia('(min-width: 700px)'); // 広い画面では、一覧を左に出したままにする

function openParentPage(id) {
  parentPage = id;
  $('#toast').classList.remove('show');
  window.scrollTo(0, 0);
  render();
}

function renderParent() {
  const wide = wideScreen.matches;
  const page = parentPage || (wide ? 'today' : null);
  const [, , title, , makePanel] = PARENT_MENU.flatMap(([, items]) => items).find(([id]) => id === page) || [];
  const inside = !wide && page; // スマホで、項目の中を見ているとき
  $('#parent-title').textContent = inside ? title : 'おうちの人の画面';
  $('#parent-back').textContent = inside ? '◀ 一覧' : '◀ ホーム';
  $('#parent-back').onclick = () => (inside ? openParentPage(null) : show('home'));
  $('#parent-menu').hidden = Boolean(inside);
  $('#parent-menu').replaceChildren(...PARENT_MENU.flatMap(([group, items]) => [
    el('h2', {}, group),
    el('div', { class: 'menu-group' }, ...items.map(([id, emoji, name, info]) => el('button', {
      class: 'menu-row' + (wide && id === page ? ' on' : ''), ...(wide && id === page ? { 'aria-current': 'page' } : {}),
      onclick: () => openParentPage(id),
    }, el('span', { class: 'pic' }, id === 'points' ? pointStar() : pixelIcon(emoji, 16)),
    el('span', { class: 'grow' }, name), el('span', { class: 'info' }, info())))),
  ]), el('p', { class: 'note' }, '変えた内容は、自動で保存されます。'));
  $('#parent-body').hidden = !page;
  $('#parent-body').replaceChildren(...(page ? [makePanel()] : []));
}
function todayPanel() {
  return panel('今日のスタンプ', el('p', { class: 'note' }, '押し間違いの取り消しや、押し忘れの追加ができます。ポイントも、その分だけ増減します。'),
    ...state.tasks.map((task) => {
      const done = isDone(task);
      return el('div', { class: 'row' }, el('span', { class: 'grow', id: 'today-' + task.id }, `${task.emoji} `, ...rich(task.label)),
        el('button', { class: 'p-btn' + (done ? ' on' : ''), onclick: () => toggleStamp(task) }, done ? '取り消す' : '押す'));
    }));
}

function toggleStamp(task) {
  checkNewDay();
  if (isDone(task)) removeStamp(task);
  else addStamp(task);
  render();
}

function pointsPanel() {
  const change = (n) => el('button', {
    class: 'p-btn', disabled: state.points + n < 0,
    onclick: () => { addPoints(n, 'ポイントの修正'); render(); },
  }, n > 0 ? `+${n}` : `−${-n}`);
  return panel('ポイントの修正', el('div', { class: 'row' }, change(-5), change(-1),
    el('span', { class: 'grow total' }, pointStar(), ` ${state.points}`), change(1), change(5)));
}

// 「やること」と「ごほうび」は同じ形なので、同じ部品で作る
// numberKey は数字の入る場所の名前(やること: points / ごほうび: cost)
// listKey は一覧の名前(tasks / rewards)。もう1台のスマホで変わることがあるので、使うたびに id で探し直す
function itemsPanel(title, listKey, makeNew, numberKey) {
  const rows = state[listKey].map((shown, i) => {
    const { id } = shown;
    const find = () => state[listKey].find((x) => x.id === id) || shown;
    const item = shown;
    const name = plain(item.label);
    const label = el('input', {
      class: 'grow', value: item.label, maxlength: '80', 'aria-label': `${title}の名前`,
      // ここで画面全体を作り直すと、次に押したボタンが反応しなくなるので、必要な所だけ直す
      onchange: (e) => {
        const now = find();
        now.label = e.target.value.trim() || now.label;
        e.target.value = now.label;
        const line = document.getElementById('today-' + id);
        if (line) line.replaceChildren(`${now.emoji} `, ...rich(now.label));
        save();
      },
    });
    const number = el('input', {
      class: 'number-input', 'aria-label': `${name}のポイント`, value: item[numberKey], inputmode: 'numeric',
      onchange: (e) => {
        const n = Number(e.target.value.normalize('NFKC')); // 全角の数字も読めるように
        const now = find();
        if (n >= 1) now[numberKey] = toCount(n, 1);
        else toast('1以上の数字を入れてください');
        e.target.value = now[numberKey];
        save();
      },
    });
    const tools = el('div', { class: 'row tools' }, el('label', { class: 'grow' }, pointStar(), ' ', number));
    if (numberKey === 'points') {
      tools.append(el('button', {
        class: 'p-btn' + (item.special ? ' on' : ''), 'aria-pressed': String(item.special), 'aria-label': `${name}をスペシャルにする`,
        onclick: () => { const now = find(); now.special = !now.special; save(); render(); },
      }, 'スペシャル'));
    }
    tools.append(
      el('button', {
        class: 'p-btn', disabled: i === 0, 'aria-label': `${name}を上へ`,
        onclick: () => {
          const list = state[listKey];
          const at = list.findIndex((x) => x.id === id);
          if (at > 0) list.splice(at - 1, 0, list.splice(at, 1)[0]);
          save();
          render();
        },
      }, '↑'),
      el('button', {
        class: 'p-btn', 'aria-label': `${name}を消す`,
        onclick: () => ask({
          emoji: item.emoji, title: `「${name}」を消しますか？`, text: '貯まったポイントは減りません。',
          yes: '消す', no: 'やめる',
          onYes: () => { state[listKey] = state[listKey].filter((x) => x.id !== id); save(); render(); },
        }),
      }, '✕'));
    return el('div', { class: 'item' },
      el('div', { class: 'row' },
        el('button', { class: 'p-btn emoji', 'aria-label': `${name}の絵を変える`, onclick: () => pickEmoji(find) }, item.emoji), label),
      tools);
  });
  const notes = [el('p', { class: 'note' }, ...rich(numberKey === 'points' ? '★の数字は、1回でもらえるポイントです。' : '★の数字は、交換に必要なポイントです。')),
    el('p', { class: 'note' }, '漢字のすぐあとに ( ) で読みを書くと、ルビになります。例: 練習(れんしゅう)'),
    el('p', { class: 'note' }, '改行してもよい所に空白を入れてください(空白は画面には出ません)。絵は、押すと変えられます。')];
  if (numberKey === 'points') notes.push(el('p', { class: 'note' }, '「スペシャル」は、ない日もあるボーナスです。「全部クリア」の数には入りません。'));
  return panel(title, ...notes, ...rows,
    el('div', { class: 'row' }, el('button', { class: 'p-btn', onclick: () => { state[listKey].push(makeNew()); save(); render(); } }, `＋ ${title}を増やす`)));
}

function pickEmoji(find) {
  const choose = (emoji) => { find().emoji = emoji; save(); closeDialog(); render(); };
  const input = el('input', { placeholder: 'ほかの絵文字を入力', 'aria-label': 'ほかの絵文字', maxlength: '12' });
  openDialog('絵を選ぶ', el('h2', {}, '絵を選ぶ'),
    el('div', { class: 'emoji-grid' }, ...EMOJIS.map((e) => el('button', { onclick: () => choose(e) }, e))), input,
    el('div', { class: 'choices' }, el('button', { onclick: closeDialog }, 'やめる'),
      el('button', { class: 'main', onclick: () => (input.value.trim() ? choose(input.value.trim()) : closeDialog()) }, '入力した絵にする')));
}

function partyPanel() {
  const number = el('input', {
    class: 'number-input', value: state.bonus, inputmode: 'numeric', 'aria-label': '全部クリアした日のボーナス',
    onchange: (e) => {
      const text = e.target.value.normalize('NFKC').trim();
      if (/^\d+$/.test(text)) state.bonus = toCount(text, 0);
      else toast('0以上の数字を入れてください');
      e.target.value = state.bonus;
      save();
    },
  });
  const sound = el('button', {
    class: 'p-btn' + (state.sound ? ' on' : ''), 'aria-pressed': String(state.sound),
    'data-quiet': '',
    onclick: () => { state.sound = !state.sound; save(); render(); playPon(); },
  }, state.sound ? '鳴らす' : '鳴らさない');
  return panel('お祝いと音',
    el('div', { class: 'row' }, el('span', { class: 'grow' }, '全部クリアした日のボーナス'), el('label', {}, pointStar(), ' ', number)),
    el('p', { class: 'note' }, '0にすると、紙吹雪だけになります。スペシャルは、クリアしていなくても大丈夫です。'),
    el('div', { class: 'row' }, el('span', { class: 'grow' }, '音'), sound),
    el('div', { class: 'row' }, el('span', { class: 'grow' }, '試しに聞く'),
      el('button', { class: 'p-btn', 'data-quiet': '', disabled: !state.sound, onclick: playPon }, '押した音'),
      el('button', { class: 'p-btn', 'data-quiet': '', disabled: !state.sound, onclick: () => playFanfare() }, 'ファンファーレ')));
}

function sharePanel() {
  const note = (text) => el('p', { class: 'note' }, text);
  const status = el('p', { class: 'share-status ' + share.mode }, share.text || '準備しています…');
  if (!share.login) return panel('スマホで共有', status);
  if (share.mode === 'on' || share.mode === 'wait' || share.mode === 'error') {
    return panel('スマホで共有', status, note('同じ記録を、ログインしたスマホ全部で使えます。'),
      el('button', {
        class: 'p-btn',
        onclick: () => ask({
          title: 'このスマホの共有をやめますか？', text: '今の記録はこのスマホに残りますが、ほかのスマホとは合わなくなります。',
          yes: 'やめる', no: '続ける', onYes: () => share.logout(),
        }),
      }, 'このスマホの共有をやめる'));
  }
  if (share.mode === 'busy') return panel('スマホで共有', status);
  const email = el('input', { type: 'email', name: 'email', autocomplete: 'username', placeholder: 'メールアドレス', 'aria-label': 'メールアドレス', required: '', value: share.email || '' });
  const password = el('input', { type: 'password', name: 'password', autocomplete: 'current-password', placeholder: 'パスワード', 'aria-label': 'パスワード', required: '' });
  const submit = el('button', { class: 'p-btn on' }, 'ログイン');
  submit.type = 'submit';
  const form = el('form', { class: 'login' }, email, password, submit);
  form.onsubmit = (e) => {
    e.preventDefault();
    document.activeElement.blur();
    share.email = email.value.trim(); // 間違えたときに、入れ直さなくて済むように(保存はしない)
    share.login(share.email, password.value);
  };
  return panel('スマホで共有', status, note('ログインすると、ご家族のスマホと同じ記録を使えます。'), form,
    el('button', {
      class: 'link-btn',
      onclick: () => (email.value.trim() ? share.reset(email.value.trim()) : toast('先にメールアドレスを入れてください')),
    }, 'パスワードを忘れたとき'));
}

function historyPanel() {
  const time = (at) => new Date(at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  // ひらがな表記だったころの記録は、今の文言に読みかえて出す
  const name = (text) => (OLD_LABELS[text] ? plain(OLD_LABELS[text]) : text.replace(/^ごほうび: /, 'ご褒美: '));
  const rows = makeHistory().map((h) => el('li', {}, el('span', {}, `${time(h.at)}　${name(h.text)}`),
    el('b', {}, h.delta > 0 ? `+${h.delta}` : String(h.delta))));
  return panel('履歴', rows.length ? el('ul', { class: 'history' }, ...rows) : el('p', {}, 'まだありません'));
}

/* ========== 10. バックアップ(記録の控え) ========== */
function backupPanel() {
  const file = el('input', { type: 'file', accept: '.txt,.json,text/plain,application/json', onchange: (e) => restore(e.target) });
  file.hidden = true;
  return panel('バックアップ', el('p', { class: 'note' }, '記録の控えをファイルに残せます。機種変更のときや、記録が消えたときに戻せます。暗証番号は入りません。'),
    el('div', { class: 'row' }, el('button', { class: 'p-btn', onclick: backup }, '控えを保存'),
      el('button', { class: 'p-btn', onclick: () => file.click() }, '控えから戻す')), file);
}

async function backup() {
  const { pin, ...data } = state; // 暗証番号は控えに入れない
  const file = new File([JSON.stringify(data, null, 2)], `stamp-${today()}.txt`, { type: 'text/plain' });
  // スマホでは「共有」画面を出す(保存先をえらべる)
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const link = el('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function restore(input) {
  try {
    const data = checkState(JSON.parse(await input.files[0].text()));
    ask({
      emoji: '📄', title: '控えの内容に戻しますか？', text: `控えは ${data.points} ポイントです。今の記録は置きかわります。${shadow ? '共有しているスマホ全部で変わります。' : ''}`,
      yes: '戻す', no: 'やめる',
      onYes: () => { state = { ...data, pin: state.pin }; checkNewDay(); save(); render(); toast('戻しました'); },
    });
  } catch (e) {
    toast('このファイルは読みこめませんでした');
  }
  input.value = '';
}

/* ========== 11. はじまり ========== */
state = load();
shadow = loadShadow();
$('#btn-rewards').onclick = () => show('rewards');
$('#btn-calendar').onclick = () => { calMonth = today().slice(0, 7); show('calendar'); };
$('#cal-prev').onclick = () => moveMonth(-1);
$('#cal-next').onclick = () => moveMonth(1);
$('#btn-parent').onclick = () => openParent();
$('#btn-undo').onclick = pressUndo;
document.querySelectorAll('.go-home').forEach((b) => { b.onclick = () => show('home'); });
// 窓の外側を押すか、Escキーで閉じる
$('#overlay').onclick = (e) => { if (e.target === $('#overlay') && !dialogLocked) closeDialog(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#overlay').hidden && !dialogLocked) closeDialog(); });

// スタンプ以外のボタンは、押すと「ピッ」と鳴る(data-quiet は、自分で音を出すボタンの印)
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button || button.disabled || button.matches('.task, [data-quiet]')) return;
  playTap();
  buzz(15);
}, true);

// iPhoneでは、これがないと「押している間だけへこむ」が効かないことがある
document.addEventListener('touchstart', () => {}, { passive: true });

// 画面が全部おさまっているときは、指でなぞっても動かないようにする(2本指の拡大はそのまま使える)
document.addEventListener('touchmove', (e) => {
  const area = $('#overlay').hidden ? document.documentElement : $('#overlay');
  if (e.touches.length === 1 && e.cancelable && area.scrollHeight <= area.clientHeight + 1) e.preventDefault();
}, { passive: false });

// 広い画面と狭い画面が切りかわったら、「おうちの人」の並べ方も変える
wideScreen.addEventListener('change', () => { if (view === 'parent') renderSoon(); });

// 端末の向きを変えたときに、絵の高さを合わせ直す
window.addEventListener('resize', () => { if (view === 'home') alignCards(); });

// 開きっぱなしでも、日づけが変わったらスタンプを空にする
const refreshDay = () => { if (checkNewDay()) render(); };
setInterval(refreshDay, 30000);

// しばらく離れてから戻ったら、親用画面を閉じておく
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  refreshDay();
  if (view === 'parent' && Date.now() - hiddenAt > 3 * 60 * 1000) { closeDialog(); show('home'); }
});
// 別のタブで変わった内容を合わせる
window.addEventListener('storage', (e) => { if (e.key === SAVE_KEY && e.newValue) { state = load(); shadow = loadShadow(); renderSoon(); } });
// 入力が終わったら、待たせていた画面の作り直しをする
document.addEventListener('focusout', () => setTimeout(() => { if (renderWaiting && !isTyping()) renderSoon(); }, 400));
// 「記録をなるべく消さないで」とブラウザにお願いする
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

document.querySelectorAll('.hud-star').forEach((n) => n.append(pointStar()));
// HTML に data-emoji と書いた場所に、ドット絵を入れる
document.querySelectorAll('[data-emoji]').forEach((n) => n.append(pixelIcon(n.dataset.emoji, Number(n.dataset.grid))));

if (location.protocol === 'file:') share.text = 'ファイルを直接開いているときは、共有を使えません。';
save();
show('home');
