/* ═══════════════════════════════════════════════════════════════════
   CYBER-BRAIN BACKGROUND DRIFT & INTERACTIVE PHYSICS ENGINE
   Continuous ambient floating movement in background with throw physics
   ═══════════════════════════════════════════════════════════════════ */

(function () {
  const BRAIN_SRC = 'brain.png';
  const FRICTION = 0.96;

  // Varied sizes, initial positions, and speeds for depth
  const defaultBrainConfigs = [
    { size: 420, x: 0.03, y: 0.06, opacity: 0.22, baseSpeed: 0.45 },
    { size: 320, x: 0.76, y: 0.08, opacity: 0.25, baseSpeed: 0.55 },
    { size: 210, x: 0.82, y: 0.65, opacity: 0.30, baseSpeed: 0.70 },
    { size: 140, x: 0.08, y: 0.72, opacity: 0.35, baseSpeed: 0.85 },
    { size: 240, x: 0.68, y: 0.45, opacity: 0.18, baseSpeed: 0.60 },
    { size: 100, x: 0.25, y: 0.82, opacity: 0.40, baseSpeed: 0.95 },
  ];

  class FloatingBrain {
    constructor(config) {
      this.size = config.size;
      this.x = window.innerWidth * config.x;
      this.y = window.innerHeight * config.y;

      // Constant cruising speed so it continuously drifts in background
      this.cruiseSpeed = config.baseSpeed || (0.4 + (1 - (this.size - 80) / 400) * 0.5);

      // Random starting direction
      const angle = Math.random() * Math.PI * 2;
      this.vx = Math.cos(angle) * this.cruiseSpeed;
      this.vy = Math.sin(angle) * this.cruiseSpeed;

      // Subtle rotation & wave oscillation
      this.rotation = Math.random() * 360;
      this.rotSpeed = (Math.random() - 0.5) * 0.12; // slow organic spin
      this.wavePhase = Math.random() * Math.PI * 2;
      this.waveSpeed = 0.015 + Math.random() * 0.01;

      // Dragging / interaction state
      this.dragging = false;
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.lastMouseX = 0;
      this.lastMouseY = 0;
      this.throwVX = 0;
      this.throwVY = 0;

      // Create container
      this.el = document.createElement('div');
      this.el.className = 'brain-float';
      this.el.style.width = this.size + 'px';
      this.el.style.height = this.size + 'px';
      this.el.style.opacity = config.opacity;
      this.el.style.zIndex = '1';

      const img = document.createElement('img');
      img.src = BRAIN_SRC;
      img.alt = '';
      img.draggable = false;
      this.el.appendChild(img);

      document.body.appendChild(this.el);
      this._applyTransform();
      this._bindEvents();
    }

    _applyTransform() {
      this.el.style.transform = `translate3d(${this.x.toFixed(2)}px, ${this.y.toFixed(2)}px, 0) rotate(${this.rotation.toFixed(2)}deg)`;
    }

    _bindEvents() {
      this.el.addEventListener('mousedown', (e) => this._startDrag(e.clientX, e.clientY, e));
      window.addEventListener('mousemove', (e) => this._onDrag(e.clientX, e.clientY));
      window.addEventListener('mouseup', () => this._endDrag());

      this.el.addEventListener('touchstart', (e) => {
        const t = e.touches[0];
        this._startDrag(t.clientX, t.clientY, e);
      }, { passive: false });

      window.addEventListener('touchmove', (e) => {
        if (!this.dragging) return;
        const t = e.touches[0];
        this._onDrag(t.clientX, t.clientY);
      }, { passive: false });

      window.addEventListener('touchend', () => this._endDrag());

      window.addEventListener('resize', () => {
        const maxX = window.innerWidth - this.size;
        const maxY = window.innerHeight - this.size;
        if (maxX > 0 && this.x > maxX) this.x = maxX;
        if (maxY > 0 && this.y > maxY) this.y = maxY;
      });
    }

    _startDrag(mx, my, e) {
      if (e.target && e.target.closest('input, button, select, a, textarea')) return;
      e.preventDefault();
      this.dragging = true;
      this.dragOffsetX = mx - this.x;
      this.dragOffsetY = my - this.y;
      this.lastMouseX = mx;
      this.lastMouseY = my;
      this.throwVX = 0;
      this.throwVY = 0;
      this.el.style.cursor = 'grabbing';
      this.el.style.zIndex = '50';
      this.el.style.filter = 'drop-shadow(0 0 35px rgba(0,240,192,0.75)) brightness(1.6)';
    }

    _onDrag(mx, my) {
      if (!this.dragging) return;
      this.throwVX = mx - this.lastMouseX;
      this.throwVY = my - this.lastMouseY;
      this.lastMouseX = mx;
      this.lastMouseY = my;
      this.x = mx - this.dragOffsetX;
      this.y = my - this.dragOffsetY;
      this._applyTransform();
    }

    _endDrag() {
      if (!this.dragging) return;
      this.dragging = false;
      const throwSpeed = Math.hypot(this.throwVX, this.throwVY);
      if (throwSpeed > 1.2) {
        // Transfer throw impulse
        this.vx = this.throwVX * 1.5;
        this.vy = this.throwVY * 1.5;
      } else {
        // Return directly to sustained cruise speed in existing direction
        const angle = Math.atan2(this.vy, this.vx) || (Math.random() * Math.PI * 2);
        this.vx = Math.cos(angle) * this.cruiseSpeed;
        this.vy = Math.sin(angle) * this.cruiseSpeed;
      }
      this.el.style.cursor = 'grab';
      this.el.style.zIndex = '1';
      this.el.style.filter = '';
    }

    update() {
      if (this.dragging) return;

      // Move continuously in current trajectory
      this.x += this.vx;
      this.y += this.vy;

      // Gentle wave float (micro-wobble for floating organic feel)
      this.wavePhase += this.waveSpeed;
      this.y += Math.sin(this.wavePhase) * 0.18;

      // Slow rotational drift
      this.rotation += this.rotSpeed;

      // Gentle organic course drift
      const curSpeed = Math.hypot(this.vx, this.vy);
      if (curSpeed > this.cruiseSpeed * 1.05) {
        // Decelerate if thrown until reaching cruising speed
        this.vx *= FRICTION;
        this.vy *= FRICTION;
      } else {
        // Maintain continuous cruising speed with subtle organic steering
        const curAngle = Math.atan2(this.vy, this.vx);
        const steer = (Math.random() - 0.5) * 0.02;
        const nextAngle = curAngle + steer;
        this.vx = Math.cos(nextAngle) * this.cruiseSpeed;
        this.vy = Math.sin(nextAngle) * this.cruiseSpeed;
      }

      // Smooth viewport boundary bounces
      const maxX = Math.max(0, window.innerWidth - this.size);
      const maxY = Math.max(0, window.innerHeight - this.size);

      if (this.x <= 0) {
        this.x = 0;
        this.vx = Math.abs(this.vx);
      } else if (this.x >= maxX) {
        this.x = maxX;
        this.vx = -Math.abs(this.vx);
      }

      if (this.y <= 0) {
        this.y = 0;
        this.vy = Math.abs(this.vy);
      } else if (this.y >= maxY) {
        this.y = maxY;
        this.vy = -Math.abs(this.vy);
      }

      this._applyTransform();
    }
  }

  function initBrains() {
    const brains = defaultBrainConfigs.map(cfg => new FloatingBrain(cfg));
    function animate() {
      brains.forEach(b => b.update());
      requestAnimationFrame(animate);
    }
    animate();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBrains);
  } else {
    initBrains();
  }
})();
