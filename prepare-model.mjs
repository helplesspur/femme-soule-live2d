import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const [source] = process.argv.slice(2);
if (!source) {
  console.error('用法：node prepare-model.mjs <角色包内的 studio.html>');
  process.exit(1);
}
const runtime = await readFile(resolve(source), 'utf8');
const contentEnd = '</body>';
const expected = ['function applyAction(', 'function applyExpr(', 'function setHead9Pose(', 'const EXTRAS_IMGS', contentEnd];
if (!expected.every(entry => runtime.includes(entry))) {
  throw new Error('此角色播放器不符合舞台接口');
}
const bridge = `
<style>
html,body{background:transparent!important;overflow:hidden;color-scheme:normal}
.top-bar,.left-dock,.right-dock,.bottom-pill{display:none!important}
#stage-wrap{background:transparent!important}
</style>
<script>
(() => {
  let showingFull = false;
  let tracking = false;
  let isPaused = false;
  const sizeStage = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const full = showingFull || currentAction === 'catwalk';
    const desired = full ? Math.min(h * .93 / 2336, w * .91 / 1752) : Math.min(h * 1.68 / 1480, w * .99 / 1300);
    const fit = Math.min(w * .92 / 1752, h * .94 / 2336);
    camZoom = desired / Math.max(.001, fit);
    camPanX = 0;
    camPanY = full ? -h * .01 : h * -.025 + (1168-479) * desired;
  };
  const select = (id) => {
    applyExpr('neutral');
    setHead9Pose(0,0);
    TARGET.lowerBodyZ = 0;
    head9Lock = false;
    applyAction(id);
    sizeStage();
  };
  mouseTrack = autoDemo = head9Sweep = false;
  addEventListener('resize', sizeStage);
  addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== parent || !event.data) return;
    const {type,value} = event.data;
    switch (type) {
      case 'action':
        if (ACTION_SPECS.some(([id]) => id === value)) select(value);
        break;
      case 'expression':
        if (typeof value === 'string' && [...document.querySelectorAll('[data-expr]')].some(chip => chip.dataset.expr === value)) applyExpr(value);
        break;
      case 'full': showingFull = value === true; sizeStage(); break;
      case 'follow': tracking = value === true; if (!tracking) { head9Lock = false; setHead9Pose(0,0); } break;
      case 'look':
      case 'axis':
        if ((type === 'axis' || tracking) && Array.isArray(value) && value.length === 2 && value.every(v => Number.isFinite(v) && Math.abs(v) <= 30)) {
          head9Lock = value.some(v => v !== 0);
          setHead9Pose(...value);
        }
        break;
      case 'bar': userShowBarTable = value === true; peekHideOverride = currentAction === 'peek_bar' && !userShowBarTable; break;
      case 'pause': isPaused = value === true; break;
      case 'reset':
        showingFull = tracking = userShowBarTable = false;
        select('hold_glass');
        break;
    }
  });
  const render = renderFrame;
  renderFrame = (time) => { if (!isPaused) render(time); };
  window.__readyPromise.then(() => {
    select('hold_glass');
    parent.postMessage({type:'femme-ready'},location.origin);
  });
})();
</script>
`;
const root = new URL('./model/', import.meta.url);
await mkdir(root, { recursive: true });
await writeFile(new URL('stage.html', root), runtime.replace(contentEnd, bridge + contentEnd));
try {
  await writeFile(new URL('manifest.json', root), '{}\n', { flag: 'wx' });
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
