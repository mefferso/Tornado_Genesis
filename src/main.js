import * as T from 'three';
import './style.css';
import { ProceduralAtmosphere, diagnose, toRender } from './atmosphere.js';
import { cameras, createNavigation } from './navigation.js';
import { createVolume, morphologies } from './volume.js';
import { createDiagnostics, fields, fieldRegions } from './diagnostics.js';
import { flowScales } from './flow.js';
import { comparisonGuide, tourStops } from './tour.js';
import { createTourBudget } from './renderBudget.js';
import { advanceTime, boundedTime, duration, formatTime, references, stageAt, stages } from './timeline.js';

const el = id => document.getElementById(id);
const value = id => el(id).value;
const number = id => el(id).valueAsNumber;
const check = id => el(id).checked;
const on = (id, event, listener) => el(id).addEventListener(event, listener);
const button = (id, action) => on(id, 'click', action);
const fill = (id, options) => el(id).replaceChildren(...options.map(([key, label]) => new Option(label, key)));
const presets = {
  classic: ['Classic supercell', 'zeta', 0, 100, false, false, false, false, 100, 75],
  environment: ['Environmental vorticity', 'streamwise', 0, 500, true, true, false, false, 22, 20],
  tilting: ['Tilting and stretching', 'tilting', 0, 3000, true, true, false, false, 32, 24],
  svc: ['Streamwise vorticity current', 'streamwise', 1, 250, true, true, true, false, 20, 15],
  surface: ['Near-surface tornadogenesis', 'zeta', 1, 25, true, false, true, true, 42, 25],
  outflow: ['Outflow and downdrafts', 'w', 0, 250, true, false, true, false, 34, 44],
  tornado: ['Mature tornado circulation', 'zeta', 2, 25, true, false, false, true, 60, 25],
};
const quality = { Low: [.46, .43, 2], Balanced: [.67, .36, 3], High: [.85, .29, 4], Ultra: [1, .24, 4] };
const features = [
  ['Updraft tower', s => [340,205,s.top * 545], (s, c) => s.convection > .19 && c.clouds],
  ['Overshooting top', s => [3300,3150,(s.top + 1.95) * 1000], (s, c) => s.convection > .84 && c.clouds],
  ['Anvil', s => [14600,9200,s.top * 1000], (s, c) => s.convection > .62 && c.clouds],
  ['Forward-flank precipitation', () => [11200,6200,3100], (s, c) => s.outflow > .30 && c.rain],
  ['Rain-free base', () => [1500,-1900,1250], (s, c) => s.convection > .60 && c.clouds],
  ['Rear-flank downdraft', s => [-4200 + s.occlusion * 4900,480 - s.occlusion * 3650,1300], s => s.outflow > .46],
  ['Wall cloud', s => [s.x + 200,s.y + 260,850], (s, c) => s.low > .64 && c.clouds],
  ['Tornado circulation', s => [s.x,s.y,185], (s, c) => s.tornadoWind > .26 && c.circulation],
  ...[5,10,15].map(km => [km + ' km AGL', () => [-390,0,km * 1000], (s, c) => c.axes]),
];
const annotations = features.map(([label]) => {
  const node = document.createElement('span');
  node.className = 'annotation';
  node.textContent = label;
  el('annotations').append(node);
  return node;
});
fill('morphology', morphologies.map((label, index) => [index, label]));
fill('camera', Object.entries(cameras).map(([id,[label]]) => [id,label]));
fill('preset', [['custom','Custom settings'], ...Object.entries(presets).map(([id,[label]]) => [id,label])]);
fill('stage', stages.map(([,title],i) => [i,title]));
fill('field', Object.entries(fields).map(([id,[label,units]]) => [id, label + ' (' + units + ')']));
fill('flow-color', Object.entries(flowScales).map(([id, [label]]) => [id, label]));
fill('iso-field', Object.entries(fields).filter(([id]) => ['zeta','horizontal','streamwise','w','convergence','stretching','tilting'].includes(id)).map(([id,[label,units]]) => [id, label + ' (' + units + ')']));
fill('region', fieldRegions.map(({ label },i) => [i,label]));
fill('slice-preset', [['','Custom'], ...[10,25,50,100,250,500,750,1000,2000,3000,5000,10000]
  .map(m => [m, m < 1000 ? m + ' m' : m / 1000 + ' km'])]);
el('camera').value = 'survey';
el('preset').value = 'classic';
el('field').value = 'zeta';
el('slice-preset').value = '100';

