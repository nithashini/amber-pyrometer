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
    red: { id: "red", label: "Red", hex: "#ef4444", glow: "rgba(239,68,68,0.48)" },
    blue: { id: "blue", label: "Blue", hex: "#3b82f6", glow: "rgba(59,130,246,0.48)" },
    yellow: { id: "yellow", label: "Yellow", hex: "#facc15", glow: "rgba(250,204,21,0.48)" },
    green: { id: "green", label: "Green", hex: "#22c55e", glow: "rgba(34,197,94,0.48)" },
    purple: { id: "purple", label: "Purple", hex: "#a855f7", glow: "rgba(168,85,247,0.48)" },
    orange: { id: "orange", label: "Orange", hex: "#f97316", glow: "rgba(249,115,22,0.48)" },
  };

  const FILAMENT_ORDER = ["red", "blue", "yellow", "green", "purple", "orange"];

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
      this.heatLevel = 0; // 0 to 1
      this.meltDrops = [];
    }

    get intact() {
      return this.integrity > 0;
    }

    update(dt, temperature = 400, kilns = []) {
      this.pulsePhase += dt * (this.integrity < 40 ? 6.5 : 3);

      // Compute local heat stress from global kiln temp + nearby unstabilized kilns
      let localHeat = Math.max(0, (temperature - 540) / 260);
      for (const kiln of kilns) {
        if (kiln.stabilized) continue;
        const dist = Math.hypot(kiln.x - this.x, kiln.y - this.y);
        if (dist < 280) {
          localHeat += (1 - dist / 280) * 0.45;
        }
      }
      this.heatLevel = Math.min(1, localHeat);

      // Melting droplets when warm or damaged
      if (this.intact && (this.heatLevel > 0.25 || this.integrity < 60)) {
        if (Math.random() < dt * (1.2 + this.heatLevel * 4)) {
          this.meltDrops.push({
            x: (Math.random() - 0.5) * this.radius * 1.1,
            y: this.radius * 0.5,
            vy: 28 + Math.random() * 24,
            life: 0.7 + Math.random() * 0.4,
            r: 2 + Math.random() * 2.2,
          });
        }
      }
      for (let i = this.meltDrops.length - 1; i >= 0; i--) {
        const d = this.meltDrops[i];
        d.y += d.vy * dt;
        d.life -= dt;
        if (d.life <= 0) this.meltDrops.splice(i, 1);
      }
    }

    damage(amount, particles = null) {
      if (!this.intact) return;
      const prev = this.integrity;
      this.integrity = Math.max(0, this.integrity - amount);
      if (particles && Math.floor(prev / 12) !== Math.floor(this.integrity / 12)) {
        particles.spawn(this.x, this.y, "#fbbf24", 6, 95, 0.45, 3);
      }
    }

    draw(ctx) {
      const ratio = this.integrity / this.maxIntegrity;
      const lowWarning = this.intact && ratio <= 0.4;
      const pulse = 1 + Math.sin(this.pulsePhase) * (lowWarning ? 0.14 : 0.08);
      ctx.save();

      // Golden core glow (or red warning pulse when integrity is low)
      if (this.intact) {
        const glow = ctx.createRadialGradient(this.x, this.y, 4, this.x, this.y, this.radius * 2.2 * pulse);
        if (lowWarning) {
          glow.addColorStop(0, "rgba(239, 68, 68, 0.65)");
          glow.addColorStop(1, "rgba(239, 68, 68, 0)");
        } else {
          glow.addColorStop(0, "rgba(255, 208, 102, 0.62)");
          glow.addColorStop(1, "rgba(245, 166, 35, 0)");
        }
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius * 2.2 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(this.x, this.y);

      // Melting amber droplets
      ctx.fillStyle = lowWarning ? "#fb923c" : "#fbbf24";
      for (const d of this.meltDrops) {
        ctx.globalAlpha = Math.max(0, d.life);
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Hexagonal amber crystal
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = Math.cos(angle) * this.radius;
        const py = Math.sin(angle) * this.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = !this.intact ? "#44362d" : lowWarning ? "#f97316" : "#f5a623";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = !this.intact ? "#6e5a4d" : "#fff0c2";
      ctx.stroke();

      // Progressive visible cracks as damage increases
      if (ratio < 0.78) {
        ctx.strokeStyle = "#3b1d08";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-4, -14);
        ctx.lineTo(2, -4);
        ctx.lineTo(-2, 4);
        ctx.stroke();
      }
      if (ratio < 0.52) {
        ctx.beginPath();
        ctx.moveTo(2, -4);
        ctx.lineTo(12, 2);
        ctx.moveTo(-12, 2);
        ctx.lineTo(-2, 4);
        ctx.stroke();
      }
      if (ratio < 0.28) {
        ctx.beginPath();
        ctx.moveTo(-2, 4);
        ctx.lineTo(6, 15);
        ctx.moveTo(-2, 4);
        ctx.lineTo(-9, 13);
        ctx.stroke();
      }

      // Integrity ring
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.strokeStyle = ratio > 0.4 ? "#ffd166" : "#ef4444";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Compact integrity bar beneath the core
      const bw = 42;
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(-bw / 2, this.radius + 13, bw, 5);
      ctx.fillStyle = ratio > 0.4 ? "#fbbf24" : "#ef4444";
      ctx.fillRect(-bw / 2, this.radius + 13, bw * ratio, 5);

      // Low-integrity warning indicator
      if (lowWarning) {
        ctx.font = "900 13px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = Math.floor(this.pulsePhase * 2) % 2 === 0 ? "#fecaca" : "#ef4444";
        ctx.fillText("!", 0, -this.radius - 11);
      }

      ctx.restore();
    }
  }

  class PyrometerKiln {
    constructor(x, y, sequence) {
      this.x = x;
      this.y = y;
      this.radius = 30;
      this.interactRadius = 86;
      this.sequence = Array.isArray(sequence) ? sequence : [sequence];
      this.step = 0; // how many sequence nodes matched
      this.progress = 0; // 0 to 100
      this.stabilized = false;
      this.pulsePhase = Math.random() * Math.PI * 2;
      this.errorTimer = 0;
    }

    get targetColor() {
      return this.sequence[Math.min(this.step, this.sequence.length - 1)];
    }

    resetSequence() {
      if (this.stabilized) return;
      this.step = 0;
      this.progress = 0;
      this.errorTimer = 0;
    }

    update(dt) {
      this.pulsePhase += dt * (this.stabilized ? 1.5 : 4.2);
      if (this.errorTimer > 0) this.errorTimer = Math.max(0, this.errorTimer - dt);
    }

    applyPulse(filamentColor, particles) {
      if (this.stabilized) return { hit: false, matched: false, completed: false };
      const expected = this.targetColor;
      const fil = FILAMENTS[expected];
      if (filamentColor === expected) {
        this.step += 1;
        this.progress = Math.round((this.step / this.sequence.length) * 100);
        particles.spawn(this.x, this.y, fil.hex, 14, 150, 0.5, 4);
        if (this.step >= this.sequence.length) {
          this.stabilized = true;
          this.progress = 100;
          particles.spawn(this.x, this.y, "#fff4cf", 26, 220, 0.85, 4.5);
          return { hit: true, matched: true, completed: true };
        }
        return { hit: true, matched: true, completed: false };
      }
      // Wrong filament triggers visual error shake & resets sequence step
      this.errorTimer = 0.45;
      this.step = 0;
      this.progress = 0;
      particles.spawn(this.x, this.y, "#ff5c5c", 14, 140, 0.45, 3.8);
      return { hit: true, matched: false, completed: false };
    }

    draw(ctx, playerNear) {
      const fil = FILAMENTS[this.targetColor];
      const glowRadius = this.radius * (2.0 + Math.sin(this.pulsePhase) * 0.12);
      const shakeX = this.errorTimer > 0 ? Math.sin(this.errorTimer * 55) * 5 : 0;

      ctx.save();
      ctx.translate(shakeX, 0);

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
      glow.addColorStop(
        0,
        this.errorTimer > 0
          ? "rgba(239, 68, 68, 0.65)"
          : this.stabilized
          ? "rgba(52, 211, 153, 0.45)"
          : fil.glow
      );
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(this.x, this.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Kiln base housing
      ctx.fillStyle = "#2b1c13";
      ctx.strokeStyle =
        this.errorTimer > 0 ? "#ef4444" : this.stabilized ? "#34d399" : fil.hex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner filament coil
      ctx.fillStyle =
        this.errorTimer > 0 ? "#ef4444" : this.stabilized ? "#34d399" : fil.hex;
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

      // Target sequence nodes above the kiln
      const total = this.sequence.length;
      const spacing = 18;
      const startX = this.x - ((total - 1) * spacing) / 2;
      const nodeY = this.y - this.radius - 18;
      for (let i = 0; i < total; i++) {
        const nodeColor = FILAMENTS[this.sequence[i]].hex;
        const matched = this.stabilized || i < this.step;
        const isCurrent = !this.stabilized && i === this.step;
        const nx = startX + i * spacing;

        ctx.beginPath();
        ctx.arc(nx, nodeY, isCurrent ? 7.5 : 6, 0, Math.PI * 2);
        ctx.fillStyle = nodeColor;
        ctx.globalAlpha = matched ? 1 : isCurrent ? 1 : 0.45;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = isCurrent ? 2.5 : 1.5;
        ctx.strokeStyle = matched ? "#34d399" : isCurrent ? "#fff4cf" : "rgba(0,0,0,0.6)";
        ctx.stroke();
      }

      // Label / progress readout
      ctx.font = "700 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = this.errorTimer > 0 ? "#fca5a5" : "#fdf1dc";
      ctx.fillText(
        this.errorTimer > 0
          ? "MISMATCH!"
          : this.stabilized
          ? "STABLE"
          : `${this.step}/${total} • ${fil.label.toUpperCase()}`,
        this.x,
        this.y + this.radius + 19
      );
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
      this.vx = 0;
      this.vy = 0;
      this.width = 28;
      this.height = 40;
      this.radius = 20;
      this.speed = 310;
      this.accel = 2100;
      this.friction = 1850;
      this.gravity = 1350;
      this.jumpForce = 560;
      this.grounded = false;
      this.facing = 1;
      this.animTime = 0;
      this.animState = "idle";
      this.interactTimer = 0;
      this.hurtTimer = 0;
      this.victory = false;
      this.health = 100;
      this.maxHealth = 100;
      this.filament = "red";
      this.aimAngle = 0;
      this.invulnTimer = 0;
      this.pulseWave = 0;
    }

    reset(x, y) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.grounded = false;
      this.animState = "idle";
      this.interactTimer = 0;
      this.hurtTimer = 0;
      this.victory = false;
      this.health = this.maxHealth;
      this.invulnTimer = 0;
      this.pulseWave = 0;
    }

    triggerInteract() {
      this.interactTimer = 0.28;
      this.pulseWave = 1;
    }

    triggerVictory() {
      this.victory = true;
      this.animState = "victory";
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

    damage(amount, knockFromX = null) {
      if (this.invulnTimer > 0) return false;
      this.health = Math.max(0, this.health - amount);
      this.invulnTimer = 0.85;
      this.hurtTimer = 0.32;
      if (knockFromX !== null) {
        const pushDir = this.x >= knockFromX ? 1 : -1;
        this.vx = pushDir * 220;
        this.vy = -210;
        this.grounded = false;
      }
      return true;
    }

    update(dt, input, obstacles, walkways = [], kilns = []) {
      const left = input.isDown("KeyA") || input.isDown("ArrowLeft");
      const right = input.isDown("KeyD") || input.isDown("ArrowRight");
      const dir = (right ? 1 : 0) - (left ? 1 : 0);

      // Smooth horizontal acceleration & friction
      if (dir !== 0) {
        this.vx += dir * this.accel * dt;
        this.vx = Math.max(-this.speed, Math.min(this.speed, this.vx));
        this.facing = dir;
        this.animTime += dt * (Math.abs(this.vx) > this.speed * 0.72 ? 14 : 9.5);
      } else {
        if (Math.abs(this.vx) <= this.friction * dt) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * this.friction * dt;
        this.animTime += dt * 2.2;
      }

      // Jump (W / Up Arrow / Space)
      const jumpPressed =
        input.wasPressed("KeyW") ||
        input.wasPressed("ArrowUp") ||
        input.wasPressed("Space");
      if (jumpPressed && this.grounded) {
        this.vy = -this.jumpForce;
        this.grounded = false;
      }

      // Apply gravity
      this.vy = Math.min(900, this.vy + this.gravity * dt);

      // Move horizontally & resolve solid obstacle + machinery collisions
      this.x += this.vx * dt;
      for (const obs of obstacles) {
        if (CollisionSystem.resolveCircleRect(this, obs)) {
          this.vx *= 0.25;
        }
      }
      for (const kiln of kilns) {
        const dx = this.x - kiln.x;
        const dy = this.y - kiln.y;
        const minDist = this.radius + kiln.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const overlap = minDist - dist;
          this.x += (dx / dist) * overlap;
          this.y += (dy / dist) * overlap;
          if (Math.abs(dx / dist) > 0.6) this.vx *= 0.3;
        }
      }

      // Move vertically & detect ground/platform landings
      const prevBottom = this.y + this.radius;
      this.y += this.vy * dt;
      this.grounded = false;

      const platforms = [...obstacles, ...walkways];
      for (const plat of platforms) {
        const withinX =
          this.x + this.radius * 0.65 > plat.x &&
          this.x - this.radius * 0.65 < plat.x + plat.w;
        const currBottom = this.y + this.radius;
        if (withinX && this.vy >= 0 && prevBottom <= plat.y + 14 && currBottom >= plat.y) {
          this.y = plat.y - this.radius;
          this.vy = 0;
          this.grounded = true;
        }
      }

      // Floor boundary
      const floorY = WORLD.height - WORLD.wallPadding - this.radius;
      if (this.y >= floorY) {
        this.y = floorY;
        this.vy = 0;
        this.grounded = true;
      }

      // Horizontal & top arena boundaries
      const minX = WORLD.wallPadding + this.radius;
      const maxX = WORLD.width - WORLD.wallPadding - this.radius;
      const minY = WORLD.wallPadding + this.radius;
      this.x = Math.max(minX, Math.min(maxX, this.x));
      if (this.y < minY) {
        this.y = minY;
        if (this.vy < 0) this.vy = 0;
      }

      this.aimAngle = Math.atan2(input.mouse.y - this.y, input.mouse.x - this.x);
      if (this.invulnTimer > 0) this.invulnTimer -= dt;
      if (this.pulseWave > 0) this.pulseWave = Math.max(0, this.pulseWave - dt * 2.8);
      if (this.interactTimer > 0) this.interactTimer = Math.max(0, this.interactTimer - dt);
      if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);

      // Update animation state (strictly decoupled from physics)
      if (this.victory) {
        this.animState = "victory";
      } else if (this.hurtTimer > 0) {
        this.animState = "damage";
      } else if (this.interactTimer > 0) {
        this.animState = "interacting";
      } else if (!this.grounded) {
        this.animState = this.vy < -20 ? "jumping" : "falling";
      } else if (Math.abs(this.vx) > this.speed * 0.72) {
        this.animState = "running";
      } else if (Math.abs(this.vx) > 20) {
        this.animState = "walking";
      } else {
        this.animState = "idle";
      }
    }

    draw(ctx) {
      const fil = FILAMENTS[this.filament];
      const state = this.animState;
      const isMoving = state === "walking" || state === "running";
      const isRunning = state === "running";
      const stride = isMoving ? Math.sin(this.animTime) * (isRunning ? 8 : 5) : 0;
      const bob =
        state === "victory"
          ? Math.abs(Math.sin(this.animTime * 2.6)) * 6
          : isMoving
          ? Math.abs(Math.sin(this.animTime)) * (isRunning ? 3.5 : 2)
          : Math.sin(this.animTime) * 1.1;
      const tilt =
        state === "damage"
          ? -0.22
          : isRunning
          ? 0.1
          : state === "jumping"
          ? -0.06
          : state === "falling"
          ? 0.08
          : 0;

      ctx.save();

      // Ground contact shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y + this.radius + 2, this.grounded ? 16 : 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Damage hazard flash ring
      if (state === "damage") {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 12, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(239, 68, 68, 0.8)";
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      // Pulse wave ring
      if (this.pulseWave > 0) {
        const waveRadius = this.radius + (1 - this.pulseWave) * 86;
        ctx.beginPath();
        ctx.arc(this.x, this.y, waveRadius, 0, Math.PI * 2);
        ctx.strokeStyle = fil.hex;
        ctx.globalAlpha = this.pulseWave * 0.78;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Soft filament lantern aura
      const aura = ctx.createRadialGradient(this.x, this.y, 4, this.x, this.y, 62);
      aura.addColorStop(0, state === "damage" ? "rgba(239,68,68,0.5)" : fil.glow);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 62, 0, Math.PI * 2);
      ctx.fill();

      // Flicker while invulnerable
      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 14) % 2 === 0) {
        ctx.globalAlpha = 0.5;
      }

      // Explorer sprite facing left or right
      ctx.translate(this.x, this.y - bob);
      ctx.scale(this.facing, 1);
      ctx.rotate(tilt);

      // Boots / legs
      ctx.fillStyle = "#3b2314";
      ctx.beginPath();
      if (state === "jumping" || state === "falling") {
        ctx.roundRect(-9, 9, 8, 10, 3);
        ctx.roundRect(2, 6, 8, 10, 3);
      } else {
        ctx.roundRect(-9 - stride * 0.65, 10, 8, 11, 3);
        ctx.roundRect(1 + stride * 0.65, 10, 8, 11, 3);
      }
      ctx.fill();

      // Pyrometer backpack tank
      ctx.fillStyle = "#5c3d2e";
      ctx.strokeStyle = "#d99b43";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-17, -6, 9, 17, 3);
      ctx.fill();
      ctx.stroke();

      // Explorer scarf fluttering slightly
      ctx.fillStyle = state === "damage" ? "#ef4444" : "#b45309";
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(-18 - (isRunning ? 7 : isMoving ? 4 : 0), 2 + Math.sin(this.animTime * 1.4) * 2.5);
      ctx.lineTo(-14, 7);
      ctx.lineTo(-4, 2);
      ctx.closePath();
      ctx.fill();

      // Suit torso
      ctx.fillStyle = state === "damage" ? "#fca5a5" : "#d6b98c";
      ctx.strokeStyle = "#3b271a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-10, -4, 20, 17, 6);
      ctx.fill();
      ctx.stroke();

      // Amber-cavern brass helmet
      ctx.fillStyle = state === "victory" ? "#f59e0b" : "#c98b32";
      ctx.strokeStyle = "#2b190d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -11, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing visor matching active filament
      ctx.fillStyle = state === "damage" ? "#ef4444" : fil.hex;
      ctx.beginPath();
      ctx.roundRect(1, -15, 10, 7, 3);
      ctx.fill();
      ctx.strokeStyle = "#fff4cf";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Handheld pyrometer lamp/tool (extends when interacting, raised on victory)
      const toolX = state === "interacting" ? 10 : 6;
      const toolY = state === "victory" ? -10 : 0;
      ctx.fillStyle = "#4b3527";
      ctx.fillRect(toolX, toolY, 10, 5);
      ctx.fillStyle = state === "damage" ? "#ef4444" : fil.hex;
      ctx.beginPath();
      ctx.arc(toolX + 11, toolY + 2.5, state === "interacting" ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Reusable Environment Elements (Used across all 5 levels)
  // ---------------------------------------------------------------------------
  class CrystalCluster {
    constructor(x, y, scale = 1, angle = 0) {
      this.x = x;
      this.y = y;
      this.scale = scale;
      this.angle = angle;
      this.phase = Math.random() * Math.PI * 2;
    }

    update(dt) {
      this.phase += dt * 2.2;
    }

    draw(ctx) {
      const pulse = 0.88 + Math.sin(this.phase) * 0.12;
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);
      ctx.scale(this.scale, this.scale);

      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 48 * pulse);
      glow.addColorStop(0, "rgba(255, 206, 86, 0.42)");
      glow.addColorStop(1, "rgba(245, 166, 35, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 48 * pulse, 0, Math.PI * 2);
      ctx.fill();

      const shards = [
        { ox: -10, oy: 4, w: 9, h: 26, a: -0.35 },
        { ox: 0, oy: 6, w: 12, h: 36, a: 0.04 },
        { ox: 11, oy: 5, w: 8, h: 22, a: 0.4 },
      ];
      for (const s of shards) {
        ctx.save();
        ctx.translate(s.ox, s.oy);
        ctx.rotate(s.a);
        const g = ctx.createLinearGradient(0, -s.h, 0, 0);
        g.addColorStop(0, "#fff0bd");
        g.addColorStop(0.55, "#f5a623");
        g.addColorStop(1, "#854d0e");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -s.h);
        ctx.lineTo(s.w, -s.h * 0.28);
        ctx.lineTo(s.w * 0.6, 0);
        ctx.lineTo(-s.w * 0.6, 0);
        ctx.lineTo(-s.w, -s.h * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 244, 207, 0.6)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  class Walkway {
    constructor(x, y, w, h) {
      this.x = x;
      this.y = y;
      this.w = w;
      this.h = h;
    }

    draw(ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.beginPath();
      ctx.roundRect(this.x + 4, this.y + 6, this.w, this.h, 8);
      ctx.fill();

      const grad = ctx.createLinearGradient(this.x, this.y, this.x, this.y + this.h);
      grad.addColorStop(0, "#4b382a");
      grad.addColorStop(1, "#2f2219");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "rgba(217, 155, 67, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(this.x, this.y, this.w, this.h, 8);
      ctx.fill();
      ctx.stroke();

      // Metal grate seams
      ctx.strokeStyle = "rgba(255, 214, 153, 0.12)";
      ctx.lineWidth = 1;
      const step = 28;
      if (this.w >= this.h) {
        for (let x = this.x + step; x < this.x + this.w; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, this.y + 4);
          ctx.lineTo(x, this.y + this.h - 4);
          ctx.stroke();
        }
      } else {
        for (let y = this.y + step; y < this.y + this.h; y += step) {
          ctx.beginPath();
          ctx.moveTo(this.x + 4, y);
          ctx.lineTo(this.x + this.w - 4, y);
          ctx.stroke();
        }
      }

      // Corner brass rivets
      ctx.fillStyle = "#d99b43";
      const r = 2.5;
      const corners = [
        [this.x + 9, this.y + 9],
        [this.x + this.w - 9, this.y + 9],
        [this.x + 9, this.y + this.h - 9],
        [this.x + this.w - 9, this.y + this.h - 9],
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  class ResinPool {
    constructor(x, y, rx, ry) {
      this.x = x;
      this.y = y;
      this.rx = rx;
      this.ry = ry;
      this.phase = Math.random() * Math.PI * 2;
    }

    update(dt) {
      this.phase += dt * 3;
    }

    containsPoint(px, py) {
      const dx = (px - this.x) / this.rx;
      const dy = (py - this.y) / this.ry;
      return dx * dx + dy * dy <= 1;
    }

    draw(ctx) {
      ctx.save();
      // Outer warm glow
      const glow = ctx.createRadialGradient(this.x, this.y, 10, this.x, this.y, Math.max(this.rx, this.ry) * 1.15);
      glow.addColorStop(0, "rgba(245, 158, 11, 0.42)");
      glow.addColorStop(1, "rgba(245, 158, 11, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, this.rx * 1.15, this.ry * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      // Molten amber pool body
      const grad = ctx.createRadialGradient(this.x, this.y, 4, this.x, this.y, Math.max(this.rx, this.ry));
      grad.addColorStop(0, "#fbbf24");
      grad.addColorStop(0.65, "#b45309");
      grad.addColorStop(1, "#5b2406");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "rgba(255, 224, 130, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, this.rx, this.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Animated bubbles
      for (let i = 0; i < 3; i++) {
        const t = (this.phase * 0.5 + i * 2.1) % 3;
        const bx = this.x + Math.cos(i * 2.3 + this.phase * 0.25) * (this.rx * 0.42);
        const by = this.y + Math.sin(i * 1.9 + this.phase * 0.2) * (this.ry * 0.4);
        const br = 3 + Math.sin(t) * 3.5;
        if (br > 0.5) {
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(255, 240, 194, 0.6)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  class ConveyorBelt {
    constructor(x, y, w, h, dirX = 1, dirY = 0, speed = 78) {
      this.x = x;
      this.y = y;
      this.w = w;
      this.h = h;
      this.dirX = dirX;
      this.dirY = dirY;
      this.speed = speed;
      this.offset = 0;
    }

    update(dt) {
      this.offset = (this.offset + dt * 42) % 28;
    }

    containsPoint(px, py) {
      return px >= this.x && px <= this.x + this.w && py >= this.y && py <= this.y + this.h;
    }

    draw(ctx) {
      ctx.save();
      ctx.fillStyle = "#1f1814";
      ctx.strokeStyle = "rgba(217, 155, 67, 0.55)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(this.x, this.y, this.w, this.h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(this.x + 2, this.y + 2, this.w - 4, this.h - 4, 6);
      ctx.clip();

      ctx.strokeStyle = "rgba(245, 166, 35, 0.55)";
      ctx.lineWidth = 3;
      const horizontal = Math.abs(this.dirX) >= Math.abs(this.dirY);
      if (horizontal) {
        const dir = this.dirX >= 0 ? 1 : -1;
        const shift = dir * this.offset;
        for (let cx = this.x - 28; cx < this.x + this.w + 28; cx += 28) {
          const px = cx + shift;
          const midY = this.y + this.h / 2;
          ctx.beginPath();
          ctx.moveTo(px - dir * 8, this.y + 10);
          ctx.lineTo(px + dir * 6, midY);
          ctx.lineTo(px - dir * 8, this.y + this.h - 10);
          ctx.stroke();
        }
      } else {
        const dir = this.dirY >= 0 ? 1 : -1;
        const shift = dir * this.offset;
        for (let cy = this.y - 28; cy < this.y + this.h + 28; cy += 28) {
          const py = cy + shift;
          const midX = this.x + this.w / 2;
          ctx.beginPath();
          ctx.moveTo(this.x + 10, py - dir * 8);
          ctx.lineTo(midX, py + dir * 6);
          ctx.lineTo(this.x + this.w - 10, py - dir * 8);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.restore();
    }
  }

  class FossilDecor {
    constructor(x, y, radius = 26, angle = 0) {
      this.x = x;
      this.y = y;
      this.radius = radius;
      this.angle = angle;
    }

    draw(ctx) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);
      ctx.strokeStyle = "rgba(217, 185, 139, 0.22)";
      ctx.lineWidth = 2.5;
      // Ammonite spiral
      ctx.beginPath();
      for (let t = 0; t < Math.PI * 5; t += 0.25) {
        const r = (t / (Math.PI * 5)) * this.radius;
        const px = Math.cos(t) * r;
        const py = Math.sin(t) * r;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Level Definitions (5 Distinct Fossilized Amber Caverns)
  // ---------------------------------------------------------------------------
  const LEVELS = [
    {
      name: "Entry Gallery",
      spawn: { x: 160, y: 350 },
      walkways: [
        new Walkway(90, 310, 1020, 80),
        new Walkway(220, 120, 80, 200),
      ],
      conveyors: [
        new ConveyorBelt(470, 500, 250, 54, 1, 0, 72),
      ],
      resinPools: [
        new ResinPool(240, 540, 72, 42),
        new ResinPool(940, 350, 58, 38),
      ],
      crystals: [
        new CrystalCluster(74, 80, 1.0, 0.3),
        new CrystalCluster(1126, 86, 1.05, -0.35),
        new CrystalCluster(76, 620, 0.95, 2.5),
        new CrystalCluster(1124, 620, 1.0, -2.5),
      ],
      fossils: [
        new FossilDecor(180, 220, 28, 0.4),
        new FossilDecor(880, 210, 22, -0.6),
        new FossilDecor(540, 610, 26, 1.2),
      ],
      obstacles: [
        new Obstacle(360, 140, 80, 140),
        new Obstacle(360, 420, 80, 140),
        new Obstacle(760, 270, 90, 160),
      ],
      cores: [{ x: 600, y: 350 }],
      kilns: [
        { x: 260, y: 120, sequence: ["red", "yellow"] },
        { x: 960, y: 150, sequence: ["blue", "green"] },
        { x: 960, y: 550, sequence: ["purple", "orange"] },
      ],
      enemies: [
        { x: 620, y: 110, speed: 78 },
        { x: 620, y: 590, speed: 78 },
      ],
      tempRiseRate: 3.1,
    },
    {
      name: "Resin Conduits",
      spawn: { x: 120, y: 350 },
      walkways: [
        new Walkway(80, 315, 1040, 70),
        new Walkway(565, 185, 70, 330),
      ],
      conveyors: [
        new ConveyorBelt(375, 180, 56, 140, 0, 1, 80),
        new ConveyorBelt(770, 380, 56, 140, 0, -1, 80),
      ],
      resinPools: [
        new ResinPool(430, 560, 68, 42),
        new ResinPool(770, 145, 68, 42),
      ],
      crystals: [
        new CrystalCluster(75, 180, 1.0, 0.2),
        new CrystalCluster(1125, 180, 1.0, -0.2),
        new CrystalCluster(75, 520, 1.0, 2.7),
        new CrystalCluster(1125, 520, 1.0, -2.7),
      ],
      fossils: [
        new FossilDecor(200, 350, 30, 0.2),
        new FossilDecor(1000, 350, 28, -0.5),
      ],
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
        { x: 210, y: 120, sequence: ["red", "blue", "yellow"] },
        { x: 210, y: 580, sequence: ["green", "purple", "orange"] },
        { x: 1010, y: 120, sequence: ["orange", "yellow", "red"] },
        { x: 1010, y: 580, sequence: ["blue", "purple", "green"] },
      ],
      enemies: [
        { x: 600, y: 240, speed: 92 },
        { x: 600, y: 460, speed: 92 },
        { x: 980, y: 350, speed: 88 },
      ],
      tempRiseRate: 3.9,
    },
    {
      name: "Conveyor Foundry",
      spawn: { x: 110, y: 350 },
      walkways: [
        new Walkway(80, 315, 180, 70),
        new Walkway(940, 315, 180, 70),
      ],
      conveyors: [
        new ConveyorBelt(260, 190, 680, 54, 1, 0, 92),
        new ConveyorBelt(260, 456, 680, 54, -1, 0, 92),
      ],
      resinPools: [
        new ResinPool(600, 120, 78, 36),
        new ResinPool(600, 580, 78, 36),
      ],
      crystals: [
        new CrystalCluster(110, 100, 1.05, 0.35),
        new CrystalCluster(1090, 100, 1.05, -0.35),
        new CrystalCluster(110, 600, 1.05, 2.5),
        new CrystalCluster(1090, 600, 1.05, -2.5),
      ],
      fossils: [
        new FossilDecor(360, 350, 26, 0.8),
        new FossilDecor(840, 350, 26, -0.8),
      ],
      obstacles: [
        new Obstacle(450, 300, 70, 100),
        new Obstacle(680, 300, 70, 100),
      ],
      cores: [{ x: 600, y: 350 }],
      kilns: [
        { x: 200, y: 115, sequence: ["yellow", "orange", "red"] },
        { x: 1000, y: 115, sequence: ["blue", "green", "purple"] },
        { x: 200, y: 585, sequence: ["purple", "red", "blue"] },
        { x: 1000, y: 585, sequence: ["green", "yellow", "orange"] },
      ],
      enemies: [
        { x: 400, y: 120, speed: 95 },
        { x: 800, y: 580, speed: 95 },
        { x: 600, y: 270, speed: 90 },
      ],
      tempRiseRate: 4.3,
    },
    {
      name: "Molten Basin",
      spawn: { x: 140, y: 350 },
      walkways: [
        new Walkway(220, 315, 760, 70),
        new Walkway(565, 110, 70, 480),
      ],
      conveyors: [
        new ConveyorBelt(260, 140, 220, 50, 1, 0, 82),
        new ConveyorBelt(720, 510, 220, 50, -1, 0, 82),
      ],
      resinPools: [
        new ResinPool(340, 240, 82, 46),
        new ResinPool(860, 240, 82, 46),
        new ResinPool(340, 460, 82, 46),
        new ResinPool(860, 460, 82, 46),
      ],
      crystals: [
        new CrystalCluster(80, 90, 1.1, 0.3),
        new CrystalCluster(1120, 90, 1.1, -0.3),
        new CrystalCluster(80, 610, 1.1, 2.6),
        new CrystalCluster(1120, 610, 1.1, -2.6),
      ],
      fossils: [
        new FossilDecor(600, 350, 36, 0.5),
      ],
      obstacles: [
        new Obstacle(490, 220, 65, 65),
        new Obstacle(645, 220, 65, 65),
        new Obstacle(490, 415, 65, 65),
        new Obstacle(645, 415, 65, 65),
      ],
      cores: [
        { x: 600, y: 170 },
        { x: 600, y: 530 },
      ],
      kilns: [
        { x: 180, y: 130, sequence: ["red", "green", "blue", "yellow"] },
        { x: 1020, y: 130, sequence: ["purple", "orange", "red", "green"] },
        { x: 180, y: 570, sequence: ["yellow", "blue", "purple", "orange"] },
        { x: 1020, y: 570, sequence: ["green", "orange", "blue", "red"] },
      ],
      enemies: [
        { x: 400, y: 350, speed: 98 },
        { x: 800, y: 350, speed: 98 },
        { x: 600, y: 350, speed: 102 },
      ],
      tempRiseRate: 4.6,
    },
    {
      name: "Heart of G1520",
      spawn: { x: 120, y: 350 },
      walkways: [
        new Walkway(90, 315, 1020, 70),
        new Walkway(565, 90, 70, 520),
      ],
      conveyors: [
        new ConveyorBelt(320, 120, 200, 52, 1, 0, 96),
        new ConveyorBelt(680, 120, 200, 52, -1, 0, 96),
        new ConveyorBelt(320, 528, 200, 52, 1, 0, 96),
        new ConveyorBelt(680, 528, 200, 52, -1, 0, 96),
      ],
      resinPools: [
        new ResinPool(280, 350, 58, 42),
        new ResinPool(920, 350, 58, 42),
        new ResinPool(600, 230, 62, 34),
        new ResinPool(600, 470, 62, 34),
      ],
      crystals: [
        new CrystalCluster(75, 85, 1.15, 0.3),
        new CrystalCluster(1125, 85, 1.15, -0.3),
        new CrystalCluster(75, 615, 1.15, 2.5),
        new CrystalCluster(1125, 615, 1.15, -2.5),
        new CrystalCluster(600, 65, 0.9, Math.PI),
        new CrystalCluster(600, 635, 0.9, 0),
      ],
      fossils: [
        new FossilDecor(420, 250, 28, 0.3),
        new FossilDecor(780, 250, 28, -0.3),
        new FossilDecor(420, 450, 28, 1.0),
        new FossilDecor(780, 450, 28, -1.0),
      ],
      obstacles: [
        new Obstacle(410, 290, 65, 120),
        new Obstacle(725, 290, 65, 120),
      ],
      cores: [
        { x: 600, y: 350 },
        { x: 180, y: 180 },
        { x: 1020, y: 520 },
      ],
      kilns: [
        { x: 180, y: 100, sequence: ["red", "orange", "yellow", "green", "blue"] },
        { x: 1020, y: 100, sequence: ["purple", "blue", "green", "yellow", "orange"] },
        { x: 180, y: 600, sequence: ["green", "purple", "red", "blue", "yellow"] },
        { x: 1020, y: 600, sequence: ["orange", "red", "purple", "green", "blue"] },
        { x: 600, y: 120, sequence: ["yellow", "red", "blue", "orange", "purple"] },
      ],
      enemies: [
        { x: 460, y: 180, speed: 104 },
        { x: 740, y: 180, speed: 104 },
        { x: 460, y: 520, speed: 104 },
        { x: 740, y: 520, speed: 104 },
      ],
      tempRiseRate: 5.0,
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
      this.walkways = [];
      this.conveyors = [];
      this.resinPools = [];
      this.crystals = [];
      this.fossils = [];
      this.cores = [];
      this.kilns = [];
      this.enemies = [];
      this.ambientDust = Array.from({ length: 30 }, () => ({
        x: Math.random() * WORLD.width,
        y: Math.random() * WORLD.height,
        r: 1 + Math.random() * 2.2,
        vy: 8 + Math.random() * 18,
        drift: Math.random() * Math.PI * 2,
      }));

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

      document.getElementById("btn-reset-puzzle").addEventListener("click", () => {
        this.resetNearbyPuzzles();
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
      this.obstacles = def.obstacles || [];
      this.walkways = def.walkways || [];
      this.conveyors = def.conveyors || [];
      this.resinPools = def.resinPools || [];
      this.crystals = def.crystals || [];
      this.fossils = def.fossils || [];
      this.cores = def.cores.map((c) => new AmberCore(c.x, c.y));
      this.kilns = def.kilns.map((k) => new PyrometerKiln(k.x, k.y, k.sequence || k.color));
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

    resetNearbyPuzzles() {
      let didReset = false;
      for (const kiln of this.kilns) {
        const dist = Math.hypot(kiln.x - this.player.x, kiln.y - this.player.y);
        if (!kiln.stabilized && (dist <= kiln.interactRadius + kiln.radius || kiln.step > 0)) {
          kiln.resetSequence();
          didReset = true;
        }
      }
      if (didReset) {
        this.audio.playClick();
      }
    }

    triggerPulse() {
      this.player.triggerInteract();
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

      // Restart level (R)
      if (this.input.wasPressed("KeyR")) {
        this.loadLevel(this.levelIndex, true);
        this.input.endFrame();
        return;
      }

      // Filament switching (1-6 or Q to cycle)
      if (this.input.wasPressed("Digit1")) {
        this.player.setFilament("red");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("Digit2")) {
        this.player.setFilament("blue");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("Digit3")) {
        this.player.setFilament("yellow");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("Digit4")) {
        this.player.setFilament("green");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("Digit5")) {
        this.player.setFilament("purple");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("Digit6")) {
        this.player.setFilament("orange");
        this.updateFilamentUI();
      } else if (this.input.wasPressed("KeyQ")) {
        this.player.cycleFilament(1);
        this.updateFilamentUI();
      }

      // Reset nearby kiln puzzle sequence (X)
      if (this.input.wasPressed("KeyX")) {
        this.resetNearbyPuzzles();
      }

      // Activate nearby pyrometer kiln (E or mouse click)
      if (this.input.wasPressed("KeyE") || this.input.mouse.justClicked) {
        this.triggerPulse();
      }

      const def = LEVELS[this.levelIndex];
      const activeKilns = this.kilns.filter((k) => !k.stabilized).length;

      // Update entities & environment
      this.player.update(dt, this.input, this.obstacles, this.walkways, this.kilns);
      this.particles.update(dt);

      for (const dust of this.ambientDust) {
        dust.y -= dust.vy * dt;
        dust.x += Math.sin(dust.drift + dust.y * 0.02) * 8 * dt;
        if (dust.y < WORLD.wallPadding) {
          dust.y = WORLD.height - WORLD.wallPadding;
          dust.x = WORLD.wallPadding + Math.random() * (WORLD.width - WORLD.wallPadding * 2);
        }
      }

      for (const c of this.crystals) c.update(dt);
      for (const belt of this.conveyors) {
        belt.update(dt);
        if (belt.containsPoint(this.player.x, this.player.y)) {
          this.player.x += belt.dirX * belt.speed * dt;
          this.player.y += belt.dirY * belt.speed * dt;
          CollisionSystem.clampToArena(this.player);
        }
      }
      for (const pool of this.resinPools) {
        pool.update(dt);
        if (pool.containsPoint(this.player.x, this.player.y)) {
          this.temperature = Math.min(800, this.temperature + dt * 16);
          if (Math.random() < dt * 3) {
            this.particles.spawn(this.player.x, this.player.y, "#fbbf24", 1, 50, 0.35, 3);
          }
          this.player.health = Math.max(0, this.player.health - dt * 10);
        }
      }

      for (const kiln of this.kilns) {
        kiln.update(dt);
      }

      for (const core of this.cores) {
        core.update(dt, this.temperature, this.kilns);
        // Excessive kiln temperature gradually damages cores
        if (core.intact && core.heatLevel > 0.35) {
          core.damage(dt * (core.heatLevel * 3.8), this.particles);
        }
      }

      for (const enemy of this.enemies) {
        enemy.update(dt, this.player, this.cores, this.obstacles);

        for (const belt of this.conveyors) {
          if (belt.containsPoint(enemy.x, enemy.y)) {
            enemy.x += belt.dirX * belt.speed * 0.75 * dt;
            enemy.y += belt.dirY * belt.speed * 0.75 * dt;
            CollisionSystem.clampToArena(enemy);
          }
        }

        if (CollisionSystem.circleCircle(enemy, this.player)) {
          if (this.player.damage(18, enemy.x)) {
            this.particles.spawn(this.player.x, this.player.y, "#fb7185", 16, 150, 0.5, 3.8);
          }
        }

        for (const core of this.cores) {
          if (core.intact && CollisionSystem.circleCircle(enemy, core)) {
            core.damage(dt * 18, this.particles);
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
      } else if (this.cores.some((c) => !c.intact)) {
        this.triggerGameOver("A fragile amber core shattered.");
      } else if (activeKilns === 0) {
        this.player.triggerVictory();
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

      // Draw environment layers
      for (const fossil of this.fossils) fossil.draw(ctx);
      for (const walkway of this.walkways) walkway.draw(ctx);
      for (const pool of this.resinPools) pool.draw(ctx);
      for (const belt of this.conveyors) belt.draw(ctx);
      for (const crystal of this.crystals) crystal.draw(ctx);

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

      // Ambient drifting golden cavern dust
      ctx.save();
      ctx.fillStyle = "#ffd166";
      for (const dust of this.ambientDust) {
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(dust.x, dust.y, dust.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Atmospheric warm cavern vignette & depth lighting
      const vignette = ctx.createRadialGradient(
        WORLD.width * 0.5,
        WORLD.height * 0.48,
        WORLD.height * 0.34,
        WORLD.width * 0.5,
        WORLD.height * 0.5,
        WORLD.width * 0.68
      );
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(1, "rgba(12, 6, 2, 0.52)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);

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
