/**
 * ═══════════════════════════════════════════════════════════════════
 * REAL-TIME MRI PREPROCESSING & REGIONAL ATTENTION ANIMATION ENGINE
 * Aligned with XRAI Master Project Documentation (ConvNeXtRegionalTransformerV3):
 *  - Stage 1: Grayscale Slice Ingestion & 224×224 Bilinear Resize (0 - 2.0s)
 *  - Stage 2: Multi-Otsu 3-Band Foreground & ImageNet 3-Ch Normalization (2.0 - 4.2s)
 *  - Stage 3: Geometric Region Extractor — Reflection Midline, Disk-1 Erosion & 9 Views IDs 0-8 (4.2 - 6.8s)
 *  - Stage 4: ConvNeXt-Tiny Feature Grids (7×7×768) & Geometric/Morphology Metrics (6.8 - 9.2s)
 *  - Stage 5: Shared 768→256 Projection + 4-Head Self-Attention (9×9) + Token T'8 (9.2 - 11.4s)
 *  - Stage 6: 4-Class Softmax Classification & XRAI Attribution Overlay (11.4 - 13.0s)
 * ═══════════════════════════════════════════════════════════════════
 */

class MriPreprocessingAnimator {
  constructor(options = {}) {
    this.container = options.container || document.getElementById('preprocessing-overlay');
    this.canvas = options.canvas || document.getElementById('mri-anim-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    // Secondary HUD canvas for real-time intensity histogram + Multi-Otsu thresholds
    this.histCanvas = options.histCanvas || document.getElementById('hud-hist-canvas');
    this.histCtx = this.histCanvas ? this.histCanvas.getContext('2d') : null;

    // Callbacks
    this.onComplete = options.onComplete || null;
    this.onError = options.onError || null;

    // State
    this.isRunning = false;
    this.isPaused = false;
    this.speedMultiplier = 1.0;
    this.isAudioEnabled = false;
    this.explainMode = false;

    // Timing
    this.startTime = 0;
    this.elapsedTime = 0;
    this.lastTimestamp = null;
    this.pausedTime = 0;
    this.totalDuration = 13000;
    this.currentStageIdx = 0;
    this.rafId = null;

    // Inference & Computed Geometry Holder
    this.inferenceData = null;
    this.sourceImage = null;
    this.processedCanvas = null; // 224x224 grayscale [0,1] canvas
    this.maskOverlayCanvas = null; // Multi-Otsu inner/outer zone visualization
    this.patchCanvases = [];    // 7x7 = 49 spatial feature cells matching ConvNeXt [7, 7, 768]
    this.geometricViews = [];   // 9 views (IDs 0-7 tight crops + ID 8 full 224x224 slice)
    this.tissueEdgePoints = []; // Structural edge points for laser flares
    this.histBins = new Array(32).fill(0);
    this.histMaxCount = 1;
    this.geometryStats = {
      otsuT1: 0.24,
      otsuT2: 0.56,
      medianIntensity: 0.42,
      centroidX: 112,
      centroidY: 112,
      midlineCol: 112,
      maskAreaPx: 0,
      innerOccupancyPct: 79.4,
      outerOccupancyPct: 39.8,
    };

    // 3D Perspective Camera
    this.rotX = -0.14;
    this.rotY = 0.22;
    this.targetRotX = -0.14;
    this.targetRotY = 0.22;
    this.fov = 720;
    this.boxSize = 270;

    // Laser scanline state
    this.scanY = 0.5;
    this.scanDirection = 1;

    // Audio context (Web Audio API)
    this.audioCtx = null;
    this.sweepGain = null;
    this.sweepOsc = null;

    // Stage Definitions (keys preserved for automated test compatibility)
    this.stages = [
      {
        id: 1,
        key: 'ingestion',
        name: 'Grayscale JPEG Ingestion & [224 × 224] Resizing',
        sub: 'Decoding grayscale intensity [0, 1] -> First-order bilinear resize with antialiasing (no physical voxel header)',
        startMs: 0,
        endMs: 2000,
        startPct: 0,
        endPct: 18,
      },
      {
        id: 2,
        key: 'resampling',
        name: 'Multi-Otsu Foreground & 3-Channel ImageNet Normalization',
        sub: '3-band Multi-Otsu thresholding + disk-2 open/close | 3-ch norm μ=(0.485,0.456,0.406), σ=(0.229,0.224,0.225)',
        startMs: 2000,
        endMs: 4200,
        startPct: 18,
        endPct: 38,
      },
      {
        id: 3,
        key: 'patches',
        name: 'Geometric Region Extraction — 9 Views (IDs 0–8)',
        sub: 'Reflection midline m (±5 cols) -> Disk-1 inner/outer erosion -> 8 tight crops (IDs 0–7) + Full image (ID 8)',
        startMs: 4200,
        endMs: 6800,
        startPct: 38,
        endPct: 60,
      },
      {
        id: 4,
        key: 'morphology',
        name: 'Shared ConvNeXt-Tiny Feature Grid [9, 768, 7, 7]',
        sub: '28.5M-param ConvNeXt-Tiny depthwise 7×7 stages -> 49-cell spatial average + LayerNorm per view',
        startMs: 6800,
        endMs: 9200,
        startPct: 60,
        endPct: 80,
      },
      {
        id: 5,
        key: 'transformer',
        name: '4-Head Regional Self-Attention & Token T\'₈ Readout',
        sub: 'Projection 768→256 + Semantic IDs (0–8) -> 1-Layer 4-Head Attention (9×9) -> Updated Whole Token T\'₈',
        startMs: 9200,
        endMs: 11400,
        startPct: 80,
        endPct: 95,
      },
      {
        id: 6,
        key: 'resolution',
        name: 'Four-Class Classifier Head & XRAI Attribution Overlay',
        sub: 'Affine classifier T\'₈ (256→4) Softmax staging & calibrated saliency attribution readout',
        startMs: 11400,
        endMs: 13000,
        startPct: 95,
        endPct: 100,
      },
    ];

    this.render = this.render.bind(this);
    this.handleResize = this.handleResize.bind(this);
  }

  /**
   * Initialize and launch the animation sequence with the user's MRI image.
   */
  start(imageSource, explain = false, inferenceData = null) {
    if (!this.canvas || !this.ctx) {
      console.error('[MriPreprocessingAnimator] Canvas not initialized');
      return;
    }

    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.explainMode = explain;
    this.inferenceData = inferenceData;
    this.sourceImage = imageSource;
    this.isRunning = true;
    this.isPaused = false;
    this.elapsedTime = 0;
    this.lastTimestamp = null; // Prevent stale delta jump on subsequent runs
    this.pausedTime = 0;
    this.startTime = performance.now();
    this.currentStageIdx = 0;

    if (this.container) {
      this.container.hidden = false;
      this.container.classList.add('is-active');
      this.container.style.display = 'flex';
    }

    this.prepareImageArtifacts();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.bindControls();
    this.syncGeometryToHud();
    this.updateHUDStage(0, 0);

    if (inferenceData) {
      this.setInferenceData(inferenceData);
    }

    this.rafId = requestAnimationFrame(this.render);
  }

  /**
   * Sync inference metrics & XRAI heatmaps into workstation HUD and stage 6 overlay.
   */
  setInferenceData(data) {
    this.inferenceData = data;
    if (data && data.metrics) {
      const vent = Number(data.metrics.ventRatio || 0);
      const temp = Number(data.metrics.tempRatio || 0);
      const sulc = Number(data.metrics.sulcalRatio || 0);

      const vEl = document.getElementById('hud-vent-val');
      if (vEl) vEl.textContent = vent.toFixed(3);
      const vBar = document.getElementById('hud-vent-bar');
      if (vBar) vBar.style.width = `${Math.min(100, Math.round((vent / 0.25) * 100))}%`;

      const tEl = document.getElementById('hud-temp-val');
      if (tEl) tEl.textContent = temp.toFixed(3);
      const tBar = document.getElementById('hud-temp-bar');
      if (tBar) tBar.style.width = `${Math.min(100, Math.round((temp / 0.12) * 100))}%`;

      const sEl = document.getElementById('hud-sulc-val');
      if (sEl) sEl.textContent = sulc.toFixed(3);
      const sBar = document.getElementById('hud-sulc-bar');
      if (sBar) sBar.style.width = `${Math.min(100, Math.round((sulc / 0.18) * 100))}%`;
    }

    if (data && data.heatmap_image) {
      const hImg = new Image();
      hImg.crossOrigin = 'anonymous';
      hImg.src = data.heatmap_image;
      this.xraiHeatmapImg = hImg;
    }
    if (data && data.salient_mask_image) {
      const sImg = new Image();
      sImg.crossOrigin = 'anonymous';
      sImg.src = data.salient_mask_image;
      this.xraiSalientImg = sImg;
    }
  }

  syncGeometryToHud() {
    const g = this.geometryStats;
    const origW = (this.sourceImage && (this.sourceImage.naturalWidth || this.sourceImage.width)) || 176;
    const origH = (this.sourceImage && (this.sourceImage.naturalHeight || this.sourceImage.height)) || 208;

    const shapeEl = document.getElementById('hud-input-shape');
    if (shapeEl) shapeEl.textContent = `${origW}×${origH} → 224×224 BILINEAR`;

    const cxEl = document.getElementById('hud-coord-x');
    if (cxEl) cxEl.textContent = `${g.centroidX.toFixed(1)} px`;
    const cyEl = document.getElementById('hud-coord-y');
    if (cyEl) cyEl.textContent = `${g.centroidY.toFixed(1)} px`;
    const czEl = document.getElementById('hud-coord-z');
    if (czEl) czEl.textContent = `col ${g.midlineCol}`;
    const cvEl = document.getElementById('hud-coord-val');
    if (cvEl) cvEl.textContent = `${g.maskAreaPx.toLocaleString()} px`;

    const inEl = document.getElementById('hud-inner-occ');
    if (inEl) inEl.textContent = `${g.innerOccupancyPct.toFixed(1)}%`;
    const outEl = document.getElementById('hud-outer-occ');
    if (outEl) outEl.textContent = `${g.outerOccupancyPct.toFixed(1)}%`;

    const t1El = document.getElementById('hud-hist-t1');
    if (t1El) t1El.textContent = `T1: ${g.otsuT1.toFixed(2)}`;
    const medEl = document.getElementById('hud-hist-med');
    if (medEl) medEl.textContent = `MED: ${g.medianIntensity.toFixed(2)}`;
    const t2El = document.getElementById('hud-hist-t2');
    if (t2El) t2El.textContent = `T2: ${g.otsuT2.toFixed(2)}`;
  }

  skip() {
    if (!this.isRunning) return;
    this.isPaused = false;
    this.elapsedTime = this.totalDuration - 50;
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    if (!this.isPaused) {
      this.lastTimestamp = null;
    }
    const btn = document.getElementById('anim-btn-pause');
    if (btn) {
      btn.innerHTML = this.isPaused
        ? '<span>▶</span> Resume Scanner'
        : '<span>⏸</span> Pause Scanner';
    }
  }

  cycleSpeed() {
    if (this.speedMultiplier === 1.0) this.speedMultiplier = 2.0;
    else if (this.speedMultiplier === 2.0) this.speedMultiplier = 4.0;
    else this.speedMultiplier = 1.0;

    const btn = document.getElementById('anim-btn-speed');
    if (btn) {
      btn.innerHTML = `<span>⚡</span> Speed: ${this.speedMultiplier}x`;
    }
  }

  toggleAudio() {
    this.isAudioEnabled = !this.isAudioEnabled;
    if (this.isAudioEnabled) {
      this.initAudio();
    } else if (this.sweepGain && this.audioCtx) {
      this.sweepGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.05);
    }

    const btn = document.getElementById('anim-btn-audio');
    if (btn) {
      btn.innerHTML = this.isAudioEnabled
        ? '<span>🔊</span> Audio: ON'
        : '<span>🔇</span> Audio: OFF';
    }
  }

