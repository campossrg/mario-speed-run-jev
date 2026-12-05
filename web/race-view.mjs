const palettes = {
  greenwood: { sky: "#122b49", air: "#287b87", horizon: "#a9dfbf", far: "#37777b", near: "#205359", rim: "#76e7c4", rock: "#274858", shade: "#173345" },
  caverns: { sky: "#181e43", air: "#353164", horizon: "#8d70a0", far: "#4a426f", near: "#302f54", rim: "#b6a1e9", rock: "#484367", shade: "#262a48" },
  castle: { sky: "#192340", air: "#595277", horizon: "#d79384", far: "#655c7b", near: "#463c59", rim: "#fac18b", rock: "#55546d", shade: "#2c344b" },
};

const modulo = (value, size) => ((value % size) + size) % size;
const cell = 96;

export function raceView(canvas) {
  const ctx = canvas.getContext("2d");
  const atlas = new Image();
  atlas.src = "./assets/sprites.svg";
  const unit = 28;
  const floor = 275;
  const { width, height } = canvas;
  const gradients = Object.fromEntries(Object.entries(palettes).map(([theme, palette]) => {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, palette.sky);
    sky.addColorStop(.63, palette.air);
    sky.addColorStop(1, palette.horizon);
    return [theme, sky];
  }));

  function polygon(fill, points) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }

  function disc(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function ridge(color, camera, scale, baseline, rise) {
    const shift = modulo(camera * scale, 390);
    for (let i = -390; i < width + 390; i += 390) {
      const x = i - shift;
      polygon(color, [x, height, x, baseline, x + 47, baseline - rise * .28,
        x + 124, baseline - rise, x + 178, baseline - rise * .55,
        x + 222, baseline - rise * .75, x + 294, baseline - rise * .26,
        x + 345, baseline - rise * .1, x + 390, baseline, x + 390, height]);
    }
  }

  function backdrop(theme, palette, camera) {
    ctx.fillStyle = gradients[theme];
    ctx.fillRect(0, 0, width, height);
    const sun = width * .78 - modulo(camera * .12, 210);
    if (theme !== "caverns") {
      disc(sun, 92, 83, "#fff3c414");
      disc(sun, 92, 61, "#fff0c52b");
      disc(sun, 92, 41, theme === "castle" ? "#ffd1a3bf" : "#d7f4cea8");
      ctx.fillStyle = "#dff9ea35";
      for (let i = 0; i < 6; i++) {
        const x = modulo(i * 193 - camera * .26, width + 200) - 100;
        ctx.beginPath();
        ctx.ellipse(x, 68 + (i % 3) * 47, 54 + (i % 3) * 15, 2.5, -.11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ridge(palette.far, camera, .3, floor + 59, theme === "caverns" ? 212 : 152);
    ridge(palette.near, camera, .53, floor + 87, theme === "caverns" ? 135 : 102);

    const shift = modulo(camera * .58, 187);
    for (let i = -187; i < width + 187; i += 187) {
      const x = i - shift;
      if (theme === "greenwood") {
        polygon("#2b646c", [x + 25, height, x + 25, 265, x + 69, 234, x + 103, 253, x + 121, height]);
        ctx.strokeStyle = "#98d6be61";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 69, 248); ctx.lineTo(x + 81, 259); ctx.lineTo(x + 87, 332);
        ctx.stroke();
      } else if (theme === "caverns") {
        polygon("#a083c34c", [x + 12, 196, x + 36, 124, x + 59, 175, x + 46, 232]);
        polygon("#c8d6f16e", [x + 36, 124, x + 43, 186, x + 22, 185]);
      } else {
        polygon("#55485e", [x + 16, height, x + 16, 188, x + 35, 177, x + 35, 154, x + 57, 154,
          x + 57, 179, x + 75, 186, x + 75, height]);
        ctx.fillStyle = "#ea927d87";
        ctx.fillRect(x + 29, 197, 8, 24);
        ctx.fillRect(x + 53, 197, 8, 24);
      }
    }
    // These lights are scenery, not simulation objects.
    for (let i = 1; i < 24; i++) {
      const x = modulo(i * 143 - camera * .22, width);
      const y = 31 + (i * 43) % 212;
      disc(x, y, i % 3 === 0 ? 1.8 : 1, "#e4ffeb58");
    }
  }

  function platform(x, y, length, palette) {
    if (x + length < 0 || x > width) return;
    polygon(palette.shade, [x, y + 3, x + length, y + 3, x + length - 9, y + 27,
      x + length - 29, y + 40, x + 24, y + 40, x + 8, y + 28]);
    polygon(palette.rock, [x, y, x + length, y, x + length - 4, y + 16,
      x + length - 19, y + 25, x + 17, y + 25, x + 5, y + 18]);
    const begin = Math.max(0, Math.floor(-x / unit));
    const end = Math.min(Math.floor(length / unit), Math.ceil((width - x) / unit));
    ctx.strokeStyle = palette.shade;
    ctx.lineWidth = 2;
    for (let i = begin; i < end; i++) {
      const left = x + i * unit;
      ctx.beginPath();
      ctx.moveTo(left + 6, y + 8); ctx.lineTo(left + 13, y + 16); ctx.lineTo(left + 23, y + 16);
      ctx.stroke();
    }
    ctx.fillStyle = palette.rim;
    ctx.fillRect(x, y, length, 3);
    if (length > 40) {
      ctx.fillStyle = "#e4ffed90";
      ctx.fillRect(x + 10, y + 1, length - 20, 1);
    }
  }

  function sprite(frame, x, y, size, flip = false) {
    if (x < -size || x > width + size) return;
    if (!atlas.naturalWidth) {
      disc(x, y - size * .35, size * .17, "#78dec8");
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(atlas, frame * cell, 0, cell, cell, -size / 2, -size, size, size);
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
    sprite(13, xAt(finish), yAt(bounds[bounds.length - 1]), 64);
    const objects = game.objects();
    for (let i = 0; i < objects.length; i += 5) {
      const [, kind, x, y, active] = objects.subarray(i, i + 5);
      let frame = kind + 4;
      if (kind === 1 && tick % 4 >= 2) frame = 16;
      else if (kind === 2 && tick % 2) frame = 15;
      else if (kind === 4 && active) frame = 14;
      else if (kind === 9) frame = 13;
      ctx.globalAlpha = (kind === 8 && active) || (kind === 9 && !active) ? .47 : 1;
      sprite(frame, xAt(x), yAt(y), kind === 4 ? 76 : kind === 9 ? 48 : 46);
      ctx.globalAlpha = 1;
    }
    if (grounded) {
      ctx.fillStyle = "#192e456c";
      ctx.beginPath(); ctx.ellipse(xAt(playerX) + 2, yAt(playerY) + 1, 17, 3, 0, 0, Math.PI * 2); ctx.fill();
    }
    const runner = !grounded ? (vy > 0 ? 3 : 4) : vx ? 1 + (tick % 2) : 0;
    sprite(runner, xAt(playerX), yAt(playerY), 66, vx < 0);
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
