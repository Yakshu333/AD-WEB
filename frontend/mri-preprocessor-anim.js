/**
 * ═══════════════════════════════════════════════════════════════════
 * REAL-TIME MRI PROCESSING ANIMATION ENGINE (ConvNeXt-Tiny + Regional Transformer V3)
 *
 * Illustrative 8-Stage architecture visualization (~5.6s continuous flow):
 *  - Stage 1 (upload):         MRI Image Upload -> "MRI image received successfully."
 *  - Stage 2 (preprocessing):  Grayscale [0,1], 224x224 resize, 3-ch & ImageNet norm -> "Preprocessing MRI image..."
 *  - Stage 3 (crops):          Crop 0..7 + Full MRI View 8 (geometric regions) -> "Extracting 8 regional views + 1 global view."
 *  - Stage 4 (convnext):       1 Shared ConvNeXt-Tiny Encoder (Stem..Stage 4 -> GAP 768-d) -> "Extracting deep MRI features using ConvNeXt-Tiny."
 *  - Stage 5 (projection):     Shared 768->256 projection + Region Embeddings -> 9 Tokens -> "Converting regional features into Transformer tokens."
 *  - Stage 6 (transformer):    1-Layer 4-Head Attention (Q/K/V, FFN 256->1024->256, Residual+LN, T8') -> "Analyzing relationships between regional MRI features."
 *  - Stage 7 (classification): Dropout 0.1 -> Linear(256->4) -> Logits -> Softmax -> "Generating final classification."
 *  - Stage 8 (complete):       Success indicator + XRAI overlay transition -> "Analysis pipeline complete."
 * ═══════════════════════════════════════════════════════════════════
 */