const provider = new ProceduralAtmosphere();
let time = 59 * 60;
let playing = false;
let state = provider.atTime(time);
let stageIndex = -1;
let config;
let dirty = true;
let lastDiagnosticTime = -Infinity;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let tourIndex = -1;
let tourBookmark;
let displayedMoment;
const labelWidths = new Map();
let labTime = time;
let camera = null;
let stillMode = false;
let fasterTourGraphics = false;
const inLab = () => document.body.dataset.view === 'lab';
const inTour = () => tourIndex >= 0;
const guidedStops = [
  [0,'inflow','horizontal',500], [2,'inflow','tilting',6500], [3,'wide','zeta',9000],
  [5,'rear','w',4500], [6,'surface','zeta',500], [7,'meso','zeta',2600],
  [8,'surface','stretching',600], [9,'tornado','convergence',900],
  [10,'tornado','zeta',1600], [11,'rear','w',4500],
];
const modeLayers = ['clouds','rain','airflow','slice','arrows','grid','axes','labels','boundaries','circulation','iso-enable','xray'];
const modeDefaults = {
  immersive: ['clouds','rain'],
  science: ['airflow','grid','axes','slice','arrows','iso-enable','xray'],
  hybrid: ['clouds','rain','airflow','iso-enable','labels'],
};
let visualMode = 'immersive';
const modeSettings = new Map();
on('mode-select', 'change', () => {
  modeSettings.set(visualMode, modeLayers.filter(check));
  visualMode = value('mode-select');
  const enabled = modeSettings.get(visualMode) ?? modeDefaults[visualMode];
  for (const id of modeLayers) el(id).checked = enabled.includes(id);
  if (check('iso-enable')) el('iso-panel').open = true;
  if (check('slice')) el('slice-panel').open = true;
  syncConfig(true);
});
function showPanels(visible) {
  document.body.classList.toggle('hide-panels', !visible);
  el('show-panels').hidden = visible;
  el(visible ? 'hide-panels' : 'storm').focus();
}
button('hide-panels', () => showPanels(false));
button('show-panels', () => showPanels(true));

const boundedNumber = (id, min, max, fallback) => Math.max(min, Math.min(max, number(id) || fallback));

function syncConfig(custom = false) {
  const includeWind = !inLab() || check('tornado-wind');
  if (provider.includeTornadoWind !== includeWind) {
    provider.includeTornadoWind = includeWind;
    state = provider.atTime(time);
  }
  config = {};
  for (const id of ['slice','arrows','airflow','trails','clouds','rain','grid','axes','boundaries','dust','funnel','circulation']) {
    config[id] = check(id);
  }
  const graphics = inLab() ? value('quality') : fasterTourGraphics ? 'Low' : 'Balanced';
  Object.assign(config, {
    field: value('field'), region: Number(value('region')), altitude: number('slice-alt') || 0, clip: Number(value('clip')),
    cloudOpacity: number('cloud-opacity') / 100, rainOpacity: number('rain-opacity') / 100,
    fieldOpacity: number('field-opacity') / 100, groundFlow: el('flow-frame').selectedIndex === 1,
    quality: graphics, marchStep: quality[graphics][1], shadowSteps: quality[graphics][2],
    lighting: value('lighting'), morphology: Number(value('morphology')),
    flowMode: value('flow-mode'), flowColor: value('flow-color'), flowTop: boundedNumber('flow-top', 50, 16000, 12000),
    flowDensity: number('flow-density'), flowLength: number('flow-length'), flowSpeed: number('flow-speed') / 100,
    flowWidth: number('flow-width'), flowOpacity: number('flow-opacity') / 100, xray: check('xray'),
    iso: check('iso-enable'), isoField: value('iso-field'), isoThreshold: Math.max(.000001, number('iso-threshold') || .02),
    isoTop: boundedNumber('iso-top', 50, 16000, 2200), isoOpacity: number('iso-opacity') / 100,
    isoPositive: value('iso-positive'), isoNegative: value('iso-negative'),
  });
  if (!inLab()) {
    Object.assign(config, {
      clouds: true, rain: true, funnel: true, dust: true,
      cloudOpacity: 1, rainOpacity: .75, lighting: 'afternoon', morphology: 0,
      ...Object.fromEntries(modeLayers.filter(id => !['clouds', 'rain'].includes(id)).map(id => [id, false])),
      clip: 0, trails: true, groundFlow: false, flowMode: 'streamlines',
      flowColor: 'region', flowDensity: 34, flowLength: 62, flowWidth: 2, flowOpacity: .68,
    });
    const stop = tourStops[tourIndex];
    Object.assign(config, stop?.layers);
    if (stop?.optionalFlow) config.airflow = check('tour-flow');
    if (stop?.compare && check('tour-wind')) {
      config.funnel = false;
      config.circulation = config.xray = true;
    }
  }
  dirty = true;
  if (custom) el('preset').value = 'custom';
  el('slice-preview').hidden = !config.slice;
  el('view-frame').textContent = config.groundFlow && config.flowMode !== 'parcel' ? 'GROUND-RELATIVE WIND' : 'STORM-RELATIVE WIND';
  el('flow-caption').textContent = (config.flowMode === 'parcel'
    ? 'Forward trajectories use evolving storm-relative winds.'
    : 'Instantaneous winds. Markers trace a frozen field.') + ' ' + flowScales[config.flowColor][1];
  el('flow-key').dataset.scale = config.flowColor;
  el('flow-frame').disabled = config.flowMode === 'parcel';
  const [, isoUnits,, positiveOnly] = fields[config.isoField];
  el('iso-negative').disabled = Boolean(positiveOnly);
  el('iso-legend').textContent = (positiveOnly ? '+' : '±') + config.isoThreshold + ' ' + isoUnits + ' · uses section extent';
  const [, units, ranges, positive] = fields[config.field];
  const limit = ranges[config.region];
  const labels = [positive ? '0' : '−' + limit, ...(positive ? [] : ['0']), '+' + limit + ' ' + units];
  el('legend').replaceChildren(...labels.map(label => {
    const node = document.createElement('span');
    node.textContent = label;
    return node;
  }));
  el('color-scale').style.background = positive ? 'linear-gradient(90deg,#161f33,#ff9952)'
    : 'linear-gradient(90deg,#1789d7,#161f33,#ff9952)';
}
function setSliceAltitude(m) {
  el('slice-alt').value = Math.max(0, Math.min(15000, m));
  el('slice-preset').value = el('slice-alt').value;
  if (el('slice-preset').selectedIndex < 0) el('slice-preset').value = '';
}
function applyPreset(id) {
  if (!presets[id]) return;
  const [, field, region, altitude, slice, arrows, boundaries, circulation, cloud, rain] = presets[id];
  el('preset').value = id;
  el('field').value = field;
  el('region').value = region;
  setSliceAltitude(altitude);
  for (const [key, enabled] of Object.entries({ slice, arrows, boundaries, circulation, clouds: true, rain: true, airflow: id !== 'classic', trails: true })) {
    el(key).checked = enabled;
  }
  el('cloud-opacity').value = cloud;
  el('rain-opacity').value = rain;
  el('clip').value = 0;
  if (slice) el('slice-panel').open = true;
  syncConfig();
}

