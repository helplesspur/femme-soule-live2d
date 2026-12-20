const actions = [
  ['hold_glass','举杯静立'],['catwalk','猫步'],['cheers_happy','醉笑举杯'],
  ['drink_shot','仰头干杯'],['peek_bar','酒桌偷瞄'],['hold_mic','粉麦开唱'],
  ['cheer','就是这个！'],['sway_pump','节奏摇摆'],['smile_behind','眯眼甜笑'],
  ['hands_behind','背手甜笑'],['cheers_dizzy','微醺举杯'],['tipsy_smug','醉眼背手'],
  ['vibe_pump','摇摆打气'],['panic_claws','崩溃惊恐'],['dizzy_flail','晕眩抓狂'],
  ['soul_drain','灵魂出窍'],['idle','默认站立'],
];
const expressions = [['neutral','默认'],['wink','单眨眼'],['starry','星星眼'],['happy','大笑'],['craving','馋嘴'],['surprised','惊讶'],['pout','嘟嘴'],['shy','害羞'],['disgust','嫌弃']];
const orientations = ['↖','↑','↗','←','•','→','↙','↓','↘'];
const directions = ['左上','上','右上','左','回正','右','左下','下','右下'];
const get = (id) => document.getElementById(id);
const actionButton = new Map();
const quickButton = new Map();
const expressionButton = new Map();
const axisButton = [];
const stage = document.createElement('iframe');
stage.title = '梵·醺儿模型舞台';
stage.tabIndex = -1;
stage.setAttribute('sandbox', 'allow-scripts allow-same-origin');
let ready = false;
let action = 'hold_glass';
let expression = 'neutral';
let full = false;
let follow = false;
let bar = false;
let peekBar = true;
let angle = 4;
let demoTimer;
let requestedStage = false;

function makeButton(container, label, callback) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', callback);
  get(container).append(button);
  return button;
}

function send(type, value) {
  if (ready) stage.contentWindow.postMessage({ type, value }, location.origin);
}

function updateControls() {
  actionButton.forEach((button, id) => button.setAttribute('aria-pressed', id === action));
  quickButton.forEach((button, id) => button.setAttribute('aria-pressed', id === action));
  expressionButton.forEach((button, id) => button.setAttribute('aria-pressed', id === expression));
  axisButton.forEach((button, i) => button.setAttribute('aria-pressed', i === angle && !follow));
  get('track').setAttribute('aria-pressed', follow);
  get('bar').setAttribute('aria-pressed', action === 'peek_bar' ? peekBar : bar);
  get('full').setAttribute('aria-pressed', full);
  get('tracking').classList.toggle('on', follow);
  get('now').textContent = actions.find(([id]) => id === action)[1];
}

function stopDemo() {
  clearTimeout(demoTimer);
  demoTimer = undefined;
  get('demo').innerHTML = '播放动作串演 <span aria-hidden="true">▶</span>';
}

function setAction(id) {
  action = id;
  expression = 'neutral';
  angle = 4;
  send('action', action);
  if (id === 'peek_bar') peekBar = true;
  send('bar', id === 'peek_bar' ? peekBar : bar);
  updateControls();
}

function reset() {
  stopDemo();
  full = follow = bar = false;
  setAction('hold_glass');
  send('reset');
  updateControls();
}

for (const [id, label] of actions) {
  actionButton.set(id, makeButton('actions', label, () => {
    stopDemo();
    setAction(id);
    document.querySelector('.hero').scrollIntoView({block:'start'});
  }));
}
for (const [id, label] of [['hold_glass', '举杯'], ['catwalk', '猫步'], ['peek_bar', '偷瞄'], ['hold_mic', '开唱']]) {
  quickButton.set(id, makeButton('quick', label, () => { stopDemo(); setAction(id); }));
}
for (const [id, label] of expressions) {
  expressionButton.set(id, makeButton('expressions', label, () => {
    stopDemo();
    expression = id;
    send('expression', id);
    updateControls();
  }));
}
for (const [i, icon] of orientations.entries()) {
  axisButton[i] = makeButton('axes', icon, () => {
    stopDemo();
    angle = i;
    follow = false;
    send('follow', false);
    send('axis', [(i % 3 - 1) * 30, (1 - Math.floor(i / 3)) * 30]);
    updateControls();
  });
  axisButton[i].setAttribute('aria-label', directions[i]);
}
get('full').addEventListener('click', () => {
  full = !full;
  send('full', full);
  updateControls();
});
get('track').addEventListener('click', () => {
  follow = !follow;
  angle = 4;
  send('follow', follow);
  updateControls();
});
get('tracking').addEventListener('pointermove', (event) => {
  const bounds = event.currentTarget.getBoundingClientRect();
  send('look', [34 * ((event.clientX - bounds.left) / bounds.width - .5), -34 * ((event.clientY - bounds.top) / bounds.height - .48)]);
});
get('tracking').addEventListener('pointerleave', () => send('look', [0,0]));
get('bar').addEventListener('click', () => {
  if (action === 'peek_bar') peekBar = !peekBar;
  else bar = !bar;
  send('bar', action === 'peek_bar' ? peekBar : bar);
  updateControls();
});
get('reset').addEventListener('click', reset);
get('demo').addEventListener('click', () => {
  if (!ready || demoTimer) return stopDemo();
  const playlist = ['cheers_happy','drink_shot','sway_pump','catwalk','peek_bar','hold_mic','hold_glass'];
  let i = 0;
  get('demo').innerHTML = '停止串演 <span aria-hidden="true">■</span>';
  function step() {
    setAction(playlist[i++]);
    if (i < playlist.length) demoTimer = setTimeout(step, 2300);
    else stopDemo();
  }
  step();
});
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== stage.contentWindow || event.data?.type !== 'femme-ready') return;
  ready = true;
  get('stage-status').textContent = '实时模型';
  send('action', action);
  send('expression', expression);
  send('full', full);
  send('follow', follow);
  send('bar', action === 'peek_bar' ? peekBar : bar);
  send('axis', [(angle % 3 - 1) * 30, (1 - Math.floor(angle / 3)) * 30]);
});
window.addEventListener('visibilitychange', () => {
  send('pause', document.hidden);
  if (document.hidden) stopDemo();
});
updateControls();
try {
  const response = await fetch('./model/manifest.json');
  if (!response.ok) throw new Error('No model');
  const manifest = await response.json();
  requestedStage = true;
  stage.src = './model/stage.html';
  get('model-host').append(stage);
  if (manifest.repo) get('repo').href = manifest.repo;
  if (manifest.download) {
    const link = get('download');
    link.href = manifest.download;
    link.hidden = false;
  }
} catch {
  get('stage-status').textContent = '需载入本地模型包';
}
if (requestedStage) {
  setTimeout(() => { if (!ready) get('stage-status').textContent = '模型载入失败'; }, 12000);
}
