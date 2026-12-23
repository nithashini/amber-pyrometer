(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants & Filament Palette
  // ---------------------------------------------------------------------------
  const GAME_STATE = {
    MENU: "menu",
    LEVEL_SELECT: "level_select",
    HOW_TO_PLAY: "how_to_play",
    SETTINGS: "settings",
    PLAYING: "playing",
    PAUSED: "paused",
    LEVEL_COMPLETE: "level_complete",
    GAME_OVER: "game_over",
  };

  const FILAMENTS = {
    amber: { id: "amber", label: "Amber", hex: "#f5a623", glow: "rgba(245,166,35,0.45)" },
    crimson: { id: "crimson", label: "Crimson", hex: "#ef4444", glow: "rgba(239,68,68,0.45)" },
    cyan: { id: "cyan", label: "Cyan", hex: "#38bdf8", glow: "rgba(56,189,248,0.45)" },
  };

  const FILAMENT_ORDER = ["amber", "crimson", "cyan"];

  // Logical arena coordinates (scaled crisply to any desktop viewport)
  const WORLD = {
    width: 1200,
    height: 700,
    wallPadding: 28,
  };

  // ---------------------------------------------------------------------------
  // Collision Detection System
  // ---------------------------------------------------------------------------
  class CollisionSystem {
    static circleCircle(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const r = a.radius + b.radius;
      return dx * dx + dy * dy <= r * r;
    }

    static circleRect(circle, rect) {
      const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
      const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
      const dx = circle.x - closestX;
      const dy = circle.y - closestY;
      return dx * dx + dy * dy < circle.radius * circle.radius;
    }

    static resolveCircleRect(circle, rect) {
      const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
      const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
      let dx = circle.x - closestX;
      let dy = circle.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq >= circle.radius * circle.radius) return false;

      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const overlap = circle.radius - dist;
        circle.x += (dx / dist) * overlap;
        circle.y += (dy / dist) * overlap;
      } else {
        // Fallback push-out if center is inside rect
        const left = Math.abs(circle.x - rect.x);
        const right = Math.abs(rect.x + rect.w - circle.x);
        const top = Math.abs(circle.y - rect.y);
        const bottom = Math.abs(rect.y + rect.h - circle.y);
        const m = Math.min(left, right, top, bottom);
        if (m === left) circle.x = rect.x - circle.radius;
        else if (m === right) circle.x = rect.x + rect.w + circle.radius;
        else if (m === top) circle.y = rect.y - circle.radius;
        else circle.y = rect.y + rect.h + circle.radius;
      }
      return true;
    }

    static clampToArena(entity) {
      const minX = WORLD.wallPadding + entity.radius;
      const maxX = WORLD.width - WORLD.wallPadding - entity.radius;
      const minY = WORLD.wallPadding + entity.radius;
      const maxY = WORLD.height - WORLD.wallPadding - entity.radius;
      entity.x = Math.max(minX, Math.min(maxX, entity.x));
      entity.y = Math.max(minY, Math.min(maxY, entity.y));
    }
  }

  // ---------------------------------------------------------------------------
  // Central Game State Manager
  // ---------------------------------------------------------------------------
  class GameStateManager {
    constructor(onChange) {
      this.state = GAME_STATE.MENU;
      this.onChange = onChange;
    }

    setState(next) {
      if (this.state === next) return;
      this.state = next;
      if (this.onChange) this.onChange(next);
    }

    is(state) {
      return this.state === state;
    }
  }

  // ---------------------------------------------------------------------------
  // Input Manager (Keyboard + Mouse)
  // ---------------------------------------------------------------------------
  class InputManager {
    constructor(canvas, getTransform) {
      this.canvas = canvas;
      this.getTransform = getTransform;
      this.keys = new Set();
      this.justPressed = new Set();
      this.mouse = {
        x: WORLD.width / 2,
        y: WORLD.height / 2,
        down: false,
        justClicked: false,
      };

      this._onKeyDown = (e) => {
        const code = e.code;
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
          e.preventDefault();
        }
        if (!this.keys.has(code)) this.justPressed.add(code);
        this.keys.add(code);
      };

      this._onKeyUp = (e) => {
        this.keys.delete(e.code);
      };

      this._onMouseMove = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const t = this.getTransform();
        this.mouse.x = (e.clientX - rect.left - t.offsetX) / t.scale;
        this.mouse.y = (e.clientY - rect.top - t.offsetY) / t.scale;
      };

      this._onMouseDown = (e) => {
        if (e.button !== 0) return;
        this._onMouseMove(e);
        this.mouse.down = true;
        this.mouse.justClicked = true;
      };

      this._onMouseUp = () => {
        this.mouse.down = false;
      };

      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      this.canvas.addEventListener("mousemove", this._onMouseMove);
      this.canvas.addEventListener("mousedown", this._onMouseDown);
      window.addEventListener("mouseup", this._onMouseUp);
    }

    wasPressed(code) {
      return this.justPressed.has(code);
    }

    isDown(code) {
      return this.keys.has(code);
    }

    getMoveVector() {
      let x = 0;
      let y = 0;
      if (this.isDown("KeyW") || this.isDown("ArrowUp")) y -= 1;
      if (this.isDown("KeyS") || this.isDown("ArrowDown")) y += 1;
      if (this.isDown("KeyA") || this.isDown("ArrowLeft")) x -= 1;
      if (this.isDown("KeyD") || this.isDown("ArrowRight")) x += 1;
      const len = Math.hypot(x, y);
      if (len > 0) {
        x /= len;
        y /= len;
      }
      return { x, y };
    }

    endFrame() {
      this.justPressed.clear();
      this.mouse.justClicked = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Particle System
  // ---------------------------------------------------------------------------
  class ParticleSystem {
    constructor() {
      this.particles = [];
    }

    spawn(x, y, color, count = 10, speed = 110, life = 0.55, size = 3.5) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const mag = speed * (0.35 + Math.random() * 0.75);
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          color,
          life: life * (0.7 + Math.random() * 0.5),
          maxLife: life,
          size: size * (0.6 + Math.random() * 0.8),
        });
      }
    }

    update(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
    }

    draw(ctx) {
      for (const p of this.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Reusable Game Entities
  // ---------------------------------------------------------------------------
  class Obstacle {
    constructor(x, y, w, h, kind = "pillar") {
      this.x = x;
      this.y = y;
      this.w = w;
      this.h = h;
      this.kind = kind;
    }

    draw(ctx) {
      ctx.save();
      // Drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.beginPath();
      ctx.roundRect(this.x + 6, this.y + 8, this.w, this.h, 12);
      ctx.fill();

      // Fossilized rock body
      const grad = ctx.createLinearGradient(this.x, this.y, this.x + this.w, this.y + this.h);
      grad.addColorStop(0, "#4b3527");
      grad.addColorStop(1, "#2a1c14");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "rgba(245, 166, 35, 0.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(this.x, this.y, this.w, this.h, 12);
      ctx.fill();
      ctx.stroke();

      // Subtle fossilized amber vein
      ctx.strokeStyle = "rgba(245, 166, 35, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(this.x + 12, this.y + this.h * 0.3);
      ctx.lineTo(this.x + this.w * 0.55, this.y + this.h * 0.5);
      ctx.lineTo(this.x + this.w - 14, this.y + this.h * 0.72);
      ctx.stroke();
      ctx.restore();
    }
  }

  class AmberCore {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.radius = 22;
      this.integrity = 100;
      this.maxIntegrity = 100;
      this.pulsePhase = Math.random() * Math.PI * 2;
    }

    get intact() {
      return this.integrity > 0;
    }

    update(dt) {
      this.pulsePhase += dt * 3;
    }

    damage(amount) {
      this.integrity = Math.max(0, this.integrity - amount);
    }

    draw(ctx) {
      const pulse = 1 + Math.sin(this.pulsePhase) * 0.08;
      ctx.save();
      if (this.intact) {
        const glow = ctx.createRadialGradient(this.x, this.y, 4, this.x, this.y, this.radius * 2.1 * pulse);
        glow.addColorStop(0, "rgba(255, 208, 102, 0.6)");
        glow.addColorStop(1, "rgba(245, 166, 35, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius * 2.1 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hexagonal amber crystal
      ctx.translate(this.x, this.y);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = Math.cos(angle) * this.radius;
        const py = Math.sin(angle) * this.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = this.intact ? "#f5a623" : "#44362d";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = this.intact ? "#fff0c2" : "#6e5a4d";
      ctx.stroke();

      // Integrity ring
      const ratio = this.integrity / this.maxIntegrity;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.strokeStyle = ratio > 0.4 ? "#ffd166" : "#ef4444";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
  }

  class PyrometerKiln {
    constructor(x, y, targetColor) {
      this.x = x;
      this.y = y;
      this.radius = 30;
      this.interactRadius = 86;
      this.targetColor = targetColor;
      this.progress = 0; // 0 to 100
      this.stabilized = false;
      this.pulsePhase = Math.random() * Math.PI * 2;
    }

    update(dt) {
      this.pulsePhase += dt * (this.stabilized ? 1.5 : 4.2);
      if (!this.stabilized && this.progress > 0) {
        this.progress = Math.max(0, this.progress - dt * 6);
      }
    }

    applyPulse(filamentColor, particles) {
      if (this.stabilized) return { hit: false, matched: false, completed: false };
      const fil = FILAMENTS[this.targetColor];
      if (filamentColor === this.targetColor) {
        this.progress = Math.min(100, this.progress + 34);
        particles.spawn(this.x, this.y, fil.hex, 14, 150, 0.5, 4);
        if (this.progress >= 100) {
          this.stabilized = true;
          particles.spawn(this.x, this.y, "#fff4cf", 24, 210, 0.8, 4.5);
          return { hit: true, matched: true, completed: true };
        }
        return { hit: true, matched: true, completed: false };
      }
      // Wrong filament spikes kiln heat
      particles.spawn(this.x, this.y, "#ff5c5c", 10, 120, 0.4, 3.5);
      return { hit: true, matched: false, completed: false };
    }

    draw(ctx, playerNear) {
      const fil = FILAMENTS[this.targetColor];
      const glowRadius = this.radius * (2.0 + Math.sin(this.pulsePhase) * 0.12);

      ctx.save();
      // Interaction ring when player is in range
      if (!this.stabilized && playerNear) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.interactRadius, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 244, 207, 0.25)";
        ctx.setLineDash([7, 7]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Colored filament glow
      const glow = ctx.createRadialGradient(this.x, this.y, 6, this.x, this.y, glowRadius);
      glow.addColorStop(0, this.stabilized ? "rgba(52, 211, 153, 0.45)" : fil.glow);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(this.x, this.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Kiln base housing
      ctx.fillStyle = "#2b1c13";
      ctx.strokeStyle = this.stabilized ? "#34d399" : fil.hex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner filament coil
      ctx.fillStyle = this.stabilized ? "#34d399" : fil.hex;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 12, 0, Math.PI * 2);
      ctx.fill();

      // Progress arc
      if (!this.stabilized && this.progress > 0) {
        const ratio = this.progress / 100;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.strokeStyle = "#fff4cf";
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      // Label
      ctx.font = "700 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fdf1dc";
      ctx.fillText(this.stabilized ? "STABLE" : fil.label.toUpperCase(), this.x, this.y + this.radius + 19);
      ctx.restore();
    }
  }

  class Enemy {
    constructor(x, y, speed = 82, patrolRadius = 110) {
      this.x = x;
      this.y = y;
      this.homeX = x;
      this.homeY = y;
      this.radius = 16;
      this.speed = speed;
      this.patrolRadius = patrolRadius;
      this.angle = Math.random() * Math.PI * 2;
      this.wobble = Math.random() * Math.PI * 2;
    }

    update(dt, player, cores, obstacles) {
      this.wobble += dt * 7;

      // Pick nearest intact core or player if close
      let target = null;
      let bestDist = 260;

      const pDist = Math.hypot(player.x - this.x, player.y - this.y);
      if (pDist < bestDist) {
        bestDist = pDist;
        target = player;
      }

      for (const core of cores) {
        if (!core.intact) continue;
        const cDist = Math.hypot(core.x - this.x, core.y - this.y);
        if (cDist < bestDist) {
          bestDist = cDist;
          target = core;
        }
      }

      let vx = 0;
      let vy = 0;
      if (target) {
        const dx = target.x - this.x;
        const dy = target.y - this.y;
        const len = Math.hypot(dx, dy) || 1;
        vx = (dx / len) * this.speed;
        vy = (dy / len) * this.speed;
      } else {
        this.angle += dt * 0.9;
        const px = this.homeX + Math.cos(this.angle) * this.patrolRadius;
        const py = this.homeY + Math.sin(this.angle) * this.patrolRadius * 0.7;
        const dx = px - this.x;
        const dy = py - this.y;
        const len = Math.hypot(dx, dy) || 1;
        vx = (dx / len) * (this.speed * 0.65);
        vy = (dy / len) * (this.speed * 0.65);
      }

      this.x += vx * dt;
      this.y += vy * dt;

      for (const obs of obstacles) {
        CollisionSystem.resolveCircleRect(this, obs);
      }
      CollisionSystem.clampToArena(this);
    }

    draw(ctx) {
      const r = this.radius + Math.sin(this.wobble) * 1.6;
      ctx.save();
      const glow = ctx.createRadialGradient(this.x, this.y, 2, this.x, this.y, r * 1.9);
      glow.addColorStop(0, "rgba(239, 68, 68, 0.45)");
      glow.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(this.x, this.y, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#991b1b";
      ctx.strokeStyle = "#fb7185";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing hazard eyes
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(this.x - 5, this.y - 3, 2.5, 0, Math.PI * 2);
      ctx.arc(this.x + 5, this.y - 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  class Player {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.radius = 18;
      this.speed = 260;
      this.health = 100;
      this.maxHealth = 100;
      this.filament = "amber";
      this.aimAngle = 0;
      this.invulnTimer = 0;
      this.pulseWave = 0;
    }

    reset(x, y) {
      this.x = x;
      this.y = y;
      this.health = this.maxHealth;
      this.invulnTimer = 0;
      this.pulseWave = 0;
    }

    setFilament(color) {
      if (FILAMENTS[color]) {
        this.filament = color;
      }
    }

    cycleFilament(dir = 1) {
      const idx = FILAMENT_ORDER.indexOf(this.filament);
      const next = (idx + dir + FILAMENT_ORDER.length) % FILAMENT_ORDER.length;
      this.filament = FILAMENT_ORDER[next];
    }

    damage(amount) {
      if (this.invulnTimer > 0) return false;
      this.health = Math.max(0, this.health - amount);
      this.invulnTimer = 0.85;
      return true;
    }

    update(dt, input, obstacles) {
      const move = input.getMoveVector();
      this.x += move.x * this.speed * dt;
      this.y += move.y * this.speed * dt;

      for (const obs of obstacles) {
        CollisionSystem.resolveCircleRect(this, obs);
      }
      CollisionSystem.clampToArena(this);

      this.aimAngle = Math.atan2(input.mouse.y - this.y, input.mouse.x - this.x);
      if (this.invulnTimer > 0) this.invulnTimer -= dt;
      if (this.pulseWave > 0) this.pulseWave = Math.max(0, this.pulseWave - dt * 2.8);
    }

    draw(ctx) {
      const fil = FILAMENTS[this.filament];
      ctx.save();

      // Pulse wave ring
      if (this.pulseWave > 0) {
        const waveRadius = this.radius + (1 - this.pulseWave) * 84;
        ctx.beginPath();
        ctx.arc(this.x, this.y, waveRadius, 0, Math.PI * 2);
        ctx.strokeStyle = fil.hex;
        ctx.globalAlpha = this.pulseWave * 0.75;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Soft filament lantern aura
      const aura = ctx.createRadialGradient(this.x, this.y, 4, this.x, this.y, 56);
      aura.addColorStop(0, fil.glow);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 56, 0, Math.PI * 2);
      ctx.fill();

      // Flicker while invulnerable
      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 14) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }

      // Player suit body
      ctx.translate(this.x, this.y);
      ctx.rotate(this.aimAngle);
      ctx.fillStyle = "#e8d5b7";
      ctx.strokeStyle = "#3b271a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pyrometer nozzle / visor showing active filament
      ctx.fillStyle = fil.hex;
      ctx.beginPath();
      ctx.roundRect(8, -7, 16, 14, 5);
      ctx.fill();
      ctx.strokeStyle = "#fff4cf";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Level Definitions
  // ---------------------------------------------------------------------------
  const LEVELS = [
    {
      name: "Entry Gallery",
      spawn: { x: 160, y: 350 },
      obstacles: [
        new Obstacle(360, 140, 80, 140),
        new Obstacle(360, 420, 80, 140),
        new Obstacle(760, 270, 90, 160),
      ],
      cores: [
        { x: 600, y: 350 },
      ],
      kilns: [
        { x: 260, y: 120, color: "amber" },
        { x: 960, y: 150, color: "crimson" },
        { x: 960, y: 550, color: "cyan" },
      ],
      enemies: [
        { x: 620, y: 110, speed: 78 },
        { x: 620, y: 590, speed: 78 },
      ],
      tempRiseRate: 3.2,
    },
    {
      name: "Resin Conduits",
      spawn: { x: 120, y: 350 },
      obstacles: [
        new Obstacle(280, 250, 75, 200),
        new Obstacle(540, 110, 130, 75),
        new Obstacle(540, 515, 130, 75),
        new Obstacle(840, 250, 75, 200),
      ],
      cores: [
        { x: 480, y: 350 },
        { x: 720, y: 350 },
      ],
      kilns: [
        { x: 210, y: 120, color: "crimson" },
        { x: 210, y: 580, color: "cyan" },
        { x: 1010, y: 120, color: "amber" },
        { x: 1010, y: 580, color: "crimson" },
      ],
      enemies: [
        { x: 600, y: 240, speed: 92 },
        { x: 600, y: 460, speed: 92 },
        { x: 980, y: 350, speed: 88 },
      ],
      tempRiseRate: 4.1,
    },
  ];

  // ---------------------------------------------------------------------------
  // Lightweight Web Audio Manager (SFX + Ambient Music)
  // ---------------------------------------------------------------------------
  class AudioManager {
    constructor() {
      this.ctx = null;
      this.ambientGain = null;
      this.ambientStarted = false;
      this.sfxEnabled = true;
      this.sfxVolume = 0.7;
      this.musicEnabled = true;
      this.musicVolume = 0.45;
      this.load();
    }

    load() {
      try {
        const saved = JSON.parse(localStorage.getItem("g1520_audio") || "null");
        if (saved) {
          this.sfxEnabled = Boolean(saved.sfxEnabled);
          this.sfxVolume = Number(saved.sfxVolume ?? 0.7);
          this.musicEnabled = Boolean(saved.musicEnabled);
          this.musicVolume = Number(saved.musicVolume ?? 0.45);
        }
      } catch (_) {}
    }

    save() {
      try {
        localStorage.setItem(
          "g1520_audio",
          JSON.stringify({
            sfxEnabled: this.sfxEnabled,
            sfxVolume: this.sfxVolume,
            musicEnabled: this.musicEnabled,
            musicVolume: this.musicVolume,
          })
        );
      } catch (_) {}
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.ambientStarted) {
        this.startAmbient();
      }
      return true;
    }

    startAmbient() {
      if (!this.ctx || this.ambientStarted) return;
      this.ambientStarted = true;
      const gain = this.ctx.createGain();
      gain.gain.value = this.musicEnabled ? this.musicVolume * 0.08 : 0;
      gain.connect(this.ctx.destination);
      this.ambientGain = gain;

      const osc1 = this.ctx.createOscillator();
      osc1.type = "sine";
      osc1.frequency.value = 65.4; // deep C2 cavern drone
      osc1.connect(gain);
      osc1.start();

      const osc2 = this.ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.value = 98.0; // G2 fifth
      osc2.connect(gain);
      osc2.start();
    }

    syncAmbient() {
      if (this.ambientGain && this.ctx) {
        const target = this.musicEnabled ? this.musicVolume * 0.08 : 0;
        this.ambientGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
      }
    }

    playTone(freq, duration = 0.12, type = "sine", vol = 0.18) {
      if (!this.sfxEnabled || !this.ensureContext()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol * this.sfxVolume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playClick() {
      this.playTone(460, 0.06, "triangle", 0.14);
    }

    playPulse(matched) {
      if (matched) {
        this.playTone(520, 0.16, "sine", 0.2);
      } else {
        this.playTone(170, 0.18, "sawtooth", 0.14);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Animated Main Menu Cavern Backdrop
  // ---------------------------------------------------------------------------
  class MenuBackdrop {
    constructor() {
      this.time = 0;
      this.embers = Array.from({ length: 42 }, () => ({
        x: Math.random() * WORLD.width,
        y: Math.random() * WORLD.height,
        r: 1.5 + Math.random() * 3.5,
        vy: 16 + Math.random() * 34,
        drift: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.55,
      }));
    }

    update(dt) {
      this.time += dt;
      for (const e of this.embers) {
        e.y -= e.vy * dt;
        e.x += Math.sin(this.time * 1.4 + e.drift) * 14 * dt;
        if (e.y < -12) {
          e.y = WORLD.height + 12;
          e.x = Math.random() * WORLD.width;
        }
      }
    }

    drawCrystal(ctx, x, y, w, h, angle) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const glow = ctx.createRadialGradient(0, -h * 0.35, 6, 0, -h * 0.35, h * 0.95);
      glow.addColorStop(0, "rgba(255, 200, 87, 0.42)");
      glow.addColorStop(1, "rgba(245, 166, 35, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -h * 0.35, h * 0.95, 0, Math.PI * 2);
      ctx.fill();

      const grad = ctx.createLinearGradient(0, -h, 0, 0);
      grad.addColorStop(0, "#ffe49e");
      grad.addColorStop(0.5, "#f5a623");
      grad.addColorStop(1, "#7c3f08");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(w * 0.55, -h * 0.3);
      ctx.lineTo(w * 0.35, 0);
      ctx.lineTo(-w * 0.35, 0);
      ctx.lineTo(-w * 0.55, -h * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 240, 194, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    drawKilnSilhouette(ctx, x, y, scale) {
      const pulse = 0.78 + Math.sin(this.time * 2.4 + x * 0.01) * 0.22;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // Industrial pipes
      ctx.fillStyle = "#1d120c";
      ctx.fillRect(-75, -180, 18, 180);
      ctx.fillRect(57, -180, 18, 180);

      // Kiln main dome
      ctx.fillStyle = "#24160f";
      ctx.strokeStyle = "rgba(245, 166, 35, 0.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-64, -145, 128, 145, [36, 36, 4, 4]);
      ctx.fill();
      ctx.stroke();

      // Glowing furnace core
      const coreGlow = ctx.createRadialGradient(0, -76, 6, 0, -76, 56);
      coreGlow.addColorStop(0, `rgba(255, 180, 50, ${0.8 * pulse})`);
      coreGlow.addColorStop(1, "rgba(245, 100, 20, 0)");
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(0, -76, 56, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 224, 130, ${0.85 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, -76, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    draw(ctx) {
      // Deep amber cavern gradient
      const bg = ctx.createRadialGradient(
        WORLD.width * 0.5,
        WORLD.height * 0.42,
        60,
        WORLD.width * 0.5,
        WORLD.height * 0.5,
        WORLD.width * 0.72
      );
      bg.addColorStop(0, "#3b2314");
      bg.addColorStop(0.55, "#1f120b");
      bg.addColorStop(1, "#0d0704");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);

      // Ancient industrial kiln silhouettes on left and right
      this.drawKilnSilhouette(ctx, 210, WORLD.height - 20, 1.05);
      this.drawKilnSilhouette(ctx, WORLD.width - 210, WORLD.height - 20, 1.05);

      // Fossilized cavern rock ridges
      ctx.fillStyle = "#140b06";
      ctx.beginPath();
      ctx.moveTo(0, WORLD.height);
      ctx.lineTo(0, WORLD.height - 140);
      ctx.lineTo(180, WORLD.height - 90);
      ctx.lineTo(390, WORLD.height - 45);
      ctx.lineTo(600, WORLD.height - 30);
      ctx.lineTo(820, WORLD.height - 50);
      ctx.lineTo(1030, WORLD.height - 95);
      ctx.lineTo(WORLD.width, WORLD.height - 150);
      ctx.lineTo(WORLD.width, WORLD.height);
      ctx.closePath();
      ctx.fill();

      // Upper stalactite silhouette
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(WORLD.width, 0);
      ctx.lineTo(WORLD.width, 95);
      ctx.lineTo(980, 38);
      ctx.lineTo(790, 82);
      ctx.lineTo(600, 22);
      ctx.lineTo(410, 78);
      ctx.lineTo(220, 32);
      ctx.lineTo(0, 105);
      ctx.closePath();
      ctx.fill();

      // Glowing golden amber crystal clusters
      this.drawCrystal(ctx, 130, WORLD.height - 45, 42, 135, -0.22);
      this.drawCrystal(ctx, 175, WORLD.height - 30, 30, 92, 0.16);
      this.drawCrystal(ctx, WORLD.width - 130, WORLD.height - 45, 44, 140, 0.22);
      this.drawCrystal(ctx, WORLD.width - 180, WORLD.height - 30, 30, 95, -0.18);
      this.drawCrystal(ctx, 355, WORLD.height - 25, 24, 72, -0.1);
      this.drawCrystal(ctx, WORLD.width - 355, WORLD.height - 25, 24, 72, 0.1);

      // Animated glowing amber particles
      for (const e of this.embers) {
        const flicker = 0.75 + Math.sin(this.time * 4 + e.drift) * 0.25;
        ctx.save();
        ctx.globalAlpha = e.alpha * flicker;
        ctx.fillStyle = "#ffd166";
        ctx.shadowColor = "#f5a623";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Main Game Engine
  // ---------------------------------------------------------------------------
  class AmberPyrometerGame {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");

      this.ui = {
        hud: document.getElementById("hud"),
        statusBar: document.getElementById("status-bar"),
        score: document.getElementById("hud-score"),
        level: document.getElementById("hud-level"),
        tempText: document.getElementById("hud-temp-text"),
        tempBar: document.getElementById("hud-temp-bar"),
        healthText: document.getElementById("hud-health-text"),
        healthBar: document.getElementById("hud-health-bar"),
        objective: document.getElementById("status-objective"),
        cores: document.getElementById("status-cores"),
        kilns: document.getElementById("status-kilns"),
        filamentBtns: Array.from(document.querySelectorAll(".filament-btn")),
        overlays: {
          menu: document.getElementById("overlay-menu"),
          level_select: document.getElementById("overlay-level-select"),
          how_to_play: document.getElementById("overlay-how-to-play"),
          settings: document.getElementById("overlay-settings"),
          pause: document.getElementById("overlay-pause"),
          level_complete: document.getElementById("overlay-level-complete"),
          game_over: document.getElementById("overlay-gameover"),
        },
        levelSelectGrid: document.getElementById("level-select-grid"),
        toggleSfx: document.getElementById("toggle-sfx"),
        sliderSfx: document.getElementById("slider-sfx"),
        toggleMusic: document.getElementById("toggle-music"),
        sliderMusic: document.getElementById("slider-music"),
        levelCompleteTitle: document.getElementById("level-complete-title"),
        levelCompleteStats: document.getElementById("level-complete-stats"),
        gameOverReason: document.getElementById("gameover-reason"),
        gameOverScore: document.getElementById("gameover-score"),
      };

      this.view = { scale: 1, offsetX: 0, offsetY: 0, dpr: 1 };
      this.audio = new AudioManager();
      this.menuBackdrop = new MenuBackdrop();
      this.unlockedLevels = this.loadUnlockedLevels();
      this.stateManager = new GameStateManager((state) => this.syncOverlays(state));
      this.input = new InputManager(this.canvas, () => this.view);
      this.particles = new ParticleSystem();

      this.levelIndex = 0;
      this.score = 0;
      this.temperature = 420; // °C (overheats at 800°C)
      this.player = new Player(160, 350);
      this.obstacles = [];
      this.cores = [];
      this.kilns = [];
      this.enemies = [];

      this.lastTime = 0;
      this.bindUI();
      this.handleResize();
      window.addEventListener("resize", () => this.handleResize());

      this.loadLevel(0, true);
      this.syncOverlays(GAME_STATE.MENU);
      requestAnimationFrame((t) => this.loop(t));
    }

    loadUnlockedLevels() {
      try {
        const val = Number(localStorage.getItem("g1520_unlocked") || "1");
        return Math.max(1, Math.min(LEVELS.length, val));
      } catch (_) {
        return 1;
      }
    }

    unlockLevel(count) {
      if (count > this.unlockedLevels) {
        this.unlockedLevels = Math.min(LEVELS.length, count);
        try {
          localStorage.setItem("g1520_unlocked", String(this.unlockedLevels));
        } catch (_) {}
      }
    }

    renderLevelSelect() {
      this.ui.levelSelectGrid.innerHTML = "";
      LEVELS.forEach((lvl, idx) => {
        const unlocked = idx < this.unlockedLevels;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "level-tile";
        btn.disabled = !unlocked;
        btn.innerHTML = `
          <span class="level-tile-num">SECTOR ${idx + 1}</span>
          <span class="level-tile-name">${lvl.name}</span>
          <span class="level-tile-status">${unlocked ? "UNLOCKED • PLAY" : "LOCKED"}</span>
        `;
        btn.addEventListener("click", () => {
          this.audio.playClick();
          this.score = 0;
          this.loadLevel(idx, true);
          this.stateManager.setState(GAME_STATE.PLAYING);
        });
        this.ui.levelSelectGrid.appendChild(btn);
      });
    }

    syncSettingsUI() {
      this.ui.toggleSfx.textContent = this.audio.sfxEnabled ? "ON" : "OFF";
      this.ui.toggleSfx.classList.toggle("active", this.audio.sfxEnabled);
      this.ui.toggleSfx.setAttribute("aria-pressed", String(this.audio.sfxEnabled));
      this.ui.sliderSfx.value = String(Math.round(this.audio.sfxVolume * 100));

      this.ui.toggleMusic.textContent = this.audio.musicEnabled ? "ON" : "OFF";
      this.ui.toggleMusic.classList.toggle("active", this.audio.musicEnabled);
      this.ui.toggleMusic.setAttribute("aria-pressed", String(this.audio.musicEnabled));
      this.ui.sliderMusic.value = String(Math.round(this.audio.musicVolume * 100));
    }

    bindUI() {
      document.getElementById("btn-start").addEventListener("click", () => {
        this.audio.ensureContext();
        this.audio.playClick();
        this.score = 0;
        this.loadLevel(0, true);
        this.stateManager.setState(GAME_STATE.PLAYING);
      });

      document.getElementById("btn-level-select").addEventListener("click", () => {
        this.audio.ensureContext();
        this.audio.playClick();
        this.renderLevelSelect();
        this.stateManager.setState(GAME_STATE.LEVEL_SELECT);
      });

      document.getElementById("btn-how-to-play").addEventListener("click", () => {
        this.audio.ensureContext();
        this.audio.playClick();
        this.stateManager.setState(GAME_STATE.HOW_TO_PLAY);
      });

      document.getElementById("btn-settings").addEventListener("click", () => {
        this.audio.ensureContext();
        this.audio.playClick();
        this.syncSettingsUI();
        this.stateManager.setState(GAME_STATE.SETTINGS);
      });

      document.querySelectorAll(".menu-back-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.audio.playClick();
          this.stateManager.setState(GAME_STATE.MENU);
        });
      });

      this.ui.toggleSfx.addEventListener("click", () => {
        this.audio.sfxEnabled = !this.audio.sfxEnabled;
        this.audio.save();
        this.syncSettingsUI();
        this.audio.playClick();
      });

      this.ui.sliderSfx.addEventListener("input", () => {
        this.audio.sfxVolume = Number(this.ui.sliderSfx.value) / 100;
        this.audio.save();
      });

      this.ui.toggleMusic.addEventListener("click", () => {
        this.audio.ensureContext();
        this.audio.musicEnabled = !this.audio.musicEnabled;
        this.audio.save();
        this.audio.syncAmbient();
        this.syncSettingsUI();
        this.audio.playClick();
      });

      this.ui.sliderMusic.addEventListener("input", () => {
        this.audio.ensureContext();
        this.audio.musicVolume = Number(this.ui.sliderMusic.value) / 100;
        this.audio.save();
        this.audio.syncAmbient();
      });

      document.getElementById("btn-pause").addEventListener("click", () => this.togglePause());
      document.getElementById("btn-resume").addEventListener("click", () => this.stateManager.setState(GAME_STATE.PLAYING));
      document.getElementById("btn-restart-pause").addEventListener("click", () => {
        this.loadLevel(this.levelIndex, false);
        this.stateManager.setState(GAME_STATE.PLAYING);
      });

      document.getElementById("btn-next-level").addEventListener("click", () => {
        const next = (this.levelIndex + 1) % LEVELS.length;
        this.loadLevel(next, true);
        this.stateManager.setState(GAME_STATE.PLAYING);
      });

      document.getElementById("btn-restart").addEventListener("click", () => {
        this.score = 0;
        this.loadLevel(0, true);
        this.stateManager.setState(GAME_STATE.PLAYING);
      });

      this.ui.filamentBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.player.setFilament(btn.dataset.color);
          this.updateFilamentUI();
        });
      });
    }

    handleResize() {
      const wrap = document.getElementById("canvas-wrap");
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      this.canvas.style.width = `${rect.width}px`;
      this.canvas.style.height = `${rect.height}px`;

      const scale = Math.min(rect.width / WORLD.width, rect.height / WORLD.height);
      this.view = {
        scale,
        offsetX: (rect.width - WORLD.width * scale) / 2,
        offsetY: (rect.height - WORLD.height * scale) / 2,
        dpr,
      };
    }

    loadLevel(index, resetHealth) {
      this.levelIndex = index;
      const def = LEVELS[index];
      this.obstacles = def.obstacles;
      this.cores = def.cores.map((c) => new AmberCore(c.x, c.y));
      this.kilns = def.kilns.map((k) => new PyrometerKiln(k.x, k.y, k.color));
      this.enemies = def.enemies.map((e) => new Enemy(e.x, e.y, e.speed));
      this.particles = new ParticleSystem();
      this.temperature = 400;

      if (resetHealth) {
        this.player.reset(def.spawn.x, def.spawn.y);
      } else {
        this.player.x = def.spawn.x;
        this.player.y = def.spawn.y;
        this.player.invulnTimer = 0.6;
      }

      this.updateFilamentUI();
      this.updateHUD();
    }

    syncOverlays(state) {
      Object.entries(this.ui.overlays).forEach(([key, el]) => {
        el.classList.toggle("visible", key === state);
      });
      const inGame = state === GAME_STATE.PLAYING || state === GAME_STATE.PAUSED;
      this.ui.hud.classList.toggle("hidden", !inGame);
      this.ui.statusBar.classList.toggle("hidden", !inGame);
    }

    togglePause() {
      if (this.stateManager.is(GAME_STATE.PLAYING)) {
        this.stateManager.setState(GAME_STATE.PAUSED);
      } else if (this.stateManager.is(GAME_STATE.PAUSED)) {
        this.stateManager.setState(GAME_STATE.PLAYING);
      }
    }

    updateFilamentUI() {
      this.ui.filamentBtns.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.color === this.player.filament);
      });
    }

    triggerPulse() {
      this.player.pulseWave = 1;
      const fil = FILAMENTS[this.player.filament];
      this.particles.spawn(this.player.x, this.player.y, fil.hex, 8, 120, 0.35, 3);

      for (const kiln of this.kilns) {
        const dist = Math.hypot(kiln.x - this.player.x, kiln.y - this.player.y);
        if (dist <= kiln.interactRadius + kiln.radius) {
          const result = kiln.applyPulse(this.player.filament, this.particles);
          if (result.hit) {
            this.audio.playPulse(result.matched);
            if (result.matched) {
              this.temperature = Math.max(300, this.temperature - 28);
              this.score += result.completed ? 250 : 60;
            } else {
              this.temperature = Math.min(800, this.temperature + 42);
            }
          }
        }
      }
    }

    triggerGameOver(reason) {
      this.ui.gameOverReason.textContent = reason;
      this.ui.gameOverScore.textContent = `Final Score: ${this.score}`;
      this.stateManager.setState(GAME_STATE.GAME_OVER);
    }

    update(dt) {
      // Global shortcuts
      if (this.input.wasPressed("KeyP") || this.input.wasPressed("Escape")) {
        this.togglePause();
      }

      if (!this.stateManager.is(GAME_STATE.PLAYING)) {
        if (
          this.stateManager.is(GAME_STATE.MENU) ||
          this.stateManager.is(GAME_STATE.LEVEL_SELECT) ||
          this.stateManager.is(GAME_STATE.HOW_TO_PLAY) ||
          this.stateManager.is(GAME_STATE.SETTINGS)
        ) {
          this.menuBackdrop.update(dt);
        }
        this.input.endFrame();
        return;
      }

      // Filament switching
      if (this.input.wasPressed("Digit1")) {
        this.player.setFilament("amber");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("Digit2")) {
        this.player.setFilament("crimson");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("Digit3")) {
        this.player.setFilament("cyan");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("KeyQ")) {
        this.player.cycleFilament(-1);
        this.updateFilamentUI();
      } else if (this.input.wasPressed("KeyE")) {
        this.player.cycleFilament(1);
        this.updateFilamentUI();
      }

      // Pulse action
      if (this.input.wasPressed("Space") || this.input.mouse.justClicked) {
        this.triggerPulse();
      }

      const def = LEVELS[this.levelIndex];
      const activeKilns = this.kilns.filter((k) => !k.stabilized).length;

      // Update entities
      this.player.update(dt, this.input, this.obstacles);
      this.particles.update(dt);

      for (const kiln of this.kilns) {
        kiln.update(dt);
      }

      for (const core of this.cores) {
        core.update(dt);
      }

      for (const enemy of this.enemies) {
        enemy.update(dt, this.player, this.cores, this.obstacles);

        if (CollisionSystem.circleCircle(enemy, this.player)) {
          if (this.player.damage(18)) {
            this.particles.spawn(this.player.x, this.player.y, "#fb7185", 16, 150, 0.5, 3.8);
          }
        }

        for (const core of this.cores) {
          if (core.intact && CollisionSystem.circleCircle(enemy, core)) {
            core.damage(dt * 26);
          }
        }
      }

      // Temperature climbs while kilns remain unstabilized
      this.temperature += dt * def.tempRiseRate * (0.4 + activeKilns * 0.35);

      // Fail conditions
      if (this.player.health <= 0) {
        this.triggerGameOver("Your thermal suit was breached by resin hazards.");
      } else if (this.temperature >= 800) {
        this.triggerGameOver("Kiln temperature reached critical thermal runaway.");
      } else if (this.cores.every((c) => !c.intact)) {
        this.triggerGameOver("All fragile amber cores shattered.");
      } else if (activeKilns === 0) {
        this.unlockLevel(this.levelIndex + 2);
        this.score += Math.round(this.player.health * 2);
        this.ui.levelCompleteTitle.textContent = `${def.name} Stabilized`;
        this.ui.levelCompleteStats.textContent = `Score: ${this.score} • Final Temp: ${Math.round(this.temperature)}°C`;
        this.stateManager.setState(GAME_STATE.LEVEL_COMPLETE);
      }

      this.updateHUD();
      this.input.endFrame();
    }

    updateHUD() {
      this.ui.score.textContent = String(this.score);
      this.ui.level.textContent = `${this.levelIndex + 1} / ${LEVELS.length}`;
      this.ui.tempText.textContent = `${Math.round(this.temperature)}°C`;
      const tempPct = Math.max(0, Math.min(100, ((this.temperature - 300) / 500) * 100));
      this.ui.tempBar.style.width = `${tempPct}%`;

      this.ui.healthText.textContent = `${Math.round(this.player.health)}%`;
      this.ui.healthBar.style.width = `${this.player.health}%`;

      const intactCores = this.cores.filter((c) => c.intact).length;
      const doneKilns = this.kilns.filter((k) => k.stabilized).length;
      this.ui.cores.textContent = `Cores: ${intactCores}/${this.cores.length}`;
      this.ui.kilns.textContent = `Kilns: ${doneKilns}/${this.kilns.length}`;
      this.ui.objective.textContent = `${LEVELS[this.levelIndex].name} — Match filament colors & pulse kilns`;
    }

    render() {
      const ctx = this.ctx;
      const { scale, offsetX, offsetY, dpr } = this.view;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width / dpr, this.canvas.height / dpr);

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      const inMenu =
        this.stateManager.is(GAME_STATE.MENU) ||
        this.stateManager.is(GAME_STATE.LEVEL_SELECT) ||
        this.stateManager.is(GAME_STATE.HOW_TO_PLAY) ||
        this.stateManager.is(GAME_STATE.SETTINGS);

      if (inMenu) {
        this.menuBackdrop.draw(ctx);
        ctx.restore();
        return;
      }

      // Cavern floor
      const floor = ctx.createRadialGradient(
        WORLD.width * 0.5,
        WORLD.height * 0.48,
        80,
        WORLD.width * 0.5,
        WORLD.height * 0.5,
        WORLD.width * 0.65
      );
      floor.addColorStop(0, "#2f1e14");
      floor.addColorStop(1, "#180f0a");
      ctx.fillStyle = floor;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);

      // Subtle fossil grid lines
      ctx.strokeStyle = "rgba(245, 166, 35, 0.05)";
      ctx.lineWidth = 1;
      for (let x = WORLD.wallPadding; x < WORLD.width; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, WORLD.wallPadding);
        ctx.lineTo(x, WORLD.height - WORLD.wallPadding);
        ctx.stroke();
      }
      for (let y = WORLD.wallPadding; y < WORLD.height; y += 60) {
        ctx.beginPath();
        ctx.moveTo(WORLD.wallPadding, y);
        ctx.lineTo(WORLD.width - WORLD.wallPadding, y);
        ctx.stroke();
      }

      // Arena border walls
      ctx.strokeStyle = "rgba(245, 166, 35, 0.35)";
      ctx.lineWidth = 6;
      ctx.strokeRect(
        WORLD.wallPadding,
        WORLD.wallPadding,
        WORLD.width - WORLD.wallPadding * 2,
        WORLD.height - WORLD.wallPadding * 2
      );

      // Draw entities
      for (const obs of this.obstacles) obs.draw(ctx);
      for (const core of this.cores) core.draw(ctx);
      for (const kiln of this.kilns) {
        const near = Math.hypot(kiln.x - this.player.x, kiln.y - this.player.y) <= kiln.interactRadius + kiln.radius;
        kiln.draw(ctx, near);
      }
      for (const enemy of this.enemies) enemy.draw(ctx);
      this.player.draw(ctx);
      this.particles.draw(ctx);

      ctx.restore();
    }

    loop(timestamp) {
      if (!this.lastTime) this.lastTime = timestamp;
      const dt = Math.min(0.05, (timestamp - this.lastTime) / 1000);
      this.lastTime = timestamp;

      this.update(dt);
      this.render();
      requestAnimationFrame((t) => this.loop(t));
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    window.amberGame = new AmberPyrometerGame();
  });
})();