function updateDisplay() {
  const index = stageAt(time);
  el('seek').value = Math.floor(time);
  el('time').textContent = formatTime(time);
  el('seek').setAttribute('aria-valuetext', formatTime(time));
  if (inTour()) {
    const readout = formatTime(time);
    if (el('tour-time').textContent !== readout) el('tour-time').textContent = readout;
    const moment = tourMoment(tourStops[tourIndex]);
    if (moment !== displayedMoment) updateTourPresentation();
  }
  if (index === stageIndex) return;
  const [, label, headline, story, guide, , ref] = stages[index];
  const [reference, doi] = references[ref];
  stageIndex = index;
  el('stage').value = index;
  el('stage-meta').textContent = 'Stage ' + (index + 1) + ' / ' + stages.length + ' · ' + label;
  el('story-title').textContent = headline;
  el('story').textContent = story;
  el('story-guide').textContent = guide;
  el('story-ref').textContent = reference;
  el('story-ref').href = 'https://doi.org/' + doi;
  for (const [i, marker] of Array.from(el('stage-marks').children).entries()) {
    marker.classList.toggle('current', i === index);
    if (i === index) marker.setAttribute('aria-current', 'step');
    else marker.removeAttribute('aria-current');
  }
}
function seek(seconds) {
  time = boundedTime(seconds);
  state = provider.atTime(time);
  dirty = true;
  updateDisplay();
}
function setPlaying(active) {
  if (playing && !active) dirty = true;
  playing = active;
  el('play').innerHTML = playing ? '❚❚ <span>Pause</span>' : '▶ <span>Play</span>';
  el('play').setAttribute('aria-pressed', String(playing));
  const stop = tourStops[tourIndex];
  el('tour-play').textContent = playing ? 'Pause' : stop?.play ?? 'Play';
  el('tour-play').setAttribute('aria-pressed', String(playing));
}
function togglePlay() {
  const stop = tourStops[tourIndex];
  if (!playing && time >= (stop ? stop.end * 60 : duration)) seek(stop ? stop.minute * 60 : 0);
  setPlaying(!playing);
}
function tourMoment(stop) {
  return stop.leads?.findLast(frame => frame.minute * 60 <= time) ?? stop.leads?.[0] ?? stop;
}
function updateTourPresentation() {
  const stop = tourStops[tourIndex];
  const frame = stop ? tourMoment(stop) : tourStops[0];
  const wind = Boolean(stop?.compare && check('tour-wind'));
  displayedMoment = frame;
  if (stop) {
    const look = stillMode ? frame.stillLook ?? frame.look : frame.look;
    el('tour-story').textContent = stop.compare ? look + ' ' + comparisonGuide : look;
    for (const [i, id] of ['tour-early', 'tour-late'].entries()) {
      if (!stop.leads) break;
      const target = stop.leads[i];
      el(id).textContent = target.label;
      el(id).setAttribute('aria-pressed', String(target === frame));
    }
  }
  const windDescription = 'Orange circulation rings through the cloud base and down near the ground. Surface dust is shown separately.';
  const description = wind ? windDescription : frame.alt;
  el('storm').setAttribute('aria-label', description);
  if (stillMode) {
    const name = frame.image ?? frame.id;
    el('tour-image').src = import.meta.env.BASE_URL + 'tour/' + name + (wind ? '-wind' : '') + '.webp';
    el('tour-image').alt = description;
    el('tour-caption').textContent = (frame.label ?? stop?.title ?? frame.title) + ' · Still image';
  }
}
function showTourStop(index, restore) {
  document.body.dataset.view = 'tour';
  tourIndex = index;
  const stop = tourStops[index];
  document.querySelector('.tour').hidden = false;
  setPlaying(false);
  el('tour-title').textContent = stop.title;
  el('tour-step').textContent = (index + 1) + ' of ' + tourStops.length;
  el('tour-back').disabled = index === 0;
  el('tour-next').textContent = index === tourStops.length - 1 ? 'Finish' : 'Next';
  el('tour-wind-control').hidden = !stop.compare;
  el('tour-flow-control').hidden = stillMode || !stop.optionalFlow;
  el('tour-milestones').hidden = !stop.leads;
  el('tour-wind').checked = restore?.wind ?? false;
  el('tour-flow').checked = restore?.flow ?? false;
  seek(restore?.time ?? stop.minute * 60);
  updateTourPresentation();
  syncConfig();
  if (restore?.view) camera?.restoreTour(restore.view);
  else if (!stillMode) camera?.frameTour(stop.camera);
  window.scrollTo(0, 0);
  el('tour-title').focus({ preventScroll: true });
}
function saveTour() {
  if (!inTour()) return;
  tourBookmark = { index: tourIndex, time, wind: check('tour-wind'), flow: check('tour-flow'), view: camera?.saveTour() };
  el('reopen-tour').textContent = 'Resume introduction';
}
function startTour() {
  if (inLab()) {
    labTime = time;
    camera?.saveLab();
    document.body.classList.remove('hide-panels');
    el('show-panels').hidden = true;
  }
  showTourStop(tourBookmark?.index ?? 0, tourBookmark);
}
function jumpTour(minute) {
  setPlaying(false);
  seek(minute * 60);
  updateTourPresentation();
}
button('start-tour', startTour);
button('reopen-tour', startTour);
button('tour-back', () => showTourStop(tourIndex - 1));
button('tour-next', () => {
  if (tourIndex < tourStops.length - 1) showTourStop(tourIndex + 1);
  else {
    setPlaying(false);
    tourBookmark = undefined;
    el('reopen-tour').textContent = 'Start the tour';
    tourIndex = -1;
    document.body.dataset.view = 'welcome';
    document.querySelector('.tour').hidden = true;
    el('start-tour').textContent = 'Review the tour';
    el('welcome-title').textContent = 'Tour complete';
    el('welcome-help').textContent = 'The spin reached the ground before the funnel appeared in this storm.';
    seek(tourStops[0].minute * 60);
    if (!stillMode) camera?.frameTour(tourStops[0].camera);
    updateTourPresentation();
    syncConfig();
    el('start-tour').focus();
  }
});
button('tour-play', togglePlay);
button('tour-replay', () => {
  jumpTour(tourStops[tourIndex].minute);
  if (reducedMotion.matches) el('tour-status').textContent = 'Rewound. Choose the play button to start motion.';
  else setPlaying(true);
});
button('tour-early', () => jumpTour(tourStops[tourIndex].leads[0].minute));
button('tour-late', () => jumpTour(tourStops[tourIndex].leads[1].minute));
button('tour-center', () => camera?.frameTour(tourStops[tourIndex].camera));
button('tour-restart', () => showTourStop(0));
button('tour-quality', () => {
  fasterTourGraphics = !fasterTourGraphics;
  el('tour-quality').setAttribute('aria-pressed', String(fasterTourGraphics));
  syncConfig();
});
on('tour-wind', 'change', () => {
  setPlaying(false);
  updateTourPresentation();
  syncConfig();
});
on('tour-flow', 'change', () => syncConfig());
button('open-lab', () => {
  saveTour();
  document.body.dataset.view = 'lab';
  tourIndex = -1;
  document.querySelector('.tour').hidden = true;
  el('tour-wind').checked = false;
  setPlaying(false);
  seek(labTime);
  syncConfig();
  camera?.restoreLab();
  el('reopen-tour').focus();
});
function showStills() {
  stillMode = true;
  setPlaying(false);
  el('loading').hidden = true;
  el('viewport-error').hidden = false;
  el('viewport-error').textContent = 'Interactive 3D is unavailable. Explore the tour with still images.';
  el('tour-still').hidden = false;
  el('storm').hidden = true;
  for (const id of ['tour-play', 'tour-replay', 'tour-center', 'tour-quality']) el(id).hidden = true;
  el('open-lab').disabled = true;
  el('welcome-help').textContent = 'Explore one idealized supercell through a series of still images.';
  el('tour-flow-control').hidden = true;
  if (inLab()) {
    document.body.classList.remove('hide-panels');
    showTourStop(0);
  } else if (inTour()) jumpTour(tourMoment(tourStops[tourIndex]).minute);
  else updateTourPresentation();
}
for (const [i, [minute, label]] of stages.entries()) {
  const node = document.createElement('button');
  node.className = 'stage-mark';
  node.textContent = i + 1;
  node.title = label;
  node.setAttribute('aria-label', label);
  node.style.left = minute * 60 / duration * 100 + '%';
  node.onclick = () => seek(minute * 60);
  el('stage-marks').append(node);
}
el('references').replaceChildren(...Object.values(references).map(([title, doi]) => {
  const item = document.createElement('li'), link = document.createElement('a');
  link.href = 'https://doi.org/' + doi;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = title;
  item.append(link);
  return item;
}));

