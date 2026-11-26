/* ═══════════════════════════════════════════════════════════════════
   NEURO-DIAGNOSTIC AUTHENTICATION CONTROLLER (auth.js)
   Connected to Local MongoDB Database via /api/auth REST endpoints.
   MongoDB is the Single Source of Truth for Clinical Clearance.
   ═══════════════════════════════════════════════════════════════════ */

const STORAGE_SESSION_KEY = 'xrai_neuro_active_session_v2';

// Documented default clinician accounts for reference and test fill
const DEFAULT_ACCOUNTS = [
  {
    id: 'CLIN-8821',
    name: 'Dr. Eleanor Vance',
    email: 'dr.vance@neuro.org',
    mobile: '9876543210',
    clearanceLevel: 'LEVEL 3 (CLINICAL)',
  },
  {
    id: 'RES-4402',
    name: 'Utkarsh Jha',
    email: 'u.jha@kmit-neuro.edu',
    mobile: '9848012345',
    clearanceLevel: 'LEVEL 3 (RESEARCH LAB)',
  },
];

// Clean legacy user storage so cached client lists never interfere with MongoDB
function initUserStore() {
  try {
    localStorage.removeItem('xrai_neuro_registered_users_v2');
    localStorage.removeItem('xrai_neuro_registered_users');
  } catch (e) {}
}

function getAllUsers() {
  return DEFAULT_ACCOUNTS;
}

// ── Session Management (Client UI State Only) ──

function getCurrentSession() {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function setSession(user, remember = true, explicitToken = null) {
  const session = {
    user: {
      id: user.id || 'CLIN-' + Math.floor(1000 + Math.random() * 9000),
      name: user.name,
      email: user.email,
      mobile: user.mobile || '',
      clearanceLevel: user.clearanceLevel || user.clearance_level || 'LEVEL 3 (CLINICAL)',
    },
    token: explicitToken || ('XRAI-' + Math.random().toString(36).substring(2, 10).toUpperCase() + '-' + Date.now()),
    loggedInAt: new Date().toISOString(),
    remember,
  };
  localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
  return session;
}

function clearSession() {
  localStorage.removeItem(STORAGE_SESSION_KEY);
}

// ── MongoDB Authentication APIs ──

async function authenticateAsync(identifier, password, remember = true) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      const session = setSession(data.user, remember, data.token);
      return { success: true, user: session.user, source: data.source || 'Database' };
    } else {
      return {
        success: false,
        error: data.detail || (res.status === 503 ? 'Database Offline: Database service is not accessible.' : 'Access Denied: Invalid clinical credentials.'),
      };
    }
  } catch (netErr) {
    return {
      success: false,
      error: 'Network Error: Cannot connect to Neuro-Terminal server. Ensure node server.js is running.',
    };
  }
}

async function registerAsync(userData) {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      const session = setSession(data.user, true, data.token);
      return { success: true, user: session.user, source: data.source || 'Database' };
    } else {
      return {
        success: false,
        error: data.detail || (res.status === 503 ? 'Database Offline: Database service is not accessible.' : 'Registration failed.'),
      };
    }
  } catch (netErr) {
    return {
      success: false,
      error: 'Network Error: Cannot connect to Neuro-Terminal server. Ensure node server.js is running.',
    };
  }
}

// Request verified email OTP for passkey reset
async function requestResetOtpAsync(email) {
  try {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      return { success: true, message: data.message, debug_otp: data.debug_otp };
    } else {
      return { success: false, error: data.detail || 'Failed to dispatch passkey reset OTP.' };
    }
  } catch (netErr) {
    return {
      success: false,
      error: 'Network Error: Cannot connect to server. Ensure node server.js is running.',
    };
  }
}

// Verify email OTP and set new passkey
async function resetPasswordAsync(email, otp, newPassword) {
  try {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, newPassword }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      return { success: true, message: data.message };
    } else {
      return { success: false, error: data.detail || 'Failed to reset passkey.' };
    }
  } catch (netErr) {
    return {
      success: false,
      error: 'Network Error: Cannot connect to server. Ensure node server.js is running.',
    };
  }
}

