/**
 * ═══════════════════════════════════════════════════════════════════
 * ALZHEIMER'S XRAI NEURO-TERMINAL — ABOUT PROJECT CONTENT & RENDERER
 * Documents the ConvNeXt-Tiny + Regional Transformer V3 architecture
 * and verified codebase technologies across 4 clean sections.
 * ═══════════════════════════════════════════════════════════════════
 */

(function () {
  const ABOUT_CONTENT = {
    hero: {
      subtitle: 'N E U R O - D I A G N O S T I C \u00A0 T E R M I N A L \u00A0 // \u00A0 V 3',
      titleHtml: 'XRAI – ALZHEIMER’S MRI<br>SEVERITY CLASSIFICATION',
      tagline:
        'Regional context research prototype pairing shared ConvNeXt-Tiny features (8 geometric crops + full MRI) with Regional Transformer V3.',
    },

    footer:
      'XRAI – Alzheimer’s MRI Severity Classification · ConvNeXt-Tiny + Regional Transformer V3 · Research & Educational Prototype Only.',

    section1: {
      id: 'what-is-this-project',
      title: '01 · What Is This Project?',
      badge: 'ConvNeXt-Tiny + Regional Transformer V3',
      leadHtml:
        '<strong>XRAI – Alzheimer’s MRI Severity Classification</strong> is an AI-powered research application designed to classify individual brain MRI images into four dataset categories using deep learning.',
      bodyHtml:
        'The project uses a regional feature extraction approach that processes both the complete MRI image and eight geometric crops. <code>ConvNeXt-Tiny</code> extracts deep features from these views, while <code>Regional Transformer V3</code> learns relationships between the resulting regional representations. The objective is to investigate whether combining global and regional MRI information can improve image-level classification.',
      disclaimer:
        'This application is a research and educational prototype. It is not a clinically validated diagnostic system and must not be used as a substitute for professional medical evaluation.',
      workstation: {
        imgSrc: 'neuro-workstation-render.jpg',
        imgAlt: 'XRAI Neuro-Diagnostic Workstation Interface',
        title: 'XRAI Research & Diagnostic Workspace',
        subtitle: 'Interactive MRI preprocessing pipeline, 9-view regional extraction & XRAI visualization',
        chip: '4 Dataset Classes',
      },
      mriSamples: [
        {
          imgSrc: 'samples/sample_nondemented.jpg',
          imgAlt: 'NonDemented MRI dataset slice',
          label: 'NonDemented',
          count: 'Class 0',
        },
        {
          imgSrc: 'samples/sample_verymild.jpg',
          imgAlt: 'VeryMildDemented MRI dataset slice',
          label: 'VeryMildDemented',
          count: 'Class 1',
        },
        {
          imgSrc: 'samples/sample_mild.jpg',
          imgAlt: 'MildDemented MRI dataset slice',
          label: 'MildDemented',
          count: 'Class 2',
        },
        {
          imgSrc: 'samples/sample_moderate.jpg',
          imgAlt: 'ModerateDemented MRI dataset slice',
          label: 'ModerateDemented',
          count: 'Class 3',
        },
      ],
    },

    section2: {
      id: 'how-it-works',
      title: '02 · How Does It Work?',
      badge: '8-Step Architecture Workflow',
      leadHtml:
        'Each uploaded MRI is resized to <code>224 × 224</code>, expanded into <strong>9 views</strong> (8 geometric crops + 1 full-image view), encoded by one shared <code>ConvNeXt-Tiny</code> backbone, projected to <code>256-d</code> tokens with learned region embeddings, mixed by a single-layer 4-head <strong>Regional Transformer V3</strong>, and classified from updated whole-image token <code>T8′</code>.',
      caption:
        'Connected ConvNeXt-Tiny + Regional Transformer V3 Dataflow (1 Shared Encoder · 1 Transformer Layer · 4 Heads · Readout T8′)',
      steps: [
        {
          num: 'STEP 1',
          icon: '🖼️',
          title: 'MRI Input',
          bodyHtml: 'The user uploads an individual axial brain MRI image (or selects a sample slice).',
        },
        {
          num: 'STEP 2',
          icon: '⚙️',
          title: 'Preprocessing',
          bodyHtml: 'Decoded to grayscale, normalized to <code>0–1</code>, resized to <code>224 × 224</code>, replicated to 3 channels, and ImageNet normalized.',
        },
        {
          num: 'STEP 3',
          icon: '🧩',
          title: 'Regional Crop Extraction',
          bodyHtml: 'Eight geometric crops (<code>Crop 0–7</code>) are extracted alongside the retained full MRI (<code>View 8</code>). <strong>Total views: 9.</strong>',
        },
        {
          num: 'STEP 4',
          icon: '🧬',
          title: 'ConvNeXt-Tiny Features',
          bodyHtml: 'One shared pretrained <code>ConvNeXt-Tiny</code> processes all 9 views (<code>56×56×96 → 7×7×768</code>) and outputs nine <code>768-d</code> vectors via GAP.',
        },
        {
          num: 'STEP 5',
          icon: '📐',
          title: 'Feature Projection',
          bodyHtml: 'Each vector projects from <code>768 → 256</code> dimensions; learned region embeddings are added to identify each token’s source view.',
        },
        {
          num: 'STEP 6',
          icon: '🔀',
          title: 'Regional Transformer V3',
          bodyHtml: '<strong>One</strong> Transformer layer with <strong>4 attention heads</strong> (<code>64-d</code>/head, FFN <code>256→1024→256</code>, dropout <code>0.1</code>) mixes the 9 tokens.',
        },
        {
          num: 'STEP 7',
          icon: '🎯',
          title: 'Classification Head',
          bodyHtml: 'Updated whole-image token <code>T8′</code> passes through dropout (<code>0.1</code>) and a linear classifier (<code>256 → 4</code>); Softmax computes probabilities.',
        },
        {
          num: 'STEP 8',
          icon: '📊',
          title: 'Prediction Result',
          bodyHtml: 'Displays the predicted class, four-class probabilities, confidence information, and supported XRAI visualization.',
        },
      ],
    },

    section3: {
      id: 'technology-stack',
      title: '03 · Technology Stack',
      badge: 'Verified Project Stack',
      categories: [
        {
          icon: '🖥️',
          name: 'Frontend (Web Workspace)',
          items: [
            {
              name: 'HTML5',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 3h16l-1.5 15.5L12 21l-6.5-2.5L4 3z" /><path d="M8 8h8l-.4 4H9.5l.3 3 2.2.7 2.2-.7.2-1.8" /></svg>',
              descHtml: 'Structures the console, authentication portals, interactive visualizer, and About Project pages.',
            },
            {
              name: 'CSS3 Design System',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 3h16l-1.5 15.5L12 21l-6.5-2.5L4 3z" /><path d="M8 8h8l-6 4h5.5l-.4 3.2L12 16l-3.1-.8" /></svg>',
              descHtml: 'Implements the responsive neuro-terminal HUD panels, glassmorphism, animations, and layout grids.',
            },
            {
              name: 'Vanilla JavaScript & Canvas 2D',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M10 9v6a2 2 0 0 1-2 2H7" /><path d="M14 15.5c.5.7 1.3 1 2.2 1 1.3 0 2.3-.7 2.3-1.8 0-1-.7-1.5-2-2l-.8-.3c-1-.4-1.5-.9-1.5-1.7 0-1 .9-1.7 2-1.7.9 0 1.6.3 2 .9" /></svg>',
              descHtml: 'Drives the 8-stage V3 architecture animation, MRI upload/XRAI rendering, and client API calls.',
            },
          ],
        },
        {
          icon: '⚡',
          name: 'Backend & Database',
          items: [
            {
              name: 'Node.js HTTP Server',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 20 6.5 20 17.5 12 22 4 17.5 4 6.5 12 2" /><path d="M9 15V9l6 6V9" /></svg>',
              descHtml: 'Serves the static frontend and REST endpoints (<code>/api/auth/*</code>, <code>/api/scans</code>, <code>/api/stats</code>, <code>/api/health</code>).',
            },
            {
              name: 'MongoDB & Mongoose',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" /><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></svg>',
              descHtml: 'Persists user accounts and diagnostic scan records via <code>User</code> and <code>Scan</code> schemas.',
            },
            {
              name: 'bcryptjs & dotenv',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /><circle cx="12" cy="15.5" r="1" /></svg>',
              descHtml: 'Provides bcrypt password hashing and environment-based deployment configuration.',
            },
          ],
        },
        {
          icon: '🧠',
          name: 'Deep Learning (Research & Training)',
          items: [
            {
              name: 'PyTorch, Torchvision & timm',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3a9 9 0 1 0 6.4 15.4" /><path d="M15 5.5 17.5 3" /><circle cx="15" cy="9" r="1.5" /></svg>',
              descHtml: 'Powers model training, evaluation, and checkpoints in <code>training/</code> alongside <code>ConvNeXt-Tiny</code>.',
            },
            {
              name: 'ConvNeXt-Tiny & Regional Transformer V3',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="7" r="2" /><circle cx="6" cy="17" r="2" /><circle cx="18" cy="12" r="2" /><path d="M8 8l8 3.5M8 16l8-3.5" /></svg>',
              descHtml: 'Shared <code>768-d</code> encoder + 1-layer, 4-head regional self-attention Transformer reading out token <code>T8′</code>.',
            },
            {
              name: 'NumPy, SciPy & Pillow',
              svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg>',
              descHtml: 'Handles MRI image decoding, numerical array processing, morphological operations, and temperature scaling.',
            },
          ],
        },
      ],
    },

    section4: {
      id: 'uses-of-this-project',
      title: '04 · Uses of the Project',
      badge: 'Research & Education Applications',
      leadHtml:
        'Built strictly for image-level experimentation, classroom demonstration, and research error analysis—not clinical diagnosis.',
      uses: [
        {
          icon: '🗂️',
          title: 'MRI Image Classification',
          body: 'Classifies individual brain MRI slices into four dataset categories: NonDemented, VeryMildDemented, MildDemented, and ModerateDemented.',
          benefit: '4-Class Image Categorization',
        },
        {
          icon: '🧩',
          title: 'Regional Feature Analysis',
          body: 'Combines representations from the complete MRI image (View 8) and eight geometric crops (Crop 0–7) using learned region embeddings.',
          benefit: '9-View Global + Local Context',
        },
        {
          icon: '🔬',
          title: 'AI-Assisted Research',
          body: 'Supports controlled experimentation investigating global and regional MRI representations within the ConvNeXt-Tiny + Regional Transformer V3 architecture.',
          benefit: 'Controlled Architecture Research',
        },
        {
          icon: '🎓',
          title: 'Educational Demonstration',
          body: 'Helps students understand deep learning concepts including MRI preprocessing, shared feature extraction, self-attention mechanisms, and Softmax classification.',
          benefit: 'Interactive Visual Learning',
        },
        {
          icon: '🔍',
          title: 'Model Interpretation',
          body: 'Provides the supported XRAI visualization features and class probability breakdowns to assist qualitative inspection and error analysis.',
          benefit: 'Transparent Error Inspection',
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

    return `
      <section class="panel about-section" id="${s1.id}">
        ${hudCorners()}
        <div class="section-header-row">
          <h2 class="panel-title">${escapeHtml(s1.title)}</h2>
          <span class="section-badge">${escapeHtml(s1.badge)}</span>
        </div>
        <p class="about-lead">${s1.leadHtml}</p>
        <p class="about-body">${s1.bodyHtml}</p>
        <div class="research-disclaimer" role="note">
          <strong>Disclaimer:</strong> ${escapeHtml(s1.disclaimer)}
        </div>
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
          <div class="mri-samples-grid" aria-label="Four dataset classification categories">
            ${samplesHtml}
          </div>
        </div>
      </section>
    `;
  }

  function renderArchitectureSvgDiagram() {
    return `
      <div class="arch-diagram-card" role="img" aria-label="ConvNeXt-Tiny plus Regional Transformer V3 connected architecture diagram">
        <svg viewBox="0 0 980 150" style="width:100%; min-width:680px; height:auto; display:block;" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <marker id="arrowCyan" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#00f0c0" />
            </marker>
          </defs>
          <!-- Nodes -->
          <rect x="10" y="34" width="125" height="72" rx="10" fill="rgba(0,240,192,0.08)" stroke="#00f0c0" stroke-width="1.4"/>
          <text x="72" y="64" fill="#fff" font-size="12" font-weight="700" text-anchor="middle" font-family="Orbitron, sans-serif">MRI Input</text>
          <text x="72" y="84" fill="#9ee7db" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">224×224×3</text>

          <line x1="135" y1="70" x2="165" y2="70" stroke="#00f0c0" stroke-width="1.6" marker-end="url(#arrowCyan)"/>

          <rect x="168" y="28" width="142" height="84" rx="10" fill="rgba(0,240,192,0.08)" stroke="#00f0c0" stroke-width="1.4"/>
          <text x="239" y="56" fill="#fff" font-size="12" font-weight="700" text-anchor="middle" font-family="Orbitron, sans-serif">9 Views</text>
          <text x="239" y="75" fill="#9ee7db" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">8 Geometric Crops</text>
          <text x="239" y="92" fill="#00f0c0" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">+ Full View 8</text>

          <line x1="310" y1="70" x2="340" y2="70" stroke="#00f0c0" stroke-width="1.6" marker-end="url(#arrowCyan)"/>

          <rect x="343" y="24" width="160" height="92" rx="10" fill="rgba(0,240,192,0.12)" stroke="#00f0c0" stroke-width="1.6"/>
          <text x="423" y="52" fill="#00f0c0" font-size="11" font-weight="700" text-anchor="middle" font-family="Orbitron, sans-serif">Shared ConvNeXt-Tiny</text>
          <text x="423" y="72" fill="#fff" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">Stem 56×56×96 → 7×7×768</text>
          <text x="423" y="92" fill="#9ee7db" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">GAP → 9 × 768-d</text>

          <line x1="503" y1="70" x2="533" y2="70" stroke="#00f0c0" stroke-width="1.6" marker-end="url(#arrowCyan)"/>

          <rect x="536" y="28" width="136" height="84" rx="10" fill="rgba(0,240,192,0.08)" stroke="#00f0c0" stroke-width="1.4"/>
          <text x="604" y="56" fill="#fff" font-size="11" font-weight="700" text-anchor="middle" font-family="Orbitron, sans-serif">Projection</text>
          <text x="604" y="75" fill="#9ee7db" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">Linear 768 → 256</text>
          <text x="604" y="92" fill="#ffb703" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">+ Region Emb (0–8)</text>

          <line x1="672" y1="70" x2="702" y2="70" stroke="#00f0c0" stroke-width="1.6" marker-end="url(#arrowCyan)"/>

          <rect x="705" y="20" width="152" height="100" rx="10" fill="rgba(0,240,192,0.14)" stroke="#00f0c0" stroke-width="1.8"/>
          <text x="781" y="47" fill="#00f0c0" font-size="11" font-weight="700" text-anchor="middle" font-family="Orbitron, sans-serif">Transformer V3</text>
          <text x="781" y="66" fill="#fff" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">1 Layer · 4 Heads (64d)</text>
          <text x="781" y="84" fill="#9ee7db" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">FFN 256→1024→256</text>
          <text x="781" y="102" fill="#ffb703" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">Select Updated T8′</text>

          <line x1="857" y1="70" x2="885" y2="70" stroke="#00f0c0" stroke-width="1.6" marker-end="url(#arrowCyan)"/>

          <rect x="888" y="32" width="84" height="76" rx="10" fill="rgba(0,240,192,0.2)" stroke="#ffffff" stroke-width="1.6"/>
          <text x="930" y="60" fill="#fff" font-size="11" font-weight="700" text-anchor="middle" font-family="Orbitron, sans-serif">Softmax</text>
          <text x="930" y="79" fill="#00f0c0" font-size="10" text-anchor="middle" font-family="IBM Plex Mono, monospace">256 → 4</text>
          <text x="930" y="95" fill="#9ee7db" font-size="9" text-anchor="middle" font-family="IBM Plex Mono, monospace">4 Classes</text>
        </svg>
        <p class="arch-diagram-caption">${escapeHtml(ABOUT_CONTENT.section2.caption)}</p>
      </div>
    `;
  }

  function renderSection2(s2) {
    const stepsHtml = s2.steps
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

    return `
      <section class="panel about-section" id="${s2.id}">
        ${hudCorners()}
        <div class="section-header-row">
          <h2 class="panel-title">${escapeHtml(s2.title)}</h2>
          <span class="section-badge">${escapeHtml(s2.badge)}</span>
        </div>
        <p class="about-lead">${s2.leadHtml}</p>
        ${renderArchitectureSvgDiagram()}
        <div class="workflow-grid is-4col">${stepsHtml}</div>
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
        <div class="uses-grid is-5card">${usesHtml}</div>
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
          statusText.textContent = `Diagnostic Engine Active // ${dbConnected ? 'Database: Connected' : 'Database: Offline'}`;
        }
        return;
      }
    } catch (_) {}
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