class MriPreprocessingAnimator {
  constructor(options = {}) {
    this.container = options.container || document.getElementById('preprocessing-overlay');
    this.canvas = options.canvas || document.getElementById('mri-anim-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    this.histCanvas = options.histCanvas || document.getElementById('hud-hist-canvas');
    this.histCtx = this.histCanvas ? this.histCanvas.getContext('2d') : null;

    this.onComplete = options.onComplete || null;
    this.onError = options.onError || null;

    // Runtime state
    this.isRunning = false;
    this.isPaused = false;
    this.speedMultiplier = 1.0;
    this.isAudioEnabled = false;
    this.explainMode = false;

    // 5.6 seconds total (~4-6s requirement, non-blocking & skippable)
    this.startTime = 0;
    this.elapsedTime = 0;
    this.lastTimestamp = null;
    this.totalDuration = 5600;
    this.currentStageIdx = 0;
    this.rafId = null;

    // Artifacts & Inference Data
    this.inferenceData = null;
    this.sourceImage = null;
    this.processedCanvas = null;
    this.patchCanvases = [];
    this.geometricViews = [];
    this.tissueEdgePoints = [];
    this.histBins = new Array(32).fill(0);
    this.histMaxCount = 1;
    this.medianIntensity = 0.45;
    this.geometryStats = {
      centroidX: 112,
      centroidY: 112,
      midlineCol: 112,
      maskAreaPx: 0,
    };

    // Perspective Camera
    this.rotX = -0.10;
    this.rotY = 0.14;
    this.targetRotX = -0.10;
    this.targetRotY = 0.14;
    this.fov = 720;
    this.boxSize = 240;

    // Scanline state
    this.scanY = 0.5;
    this.scanDirection = 1;

    // Optional Web Audio
    this.audioCtx = null;
    this.sweepGain = null;
    this.sweepOsc = null;

    // ConvNeXt-Tiny exact documented stage specs
    this.convStages = [
      { id: 'stem', label: 'Stem', map: '56 × 56 × 96' },
      { id: 's1', label: 'Stage 1', map: '56 × 56 × 96' },
      { id: 's2', label: 'Stage 2', map: '28 × 28 × 192' },
      { id: 's3', label: 'Stage 3', map: '14 × 14 × 384' },
      { id: 's4', label: 'Stage 4', map: '7 × 7 × 768' },
      { id: 'gap', label: 'Global Avg Pool', map: '768 features' },
    ];

    // 8 Stages aligned strictly with ConvNeXt-Tiny + Regional Transformer V3
    this.stages = [
      {
        id: 1,
        key: 'upload',
        name: 'Stage 1 · MRI Image Upload',
        sub: 'MRI image received successfully.',
        startMs: 0,
        endMs: 650,
        startPct: 0,
        endPct: 12,
      },
      {
        id: 2,
        key: 'preprocessing',
        name: 'Stage 2 · Image Preprocessing',
        sub: 'Preprocessing MRI image...',
        startMs: 650,
        endMs: 1300,
        startPct: 12,
        endPct: 24,
      },
      {
        id: 3,
        key: 'crops',
        name: 'Stage 3 · Regional Crop Extraction (9 Views)',
        sub: 'Extracting 8 regional views + 1 global view.',
        startMs: 1300,
        endMs: 2100,
        startPct: 24,
        endPct: 40,
      },
      {
        id: 4,
        key: 'convnext',
        name: 'Stage 4 · Shared ConvNeXt-Tiny Feature Extraction',
        sub: 'Extracting deep MRI features using ConvNeXt-Tiny.',
        startMs: 2100,
        endMs: 3100,
        startPct: 40,
        endPct: 60,
      },
      {
        id: 5,
        key: 'projection',
        name: 'Stage 5 · Feature Projection & Region Embeddings',
        sub: 'Converting regional features into Transformer tokens.',
        startMs: 3100,
        endMs: 3850,
        startPct: 60,
        endPct: 73,
      },
      {
        id: 6,
        key: 'transformer',
        name: 'Stage 6 · Regional Transformer V3 (1 Layer · 4 Heads)',
        sub: 'Analyzing relationships between regional MRI features.',
        startMs: 3850,
        endMs: 4700,
        startPct: 73,
        endPct: 87,
      },
      {
        id: 7,
        key: 'classification',
        name: 'Stage 7 · Classification Head (T8′ → 4 Classes)',
        sub: 'Generating final classification.',
        startMs: 4700,
        endMs: 5300,
        startPct: 87,
        endPct: 96,
      },
      {
        id: 8,
        key: 'complete',
        name: 'Stage 8 · Processing Complete',
        sub: 'Processing complete — transitioning to prediction results.',
        startMs: 5300,
        endMs: 5600,
        startPct: 96,
        endPct: 100,
      },
    ];

    this.render = this.render.bind(this);
    this.handleResize = this.handleResize.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  start(imageSource, explain = false, inferenceData = null) {
    if (!this.canvas || !this.ctx) {
      if (typeof this.onError === 'function') this.onError(new Error('Canvas not initialized'));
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
    this.lastTimestamp = null;
    this.startTime = performance.now();
    this.currentStageIdx = 0;

    if (this.container) {
      this.container.hidden = false;
      this.container.classList.add('is-active');
      this.container.style.display = 'flex';
    }

    try {
      this.prepareImageArtifacts();
      this.handleResize();
    } catch (err) {
      this.isRunning = false;
      if (typeof this.onError === 'function') this.onError(err);
      return;
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    this.bindControls();
    this.syncStaticHudMetadata();
    this.updateHUDStage(0, 0, 0);

    if (inferenceData) {
      this.setInferenceData(inferenceData);
    }

    this.rafId = requestAnimationFrame(this.render);
  }

  handleKeyDown(e) {
    if (e.key === 'Escape' && this.isRunning) {
      this.skip();
    }
  }

  setInferenceData(data) {
    this.inferenceData = data;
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

  syncStaticHudMetadata() {
    const origW = (this.sourceImage && (this.sourceImage.naturalWidth || this.sourceImage.width)) || 176;
    const origH = (this.sourceImage && (this.sourceImage.naturalHeight || this.sourceImage.height)) || 208;
    const shapeEl = document.getElementById('hud-input-shape');
    if (shapeEl) shapeEl.textContent = `${origW}×${origH} → 224×224`;

    const medEl = document.getElementById('hud-hist-med');
    if (medEl) medEl.textContent = `MED: ${this.medianIntensity.toFixed(2)}`;
  }

  skip() {
    if (!this.isRunning) return;
    this.isPaused = false;
    this.elapsedTime = this.totalDuration - 40;
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    if (!this.isPaused) {
      this.lastTimestamp = null;
    }
    const btn = document.getElementById('anim-btn-pause');
    if (btn) {
      btn.innerHTML = this.isPaused ? '<span>▶</span> Resume' : '<span>⏸</span> Pause';
    }
  }

  cycleSpeed() {
    if (this.speedMultiplier === 1.0) this.speedMultiplier = 1.5;
    else if (this.speedMultiplier === 1.5) this.speedMultiplier = 2.0;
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
      btn.innerHTML = this.isAudioEnabled ? '<span>🔊</span> Audio: ON' : '<span>🔇</span> Audio: OFF';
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
        this.sweepGain.gain.setValueAtTime(0.015, this.audioCtx.currentTime);
        this.sweepOsc.connect(this.sweepGain);
        this.sweepGain.connect(this.audioCtx.destination);
        this.sweepOsc.start();
      } else if (this.sweepGain && this.audioCtx) {
        this.sweepGain.gain.setTargetAtTime(0.015, this.audioCtx.currentTime, 0.05);
      }
    } catch (_) {}
  }

  updateAudioSweep(freqNorm) {
    if (!this.isAudioEnabled || !this.audioCtx || !this.sweepOsc) return;
    try {
      this.sweepOsc.frequency.setTargetAtTime(240 + freqNorm * 340, this.audioCtx.currentTime, 0.04);
    } catch (_) {}
  }

  /**
   * Prepare uploaded 224x224 MRI representation, 8 geometric crops (Crop 0..7) + View 8,
   * 7x7 spatial cells, real pixel intensity histogram, and structural edge flares.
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

    const gray = new Float32Array(size * size);
    const hist256 = new Uint32Array(256);
    this.histBins = new Array(32).fill(0);
    this.tissueEdgePoints = [];

    let sumX = 0;
    let sumY = 0;
    let maskArea = 0;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        gray[y * size + x] = lum;
        const b = Math.max(0, Math.min(255, Math.round(lum)));
        hist256[b]++;
        this.histBins[Math.min(31, b >> 3)]++;
        if (lum >= 24) {
          maskArea++;
          sumX += x;
          sumY += y;
        }
      }
    }

    this.histMaxCount = Math.max(1, ...this.histBins);
    let nzCount = 0;
    for (let i = 12; i < 256; i++) nzCount += hist256[i];
    let cum = 0;
    let med = 110;
    for (let i = 12; i < 256; i++) {
      cum += hist256[i];
      if (cum >= nzCount * 0.5) {
        med = i;
        break;
      }
    }
    this.medianIntensity = med / 255;

    const cxInt = maskArea > 0 ? Math.floor(sumX / maskArea) : 112;
    const cyInt = maskArea > 0 ? Math.floor(sumY / maskArea) : 112;

    for (let y = 4; y < size - 4; y += 4) {
      for (let x = 4; x < size - 4; x += 4) {
        const lum = gray[y * size + x];
        if (lum > 28) {
          const grad = Math.abs(gray[y * size + x + 1] - lum) + Math.abs(gray[(y + 1) * size + x] - lum);
          if (grad > 20) {
            this.tissueEdgePoints.push({ x: x / size - 0.5, y: y / size - 0.5, lum, grad });
          }
        }
      }
    }

    // 8 Geometric crops (IDs 0-7: image side x radial zone x row half) + Full MRI (View 8)
    const boxes = Array.from({ length: 8 }, () => ({ minX: size, minY: size, maxX: -1, maxY: -1, count: 0 }));
    for (let y = 0; y < size; y++) {
      const v = y >= cyInt ? 1 : 0; // row half
      for (let x = 0; x < size; x++) {
        if (gray[y * size + x] < 24) continue;
        const h = x >= cxInt ? 1 : 0; // horizontal side
        const dx = x - cxInt;
        const dy = y - cyInt;
        const r = Math.hypot(dx, dy) <= 58 ? 0 : 1; // geometric inner vs outer band
        const k = 4 * h + 2 * r + v;
        const box = boxes[k];
        box.count++;
        if (x < box.minX) box.minX = x;
        if (x > box.maxX) box.maxX = x;
        if (y < box.minY) box.minY = y;
        if (y > box.maxY) box.maxY = y;
      }
    }

    this.geometricViews = [];
    for (let k = 0; k < 8; k++) {
      const b = boxes[k];
      const valid = b.maxX >= b.minX && b.maxY >= b.minY && b.count > 0;
      const sx = valid ? b.minX : (k >= 4 ? 112 : 24);
      const sy = valid ? b.minY : (k % 2 === 1 ? 112 : 24);
      const sw = valid ? Math.max(16, b.maxX - b.minX + 1) : 84;
      const sh = valid ? Math.max(16, b.maxY - b.minY + 1) : 84;

      const cCanvas = document.createElement('canvas');
      cCanvas.width = 56;
      cCanvas.height = 56;
      cCanvas.getContext('2d').drawImage(this.processedCanvas, sx, sy, sw, sh, 0, 0, 56, 56);

      this.geometricViews.push({
        id: k,
        label: `Crop ${k}`,
        isInner: (k & 2) === 0,
        isFull: false,
        box: { minX: sx, minY: sy, maxX: sx + sw, maxY: sy + sh },
        canvas: cCanvas,
      });
    }

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = 56;
    fullCanvas.height = 56;
    fullCanvas.getContext('2d').drawImage(this.processedCanvas, 0, 0, 56, 56);
    this.geometricViews.push({
      id: 8,
      label: 'View 8 (Full)',
      isInner: false,
      isFull: true,
      box: { minX: 0, minY: 0, maxX: size, maxY: size },
      canvas: fullCanvas,
    });

    this.geometryStats = { centroidX: cxInt, centroidY: cyInt, midlineCol: cxInt, maskAreaPx: maskArea };

    // 7x7 spatial patches (ConvNeXt Stage 4 7x7x768 grid reference)
    this.patchCanvases = [];
    const patchSize = 32;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const pc = document.createElement('canvas');
        pc.width = patchSize;
        pc.height = patchSize;
        pc.getContext('2d').drawImage(this.processedCanvas, c * patchSize, r * patchSize, patchSize, patchSize, 0, 0, patchSize, patchSize);
        this.patchCanvases.push({
          row: r,
          col: c,
          id: r * 7 + c,
          canvas: pc,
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
    this.width = Math.max(300, rect.width || 640);
    this.height = Math.max(260, rect.height || 440);
    this.boxSize = Math.max(130, Math.min(240, Math.min(this.width, this.height) * 0.44));

    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

    if (this.histCanvas && this.histCtx) {
      const hRect = this.histCanvas.parentElement.getBoundingClientRect();
      this.histWidth = hRect.width || 240;
      this.histHeight = 76;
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

  project3D(x, y, z, cx, cy) {
    const cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;

    const cosX = Math.cos(this.rotX), sinX = Math.sin(this.rotX);
    const y2 = y * cosX - z1 * sinX;
    const z2 = y * sinX + z1 * cosX;

    const scale = this.fov / (this.fov + z2);
    return { x: cx + x1 * scale, y: cy + y2 * scale, scale, depth: z2 };
  }

  render(timestamp) {
    if (!this.isRunning) return;

    if (!this.isPaused) {
      const delta = this.lastTimestamp !== null
        ? Math.min(80, timestamp - this.lastTimestamp) * this.speedMultiplier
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
    const stageNorm = Math.min(1.0, stageElapsed / Math.max(1, currentStage.endMs - currentStage.startMs));
    const globalPct = Math.min(100, currentStage.startPct + (currentStage.endPct - currentStage.startPct) * stageNorm);

    const laserSpeed = 0.005 * this.speedMultiplier;
    this.scanY += laserSpeed * this.scanDirection;
    if (this.scanY >= 1.0) { this.scanY = 1.0; this.scanDirection = -1; }
    else if (this.scanY <= 0.0) { this.scanY = 0.0; this.scanDirection = 1; }

    this.updateAudioSweep(this.scanY);
    this.ctx.clearRect(0, 0, this.width, this.height);

    const cx = this.width / 2;
    const cy = this.height / 2;

    this.rotY = this.targetRotY + Math.sin(this.elapsedTime * 0.001) * 0.035;
    this.rotX = this.targetRotX + Math.cos(this.elapsedTime * 0.0008) * 0.02;

    switch (currentStage.id) {
      case 1: this.renderStage1_Upload(cx, cy, stageNorm); break;
      case 2: this.renderStage2_Preprocessing(cx, cy, stageNorm); break;
      case 3: this.renderStage3_RegionalCrops(cx, cy, stageNorm); break;
      case 4: this.renderStage4_ConvNeXt(cx, cy, stageNorm); break;
      case 5: this.renderStage5_Projection(cx, cy, stageNorm); break;
      case 6: this.renderStage6_Transformer(cx, cy, stageNorm); break;
      case 7: this.renderStage7_Classification(cx, cy, stageNorm); break;
      case 8: this.renderStage8_Complete(cx, cy, stageNorm); break;
    }

    if (currentStage.id <= 3 || currentStage.id === 8) {
      this.drawLaserScanline(cx, cy, this.boxSize);
    }

    this.updateHUDStage(stageIdx, globalPct, stageNorm);
    this.drawHistogram();

    if (progress >= 1.0) {
      this.completeSequence();
      return;
    }

    this.rafId = requestAnimationFrame(this.render);
  }

  /**
   * Stage 1: Uploaded MRI Scan Loading
   */
  renderStage1_Upload(cx, cy, t) {
    const halfB = this.boxSize / 2;
    const ease = Math.min(1, t * 1.4);
    this.draw3DMriSlice(cx, cy, halfB * (0.85 + 0.15 * ease), this.sourceImage, ease);
    this.draw3DBoundingBox(cx, cy, halfB, 0.28, 0.35 + 0.3 * ease);

    const origW = (this.sourceImage && (this.sourceImage.naturalWidth || this.sourceImage.width)) || 176;
    const origH = (this.sourceImage && (this.sourceImage.naturalHeight || this.sourceImage.height)) || 208;
    this.drawCanvasBadge(cx, cy + halfB * 1.24, `MRI IMAGE RECEIVED // INPUT MATRIX: ${origW} × ${origH} px`);
  }

  /**
   * Stage 2: Grayscale [0-1], 224x224 Resize, 3-Channel Replication & ImageNet Norm
   */
  renderStage2_Preprocessing(cx, cy, t) {
    const halfB = this.boxSize / 2;
    const spread = Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.5) * 18;
    const channels = [
      { dx: -spread, dy: -spread * 0.6, color: 'rgba(255, 107, 107, 0.55)', label: 'CH0 μ=0.485' },
      { dx: 0, dy: 0, color: 'rgba(0, 240, 192, 0.75)', label: 'CH1 μ=0.456' },
      { dx: spread, dy: spread * 0.6, color: 'rgba(56, 189, 248, 0.55)', label: 'CH2 μ=0.406' },
    ];

    channels.forEach((ch, idx) => {
      this.ctx.save();
      this.ctx.translate(ch.dx, ch.dy);
      this.draw3DMriSlice(cx, cy, halfB * 0.9, this.processedCanvas || this.sourceImage, idx === 1 ? 0.95 : 0.48);
      const pTL = this.project3D(-halfB * 0.9, -halfB * 0.9, 0, cx, cy);
      const pBR = this.project3D(halfB * 0.9, halfB * 0.9, 0, cx, cy);
      this.ctx.strokeStyle = ch.color;
      this.ctx.lineWidth = 1.5;
      this.ctx.strokeRect(pTL.x, pTL.y, pBR.x - pTL.x, pBR.y - pTL.y);
      this.ctx.restore();
    });

    this.drawCanvasBadge(cx, cy + halfB * 1.26, `GRAYSCALE [0–1] -> 224×224 -> 3-CH IMAGENET NORM`);
  }

  /**
   * Stage 3: 8 Geometric Crops (Crop 0..7) + Full MRI (View 8) Orbiting Central Image
   */
  renderStage3_RegionalCrops(cx, cy, t) {
    const halfB = this.boxSize / 2;
    const ease = Math.min(1, t * 1.25);

    // Subtle geometric bounding-box overlays on central View 8
    this.draw3DMriSlice(cx, cy, halfB * 0.78, this.processedCanvas, 0.95);
    this.draw3DBoundingBox(cx, cy, halfB * 0.78, 0.25, 0.5);

    const pFullTL = this.project3D(-halfB * 0.78, -halfB * 0.78, 0, cx, cy);
    const pFullBR = this.project3D(halfB * 0.78, halfB * 0.78, 0, cx, cy);
    const fw = pFullBR.x - pFullTL.x;
    const fh = pFullBR.y - pFullTL.y;

    this.geometricViews.slice(0, 8).forEach((v, idx) => {
      // Draw subtle crop box highlight over central scan
      const bx = pFullTL.x + (v.box.minX / 224) * fw;
      const by = pFullTL.y + (v.box.minY / 224) * fh;
      const bw = ((v.box.maxX - v.box.minX) / 224) * fw;
      const bh = ((v.box.maxY - v.box.minY) / 224) * fh;
      this.ctx.save();
      this.ctx.strokeStyle = v.isInner ? 'rgba(0, 240, 192, 0.55)' : 'rgba(255, 183, 3, 0.45)';
      this.ctx.lineWidth = 1;
      this.ctx.strokeRect(bx, by, bw, bh);
      this.ctx.restore();

      // Arrange Crop 0..7 around the central View 8
      const angle = (idx / 8) * Math.PI * 2 - Math.PI * 0.5;
      const orbitR = halfB * 1.38 * ease;
      const tx = cx + Math.cos(angle) * orbitR;
      const ty = cy + Math.sin(angle) * orbitR * 0.78;
      const thumb = 42;

      this.ctx.save();
      this.ctx.globalAlpha = ease;
      this.ctx.beginPath();
      this.ctx.moveTo(bx + bw / 2, by + bh / 2);
      this.ctx.lineTo(tx, ty);
      this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.35)';
      this.ctx.setLineDash([3, 3]);
      this.ctx.stroke();

      this.ctx.setLineDash([]);
      this.ctx.drawImage(v.canvas, tx - thumb / 2, ty - thumb / 2, thumb, thumb);
      this.ctx.strokeStyle = v.isInner ? '#00f0c0' : '#ffb703';
      this.ctx.lineWidth = 1.4;
      this.ctx.strokeRect(tx - thumb / 2, ty - thumb / 2, thumb, thumb);

      this.ctx.fillStyle = '#e0f7f0';
      this.ctx.font = 'bold 9px "IBM Plex Mono", monospace';
      this.ctx.textAlign = 'center';
      this.ctx.fillText(`Crop ${v.id}`, tx, ty + thumb / 2 + 11);
      this.ctx.restore();
    });

    this.drawCanvasBadge(cx, cy + halfB * 1.32, `VIEW 8 (FULL) + 8 GEOMETRIC CROPS (CROP 0–7) · NOT ANATOMICAL LABELS`);
  }

  /**
   * Stage 4: Single Shared ConvNeXt-Tiny Encoder Processing All 9 Views
   */
  renderStage4_ConvNeXt(cx, cy, t) {
    const encoderW = Math.min(this.width * 0.44, 290);
    const encoderH = Math.min(this.height * 0.62, 220);
    const encX = cx - encoderW / 2;
    const encY = cy - encoderH / 2 - 8;

    // 9 Input Views entering Left into ONE shared ConvNeXt-Tiny encoder
    const leftX = encX - Math.min(100, this.width * 0.16);
    const rightX = encX + encoderW + Math.min(90, this.width * 0.14);

    for (let i = 0; i < 9; i++) {
      const yPos = encY + ((i + 0.5) / 9) * encoderH;
      const view = this.geometricViews[i];
      if (view) {
        const s = i === 8 ? 20 : 16;
        this.ctx.drawImage(view.canvas, leftX - s / 2, yPos - s / 2, s, s);
        this.ctx.strokeStyle = i === 8 ? '#ffffff' : '#00f0c0';
        this.ctx.lineWidth = 1;
        this.ctx.strokeRect(leftX - s / 2, yPos - s / 2, s, s);
      }

      // Animated data pulse traveling from left views into shared encoder
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.moveTo(leftX + 12, yPos);
      this.ctx.lineTo(encX, yPos);
      this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.35)';
      this.ctx.stroke();

      const pulseX = leftX + 12 + ((t * 2.2 + i * 0.08) % 1) * (encX - leftX - 12);
      this.ctx.fillStyle = '#00f0c0';
      this.ctx.beginPath();
      this.ctx.arc(pulseX, yPos, 2.3, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      // Output 768-d feature vector bar on right
      const vecW = Math.min(68, this.width * 0.12) * Math.min(1, t * 1.4);
      this.ctx.save();
      this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.45)';
      this.ctx.beginPath();
      this.ctx.moveTo(encX + encoderW, yPos);
      this.ctx.lineTo(rightX - 16, yPos);
      this.ctx.stroke();

      this.ctx.fillStyle = i === 8 ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 240, 192, 0.25)';
      this.ctx.fillRect(rightX - 16, yPos - 5, vecW, 10);
      this.ctx.strokeStyle = i === 8 ? '#ffffff' : '#00f0c0';
      this.ctx.strokeRect(rightX - 16, yPos - 5, Math.max(8, vecW), 10);
      this.ctx.fillStyle = '#e0f7f0';
      this.ctx.font = '8px "IBM Plex Mono", monospace';
      this.ctx.fillText('768-d', rightX - 12 + vecW + 4, yPos + 3);
      this.ctx.restore();
    }