async function checkDatabaseHealth() {
  try {
    const res = await fetch('/api/health');
    if (res.ok) return await res.json();
  } catch (e) {
    return null;
  }
}

// ── Password Strength / Entropy Analyzer ──
function calculatePasswordStrength(pass) {
  if (!pass) {
    return { score: 0, label: 'AWAITING KEY', class: '' };
  }

  let score = 0;
  if (pass.length >= 6) score++;
  if (pass.length >= 9) score++;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score++;
  if (/[0-9]/.test(pass) || /[^A-Za-z0-9]/.test(pass)) score++;

  if (score <= 1) {
    return { score: 1, label: 'WEAK CIPHER', class: 'active-weak' };
  } else if (score === 2) {
    return { score: 2, label: 'MODERATE KEY', class: 'active-fair' };
  } else if (score === 3) {
    return { score: 3, label: 'STRONG SHA-256', class: 'active-strong' };
  } else {
    return { score: 4, label: 'SCAN-GRADE QUANTUM KEY', class: 'active-secure' };
  }
}

// ── Toast Notification Dispatcher ──
function showToast(message, type = 'info') {
  let toast = document.getElementById('auth-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'auth-toast';
    toast.className = 'auth-toast';
    document.body.appendChild(toast);
  }

  let icon = '⚡';
  if (type === 'error') icon = '⚠️';
  if (type === 'success') icon = '✓';
  if (type === 'warning') icon = 'ℹ️';

  toast.className = `auth-toast show ${type ? 'toast-' + type : ''}`;
  toast.innerHTML = `<span class="toast-icon">${icon}</span> <span>${message}</span>`;

  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 4500);
}

// ── Terminal Output Streamer ──
function updateTerminal(msg, isTyping = true) {
  const terminalText = document.getElementById('terminal-text');
  if (!terminalText) return;

  if (!isTyping) {
    terminalText.textContent = msg;
    return;
  }

  let i = 0;
  terminalText.textContent = '';
  const timer = setInterval(() => {
    if (i < msg.length) {
      terminalText.textContent += msg.charAt(i);
      i++;
    } else {
      clearInterval(timer);
    }
  }, 12);
}

// ── Quick Fill Demo Credentials ──
function fillDemoCredentials(identifier, password) {
  const identifierInput = document.getElementById('login-identifier');
  const passInput = document.getElementById('login-password');

  if (identifierInput) {
    identifierInput.value = identifier;
    identifierInput.dispatchEvent(new Event('input'));
  }
  if (passInput) {
    passInput.value = password;
    passInput.dispatchEvent(new Event('input'));
  }

  showToast(`Loaded demo credentials for [${identifier}]`, 'success');
  updateTerminal(`CREDENTIALS AUTO-LOADED FOR [${identifier.toUpperCase()}]`);
}

