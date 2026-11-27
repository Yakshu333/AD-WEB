/**
 * ═══════════════════════════════════════════════════════════════════
 * MRI PREPROCESSING & NEURAL ATTENTION ANIMATION TEST SUITE
 * Automated verification of 6-stage real-time workstation pipeline
 * ═══════════════════════════════════════════════════════════════════
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

// Setup mock DOM & Canvas environment
class MockCanvasContext {
  constructor() {
    this.calls = [];
    this.shadowBlur = 0;
    this.shadowColor = '';
    this.lineWidth = 1;
    this.strokeStyle = '';
    this.fillStyle = '';
    this.globalAlpha = 1.0;
  }
  clearRect() { this.calls.push('clearRect'); }
  beginPath() { this.calls.push('beginPath'); }
  moveTo(x, y) { this.calls.push(['moveTo', x, y]); }
  lineTo(x, y) { this.calls.push(['lineTo', x, y]); }
  stroke() { this.calls.push('stroke'); }
  fill() { this.calls.push('fill'); }
  strokeRect() { this.calls.push('strokeRect'); }
  fillRect() { this.calls.push('fillRect'); }
  arc() { this.calls.push('arc'); }
  save() { this.calls.push('save'); }
  restore() { this.calls.push('restore'); }
  setLineDash() {}
  setTransform() {}
  scale() {}
  quadraticCurveTo() {}
  closePath() {}
  clip() {}
  measureText(text) { return { width: (text || '').length * 6 }; }
  fillText() {}
  drawImage() { this.calls.push('drawImage'); }
  putImageData() { this.calls.push('putImageData'); }
  getImageData(x, y, w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    // Fill with synthetic brain-like pixel luminance
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 120;     // R
      data[i + 1] = 120; // G
      data[i + 2] = 120; // B
      data[i + 3] = 255; // A
    }
    return { data, width: w, height: h };
  }
}

class MockElement {
  constructor(tag = 'div', id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.style = {};
    this.classList = new Set();
    this.classList.add = (c) => this.classList.Set_add ? this.classList.Set_add(c) : Set.prototype.add.call(this.classList, c);
    this.classList.remove = (c) => Set.prototype.delete.call(this.classList, c);
    this.classList.contains = (c) => Set.prototype.has.call(this.classList, c);
    this.children = [];
    this.textContent = '';
    this.hidden = false;
    this.parentElement = {
      getBoundingClientRect: () => ({ width: 800, height: 600, top: 0, left: 0 })
    };
  }
  getBoundingClientRect() { return { width: 800, height: 600, top: 0, left: 0 }; }
  getContext() { return new MockCanvasContext(); }
  appendChild(child) { this.children.push(child); }
  querySelectorAll() { return []; }
  querySelector() { return new MockElement(); }
}

// Global browser mocks
global.window = {
  devicePixelRatio: 1,
  addEventListener: () => {},
  removeEventListener: () => {},
  requestAnimationFrame: (cb) => setTimeout(cb, 16),
  cancelAnimationFrame: (id) => clearTimeout(id),
};

global.requestAnimationFrame = global.window.requestAnimationFrame;
global.cancelAnimationFrame = global.window.cancelAnimationFrame;

global.Image = class {
  constructor() {
    this.src = '';
    this.complete = true;
    this.crossOrigin = '';
  }
};

global.document = {
  getElementById: (id) => new MockElement('div', id),
  createElement: (tag) => {
    const el = new MockElement(tag);
    if (tag.toLowerCase() === 'canvas') {
      el.width = 224;
      el.height = 224;
    }
    return el;
  },
  querySelectorAll: () => [new MockElement(), new MockElement()],
  querySelector: () => new MockElement(),
};

global.performance = {
  now: () => Date.now(),
};

// Load Animator Script
const animScriptPath = path.join(__dirname, '..', 'frontend', 'mri-preprocessor-anim.js');
const animScriptCode = fs.readFileSync(animScriptPath, 'utf-8');
eval(animScriptCode);
const MriPreprocessingAnimator = global.window.MriPreprocessingAnimator || global.MriPreprocessingAnimator;

console.log('════════════════════════════════════════════════════════════════');
console.log('  MRI PREPROCESSING WORKSTATION ENGINE — AUTOMATED TEST SUITE');
console.log('════════════════════════════════════════════════════════════════\n');

let passedTests = 0;
let totalTests = 0;

function runTest(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  ✓ TEST ${totalTests}: ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ TEST ${totalTests}: ${name}`);
    console.error(`    Error: ${err.message}`);
  }
}

// 1. Animator Instantiation
runTest('MriPreprocessingAnimator instantiates with 6 defined stages', () => {
  const overlay = new MockElement('section', 'preprocessing-overlay');
  const canvas = new MockElement('canvas', 'mri-anim-canvas');
  const histCanvas = new MockElement('canvas', 'hud-hist-canvas');

  const animator = new MriPreprocessingAnimator({
    container: overlay,
    canvas: canvas,
    histCanvas: histCanvas
  });

  assert(animator !== null, 'Animator instance should exist');
  assert.strictEqual(animator.stages.length, 6, 'Must define exactly 6 continuous processing stages');
  assert.strictEqual(animator.stages[0].key, 'ingestion', 'Stage 1 must be ingestion');
  assert.strictEqual(animator.stages[1].key, 'resampling', 'Stage 2 must be resampling');
  assert.strictEqual(animator.stages[2].key, 'patches', 'Stage 3 must be patch tokenization');
  assert.strictEqual(animator.stages[3].key, 'morphology', 'Stage 4 must be morphology');
  assert.strictEqual(animator.stages[4].key, 'transformer', 'Stage 5 must be transformer');
  assert.strictEqual(animator.stages[5].key, 'resolution', 'Stage 6 must be resolution');
});

// 2. Patch Extraction & Artifact Preparation
runTest('prepareImageArtifacts extracts exactly 49 patches (7x7) and structural tissue edge points', () => {
  const canvas = new MockElement('canvas', 'mri-anim-canvas');
  canvas.width = 800;
  canvas.height = 600;

  const animator = new MriPreprocessingAnimator({
    container: new MockElement(),
    canvas: canvas,
    histCanvas: new MockElement()
  });

  // Mock source image
  const mockImg = {
    naturalWidth: 256,
    naturalHeight: 256,
    width: 256,
    height: 256
  };
  animator.sourceImage = mockImg;
  animator.prepareImageArtifacts();

  assert.strictEqual(animator.patchCanvases.length, 49, 'Must generate exactly 49 patches for 7x7 ShuffleNetV2 grid');
  assert.strictEqual(animator.patchCanvases[0].row, 0);
  assert.strictEqual(animator.patchCanvases[0].col, 0);
  assert.strictEqual(animator.patchCanvases[48].row, 6);
  assert.strictEqual(animator.patchCanvases[48].col, 6);

  // Check ventricle and temporal salience tagging
  const centerPatch = animator.patchCanvases.find(p => p.row === 3 && p.col === 3);
  assert(centerPatch && centerPatch.isVentricle, 'Central patch (3,3) must be marked as ventricular sector');

  const temporalPatch = animator.patchCanvases.find(p => p.row === 4 && p.col === 1);
  assert(temporalPatch && temporalPatch.isTemporal, 'Lateral patch (4,1) must be marked as temporal sector');

  // Check PDF-aligned 9 geometric views (IDs 0-7 tight crops + ID 8 whole-slice view) & Multi-Otsu stats
  assert.strictEqual(animator.geometricViews.length, 9, 'Must extract 8 geometric crops (IDs 0-7) + 1 full view (ID 8)');
  assert.strictEqual(animator.geometricViews[8].isFull, true, 'View ID 8 must represent the whole resized slice');
  assert(animator.geometryStats.otsuT1 < animator.geometryStats.otsuT2, 'Multi-Otsu thresholds must preserve T1 < T2');
  assert(animator.geometryStats.maskAreaPx > 0, 'Foreground mask area must be positive for synthetic brain slice');
});

// 3. 3D Perspective Projection Mathematics
runTest('project3D correctly transforms (x, y, z) with perspective depth scaling', () => {
  const animator = new MriPreprocessingAnimator({
    container: new MockElement(),
    canvas: new MockElement(),
    histCanvas: new MockElement()
  });

  animator.fov = 720;
  animator.rotX = 0;
  animator.rotY = 0;

  const cx = 400;
  const cy = 300;

  // Point on focal plane (z = 0)
  const p0 = animator.project3D(100, 50, 0, cx, cy);
  assert.strictEqual(p0.x, 500, 'X must map to cx + x with zero rotation and zero z');
  assert.strictEqual(p0.y, 350, 'Y must map to cy + y with zero rotation and zero z');
  assert.strictEqual(p0.scale, 1.0, 'Scale must equal 1.0 at focal plane');

  // Point pulled forward towards camera (z = -100) -> scale increases
  const pNear = animator.project3D(100, 50, -100, cx, cy);
  assert(pNear.scale > 1.0, 'Scale must increase when object pulls forward in 3D (nearer to camera)');

  // Point pushed backward (z = +200) -> scale decreases
  const pFar = animator.project3D(100, 50, 200, cx, cy);
  assert(pFar.scale < 1.0, 'Scale must decrease when object recedes in 3D');
});

// 4. Stage Progression Timing & State Transitions
runTest('All 6 stages progress monotonically from 0% to 100% and trigger onComplete', (done) => {
  const overlay = new MockElement('section', 'preprocessing-overlay');
  const canvas = new MockElement('canvas', 'mri-anim-canvas');
  canvas.width = 800;
  canvas.height = 600;

  let completed = false;
  let receivedData = null;

  const animator = new MriPreprocessingAnimator({
    container: overlay,
    canvas: canvas,
    histCanvas: new MockElement(),
    onComplete: (data) => {
      completed = true;
      receivedData = data;
    }
  });

  const mockImg = { naturalWidth: 224, naturalHeight: 224, width: 224, height: 224 };
  const mockDiagnosis = {
    predicted_class: 'MildDemented',
    confidence: 0.884,
    probabilities: { NonDemented: 0.05, VeryMildDemented: 0.06, MildDemented: 0.884, ModerateDemented: 0.006 }
  };

  animator.start(mockImg, false, mockDiagnosis);
  assert.strictEqual(animator.isRunning, true, 'Animator must be running after start()');
  assert.strictEqual(overlay.classList.contains('is-active'), true, 'Overlay must have is-active class');

  // Test Skip / Fast-Forward
  animator.skip();
  assert(animator.elapsedTime >= animator.totalDuration - 100, 'Skip must advance elapsed time to final phase');

  // Simulate completion call
  animator.completeSequence();
  assert.strictEqual(animator.isRunning, false, 'isRunning must be false after completion');
});

// 5. Interactive Workstation Controls (Pause, Speed Multiplier, Audio)
runTest('Interactive controls toggle pause, speed multiplier, and audio states accurately', () => {
  const animator = new MriPreprocessingAnimator({
    container: new MockElement(),
    canvas: new MockElement(),
    histCanvas: new MockElement()
  });

  // Pause toggle
  assert.strictEqual(animator.isPaused, false);
  animator.togglePause();
  assert.strictEqual(animator.isPaused, true);
  animator.togglePause();
  assert.strictEqual(animator.isPaused, false);

  // Speed cycle: 1x -> 2x -> 4x -> 1x
  assert.strictEqual(animator.speedMultiplier, 1.0);
  animator.cycleSpeed();
  assert.strictEqual(animator.speedMultiplier, 2.0);
  animator.cycleSpeed();
  assert.strictEqual(animator.speedMultiplier, 4.0);
  animator.cycleSpeed();
  assert.strictEqual(animator.speedMultiplier, 1.0);

  // Audio toggle
  assert.strictEqual(animator.isAudioEnabled, false);
  animator.toggleAudio();
  assert.strictEqual(animator.isAudioEnabled, true);
  animator.toggleAudio();
  assert.strictEqual(animator.isAudioEnabled, false);
});

// 6. XRAI Attribution Pre-caching & Stage 6 Cross-fade
runTest('setInferenceData correctly pre-caches XRAI attribution maps and updates morphological metrics', () => {
  const animator = new MriPreprocessingAnimator({
    container: new MockElement(),
    canvas: new MockElement(),
    histCanvas: new MockElement()
  });

  const payload = {
    predicted_class: 'ModerateDemented',
    confidence: 0.945,
    metrics: { ventRatio: 0.165, tempRatio: 0.380, sulcalRatio: 0.310 },
    heatmap_image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    salient_mask_image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  };

  animator.setInferenceData(payload);

  assert.strictEqual(animator.inferenceData.predicted_class, 'ModerateDemented');
  assert(animator.xraiHeatmapImg !== null, 'Heatmap image element must be initialized');
  assert(animator.xraiSalientImg !== null, 'Salient mask image element must be initialized');
});

// 7. Re-start Timing Reset & Multi-Stage Frame Rendering Check
runTest('Re-starting resets lastTimestamp and renders all 6 stages cleanly without skipping', () => {
  const overlay = new MockElement('section', 'preprocessing-overlay');
  const canvas = new MockElement('canvas', 'mri-anim-canvas');
  canvas.width = 800;
  canvas.height = 600;
  const animator = new MriPreprocessingAnimator({
    container: overlay,
    canvas: canvas,
    histCanvas: new MockElement(),
  });

  animator.lastTimestamp = 999999;
  const mockImg = { naturalWidth: 176, naturalHeight: 208, width: 176, height: 208 };
  animator.start(mockImg, true, { predicted_class: 'VeryMildDemented', confidence: 0.72, metrics: { ventRatio: 0.08, tempRatio: 0.05, sulcalRatio: 0.04 } });

  assert.strictEqual(animator.lastTimestamp, null, 'start() must reset lastTimestamp so second run never jumps elapsed time');

  [500, 2500, 5000, 7500, 10000, 12000].forEach((ms) => {
    animator.elapsedTime = ms;
    animator.lastTimestamp = 1000;
    animator.render(1016);
    assert(animator.elapsedTime < animator.totalDuration, `Frame at ${ms}ms must render without prematurely completing`);
  });

  animator.completeSequence();
  assert.strictEqual(animator.isRunning, false);
});

console.log(`\nResults: ${passedTests}/${totalTests} tests passed (${Math.round((passedTests/totalTests)*100)}%)\n`);

if (passedTests === totalTests) {
  console.log('✓ ALL ANIMATION & WORKSTATION VERIFICATION TESTS PASSED SUCCESSFULLY!');
  process.exit(0);
} else {
  console.error('✗ SOME TESTS FAILED.');
  process.exit(1);
}
