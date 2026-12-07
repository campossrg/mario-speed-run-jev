// Super Mario Bros. sprites (Nintendo's) are used here for personal testing only; see assets/README.md.
const palettes = {
  greenwood: { sky: "#5c94fc", ground: "ground_overworld", hills: ["#00a800", "#58d854"] },
  caverns: { sky: "#00101e", ground: "ground_underground", hills: ["#0c1c33", "#12294a"] },
  castle: { sky: "#1c0808", ground: "ground_castle", hills: ["#2a1414", "#3a1c1c"] },
};

// name -> number of animation frames (files are name.png, or name0.png, name1.png, ...).
const spriteFrames = {
  mario_idle: 1, mario_jump: 1, mario_walk: 3, goomba: 2, paratroopa: 2, spiny: 2, bowser: 1,
  coin: 5, mushroom: 1, qblock: 5, hard_block: 1, goal_pole: 1,
  ground_overworld: 1, ground_underground: 1, ground_castle: 1,
};

const modulo = (value, size) => ((value % size) + size) % size;

export function raceView(canvas) {
  const ctx = canvas.getContext("2d");
  const images = {};
  for (const [name, count] of Object.entries(spriteFrames)) {
    images[name] = Array.from({ length: count }, (_, i) => {
      const image = new Image();
      image.src = `./assets/sprites/${name}${count > 1 ? i : ""}.png`;
      return image;
    });
  }
  const unit = 28;
  const floor = 275;
  const body = 2.2;         // scale for characters, enemies and items
  const { width, height } = canvas;

  function disc(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function hill(x, baseY, w, h, palette) {
    ctx.fillStyle = palette.hills[0];
    ctx.beginPath(); ctx.ellipse(x, baseY, w / 2, h, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = palette.hills[1];
    ctx.beginPath(); ctx.ellipse(x - w * .08, baseY, w * .34, h * .72, 0, Math.PI, 0); ctx.fill();
  }

  function cloud(x, y, scale) {
    ctx.fillStyle = "#fcfcfc";
    for (const [dx, dy, r] of [[0, 0, 13], [17, -7, 16], [37, 0, 13], [18, 4, 14]]) disc(x + dx * scale, y + dy * scale, r * scale, "#fcfcfc");
  }

  function backdrop(theme, palette, camera) {
    ctx.fillStyle = palette.sky;
    ctx.fillRect(0, 0, width, height);
    if (theme === "greenwood") {
      for (let i = 0; i < 5; i++) cloud(modulo(i * 260 - camera * .2, width + 300) - 100, 50 + (i % 3) * 38, 1 + (i % 2) * .3);
    }
    const spacing = 420;
    const shift = modulo(camera * .5, spacing);
    for (let i = -1; i < width / spacing + 2; i++) {
      const x = i * spacing - shift;
      hill(x + 90, floor, 190, 70, palette);
      hill(x + 330, floor, 120, 42, palette);
    }
    if (theme !== "greenwood") {
      ctx.fillStyle = "#ffffff1a";
      for (let i = 1; i < 24; i++) {
        disc(modulo(i * 143 - camera * .22, width), 31 + (i * 43) % 212, i % 3 === 0 ? 1.8 : 1, "#ffffff2e");
      }
    }
  }

  function drawTile(name, x, y) {
    const image = images[name][0];
    if (image.naturalWidth) ctx.drawImage(image, x, y, unit + 0.5, unit + 0.5);
  }

  function platform(x, y, length, palette) {
    if (x + length < 0 || x > width) return;
    const begin = Math.max(0, Math.floor(-x / unit));
    const end = Math.min(Math.ceil(length / unit), Math.ceil((width - x) / unit));
    const rows = Math.max(1, Math.min(2, Math.ceil((height - y) / unit)));
    for (let i = begin; i < end; i++) {
      for (let row = 0; row < rows; row++) drawTile(palette.ground, Math.floor(x + i * unit), Math.floor(y + row * unit));
    }
  }

  function sprite(name, frame, x, y, scale, flip = false) {
    if (x < -120 || x > width + 120) return;
    const image = images[name][frame % images[name].length];
    if (!image.naturalWidth) {
      disc(x, y - 14, 6, "#fc9838");
      return;
    }
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(image, -w / 2, -h, w, h);
    ctx.restore();
  }

  function arrow(x, y, dx, dy, color) {
    if (!dx && !dy) return;
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy);
    ctx.lineTo(x + dx - 7 * Math.cos(angle - 0.5), y + dy - 7 * Math.sin(angle - 0.5));
    ctx.moveTo(x + dx, y + dy);
    ctx.lineTo(x + dx - 7 * Math.cos(angle + 0.5), y + dy - 7 * Math.sin(angle + 0.5));
    ctx.strokeStyle = "#172b42";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function decisionOverlay(xAt, yAt, playerX, playerY, vx, vy, target, trail, source, label) {
    const px = xAt(playerX);
    const py = yAt(playerY) - 36;
    arrow(px, py, vx * 25, -Math.max(-3, Math.min(3, vy)) * 14, "#80dcff");
    arrow(px - 25, py + 4, 0, 22, "#9baec8");
    if (target) {
      ctx.strokeStyle = "#fbd687";
      ctx.lineWidth = 2;
      ctx.strokeRect(xAt(target.left - 0.5), yAt(target.y) - 52, (target.right - target.left + 1) * unit, 58);
    }
    if (trail?.length > 2) {
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = "#ddbeff";
      ctx.beginPath();
      ctx.moveTo(xAt(trail[0]), yAt(trail[1]) - 17);
      for (let i = 2; i < trail.length; i += 2) ctx.lineTo(xAt(trail[i]), yAt(trail[i + 1]) - 17);
      ctx.stroke();
      ctx.setLineDash([]);
      disc(xAt(trail[trail.length - 2]), yAt(trail[trail.length - 1]) - 17, 4, "#ddbeff");
    }
    if (label) {
      ctx.font = "bold 14px system-ui";
      const text = `${source}: ${label}`;
      const w = Math.min(width - 26, ctx.measureText(text).width + 24);
      ctx.fillStyle = "#10182b";
      ctx.beginPath(); ctx.roundRect(13, 13, w, 31, 7); ctx.fill();
      ctx.fillStyle = "#e4f6ed";
      ctx.fillText(text, 25, 33, w - 24);
    }
  }

  return function draw({ game, theme = "greenwood", overlay, target, trail, source, label, finish }) {
    const bounds = game.platform_bounds();
    const palette = palettes[theme];
    const playerX = game.player_x();
    const playerY = game.player_y();
    const [vx, vy] = game.velocity();
    const tick = game.ticks();
    const grounded = game.is_grounded();
    const leftEdge = (bounds[0] - 2) * unit;
    const rightEdge = (bounds[bounds.length - 2] + 3) * unit;
    const camera = Math.max(leftEdge, Math.min(playerX * unit - width * .34, rightEdge - width));
    const xAt = (x) => x * unit - camera;
    const yAt = (y) => floor - y * unit;
    backdrop(theme, palette, camera);
    for (let i = 0; i < bounds.length; i += 3) {
      const [left, right, y] = bounds.subarray(i, i + 3);
      platform(xAt(left - .5), yAt(y), (right - left + 1) * unit, palette);
    }
    ctx.imageSmoothingEnabled = false;
    sprite("goal_pole", 0, xAt(finish), yAt(bounds[bounds.length - 1]), 1);
    const objects = game.objects();
    for (let i = 0; i < objects.length; i += 5) {
      const [, kind, x, y, active] = objects.subarray(i, i + 5);
      const flap = Math.floor(tick / 6);
      ctx.globalAlpha = (kind === 8 && active) || (kind === 9 && !active) ? .47 : 1;
      const at = (name, frame = 0, scale = body) => sprite(name, frame, xAt(x), yAt(y), scale);
      if (kind === 1) at("goomba", flap);
      else if (kind === 2) at("paratroopa", flap);
      else if (kind === 3) at("spiny", flap);
      else if (kind === 4) {
        // Armored phases are greyed out; a bright Bowser is the stompable one.
        if (!active) ctx.filter = "grayscale(1) brightness(.6)";
        at("bowser");
        ctx.filter = "none";
      } else if (kind === 5) at("coin", flap);
      else if (kind === 6) at("mushroom");
      else if (kind === 7) at("qblock", flap);
      else if (kind === 8) at("hard_block");
      else if (kind === 9) at("goal_pole", 0, .6);
      ctx.globalAlpha = 1;
    }
    if (grounded) {
      ctx.fillStyle = "#0000004d";
      ctx.beginPath(); ctx.ellipse(xAt(playerX) + 2, yAt(playerY) + 1, 14, 3, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (!grounded) sprite("mario_jump", 0, xAt(playerX), yAt(playerY), body, vx < 0);
    else if (vx) sprite("mario_walk", Math.floor(tick / 3), xAt(playerX), yAt(playerY), body, vx < 0);
    else sprite("mario_idle", 0, xAt(playerX), yAt(playerY), body, vx < 0);
    if (overlay) decisionOverlay(xAt, yAt, playerX, playerY, vx, vy, target, trail, source, label);
  };
}

export function raceAudio() {
  let context;
  let muted = false;
  function tone(note, length, volume) {
    if (!context || muted || context.state !== "running") return;
    const voice = context.createOscillator();
    const gain = context.createGain();
    voice.type = "triangle";
    voice.frequency.value = 440 * 2 ** ((note - 69) / 12);
    gain.gain.value = volume;
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + length);
    voice.connect(gain); gain.connect(context.destination);
    voice.start(); voice.stop(context.currentTime + length);
  }
  return {
    enable() {
      try { context ??= new AudioContext(); void context.resume().catch(() => {}); } catch { /* Optional audio. */ }
    },
    mute(value) { muted = value; },
    jump() { tone(76, 0.085, 0.035); },
    coin() { tone(88, 0.15, 0.04); },
    finish() { tone(84, 0.28, 0.05); },
    tick(tick) {
      const melody = [55, 60, 64, 67, 55, 62, 65, 69, 53, 60, 65, 67, 50, 57, 62, 65];
      if (tick % 2 === 0) tone(melody[(tick / 2) % melody.length], 0.14, 0.016);
    },
  };
}