    // Shared ConvNeXt-Tiny Encoder Box
    this.ctx.save();
    this.ctx.fillStyle = 'rgba(2, 26, 26, 0.94)';
    this.ctx.strokeStyle = '#00f0c0';
    this.ctx.lineWidth = 2;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 14;
    this.ctx.fillRect(encX, encY, encoderW, encoderH);
    this.ctx.strokeRect(encX, encY, encoderW, encoderH);
    this.ctx.shadowBlur = 0;

    this.ctx.fillStyle = '#00f0c0';
    this.ctx.font = 'bold 10px "Orbitron", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText('SHARED CONVNEXT-TINY (WEIGHTS SHARED)', cx, encY + 18);

    // Feature Map Stage Bars (Stem -> Stage 1..4 -> GAP)
    const activeSub = Math.min(this.convStages.length - 1, Math.floor(t * this.convStages.length));
    this.convStages.forEach((st, idx) => {
      const rowY = encY + 34 + idx * ((encoderH - 44) / 6);
      const isActive = idx === activeSub;
      const isDone = idx < activeSub;
      this.ctx.fillStyle = isActive ? 'rgba(0, 240, 192, 0.22)' : (isDone ? 'rgba(0, 240, 192, 0.08)' : 'rgba(255,255,255,0.02)');
      this.ctx.fillRect(encX + 12, rowY, encoderW - 24, 22);
      this.ctx.strokeStyle = isActive ? '#00f0c0' : 'rgba(0, 240, 192, 0.25)';
      this.ctx.lineWidth = isActive ? 1.5 : 0.8;
      this.ctx.strokeRect(encX + 12, rowY, encoderW - 24, 22);

      this.ctx.textAlign = 'left';
      this.ctx.fillStyle = isActive ? '#ffffff' : '#9ee7db';
      this.ctx.font = 'bold 10px "IBM Plex Mono", monospace';
      this.ctx.fillText(st.label, encX + 20, rowY + 14);

      this.ctx.textAlign = 'right';
      this.ctx.fillStyle = isActive ? '#00f0c0' : '#7dd3c7';
      this.ctx.fillText(st.map, encX + encoderW - 20, rowY + 14);
    });
    this.ctx.restore();

