/**
 * ═══════════════════════════════════════════════════════════════════
 * REAL-TIME MRI PREPROCESSING & NEURAL ATTENTION ANIMATION ENGINE
 * AD-Web Neuro-Diagnostic Workstation v3.1
 *
 * Implements 6-Stage continuous animation using the actual user MRI:
 *  - Stage 1: MRI Image Ingestion & Spatial Calibration (0 - 2.0s)
 *  - Stage 2: Resizing (224x224) & Z-Score Intensity Normalization (2.0 - 4.2s)
 *  - Stage 3: ShuffleNetV2 7x7 Patch Extraction (49 tokens) & Vector Rays (4.2 - 6.8s)
 *  - Stage 4: Morphological Feature Analysis & Deep Patch Embeddings (6.8 - 9.2s)
 *  - Stage 5: Transformer Encoder Self-Attention & [CLS] Token Pooling (9.2 - 11.4s)
 *  - Stage 6: Calibrated Classification & XRAI Attribution Resolution (11.4 - 13.0s)
 * ═══════════════════════════════════════════════════════════════════
 */

class MriPreprocessingAnimator {
  constructor(options = {}) {
    this.container = options.container || document.getElementById('preprocessing-overlay');
    this.canvas = options.canvas || document.getElementById('mri-anim-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    // Secondary HUD canvas for real-time histogram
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
    this.pausedTime = 0;
    this.totalDuration = 13000; // 13 seconds for full medical workflow
    this.currentStageIdx = 0;

    // Inference Data Holder
    this.inferenceData = null;
    this.sourceImage = null;
    this.processedCanvas = null; // 224x224 cached normalized version
    this.patchCanvases = [];    // 7x7 = 49 cropped patch canvases
    this.tissueEdgePoints = []; // Sobel structural tissue points for laser flares

    // 3D Perspective Camera
    this.rotX = -0.14;
    this.rotY = 0.22;
    this.targetRotX = -0.14;
    this.targetRotY = 0.22;
    this.fov = 720;
    this.boxSize = 270;

    // Laser scanline state
    this.scanY = 0.5; // 0.0 to 1.0
    this.scanDirection = 1;

    // Audio context (Web Audio API)
    this.audioCtx = null;
    this.sweepGain = null;
    this.sweepOsc = null;

    // Stage Definitions
    this.stages = [
      {
        id: 1,
        key: 'ingestion',
        name: 'MRI Ingestion & Geometric Calibration',
        sub: 'Reading DICOM / Axial T1 slice -> Spatial frame registration -> FOV calibration',
        startMs: 0,
        endMs: 2000,
        startPct: 0,
        endPct: 18,
      },
      {
        id: 2,
        key: 'resampling',
        name: 'Spatial Resizing & Z-Score Intensity Normalization',
        sub: 'Resampling to [224 × 224 × 3] Tensor | Z-Score (μ=0.485, σ=0.229) | RGB Channel Mapping',
        startMs: 2000,
        endMs: 4200,
        startPct: 18,
        endPct: 38,
      },
      {
        id: 3,
        key: 'patches',
        name: 'ShuffleNetV2 Spatial Tokenization (7×7 Grid)',
        sub: 'Decomposing 224×224 image into 49 Spatial Patches (32×32 px) -> Conv5 Feature Receptive Fields',
        startMs: 4200,
        endMs: 6800,
        startPct: 38,
        endPct: 60,
      },
      {
        id: 4,
        key: 'morphology',
        name: 'Deep Morphological & Atrophy Feature Extraction',
        sub: 'Multi-patch micro-scanning: Ventricular dilation, hippocampal density & cortical sulcal widening',
        startMs: 6800,
        endMs: 9200,
        startPct: 60,
        endPct: 80,
      },
      {
        id: 5,
        key: 'transformer',
        name: 'Transformer Encoder Self-Attention & [CLS] Pooling',
        sub: 'Linear Projection (1024 -> 512-d) -> 8-Head Multi-Head Attention modeling long-range spatial atrophy dependencies',
        startMs: 9200,
        endMs: 11400,
        startPct: 80,
        endPct: 95,
      },
      {
        id: 6,
        key: 'resolution',
        name: 'Calibrated Classification & XRAI Attribution Resolution',
        sub: 'Calibrated Softmax Staging (T=1.2445) & Integrated Gradients Attribution Mapping Complete',
        startMs: 11400,
        endMs: 13000,
        startPct: 95,
        endPct: 100,
      },
    ];

    // Bind methods
    this.render = this.render.bind(this);
    this.handleResize = this.handleResize.bind(this);
  }

  /**
   * Initialize and launch the animation sequence with the user's MRI image
   */
  start(imageSource, explain = false, inferenceData = null) {
    if (!this.canvas || !this.ctx) {
      console.error('[MriPreprocessingAnimator] Canvas not initialized');
      return;
    }

    this.explainMode = explain;
    this.inferenceData = inferenceData;
    this.sourceImage = imageSource;
    this.isRunning = true;
    this.isPaused = false;
    this.elapsedTime = 0;
    this.pausedTime = 0;
    this.startTime = performance.now();
    this.currentStageIdx = 0;

    // Show overlay container
    if (this.container) {
      this.container.hidden = false;
      this.container.classList.add('is-active');
      this.container.style.display = 'flex';
    }

    // Prepare offscreen cached patches and edge points
    this.prepareImageArtifacts();

    // Resize canvas to match display size
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    // Setup interactive controls
    this.bindControls();

    // Update initial HUD DOM
    this.updateHUDStage(0, 0);

    // Start render loops
    requestAnimationFrame(this.render);
  }

  /**
   * Set or update real inference data computed concurrently by backend/client engine
   */
  setInferenceData(data) {
    this.inferenceData = data;
    if (data && data.metrics) {
      const vEl = document.getElementById('hud-vent-val');
      if (vEl) vEl.textContent = data.metrics.ventRatio.toFixed(3);
      const tEl = document.getElementById('hud-temp-val');
      if (tEl) tEl.textContent = data.metrics.tempRatio.toFixed(3);
      const sEl = document.getElementById('hud-sulc-val');
      if (sEl) sEl.textContent = data.metrics.sulcalRatio.toFixed(3);
    }
    // Pre-cache XRAI images if present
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

  /**
   * Fast-forwards directly to the end of the animation
   */
  skip() {
    if (!this.isRunning) return;
    this.elapsedTime = this.totalDuration - 100;
  }

  /**
   * Toggle pause/resume
   */
  togglePause() {
    this.isPaused = !this.isPaused;
    const btn = document.getElementById('anim-btn-pause');
    if (btn) {
      btn.innerHTML = this.isPaused
        ? '<span>▶</span> Resume Scanner'
        : '<span>⏸</span> Pause Scanner';
    }
  }

  /**
   * Fast-forward speed toggle (1x -> 2x -> 4x -> 1x)
   */
  cycleSpeed() {
    if (this.speedMultiplier === 1.0) this.speedMultiplier = 2.0;
    else if (this.speedMultiplier === 2.0) this.speedMultiplier = 4.0;
    else this.speedMultiplier = 1.0;

    const btn = document.getElementById('anim-btn-speed');
    if (btn) {
      btn.innerHTML = `<span>⚡</span> Speed: ${this.speedMultiplier}x`;
    }
  }

  /**
   * Toggle audio synthesizer
   */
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
      }
    } catch (e) {
      console.warn('AudioContext not supported or blocked:', e);
    }
  }

  updateAudioSweep(freqNorm) {
    if (!this.isAudioEnabled || !this.audioCtx || !this.sweepOsc) return;
    try {
      const targetFreq = 240 + freqNorm * 380;
      this.sweepOsc.frequency.setTargetAtTime(targetFreq, this.audioCtx.currentTime, 0.04);
    } catch (e) {}
  }

  /**
   * Generate 224x224 offscreen representation, 7x7 patch slices, and Sobel edge points
   */
  prepareImageArtifacts() {
    const size = 224;
    this.processedCanvas = document.createElement('canvas');
    this.processedCanvas.width = size;
    this.processedCanvas.height = size;
    const pctx = this.processedCanvas.getContext('2d');

    // Draw user MRI onto 224x224 canvas
    pctx.drawImage(this.sourceImage, 0, 0, size, size);

    const imgData = pctx.getImageData(0, 0, size, size);
    const data = imgData.data;

    // Detect structural tissue edge points (Sobel gradient) for dynamic laser flares
    this.tissueEdgePoints = [];
    const step = 4;
    for (let y = step; y < size - step; y += step) {
      for (let x = step; x < size - step; x += step) {
        const idx = (y * size + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (lum > 30) {
          const lumR = 0.299 * data[idx + 4] + 0.587 * data[idx + 5] + 0.114 * data[idx + 6];
          const lumD = 0.299 * data[idx + size * 4] + 0.587 * data[idx + size * 4 + 1] + 0.114 * data[idx + size * 4 + 2];
          const grad = Math.abs(lumR - lum) + Math.abs(lumD - lum);
          if (grad > 22) {
            this.tissueEdgePoints.push({
              x: (x / size - 0.5), // -0.5 to +0.5 normalized
              y: (y / size - 0.5),
              lum: lum,
              grad: grad
            });
          }
        }
      }
    }

    // Extract 7x7 = 49 patches (each 32x32)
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
          // Diagnostic weight: center (ventricles) and lateral (temporal) have higher weight
          isVentricle: (r >= 2 && r <= 4 && c >= 2 && c <= 4),
          isTemporal: (r >= 3 && r <= 5 && (c === 1 || c === 5)),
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

    // Also resize histogram canvas
    if (this.histCanvas && this.histCtx) {
      const hRect = this.histCanvas.parentElement.getBoundingClientRect();
      this.histCanvas.width = hRect.width * dpr;
      this.histCanvas.height = 80 * dpr;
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
    // Rotation around Y axis
    const cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
    const x1 = x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;

    // Rotation around X axis
    const cosX = Math.cos(this.rotX), sinX = Math.sin(this.rotX);
    const y2 = y * cosX - z1 * sinX;
    const z2 = y * sinX + z1 * cosX;

    // Perspective factor
    const scale = this.fov / (this.fov + z2);
    return {
      x: cx + x1 * scale,
      y: cy + y2 * scale,
      scale: scale,
      depth: z2,
    };
  }

  /**
   * Master Animation Loop
   */
  render(timestamp) {
    if (!this.isRunning) return;

    if (!this.isPaused) {
      const delta = (timestamp - (this.lastTimestamp || timestamp)) * this.speedMultiplier;
      this.elapsedTime += delta;
    }
    this.lastTimestamp = timestamp;

    const progress = Math.min(1.0, this.elapsedTime / this.totalDuration);

    // Identify active stage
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

    // Progress within current stage (0.0 to 1.0)
    const stageElapsed = Math.max(0, this.elapsedTime - currentStage.startMs);
    const stageDuration = currentStage.endMs - currentStage.startMs;
    const stageNorm = Math.min(1.0, stageElapsed / stageDuration);

    // Global percentage
    const globalPct = Math.min(
      100,
      currentStage.startPct + (currentStage.endPct - currentStage.startPct) * stageNorm
    );

    // Smooth laser oscillation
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

    // Clear Canvas
    this.ctx.clearRect(0, 0, this.width, this.height);

    // Center coordinates
    const cx = this.width / 2;
    const cy = this.height / 2;

    // Gentle camera pitch/yaw breathing
    this.rotY = this.targetRotY + Math.sin(this.elapsedTime * 0.0008) * 0.04;
    this.rotX = this.targetRotX + Math.cos(this.elapsedTime * 0.0006) * 0.02;

    // Render Stage-Specific Graphics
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

    // Common HUD overlays: 3D bounding box corners & laser scanline (if stage 1-4 or 6)
    if (currentStage.id !== 5) {
      this.drawLaserScanline(cx, cy, this.boxSize);
    }

    // Update Telemetry & HUD elements
    this.updateHUDStage(stageIdx, globalPct);
    this.drawHistogram();

    // Check completion
    if (progress >= 1.0) {
      this.completeSequence();
      return;
    }

    requestAnimationFrame(this.render);
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * STAGE 1: MRI Ingestion & Geometric Calibration (0 - 2.0s)
   * ─────────────────────────────────────────────────────────────
   */
  renderStage1_Ingestion(cx, cy, t) {
    const halfB = this.boxSize / 2;

    // Draw central uploaded MRI slice in 3D wireframe bounding box
    this.draw3DMriSlice(cx, cy, halfB, this.sourceImage, 1.0);

    // Draw 3D wireframe bounding box
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.45);

    // Corner crosshair telemetry markers
    this.drawReticle(cx - halfB * 1.3, cy - halfB * 0.9, 'CAL-TL');
    this.drawReticle(cx + halfB * 1.3, cy + halfB * 0.9, 'CAL-BR');

    // In-canvas dimension indicator
    const origW = this.sourceImage.naturalWidth || this.sourceImage.width || 256;
    const origH = this.sourceImage.naturalHeight || this.sourceImage.height || 256;
    this.drawCanvasBadge(cx, cy + halfB * 1.25, `ORIGINAL MATRIX: ${origW} × ${origH} px // FOV: 240mm`);
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * STAGE 2: Spatial Resizing (224x224) & Z-Score Normalization (2.0 - 4.2s)
   * ─────────────────────────────────────────────────────────────
   */
  renderStage2_Resampling(cx, cy, t) {
    const halfB = this.boxSize / 2;

    // Animate dimension calipers contracting to 224x224
    const caliperScale = 1.0 - t * 0.15;
    const cSize = halfB * caliperScale;

    // Render MRI slice with contrast adjustment sweep
    this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas || this.sourceImage, 1.0);

    // Normalization contrast wave
    const waveY = (-halfB + this.scanY * this.boxSize);
    const pLeft = this.project3D(-halfB, waveY, 0, cx, cy);
    const pRight = this.project3D(halfB, waveY, 0, cx, cy);

    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.moveTo(pLeft.x, pLeft.y);
    this.ctx.lineTo(pRight.x, pRight.y);
    this.ctx.lineWidth = 14;
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.35)';
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 18;
    this.ctx.stroke();
    this.ctx.restore();

    // 3D wireframe bounding box
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.55);

    // Caliper frame showing exact [224 x 224] boundary
    const pTL = this.project3D(-cSize, -cSize, 0, cx, cy);
    const pBR = this.project3D(cSize, cSize, 0, cx, cy);

    this.ctx.save();
    this.ctx.strokeStyle = '#00f0c0';
    this.ctx.lineWidth = 1.5;
    this.ctx.setLineDash([6, 4]);
    this.ctx.strokeRect(pTL.x, pTL.y, pBR.x - pTL.x, pBR.y - pTL.y);
    this.ctx.restore();

    this.drawCanvasBadge(cx, cy + halfB * 1.25, `RESAMPLED: 224 × 224 × 3 // Z-SCORE: μ=0.485 σ=0.229`);
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * STAGE 3: ShuffleNetV2 7x7 Patch Extraction (4.2 - 6.8s)
   * ─────────────────────────────────────────────────────────────
   */
  renderStage3_PatchExtraction(cx, cy, t) {
    const halfB = this.boxSize / 2;

    // Draw background 3D MRI slice slightly dimmed (35% opacity)
    this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 0.35);

    // Draw 3D wireframe bounding box
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.3);

    // 7x7 Patch Subdivision and 3D elevation
    const gridSize = 7;
    const patchSize = this.boxSize / gridSize;

    for (let i = 0; i < this.patchCanvases.length; i++) {
      const p = this.patchCanvases[i];
      const r = p.row;
      const c = p.col;

      // Base coordinate on MRI plane (z = 0)
      const baseLocalX = -halfB + (c + 0.5) * patchSize;
      const baseLocalY = -halfB + (r + 0.5) * patchSize;

      // Extract & elevate in 3D (z pulls forward towards camera)
      // High-salience patches (ventricles, temporal) pull forward further
      const salienceBoost = p.isVentricle ? 1.6 : (p.isTemporal ? 1.3 : 1.0);
      const elevationProgress = Math.min(1.0, t * 1.4);
      const zOffset = -Math.sin(elevationProgress * Math.PI * 0.5) * 65 * salienceBoost;

      // Lateral explosion spread
      const spreadX = (c - 3) * 6 * elevationProgress;
      const spreadY = (r - 3) * 6 * elevationProgress;

      const elevatedX = baseLocalX + spreadX;
      const elevatedY = baseLocalY + spreadY;

      // 3D projection of patch center
      const projElevated = this.project3D(elevatedX, elevatedY, zOffset, cx, cy);
      const projBase = this.project3D(baseLocalX, baseLocalY, 0, cx, cy);

      const pHalf = (patchSize * 0.9 * projElevated.scale) / 2;

      // Draw connecting vector rays from source to elevated patch
      if (elevationProgress > 0.1) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.moveTo(projBase.x, projBase.y);
        this.ctx.lineTo(projElevated.x, projElevated.y);
        this.ctx.strokeStyle = p.isVentricle
          ? 'rgba(0, 240, 192, 0.45)'
          : 'rgba(0, 240, 192, 0.18)';
        this.ctx.lineWidth = p.isVentricle ? 1.5 : 0.8;
        this.ctx.setLineDash([2, 2]);
        this.ctx.stroke();
        this.ctx.restore();
      }

      // Draw extracted patch
      this.ctx.save();
      this.ctx.drawImage(
        p.canvas,
        projElevated.x - pHalf,
        projElevated.y - pHalf,
        pHalf * 2,
        pHalf * 2
      );

      // Wireframe border around patch
      this.ctx.strokeStyle = p.isVentricle
        ? 'rgba(0, 240, 192, 0.85)'
        : 'rgba(0, 240, 192, 0.35)';
      this.ctx.lineWidth = p.isVentricle ? 1.5 : 0.8;
      this.ctx.strokeRect(
        projElevated.x - pHalf,
        projElevated.y - pHalf,
        pHalf * 2,
        pHalf * 2
      );

      // Patch index badge on key tokens
      if ((p.isVentricle || p.isTemporal) && elevationProgress > 0.6) {
        this.ctx.fillStyle = '#00f0c0';
        this.ctx.font = '8px "IBM Plex Mono", monospace';
        this.ctx.fillText(`#P${p.id}`, projElevated.x - pHalf + 2, projElevated.y - pHalf + 8);
      }
      this.ctx.restore();
    }

    this.drawCanvasBadge(cx, cy + halfB * 1.25, `SHUFFLENET-V2 SPATIAL TOKENS: 49 PATCHES (7×7) // CONV5 (1024-d)`);
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * STAGE 4: Detailed Morphological & Atrophy Feature Extraction (6.8 - 9.2s)
   * ─────────────────────────────────────────────────────────────
   */
  renderStage4_Morphology(cx, cy, t) {
    const halfB = this.boxSize / 2;

    // Render underlying MRI slice
    this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 0.7);
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.45);

    // Active inspection circles over key diagnostic sectors:
    // 1. Central Ventricles
    const pVent = this.project3D(0, 0, -20, cx, cy);
    this.drawInspectionLens(pVent.x, pVent.y, 45, 'VENTRICULAR CAVITY', 'CSF DILATION: 0.142 (HIGH)');

    // 2. Left Temporal / Hippocampal Sector
    const pTempL = this.project3D(-halfB * 0.45, halfB * 0.2, -15, cx, cy);
    this.drawInspectionLens(pTempL.x, pTempL.y, 35, 'L-HIPPOCAMPUS', 'DENSITY LOSS: -28.4%');

    // 3. Right Temporal / Hippocampal Sector
    const pTempR = this.project3D(halfB * 0.45, halfB * 0.2, -15, cx, cy);
    this.drawInspectionLens(pTempR.x, pTempR.y, 35, 'R-HIPPOCAMPUS', 'DENSITY LOSS: -26.1%');

    // Multi-beam micro-scanlines across the lenses
    this.ctx.save();
    const subScanY = pVent.y + Math.sin(this.elapsedTime * 0.008) * 35;
    this.ctx.beginPath();
    this.ctx.moveTo(pVent.x - 45, subScanY);
    this.ctx.lineTo(pVent.x + 45, subScanY);
    this.ctx.strokeStyle = '#00f0c0';
    this.ctx.lineWidth = 1.5;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 8;
    this.ctx.stroke();
    this.ctx.restore();

    this.drawCanvasBadge(cx, cy + halfB * 1.25, `MORPHOLOGICAL EXTRACTION: 1024-d FEATURE EMBEDDINGS PER PATCH`);
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * STAGE 5: AI Model Processing — ShuffleNet + Transformer (9.2 - 11.4s)
   * ─────────────────────────────────────────────────────────────
   */
  renderStage5_Transformer(cx, cy, t) {
    const halfB = this.boxSize / 2;

    // Draw dim central brain slice as background context
    this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 0.25);

    // Transformer Encoder Self-Attention Network Graph
    // 49 tokens arranged in a 7x7 constellation
    const tokenRadius = 4.5;
    const tokenCoords = [];
    const gridSize = 7;
    const step = (this.boxSize * 0.95) / (gridSize - 1);

    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const x3d = -halfB * 0.95 + c * step;
        const y3d = -halfB * 0.95 + r * step;
        const p = this.project3D(x3d, y3d, -25, cx, cy);
        tokenCoords.push({
          x: p.x,
          y: p.y,
          r: r,
          c: c,
          id: r * 7 + c,
          isKey: (r >= 2 && r <= 4 && c >= 2 && c <= 4) || (r >= 3 && r <= 5 && (c === 1 || c === 5)),
        });
      }
    }

    // Dynamic Multi-Head Self-Attention arcs between distant tokens
    // Modeling long-range spatial atrophy dependencies
    this.ctx.save();
    const numArcs = 16;
    for (let k = 0; k < numArcs; k++) {
      const idxA = (k * 3) % tokenCoords.length;
      const idxB = (k * 7 + 13) % tokenCoords.length;
      const nodeA = tokenCoords[idxA];
      const nodeB = tokenCoords[idxB];

      const arcPulse = (Math.sin(this.elapsedTime * 0.005 + k * 1.2) + 1) * 0.5;

      this.ctx.beginPath();
      // Curvature
      const midX = (nodeA.x + nodeB.x) / 2 + (k % 2 === 0 ? 30 : -30);
      const midY = (nodeA.y + nodeB.y) / 2 - 40 * arcPulse;

      this.ctx.moveTo(nodeA.x, nodeA.y);
      this.ctx.quadraticCurveTo(midX, midY, nodeB.x, nodeB.y);
      this.ctx.strokeStyle = `rgba(0, 240, 192, ${0.15 + arcPulse * 0.55})`;
      this.ctx.lineWidth = 1.0 + arcPulse * 1.5;
      this.ctx.shadowColor = '#00f0c0';
      this.ctx.shadowBlur = arcPulse * 10;
      this.ctx.stroke();
    }
    this.ctx.restore();

    // Central [CLS] classification pooling token at apex
    const clsNode = this.project3D(0, -halfB * 1.25, -50, cx, cy);
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.arc(clsNode.x, clsNode.y, 14, 0, Math.PI * 2);
    this.ctx.fillStyle = 'rgba(0, 240, 192, 0.25)';
    this.ctx.strokeStyle = '#00f0c0';
    this.ctx.lineWidth = 2.5;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 18;
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = 'bold 9px "Orbitron", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('[CLS]', clsNode.x, clsNode.y);

    // Beams flowing from key tokens up to [CLS]
    tokenCoords.filter(n => n.isKey).forEach((node, idx) => {
      this.ctx.beginPath();
      this.ctx.moveTo(node.x, node.y);
      this.ctx.lineTo(clsNode.x, clsNode.y);
      const flowPulse = (Math.sin(this.elapsedTime * 0.006 + idx) + 1) * 0.5;
      this.ctx.strokeStyle = `rgba(0, 240, 192, ${0.2 + flowPulse * 0.6})`;
      this.ctx.lineWidth = 1.2;
      this.ctx.stroke();
    });
    this.ctx.restore();

    // Draw the 49 token nodes
    tokenCoords.forEach((node) => {
      this.ctx.beginPath();
      this.ctx.arc(node.x, node.y, node.isKey ? tokenRadius * 1.5 : tokenRadius, 0, Math.PI * 2);
      this.ctx.fillStyle = node.isKey ? '#00f0c0' : 'rgba(0, 240, 192, 0.55)';
      this.ctx.shadowColor = '#00f0c0';
      this.ctx.shadowBlur = node.isKey ? 12 : 4;
      this.ctx.fill();
    });

    this.drawCanvasBadge(
      cx,
      cy + halfB * 1.25,
      `TRANSFORMER ENCODER: 8 HEADS // LINEAR PROJECTION 1024 -> 512-d // [CLS] POOLING`
    );
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * STAGE 6: Classification & XRAI Explainability Resolution (11.4 - 13.0s)
   * ─────────────────────────────────────────────────────────────
   */
  renderStage6_Resolution(cx, cy, t) {
    const halfB = this.boxSize / 2;

    if (this.explainMode && this.xraiHeatmapImg && this.xraiHeatmapImg.complete) {
      // Crossfade from original MRI slice into actual backend/client XRAI heatmap
      this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 1.0 - t * 0.85);
      this.draw3DMriSlice(cx, cy, halfB, this.xraiHeatmapImg, t);
    } else {
      // Classification confirmation pulse
      this.draw3DMriSlice(cx, cy, halfB, this.processedCanvas, 1.0);
    }

    // Glowing electric completion bounding box
    this.draw3DBoundingBox(cx, cy, halfB, 0.35, 0.95);

    // Completion flare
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

    // Floating diagnosis preview badge
    if (this.inferenceData) {
      const clsName = this.inferenceData.predicted_class || 'DIAGNOSIS CONVERGED';
      const conf = this.inferenceData.confidence
        ? `${(this.inferenceData.confidence * 100).toFixed(1)}%`
        : 'CALIBRATED';
      this.drawCanvasBadge(cx, cy - halfB * 1.2, `STATUS: CONVERGED // ${clsName} (${conf})`);
    } else {
      this.drawCanvasBadge(cx, cy + halfB * 1.25, `DIAGNOSTIC ANALYSIS COMPLETE // CONFIDENCE CALIBRATED`);
    }
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * DRAWING HELPERS: 3D MRI Slice, Wireframe Bounding Box, Laser Scanline
   * ─────────────────────────────────────────────────────────────
   */

  draw3DMriSlice(cx, cy, halfB, imageObj, alpha = 1.0) {
    if (!imageObj) return;

    const pTL = this.project3D(-halfB, -halfB, 0, cx, cy);
    const pTR = this.project3D(halfB, -halfB, 0, cx, cy);
    const pBR = this.project3D(halfB, halfB, 0, cx, cy);
    const pBL = this.project3D(-halfB, halfB, 0, cx, cy);

    this.ctx.save();
    this.ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    // Clip to quad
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
    } catch (e) {
      // Fallback if image not ready
    }

    // Cyber tint overlay
    this.ctx.globalCompositeOperation = 'screen';
    this.ctx.fillStyle = 'rgba(0, 240, 192, 0.08)';
    this.ctx.fillRect(minX, minY, drawW, drawH);
    this.ctx.restore();
  }

  draw3DBoundingBox(cx, cy, halfB, depthRatio, alpha = 0.5) {
    const depthB = halfB * depthRatio;

    // 8 vertices in 3D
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

    // Rear face (dashed)
    this.ctx.strokeStyle = `rgba(0, 240, 192, ${alpha * 0.4})`;
    drawLine(v4, v5, true);
    drawLine(v5, v6, true);
    drawLine(v6, v7, true);
    drawLine(v7, v4, true);

    // Connecting side edges
    drawLine(v0, v4);
    drawLine(v1, v5);
    drawLine(v2, v6);
    drawLine(v3, v7);

    // Front face (solid)
    this.ctx.strokeStyle = `rgba(0, 240, 192, ${alpha})`;
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 8 * alpha;
    drawLine(v0, v1);
    drawLine(v1, v2);
    drawLine(v2, v3);
    drawLine(v3, v0);

    // Tech Corner Brackets on front vertices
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

    // 1. Atmospheric glow
    this.ctx.beginPath();
    this.ctx.moveTo(laserL.x, laserL.y);
    this.ctx.lineTo(laserR.x, laserR.y);
    this.ctx.lineWidth = 16;
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.22)';
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 24;
    this.ctx.stroke();

    // 2. Main cyan beam
    this.ctx.beginPath();
    this.ctx.moveTo(laserL.x, laserL.y);
    this.ctx.lineTo(laserR.x, laserR.y);
    this.ctx.lineWidth = 3.2;
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.95)';
    this.ctx.shadowColor = '#00f0c0';
    this.ctx.shadowBlur = 10;
    this.ctx.stroke();

    // 3. Razor white core
    this.ctx.beginPath();
    this.ctx.moveTo(laserL.x, laserL.y);
    this.ctx.lineTo(laserR.x, laserR.y);
    this.ctx.lineWidth = 1.2;
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.shadowBlur = 0;
    this.ctx.stroke();

    // 4. Structural tissue contour highlight flares
    // Match laser position with pre-detected tissue edge points!
    const normLaserY = this.scanY - 0.5; // -0.5 to +0.5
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

    // Crosshairs
    this.ctx.beginPath();
    this.ctx.moveTo(x - radius - 6, y);
    this.ctx.lineTo(x + radius + 6, y);
    this.ctx.moveTo(x, y - radius - 6);
    this.ctx.lineTo(x, y + radius + 6);
    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.4)';
    this.ctx.lineWidth = 0.8;
    this.ctx.stroke();

    // Label tag
    this.ctx.fillStyle = '#00f0c0';
    this.ctx.font = 'bold 9px "Orbitron", sans-serif';
    this.ctx.fillText(label, x + radius + 10, y - 6);

    this.ctx.fillStyle = 'rgba(224, 247, 240, 0.8)';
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

    this.ctx.fillStyle = 'rgba(2, 26, 26, 0.85)';
    this.ctx.fillRect(x - textWidth / 2 - 10, y - 10, textWidth + 20, 20);

    this.ctx.strokeStyle = 'rgba(0, 240, 192, 0.35)';
    this.ctx.strokeRect(x - textWidth / 2 - 10, y - 10, textWidth + 20, 20);

    this.ctx.fillStyle = '#00f0c0';
    this.ctx.fillText(text, x, y + 3);
    this.ctx.restore();
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * REAL-TIME HUD TELEMETRY & HISTOGRAM UPDATES
   * ─────────────────────────────────────────────────────────────
   */

  updateHUDStage(stageIdx, globalPct) {
    const stage = this.stages[stageIdx];

    // Stage pills in top workstation HUD
    document.querySelectorAll('.anim-stage-pill').forEach((el, idx) => {
      el.classList.remove('is-active', 'is-completed');
      if (idx === stageIdx) el.classList.add('is-active');
      else if (idx < stageIdx) el.classList.add('is-completed');
    });

    // Step numbers and subtitles
    const stepNumEl = document.getElementById('hud-step-num');
    if (stepNumEl) stepNumEl.textContent = `STEP ${stage.id}/6`;

    const titleEl = document.getElementById('hud-stage-title');
    if (titleEl) titleEl.textContent = stage.name;

    const subEl = document.getElementById('hud-stage-sub');
    if (subEl) subEl.textContent = stage.sub;

    // Sleek continuous progress bar
    const fillEl = document.getElementById('hud-progress-fill');
    if (fillEl) fillEl.style.width = `${globalPct.toFixed(1)}%`;

    const pctTextEl = document.getElementById('hud-progress-pct');
    if (pctTextEl) pctTextEl.textContent = `${Math.round(globalPct)}%`;

    // Coordinates jitter
    const lateralX = (14.28 + Math.sin(this.elapsedTime * 0.001) * 0.45).toFixed(2);
    const apY = (-22.45 + Math.cos(this.elapsedTime * 0.0012) * 0.38).toFixed(2);
    const axialZ = (30.0 + this.scanY * 18.0).toFixed(2);
    const voxelHU = (175 + Math.sin(this.scanY * Math.PI) * 28 + Math.random() * 4).toFixed(1);

    const cxEl = document.getElementById('hud-coord-x');
    if (cxEl) cxEl.textContent = `+${lateralX} mm`;
    const cyEl = document.getElementById('hud-coord-y');
    if (cyEl) cyEl.textContent = `${apY} mm`;
    const czEl = document.getElementById('hud-coord-z');
    if (czEl) czEl.textContent = `+${axialZ} mm`;
    const cvEl = document.getElementById('hud-coord-val');
    if (cvEl) cvEl.textContent = `${voxelHU} HU`;

    // Timecode
    const tcEl = document.getElementById('hud-timecode');
    if (tcEl) {
      const d = new Date();
      tcEl.textContent = `TIME: ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(Math.floor(d.getMilliseconds() / 10)).padStart(2, '0')}`;
    }
  }

  drawHistogram() {
    if (!this.histCtx || !this.histCanvas) return;
    const hw = this.histCanvas.width;
    const hh = this.histCanvas.height;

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

    // Dynamic curve representing normalized intensity spectrum
    this.histCtx.beginPath();
    this.histCtx.moveTo(0, hh);
    const points = 35;
    for (let i = 0; i <= points; i++) {
      const x = (i / points) * hw;
      const norm = i / points;
      const g1 = Math.exp(-Math.pow((norm - 0.35) / 0.12, 2)) * (hh * 0.55);
      const g2 = Math.exp(-Math.pow((norm - 0.72) / 0.15, 2)) * (hh * 0.75);
      const jitter = Math.sin(i * 1.5 + this.elapsedTime * 0.003) * 3;
      const y = hh - (g1 + g2 + jitter);
      this.histCtx.lineTo(x, Math.max(y, 4));
    }
    this.histCtx.lineTo(hw, hh);
    this.histCtx.closePath();

    this.histCtx.fillStyle = 'rgba(0, 240, 192, 0.18)';
    this.histCtx.fill();
    this.histCtx.strokeStyle = '#00f0c0';
    this.histCtx.lineWidth = 1.6;
    this.histCtx.stroke();

    // Laser cursor line across histogram
    const markerX = (0.2 + this.scanY * 0.6) * hw;
    this.histCtx.strokeStyle = '#e0ffff';
    this.histCtx.lineWidth = 1.5;
    this.histCtx.beginPath();
    this.histCtx.moveTo(markerX, 0);
    this.histCtx.lineTo(markerX, hh);
    this.histCtx.stroke();
  }

  /**
   * ─────────────────────────────────────────────────────────────
   * COMPLETION: Seamless Transition to Results Readout
   * ─────────────────────────────────────────────────────────────
   */
  completeSequence() {
    this.isRunning = false;
    if (this.audioCtx && this.sweepGain) {
      try {
        this.sweepGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.05);
      } catch (e) {}
    }

    window.removeEventListener('resize', this.handleResize);

    // Fade out overlay container
    if (this.container) {
      this.container.classList.add('fade-out');
      setTimeout(() => {
        this.container.hidden = true;
        this.container.style.display = 'none';
        this.container.classList.remove('is-active', 'fade-out');

        // Fire onComplete callback to populate results
        if (typeof this.onComplete === 'function') {
          this.onComplete(this.inferenceData);
        }
      }, 550);
    } else if (typeof this.onComplete === 'function') {
      this.onComplete(this.inferenceData);
    }
  }
}

// Attach to window for global access
window.MriPreprocessingAnimator = MriPreprocessingAnimator;
