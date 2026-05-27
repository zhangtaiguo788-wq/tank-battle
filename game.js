(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const ui = {
    score: document.getElementById("score"),
    lives: document.getElementById("lives"),
    wave: document.getElementById("wave"),
    enemies: document.getElementById("enemies"),
    overlay: document.getElementById("overlay"),
    kicker: document.getElementById("overlay-kicker"),
    title: document.getElementById("overlay-title"),
    text: document.getElementById("overlay-text"),
    start: document.getElementById("start"),
    restart: document.getElementById("restart"),
  };

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;
  const DIRECTIONS = {
    up: { x: 0, y: -1, angle: -Math.PI / 2 },
    right: { x: 1, y: 0, angle: 0 },
    down: { x: 0, y: 1, angle: Math.PI / 2 },
    left: { x: -1, y: 0, angle: Math.PI },
  };
  const keys = new Set();

  const walls = [
    { x: 155, y: 100, w: 38, h: 172 },
    { x: 155, y: 335, w: 38, h: 172 },
    { x: 350, y: 165, w: 130, h: 38 },
    { x: 350, y: 397, w: 130, h: 38 },
    { x: 570, y: 100, w: 38, h: 172 },
    { x: 570, y: 335, w: 38, h: 172 },
    { x: 748, y: 210, w: 52, h: 180 },
  ];

  let state;
  let lastTime = 0;
  let animationId = null;

  function freshState() {
    return {
      running: false,
      paused: false,
      over: false,
      score: 0,
      lives: 3,
      wave: 1,
      spawnTimer: 0,
      spawnRemaining: 4,
      shake: 0,
      bullets: [],
      enemies: [],
      particles: [],
      player: createTank(WIDTH / 2, HEIGHT - 62, "player"),
    };
  }

  function createTank(x, y, team) {
    return {
      x,
      y,
      w: 36,
      h: 36,
      team,
      direction: team === "player" ? "up" : "down",
      speed: team === "player" ? 205 : 72 + Math.random() * 24,
      cooldown: 0,
      decisionTimer: 0,
      flash: 0,
    };
  }

  function rect(entity) {
    return {
      x: entity.x - entity.w / 2,
      y: entity.y - entity.h / 2,
      w: entity.w,
      h: entity.h,
    };
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function blocked(tank, nextX, nextY) {
    const next = rect({ ...tank, x: nextX, y: nextY });
    if (next.x < 10 || next.y < 10 || next.x + next.w > WIDTH - 10 || next.y + next.h > HEIGHT - 10) {
      return true;
    }
    if (walls.some((wall) => overlaps(next, wall))) {
      return true;
    }
    const others = [state.player, ...state.enemies].filter((other) => other !== tank);
    return others.some((other) => overlaps(next, rect(other)));
  }

  function moveTank(tank, direction, distance) {
    tank.direction = direction;
    const movement = DIRECTIONS[direction];
    const nextX = tank.x + movement.x * distance;
    const nextY = tank.y + movement.y * distance;
    if (!blocked(tank, nextX, nextY)) {
      tank.x = nextX;
      tank.y = nextY;
      return true;
    }
    return false;
  }

  function fire(tank) {
    if (tank.cooldown > 0 || !state.running || state.paused) {
      return;
    }
    const direction = DIRECTIONS[tank.direction];
    state.bullets.push({
      x: tank.x + direction.x * 25,
      y: tank.y + direction.y * 25,
      vx: direction.x * 430,
      vy: direction.y * 430,
      r: 4,
      team: tank.team,
    });
    tank.cooldown = tank.team === "player" ? 0.3 : 0.95 + Math.random() * 0.7;
  }

  function createBurst(x, y, color, count = 12) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const force = 48 + Math.random() * 125;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * force,
        vy: Math.sin(angle) * force,
        radius: 2 + Math.random() * 4,
        life: 0.35 + Math.random() * 0.38,
        color,
      });
    }
  }

  function spawnEnemy() {
    const spawnPoints = [
      { x: 72, y: 52 },
      { x: WIDTH / 2, y: 52 },
      { x: WIDTH - 72, y: 52 },
    ];
    const available = spawnPoints.filter((point) => {
      const candidate = createTank(point.x, point.y, "enemy");
      return ![state.player, ...state.enemies].some((tank) => overlaps(rect(candidate), rect(tank)));
    });
    if (!available.length) {
      return false;
    }
    const point = available[Math.floor(Math.random() * available.length)];
    state.enemies.push(createTank(point.x, point.y, "enemy"));
    return true;
  }

  function updatePlayer(dt) {
    const movementKeys = [
      ["ArrowUp", "up"],
      ["KeyW", "up"],
      ["ArrowRight", "right"],
      ["KeyD", "right"],
      ["ArrowDown", "down"],
      ["KeyS", "down"],
      ["ArrowLeft", "left"],
      ["KeyA", "left"],
    ];
    const requested = movementKeys.find(([key]) => keys.has(key));
    if (requested) {
      moveTank(state.player, requested[1], state.player.speed * dt);
    }
    if (keys.has("Space")) {
      fire(state.player);
    }
  }

  function updateEnemies(dt) {
    const choices = Object.keys(DIRECTIONS);
    for (const enemy of state.enemies) {
      enemy.cooldown -= dt;
      enemy.flash = Math.max(0, enemy.flash - dt);
      enemy.decisionTimer -= dt;

      const xDistance = state.player.x - enemy.x;
      const yDistance = state.player.y - enemy.y;
      const alignedX = Math.abs(xDistance) < 20;
      const alignedY = Math.abs(yDistance) < 20;
      if (alignedX || alignedY) {
        enemy.direction = alignedX ? (yDistance > 0 ? "down" : "up") : xDistance > 0 ? "right" : "left";
        fire(enemy);
      }

      if (enemy.decisionTimer <= 0) {
        if (Math.random() < 0.62) {
          enemy.direction =
            Math.abs(xDistance) > Math.abs(yDistance)
              ? xDistance > 0
                ? "right"
                : "left"
              : yDistance > 0
                ? "down"
                : "up";
        } else {
          enemy.direction = choices[Math.floor(Math.random() * choices.length)];
        }
        enemy.decisionTimer = 0.45 + Math.random() * 1.2;
        if (Math.random() < 0.38) {
          fire(enemy);
        }
      }

      if (!moveTank(enemy, enemy.direction, enemy.speed * dt)) {
        enemy.direction = choices[Math.floor(Math.random() * choices.length)];
        enemy.decisionTimer = 0;
      }
    }
  }

  function updateBullets(dt) {
    for (const bullet of state.bullets) {
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
    }

    state.bullets = state.bullets.filter((bullet) => {
      if (bullet.x < 0 || bullet.x > WIDTH || bullet.y < 0 || bullet.y > HEIGHT) {
        return false;
      }
      if (walls.some((wall) => overlaps({ x: bullet.x - 3, y: bullet.y - 3, w: 6, h: 6 }, wall))) {
        createBurst(bullet.x, bullet.y, "#9eac82", 5);
        return false;
      }

      if (bullet.team === "player") {
        const enemy = state.enemies.find((target) =>
          overlaps({ x: bullet.x - 4, y: bullet.y - 4, w: 8, h: 8 }, rect(target)),
        );
        if (enemy) {
          state.enemies = state.enemies.filter((target) => target !== enemy);
          state.score += 100;
          state.shake = 0.18;
          createBurst(enemy.x, enemy.y, "#e88641", 18);
          return false;
        }
      } else if (
        overlaps({ x: bullet.x - 4, y: bullet.y - 4, w: 8, h: 8 }, rect(state.player))
      ) {
        damagePlayer();
        return false;
      }
      return true;
    });
  }

  function damagePlayer() {
    if (state.player.flash > 0) {
      return;
    }
    state.lives -= 1;
    state.shake = 0.3;
    state.player.flash = 1.1;
    createBurst(state.player.x, state.player.y, "#e8553d", 20);
    if (state.lives <= 0) {
      endGame();
    } else {
      state.player.x = WIDTH / 2;
      state.player.y = HEIGHT - 62;
      state.player.direction = "up";
    }
  }

  function updateParticles(dt) {
    for (const particle of state.particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.94;
      particle.vy *= 0.94;
      particle.life -= dt;
    }
    state.particles = state.particles.filter((particle) => particle.life > 0);
  }

  function nextWaveIfNeeded() {
    if (!state.spawnRemaining && !state.enemies.length) {
      state.wave += 1;
      state.spawnRemaining = Math.min(3 + state.wave * 2, 13);
      state.spawnTimer = 1.3;
      state.score += 250;
    }
  }

  function update(dt) {
    state.player.cooldown = Math.max(0, state.player.cooldown - dt);
    state.player.flash = Math.max(0, state.player.flash - dt);
    state.shake = Math.max(0, state.shake - dt);
    updatePlayer(dt);
    updateEnemies(dt);
    updateBullets(dt);
    updateParticles(dt);

    state.spawnTimer -= dt;
    if (state.spawnRemaining > 0 && state.spawnTimer <= 0 && state.enemies.length < 4) {
      if (spawnEnemy()) {
        state.spawnRemaining -= 1;
      }
      state.spawnTimer = Math.max(0.5, 1.45 - state.wave * 0.07);
    }
    nextWaveIfNeeded();
    syncHud();
  }

  function drawBackground() {
    ctx.fillStyle = "#0b1712";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = "rgba(137, 164, 120, 0.07)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= HEIGHT; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }
  }

  function drawWalls() {
    for (const wall of walls) {
      ctx.fillStyle = "#314438";
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      ctx.strokeStyle = "#55634e";
      ctx.strokeRect(wall.x + 2, wall.y + 2, wall.w - 4, wall.h - 4);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.24)";
      for (let y = wall.y + 20; y < wall.y + wall.h; y += 22) {
        ctx.beginPath();
        ctx.moveTo(wall.x, y);
        ctx.lineTo(wall.x + wall.w, y);
        ctx.stroke();
      }
    }
  }

  function drawTank(tank) {
    if (tank.flash > 0 && Math.floor(tank.flash * 14) % 2 === 0) {
      return;
    }
    ctx.save();
    ctx.translate(tank.x, tank.y);
    ctx.rotate(DIRECTIONS[tank.direction].angle);
    const body = tank.team === "player" ? "#b4d14b" : "#dc7043";
    const detail = tank.team === "player" ? "#e0f471" : "#f5a357";
    ctx.fillStyle = "#222c26";
    ctx.fillRect(-19, -19, 38, 8);
    ctx.fillRect(-19, 11, 38, 8);
    ctx.fillStyle = body;
    ctx.fillRect(-14, -14, 28, 28);
    ctx.fillStyle = detail;
    ctx.fillRect(-4, -7, 26, 14);
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }
    drawBackground();
    drawWalls();
    drawTank(state.player);
    state.enemies.forEach(drawTank);

    for (const bullet of state.bullets) {
      ctx.fillStyle = bullet.team === "player" ? "#efff94" : "#ffbe70";
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, bullet.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const particle of state.particles) {
      ctx.globalAlpha = Math.min(1, particle.life * 2.8);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function syncHud() {
    ui.score.textContent = String(state.score).padStart(4, "0");
    ui.lives.textContent = state.lives;
    ui.wave.textContent = String(state.wave).padStart(2, "0");
    ui.enemies.textContent = state.enemies.length + state.spawnRemaining;
  }

  function frame(time) {
    const dt = Math.min((time - lastTime) / 1000, 0.035);
    lastTime = time;
    if (state.running && !state.paused) {
      update(dt);
    }
    draw();
    animationId = requestAnimationFrame(frame);
  }

  function startGame() {
    state = freshState();
    state.running = true;
    state.spawnTimer = 0.25;
    ui.kicker.textContent = "MISSION ACTIVE";
    ui.overlay.classList.add("hidden");
    syncHud();
  }

  function endGame() {
    state.running = false;
    state.over = true;
    ui.kicker.textContent = "MISSION OVER";
    ui.title.textContent = "任务失败";
    ui.text.textContent = `最终得分 ${state.score}。重新部署，再次守住阵地。`;
    ui.start.textContent = "重新开始";
    ui.overlay.classList.remove("hidden");
  }

  function togglePause() {
    if (!state.running || state.over) {
      return;
    }
    state.paused = !state.paused;
    if (state.paused) {
      ui.kicker.textContent = "TACTICAL HOLD";
      ui.title.textContent = "已暂停";
      ui.text.textContent = "战场暂时静止。按 P 或下方按钮继续战斗。";
      ui.start.textContent = "继续战斗";
      ui.overlay.classList.remove("hidden");
    } else {
      ui.kicker.textContent = "MISSION ACTIVE";
      ui.overlay.classList.add("hidden");
    }
  }

  document.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
      event.preventDefault();
    }
    if (event.code === "KeyP" && !event.repeat) {
      togglePause();
      return;
    }
    if (event.code === "Space" && !event.repeat) {
      fire(state.player);
    }
    keys.add(event.code);
  });
  document.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => keys.clear());
  ui.start.addEventListener("click", () => {
    if (state.paused) {
      togglePause();
    } else {
      startGame();
    }
  });
  ui.restart.addEventListener("click", startGame);

  state = freshState();
  syncHud();
  draw();
  if (!animationId) {
    animationId = requestAnimationFrame(frame);
  }
})();