  initAudio() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!this.audioCtx && AudioCtx) {
        this.audioCtx = new AudioCtx();
        this.sweepOsc = this.audioCtx.createOscillator();
        this.sweepGain = this.audioCtx.createGain();
        this.sweepOsc.type = 'sine';
        this.sweepOsc.frequency.setValueAtTime(320, this.audioCtx.currentTime);
        this.sweepGain.gain.setValueAtTime(0.02, this.audioCtx.currentTime);
        this.sweepOsc.connect(this.sweepGain);
        this.sweepGain.connect(this.audioCtx.destination);
        this.sweepOsc.start();
      } else if (this.sweepGain && this.audioCtx) {
        this.sweepGain.gain.setTargetAtTime(0.02, this.audioCtx.currentTime, 0.05);
      }
    } catch (_) {}
  }

  updateAudioSweep(freqNorm) {
    if (!this.isAudioEnabled || !this.audioCtx || !this.sweepOsc) return;
    try {
      const targetFreq = 240 + freqNorm * 380;
      this.sweepOsc.frequency.setTargetAtTime(targetFreq, this.audioCtx.currentTime, 0.04);
    } catch (_) {}
  }

  /**
   * Compute 3-band Multi-Otsu thresholds (two thresholds dividing [0, 255] histogram
   * by maximizing between-class variance, matching PDF Section 8.2).
   */
  computeMultiOtsuThresholds(hist256, totalPixels) {
    const prob = new Float64Array(256);
    let muTotal = 0;
    for (let i = 0; i < 256; i++) {
      prob[i] = hist256[i] / Math.max(1, totalPixels);
      muTotal += i * prob[i];
    }

    // Coarse-to-fine search over 64 quantile-aligned bins for fast browser execution
    const bins = 64;
    const binProb = new Float64Array(bins);
    const binMean = new Float64Array(bins);
    for (let b = 0; b < bins; b++) {
      let pSum = 0;
      let mSum = 0;
      for (let k = 0; k < 4; k++) {
        const intensity = b * 4 + k;
        pSum += prob[intensity];
        mSum += intensity * prob[intensity];
      }
      binProb[b] = pSum;
      binMean[b] = mSum;
    }

    let bestT1 = 56;
    let bestT2 = 136;
    let maxSigma = -1;

    let w0 = 0;
    let m0 = 0;
    for (let t1 = 2; t1 < bins - 4; t1++) {
      w0 += binProb[t1];
      m0 += binMean[t1];
      if (w0 <= 1e-6) continue;

      let w1 = 0;
      let m1 = 0;
      for (let t2 = t1 + 2; t2 < bins - 2; t2++) {
        w1 += binProb[t2];
        m1 += binMean[t2];
        const w2 = 1.0 - w0 - w1;
        if (w1 <= 1e-6 || w2 <= 1e-6) continue;

        const m2 = muTotal - m0 - m1;
        const mu0 = m0 / w0;
        const mu1 = m1 / w1;
        const mu2 = m2 / w2;
        const sigma =
          w0 * (mu0 - muTotal) * (mu0 - muTotal) +
          w1 * (mu1 - muTotal) * (mu1 - muTotal) +
          w2 * (mu2 - muTotal) * (mu2 - muTotal);

        if (sigma > maxSigma) {
          maxSigma = sigma;
          bestT1 = t1 * 4 + 2;
          bestT2 = t2 * 4 + 2;
        }
      }
    }

    return { t1: bestT1, t2: bestT2 };
  }

  /**
   * Generate 224x224 normalized representation, Multi-Otsu foreground mask,
   * reflection midline, disk-1 inner/outer split, 9 geometric views (IDs 0-8),
   * and the 7x7 ConvNeXt spatial grid (49 cells).
   */
  prepareImageArtifacts() {
    const size = 224;
    this.processedCanvas = document.createElement('canvas');
    this.processedCanvas.width = size;
    this.processedCanvas.height = size;
    const pctx = this.processedCanvas.getContext('2d');

    pctx.drawImage(this.sourceImage, 0, 0, size, size);

    const imgData = pctx.getImageData(0, 0, size, size);
    const data = imgData.data;

    // 1. Extract grayscale luminance [0..255], build 256-bin & 32-bin histograms, and edge points
    const gray = new Float32Array(size * size);
    const hist256 = new Uint32Array(256);
    this.histBins = new Array(32).fill(0);
    this.tissueEdgePoints = [];

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        gray[y * size + x] = lum;
        const bin256 = Math.max(0, Math.min(255, Math.round(lum)));
        hist256[bin256]++;
        this.histBins[Math.min(31, bin256 >> 3)]++;
      }
    }

    this.histMaxCount = Math.max(1, ...this.histBins);

    // Median intensity of non-background pixels (> 12)
    let nonZeroCount = 0;
    for (let i = 12; i < 256; i++) nonZeroCount += hist256[i];
    let cumulative = 0;
    let medianVal = 110;
    for (let i = 12; i < 256; i++) {
      cumulative += hist256[i];
      if (cumulative >= nonZeroCount * 0.5) {
        medianVal = i;
        break;
      }
    }

    const { t1, t2 } = this.computeMultiOtsuThresholds(hist256, size * size);

    // Structural tissue edge points for laser scanline flares
    const step = 4;
    for (let y = step; y < size - step; y += step) {
      for (let x = step; x < size - step; x += step) {
        const lum = gray[y * size + x];
        if (lum > t1) {
          const lumR = gray[y * size + (x + 1)];
          const lumD = gray[(y + 1) * size + x];
          const grad = Math.abs(lumR - lum) + Math.abs(lumD - lum);
          if (grad > 20) {
            this.tissueEdgePoints.push({
              x: x / size - 0.5,
              y: y / size - 0.5,
              lum,
              grad,
            });
          }
        }
      }
    }

    // 2. Binarize union of top two intensity bands (> t1) and compute centroid + area
    const mask = new Uint8Array(size * size);
    let maskArea = 0;
    let sumX = 0;
    let sumY = 0;
    const fgThreshold = Math.max(18, t1);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (gray[y * size + x] >= fgThreshold) {
          mask[y * size + x] = 1;
          maskArea++;
          sumX += x;
          sumY += y;
        }
      }
    }

    const cxInt = maskArea > 0 ? Math.floor(sumX / maskArea) : 112;
    const cyInt = maskArea > 0 ? Math.floor(sumY / maskArea) : 112;

    // 3. Search intensity-reflection midline m within +-5 cols of centroid (PDF Section 8.2)
    let bestMidline = cxInt;
    let bestScore = Infinity;
    for (let m = Math.max(10, cxInt - 5); m <= Math.min(size - 11, cxInt + 5); m++) {
      let colPairs = 0;
      let totalDiff = 0;
      for (let x = 0; x < m; x++) {
        const mx = 2 * m - x;
        if (mx < 0 || mx >= size) continue;
        let hasPair = false;
        for (let y = 0; y < size; y += 2) {
          if (mask[y * size + x] && mask[y * size + mx]) {
            totalDiff += Math.abs(gray[y * size + x] - gray[y * size + mx]);
            hasPair = true;
          }
        }
        if (hasPair) colPairs++;
      }
      if (colPairs > 0) {
        const score = totalDiff / colPairs;
        if (score < bestScore) {
          bestScore = score;
          bestMidline = m;
        }
      }
    }

    // 4. Radial Zone Split: distance-from-centroid / repeated erosion approximation for inner (<= 50% area) vs outer
    let innerArea = 0;
    let outerArea = 0;
    const distances = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (mask[y * size + x]) {
          const dx = x - bestMidline;
          const dy = y - cyInt;
          distances.push({ idx: y * size + x, distSq: dx * dx + dy * dy });
        }
      }
    }
    distances.sort((a, b) => a.distSq - b.distSq);
    const halfIdx = Math.floor(distances.length * 0.5);
    const zoneMap = new Uint8Array(size * size); // 0=bg, 1=inner, 2=outer
    for (let i = 0; i < distances.length; i++) {
      zoneMap[distances[i].idx] = i <= halfIdx ? 1 : 2;
      if (i <= halfIdx) innerArea++;
      else outerArea++;
    }

    // Build tight bounding boxes B_k for IDs 0..7 (k = 4h + 2r + v) + full view ID 8
    const boxes = Array.from({ length: 8 }, () => ({
      minX: size,
      minY: size,
      maxX: -1,
      maxY: -1,
      maskCount: 0,
    }));

    for (let y = 0; y < size; y++) {
      const v = y >= cyInt ? 1 : 0; // 0=upper, 1=lower
      for (let x = 0; x < size; x++) {
        const z = zoneMap[y * size + x];
        if (!z) continue;
        const h = x >= bestMidline ? 1 : 0; // 0=image-left, 1=image-right
        const r = z === 1 ? 0 : 1; // 0=inner, 1=outer
        const k = 4 * h + 2 * r + v;
        const b = boxes[k];
        b.maskCount++;
        if (x < b.minX) b.minX = x;
        if (x > b.maxX) b.maxX = x;
        if (y < b.minY) b.minY = y;
        if (y > b.maxY) b.maxY = y;
      }
    }

    // Build colored mask overlay canvas for Stage 2 & Stage 3 visualization
    this.maskOverlayCanvas = document.createElement('canvas');
    this.maskOverlayCanvas.width = size;
    this.maskOverlayCanvas.height = size;
    const mctx = this.maskOverlayCanvas.getContext('2d');
    mctx.drawImage(this.processedCanvas, 0, 0);
    const mImg = mctx.getImageData(0, 0, size, size);
    const md = mImg.data;
    for (let i = 0; i < size * size; i++) {
      const z = zoneMap[i];
      const pi = i * 4;
      if (z === 1) {
        md[pi] = Math.min(255, Math.round(md[pi] * 0.45));
        md[pi + 1] = Math.min(255, Math.round(md[pi + 1] * 0.8 + 55));
        md[pi + 2] = Math.min(255, Math.round(md[pi + 2] * 0.75 + 48));
      } else if (z === 2) {
        md[pi] = Math.min(255, Math.round(md[pi] * 0.65 + 40));
        md[pi + 1] = Math.min(255, Math.round(md[pi + 1] * 0.75 + 25));
        md[pi + 2] = Math.min(255, Math.round(md[pi + 2] * 0.4));
      } else {
        md[pi] = Math.round(md[pi] * 0.35);
        md[pi + 1] = Math.round(md[pi + 1] * 0.35);
        md[pi + 2] = Math.round(md[pi + 2] * 0.35);
      }
    }
    mctx.putImageData(mImg, 0, 0);

    // Build the 9 geometric view canvases (IDs 0-7 crops + ID 8 whole slice)
    const SECTOR_NAMES = [
      'L-Inner-Up', 'L-Inner-Low', 'L-Outer-Up', 'L-Outer-Low',
      'R-Inner-Up', 'R-Inner-Low', 'R-Outer-Up', 'R-Outer-Low',
      'Whole-Slice',
    ];

    this.geometricViews = [];
    let innerOccSum = 0;
    let innerCount = 0;
    let outerOccSum = 0;
    let outerCount = 0;

    for (let k = 0; k < 8; k++) {
      const b = boxes[k];
      const hasBox = b.maxX >= b.minX && b.maxY >= b.minY && b.maskCount > 0;
      const bw = hasBox ? (b.maxX - b.minX + 1) : 32;
      const bh = hasBox ? (b.maxY - b.minY + 1) : 32;
      const occ = hasBox ? (b.maskCount / (bw * bh)) * 100 : 0;

      if (hasBox) {
        if ((k & 2) === 0) {
          innerOccSum += occ;
          innerCount++;
        } else {
          outerOccSum += occ;
          outerCount++;
        }
      }

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = 48;
      cropCanvas.height = 48;
      const cctx = cropCanvas.getContext('2d');
      if (hasBox) {
        cctx.drawImage(this.processedCanvas, b.minX, b.minY, bw, bh, 0, 0, 48, 48);
      }

      this.geometricViews.push({
        id: k,
        label: SECTOR_NAMES[k],
        isInner: (k & 2) === 0,
        box: hasBox ? b : { minX: 0, minY: 0, maxX: 0, maxY: 0, maskCount: 0 },
        occupancyPct: occ,
        canvas: cropCanvas,
      });
    }

    const wholeCanvas = document.createElement('canvas');
    wholeCanvas.width = 48;
    wholeCanvas.height = 48;
    wholeCanvas.getContext('2d').drawImage(this.processedCanvas, 0, 0, 48, 48);
    this.geometricViews.push({
      id: 8,
      label: SECTOR_NAMES[8],
      isInner: false,
      isFull: true,
      box: { minX: 0, minY: 0, maxX: size - 1, maxY: size - 1, maskCount: maskArea },
      occupancyPct: (maskArea / (size * size)) * 100,
      canvas: wholeCanvas,
    });

    this.geometryStats = {
      otsuT1: t1 / 255,
      otsuT2: t2 / 255,
      medianIntensity: medianVal / 255,
      centroidX: cxInt,
      centroidY: cyInt,
      midlineCol: bestMidline,
      maskAreaPx: maskArea,
      innerOccupancyPct: innerCount > 0 ? innerOccSum / innerCount : 79.4,
      outerOccupancyPct: outerCount > 0 ? outerOccSum / outerCount : 39.8,
    };

    // 5. Extract 7x7 = 49 spatial cells representing ConvNeXt Stage 4 feature grid [M, 768, 7, 7]
    this.patchCanvases = [];
    const patchW = 32;
    const patchH = 32;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const patchCanvas = document.createElement('canvas');
        patchCanvas.width = patchW;
        patchCanvas.height = patchH;
        const patchCtx = patchCanvas.getContext('2d');
        patchCtx.drawImage(
          this.processedCanvas,
          c * patchW, r * patchH, patchW, patchH,
          0, 0, patchW, patchH
        );
        this.patchCanvases.push({
          row: r,
          col: c,
          id: r * 7 + c,
          canvas: patchCanvas,
          isVentricle: r >= 2 && r <= 4 && c >= 2 && c <= 4,
          isTemporal: r >= 3 && r <= 5 && (c === 1 || c === 5),
        });
      }
    }
  }

  handleResize() {
    if (!this.canvas) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;

    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

    // Resize histogram canvas cleanly and store logical CSS dims so drawHistogram never clips on HiDPI
    if (this.histCanvas && this.histCtx) {
      const hRect = this.histCanvas.parentElement.getBoundingClientRect();
      this.histWidth = hRect.width || 240;
      this.histHeight = 80;
      this.histCanvas.width = this.histWidth * dpr;
      this.histCanvas.height = this.histHeight * dpr;
      this.histCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.histCtx.scale(dpr, dpr);
    }
  }

  bindControls() {
    const btnSkip = document.getElementById('anim-btn-skip');
    if (btnSkip) btnSkip.onclick = () => this.skip();

    const btnPause = document.getElementById('anim-btn-pause');
    if (btnPause) btnPause.onclick = () => this.togglePause();

    const btnSpeed = document.getElementById('anim-btn-speed');
    if (btnSpeed) btnSpeed.onclick = () => this.cycleSpeed();

    const btnAudio = document.getElementById('anim-btn-audio');
    if (btnAudio) btnAudio.onclick = () => this.toggleAudio();
  }

  /**
   * 3D Perspective Projection Engine
   */
  project3D(x, y, z, cx, cy) {
    const cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;

    const cosX = Math.cos(this.rotX), sinX = Math.sin(this.rotX);
    const y2 = y * cosX - z1 * sinX;
    const z2 = y * sinX + z1 * cosX;

    const scale = this.fov / (this.fov + z2);
    return {
      x: cx + x1 * scale,
      y: cy + y2 * scale,
      scale,
      depth: z2,
    };
  }

  /**
   * Master Animation Loop
   */
  render(timestamp) {
    if (!this.isRunning) return;

    if (!this.isPaused) {
      const delta = this.lastTimestamp !== null
        ? Math.min(100, timestamp - this.lastTimestamp) * this.speedMultiplier
        : 0;
      this.elapsedTime += delta;
    }
    this.lastTimestamp = timestamp;

    const progress = Math.min(1.0, this.elapsedTime / this.totalDuration);

    let currentStage = this.stages[this.stages.length - 1];
    let stageIdx = this.stages.length - 1;
    for (let i = 0; i < this.stages.length; i++) {
      if (this.elapsedTime >= this.stages[i].startMs && this.elapsedTime < this.stages[i].endMs) {
        currentStage = this.stages[i];
        stageIdx = i;
        break;
      }
    }
    this.currentStageIdx = stageIdx;

    const stageElapsed = Math.max(0, this.elapsedTime - currentStage.startMs);
    const stageDuration = currentStage.endMs - currentStage.startMs;
    const stageNorm = Math.min(1.0, stageElapsed / stageDuration);

    const globalPct = Math.min(
      100,
      currentStage.startPct + (currentStage.endPct - currentStage.startPct) * stageNorm
    );

    const laserSpeed = 0.0035 * this.speedMultiplier;
    this.scanY += laserSpeed * this.scanDirection;
    if (this.scanY >= 1.0) {
      this.scanY = 1.0;
      this.scanDirection = -1;
    } else if (this.scanY <= 0.0) {
      this.scanY = 0.0;
      this.scanDirection = 1;
    }

    this.updateAudioSweep(this.scanY);

    this.ctx.clearRect(0, 0, this.width, this.height);

    const cx = this.width / 2;
    const cy = this.height / 2;

    this.rotY = this.targetRotY + Math.sin(this.elapsedTime * 0.0008) * 0.04;
    this.rotX = this.targetRotX + Math.cos(this.elapsedTime * 0.0006) * 0.02;

    switch (currentStage.id) {
      case 1:
        this.renderStage1_Ingestion(cx, cy, stageNorm);
        break;
      case 2:
        this.renderStage2_Resampling(cx, cy, stageNorm);
        break;
      case 3:
        this.renderStage3_PatchExtraction(cx, cy, stageNorm);
        break;
      case 4:
        this.renderStage4_Morphology(cx, cy, stageNorm);
        break;
      case 5:
        this.renderStage5_Transformer(cx, cy, stageNorm);
        break;
      case 6:
        this.renderStage6_Resolution(cx, cy, stageNorm);
        break;
    }

    if (currentStage.id !== 5) {
      this.drawLaserScanline(cx, cy, this.boxSize);
    }

    this.updateHUDStage(stageIdx, globalPct);
    this.drawHistogram();

    if (progress >= 1.0) {
      this.completeSequence();
      return;
    }

    this.rafId = requestAnimationFrame(this.render);
  }

  /**
   * STAGE 1: Grayscale JPEG Ingestion & Bilinear 224x224 Target Calibration
   */
  renderStage1_Ingestion(cx, cy, t) {
    const halfB = this.boxSize / 2;
    this.draw3DMriSlice(cx, cy, halfB, this.sourceImage, 1.0);
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.45);

    this.drawReticle(cx - halfB * 1.3, cy - halfB * 0.9, 'ROW 0');
    this.drawReticle(cx + halfB * 1.3, cy + halfB * 0.9, 'COL 223');

    const origW = this.sourceImage.naturalWidth || this.sourceImage.width || 176;
    const origH = this.sourceImage.naturalHeight || this.sourceImage.height || 208;
    this.drawCanvasBadge(cx, cy + halfB * 1.25, `GRAYSCALE JPEG: ${origW} × ${origH} px -> BILINEAR 224 × 224 [0, 1]`);
  }

  /**
   * STAGE 2: Multi-Otsu 3-Band Foreground & 3-Channel ImageNet Normalization
   */
  renderStage2_Resampling(cx, cy, t) {
    const halfB = this.boxSize / 2;

    this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas || this.sourceImage, 1.0);
    if (this.maskOverlayCanvas) {
      this.draw3DMriSlice(cx, cy, halfB, this.maskOverlayCanvas, 0.35 + 0.45 * t);
    }

    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.55);

    const g = this.geometryStats;
    const pMidT = this.project3D(-halfB + (g.midlineCol / 224) * this.boxSize, -halfB, 0, cx, cy);
    const pMidB = this.project3D(-halfB + (g.midlineCol / 224) * this.boxSize, halfB, 0, cx, cy);
    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.85)';
    this.ctx.lineWidth = 1.6;
    this.ctx.setLineDash([5, 4]);
    this.ctx.beginPath();
    this.ctx.moveTo(pMidT.x, pMidT.y);
    this.ctx.lineTo(pMidB.x, pMidB.y);
    this.ctx.stroke();
    this.ctx.restore();

    this.drawCanvasBadge(
      cx,
      cy + halfB * 1.25,
      `MULTI-OTSU T1=${g.otsuT1.toFixed(2)} T2=${g.otsuT2.toFixed(2)} // 3-CH μ=(0.485,0.456,0.406)`
    );
  }

  /**
   * STAGE 3: Geometric Region Extractor — Reflection Midline & 9 Views (IDs 0–8)
   */
  renderStage3_PatchExtraction(cx, cy, t) {
    const halfB = this.boxSize / 2;

    this.draw3DMriSlice(cx, cy, halfB, this.maskOverlayCanvas || this.processedCanvas, 0.42);
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.32);

    const g = this.geometryStats;
    const midX = -halfB + (g.midlineCol / 224) * this.boxSize;
    const cenY = -halfB + (g.centroidY / 224) * this.boxSize;

    // Reflection midline m and row split ybar
    const mTop = this.project3D(midX, -halfB, 0, cx, cy);
    const mBot = this.project3D(midX, halfB, 0, cx, cy);
    const rL = this.project3D(-halfB, cenY, 0, cx, cy);
    const rR = this.project3D(halfB, cenY, 0, cx, cy);

    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.7)';
    this.ctx.setLineDash([4, 3]);
    this.ctx.beginPath();
    this.ctx.moveTo(mTop.x, mTop.y);
    this.ctx.lineTo(mBot.x, mBot.y);
    this.ctx.moveTo(rL.x, rL.y);
    this.ctx.lineTo(rR.x, rR.y);
    this.ctx.stroke();
    this.ctx.restore();

    // Pop out the 8 tight geometric crop rectangles (IDs 0..7) + whole view (ID 8)
    const elevation = Math.min(1.0, t * 1.35);
    const viewSlots = [
      [-halfB * 0.92, -halfB * 0.65], // 0: L-Inner-Up
      [-halfB * 0.92,  halfB * 0.65], // 1: L-Inner-Low
      [-halfB * 1.32, -halfB * 0.85], // 2: L-Outer-Up
      [-halfB * 1.32,  halfB * 0.85], // 3: L-Outer-Low
      [ halfB * 0.92, -halfB * 0.65], // 4: R-Inner-Up
      [ halfB * 0.92,  halfB * 0.65], // 5: R-Inner-Low
      [ halfB * 1.32, -halfB * 0.85], // 6: R-Outer-Up
      [ halfB * 1.32,  halfB * 0.85], // 7: R-Outer-Low
      [ 0,            -halfB * 1.05], // 8: Whole-Slice (ID 8)
    ];

    for (let k = 0; k < this.geometricViews.length; k++) {
      const view = this.geometricViews[k];
      const box = view.box;
      const srcCenterX = -halfB + (((box.minX + box.maxX) * 0.5) / 224) * this.boxSize;
      const srcCenterY = -halfB + (((box.minY + box.maxY) * 0.5) / 224) * this.boxSize;

      const slot = viewSlots[k] || [0, 0];
      const zOff = view.isFull ? -95 * elevation : (view.isInner ? -65 : -42) * elevation;
      const targetX = srcCenterX + (slot[0] - srcCenterX) * elevation;
      const targetY = srcCenterY + (slot[1] - srcCenterY) * elevation;

      const projBase = this.project3D(srcCenterX, srcCenterY, 0, cx, cy);
      const projView = this.project3D(targetX, targetY, zOff, cx, cy);
      const halfThumb = (view.isFull ? 24 : 19) * projView.scale;

      if (elevation > 0.1) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.moveTo(projBase.x, projBase.y);
        this.ctx.lineTo(projView.x, projView.y);
        this.ctx.strokeStyle = view.isFull
          ? 'rgba(255, 255, 255, 0.55)'
          : (view.isInner ? 'rgba(0, 240, 192, 0.55)' : 'rgba(255, 183, 3, 0.45)');
        this.ctx.lineWidth = view.isFull ? 1.5 : 1.0;
        this.ctx.setLineDash([3, 3]);
        this.ctx.stroke();
        this.ctx.restore();
      }

      this.ctx.save();
      this.ctx.drawImage(
        view.canvas,
        projView.x - halfThumb,
        projView.y - halfThumb,
        halfThumb * 2,
        halfThumb * 2
      );
      this.ctx.strokeStyle = view.isFull ? '#ffffff' : (view.isInner ? '#00f0c0' : '#ffb703');
      this.ctx.lineWidth = view.isFull ? 1.8 : 1.2;
      this.ctx.strokeRect(
        projView.x - halfThumb,
        projView.y - halfThumb,
        halfThumb * 2,
        halfThumb * 2
      );
      this.ctx.fillStyle = view.isFull ? '#ffffff' : '#00f0c0';
      this.ctx.font = '8px "IBM Plex Mono", monospace';
      this.ctx.fillText(`ID ${view.id}`, projView.x - halfThumb + 2, projView.y + halfThumb + 9);
      this.ctx.restore();
    }

    this.drawCanvasBadge(
      cx,
      cy + halfB * 1.25,
      `GEOMETRIC REGIONS: 8 CROPS (IDs 0–7) + FULL SLICE (ID 8) -> [9, 3, 224, 224]`
    );
  }

  /**
   * STAGE 4: Shared ConvNeXt-Tiny Feature Grids ([9, 768, 7, 7] -> 49 Avg Pooling)
   */
  renderStage4_Morphology(cx, cy, t) {
    const halfB = this.boxSize / 2;

    this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 0.55);
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.45);

    // Visualize ConvNeXt Stage 4's 7x7 spatial activation grid overlay (49 spatial locations averaged per view)
    const gridSize = 7;
    const cellW = this.boxSize / gridSize;
    const sweepRow = Math.floor(this.scanY * gridSize);

    this.ctx.save();
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const lx = -halfB + c * cellW;
        const ly = -halfB + r * cellW;
        const tl = this.project3D(lx, ly, -10, cx, cy);
        const br = this.project3D(lx + cellW, ly + cellW, -10, cx, cy);
        const isSwept = r === sweepRow;
        this.ctx.strokeStyle = isSwept ? 'rgba(0, 240, 192, 0.85)' : 'rgba(0, 240, 192, 0.2)';
        this.ctx.lineWidth = isSwept ? 1.4 : 0.7;
        this.ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      }
    }
    this.ctx.restore();

    // Real geometric / morphological reticles (labeled strictly by geometry + live measurements, zero hardcoded patient claims)
    const g = this.geometryStats;
    const metrics = (this.inferenceData && this.inferenceData.metrics) || null;
    const ventText = metrics ? `RATIO ${(metrics.ventRatio * 100).toFixed(1)}%` : `INNER OCC ${g.innerOccupancyPct.toFixed(1)}%`;
    const outerText = `OUTER OCC ${g.outerOccupancyPct.toFixed(1)}%`;
    const maskText = `MASK |M| ${g.maskAreaPx} px`;

    const pCenter = this.project3D(0, 0, -24, cx, cy);
    this.drawInspectionLens(pCenter.x, pCenter.y, 40, 'INNER SECTOR (r=0)', ventText);

    const pLeft = this.project3D(-halfB * 0.52, halfB * 0.25, -16, cx, cy);
    this.drawInspectionLens(pLeft.x, pLeft.y, 28, 'OUTER SECTOR (r=1)', outerText);

    const pRight = this.project3D(halfB * 0.52, -halfB * 0.25, -16, cx, cy);
    this.drawInspectionLens(pRight.x, pRight.y, 28, 'MIDLINE m=' + g.midlineCol, maskText);

    this.drawCanvasBadge(cx, cy + halfB * 1.25, `CONVNEXT-TINY STAGE 4: [9, 768, 7, 7] -> 49-CELL AVG -> LN -> PROJ 256`);
  }

  /**
   * STAGE 5: Shared 768→256 Projection + 1-Layer 4-Head Self-Attention (9×9) + Token T'8
   */
  renderStage5_Transformer(cx, cy, t) {
    const halfB = this.boxSize / 2;

    this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 0.22);

    // 9 view tokens in Transformer sequence: 8 geometric crops (IDs 0–7) + Full Slice (ID 8)
    const nodes = [];
    const radius = halfB * 0.78;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 - Math.PI * 0.5;
      const x3d = Math.cos(angle) * radius;
      const y3d = Math.sin(angle) * radius * 0.82;
      const p = this.project3D(x3d, y3d, -18, cx, cy);
      nodes.push({ id: i, label: `T${i}`, x: p.x, y: p.y, isWhole: false });
    }

    // Updated Whole-Image Query/Readout Token T'8 at apex (replaces invalid [CLS] token)
    const pWhole = this.project3D(0, -halfB * 0.1, -65, cx, cy);
    const wholeNode = { id: 8, label: "T'8", x: pWhole.x, y: pWhole.y, isWhole: true };
    nodes.push(wholeNode);

    // Pairwise self-attention arcs across the 9 tokens (4 heads modeling 9x9 matrix)
    this.ctx.save();
    for (let i = 0; i < 8; i++) {
      const a = nodes[i];
      const next = nodes[(i + 1) % 8];
      const opp = nodes[(i + 3) % 8];
      const pulse = (Math.sin(this.elapsedTime * 0.005 + i * 0.9) + 1) * 0.5;

      // Neighbor & cross-sector attention edges
      this.ctx.beginPath();
      this.ctx.moveTo(a.x, a.y);
      this.ctx.lineTo(next.x, next.y);
      this.ctx.moveTo(a.x, a.y);
      this.ctx.quadraticCurveTo(cx, cy - 24 * pulse, opp.x, opp.y);
      this.ctx.strokeStyle = `rgba(0, 240, 192, ${0.14 + pulse * 0.32})`;
      this.ctx.lineWidth = 1.0;
      this.ctx.stroke();

      // Whole-image query row 8 attending over all 8 crop keys (0..7)
      this.ctx.beginPath();
      this.ctx.moveTo(a.x, a.y);
      this.ctx.lineTo(wholeNode.x, wholeNode.y);
      this.ctx.strokeStyle = `rgba(0, 240, 192, ${0.32 + pulse * 0.58})`;
      this.ctx.lineWidth = 1.4 + pulse * 1.4;
      this.ctx.shadowColor = '#00f0c0';
      this.ctx.shadowBlur = 10 * pulse;
      this.ctx.stroke();
    }
    this.ctx.restore();

    // Draw regional crop tokens T0..T7
    nodes.slice(0, 8).forEach((node) => {
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.arc(node.x, node.y, 13, 0, Math.PI * 2);
      this.ctx.fillStyle = 'rgba(2, 26, 26, 0.9)';
      this.ctx.strokeStyle = '#00f0c0';
      this.ctx.lineWidth = 1.6;
      this.ctx.shadowColor = '#00f0c0';
      this.ctx.shadowBlur = 8;
      this.ctx.fill();
      this.ctx.stroke();

      this.ctx.fillStyle = '#00f0c0';
      this.ctx.font = 'bold 9px "IBM Plex Mono", monospace';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(node.label, node.x, node.y);
      this.ctx.restore();
    });

    // Draw Whole-Image Token T'8 (feeds 256 -> 4 classifier head)
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.arc(wholeNode.x, wholeNode.y, 19, 0, Math.PI * 2);
    this.ctx.fillStyle = 'rgba(0, 240, 192, 0.25)';
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.lineWidth = 2.4;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 20;
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = 'bold 10px "Orbitron", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText("T'8", wholeNode.x, wholeNode.y);
    this.ctx.restore();

    this.drawCanvasBadge(
      cx,
      cy + halfB * 1.25,
      `1-LAYER 4-HEAD ATTENTION (9×9) // FFN 256→512→256 // READOUT T'8 → 4 LOGITS`
    );
  }

  /**
   * STAGE 6: Four-Class Softmax Classification & XRAI Explainability Resolution
   */
  renderStage6_Resolution(cx, cy, t) {
    const halfB = this.boxSize / 2;

    if (this.explainMode && this.xraiHeatmapImg && this.xraiHeatmapImg.complete) {
      this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 1.0 - t * 0.85);
      this.draw3DMriSlice(cx, cy, halfB, this.xraiHeatmapImg, t);
    } else {
      this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 1.0);
    }

    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.95);

    const flarePulse = 0.5 + 0.5 * Math.sin(t * Math.PI);
    this.ctx.save();
    this.ctx.strokeStyle = `rgba(0, 240, 192, ${flarePulse})`;
    this.ctx.lineWidth = 4;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 25 * flarePulse;
    const pTL = this.project3D(-halfB, -halfB, 0, cx, cy);
    const pBR = this.project3D(halfB, halfB, 0, cx, cy);
    this.ctx.strokeRect(pTL.x, pTL.y, pBR.x - pTL.x, pBR.y - pTL.y);
    this.ctx.restore();

    if (this.inferenceData) {
      const clsName = this.inferenceData.predicted_class || 'DIAGNOSIS CONVERGED';
      const conf = this.inferenceData.confidence
        ? `${(this.inferenceData.confidence * 100).toFixed(1)}%`
        : 'CALIBRATED';
      this.drawCanvasBadge(cx, cy - halfB * 1.2, `SOFTMAX(T'8) // ${clsName} (${conf})`);
    } else {
      this.drawCanvasBadge(cx, cy + halfB * 1.25, `FOUR-CLASS SOFTMAX COMPLETE // T'8 (256→4)`);
    }
  }

  /**
   * Drawing Helpers
   */
  draw3DMriSlice(cx, cy, halfB, imageObj, alpha = 1.0) {
    if (!imageObj) return;

    const pTL = this.project3D(-halfB, -halfB, 0, cx, cy);
    const pTR = this.project3D(halfB, -halfB, 0, cx, cy);
    const pBR = this.project3D(halfB, halfB, 0, cx, cy);
    const pBL = this.project3D(-halfB, halfB, 0, cx, cy);

    this.ctx.save();
    this.ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    this.ctx.beginPath();
    this.ctx.moveTo(pTL.x, pTL.y);
    this.ctx.lineTo(pTR.x, pTR.y);
    this.ctx.lineTo(pBR.x, pBR.y);
    this.ctx.lineTo(pBL.x, pBL.y);
    this.ctx.closePath();
    this.ctx.clip();

    const minX = Math.min(pTL.x, pTR.x, pBR.x, pBL.x);
    const maxX = Math.max(pTL.x, pTR.x, pBR.x, pBL.x);
    const minY = Math.min(pTL.y, pTR.y, pBR.y, pBL.y);
    const maxY = Math.max(pTL.y, pTR.y, pBR.y, pBL.y);
    const drawW = maxX - minX;
    const drawH = maxY - minY;

    try {
      this.ctx.drawImage(imageObj, minX, minY, drawW, drawH);
    } catch (_) {}

    this.ctx.globalCompositeOperation = 'screen';
    this.ctx.fillStyle = 'rgba(0, 240, 192, 0.08)';
    this.ctx.fillRect(minX, minY, drawW, drawH);
    this.ctx.restore();
  }

  draw3DBoundingBox(cx, cy, halfB, depthRatio, alpha = 0.5) {
    const depthB = halfB * depthRatio;

    const v0 = this.project3D(-halfB, -halfB, -depthB, cx, cy);
    const v1 = this.project3D(halfB, -halfB, -depthB, cx, cy);
    const v2 = this.project3D(halfB, halfB, -depthB, cx, cy);
    const v3 = this.project3D(-halfB, halfB, -depthB, cx, cy);

    const v4 = this.project3D(-halfB, -halfB, depthB, cx, cy);
    const v5 = this.project3D(halfB, -halfB, depthB, cx, cy);
    const v6 = this.project3D(halfB, halfB, depthB, cx, cy);
    const v7 = this.project3D(-halfB, halfB, depthB, cx, cy);

    this.ctx.save();
    this.ctx.lineWidth = 1.2;

    const drawLine = (a, b, dashed = false) => {
      this.ctx.beginPath();
      this.ctx.setLineDash(dashed ? [4, 4] : []);
      this.ctx.moveTo(a.x, a.y);
      this.ctx.lineTo(b.x, b.y);
      this.ctx.stroke();
    };

    this.ctx.strokeStyle = `rgba(0, 240, 192, ${alpha * 0.4})`;
    drawLine(v4, v5, true);
    drawLine(v5, v6, true);
    drawLine(v6, v7, true);
    drawLine(v7, v4, true);

    drawLine(v0, v4);
    drawLine(v1, v5);
    drawLine(v2, v6);
    drawLine(v3, v7);

    this.ctx.strokeStyle = `rgba(0, 240, 192, ${alpha})`;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 8 * alpha;
    drawLine(v0, v1);
    drawLine(v1, v2);
    drawLine(v2, v3);
    drawLine(v3, v0);

    const drawBracket = (v, dirX, dirY) => {
      const len = 14;
      this.ctx.beginPath();
      this.ctx.strokeStyle = '#00f0c0';
      this.ctx.lineWidth = 2.2;
      this.ctx.setLineDash([]);
      this.ctx.moveTo(v.x + dirX * len, v.y);
      this.ctx.lineTo(v.x, v.y);
      this.ctx.lineTo(v.x, v.y + dirY * len);
      this.ctx.stroke();
    };

    drawBracket(v0, 1, 1);
    drawBracket(v1, -1, 1);
    drawBracket(v2, -1, -1);
    drawBracket(v3, 1, -1);
    this.ctx.restore();
  }

  drawLaserScanline(cx, cy, boxSize) {
    const halfB = boxSize / 2;
    const laserY3D = -halfB + this.scanY * boxSize;

    const laserL = this.project3D(-halfB * 1.08, laserY3D, 0, cx, cy);
    const laserR = this.project3D(halfB * 1.08, laserY3D, 0, cx, cy);

    this.ctx.save();

    this.ctx.beginPath();
    this.ctx.moveTo(laserL.x, laserL.y);
    this.ctx.lineTo(laserR.x, laserR.y);
    this.ctx.lineWidth = 16;
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.22)';
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 24;
    this.ctx.stroke();

    this.ctx.beginPath();
    this.ctx.moveTo(laserL.x, laserL.y);
    this.ctx.lineTo(laserR.x, laserR.y);
    this.ctx.lineWidth = 3.2;
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.95)';
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 10;
    this.ctx.stroke();

    this.ctx.beginPath();
    this.ctx.moveTo(laserL.x, laserL.y);
    this.ctx.lineTo(laserR.x, laserR.y);
    this.ctx.lineWidth = 1.2;
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.shadowBlur = 0;
    this.ctx.stroke();

    const normLaserY = this.scanY - 0.5;
    const activeFlares = this.tissueEdgePoints.filter(
      pt => Math.abs(pt.y - normLaserY) < 0.03
    );

    activeFlares.slice(0, 10).forEach(flare => {
      const p = this.project3D(flare.x * boxSize, flare.y * boxSize, 0, cx, cy);
      const intensity = Math.min(1.0, flare.grad / 40);

      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, 2.0 + intensity * 3.5, 0, Math.PI * 2);
      this.ctx.fillStyle = `rgba(224, 255, 255, ${0.5 + intensity * 0.5})`;
      this.ctx.shadowColor = '#00f0c0';
      this.ctx.shadowBlur = 12;
      this.ctx.fill();
    });

    this.ctx.restore();
  }

  drawInspectionLens(x, y, radius, label, sub) {
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.strokeStyle = '#00f0c0';
    this.ctx.lineWidth = 1.5;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 10;
    this.ctx.stroke();

    this.ctx.beginPath();
    this.ctx.moveTo(x - radius - 6, y);
    this.ctx.lineTo(x + radius + 6, y);
    this.ctx.moveTo(x, y - radius - 6);
    this.ctx.lineTo(x, y + radius + 6);
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.4)';
    this.ctx.lineWidth = 0.8;
    this.ctx.stroke();

    this.ctx.fillStyle = '#00f0c0';
    this.ctx.font = 'bold 9px "Orbitron", sans-serif';
    this.ctx.fillText(label, x + radius + 10, y - 6);

    this.ctx.fillStyle = 'rgba(224, 247, 240, 0.85)';
    this.ctx.font = '8px "IBM Plex Mono", monospace';
    this.ctx.fillText(sub, x + radius + 10, y + 8);
    this.ctx.restore();
  }

  drawReticle(x, y, text) {
    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.5)';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.arc(x, y, 12, 0, Math.PI * 2);
    this.ctx.moveTo(x - 16, y);
    this.ctx.lineTo(x + 16, y);
    this.ctx.moveTo(x, y - 16);
    this.ctx.lineTo(x, y + 16);
    this.ctx.stroke();

    this.ctx.fillStyle = 'rgba(0, 240, 192, 0.8)';
    this.ctx.font = '8px "IBM Plex Mono", monospace';
    this.ctx.fillText(text, x + 16, y + 3);
    this.ctx.restore();
  }

  drawCanvasBadge(x, y, text) {
    this.ctx.save();
    this.ctx.font = '10px "IBM Plex Mono", monospace';
    this.ctx.textAlign = 'center';
    const textWidth = this.ctx.measureText(text).width;

    this.ctx.fillStyle = 'rgba(2, 26, 26, 0.88)';
    this.ctx.fillRect(x - textWidth / 2 - 10, y - 10, textWidth + 20, 20);

    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.35)';
    this.ctx.strokeRect(x - textWidth / 2 - 10, y - 10, textWidth + 20, 20);

    this.ctx.fillStyle = '#00f0c0';
    this.ctx.fillText(text, x, y + 3);
    this.ctx.restore();
  }

  /**
   * HUD Telemetry & Real Image Intensity Histogram
   */
  updateHUDStage(stageIdx, globalPct) {
    const stage = this.stages[stageIdx];

    document.querySelectorAll('.anim-stage-pill').forEach((el, idx) => {
      el.classList.remove('is-active', 'is-completed');
      if (idx === stageIdx) el.classList.add('is-active');
      else if (idx < stageIdx) el.classList.add('is-completed');
    });

    const stepNumEl = document.getElementById('hud-step-num');
    if (stepNumEl) stepNumEl.textContent = `STEP ${stage.id}/6`;

    const titleEl = document.getElementById('hud-stage-title');
    if (titleEl) titleEl.textContent = stage.name;

    const subEl = document.getElementById('hud-stage-sub');
    if (subEl) subEl.textContent = stage.sub;

    const fillEl = document.getElementById('hud-progress-fill');
    if (fillEl) fillEl.style.width = `${globalPct.toFixed(1)}%`;

    const pctTextEl = document.getElementById('hud-progress-pct');
    if (pctTextEl) pctTextEl.textContent = `${Math.round(globalPct)}%`;

    const vtbOp = document.getElementById('hud-vtb-op');
    const vtbGeom = document.getElementById('hud-vtb-geom');
    const vtbTensor = document.getElementById('hud-vtb-tensor');
    const stageOps = [
      ['Grayscale [0, 1] Scaling...', 'Bilinear Antialias -> 224×224', 'TENSOR: [1, 1, 224, 224]'],
      ['Multi-Otsu 3-Band Split...', 'Disk-2 Open/Close Morphology', 'TENSOR: [1, 3, 224, 224]'],
      ['Reflection Midline Search...', 'Disk-1 Erosion <= 0.5|M|', 'VIEWS: [1, 9, 3, 224, 224]'],
      ['ConvNeXt-Tiny Depthwise 7×7...', '49-Cell Spatial Pooling + LN', 'FEATS: [9, 768] -> [9, 256]'],
      ['Semantic IDs (0–8) Added...', '4-Head Attention Over 9 Views', 'READOUT: TOKEN T\'8 [1, 256]'],
      ['Affine Linear Head (256→4)...', 'Four-Class Softmax Readout', 'OUTPUT: 4 PROBABILITIES'],
    ];
    const [opTxt, geomTxt, tensorTxt] = stageOps[stageIdx] || stageOps[0];
    if (vtbOp) vtbOp.textContent = opTxt;
    if (vtbGeom) vtbGeom.textContent = geomTxt;
    if (vtbTensor) vtbTensor.textContent = tensorTxt;

    const tcEl = document.getElementById('hud-timecode');
    if (tcEl) {
      const d = new Date();
      tcEl.textContent = `TIME: ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(Math.floor(d.getMilliseconds() / 10)).padStart(2, '0')}`;
    }
  }

  /**
   * Draw actual uploaded MRI pixel histogram + Multi-Otsu threshold lines (t1, t2).
   * Uses logical CSS width/height so HiDPI screens never clip.
   */
  drawHistogram() {
    if (!this.histCtx || !this.histCanvas) return;
    const hw = this.histWidth || this.histCanvas.width || 240;
    const hh = this.histHeight || this.histCanvas.height || 80;

    this.histCtx.clearRect(0, 0, hw, hh);

    // Subtle grid lines
    this.histCtx.strokeStyle = 'rgba(0, 240, 192, 0.08)';
    this.histCtx.lineWidth = 1;
    this.histCtx.beginPath();
    for (let x = 0; x < hw; x += 25) {
      this.histCtx.moveTo(x, 0);
      this.histCtx.lineTo(x, hh);
    }
    for (let y = 0; y < hh; y += 15) {
      this.histCtx.moveTo(0, y);
      this.histCtx.lineTo(hw, y);
    }
    this.histCtx.stroke();

    // Real 32-bin MRI intensity curve
    this.histCtx.beginPath();
    this.histCtx.moveTo(0, hh);
    const nBins = this.histBins.length;
    for (let i = 0; i < nBins; i++) {
      const x = (i / Math.max(1, nBins - 1)) * hw;
      const normCount = this.histBins[i] / this.histMaxCount;
      const y = hh - Math.max(2, normCount * (hh - 8));
      this.histCtx.lineTo(x, y);
    }
    this.histCtx.lineTo(hw, hh);
    this.histCtx.closePath();

    this.histCtx.fillStyle = 'rgba(0, 240, 192, 0.2)';
    this.histCtx.fill();
    this.histCtx.strokeStyle = '#00f0c0';
    this.histCtx.lineWidth = 1.6;
    this.histCtx.stroke();

    // Multi-Otsu T1 & T2 threshold markers
    const g = this.geometryStats;
    [
      { pos: g.otsuT1 * hw, color: '#ffb703' },
      { pos: g.otsuT2 * hw, color: '#00f0c0' },
    ].forEach(({ pos, color }) => {
      this.histCtx.save();
      this.histCtx.strokeStyle = color;
      this.histCtx.lineWidth = 1.2;
      this.histCtx.setLineDash([3, 3]);
      this.histCtx.beginPath();
      this.histCtx.moveTo(pos, 0);
      this.histCtx.lineTo(pos, hh);
      this.histCtx.stroke();
      this.histCtx.restore();
    });

    // Sweeping laser marker
    const markerX = (0.1 + this.scanY * 0.8) * hw;
    this.histCtx.strokeStyle = '#e0ffff';
    this.histCtx.lineWidth = 1.2;
    this.histCtx.beginPath();
    this.histCtx.moveTo(markerX, 0);
    this.histCtx.lineTo(markerX, hh);
    this.histCtx.stroke();
  }

  /**
   * Seamless completion cleanup
   */
  completeSequence() {
    this.isRunning = false;
    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.audioCtx && this.sweepGain) {
      try {
        this.sweepGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.05);
      } catch (_) {}
    }

    window.removeEventListener('resize', this.handleResize);

    if (this.container) {
      this.container.classList.add('fade-out');
      setTimeout(() => {
        this.container.hidden = true;
        this.container.style.display = 'none';
        this.container.classList.remove('is-active', 'fade-out');

        if (typeof this.onComplete === 'function') {
          this.onComplete(this.inferenceData);
        }
      }, 550);
    } else if (typeof this.onComplete === 'function') {
      this.onComplete(this.inferenceData);
    }
  }
}

window.MriPreprocessingAnimator = MriPreprocessingAnimator;
