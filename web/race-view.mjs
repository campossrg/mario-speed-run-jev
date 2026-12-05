const palettes = {
  greenwood: ["#173345", "#224c57", "#306955", "#669b60", "#40584b"],
  caverns: ["#171530", "#30234a", "#503362", "#9274be", "#463454"],
  castle: ["#141c2b", "#263449", "#39445d", "#bd8958", "#514355"],
};

export function raceView(canvas) {
  const ctx = canvas.getContext("2d");
  const atlas = new Image();
  atlas.src = "./assets/sprites.svg";
  const unit = 28;
  const floor = 199;

  function sprite(frame, x, y, size, flip = false) {
    if (!atlas.naturalWidth) {
      ctx.fillStyle = "#ffd36a";
      ctx.fillRect(x - size / 4, y - size * 0.65, size / 2, size * 0.65);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(atlas, frame * 32, 0, 32, 32, -size / 2, -size, size, size);
    ctx.restore();
  }

  function arrow(x, y, dx, dy, color) {
    if (!dx && !dy) return;
    const angle = Math.atan2(dy, dx);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy);
    ctx.lineTo(x + dx - 7 * Math.cos(angle - 0.5), y + dy - 7 * Math.sin(angle - 0.5));
    ctx.moveTo(x + dx, y + dy);
    ctx.lineTo(x + dx - 7 * Math.cos(angle + 0.5), y + dy - 7 * Math.sin(angle + 0.5));
    ctx.stroke();
  }

  return function draw({ game, theme, overlay, target, trail, source, label, finish }) {
    const bounds = game.platform_bounds();
    const [sky, far, near, turf, brick] = palettes[theme] ?? palettes.greenwood;
    const playerX = game.player_x();
    const playerY = game.player_y();
    const [vx, vy] = game.velocity();
    const leftEdge = (bounds[0] - 2) * unit;
    const rightEdge = (bounds[bounds.length - 2] + 3) * unit;
    const camera = Math.max(leftEdge, Math.min(playerX * unit - canvas.width * 0.34, rightEdge - canvas.width));
    const xAt = (x) => x * unit - camera;
    const yAt = (y) => floor - y * unit;
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const [layer, color] of [[0.24, far], [0.42, near]]) {
      ctx.fillStyle = color;
      const shift = (camera * layer) % 106;
      for (let x = -106; x < canvas.width + 106; x += 106) {
        const xb = x - shift;
        ctx.beginPath();
        ctx.moveTo(xb, canvas.height);
        ctx.lineTo(xb, 184 - layer * 90);
        ctx.lineTo(xb + 35, 122 - layer * 80 + ((x / 106) % 3) * 11);
        ctx.lineTo(xb + 106, 192 - layer * 70);
        ctx.lineTo(xb + 106, canvas.height);
        ctx.fill();
      }
    }
    for (let i = 0; i < bounds.length; i += 3) {
      const [left, right, y] = bounds.subarray(i, i + 3);
      const top = yAt(y);
      for (let x = left; x <= right; x++) {
        const edge = xAt(x - 0.5);
        ctx.fillStyle = brick; ctx.fillRect(edge, top, unit - 1, 23);
        ctx.fillStyle = turf; ctx.fillRect(edge, top, unit - 1, 5);
        ctx.fillStyle = sky; ctx.fillRect(edge + 5, top + 12, 9, 2);
      }
    }
    sprite(13, xAt(finish), yAt(bounds[bounds.length - 1]), 55);
    const objects = game.objects();
    for (let i = 0; i < objects.length; i += 5) {
      const [, kind, x, y, active] = objects.subarray(i, i + 5);
      ctx.globalAlpha = (kind === 4 || kind === 9) && !active ? 0.64 : 1;
      sprite(kind === 9 ? 13 : kind + 4, xAt(x), yAt(y), kind === 4 ? 55 : 31);
      ctx.globalAlpha = 1;
    }
    const runner = !game.is_grounded() ? (vy > 0 ? 3 : 4) : vx ? 1 + (game.ticks() % 2) : 0;
    sprite(runner, xAt(playerX), yAt(playerY), 38, vx < 0);
    if (!overlay) return;
    const px = xAt(playerX);
    const py = yAt(playerY) - 25;
    arrow(px, py, vx * 25, -Math.max(-3, Math.min(3, vy)) * 14, "#80dcff");
    arrow(px - 15, py + 4, 0, 22, "#9baec8");
    if (target) {
      ctx.strokeStyle = "#fbd687";
      ctx.lineWidth = 2;
      ctx.strokeRect(xAt(target.left - 0.5), yAt(target.y) - 41, (target.right - target.left + 1) * unit, 47);
    }
    if (trail?.length > 2) {
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = "#ddbeff";
      ctx.beginPath();
      ctx.moveTo(xAt(trail[0]), yAt(trail[1]) - 17);
      for (let i = 2; i < trail.length; i += 2) ctx.lineTo(xAt(trail[i]), yAt(trail[i + 1]) - 17);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ddbeff";
      ctx.beginPath();
      ctx.arc(xAt(trail[trail.length - 2]), yAt(trail[trail.length - 1]) - 17, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (label) {
      ctx.font = "bold 14px system-ui";
      const text = `${source}: ${label}`;
      const width = Math.min(canvas.width - 26, ctx.measureText(text).width + 20);
      ctx.fillStyle = "#10182b"; ctx.fillRect(13, 13, width, 29);
      ctx.fillStyle = "#f3e7c7"; ctx.fillText(text, 23, 33, width - 18);
    }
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