// ── Modal Handling ──
function openModal(title, text) {
  let overlay = document.getElementById('auth-modal-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'auth-modal-overlay';
    overlay.className = 'auth-modal-overlay';
    overlay.innerHTML = `
      <div class="auth-modal">
        <h3 class="auth-modal-title" id="modal-title"></h3>
        <p class="auth-modal-body" id="modal-body"></p>
        <div style="text-align: right; margin-top: 1rem;">
          <button type="button" class="auth-modal-btn" onclick="NeuroAuth.closeModal()">ACKNOWLEDGE // CLOSE</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
  }

  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').textContent = text;
  overlay.classList.add('active');
}

function closeModal() {
  const overlay = document.getElementById('auth-modal-overlay');
  if (overlay) overlay.classList.remove('active');
}

// ── Clinician Profile / User Details Dossier Modal ──
function injectDossierStyles() {
  if (document.getElementById('user-dossier-styles')) return;
  const style = document.createElement('style');
  style.id = 'user-dossier-styles';
  style.textContent = `
    .user-dossier-overlay {
      position: fixed;
      inset: 0;
      background: rgba(1, 15, 15, 0.85);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      z-index: 10000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .user-dossier-overlay.active {
      opacity: 1;
      pointer-events: auto;
    }
    .user-dossier-card {
      background: rgba(2, 26, 26, 0.96);
      border: 1px solid #00f0c0;
      border-radius: 14px;
      box-shadow: 0 25px 60px rgba(0, 0, 0, 0.9), 0 0 35px rgba(0, 240, 192, 0.35);
      padding: 2rem;
      max-width: 520px;
      width: 100%;
      position: relative;
      font-family: 'IBM Plex Mono', monospace;
      color: #e0f7f0;
      transform: scale(0.95);
      transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .user-dossier-overlay.active .user-dossier-card {
      transform: scale(1);
    }
    .dossier-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid rgba(0, 240, 192, 0.2);
      padding-bottom: 0.85rem;
      margin-bottom: 1.25rem;
    }
    .dossier-protocol {
      font-size: 0.72rem;
      letter-spacing: 0.25em;
      color: rgba(0, 240, 192, 0.75);
    }
    .dossier-close-btn {
      background: transparent;
      border: none;
      color: #00f0c0;
      font-size: 1.4rem;
      cursor: pointer;
      line-height: 1;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      transition: all 0.2s ease;
    }
    .dossier-close-btn:hover {
      background: rgba(0, 240, 192, 0.15);
      color: #fff;
    }
    .dossier-user-row {
      display: flex;
      align-items: center;
      gap: 1.2rem;
      margin-bottom: 1.5rem;
      background: rgba(0, 240, 192, 0.05);
      border: 1px solid rgba(0, 240, 192, 0.2);
      border-radius: 10px;
      padding: 1rem;
    }
    .dossier-avatar {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: rgba(0, 240, 192, 0.12);
      border: 1px solid #00f0c0;
      box-shadow: 0 0 15px rgba(0, 240, 192, 0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.6rem;
      flex-shrink: 0;
    }
    .dossier-name {
      font-family: 'Orbitron', sans-serif;
      font-size: 1.2rem;
      font-weight: 700;
      color: #00f0c0;
      letter-spacing: 0.05em;
      margin-bottom: 0.25rem;
      line-height: 1.2;
    }
    .dossier-clearance {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.72rem;
      color: rgba(224, 247, 240, 0.7);
      letter-spacing: 0.08em;
    }
    .dossier-badge-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #00f0c0;
      box-shadow: 0 0 8px #00f0c0;
    }
    .dossier-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.85rem;
      margin-bottom: 1.6rem;
    }
    .dossier-field {
      background: rgba(0, 240, 192, 0.03);
      border: 1px solid rgba(0, 240, 192, 0.15);
      border-radius: 8px;
      padding: 0.65rem 0.85rem;
    }
    .dossier-label {
      font-size: 0.65rem;
      color: rgba(0, 240, 192, 0.65);
      letter-spacing: 0.08em;
      margin-bottom: 0.3rem;
    }
    .dossier-val {
      font-size: 0.82rem;
      color: #e0f7f0;
      word-break: break-all;
    }
    .dossier-val.text-accent {
      color: #00f0c0;
    }
    .dossier-val.text-success {
      color: #00f0c0;
      font-weight: 600;
    }
    .dossier-footer {
      display: flex;
      gap: 0.75rem;
      justify-content: flex-end;
    }
    .dossier-btn {
      font-family: 'IBM Plex Mono', monospace;
      font-size: 0.78rem;
      letter-spacing: 0.06em;
      padding: 0.65rem 1.25rem;
      border-radius: 6px;
      cursor: pointer;
      transition: all 0.2s ease;
      font-weight: 600;
    }
    .dossier-btn-primary {
      background: rgba(0, 240, 192, 0.15);
      border: 1px solid #00f0c0;
      color: #00f0c0;
    }
    .dossier-btn-primary:hover {
      background: rgba(0, 240, 192, 0.3);
      color: #fff;
      box-shadow: 0 0 15px rgba(0, 240, 192, 0.4);
    }
    .dossier-btn-danger {
      background: rgba(255, 77, 109, 0.1);
      border: 1px solid rgba(255, 77, 109, 0.4);
      color: #ff758f;
    }
    .dossier-btn-danger:hover {
      background: rgba(255, 77, 109, 0.25);
      border-color: #ff4d6d;
      color: #fff;
      box-shadow: 0 0 15px rgba(255, 77, 109, 0.4);
    }
  `;
  document.head.appendChild(style);
}

function showUserDetailsModal(explicitUser = null) {
  injectDossierStyles();
  const session = getCurrentSession();
  const user = explicitUser || session?.user;
  if (!user) {
    showToast('No active clinical clearance found. Please log in.', 'warning');
    return;
  }

  let overlay = document.getElementById('user-dossier-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'user-dossier-overlay';
    overlay.className = 'user-dossier-overlay';
    document.body.appendChild(overlay);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeUserDetailsModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay.classList.contains('active')) {
        closeUserDetailsModal();
      }
    });
  }

  overlay.innerHTML = `
    <div class="user-dossier-card">
      <div class="hud-corner hud-tl"></div>
      <div class="hud-corner hud-tr"></div>
      <div class="hud-corner hud-bl"></div>
      <div class="hud-corner hud-br"></div>
      
      <div class="dossier-header">
        <div class="dossier-protocol">N E U R O - T E R M I N A L &nbsp; // &nbsp; C L I N I C I A N &nbsp; D O S S I E R</div>
        <button type="button" class="dossier-close-btn" onclick="NeuroAuth.closeUserDetailsModal()" aria-label="Close dossier">✕</button>
      </div>

      <div class="dossier-user-row">
        <div class="dossier-avatar">
          <span>👤</span>
        </div>
        <div class="dossier-user-info">
          <h2 class="dossier-name">${escapeHtml(user.name || 'Authorized Clinician')}</h2>
          <div class="dossier-clearance">
            <span class="dossier-badge-dot"></span>
            <span>${escapeHtml(user.clearanceLevel || user.clearance_level || 'LEVEL 3 (CLINICAL)')}</span>
          </div>
        </div>
      </div>

      <div class="dossier-grid">
        <div class="dossier-field">
          <div class="dossier-label">// CLINICAL ID</div>
          <div class="dossier-val mono">${escapeHtml(user.id || 'CLIN-8821')}</div>
        </div>
        <div class="dossier-field">
          <div class="dossier-label">// REGISTERED EMAIL</div>
          <div class="dossier-val mono">${escapeHtml(user.email || 'N/A')}</div>
        </div>
        <div class="dossier-field">
          <div class="dossier-label">// MOBILE NUMBER</div>
          <div class="dossier-val mono">${escapeHtml(user.mobile || 'N/A')}</div>
        </div>
        <div class="dossier-field">
          <div class="dossier-label">// CLEARANCE STATUS</div>
          <div class="dossier-val text-success">● VERIFIED &amp; ACTIVE (DATABASE)</div>
        </div>
      </div>

      <div class="dossier-footer">
        <button type="button" class="dossier-btn dossier-btn-primary" onclick="NeuroAuth.closeUserDetailsModal()">ACKNOWLEDGE // RETURN</button>
        <button type="button" class="dossier-btn dossier-btn-danger" onclick="NeuroAuth.clearSession(); window.location.reload();">TERMINATE SESSION</button>
      </div>
    </div>
  `;

  requestAnimationFrame(() => {
    overlay.classList.add('active');
  });
}

function closeUserDetailsModal() {
  const overlay = document.getElementById('user-dossier-overlay');
  if (overlay) {
    overlay.classList.remove('active');
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Auto-bind click listener on document for any element with class 'user-profile-trigger'
document.addEventListener('click', (e) => {
  const trigger = e.target.closest('.user-profile-trigger');
  if (trigger) {
    e.preventDefault();
    e.stopPropagation();
    showUserDetailsModal();
  }
});

// Export for usage across pages
window.NeuroAuth = {
  initUserStore,
  getAllUsers,
  getCurrentSession,
  setSession,
  clearSession,
  authenticateAsync,
  registerAsync,
  requestResetOtpAsync,
  resetPasswordAsync,
  calculatePasswordStrength,
  showToast,
  updateTerminal,
  fillDemoCredentials,
  openModal,
  closeModal,
  showUserDetailsModal,
  closeUserDetailsModal,
  checkDatabaseHealth,
  DEFAULT_ACCOUNTS,
};

// Auto-init on script load
initUserStore();