    this.drawCanvasBadge(cx, encY + encoderH + 22, `1 SHARED ENCODER -> 9 × 768-DIMENSIONAL FEATURE VECTORS`);
  }

  /**
   * Stage 5: Shared 768->256 Projection + Learned Region Embeddings -> 9 Tokens
   */
  renderStage5_Projection(cx, cy, t) {
    const startX = cx - Math.min(180, this.width * 0.34);
    const projX = cx - 42;
    const tokX = cx + Math.min(95, this.width * 0.18);
    const totalH = Math.min(240, this.height * 0.65);
    const topY = cy - totalH / 2 - 6;

    // Central Shared Projection + Region Embedding block
    this.ctx.save();
    this.ctx.fillStyle = 'rgba(2, 26, 26, 0.92)';
    this.ctx.strokeStyle = '#00f0c0';
    this.ctx.lineWidth = 1.8;
    this.ctx.fillRect(projX, topY + 20, 96, totalH - 40);
    this.ctx.strokeRect(projX, topY + 20, 96, totalH - 40);

    this.ctx.fillStyle = '#00f0c0';
    this.ctx.font = 'bold 9px "Orbitron", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText('LINEAR', projX + 48, cy - 22);
    this.ctx.fillText('768 → 256', projX + 48, cy - 8);
    this.ctx.fillStyle = '#ffb703';
    this.ctx.font = 'bold 9px "IBM Plex Mono", monospace';
    this.ctx.fillText('+ REGION EMB', projX + 48, cy + 16);
    this.ctx.fillText('(IDs 0–8)', projX + 48, cy + 30);

    for (let i = 0; i < 9; i++) {
      const y = topY + ((i + 0.5) / 9) * totalH;
      // Left 768-d block
      this.ctx.fillStyle = 'rgba(0, 240, 192, 0.16)';
      this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.45)';
      this.ctx.fillRect(startX, y - 8, 56, 16);
      this.ctx.strokeRect(startX, y - 8, 56, 16);
      this.ctx.fillStyle = '#e0f7f0';
      this.ctx.font = '8px "IBM Plex Mono", monospace';
      this.ctx.fillText(`f${i} 768d`, startX + 28, y + 3);

      // Connecting ray
      this.ctx.beginPath();
      this.ctx.moveTo(startX + 56, y);
      this.ctx.lineTo(projX, y);
      this.ctx.moveTo(projX + 96, y);
      this.ctx.lineTo(tokX, y);
      this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.38)';
      this.ctx.stroke();

      // Right 256-d token block forming smoothly
      const grow = Math.min(1, t * 1.4);
      const isWhole = i === 8;
      this.ctx.fillStyle = isWhole ? 'rgba(0, 240, 192, 0.28)' : 'rgba(0, 240, 192, 0.14)';
      this.ctx.strokeStyle = isWhole ? '#ffffff' : '#00f0c0';
      this.ctx.fillRect(tokX, y - 9, 78 * grow, 18);
      this.ctx.strokeRect(tokX, y - 9, Math.max(12, 78 * grow), 18);
      if (grow > 0.5) {
        this.ctx.fillStyle = isWhole ? '#ffffff' : '#00f0c0';
        this.ctx.fillText(isWhole ? 'T8 · 256d' : `T${i} · 256d`, tokX + 39, y + 3);
      }
    }
    this.ctx.restore();

    this.drawCanvasBadge(cx, topY + totalH + 22, `9 × 256-DIMENSIONAL TRANSFORMER TOKENS (T0–T7 + FULL T8)`);
  }

  /**
   * Stage 6: Regional Transformer V3 (1 Layer, 4 Heads, Q/K/V, FFN 256->1024->256, Residual+LN, T8')
   */
  renderStage6_Transformer(cx, cy, t) {
    const halfB = this.boxSize / 2;
    this.draw3DMriSlice(cx, cy, halfB * 0.72, this.processedCanvas, 0.18);

    // 8 Regional Tokens in ring + Updated Whole-Image Token T8' highlighted at center apex
    const nodes = [];
    const rx = Math.min(155, this.width * 0.28);
    const ry = Math.min(82, this.height * 0.24);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI * 0.5;
      nodes.push({ id: i, label: `T${i}`, x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
    }
    const wholeToken = { id: 8, label: "T8′", x: cx, y: cy };

    // Animated 4-head attention connections + Q/K/V flow
    this.ctx.save();
    for (let i = 0; i < 8; i++) {
      const n = nodes[i];
      const opp = nodes[(i + 3) % 8];
      const pulse = (Math.sin(this.elapsedTime * 0.008 + i * 0.8) + 1) * 0.5;

      // Cross-token attention
      this.ctx.beginPath();
      this.ctx.moveTo(n.x, n.y);
      this.ctx.quadraticCurveTo(cx, cy - 28 * pulse, opp.x, opp.y);
      this.ctx.strokeStyle = `rgba(0, 240, 192, ${0.12 + pulse * 0.25})`;
      this.ctx.lineWidth = 1;
      this.ctx.stroke();

      // Attention to highlighted whole-image token T8'
      this.ctx.beginPath();
      this.ctx.moveTo(n.x, n.y);
      this.ctx.lineTo(wholeToken.x, wholeToken.y);
      this.ctx.strokeStyle = `rgba(0, 240, 192, ${0.35 + pulse * 0.6})`;
      this.ctx.lineWidth = 1.4 + pulse * 1.4;
      this.ctx.shadowColor = '#00f0c0';
      this.ctx.shadowBlur = 10 * pulse;
      this.ctx.stroke();
    }
    this.ctx.restore();

    // Draw T0..T7
    nodes.forEach((n) => {
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.arc(n.x, n.y, 14, 0, Math.PI * 2);
      this.ctx.fillStyle = 'rgba(2, 26, 26, 0.92)';
      this.ctx.strokeStyle = '#00f0c0';
      this.ctx.lineWidth = 1.5;
      this.ctx.fill();
      this.ctx.stroke();
      this.ctx.fillStyle = '#00f0c0';
      this.ctx.font = 'bold 9px "IBM Plex Mono", monospace';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(n.label, n.x, n.y);
      this.ctx.restore();
    });

    // Highlight Updated Whole-Image Token T8'
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.arc(wholeToken.x, wholeToken.y, 24, 0, Math.PI * 2);
    this.ctx.fillStyle = 'rgba(0, 240, 192, 0.28)';
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.lineWidth = 2.6;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 22;
    this.ctx.fill();
    this.ctx.stroke();
    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = 'bold 12px "Orbitron", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText("T8′", wholeToken.x, wholeToken.y);
    this.ctx.restore();

    // Q / K / V + Residual + LN + FFN Architecture Pills inside Stage 6
    this.drawCanvasBadge(cx, cy - ry - 26, `Q · K · V MULTI-HEAD SELF-ATTENTION (1 LAYER · 4 HEADS × 64-d)`);
    this.drawCanvasBadge(cx, cy + ry + 28, `RESIDUAL + LAYER NORM | FFN 256→1024→256 | SELECTED: T8′`);
  }

  /**
   * Stage 7: T8' -> Dropout(0.1) -> Linear(256->4) -> Logits -> Softmax Probabilities
   */
  renderStage7_Classification(cx, cy, t) {
    const classes = ['NonDemented', 'VeryMildDemented', 'MildDemented', 'ModerateDemented'];
    const probs = (this.inferenceData && this.inferenceData.probabilities) || {
      NonDemented: 0.25,
      VeryMildDemented: 0.25,
      MildDemented: 0.25,
      ModerateDemented: 0.25,
    };

    const leftX = cx - Math.min(185, this.width * 0.34);
    const barX = cx - 10;
    const barMaxW = Math.min(180, this.width * 0.34);

    this.ctx.save();
    // Classifier flow boxes on left
    const pipeBoxes = [
      { y: cy - 66, title: "TOKEN T8′ (256-d)", highlight: true },
      { y: cy - 22, title: 'DROPOUT (p = 0.1)', highlight: false },
      { y: cy + 22, title: 'LINEAR (256 → 4)', highlight: false },
      { y: cy + 66, title: '4 LOGITS -> SOFTMAX', highlight: true },
    ];
    pipeBoxes.forEach((b, idx) => {
      this.ctx.fillStyle = b.highlight ? 'rgba(0, 240, 192, 0.2)' : 'rgba(2, 26, 26, 0.9)';
      this.ctx.strokeStyle = b.highlight ? '#00f0c0' : 'rgba(0, 240, 192, 0.45)';
      this.ctx.fillRect(leftX, b.y - 14, 150, 28);
      this.ctx.strokeRect(leftX, b.y - 14, 150, 28);
      this.ctx.fillStyle = '#ffffff';
      this.ctx.font = 'bold 9px "IBM Plex Mono", monospace';
      this.ctx.textAlign = 'center';
      this.ctx.fillText(b.title, leftX + 75, b.y + 3);
      if (idx < pipeBoxes.length - 1) {
        this.ctx.beginPath();
        this.ctx.moveTo(leftX + 75, b.y + 14);
        this.ctx.lineTo(leftX + 75, pipeBoxes[idx + 1].y - 14);
        this.ctx.strokeStyle = '#00f0c0';
        this.ctx.stroke();
      }
    });

    // Animated 4-Class Softmax Distribution on Right
    const ease = Math.min(1, t * 1.25);
    classes.forEach((cls, idx) => {
      const rowY = cy - 58 + idx * 38;
      const pVal = Number(probs[cls] || 0);
      const isWinner = this.inferenceData && this.inferenceData.predicted_class === cls;

      this.ctx.textAlign = 'left';
      this.ctx.fillStyle = isWinner ? '#00f0c0' : '#e0f7f0';
      this.ctx.font = isWinner ? 'bold 10px "IBM Plex Mono", monospace' : '10px "IBM Plex Mono", monospace';
      this.ctx.fillText(cls, barX, rowY - 6);

      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      this.ctx.fillRect(barX, rowY, barMaxW, 12);

      this.ctx.fillStyle = isWinner ? '#00f0c0' : 'rgba(0, 240, 192, 0.48)';
      this.ctx.fillRect(barX, rowY, Math.max(4, barMaxW * pVal * ease), 12);

      this.ctx.textAlign = 'right';
      this.ctx.fillStyle = '#ffffff';
      this.ctx.fillText(`${(pVal * 100 * ease).toFixed(1)}%`, barX + barMaxW, rowY - 6);
    });
    this.ctx.restore();

    const footerNote = this.inferenceData
      ? 'FINAL CLASSIFICATION SOFTMAX DISTRIBUTION'
      : 'ILLUSTRATIVE ARCHITECTURE STAGE: 4-CLASS SOFTMAX';
    this.drawCanvasBadge(cx, cy + 110, footerNote);
  }

  /**
   * Stage 8: Completion Indicator & XRAI Overlay Crossfade
   */
  renderStage8_Complete(cx, cy, t) {
    const halfB = this.boxSize / 2;

    if (this.explainMode && this.xraiHeatmapImg && this.xraiHeatmapImg.complete) {
      this.draw3DMriSlice(cx, cy, halfB * 0.9, this.processedCanvas, 1.0 - t * 0.85);
      this.draw3DMriSlice(cx, cy, halfB * 0.9, this.xraiHeatmapImg, t);
    } else {
      this.draw3DMriSlice(cx, cy, halfB * 0.9, this.processedCanvas, 1.0);
    }

    this.draw3DBoundingBox(cx, cy, halfB * 0.9, 0.3, 0.95);
    const label = this.inferenceData && this.inferenceData.predicted_class
      ? `✓ PIPELINE COMPLETE // ${this.inferenceData.predicted_class}`
      : '✓ ANALYSIS PIPELINE COMPLETE';
    this.drawCanvasBadge(cx, cy - halfB * 1.15, label);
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
    try { this.ctx.drawImage(imageObj, minX, minY, maxX - minX, maxY - minY); } catch (_) {}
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
    const line = (a, b, dash = false) => {
      this.ctx.beginPath();
      this.ctx.setLineDash(dash ? [4, 4] : []);
      this.ctx.moveTo(a.x, a.y);
      this.ctx.lineTo(b.x, b.y);
      this.ctx.stroke();
    };
    this.ctx.strokeStyle = `rgba(0, 240, 192, ${alpha * 0.4})`;
    line(v4, v5, true); line(v5, v6, true); line(v6, v7, true); line(v7, v4, true);
    line(v0, v4); line(v1, v5); line(v2, v6); line(v3, v7);

    this.ctx.strokeStyle = `rgba(0, 240, 192, ${alpha})`;
    line(v0, v1); line(v1, v2); line(v2, v3); line(v3, v0);
    this.ctx.restore();
  }

  drawLaserScanline(cx, cy, boxSize) {
    const halfB = boxSize / 2;
    const laserY3D = -halfB + this.scanY * boxSize;
    const laserL = this.project3D(-halfB * 1.05, laserY3D, 0, cx, cy);
    const laserR = this.project3D(halfB * 1.05, laserY3D, 0, cx, cy);

    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.moveTo(laserL.x, laserL.y);
    this.ctx.lineTo(laserR.x, laserR.y);
    this.ctx.lineWidth = 2.5;
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.85)';
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 12;
    this.ctx.stroke();
    this.ctx.restore();
  }

  drawCanvasBadge(x, y, text) {
    this.ctx.save();
    this.ctx.font = '10px "IBM Plex Mono", monospace';
    this.ctx.textAlign = 'center';
    const w = this.ctx.measureText(text).width;
    this.ctx.fillStyle = 'rgba(2, 26, 26, 0.9)';
    this.ctx.fillRect(x - w / 2 - 10, y - 10, w + 20, 20);
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.35)';
    this.ctx.strokeRect(x - w / 2 - 10, y - 10, w + 20, 20);
    this.ctx.fillStyle = '#00f0c0';
    this.ctx.fillText(text, x, y + 3);
    this.ctx.restore();
  }

  updateHUDStage(stageIdx, globalPct, stageNorm = 0) {
    const stage = this.stages[stageIdx];

    document.querySelectorAll('.anim-stage-pill').forEach((el, idx) => {
      el.classList.remove('is-active', 'is-completed');
      if (idx === stageIdx) el.classList.add('is-active');
      else if (idx < stageIdx) el.classList.add('is-completed');
    });

    // Highlight active ConvNeXt-Tiny sub-stage row during Stage 4
    const convRows = document.querySelectorAll('.conv-stage-row');
    const activeConvIdx = stage.id === 4 ? Math.min(5, Math.floor(stageNorm * 6)) : -1;
    convRows.forEach((row, idx) => {
      row.classList.toggle('is-active', idx === activeConvIdx);
    });

    const stepNumEl = document.getElementById('hud-step-num');
    if (stepNumEl) stepNumEl.textContent = `STAGE ${stage.id}/8`;
    const titleEl = document.getElementById('hud-stage-title');
    if (titleEl) titleEl.textContent = stage.name;
    const subEl = document.getElementById('hud-stage-sub');
    if (subEl) subEl.textContent = stage.sub;
    const vtbOp = document.getElementById('hud-vtb-op');
    if (vtbOp) vtbOp.textContent = stage.sub;

    const fillEl = document.getElementById('hud-progress-fill');
    if (fillEl) fillEl.style.width = `${globalPct.toFixed(1)}%`;
    const pctTextEl = document.getElementById('hud-progress-pct');
    if (pctTextEl) pctTextEl.textContent = `${Math.round(globalPct)}%`;

    const tcEl = document.getElementById('hud-timecode');
    if (tcEl) {
      const d = new Date();
      tcEl.textContent = `TIME: ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(Math.floor(d.getMilliseconds() / 10)).padStart(2, '0')}`;
    }
  }

  drawHistogram() {
    if (!this.histCtx || !this.histCanvas) return;
    const hw = this.histWidth || this.histCanvas.width || 240;
    const hh = this.histHeight || this.histCanvas.height || 76;
    this.histCtx.clearRect(0, 0, hw, hh);

    this.histCtx.beginPath();
    this.histCtx.moveTo(0, hh);
    const nBins = this.histBins.length;
    for (let i = 0; i < nBins; i++) {
      const x = (i / Math.max(1, nBins - 1)) * hw;
      const y = hh - Math.max(2, (this.histBins[i] / this.histMaxCount) * (hh - 8));
      this.histCtx.lineTo(x, y);
    }
    this.histCtx.lineTo(hw, hh);
    this.histCtx.closePath();
    this.histCtx.fillStyle = 'rgba(0, 240, 192, 0.2)';
    this.histCtx.fill();
    this.histCtx.strokeStyle = '#00f0c0';
    this.histCtx.lineWidth = 1.5;
    this.histCtx.stroke();
  }

  completeSequence() {
    this.isRunning = false;
    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.audioCtx && this.sweepGain) {
      try { this.sweepGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.05); } catch (_) {}
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);

    if (this.container) {
      this.container.classList.add('fade-out');
      setTimeout(() => {
        this.container.hidden = true;
        this.container.style.display = 'none';
        this.container.classList.remove('is-active', 'fade-out');
        if (typeof this.onComplete === 'function') {
          this.onComplete(this.inferenceData);
        }
      }, 380);
    } else if (typeof this.onComplete === 'function') {
      this.onComplete(this.inferenceData);
    }
  }
}

window.MriPreprocessingAnimator = MriPreprocessingAnimator;
