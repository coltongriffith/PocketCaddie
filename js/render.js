// Canvas renderer: course, hazards, ball, trails, particles, aim UI.
window.PC = window.PC || {};

PC.render = (function () {
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawCourse(ctx, G) {
    const hole = G.sim.hole;
    const c = G.theme.colors;
    const m = hole.margin;
    const t = G.sim.time;

    // fringe (outer wall area)
    ctx.fillStyle = c.fringe;
    ctx.fillRect(0, 0, hole.w, hole.h);

    // mowed stripes
    for (let y = m, i = 0; y < hole.h - m; y += 80, i++) {
      ctx.fillStyle = i % 2 === 0 ? c.bg1 : c.bg2;
      ctx.fillRect(m, y, hole.w - 2 * m, Math.min(80, hole.h - m - y));
    }

    // space theme: stars on the fringe
    if (hole.themeId === 'space') {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let i = 0; i < 40; i++) {
        const sx = (i * 173.3) % hole.w;
        const sy = (i * 211.7) % hole.h;
        if (sx > m && sx < hole.w - m && sy > m && sy < hole.h - m) continue;
        ctx.fillRect(sx, sy, 2, 2);
      }
    }

    // slopes (tint + animated chevrons)
    for (const sl of hole.slopes) {
      ctx.fillStyle = c.slope;
      ctx.fillRect(sl.x, sl.y, sl.w, sl.h);
      const ang = Math.atan2(sl.ay, sl.ax);
      const phase = (t * 40) % 36;
      ctx.save();
      ctx.translate(sl.x + sl.w / 2, sl.y + sl.h / 2);
      ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      const span = Math.max(sl.w, sl.h) / 2;
      for (let d = -span + phase; d < span; d += 36) {
        ctx.beginPath();
        ctx.moveTo(d - 9, -12); ctx.lineTo(d, 0); ctx.lineTo(d - 9, 12);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ice
    for (const r of hole.ice) {
      ctx.fillStyle = c.ice;
      roundRect(ctx, r.x, r.y, r.w, r.h, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      ctx.save();
      ctx.clip();
      for (let i = 0; i < 4; i++) {
        const off = r.x + ((i * 97) % r.w);
        ctx.beginPath();
        ctx.moveTo(off, r.y);
        ctx.lineTo(off - 40, r.y + r.h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // sand
    for (let i = 0; i < hole.sand.length; i++) {
      const s = hole.sand[i];
      ctx.fillStyle = c.sandEdge;
      ctx.beginPath(); ctx.ellipse(s.x, s.y + 3, s.r, s.r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.sand;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      for (let j = 0; j < 6; j++) {
        const a = (i * 2.3 + j * 1.7) % (Math.PI * 2);
        ctx.fillRect(s.x + Math.cos(a) * s.r * 0.5, s.y + Math.sin(a) * s.r * 0.4, 3, 2);
      }
    }

    // water / lava
    for (const r of hole.water) {
      if (r.w <= 0 || r.h <= 0) continue;
      ctx.fillStyle = c.water;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = c.waterHi;
      ctx.lineWidth = 2;
      ctx.save();
      ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      for (let row = 0; row < 3; row++) {
        const wy = r.y + (row + 0.5) * (r.h / 3);
        ctx.beginPath();
        for (let x = r.x; x <= r.x + r.w; x += 8) {
          const yy = wy + Math.sin(x * 0.045 + t * 2.2 + row * 2) * 4;
          if (x === r.x) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      ctx.restore();
      if (hole.themeId === 'volcano') {
        ctx.fillStyle = 'rgba(255,140,40,0.18)';
        ctx.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);
      }
    }

    // walls
    for (const w of hole.walls) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(ctx, w.x + 3, w.y + 5, w.w, w.h, 8); ctx.fill();
      ctx.fillStyle = c.wall;
      roundRect(ctx, w.x, w.y, w.w, w.h, 8); ctx.fill();
      ctx.fillStyle = c.wallTop;
      roundRect(ctx, w.x + 2, w.y + 2, w.w - 4, Math.max(4, w.h - 10), 6); ctx.fill();
    }

    // bumpers
    for (const b of hole.bumpers) {
      const p = PC.physics.bumperPos(b, t);
      if (b.move) { // travel track
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (b.move.axis === 'x') { ctx.moveTo(b.x - b.move.amp, b.y); ctx.lineTo(b.x + b.move.amp, b.y); }
        else { ctx.moveTo(b.x, b.y - b.move.amp); ctx.lineTo(b.x, b.y + b.move.amp); }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.arc(p.x + 2, p.y + 4, b.r, 0, Math.PI * 2); ctx.fill();
      const grad = ctx.createRadialGradient(p.x - b.r * 0.3, p.y - b.r * 0.4, b.r * 0.2, p.x, p.y, b.r);
      grad.addColorStop(0, '#ff8a8a');
      grad.addColorStop(1, '#c23b3b');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(p.x, p.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, b.r * 0.62, 0, Math.PI * 2); ctx.stroke();
    }

    // tee pad
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.arc(hole.tee.x, hole.tee.y, 20, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hole.tee.x, hole.tee.y, 20, 0, Math.PI * 2); ctx.stroke();

    // cup + flag
    const cup = hole.cup;
    const pulse = (G.shotCard === 'magnet') ? 1 + Math.sin(t * 6) * 0.12 : 1;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(cup.x, cup.y + 2, hole.cupR * pulse + 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0c0f0c';
    ctx.beginPath(); ctx.arc(cup.x, cup.y, hole.cupR * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cup.x, cup.y, hole.cupR * pulse + 1, 0, Math.PI * 2); ctx.stroke();
    // flag
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(cup.x, cup.y); ctx.lineTo(cup.x, cup.y - 52); ctx.stroke();
    const wave = Math.sin(t * 3) * 4;
    ctx.fillStyle = '#ff4d4d';
    ctx.beginPath();
    ctx.moveTo(cup.x, cup.y - 52);
    ctx.lineTo(cup.x + 30, cup.y - 44 + wave);
    ctx.lineTo(cup.x, cup.y - 36);
    ctx.closePath();
    ctx.fill();
  }

  function drawBall(ctx, G) {
    const ball = G.sim.ball;
    if (G.ballHidden) return;
    const r = PC.physics.ballRadius();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.arc(ball.x + 2, ball.y + 3, r, 0, Math.PI * 2); ctx.fill();
    const spec = PC.BALLS[G.save.ball] || PC.BALLS.standard;
    const grad = ctx.createRadialGradient(ball.x - 3, ball.y - 4, 2, ball.x, ball.y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, spec.color);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2); ctx.stroke();
  }

  function drawGhost(ctx, G) {
    if (!G.botSim || G.botHidden) return;
    const b = G.botSim.ball;
    const r = PC.physics.ballRadius();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.arc(b.x + 2, b.y + 3, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cfd4ff';
    ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(40,40,80,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function drawAim(ctx, G) {
    const aim = G.aim;
    if (!aim || aim.power <= 0.02) return;
    const ball = G.sim.ball;
    const guideF = (G.mods && G.mods.guideF) || 1;
    const len = (60 + aim.power * 240) * guideF;
    const maxed = aim.power >= 0.999;

    // power ring (gold at full power)
    ctx.strokeStyle = maxed ? 'rgba(255,217,94,0.95)' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = maxed ? 5 : 4;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, 26, -Math.PI / 2, -Math.PI / 2 + aim.power * Math.PI * 2); ctx.stroke();

    // power readout
    ctx.font = '700 26px -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = maxed ? '#ffd95e' : 'rgba(255,255,255,0.9)';
    ctx.fillText(`${Math.round(aim.power * 100)}%`, ball.x, ball.y - 42);

    if (G.shotCard === 'windread' && aim.previewPts && aim.previewPts.length) {
      ctx.fillStyle = 'rgba(140,220,255,0.9)';
      for (let i = 0; i < aim.previewPts.length; i++) {
        const p = aim.previewPts[i];
        const rr = 4.5 * (1 - i / aim.previewPts.length) + 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // straight dotted guide
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 1; i <= 8; i++) {
        const f = i / 8;
        ctx.beginPath();
        ctx.arc(ball.x + aim.dirx * len * f, ball.y + aim.diry * len * f, 5 - f * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // pull-back rubber band
    ctx.strokeStyle = `rgba(255,217,94,${0.4 + aim.power * 0.5})`;
    ctx.lineWidth = 3 + aim.power * 4;
    ctx.beginPath();
    ctx.moveTo(ball.x, ball.y);
    ctx.lineTo(ball.x - aim.dirx * aim.power * 130, ball.y - aim.diry * aim.power * 130);
    ctx.stroke();
  }

  function drawFx(ctx, G) {
    for (const p of G.fx) {
      const lf = p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, lf);
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * lf;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.6 - lf * 0.6), 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * lf, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawWind(ctx, G) {
    const wind = G.sim.hole.wind;
    if (wind.mag < 10) return;
    const t = G.sim.time;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    const nx = wind.x / wind.mag, ny = wind.y / wind.mag;
    for (let i = 0; i < 7; i++) {
      const seedX = (i * 167.7) % G.sim.hole.w;
      const seedY = (i * 251.3) % G.sim.hole.h;
      const drift = (t * (40 + wind.mag) + i * 120) % 900;
      const x = (seedX + nx * drift + G.sim.hole.w) % G.sim.hole.w;
      const y = (seedY + ny * drift + G.sim.hole.h) % G.sim.hole.h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - nx * 26, y - ny * 26);
      ctx.stroke();
    }
  }

  function draw(G) {
    const ctx = G.ctx;
    const view = G.view;
    ctx.save();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = G.theme.colors.sky;
    ctx.fillRect(0, 0, G.canvas.width / view.dpr, G.canvas.height / view.dpr);
    const shake = G.shake || 0;
    const sx = shake > 0 ? (Math.random() * 2 - 1) * shake * 9 : 0;
    const sy = shake > 0 ? (Math.random() * 2 - 1) * shake * 9 : 0;
    ctx.translate(view.ox + sx, view.oy + sy);
    ctx.scale(view.scale, view.scale);

    drawCourse(ctx, G);
    drawWind(ctx, G);
    drawFx(ctx, G);
    drawGhost(ctx, G);
    drawBall(ctx, G);
    drawAim(ctx, G);

    ctx.restore();
  }

  return { draw };
})();
