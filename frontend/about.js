/**
 * ═══════════════════════════════════════════════════════════════════
 * ALZHEIMER'S XRAI NEURO-TERMINAL — ABOUT PROJECT CONTENT & CONTROLLER
 * Holds all structured copy, UI showcase assets, technology definitions,
 * and rendering logic outside of about.html.
 * ═══════════════════════════════════════════════════════════════════
 */

(function () {
  const ABOUT_CONTENT = {
    hero: {
      subtitle: 'N E U R O - D I A G N O S T I C \u00A0 T E R M I N A L \u00A0 // \u00A0 v 3 . 1',
      titleHtml: 'ABOUT THE<br>PROJECT',
      tagline:
        "Leakage-audited Alzheimer's MRI severity classification with regional context, calibrated confidence, and explainable XRAI overlays.",
    },

    footer:
      "Alzheimer's XRAI Neuro-Terminal v3.1 · Confidence values are temperature-scaled (T = 1.2445). Research & education use only.",

    section1: {
      id: 'what-is-this-project',
      title: '01 · What Is This Project?',
      badge: 'Overview & Purpose',
      leadHtml:
        "<strong>Alzheimer's XRAI Neuro-Terminal</strong> is a deep learning and medical-imaging web application built to classify 2D axial brain MRI slices (<code>176×208</code> grayscale JPEGs) into four dementia-severity classes: <strong>NonDemented</strong> (3,200 scans), <strong>VeryMildDemented</strong> (2,240 scans), <strong>MildDemented</strong> (896 scans), and <strong>ModerateDemented</strong> (64 scans).",
      bodyHtml:
        'Standard CNNs compress a <code>224×224</code> MRI down to a coarse <code>7×7</code> feature grid and average across all positions, making it hard to localize small anatomical cues—while naive dataset splitting allows visually similar slices from the <strong>6,400</strong> source originals (and <strong>33,984</strong> augmented copies) to leak across training and test sets. Referring to the companion study <em>"Regional Context for Alzheimer\'s MRI Severity Classification with ConvNeXt-Tiny"</em> and extending Aksoy &amp; Daou (2025), this project eliminates train-before-augment leakage, explores multi-view regional context (whole image + 8 geometric crops fused by self-attention) alongside <code>ShuffleNetV2 + Transformer</code> and <code>MobileNetV3-Large</code>, applies validation temperature scaling (<code>T = 1.2445</code>), and provides an interactive diagnostic console with XRAI visual explanations.',
      workstation: {
        imgSrc: 'neuro-workstation-render.jpg',
        imgAlt: 'Neuro-Diagnostic Workstation MRI and XRAI Console Interface',
        title: 'Neuro-Diagnostic Workstation UI',
        subtitle: 'Real-time MRI preprocessing, calibrated staging & XRAI overlays',
        chip: '4-Class Staging',
      },
      mriSamples: [
        {
          imgSrc: 'samples/sample_nondemented.jpg',
          imgAlt: 'NonDemented axial brain MRI slice',
          label: 'NonDemented',
          count: '3,200 scans',
        },
        {
          imgSrc: 'samples/sample_verymild.jpg',
          imgAlt: 'VeryMildDemented axial brain MRI slice',
          label: 'VeryMild',
          count: '2,240 scans',
        },
        {
          imgSrc: 'samples/sample_mild.jpg',
          imgAlt: 'MildDemented axial brain MRI slice',
          label: 'MildDemented',
          count: '896 scans',
        },
        {
          imgSrc: 'samples/sample_moderate.jpg',
          imgAlt: 'ModerateDemented axial brain MRI slice',
          label: 'Moderate',
          count: '64 scans',
        },
      ],
      auditStats: [
        {
          value: '6,400',
          labelHtml: 'Unique Original MRI Scans<br>(4 Severity Folders)',
        },
        {
          value: '200 Groups',
          labelHtml: 'Similarity Components<br>(32 Slices Each @ 0.98)',
        },
        {
          value: '0 / 928',
          labelHtml: 'Grouped Test Overlap<br>(Down From 960 / 960)',
        },
        {
          value: 'T = 1.2445',
          labelHtml: 'Post-Hoc Temperature<br>(960 Validation Scans)',
        },
      ],
      highlights: [
        {
          icon: '🛡️',
          title: 'Leakage-Audited Splitting',
          bodyHtml:
            'Splits the 6,400 original scans before augmentation—using both image-level stratification and similarity-graph group isolation (142 train / 29 val / 29 test groups) so visually related slices stay separated.',
        },
        {
          icon: '🔬',
          title: 'Regional & Hybrid Attention',
          bodyHtml:
            'Evaluates both whole-image backbones (<code>MobileNetV3-Large</code>, <code>ConvNeXt-Tiny</code>) and attention-fused architectures (9-view regional <code>ConvNeXt-Tiny</code> with 8 geometric crops and <code>ShuffleNetV2 + Transformer</code>).',
        },
        {
          icon: '🧠',
          title: 'Calibrated XRAI Console',
          bodyHtml:
            'Pairs temperature-scaled confidence scores with an interactive web terminal featuring clinical login, 1-click MRI presets, 6-stage preprocessing visualization, and XRAI saliency overlays.',
        },
      ],
    },

    section2: {
      id: 'how-it-works',
      title: '02 · How It Works',
      badge: 'Application & Model Pipeline',
      leadHtml:
        'The system combines an interactive clinical web workflow in the browser and Node.js server with a leakage-free PyTorch modeling pipeline for training, regional feature fusion, and confidence calibration.',
      visualBanners: [
        {
          type: 'grid',
          imgSrc: 'samples/sample_mild.jpg',
          imgAlt: 'Axial MRI slice divided into spatial patch grid',
          title: '7×7 Spatial Tokens & Geometric Crops',
          body: 'Each normalized 224×224 MRI slice is tokenized into a 7×7 grid (or paired with 8 Otsu-derived inner/outer brain crops) so local structures retain fine-grained focus.',
        },
        {
          type: 'brain',
          imgSrc: 'brain.png',
          imgAlt: 'Glowing neural network brain visualization',
          title: 'Self-Attention Fusion & XRAI Attribution',
          body: 'Transformer self-attention combines regional context with the whole-brain view, while calibrated softmax (T = 1.2445) and XRAI overlays highlight key brain regions.',
        },
      ],
      consoleSublabel: 'Interactive Web Console Workflow',
      consoleSteps: [
        {
          num: 'STEP 01',
          icon: '🔑',
          title: 'Clinical Authentication',
          bodyHtml:
            'Users register or sign in via email/mobile and passkey. The backend server verifies credentials with <code>bcryptjs</code> against MongoDB and issues a session token.',
        },
        {
          num: 'STEP 02',
          icon: '🖼️',
          title: 'MRI Upload or Preset',
          bodyHtml:
            'On the Diagnostic Console, authenticated users drag-and-drop an axial T1/T2 MRI image (JPG / PNG) or load one of the 4 built-in sample MRI slices.',
        },
        {
          num: 'STEP 03',
          icon: '⚙️',
          title: '6-Stage Preprocessing',
          bodyHtml:
            'The MRI is resized to <code>224×224</code> while the workstation animates Ingestion, Z-Score Normalization, 7×7 Patch Tokenization (49 tokens), Morphology, Transformer Attention, and Resolution.',
        },
        {
          num: 'STEP 04',
          icon: '📊',
          title: 'Calibrated XRAI Readout',
          bodyHtml:
            'Morphological analysis and temperature-scaled probabilities (<code>T = 1.2445</code>) predict the dementia stage. Selecting <strong>Classify + XRAI</strong> generates a Jet heatmap and top ~2% salient-region mask.',
        },
        {
          num: 'STEP 05',
          icon: '💾',
          title: 'Scan History Storage',
          bodyHtml:
            'Predictions, probability distributions, and XRAI flags are posted to <code>/api/scans</code> (and <code>/api/predict</code> / <code>/api/explain</code>) and stored in MongoDB for <code>/api/stats</code>, with in-memory fallback offline.',
        },
      ],
      trainingSublabel: 'Leakage-Free & Regional Context Training Pipeline',
      trainingSteps: [
        {
          num: 'STAGE A',
          icon: '🧩',
          title: 'Similarity-Safe Partitioning',
          bodyHtml:
            'The data-splitting pipeline partitions the 6,400 originals before augmentation; the similarity-graph audit groups <code>44×52</code> thumbnails (cosine similarity ≥ <code>0.98</code>) into 200 components so related slices never cross train/val/test boundaries.',
        },
        {
          num: 'STAGE B',
          icon: '📐',
          title: 'Geometric Region Extraction',
          bodyHtml:
            'Multi-level Otsu thresholding, largest-component masking, symmetry midline search, and 1-pixel disk erosion divide the foreground into 8 regions (left/right × upper/lower × inner/outer) plus the whole MRI (9 views), with train-only augmentation (flip swaps side ID).',
        },
        {
          num: 'STAGE C',
          icon: '🧬',
          title: 'Backbone + Self-Attention',
          bodyHtml:
            'A shared encoder (<code>ConvNeXt-Tiny</code> yielding <code>7×7×768</code> → <code>256</code>-d vectors, or <code>ShuffleNetV2</code> 49 spatial tokens → <code>512</code>-d) feeds a pre-norm Transformer encoder (4-head attention over 9 views in ConvNeXt-Tiny; 8-head over 50 tokens in ShuffleNetV2+Transformer).',
        },
        {
          num: 'STAGE D',
          icon: '⚖️',
          title: 'Weighted Loss & Calibration',
          bodyHtml:
            'Models train with class-weighted cross-entropy (addressing the 64-scan <code>ModerateDemented</code> class), AdamW + cosine decay, macro-F1 checkpoint selection, and post-hoc validation temperature scaling.',
        },
      ],
    },

    section3: {
      id: 'technology-stack',
      title: '03 · Technology Stack Used',
      badge: 'Verified Codebase & Reference Stack',
      categories: [
        {
          icon: '🖥️',
          name: 'Frontend',
          items: [
            {
              name: 'HTML5',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 3h16l-1.5 15.5L12 21l-6.5-2.5L4 3z" /><path d="M8 8h8l-.4 4H9.5l.3 3 2.2.7 2.2-.7.2-1.8" /></svg>',
              descHtml: 'Structures the front page, diagnostic console, login/signup portals, 3D brain visualizer, and this About page.',
            },
            {
              name: 'CSS3',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 3h16l-1.5 15.5L12 21l-6.5-2.5L4 3z" /><path d="M8 8h8l-6 4h5.5l-.4 3.2L12 16l-3.1-.8" /></svg>',
              descHtml: 'Implements the cyber neuro-terminal design system, glassmorphic cards, HUD brackets, CRT scanlines, and responsive grids.',
            },
            {
              name: 'JavaScript & Canvas 2D',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M10 9v6a2 2 0 0 1-2 2H7" /><path d="M14 15.5c.5.7 1.3 1 2.2 1 1.3 0 2.3-.7 2.3-1.8 0-1-.7-1.5-2-2l-.8-.3c-1-.4-1.5-.9-1.5-1.7 0-1 .9-1.7 2-1.7.9 0 1.6.3 2 .9" /></svg>',
              descHtml: 'Powers client-side MRI analysis, the 6-stage workstation animation, authentication workflows, and interactive brain physics.',
            },
          ],
        },
        {
          icon: '⚡',
          name: 'Backend',
          items: [
            {
              name: 'Node.js (Built-in HTTP)',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 20 6.5 20 17.5 12 22 4 17.5 4 6.5 12 2" /><path d="M9 15V9l6 6V9" /></svg>',
              descHtml: 'Runs the application server with built-in Node modules to serve static views and REST endpoints (<code>/api/auth/*</code>, <code>/api/scans</code>, <code>/api/stats</code>, <code>/api/health</code>).',
            },
            {
              name: 'bcryptjs & Node Crypto',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /><circle cx="12" cy="15.5" r="1" /></svg>',
              descHtml: 'Secures clinician passkeys with bcrypt hashing, migrates legacy credentials, and generates session tokens.',
            },
            {
              name: 'dotenv',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3" /><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></svg>',
              descHtml: 'Loads environment configuration for custom server ports and database connection strings.',
            },
          ],
        },
        {
          icon: '🗄️',
          name: 'Database',
          items: [
            {
              name: 'MongoDB',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2c3.5 3.5 5 6.8 5 10.2 0 3.7-2.2 6.8-5 8.8-2.8-2-5-5.1-5-8.8C7 8.8 8.5 5.5 12 2z" /><path d="M12 10v11" /></svg>',
              descHtml: 'Local document database (<code>alzheimers_mri</code>) storing clinician accounts and diagnostic scan records.',
            },
            {
              name: 'Mongoose ODM',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" /><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></svg>',
              descHtml: 'Manages <code>User</code> and <code>Scan</code> schemas, pre-save hooks, and stats aggregations via the database controller.',
            },
            {
              name: 'In-Memory Cache Fallback',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16v10H4z" /><path d="M8 12h8M8 15h5" /></svg>',
              descHtml: 'Retains diagnostic scan records in memory inside the backend server when MongoDB is unavailable.',
            },
          ],
        },
        {
          icon: '🧠',
          name: 'AI / ML & Explainability',
          items: [
            {
              name: 'PyTorch, Torchvision & timm',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3a9 9 0 1 0 6.4 15.4" /><path d="M15 5.5 17.5 3" /><circle cx="15" cy="9" r="1.5" /></svg>',
              descHtml: 'Supports <code>ConvNeXt-Tiny</code> (global &amp; 9-view regional attention), <code>ShuffleNetV2 + Transformer</code>, <code>MobileNetV3-Large</code>, ViT, and Swin.',
            },
            {
              name: 'NumPy, SciPy & Pillow',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg>',
              descHtml: 'Drives stratified &amp; similarity-graph splits, Otsu thresholding + morphological region masks, channel stats, and AdamW/cosine training.',
            },
            {
              name: 'XRAI & Temperature Scaling',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12c2.5-5 5.5-7 9-7s6.5 2 9 7c-2.5 5-5.5 7-9 7s-6.5-2-9-7z" /><circle cx="12" cy="12" r="3" /></svg>',
              descHtml: 'Produces saliency heatmaps and top ~2% salient-region contours alongside validation temperature calibration (<code>T = 1.2445</code>).',
            },
          ],
        },
        {
          icon: '🚀',
          name: 'Deployment & Runtime',
          items: [
            {
              name: 'Node.js CLI / npm Scripts',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="14" rx="2" /><path d="M7 9l3 3-3 3M12 15h5" /></svg>',
              descHtml: 'Launches the full application via <code>npm start</code> or <code>npm run dev</code> with automatic port fallback.',
            },
            {
              name: 'Static Host / Live Server',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>',
              descHtml: 'Runs standalone in any browser or VS Code Live Server directly from the web frontend without requiring Python at runtime.',
            },
            {
              name: 'Automated Node Test Suites',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 11l3 3L20 6" /><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></svg>',
              descHtml: 'Verifies MongoDB authentication workflows and the 6-stage MRI preprocessing animator end to end.',
            },
          ],
        },
      ],
    },

    section4: {
      id: 'uses-of-this-project',
      title: '04 · Uses of This Project',
      badge: 'Practical Applications',
      leadHtml:
        'Designed for research and education, the platform supports image-level dementia severity exploration, explainable regional/XRAI inspection, and leakage-audited medical-AI experimentation.',
      uses: [
        {
          icon: '🩺',
          title: 'Image-Level Dementia Severity Staging',
          body: 'Evaluates 2D axial brain MRI slices across four severity levels—Non-Demented, Very Mild, Mild, and Moderate—using custom uploads or built-in sample scans with temperature-scaled probabilities.',
          benefit: 'Benefit: Calibrated 4-class severity breakdown without 1.000 overconfidence',
        },
        {
          icon: '🔬',
          title: 'Regional & XRAI Visual Explainability',
          body: 'Pairs post-hoc XRAI attribution heatmaps and top ~2% salient-region contours in the console with geometric crop analysis (inner core median 79.4% vs. outer ring 39.8% mask occupancy) to highlight influential brain areas.',
          benefit: 'Benefit: Reveals where predictions originate instead of opaque scores',
        },
        {
          icon: '📚',
          title: 'Leakage-Audited Medical AI Benchmarking',
          body: 'Demonstrates how image-level vs. similarity-graph grouped splitting (reducing test-group overlap from 960/960 to 0/928) and macro-F1 / quadratic-weighted-kappa tracking prevent inflated Kaggle metrics.',
          benefit: 'Benefit: Teaches honest, reproducible evaluation on imbalanced MRI sets',
        },
        {
          icon: '🏥',
          title: 'Clinical Workstation & Audit Simulation',
          body: 'Provides an end-to-end authenticated neuro-diagnostic portal with clinician registration, real-time 6-stage MRI preprocessing animation, and MongoDB scan history logs.',
          benefit: 'Benefit: Ready-to-demonstrate full-stack medical imaging workflow',
        },
      ],
    },
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function hudCorners() {
    return `
      <div class="hud-corner hud-tl"></div>
      <div class="hud-corner hud-tr"></div>
      <div class="hud-corner hud-bl"></div>
      <div class="hud-corner hud-br"></div>
    `;
  }

  function renderHeroAndFooter() {
    const subEl = document.getElementById('about-hero-subtitle');
    const titleEl = document.getElementById('about-hero-title');
    const tagEl = document.getElementById('about-hero-tagline');
    const footEl = document.getElementById('about-footer');

    if (subEl) subEl.textContent = ABOUT_CONTENT.hero.subtitle;
    if (titleEl) titleEl.innerHTML = ABOUT_CONTENT.hero.titleHtml;
    if (tagEl) tagEl.textContent = ABOUT_CONTENT.hero.tagline;
    if (footEl) footEl.innerHTML = `<span>${escapeHtml(ABOUT_CONTENT.footer)}</span>`;
  }

  function renderSection1(s1) {
    const samplesHtml = s1.mriSamples
      .map(
        (m) => `
        <div class="mri-sample-card">
          <div class="mri-sample-img-wrap">
            <img src="${m.imgSrc}" alt="${escapeHtml(m.imgAlt)}" />
            <div class="mri-mini-scan" aria-hidden="true"></div>
          </div>
          <div class="mri-sample-meta">
            <strong>${escapeHtml(m.label)}</strong>
            <span>${escapeHtml(m.count)}</span>
          </div>
        </div>`
      )
      .join('');

    const statsHtml = s1.auditStats
      .map(
        (st) => `
        <div class="audit-stat">
          <div class="audit-stat-val">${escapeHtml(st.value)}</div>
          <div class="audit-stat-label">${st.labelHtml}</div>
        </div>`
      )
      .join('');

    const highlightsHtml = s1.highlights
      .map(
        (h) => `
        <div class="intro-card">
          <div class="intro-card-icon">${h.icon}</div>
          <h3>${escapeHtml(h.title)}</h3>
          <p class="about-body">${h.bodyHtml}</p>
        </div>`
      )
      .join('');

    return `
      <section class="panel about-section" id="${s1.id}">
        ${hudCorners()}
        <div class="section-header-row">
          <h2 class="panel-title">${escapeHtml(s1.title)}</h2>
          <span class="section-badge">${escapeHtml(s1.badge)}</span>
        </div>
        <p class="about-lead">${s1.leadHtml}</p>
        <p class="about-body">${s1.bodyHtml}</p>
        <div class="visual-showcase">
          <div class="workstation-preview">
            <img src="${s1.workstation.imgSrc}" alt="${escapeHtml(s1.workstation.imgAlt)}" />
            <div class="preview-sweep" aria-hidden="true"></div>
            <div class="workstation-caption">
              <div>
                <strong>${escapeHtml(s1.workstation.title)}</strong>
                <span>${escapeHtml(s1.workstation.subtitle)}</span>
              </div>
              <span class="live-chip"><span class="pulse-dot"></span> ${escapeHtml(s1.workstation.chip)}</span>
            </div>
          </div>
          <div class="mri-samples-grid" aria-label="Sample MRI dementia severity stages">
            ${samplesHtml}
          </div>
        </div>
        <div class="audit-strip">${statsHtml}</div>
        <div class="intro-grid">${highlightsHtml}</div>
      </section>
    `;
  }

  function renderWorkflowSteps(steps) {
    return steps
      .map(
        (step) => `
        <article class="workflow-step">
          <div class="workflow-top">
            <span class="workflow-num">${escapeHtml(step.num)}</span>
            <span class="workflow-icon">${step.icon}</span>
          </div>
          <h3>${escapeHtml(step.title)}</h3>
          <p>${step.bodyHtml}</p>
        </article>`
      )
      .join('');
  }

  function renderSection2(s2) {
    const bannersHtml = s2.visualBanners
      .map((b) => {
        const isBrain = b.type === 'brain';
        return `
          <div class="vp-card">
            <div class="vp-thumb-box${isBrain ? ' is-brain' : ''}">
              <img src="${b.imgSrc}" alt="${escapeHtml(b.imgAlt)}" />
              ${
                isBrain
                  ? ''
                  : '<div class="vp-grid-overlay" aria-hidden="true"></div><div class="mri-mini-scan" aria-hidden="true"></div>'
              }
            </div>
            <div class="vp-text">
              <h4>${escapeHtml(b.title)}</h4>
              <p>${escapeHtml(b.body)}</p>
            </div>
          </div>`;
      })
      .join('');

    return `
      <section class="panel about-section" id="${s2.id}">
        ${hudCorners()}
        <div class="section-header-row">
          <h2 class="panel-title">${escapeHtml(s2.title)}</h2>
          <span class="section-badge">${escapeHtml(s2.badge)}</span>
        </div>
        <p class="about-lead">${s2.leadHtml}</p>
        <div class="visual-pipeline-banner">${bannersHtml}</div>
        <div class="workflow-sublabel"><span>⚡</span> ${escapeHtml(s2.consoleSublabel)}</div>
        <div class="workflow-grid">${renderWorkflowSteps(s2.consoleSteps)}</div>
        <div class="workflow-sublabel"><span>🔬</span> ${escapeHtml(s2.trainingSublabel)}</div>
        <div class="workflow-grid is-4col">${renderWorkflowSteps(s2.trainingSteps)}</div>
      </section>
    `;
  }

  function renderSection3(s3) {
    const categoriesHtml = s3.categories
      .map((cat) => {
        const cardsHtml = cat.items
          .map(
            (item) => `
            <div class="tech-card">
              <div class="tech-logo" aria-hidden="true">${item.svg}</div>
              <div class="tech-info">
                <h4>${escapeHtml(item.name)}</h4>
                <p>${item.descHtml}</p>
              </div>
            </div>`
          )
          .join('');
        return `
          <div class="stack-category">
            <h3 class="stack-cat-title"><span>${cat.icon}</span> ${escapeHtml(cat.name)}</h3>
            <div class="tech-grid">${cardsHtml}</div>
          </div>`;
      })
      .join('');

    return `
      <section class="panel about-section" id="${s3.id}">
        ${hudCorners()}
        <div class="section-header-row">
          <h2 class="panel-title">${escapeHtml(s3.title)}</h2>
          <span class="section-badge">${escapeHtml(s3.badge)}</span>
        </div>
        <div class="stack-categories">${categoriesHtml}</div>
      </section>
    `;
  }

  function renderSection4(s4) {
    const usesHtml = s4.uses
      .map(
        (u) => `
        <article class="use-card">
          <div class="use-icon">${u.icon}</div>
          <div class="use-content">
            <h3>${escapeHtml(u.title)}</h3>
            <p>${escapeHtml(u.body)}</p>
            <span class="use-benefit">${escapeHtml(u.benefit)}</span>
          </div>
        </article>`
      )
      .join('');

    return `
      <section class="panel about-section" id="${s4.id}">
        ${hudCorners()}
        <div class="section-header-row">
          <h2 class="panel-title">${escapeHtml(s4.title)}</h2>
          <span class="section-badge">${escapeHtml(s4.badge)}</span>
        </div>
        <p class="about-lead">${s4.leadHtml}</p>
        <div class="uses-grid">${usesHtml}</div>
      </section>
    `;
  }

  function renderAboutSections() {
    const mainEl = document.getElementById('about-layout');
    if (!mainEl) return;

    mainEl.innerHTML = [
      renderSection1(ABOUT_CONTENT.section1),
      renderSection2(ABOUT_CONTENT.section2),
      renderSection3(ABOUT_CONTENT.section3),
      renderSection4(ABOUT_CONTENT.section4),
    ].join('');
  }

  function syncAboutAuthUI() {
    const container = document.getElementById('nav-auth-group');
    const pillNav = document.getElementById('pill-nav');
    const session = typeof NeuroAuth !== 'undefined' ? NeuroAuth.getCurrentSession() : null;

    if (session && session.user) {
      const displayName = escapeHtml(session.user.name || session.user.fullName || 'Clinician');
      if (pillNav) {
        pillNav.innerHTML = `
          <a href="index.html" class="pill-btn"><span class="icon">🧠</span>FRONT PAGE</a>
          <a href="about.html" class="pill-btn active"><span class="icon">📘</span>ABOUT PROJECT</a>
          <a href="console.html" class="pill-btn"><span class="icon">🔍</span>DIAGNOSTIC CONSOLE</a>
          <button type="button" class="pill-btn user-profile-trigger" style="border-color: rgba(0, 240, 192, 0.4); color: var(--accent-cyan); font-weight: 600; cursor: pointer;" title="Click to view user details"><span class="icon">👤</span>${displayName} (Details)</button>
          <button type="button" class="pill-btn" id="about-logout-btn" style="cursor: pointer;"><span class="icon">🚪</span>LOG OUT</button>
        `;
        document.getElementById('about-logout-btn')?.addEventListener('click', () => {
          NeuroAuth.clearSession();
          window.location.reload();
        });
      }

      if (container) {
        container.innerHTML = `
          <div class="nav-user-badge">
            <span class="user-profile-trigger" style="cursor: pointer; text-decoration: underline;" title="Click to view user details">👤 ${displayName}</span>
            <button class="nav-logout-btn" id="topbar-logout-btn" title="Sign out">[Sign Out]</button>
          </div>
        `;
        document.getElementById('topbar-logout-btn')?.addEventListener('click', () => {
          NeuroAuth.clearSession();
          window.location.reload();
        });
      }
    } else if (container) {
      container.innerHTML = `
        <a href="login.html" class="nav-auth-btn"><span>🔑</span> Log In</a>
        <a href="signup.html" class="nav-auth-btn"><span>👤</span> Sign Up</a>
      `;
    }
  }

  async function checkEngineStatus() {
    const statusDot = document.getElementById('model-status');
    const statusText = document.getElementById('model-status-text');
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = await res.json();
        const dbConnected = data.database?.includes('Connected') || data.mongodb?.connected;
        if (statusDot) statusDot.className = 'status-dot online';
        if (statusText) {
          statusText.textContent = `Diagnostic Engine Active // ${
            dbConnected ? 'Database: Connected' : 'Database: Offline'
          }`;
        }
        return;
      }
    } catch (err) {
      // Static mode fallback
    }
    if (statusDot) statusDot.className = 'status-dot online';
    if (statusText) statusText.textContent = 'Edge Diagnostic Engine // Local Standalone Mode';
  }

  function initScrollReveal() {
    const aboutSections = document.querySelectorAll('.about-section');
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08 }
      );
      aboutSections.forEach((sec) => observer.observe(sec));
    } else {
      aboutSections.forEach((sec) => sec.classList.add('is-visible'));
    }
  }

  renderHeroAndFooter();
  renderAboutSections();
  syncAboutAuthUI();
  checkEngineStatus();
  initScrollReveal();

  window.ABOUT_CONTENT = ABOUT_CONTENT;
})();
