(() => {
  const INHERIT = /^(currentcolor|inherit)$/i;
  const TONES = 12;
  const GRADS = 8;
  const FADES = 8;
  const HEAT_RANGE = 36;
  const HEAT_DEADZONE = 3;
  const TAU = Math.PI * 2;
  const REST_ANGLE = -Math.PI / 4;
  const BURST_SPRING = 18;
  const BURST_DAMPING = 7.5;
  const SCAN_FADE = [0, 0.12, 0.42, 0.78, 1, 0.78, 0.42, 0.12, 0];
  const FADE_FLOOR = { gather: 0, rain: 0.55, spiral: 0.45, scan: 0.35 };

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
  const easeInFall = t => Math.pow(t, 1.7);
  const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const fadeAlpha = level => 0.35 + (0.65 * level) / (FADES - 1);
  const wrapHalfTurn = angle => (((angle % Math.PI) + Math.PI * 1.5) % Math.PI) - Math.PI / 2;

  const resolveFontSize = (value, container, fontWeight, fontFamily) => {
    if (typeof value === 'number') return value;

    const probe = document.createElement('span');
    probe.textContent = 'M';
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.fontSize = value;
    probe.style.fontWeight = String(fontWeight);
    probe.style.fontFamily = fontFamily;
    container.appendChild(probe);
    const size = parseFloat(window.getComputedStyle(probe).fontSize) || 96;
    probe.remove();
    return size;
  };

  const waitForFonts = async font => {
    if (!('fonts' in document)) return;

    try {
      await document.fonts.load(font);
    } catch {}

    await document.fonts.ready;
  };

  function createParticleText(mountNode, options = {}) {
    let settings = {
      text: options.text ?? 'React Bits',
      particleSize: options.particleSize ?? 2,
      density: options.density ?? 4,
      color: options.color ?? 'currentColor',
      secondaryColor: options.secondaryColor ?? '',
      highlightColor: options.highlightColor ?? '#ff5a36',
      highlightMode: options.highlightMode ?? 'motion',
      shape: options.shape ?? 'circle',
      intro: options.intro ?? 'gather',
      scatter: options.scatter ?? 180,
      gatherDuration: options.gatherDuration ?? 1600,
      stagger: options.stagger ?? 420,
      clickBurst: options.clickBurst ?? true,
      burstStrength: options.burstStrength ?? 1,
      pointerRepel: options.pointerRepel ?? 40,
      repelRadius: options.repelRadius ?? 120,
      idleDrift: options.idleDrift ?? 0.7,
      trigger: options.trigger ?? 'mount',
      fontSize: options.fontSize ?? 'clamp(3rem, 12vw, 8rem)',
      fontWeight: options.fontWeight ?? 800,
      fontFamily: options.fontFamily ?? 'inherit',
      glow: options.glow ?? true,
      align: options.align ?? 'center',
      lineHeight: options.lineHeight ?? 0.96,
      autoHeight: options.autoHeight ?? false,
      waitForLoaded: options.waitForLoaded ?? false,
      className: options.className ?? ''
    };

    const container = document.createElement('div');
    container.className = `particle-text ${settings.className}`.trim();

    const canvas = document.createElement('canvas');
    canvas.className = 'particle-text__canvas';
    canvas.setAttribute('aria-hidden', 'true');

    const sr = document.createElement('span');
    sr.className = 'particle-text__sr';
    sr.textContent = String(settings.text).replace(/\n+/g, ' ');

    container.append(canvas, sr);
    mountNode.appendChild(container);

    const ctx = canvas.getContext('2d');
    const layer = document.createElement('canvas');
    const layerCtx = layer.getContext('2d');
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const probeCtx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx || !layerCtx || !probeCtx) {
      container.remove();
      return null;
    }

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reducedMotion = !!motionQuery?.matches;
    let particles = [];
    let raf = 0;
    let sampleFrame = 0;
    let buildId = 0;
    let introPending = true;
    let sampledKey = '';
    let sampledText = '';
    let requestedSize = '';
    let gathering = false;
    let gatherStart = 0;
    let introMode = 'gather';
    let bursting = false;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let last = 0;
    let visible = true;
    let alive = true;
    let colorKey = '';
    let palette = [];
    let glowColor = '#000000';
    let accent = { r: 0, g: 0, b: 0 };
    const bounds = { left: 0, right: 0, top: 0, bottom: 0 };
    const swirl = { x: 0, y: 0, aspect: 1 };
    const scan = { from: 0, to: 0, top: 0, bottom: 0, duration: 1 };
    const buckets = Array.from({ length: FADES * GRADS * TONES }, () => []);
    const pointer = { active: false, x: 0, y: 0, smoothX: 0, smoothY: 0 };

    const family = s =>
      !s.fontFamily || s.fontFamily === 'inherit'
        ? window.getComputedStyle(container).fontFamily || 'sans-serif'
        : s.fontFamily;
    const layoutKey = s => [s.text, s.fontSize, s.fontWeight, family(s), s.density, s.align, s.lineHeight].join('|');
    const sizeKey = () => {
      const rect = container.getBoundingClientRect();
      return `${Math.floor(rect.width)}x${Math.floor(rect.height)}@${Math.min(window.devicePixelRatio || 1, 2)}`;
    };

    const toRgb = value => {
      probeCtx.clearRect(0, 0, 1, 1);
      probeCtx.fillStyle = '#000000';
      probeCtx.fillStyle = value;
      probeCtx.fillRect(0, 0, 1, 1);
      const [r, g, b] = probeCtx.getImageData(0, 0, 1, 1).data;
      return { r, g, b };
    };

    const ensureColors = s => {
      const current = window.getComputedStyle(container).color || '#000000';
      const pick = value => (!value || INHERIT.test(String(value).trim()) ? current : value);
      const base = pick(s.color);
      const secondary = s.secondaryColor ? pick(s.secondaryColor) : base;
      const highlight = pick(s.highlightColor);
      const key = `${base}|${secondary}|${highlight}`;
      if (key === colorKey) return;
      colorKey = key;
      const from = toRgb(base);
      const to = toRgb(secondary);
      accent = toRgb(highlight);
      glowColor = `rgb(${accent.r}, ${accent.g}, ${accent.b})`;
      palette = Array.from({ length: GRADS * TONES }, (_, idx) => {
        const gIdx = Math.floor(idx / TONES);
        const tIdx = idx % TONES;
        const gt = gIdx / (GRADS - 1);
        const baseR = from.r + (to.r - from.r) * gt;
        const baseG = from.g + (to.g - from.g) * gt;
        const baseB = from.b + (to.b - from.b) * gt;
        const t = tIdx / (TONES - 1);
        const r = Math.round(baseR + (accent.r - baseR) * t);
        const g = Math.round(baseG + (accent.g - baseG) * t);
        const b = Math.round(baseB + (accent.b - baseB) * t);
        return `rgb(${r}, ${g}, ${b})`;
      });
    };

    const travelTime = (s, particle) => {
      if (reducedMotion) return 1;
      if (introMode === 'scan') return s.gatherDuration * 0.4;
      if (introMode === 'rain') return s.gatherDuration * (0.45 + particle.depth * 0.3);
      return s.gatherDuration;
    };

    const startIntro = initial => {
      const s = settings;
      if (!particles.length || !s) return;
      introMode = s.intro;
      const spread = reducedMotion ? 0 : s.scatter;
      const tall = Math.max(1, bounds.bottom - bounds.top);
      swirl.x = (bounds.left + bounds.right) / 2;
      swirl.y = (bounds.top + bounds.bottom) / 2;
      swirl.aspect = clamp(width / Math.max(1, height), 1, 2.5);
      scan.from = bounds.left - 24;
      scan.to = bounds.right + 24;
      scan.top = bounds.top - tall * 0.3;
      scan.bottom = bounds.bottom + tall * 0.3;
      scan.duration = Math.max(200, s.gatherDuration * 0.8);
      let reach = 1;

      if (introMode === 'spiral') {
        for (const particle of particles) {
          const dx = particle.targetX - swirl.x;
          const dy = (particle.targetY - swirl.y) * swirl.aspect;
          particle.radius = Math.hypot(dx, dy);
          particle.heading = Math.atan2(dy, dx);
          reach = Math.max(reach, particle.radius);
        }
      }

      for (const particle of particles) {
        let delay = particle.seed * s.stagger;
        let startX;
        let startY;

        if (introMode === 'rain') {
          startX = particle.targetX + (particle.depth - 0.9) * 16;
          startY = -12 - particle.depth * 30 - particle.seed * height * 0.22;
          delay = particle.seed * s.stagger * 1.3;
        } else if (introMode === 'spiral') {
          particle.startRadius = particle.radius * (1.04 + particle.depth * 0.22) + spread * 0.3 * particle.seed;
          particle.swirl = (1.5 + 2.6 * (1 - particle.radius / reach)) * (0.85 + particle.seed * 0.3);
          const angle = particle.heading + particle.swirl;
          startX = swirl.x + Math.cos(angle) * particle.startRadius;
          startY = swirl.y + (Math.sin(angle) * particle.startRadius) / swirl.aspect;
          delay = particle.seed * s.stagger;
        } else if (introMode === 'scan') {
          const along = (particle.targetX - scan.from) / Math.max(1, scan.to - scan.from);
          startX = particle.targetX + 3 + particle.seed * 8;
          startY = scan.top + ((particle.seed * 7.31 + particle.depth * 3.7) % 1) * (scan.bottom - scan.top);
          delay = along * scan.duration + particle.seed * s.stagger * 0.15;
        } else {
          const angle = particle.seed * TAU;
          const distance = spread * (0.35 + particle.depth * 0.75);
          startX = particle.targetX + Math.cos(angle) * distance + (particle.seed - 0.5) * spread * 0.45;
          startY = particle.targetY + Math.sin(angle) * distance + (particle.depth - 0.9) * spread * 0.45;
        }

        particle.startX = startX;
        particle.startY = startY;
        particle.delay = reducedMotion ? 0 : delay;
        if (initial) {
          particle.x = startX;
          particle.y = startY;
        }
      }

      gatherStart = performance.now();
      gathering = true;
      wake();
    };

    const burst = (x, y) => {
      const s = settings;
      if (!s || !particles.length) return;
      const strength = Math.max(0, Number(s.burstStrength) || 0);
      if (!strength) return;
      const radius = 90 + 70 * Math.sqrt(strength) + s.repelRadius * 0.25;

      for (const particle of particles) {
        const dx = particle.x - x;
        const dy = particle.y - y;
        const distance = Math.hypot(dx, dy);
        if (distance > radius) continue;
        const falloff = 1 - distance / radius;
        const power = 950 * strength * (0.2 + 0.8 * falloff * falloff) * (0.65 + particle.depth * 0.45);
        const angle = Math.atan2(dy, dx) + (particle.seed - 0.5) * 0.9;
        particle.vx += Math.cos(angle) * power;
        particle.vy += Math.sin(angle) * power;
      }

      bursting = true;
      wake();
    };

    const drawGroup = (target, group, base, shape) => {
      target.beginPath();
      if (shape === 'line') {
        for (const particle of group) {
          const dx = Math.cos(particle.angle) * particle.length * 0.5;
          const dy = Math.sin(particle.angle) * particle.length * 0.5;
          target.moveTo(particle.x - dx, particle.y - dy);
          target.lineTo(particle.x + dx, particle.y + dy);
        }
        target.stroke();
        return;
      }

      const square = shape === 'square';
      for (const particle of group) {
        const size = square ? base : Math.max(0.6, base * (0.75 + particle.weight * 0.45));
        if (square || size <= 2.1) {
          target.rect(particle.x - size / 2, particle.y - size / 2, size, size);
        } else {
          target.moveTo(particle.x + size / 2, particle.y);
          target.arc(particle.x, particle.y, size / 2, 0, TAU);
        }
      }
      target.fill();
    };

    const drawScan = (now, s) => {
      const progress = (now - gatherStart) / scan.duration;
      if (introMode !== 'scan' || progress < 0 || progress > 1.3 || reducedMotion) return false;
      const x = scan.from + (scan.to - scan.from) * clamp(progress, 0, 1);
      const alpha = clamp(progress / 0.08, 0, 1) * clamp((1.3 - progress) / 0.3, 0, 1);
      const gradient = ctx.createLinearGradient(0, scan.top, 0, scan.bottom);
      SCAN_FADE.forEach((level, i) => {
        gradient.addColorStop(i / (SCAN_FADE.length - 1), `rgba(${accent.r}, ${accent.g}, ${accent.b}, ${level})`);
      });
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = gradient;
      if (s.glow) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 8 * dpr;
      }
      ctx.fillRect(x - 0.75, scan.top, 1.5, scan.bottom - scan.top);
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.globalAlpha = 1;
      return true;
    };

    const step = now => {
      const s = settings;
      if (!s) return false;
      const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60;
      last = now;
      ensureColors(s);

      const frames = Math.max(dt * 60, 0.001);
      const follow = reducedMotion ? 1 : 1 - Math.pow(0.78, frames);
      const chase = 1 - Math.pow(0.82, frames);
      const turn = 1 - Math.pow(0.72, frames);
      pointer.smoothX += (pointer.x - pointer.smoothX) * chase;
      pointer.smoothY += (pointer.y - pointer.smoothY) * chase;

      const repel = pointer.active && !reducedMotion && s.pointerRepel > 0 && s.repelRadius > 0;
      const drift = !reducedMotion && s.idleDrift > 0;
      const motionHeat = s.highlightMode !== 'gradient';
      const lines = s.shape === 'line';
      const floor = gathering ? (FADE_FLOOR[introMode] ?? 0) : 0;
      const time = now * 0.001;
      const sizeBase = Math.max(0.1, Number(s.particleSize) || 0);
      const restLength = Math.max(2, sizeBase * 0.8 + Math.max(2, Math.floor(Number(s.density) || 0)) * 0.7);
      let complete = true;
      let moving = false;
      let settling = false;

      for (const bucket of buckets) bucket.length = 0;

      for (const particle of particles) {
        let baseX = particle.targetX;
        let baseY = particle.targetY;
        let progress = 1;
        let hidden = false;

        if (gathering) {
          const local = (now - gatherStart - particle.delay) / Math.max(1, travelTime(s, particle));
          progress = clamp(local, 0, 1);
          if (introMode === 'scan' && local < 0) hidden = true;
          if (introMode === 'spiral') {
            const eased = easeInOutCubic(progress);
            const radius = particle.startRadius + (particle.radius - particle.startRadius) * eased;
            const angle = particle.heading + particle.swirl * (1 - eased);
            baseX = swirl.x + Math.cos(angle) * radius;
            baseY = swirl.y + (Math.sin(angle) * radius) / swirl.aspect;
          } else {
            const eased = introMode === 'rain' ? easeInFall(progress) : easeOutCubic(progress);
            baseX = particle.startX + (particle.targetX - particle.startX) * eased;
            baseY = particle.startY + (particle.targetY - particle.startY) * eased;
          }
          if (progress < 1) complete = false;
        } else if (drift) {
          baseX += Math.sin(time * 0.9 + particle.seed * 10) * s.idleDrift * particle.depth;
          baseY += Math.cos(time * 0.75 + particle.depth * 10) * s.idleDrift * particle.depth;
        }

        if (bursting) {
          particle.vx += (-BURST_SPRING * particle.ox - BURST_DAMPING * particle.vx) * dt;
          particle.vy += (-BURST_SPRING * particle.oy - BURST_DAMPING * particle.vy) * dt;
          particle.ox += particle.vx * dt;
          particle.oy += particle.vy * dt;
          if (
            Math.abs(particle.ox) + Math.abs(particle.oy) > 0.05 ||
            Math.abs(particle.vx) + Math.abs(particle.vy) > 1
          ) {
            settling = true;
          } else {
            particle.ox = 0;
            particle.oy = 0;
            particle.vx = 0;
            particle.vy = 0;
          }
          baseX += particle.ox;
          baseY += particle.oy;
        }

        if (repel) {
          const dx = baseX - pointer.smoothX;
          const dy = baseY - pointer.smoothY;
          const distance = Math.hypot(dx, dy);
          if (distance > 0 && distance < s.repelRadius) {
            const force = Math.pow(1 - distance / s.repelRadius, 2) * s.pointerRepel;
            baseX += (dx / distance) * force;
            baseY += (dy / distance) * force;
          }
        }

        const moveX = (baseX - particle.x) * follow;
        const moveY = (baseY - particle.y) * follow;
        particle.x += moveX;
        particle.y += moveY;
        if (Math.abs(moveX) + Math.abs(moveY) > 0.02) moving = true;

        if (lines) {
          const speed = Math.hypot(moveX, moveY) / frames;
          const aim = speed > 0.3 ? Math.atan2(moveY, moveX) : REST_ANGLE;
          const offset = wrapHalfTurn(aim - particle.angle);
          particle.angle += offset * turn;
          if (Math.abs(offset) > 0.01) moving = true;
          particle.length = restLength + Math.min(restLength * 4, speed * 1.6);
        }

        if (hidden) continue;

        const heat = motionHeat
          ? clamp(
              (Math.hypot(particle.x - particle.targetX, particle.y - particle.targetY) - HEAT_DEADZONE) / HEAT_RANGE,
              0,
              1
            )
          : particle.tone;
        const tone = Math.round(heat * (TONES - 1));
        const grad = s.secondaryColor ? Math.round(particle.grad * (GRADS - 1)) : 0;
        const fade = Math.round((floor + (1 - floor) * progress) * (FADES - 1));
        buckets[(fade * GRADS + grad) * TONES + tone].push(particle);
      }

      if (gathering && complete) gathering = false;
      if (bursting && !settling) bursting = false;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const strokeWidth = Math.max(1, sizeBase * 0.65);
      if (lines) {
        ctx.lineWidth = strokeWidth;
        ctx.lineCap = 'round';
      }

      if (s.glow) {
        layerCtx.setTransform(1, 0, 0, 1, 0, 0);
        layerCtx.clearRect(0, 0, layer.width, layer.height);
        layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        layerCtx.fillStyle = glowColor;
        layerCtx.strokeStyle = glowColor;
        layerCtx.lineWidth = strokeWidth;
        layerCtx.lineCap = 'round';
        let lit = false;
        for (let fade = 0; fade < FADES; fade++) {
          for (let grad = 0; grad < GRADS; grad++) {
            for (let tone = 1; tone < TONES; tone++) {
              const group = buckets[(fade * GRADS + grad) * TONES + tone];
              if (!group.length) continue;
              layerCtx.globalAlpha = (tone / (TONES - 1)) * fadeAlpha(fade);
              drawGroup(layerCtx, group, sizeBase, s.shape);
              lit = true;
            }
          }
        }
        layerCtx.globalAlpha = 1;
        if (lit) {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = (3 + sizeBase * 1.5) * dpr;
          ctx.drawImage(layer, 0, 0, width, height);
          ctx.shadowBlur = 0;
          ctx.shadowColor = 'transparent';
        }
      }

      for (let fade = 0; fade < FADES; fade++) {
        ctx.globalAlpha = fadeAlpha(fade);
        for (let grad = 0; grad < GRADS; grad++) {
          for (let tone = 0; tone < TONES; tone++) {
            const group = buckets[(fade * GRADS + grad) * TONES + tone];
            if (!group.length) continue;
            const color = palette[grad * TONES + tone];
            if (lines) ctx.strokeStyle = color;
            else ctx.fillStyle = color;
            drawGroup(ctx, group, sizeBase, s.shape);
          }
        }
      }
      ctx.globalAlpha = 1;

      const scanning = drawScan(now, s);

      return gathering || moving || repel || drift || bursting || scanning;
    };

    const frame = now => {
      raf = 0;
      if (!alive) return;
      const s = settings;
      if (s) {
        const key = layoutKey(s);
        if (key !== sampledKey) {
          queueSample(s.text !== sampledText);
          sampledKey = key;
          sampledText = s.text;
        }
      }
      const busy = step(now);
      if (busy && visible && alive) raf = requestAnimationFrame(frame);
    };

    function wake() {
      if (raf || !visible || !alive) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    const sampleText = async () => {
      const s = settings;
      if (!s) return;
      const currentBuild = ++buildId;
      const rect = container.getBoundingClientRect();
      let nextWidth = Math.floor(rect.width);
      let nextHeight = Math.floor(rect.height);
      requestedSize = sizeKey();
      sampledKey = layoutKey(s);
      sampledText = s.text;

      if (nextWidth <= 0) return;

      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const resolvedFamily = family(s);
      let resolvedSize = resolveFontSize(s.fontSize, container, s.fontWeight, resolvedFamily);
      let font = `${s.fontWeight} ${resolvedSize}px ${resolvedFamily}`;

      await waitForFonts(font);
      if (currentBuild !== buildId || !alive) return;

      const offscreen = document.createElement('canvas');
      const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
      if (!offCtx) return;

      const lines = String(s.text || ' ').split('\n');
      const maxTextWidth = nextWidth * 0.94;
      offCtx.font = font;
      const measureMax = () => {
        let maxW = 1;
        let maxLeft = 0;
        let maxRight = 1;
        let firstAscent = resolvedSize * 0.78;
        let lastDescent = resolvedSize * 0.22;
        lines.forEach((line, idx) => {
          const m = offCtx.measureText(line || ' ');
          const lw = Math.max(1, m.width);
          maxW = Math.max(maxW, lw);
          maxLeft = Math.max(maxLeft, Math.ceil(m.actualBoundingBoxLeft || 0));
          maxRight = Math.max(maxRight, Math.ceil(m.actualBoundingBoxRight || m.width));
          if (idx === 0) firstAscent = Math.ceil(m.actualBoundingBoxAscent || resolvedSize * 0.78);
          if (idx === lines.length - 1) lastDescent = Math.ceil(m.actualBoundingBoxDescent || resolvedSize * 0.22);
        });
        return { maxW, maxLeft, maxRight, firstAscent, lastDescent };
      };

      let stats = measureMax();
      if (stats.maxW > maxTextWidth) {
        resolvedSize = Math.max(18, resolvedSize * (maxTextWidth / stats.maxW));
        font = `${s.fontWeight} ${resolvedSize}px ${resolvedFamily}`;
        await waitForFonts(font);
        if (currentBuild !== buildId || !alive) return;
        offCtx.font = font;
        stats = measureMax();
      }

      const stepY = resolvedSize * s.lineHeight;
      const paddingX = Math.max(10, Math.ceil(resolvedSize * 0.08));
      const paddingY = Math.max(16, Math.ceil(resolvedSize * 0.16));
      const textWidth = Math.max(1, stats.maxLeft + stats.maxRight);
      const textHeight = Math.max(1, stats.firstAscent + (lines.length - 1) * stepY + stats.lastDescent);

      if (s.autoHeight) {
        const desiredHeight = Math.ceil(textHeight + paddingY * 2);
        if (desiredHeight !== nextHeight) {
          container.style.height = `${desiredHeight}px`;
          nextHeight = desiredHeight;
          requestedSize = sizeKey();
        }
      }

      if (nextHeight <= 0) return;

      offscreen.width = textWidth + paddingX * 2;
      offscreen.height = Math.ceil(textHeight + paddingY * 2);
      offCtx.clearRect(0, 0, offscreen.width, offscreen.height);
      offCtx.font = font;
      offCtx.textAlign = 'left';
      offCtx.textBaseline = 'alphabetic';
      offCtx.fillStyle = '#ffffff';
      lines.forEach((line, idx) => {
        offCtx.fillText(line, paddingX - stats.maxLeft, paddingY + stats.firstAscent + idx * stepY);
      });

      const imageData = offCtx.getImageData(0, 0, offscreen.width, offscreen.height);
      const targets = [];
      const sampleStep = Math.max(2, Math.floor(s.density));
      const offsetX = s.align === 'left' ? 0 : nextWidth / 2 - offscreen.width / 2;
      const offsetY = nextHeight / 2 - offscreen.height / 2;

      for (let y = 0; y < offscreen.height; y += sampleStep) {
        for (let x = 0; x < offscreen.width; x += sampleStep) {
          const alpha = imageData.data[(y * offscreen.width + x) * 4 + 3];
          if (alpha > 40) {
            targets.push({
              x: offsetX + x,
              y: offsetY + y,
              alpha: alpha / 255
            });
          }
        }
      }

      const maxParticles = Math.max(900, Math.min(9000, Math.floor((nextWidth * nextHeight) / 30)));
      const stride = Math.max(1, Math.ceil(targets.length / maxParticles));
      const selected = targets.filter((_, index) => index % stride === 0);
      const intro = introPending && !reducedMotion;
      introPending = false;

      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      layer.width = canvas.width;
      layer.height = canvas.height;

      bounds.left = Infinity;
      bounds.right = -Infinity;
      bounds.top = Infinity;
      bounds.bottom = -Infinity;
      for (const target of selected) {
        bounds.left = Math.min(bounds.left, target.x);
        bounds.right = Math.max(bounds.right, target.x);
        bounds.top = Math.min(bounds.top, target.y);
        bounds.bottom = Math.max(bounds.bottom, target.y);
      }
      if (!selected.length) {
        bounds.left = bounds.right = width / 2;
        bounds.top = bounds.bottom = height / 2;
      }

      const spanX = Math.max(1, bounds.right - bounds.left);
      const spanY = Math.max(1, bounds.bottom - bounds.top);

      particles = selected.map((target, index) => {
        const seed = ((index * 9301 + 49297) % 233280) / 233280;
        const depth = 0.45 + (((index * 233 + 97) % 1000) / 1000) * 0.9;
        const rawGrad = ((target.x - bounds.left) / spanX + (target.y - bounds.top) / spanY) * 0.5;
        const grad = clamp((rawGrad - 0.12) / 0.55, 0, 1);

        return {
          x: target.x,
          y: target.y,
          startX: target.x,
          startY: target.y,
          targetX: target.x,
          targetY: target.y,
          weight: target.alpha,
          tone: clamp(target.x / Math.max(1, width) + (seed - 0.5) * 0.35, 0, 1),
          grad,
          seed,
          depth,
          delay: 0,
          ox: 0,
          oy: 0,
          vx: 0,
          vy: 0,
          angle: REST_ANGLE,
          length: 0,
          radius: 0,
          heading: 0,
          startRadius: 0,
          swirl: 0
        };
      });
      bursting = false;

      if (!pointer.active) {
        pointer.x = width / 2;
        pointer.y = height / 2;
        pointer.smoothX = pointer.x;
        pointer.smoothY = pointer.y;
      }

      if (intro) {
        startIntro(true);
      } else {
        gathering = false;
      }

      step(performance.now());
      wake();
    };

    function queueSample(intro) {
      if (intro) introPending = true;
      if (sampleFrame) cancelAnimationFrame(sampleFrame);
      sampleFrame = requestAnimationFrame(() => {
        sampleFrame = 0;
        sampleText();
      });
    }

    const locate = event => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
    };

    const handlePointerMove = event => {
      locate(event);
      if (!pointer.active) {
        pointer.smoothX = pointer.x;
        pointer.smoothY = pointer.y;
      }
      pointer.active = true;
      wake();
    };

    const handlePointerLeave = () => {
      pointer.active = false;
      wake();
    };

    const handlePointerEnter = event => {
      handlePointerMove(event);
      if (settings.trigger === 'hover') startIntro(false);
    };

    const handlePointerDown = event => {
      const s = settings;
      if (!s || s.trigger === 'click' || !s.clickBurst || reducedMotion) return;
      const rect = canvas.getBoundingClientRect();
      burst(event.clientX - rect.left, event.clientY - rect.top);
    };

    const handleClick = () => {
      if (settings.trigger === 'click') startIntro(false);
    };

    const handleReduceMotionChange = event => {
      reducedMotion = event.matches;
      if (reducedMotion) {
        gathering = false;
        bursting = false;
        particles.forEach(particle => {
          particle.x = particle.targetX;
          particle.y = particle.targetY;
          particle.ox = 0;
          particle.oy = 0;
          particle.vx = 0;
          particle.vy = 0;
        });
      }
      wake();
    };

    motionQuery?.addEventListener?.('change', handleReduceMotionChange);
    canvas.addEventListener('pointerenter', handlePointerEnter);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerleave', handlePointerLeave);
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('click', handleClick);

    const resizeObserver = new ResizeObserver(() => {
      if (sizeKey() !== requestedSize) queueSample(false);
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    intersectionObserver.observe(container);

    const themeObserver = new MutationObserver(wake);
    for (const node of [document.documentElement, document.body]) {
      if (node) themeObserver.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    }
    const schemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    schemeQuery?.addEventListener?.('change', wake);

    if (settings.waitForLoaded && document.body.classList.contains('loading')) {
      const loadObserver = new MutationObserver(() => {
        if (!document.body.classList.contains('loading')) {
          loadObserver.disconnect();
          startIntro(true);
        }
      });
      loadObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    sampleText();

    return {
      update(nextOptions = {}) {
        const prevText = settings.text;
        settings = { ...settings, ...nextOptions };
        sr.textContent = String(settings.text).replace(/\n+/g, ' ');
        if (nextOptions.text !== undefined && nextOptions.text !== prevText) {
          queueSample(true);
        } else {
          wake();
        }
      },
      replay() {
        startIntro(false);
      },
      destroy() {
        alive = false;
        buildId += 1;
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        themeObserver.disconnect();
        schemeQuery?.removeEventListener?.('change', wake);
        motionQuery?.removeEventListener?.('change', handleReduceMotionChange);
        canvas.removeEventListener('pointerenter', handlePointerEnter);
        canvas.removeEventListener('pointermove', handlePointerMove);
        canvas.removeEventListener('pointerleave', handlePointerLeave);
        canvas.removeEventListener('pointerdown', handlePointerDown);
        canvas.removeEventListener('click', handleClick);
        if (raf) cancelAnimationFrame(raf);
        if (sampleFrame) cancelAnimationFrame(sampleFrame);
        container.remove();
      }
    };
  }

  function mountHeroParticleText() {
    const heroContent = document.querySelector('#hero .hero-content');
    if (!heroContent || heroContent.querySelector('.particle-text')) return;

    const headings = Array.from(heroContent.querySelectorAll('h1.text-large'));
    if (!headings.length) return;

    const text = headings.map(h => h.textContent.trim()).filter(Boolean).join('\n');
    const anchor = headings[0];
    const wrapper = document.createElement('div');
    wrapper.className = 'reveal-item active';
    anchor.before(wrapper);
    headings.forEach(h => h.remove());

    const getColors = () => {
      const isDark = document.body.classList.contains('dark-mode');
      return {
        color: isDark ? '#ffffff' : '#11111b',
        secondaryColor: isDark ? '#ee0101' : '#f99b16',
        highlightColor: isDark ? '#ffe600' : '#ee0000'
      };
    };

    const initialColors = getColors();
    const instance = createParticleText(wrapper, {
      text,
      particleSize: 2.5,
      density: 3,
      color: initialColors.color,
      secondaryColor: initialColors.secondaryColor,
      highlightColor: initialColors.highlightColor,
      highlightMode: 'motion',
      shape: 'line',
      intro: 'rain',
      scatter: 120,
      gatherDuration: 1900,
      stagger: 760,
      clickBurst: true,
      burstStrength: 1.3,
      pointerRepel: 34,
      repelRadius: 110,
      idleDrift: 0,
      trigger: 'click',
      fontSize: 'clamp(3rem, 10vw, 8rem)',
      fontWeight: 800,
      fontFamily: 'inherit',
      glow: false,
      align: 'left',
      lineHeight: 0.94,
      autoHeight: true,
      waitForLoaded: true,
      className: 'hero-particle-text'
    });

    if (!instance) return;

    const themeObserver = new MutationObserver(() => {
      instance.update(getColors());
    });
    themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });

    window.ParticleText = { create: createParticleText, instance };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHeroParticleText);
  } else {
    mountHeroParticleText();
  }
})();
