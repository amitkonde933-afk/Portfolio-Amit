(() => {
  const THEMES = {
    dark: {
      '--chroma-frame': 'rgba(38, 35, 46, 0.66)',
      '--chroma-frame-edge': 'rgba(255, 255, 255, 0.08)',
      '--chroma-frame-highlight': 'rgba(255, 255, 255, 0.07)',
      '--chroma-frame-shadow': '0 22px 44px -20px rgba(0, 0, 0, 0.8), 0 6px 16px -8px rgba(0, 0, 0, 0.5)',
      '--chroma-tile': 'linear-gradient(180deg, #3a3644 0%, #27242f 100%)',
      '--chroma-tile-edge': 'rgba(255, 255, 255, 0.07)',
      '--chroma-tile-highlight': 'rgba(255, 255, 255, 0.12)',
      '--chroma-tile-shadow': '0 4px 10px -4px rgba(0, 0, 0, 0.7)',
      '--chroma-media-edge': 'rgba(255, 255, 255, 0.06)',
      '--chroma-well': 'rgba(255, 255, 255, 0.08)',
      '--chroma-ink': '#f4f4f5',
      '--chroma-muted': 'rgba(244, 244, 245, 0.55)',
      '--chroma-hover': 'brightness(1.12)',
      '--chroma-press': 'brightness(0.85)'
    },
    light: {
      '--chroma-frame': 'rgba(240, 240, 243, 0.8)',
      '--chroma-frame-edge': 'rgba(24, 24, 27, 0.07)',
      '--chroma-frame-highlight': 'rgba(255, 255, 255, 0.95)',
      '--chroma-frame-shadow': '0 22px 44px -22px rgba(24, 24, 27, 0.3), 0 6px 16px -10px rgba(24, 24, 27, 0.16)',
      '--chroma-tile': 'linear-gradient(180deg, #ffffff 0%, #f6f6f8 100%)',
      '--chroma-tile-edge': 'rgba(24, 24, 27, 0.08)',
      '--chroma-tile-highlight': 'rgba(255, 255, 255, 1)',
      '--chroma-tile-shadow': '0 4px 10px -5px rgba(24, 24, 27, 0.25)',
      '--chroma-media-edge': 'rgba(24, 24, 27, 0.06)',
      '--chroma-well': 'rgba(24, 24, 27, 0.05)',
      '--chroma-ink': '#27272a',
      '--chroma-muted': 'rgba(39, 39, 42, 0.55)',
      '--chroma-hover': 'brightness(0.97)',
      '--chroma-press': 'brightness(0.92)'
    }
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const falloffStops = softness => {
    const core = clamp(1 - softness, 0, 0.95);
    const stops = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const u = clamp((t - core) / Math.max(0.0001, 1 - core), 0, 1);
      const alpha = 1 - u * u * u * (u * (u * 6 - 15) + 10);
      stops.push(`rgba(0, 0, 0, ${alpha.toFixed(3)}) ${(t * 100).toFixed(1)}%`);
    }
    return stops.join(', ');
  };

  const createEl = (tag, className) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    return el;
  };

  function createChromaGrid(mountNode, options = {}) {
    let settings = {
      items: Array.isArray(options.items) ? options.items : [],
      columns: options.columns ?? 3,
      minCardWidth: options.minCardWidth ?? 180,
      gap: options.gap ?? 12,
      radius: options.radius ?? 260,
      softness: options.softness ?? 0.6,
      damping: options.damping ?? 0.45,
      fadeOut: options.fadeOut ?? 0.6,
      grayscale: options.grayscale ?? 1,
      dim: options.dim ?? 0.12,
      glow: options.glow ?? 0.5,
      borderGlow: options.borderGlow ?? 1,
      reveal: options.reveal ?? 'spotlight',
      aspectRatio: options.aspectRatio ?? '3 / 2',
      cardRadius: options.cardRadius ?? 22,
      showInfo: options.showInfo ?? true,
      frame: options.frame ?? false,
      theme: options.theme === 'light' ? 'light' : 'dark',
      className: options.className ?? ''
    };

    const root = createEl(
      'div',
      `chroma-grid${settings.frame ? ' has-frame' : ''}${settings.className ? ` ${settings.className}` : ''}`
    );
    root.dataset.reveal = settings.reveal === 'card' ? 'card' : 'spotlight';

    const inner = createEl('div', 'chroma-grid-inner');
    root.appendChild(inner);

    let frameRim = null;
    if (settings.frame) {
      frameRim = createEl('span', 'chroma-frame-rim');
      frameRim.setAttribute('aria-hidden', 'true');
      root.appendChild(frameRim);
    }

    const applyStyles = () => {
      const palette = THEMES[settings.theme] ?? THEMES.dark;
      Object.entries(palette).forEach(([key, value]) => {
        root.style.setProperty(key, value);
      });
      root.style.setProperty('--chroma-cols', String(Math.max(1, Math.round(settings.columns))));
      root.style.setProperty('--chroma-min', `${Math.max(80, settings.minCardWidth)}px`);
      root.style.setProperty('--chroma-gap', `${Math.max(0, settings.gap)}px`);
      root.style.setProperty('--chroma-r', `${Math.max(20, settings.radius)}px`);
      root.style.setProperty('--chroma-stops', falloffStops(clamp(settings.softness, 0, 1)));
      root.style.setProperty('--chroma-gray', String(clamp(settings.grayscale, 0, 1)));
      root.style.setProperty('--chroma-dim', String(clamp(settings.dim, 0, 0.9)));
      root.style.setProperty('--chroma-glow', String(clamp(settings.glow, 0, 1)));
      root.style.setProperty('--chroma-border', String(clamp(settings.borderGlow, 0, 1)));
      root.style.setProperty('--chroma-fade', `${Math.max(0, settings.fadeOut)}s`);
      root.style.setProperty('--chroma-ratio', settings.aspectRatio);
      root.style.setProperty('--chroma-radius', `${Math.max(0, settings.cardRadius)}px`);
      root.dataset.reveal = settings.reveal === 'card' ? 'card' : 'spotlight';
    };

    const renderCards = () => {
      inner.innerHTML = '';
      settings.items.forEach(item => {
        const accent = item.accent ?? item.borderColor ?? '#ffffff';
        const card = createEl(item.url ? 'a' : 'article', 'chroma-card');
        card.setAttribute('data-chroma-area', '');
        card.style.setProperty('--chroma-accent', accent);
        if (item.url) {
          card.href = item.url;
          card.target = '_blank';
          card.rel = 'noopener noreferrer';
        }

        const wash = createEl('span', 'chroma-wash');
        wash.setAttribute('aria-hidden', 'true');

        const media = createEl('div', 'chroma-media');
        media.setAttribute('data-chroma-area', '');

        const monoImg = createEl('img', 'chroma-mono');
        monoImg.src = item.image;
        monoImg.alt = item.alt ?? item.title ?? '';

        const colorImg = createEl('img', 'chroma-color');
        colorImg.src = item.image;
        colorImg.alt = '';
        colorImg.setAttribute('aria-hidden', 'true');

        const mediaRim = createEl('span', 'chroma-media-rim');
        mediaRim.setAttribute('aria-hidden', 'true');

        media.append(monoImg, colorImg, mediaRim);
        card.append(wash, media);

        if (settings.showInfo && (item.title || item.subtitle)) {
          const info = createEl('div', 'chroma-info');
          if (item.title) {
            const title = createEl('span', 'chroma-title');
            title.textContent = item.title;
            info.appendChild(title);
          }
          if (item.subtitle) {
            const subtitle = createEl('span', 'chroma-subtitle');
            subtitle.textContent = item.subtitle;
            info.appendChild(subtitle);
          }
          card.appendChild(info);
        }

        const cardRim = createEl('span', 'chroma-card-rim');
        cardRim.setAttribute('aria-hidden', 'true');

        const cardGlow = createEl('span', 'chroma-card-glow');
        cardGlow.setAttribute('aria-hidden', 'true');

        card.append(cardRim, cardGlow);
        inner.appendChild(card);
      });
    };

    applyStyles();
    renderCards();
    mountNode.appendChild(root);

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const state = { x: 0, y: 0, tx: 0, ty: 0, power: 0, target: 0, primed: false };
    let raf = 0;
    let last = 0;

    const place = () => {
      const box = root.getBoundingClientRect();
      root.querySelectorAll('[data-chroma-area]').forEach(node => {
        const rect = node.getBoundingClientRect();
        node.style.setProperty('--chroma-ox', `${rect.left - box.left}px`);
        node.style.setProperty('--chroma-oy', `${rect.top - box.top}px`);
      });
    };

    const frame = now => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const follow = reduce ? 1 : 1 - Math.exp(-dt / Math.max(0.01, settings.damping * 0.32));
      state.x += (state.tx - state.x) * follow;
      state.y += (state.ty - state.y) * follow;
      const span = state.target > state.power ? 0.1 : Math.max(0.02, settings.fadeOut * 0.35);
      state.power += (state.target - state.power) * (reduce ? 1 : 1 - Math.exp(-dt / span));
      root.style.setProperty('--chroma-x', `${state.x.toFixed(2)}px`);
      root.style.setProperty('--chroma-y', `${state.y.toFixed(2)}px`);
      root.style.setProperty('--chroma-power', state.power.toFixed(4));
      const settled =
        Math.abs(state.tx - state.x) < 0.1 &&
        Math.abs(state.ty - state.y) < 0.1 &&
        Math.abs(state.target - state.power) < 0.002;
      if (settled) {
        state.power = state.target;
        root.style.setProperty('--chroma-power', state.power.toFixed(4));
        last = 0;
      } else {
        raf = requestAnimationFrame(frame);
      }
    };

    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const onMove = event => {
      if (settings.reveal === 'card') return;
      const box = root.getBoundingClientRect();
      state.tx = event.clientX - box.left;
      state.ty = event.clientY - box.top;
      if (!state.primed || state.power < 0.02) {
        state.x = state.tx;
        state.y = state.ty;
        state.primed = true;
      }
      state.target = 1;
      wake();
    };

    const onLeave = () => {
      state.target = 0;
      wake();
    };

    const resizeObserver = new ResizeObserver(place);
    resizeObserver.observe(root);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerdown', onMove);
    root.addEventListener('pointerleave', onLeave);
    root.addEventListener('pointercancel', onLeave);
    place();

    return {
      update(nextOptions = {}) {
        const itemsChanged = nextOptions.items !== undefined;
        const showInfoChanged = nextOptions.showInfo !== undefined && nextOptions.showInfo !== settings.showInfo;
        settings = { ...settings, ...nextOptions };
        applyStyles();
        if (itemsChanged || showInfoChanged) {
          renderCards();
        }
        place();
      },
      destroy() {
        cancelAnimationFrame(raf);
        resizeObserver.disconnect();
        root.removeEventListener('pointermove', onMove);
        root.removeEventListener('pointerdown', onMove);
        root.removeEventListener('pointerleave', onLeave);
        root.removeEventListener('pointercancel', onLeave);
        root.remove();
      }
    };
  }

  function mountHeroChromaGrid() {
    const heroContainer = document.querySelector('.hero-image-container');
    if (!heroContainer || heroContainer.querySelector('.chroma-grid')) return;

    const existingImg = heroContainer.querySelector('img.hero-image');
    if (!existingImg) return;

    const imageSrc = existingImg.getAttribute('src') || 'assets/Amit-Photo.jpeg';
    const imageAlt = existingImg.getAttribute('alt') || 'Amit Konde';
    existingImg.remove();

    const getThemeOptions = () => {
      const isDark = document.body.classList.contains('dark-mode');
      return {
        theme: isDark ? 'dark' : 'light',
        accent: isDark ? '#de3310' : '#f2ad05'
      };
    };

    const initial = getThemeOptions();
    const instance = createChromaGrid(heroContainer, {
      items: [
        {
          image: imageSrc,
          alt: imageAlt,
          title: imageAlt,
          accent: initial.accent
        }
      ],
      columns: 1,
      gap: 8,
      radius: 220,
      aspectRatio: '1 / 1',
      cardRadius: 18,
      showInfo: false,
      theme: initial.theme,
      className: 'hero-chroma-grid'
    });

    const themeObserver = new MutationObserver(() => {
      const next = getThemeOptions();
      instance.update({
        theme: next.theme,
        items: [
          {
            image: imageSrc,
            alt: imageAlt,
            title: imageAlt,
            accent: next.accent
          }
        ]
      });
    });
    themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });

    window.ChromaGrid = { create: createChromaGrid, instance };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHeroChromaGrid);
  } else {
    mountHeroChromaGrid();
  }
})();