on('stage','change', () => seek(stages[Number(value('stage'))][0] * 60));
on('seek','input', () => seek(number('seek')));
button('play', togglePlay);
button('restart', () => seek(0));
button('back', () => { setPlaying(false); seek(time - 10); });
button('next', () => { setPlaying(false); seek(time + 10); });
button('suggested', () => applyPreset(stages[stageIndex][5]));
on('preset','change', () => applyPreset(value('preset')));
on('slice-preset','change', () => {
  if (value('slice-preset')) setSliceAltitude(Number(value('slice-preset')));
  syncConfig(true);
});
on('slice-alt','change', () => { setSliceAltitude(number('slice-alt') || 0); syncConfig(true); });
for (const id of ['slice','arrows','airflow','trails','clouds','rain','grid','axes','boundaries','dust','funnel','circulation','tornado-wind',
  'cloud-opacity','rain-opacity','field-opacity','field','region','clip','flow-frame','quality','lighting','morphology','flow-mode','flow-color','flow-top','flow-density','flow-length','flow-speed','flow-width','flow-opacity','xray','iso-enable','iso-top','iso-threshold','iso-opacity','iso-positive','iso-negative']) {
  on(id, 'input', () => syncConfig(!['grid','axes','quality'].includes(id)));
}
on('iso-field', 'change', () => {
  el('iso-threshold').value = Number((fields[value('iso-field')][2][Number(value('region'))] * .28).toPrecision(2));
  syncConfig(true);
});
button('methods', () => el('about').showModal());
button('close-methods', () => el('about').close());
button('fullscreen', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    el('fullscreen').textContent = 'Fullscreen unavailable';
  }
});
document.addEventListener('fullscreenchange', () => {
  el('fullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
});
window.addEventListener('keydown', event => {
  if (event.target.matches('input, select, textarea, button') || el('about').open || event.ctrlKey || event.metaKey) return;
  if (!inLab()) {
    const actions = inTour() && { Space: 'tour-play', KeyR: 'tour-center', ArrowLeft: 'tour-back', ArrowRight: 'tour-next' };
    const control = actions && el(actions[event.code]);
    if (control && !control.hidden && !control.disabled && !event.repeat) {
      event.preventDefault();
      control.click();
    }
    return;
  }
  const action = { Space: 'play', ArrowLeft: 'back', ArrowRight: 'next', KeyR: 'reset', KeyF: 'fullscreen', KeyH: el('show-panels').hidden ? 'hide-panels' : 'show-panels' }[event.code];
  if (action && !event.repeat) {
    event.preventDefault();
    el(action).click();
  }
});

function prepareView() {
  const canvas = el('storm');
  const context = canvas.getContext('webgl2', { antialias: false });
  if (!context) {
    showStills();
    return null;
  }
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: false, alpha: false });
  renderer.autoClear = false;
  const camera = new T.PerspectiveCamera(53, 1, .001, 230);
  const scene = new T.Scene();
  const volume = createVolume(renderer);
  const overlayTarget = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1), minFilter: T.NearestFilter, magFilter: T.NearestFilter,
  });
  const renderSize = new T.Vector2();
  const diagnostics = createDiagnostics(provider, scene, el('slice-map'));
  const nav = createNavigation(camera, canvas);
  nav.preset('survey', state, true);
  let labView = nav.bookmark();
  let labTracking = 'none';
  function frameTour(id) {
    nav.setMode('orbit');
    camera.fov = 53;
    camera.updateProjectionMatrix();
    const viewport = el('viewport');
    const aspect = viewport.clientWidth / viewport.clientHeight;
    const distanceScale = id === 'surveyPhoto' ? Math.max(1, Math.min(2.1, 1.35 / aspect))
      : id === 'inflowPhoto' ? Math.max(1, Math.min(1.55, .95 / aspect)) : 1;
    nav.preset(id, state, reducedMotion.matches, distanceScale);
  }
  function chooseCamera(id) {
    el('camera').value = id;
    el('tracking').value = 'none';
    nav.preset(id, state, reducedMotion.matches);
    el('view-label').textContent = cameras[id][0].toUpperCase();
  }
  on('camera', 'change', () => chooseCamera(value('camera')));
  on('camera-alt', 'change', () => nav.setAltitude(number('camera-alt') || 2));
  on('camera-fov', 'input', () => {
    camera.fov = number('camera-fov');
    camera.updateProjectionMatrix();
  });
  on('tracking', 'change', () => nav.setTracking(value('tracking'), state));
  on('cinematic', 'change', () => {
    if (check('cinematic') && value('navigation') !== 'orbit') {
      el('navigation').value = 'orbit';
      nav.setMode('orbit');
    }
  });
  let bookmarks = [];
  try {
    const saved = JSON.parse(localStorage.getItem('tornado-camera-bookmarks') ?? '[]');
    if (Array.isArray(saved)) bookmarks = saved.filter(item =>
      item && [item.position, item.target].every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))
      && Number.isFinite(item.fov) && item.fov >= 25 && item.fov <= 100).slice(-12);
  } catch {}
  function syncBookmarks() {
    fill('bookmarks', bookmarks.map((mark, i) => [i, 'View ' + (i + 1) + ' · ' + Math.round(mark.position[1] * 1000) + ' m']));
    el('restore-bookmark').disabled = !bookmarks.length;
  }
  syncBookmarks();
  button('save-bookmark', () => {
    bookmarks = [...bookmarks, nav.bookmark()].slice(-12);
    try { localStorage.setItem('tornado-camera-bookmarks', JSON.stringify(bookmarks)); } catch {}
    syncBookmarks();
    el('bookmarks').value = bookmarks.length - 1;
  });
  button('restore-bookmark', () => {
    const mark = bookmarks[Number(value('bookmarks'))];
    if (!mark) return;
    el('tracking').value = 'none';
    el('camera-fov').value = mark.fov;
    nav.restore(mark);
    el('view-label').textContent = 'SAVED VIEW';
  });
  let guided = -1;
  function selectGuided(index, jump) {
    guided = index;
    const [stage, view, field, top] = guidedStops[index];
    if (jump) {
      setPlaying(false);
      seek(stages[stage][0] * 60);
    }
    applyPreset(stages[stage][5]);
    el('iso-field').value = field;
    el('iso-enable').checked = index > 0;
    el('iso-top').value = top;
    el('iso-threshold').value = Number((fields[field][2][Number(value('region'))] * .28).toPrecision(2));
    el('flow-top').value = top;
    el('flow-color').value = field === 'w' ? 'w' : 'region';
    el('labels').checked = true;
    el('xray').checked = true;
    chooseCamera(view);
    el('guide-progress').textContent = (index + 1) + ' / ' + guidedStops.length + ' · ' + stages[stage][1];
    el('guide-prev').disabled = index === 0;
    el('guide-next').disabled = index === guidedStops.length - 1;
    syncConfig();
  }
  button('guide', () => {
    const start = guided < 0;
    el('guide').setAttribute('aria-pressed', String(start));
    el('guide').textContent = start ? 'End guided demonstration' : 'Start guided demonstration';
    el('guide-controls').hidden = !start;
    if (start) selectGuided(0, true);
    else guided = -1;
  });
  button('guide-prev', () => selectGuided(guided - 1, true));
  button('guide-next', () => selectGuided(guided + 1, true));
  on('navigation', 'change', () => nav.setMode(value('navigation')));
  button('reset', () => chooseCamera('survey'));
  const tourBudget = createTourBudget();
  let dimensions;
  let resolution = 1, resolutionQuality;
  function resize() {
    const viewport = el('viewport');
    const [width, height] = [viewport.clientWidth, viewport.clientHeight];
    if (!width || !height) return;
    if (resolutionQuality !== config.quality) {
      resolutionQuality = config.quality;
      resolution = 1;
    }
    const ratio = inLab() ? quality[config.quality][0] * resolution
      : tourBudget.ratio(width, height, fasterTourGraphics);
    const key = [width,height,ratio].join('/');
    if (dimensions === key) return;
    dimensions = key;
    renderer.setDrawingBufferSize(width, height, ratio);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    return true;
  }
  const projected = new T.Vector3(), cameraRelative = new T.Vector3(), forward = new T.Vector3();
  function updateOverlay() {
    const lab = inLab();
    const labels = tourStops[tourIndex]?.labels;
    if (!lab && !labels) {
      for (const node of annotations) node.hidden = true;
      return;
    }
    camera.getWorldDirection(forward);
    if (lab) {
      const bearing = (Math.atan2(forward.x, -forward.z) * 180 / Math.PI + 360) % 360;
      el('compass-needle').style.transform = 'rotate(' + -bearing + 'deg)';
      el('bearing').textContent = String(Math.round(bearing) % 360).padStart(3,'0') + '°';
      const altitude = Math.round(nav.altitude());
      if (document.activeElement !== el('camera-alt')) el('camera-alt').value = altitude;
      el('view-alt').textContent = altitude < 1000 ? altitude + ' m AGL' : (altitude / 1000).toFixed(3) + ' km AGL';
    }
    const placed = [];
    const width = el('viewport').clientWidth;
    const height = el('viewport').clientHeight;
    features.forEach(([label, position, enabled], i) => {
      const requested = lab ? i >= features.length - 3 || check('labels') : labels[label];
      const node = annotations[i];
      if (!requested || !enabled(state, config)) {
        node.hidden = true;
        return;
      }
      const point = position(state);
      const z = point[2];
      projected.set(...toRender(...point));
      cameraRelative.copy(projected).sub(camera.position);
      const front = cameraRelative.dot(forward) > 0;
      projected.project(camera);
      const clip = config.clip && (config.clip > 0 ? z > config.altitude : z < config.altitude);
      const show = !clip && front && Math.abs(projected.x) < .84 && Math.abs(projected.y) < .86;
      if (!show) {
        node.hidden = true;
        return;
      }
      const caption = lab ? label : requested;
      if (node.textContent !== caption) node.textContent = caption;
      node.hidden = false;
      if (!labelWidths.has(caption)) labelWidths.set(caption, node.offsetWidth);
      const x = width * (.5 + projected.x * .5);
      const anchorY = height * (.5 - projected.y * .5);
      const y = lab ? anchorY : anchorY - 23;
      const half = labelWidths.get(caption) / 2;
      const box = [x - half, x + half, y - 9, y + 9];
      const overlaps = placed.some(([l,r,t,b]) => box[0] < r + 5 && box[1] > l - 5 && box[2] < b + 4 && box[3] > t - 4);
      node.hidden = overlaps || box[0] < 4 || box[1] > width - 4 || box[2] < 4 || box[3] > height - 4;
      if (!node.hidden) {
        node.style.left = x + 'px';
        node.style.top = y + 'px';
        placed.push(box);
      }
    });
  }
  let sliceProbe;
  function inspect() {
    const slice = diagnostics.slice;
    if (!sliceProbe || !slice || !config.slice) return;
    const [fractionX, fractionY] = sliceProbe;
    const x = slice.cx + (fractionX - .5) * slice.width;
    const y = slice.cy + (.5 - fractionY) * slice.width;
    const [, units] = fields[config.field];
    const result = diagnose(provider, x, y, config.altitude, state)[config.field];
    el('probe').textContent = (x / 1000).toFixed(2) + ' E, ' + (y / 1000).toFixed(2) + ' N km · ' + result.toPrecision(3) + ' ' + units;
  }
  on('slice-map', 'pointermove', event => {
    const rect = el('slice-map').getBoundingClientRect();
    sliceProbe = [(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height];
    inspect();
  });
  on('slice-map', 'focus', () => { sliceProbe = [.5, .5]; inspect(); });
  on('slice-map', 'keydown', event => {
    const direction = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[event.code];
    if (!direction) return;
    event.stopPropagation();
    event.preventDefault();
    sliceProbe = (sliceProbe ?? [.5,.5]).map((part, i) => Math.min(1, Math.max(0, part + .02 * direction[i])));
    inspect();
  });
  // Admit another tour frame only when the preceding GPU work has finished.
  // Polling with a zero timeout keeps input and the rest of the page responsive.
  let frameFence = null, submittedAt = 0, sampleFrame = false;
  let fenceSupported = true;
  const drawnView = new T.Matrix4();
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderer.setAnimationLoop(null);
    showStills();
  });
  let lastFrame = 0, fpsOrigin = null, frameCount = 0, lastRebuild = 0, lastSurface = -Infinity;
  renderer.setAnimationLoop(now => {
    if (frameFence) {
      const status = context.clientWaitSync(frameFence, 0, 0);
      if (status === context.TIMEOUT_EXPIRED) return;
      context.deleteSync(frameFence);
      frameFence = null;
      if (status === context.WAIT_FAILED) fenceSupported = false;
      else if (sampleFrame && !inLab() && !fasterTourGraphics) {
        tourBudget.sample(performance.now() - submittedAt, now);
      }
    }
    const started = performance.now();
    const elapsed = lastFrame ? (now - lastFrame) / 1000 : 0;
    lastFrame = now;
    if (playing) {
      const stop = tourStops[tourIndex];
      const speed = stop?.compare ? 20 : stop ? 35 : Number(value('play-speed'));
      const end = stop ? stop.end * 60 : duration;
      const loop = !stop && check('loop');
      time = Math.min(end, advanceTime(time, Math.min(elapsed, .20) * speed, loop));
      state = provider.atTime(time);
      if (time >= end && !loop) setPlaying(false);
      updateDisplay();
    }
    const resized = resize();
    if (inLab() && guided >= 0) {
      const currentStop = guidedStops.findLastIndex(([stage]) => stage <= stageIndex);
      if (currentStop !== guided) selectGuided(currentStop, false);
    }
    nav.frame(Math.min(elapsed, .12), Number(value('movement')), state, inLab() && check('cinematic'), Math.min(elapsed, .35));
    const touring = !inLab();
    // All atmospheric animation is tied to simulation time. Keep the last
    // image while paused unless seeking, settings, resizing or navigation move it.
    const moved = touring && drawnView.elements.some((component, i) =>
      Math.abs(component - camera.matrixWorld.elements[i]) > 1e-7);
    if (touring && !playing && !dirty && !resized && !moved) {
      tourBudget.rest();
      return;
    }
    const exactFrame = dirty || !playing;
    const rebuild = dirty || Math.abs(time - lastDiagnosticTime) >= 5 && now - lastRebuild >= (config.slice ? 430 : 155);
    const rebuildSurface = dirty || now - lastSurface > 1800 && rebuild;
    diagnostics.update(state, config, rebuild, rebuildSurface);
    if (config.iso && rebuildSurface) lastSurface = now;
    if (rebuild) {
      lastDiagnosticTime = time;
      lastRebuild = now;
      dirty = false;
      inspect();
    }
    const overlays = config.airflow || config.slice || config.arrows || config.iso || config.axes
      || config.boundaries || config.circulation;
    if (overlays && !config.xray) {
      renderer.getDrawingBufferSize(renderSize);
      overlayTarget.setSize(renderSize.x, renderSize.y);
      renderer.setRenderTarget(overlayTarget);
      renderer.setClearColor(0, 0);
      renderer.clear();
      // Resolve the nearest diagnostic at each pixel before sampling optical
      // depth. This prevents translucent far faces inheriting a near depth.
      const materials = scene.children.filter(object => object.visible && object.material).map(object => object.material);
      for (const material of materials) {
        material.depthFunc = T.LessEqualDepth;
        material.colorWrite = false;
      }
      renderer.render(scene, camera);
      for (const material of materials) {
        material.depthFunc = T.EqualDepth;
        material.depthWrite = false;
        material.colorWrite = true;
      }
      renderer.render(scene, camera);
      for (const material of materials) material.depthFunc = T.LessEqualDepth;
      renderer.setRenderTarget(null);
    }
    volume.update(camera, state, config, overlays && !config.xray ? overlayTarget : null, exactFrame);
    renderer.clear();
    renderer.render(volume.scene, camera);
    if (overlays && config.xray) {
      renderer.clearDepth();
      renderer.render(scene, camera);
    }
    el('loading').hidden = true;
    updateOverlay();
    drawnView.copy(camera.matrixWorld);
    if (touring && fenceSupported) {
      submittedAt = started;
      sampleFrame = playing || moved;
      frameFence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (frameFence) context.flush();
      else fenceSupported = false;
    }
    if (fpsOrigin === null) fpsOrigin = now;
    frameCount++;
    if (now - fpsOrigin >= 1000) {
      const fps = Math.max(.1, Math.round(frameCount * 1000 / (now - fpsOrigin) * 10) / 10);
      el('fps').textContent = fps + ' FPS';
      if (!touring && config.quality === 'Balanced') {
        if (fps < 24) resolution = Math.max(.69, resolution - .10);
        else if (fps > 45) resolution = Math.min(1, resolution + .06);
      }
      fpsOrigin = now;
      frameCount = 0;
    }
  });
  return {
    frameTour,
    saveTour: () => nav.bookmark(),
    restoreTour: view => { nav.setMode('orbit'); nav.restore(view); },
    saveLab() {
      labView = nav.bookmark();
      labTracking = value('tracking');
    },
    restoreLab() {
      nav.setMode(value('navigation'));
      nav.restore(labView);
      if (labTracking !== 'none') nav.setTracking(labTracking, state, false);
    },
  };
}
syncConfig();
updateDisplay();
try {
  camera = prepareView();
} catch (error) {
  console.error(error);
  showStills();
}
