(() => {
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const modulo = (value, divisor) => ((value % divisor) + divisor) % divisor;
  const smoothstep = (min, max, value) => {
    const x = clamp((value - min) / (max - min || 1), 0, 1);
    return x * x * (3 - 2 * x);
  };

  function createInfiniteSpiral(mountNode, options = {}) {
    let settings = {
      items: Array.isArray(options.items) ? options.items : [],
      speed: options.speed ?? 0.55,
      direction: options.direction ?? 'up',
      animationMode: options.animationMode ?? 'auto',
      radius: options.radius ?? 170,
      cardWidth: options.cardWidth ?? 100,
      cardHeight: options.cardHeight ?? 100,
      verticalSpacing: options.verticalSpacing ?? 60,
      perspective: options.perspective ?? 1000,
      cardsPerTurn: options.cardsPerTurn ?? 7,
      rotation: options.rotation ?? 0,
      cardTilt: options.cardTilt ?? 0,
      cardRadius: options.cardRadius ?? 10,
      centerScale: options.centerScale ?? 1.2,
      edgeFade: options.edgeFade ?? 0.3,
      edgeBlur: options.edgeBlur ?? 6,
      pauseOnHover: options.pauseOnHover ?? true,
      imageFit: options.imageFit ?? 'cover',
      grayscale: options.grayscale ?? 0,
      className: options.className ?? ''
    };

    const normalizeItems = raw =>
      raw.map((item, index) =>
        typeof item === 'string'
          ? { src: item, alt: `Spiral image ${index + 1}` }
          : { alt: `Spiral image ${index + 1}`, ...item }
      );

    let normalizedItems = normalizeItems(settings.items);

    const root = document.createElement('div');
    root.className = `infinite-spiral ${settings.className}`.trim();

    const stage = document.createElement('div');
    stage.className = 'infinite-spiral__stage';
    stage.setAttribute('role', 'list');
    stage.setAttribute('aria-label', 'Infinite spiral gallery');
    root.appendChild(stage);

    let cardRefs = [];
    let imgRefs = [];

    const applyRootStyles = () => {
      const dragEnabled = settings.animationMode === 'drag' || settings.animationMode === 'all';
      root.style.perspective = `${settings.perspective}px`;
      root.style.setProperty('--infinite-spiral-card-width', `${settings.cardWidth}px`);
      root.style.setProperty('--infinite-spiral-card-height', `${settings.cardHeight}px`);
      root.style.setProperty('--infinite-spiral-card-radius', `${settings.cardRadius}px`);
      root.style.cursor = dragEnabled ? 'grab' : 'default';
      root.style.touchAction = dragEnabled ? 'pan-x' : 'auto';
      root.style.userSelect = dragEnabled ? 'none' : 'auto';
    };

    const buildCards = () => {
      stage.innerHTML = '';
      cardRefs = [];
      imgRefs = [];
      const gray = clamp(settings.grayscale, 0, 1);

      normalizedItems.forEach((item, index) => {
        const card = document.createElement(item.href ? 'a' : 'div');
        card.className = 'infinite-spiral__item';
        card.style.width = `${settings.cardWidth}px`;
        card.style.height = `${settings.cardHeight}px`;
        card.style.borderRadius = `${settings.cardRadius}px`;
        if (item.href) {
          card.href = item.href;
          if (item.target) {
            card.target = item.target;
            if (item.target === '_blank') card.rel = 'noreferrer';
          }
        }
        card.setAttribute('role', 'listitem');
        card.setAttribute('aria-label', item.label ?? item.alt);

        const img = document.createElement('img');
        img.className = 'infinite-spiral__image';
        img.src = item.src;
        img.alt = item.alt;
        img.loading = index < 6 ? 'eager' : 'lazy';
        img.draggable = false;
        img.style.width = `${settings.cardWidth}px`;
        img.style.height = `${settings.cardHeight}px`;
        img.style.maxWidth = 'none';
        img.style.maxHeight = 'none';
        img.style.objectFit = settings.imageFit;
        img.style.filter = `grayscale(${gray})`;

        card.appendChild(img);
        stage.appendChild(card);
        cardRefs.push(card);
        imgRefs.push(img);
      });
    };

    applyRootStyles();
    buildCards();
    mountNode.appendChild(root);

    let progress = 0;
    let targetProgress = 0;
    let autoSpeed = 0;
    let hovered = false;
    let visible = true;
    let dragging = false;
    let dragButton = 0;
    let lastPointerY = 0;
    let dragMoved = false;
    let frameId = 0;
    let previousTime = performance.now();
    let bounds = root.getBoundingClientRect();
    let alive = true;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastScrollY = window.scrollY;

    const resizeObserver = new ResizeObserver(() => {
      bounds = root.getBoundingClientRect();
    });
    resizeObserver.observe(root);

    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
      },
      { threshold: 0.02 }
    );
    intersectionObserver.observe(root);

    const handleScroll = () => {
      const scrollEnabled = settings.animationMode === 'scroll' || settings.animationMode === 'all';
      const nextScrollY = window.scrollY;
      const scrollDelta = nextScrollY - lastScrollY;
      lastScrollY = nextScrollY;
      if (!scrollEnabled || !visible || scrollDelta === 0) return;
      const scrollSpeedMultiplier = Math.max(settings.speed, 0) / 0.55;
      targetProgress += clamp(
        (scrollDelta * scrollSpeedMultiplier) / Math.max(settings.verticalSpacing * 2, 1),
        -1.5,
        1.5
      );
    };
    window.addEventListener('scroll', handleScroll, { passive: true });

    const onMouseEnter = () => {
      hovered = true;
    };
    const onMouseLeave = () => {
      hovered = false;
    };
    const onPointerDown = event => {
      const dragEnabled = settings.animationMode === 'drag' || settings.animationMode === 'all';
      if (!dragEnabled || (event.button !== 0 && event.button !== 2)) return;
      dragging = true;
      dragButton = event.button;
      dragMoved = false;
      lastPointerY = event.clientY;
      targetProgress = progress;
      root.setPointerCapture(event.pointerId);
      root.style.cursor = 'grabbing';
    };
    const onPointerMove = event => {
      if (!dragging) return;
      const pointerDelta = event.clientY - lastPointerY;
      lastPointerY = event.clientY;
      if (Math.abs(pointerDelta) > 0.5) dragMoved = true;
      targetProgress -= pointerDelta / Math.max(settings.verticalSpacing, 1);
    };
    const stopDragging = event => {
      if (!dragging) return;
      const wasRightTap = dragButton === 2 && !dragMoved;
      dragging = false;
      const dragEnabled = settings.animationMode === 'drag' || settings.animationMode === 'all';
      if (root.hasPointerCapture(event.pointerId)) {
        root.releasePointerCapture(event.pointerId);
      }
      root.style.cursor = dragEnabled ? 'grab' : 'default';
      if (wasRightTap) {
        const directionMultiplier = settings.direction === 'down' ? -1 : 1;
        targetProgress += directionMultiplier * 1.5;
      }
    };
    const onContextMenu = event => {
      event.preventDefault();
    };
    const onClickCapture = event => {
      if (!dragMoved) return;
      event.preventDefault();
      event.stopPropagation();
      dragMoved = false;
    };

    root.addEventListener('mouseenter', onMouseEnter);
    root.addEventListener('mouseleave', onMouseLeave);
    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('pointermove', onPointerMove);
    root.addEventListener('pointerup', stopDragging);
    root.addEventListener('pointercancel', stopDragging);
    root.addEventListener('contextmenu', onContextMenu);
    root.addEventListener('click', onClickCapture, true);

    const render = time => {
      if (!alive) return;
      const delta = Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;

      if (normalizedItems.length > 0) {
        const autoEnabled = settings.animationMode === 'auto' || settings.animationMode === 'all';
        const motionPaused = dragging || (settings.pauseOnHover && hovered);
        const directionMultiplier = settings.direction === 'down' ? -1 : 1;
        const desiredAutoSpeed =
          autoEnabled && visible && !reducedMotion.matches && !motionPaused
            ? settings.speed * directionMultiplier
            : 0;
        const speedBlend = 1 - Math.exp(-delta * 7);
        autoSpeed += (desiredAutoSpeed - autoSpeed) * speedBlend;
        targetProgress += autoSpeed * delta;

        const followBlend = 1 - Math.exp(-delta * (dragging ? 22 : 11));
        progress += (targetProgress - progress) * followBlend;

        const count = normalizedItems.length;
        const half = count / 2;
        const width = Math.max(bounds.width, 1);
        const height = Math.max(bounds.height, 1);
        const fit = Math.min(1, width / (settings.cardWidth * 2.8), height / (settings.cardHeight * 2.35));
        const responsiveRadius = Math.min(settings.radius, Math.max(72, width * 0.36)) * fit;
        const fadeStart = clamp(1 - settings.edgeFade, 0, 0.98);
        const turnSize = Math.max(settings.cardsPerTurn, 1);

        cardRefs.forEach((card, index) => {
          if (!card) return;
          let offset = index - progress;
          offset = modulo(offset + half, count) - half;

          const edge = Math.min(Math.abs(offset) / Math.max(half, 1), 1);
          const opacity = 1 - smoothstep(fadeStart, 1, edge);
          const focus = 1 - Math.min(Math.abs(offset) / Math.max(turnSize * 0.65, 1), 1);
          const scale = (1 + (settings.centerScale - 1) * focus) * fit;
          const angle = offset * (360 / turnSize) + settings.rotation;
          const angleRadians = (angle * Math.PI) / 180;
          const x = Math.sin(angleRadians) * responsiveRadius;
          const z = Math.cos(angleRadians) * responsiveRadius;
          const depthScale = clamp(settings.perspective / Math.max(settings.perspective - z, 1), 0.72, 1.45);
          const visualScale = scale * depthScale;
          const depth = (z / Math.max(responsiveRadius, 1) + 1) / 2;
          const blur = settings.edgeBlur * smoothstep(0.35, 1, edge);
          card.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${offset * settings.verticalSpacing * fit}px, 0) rotateZ(${settings.cardTilt}deg) scale(${visualScale})`;
          card.style.opacity = opacity.toFixed(3);
          card.style.filter = blur > 0.01 ? `blur(${blur.toFixed(2)}px)` : 'none';
          card.style.zIndex = String(Math.round(depth * 100000) + index);
          card.style.pointerEvents = opacity > 0.25 ? 'auto' : 'none';
        });
      }

      frameId = requestAnimationFrame(render);
    };

    frameId = requestAnimationFrame(render);

    return {
      update(nextOptions = {}) {
        const itemsChanged = nextOptions.items !== undefined;
        const prevItemsLength = normalizedItems.length;
        settings = { ...settings, ...nextOptions };
        applyRootStyles();
        if (itemsChanged) {
          normalizedItems = normalizeItems(settings.items);
          if (normalizedItems.length === prevItemsLength) {
            normalizedItems.forEach((item, index) => {
              if (imgRefs[index]) {
                imgRefs[index].src = item.src;
                imgRefs[index].alt = item.alt;
              }
              if (cardRefs[index]) {
                cardRefs[index].setAttribute('aria-label', item.label ?? item.alt);
              }
            });
          } else {
            buildCards();
          }
        }
      },
      destroy() {
        alive = false;
        cancelAnimationFrame(frameId);
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        window.removeEventListener('scroll', handleScroll);
        root.removeEventListener('mouseenter', onMouseEnter);
        root.removeEventListener('mouseleave', onMouseLeave);
        root.removeEventListener('pointerdown', onPointerDown);
        root.removeEventListener('pointermove', onPointerMove);
        root.removeEventListener('pointerup', stopDragging);
        root.removeEventListener('pointercancel', stopDragging);
        root.removeEventListener('contextmenu', onContextMenu);
        root.removeEventListener('click', onClickCapture, true);
        root.remove();
      }
    };
  }

  const SKILL_CARDS = [
    {
      label: 'Web Dev',
      alt: 'Web Development',
      glyph: '<path d="M35 38 L22 50 L35 62 M65 38 L78 50 L65 62 M54 32 L46 68" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
    },
    {
      label: 'HTML5',
      alt: 'HTML5',
      glyph: '<path d="M28 24 H72 L67 70 L50 76 L33 70 Z" stroke="currentColor" stroke-width="4.5" fill="none" stroke-linejoin="round"/><path d="M38 38 H62 M39 50 H60 L58 62 L50 65 L42 62" stroke="currentColor" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    {
      label: 'CSS3',
      alt: 'CSS3',
      glyph: '<rect x="26" y="24" width="48" height="48" rx="10" stroke="currentColor" stroke-width="4.5" fill="none"/><path d="M38 42 H62 M38 56 H54" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>'
    },
    {
      label: 'JavaScript',
      alt: 'JavaScript',
      glyph: '<rect x="24" y="24" width="52" height="52" rx="10" stroke="currentColor" stroke-width="4.5" fill="none"/><text x="50" y="59" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-size="24" font-weight="700" fill="currentColor">JS</text>'
    },
    {
      label: 'Python',
      alt: 'Python',
      glyph: '<path d="M36 42 V32 C36 27 41 24 50 24 C59 24 64 27 64 32 V44 C64 49 59 50 50 50 H40 C31 50 26 53 26 60 V68 C26 73 31 76 40 76 H52" stroke="currentColor" stroke-width="4.5" fill="none" stroke-linecap="round"/><circle cx="44" cy="33" r="2.8" fill="currentColor"/><circle cx="56" cy="67" r="2.8" fill="currentColor"/>'
    },
    {
      label: 'Java',
      alt: 'Java',
      glyph: '<path d="M32 52 H64 V64 C64 71 58 76 48 76 C38 76 32 71 32 64 Z M64 55 H71 C74 55 76 57 76 60 C76 63 74 65 71 65 H64" stroke="currentColor" stroke-width="4.5" fill="none" stroke-linejoin="round"/><path d="M42 30 C46 35 38 39 42 44 M54 28 C58 33 50 37 54 42" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round"/>'
    },
    {
      label: 'SQL & NoSQL',
      alt: 'Databases SQL and NoSQL',
      glyph: '<ellipse cx="50" cy="32" rx="22" ry="8" stroke="currentColor" stroke-width="4.5" fill="none"/><path d="M28 32 V66 C28 70.4 37.8 74 50 74 C62.2 74 72 70.4 72 66 V32 M28 49 C28 53.4 37.8 57 50 57 C62.2 57 72 53.4 72 49" stroke="currentColor" stroke-width="4.5" fill="none"/>'
    },
    {
      label: 'Math',
      alt: 'Mathematics',
      glyph: '<path d="M64 28 H36 L52 50 L36 72 H64" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    {
      label: 'Photography',
      alt: 'Photography',
      glyph: '<rect x="22" y="34" width="56" height="38" rx="8" stroke="currentColor" stroke-width="4.5" fill="none"/><path d="M38 34 L43 26 H57 L62 34" stroke="currentColor" stroke-width="4.5" fill="none" stroke-linejoin="round"/><circle cx="50" cy="53" r="11" stroke="currentColor" stroke-width="4.5" fill="none"/>'
    },
    {
      label: 'Video Edit',
      alt: 'Video Editing',
      glyph: '<rect x="22" y="30" width="56" height="40" rx="7" stroke="currentColor" stroke-width="4.5" fill="none"/><polygon points="44,41 62,50 44,59" fill="currentColor"/>'
    },
    {
      label: 'Design',
      alt: 'Graphic Design',
      glyph: '<path d="M50 22 L68 52 L58 74 H42 L32 52 Z" stroke="currentColor" stroke-width="4.5" fill="none" stroke-linejoin="round"/><circle cx="50" cy="50" r="4" fill="currentColor"/><path d="M50 22 V46" stroke="currentColor" stroke-width="4"/>'
    },
    {
      label: 'Finance',
      alt: 'Finance',
      glyph: '<path d="M24 68 H76 M28 60 L43 44 L54 52 L72 30" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M62 30 H72 V40" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    }
  ];

  const makeSkillItems = isDark => {
    const bg1 = isDark ? '#1e1c2b' : '#ffffff';
    const bg2 = isDark ? '#14131d' : '#f4efe8';
    const ink = isDark ? '#f4f4f5' : '#11111b';
    const accent = isDark ? '#de3310' : '#d98c00';

    return SKILL_CARDS.map((card, index) => {
      const glyphSvg = card.glyph.replace(/currentColor/g, accent);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 100 100">
        <defs>
          <linearGradient id="g${index}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${bg1}"/>
            <stop offset="100%" stop-color="${bg2}"/>
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill="url(#g${index})"/>
        <circle cx="50" cy="44" r="32" fill="${accent}" fill-opacity="0.1"/>
        <g transform="translate(0 -6) scale(0.86)" transform-origin="50 50">${glyphSvg}</g>
        <text x="50" y="88" text-anchor="middle" font-family="Space Grotesk, system-ui, sans-serif" font-size="10.5" font-weight="700" fill="${ink}">${card.label.replace(/&/g, '&amp;')}</text>
      </svg>`;

      return {
        id: `skill-${index}`,
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
        alt: card.alt,
        label: card.alt
      };
    });
  };

  function mountSkillsInfiniteSpiral() {
    const skillsSection = document.getElementById('skills');
    if (!skillsSection || skillsSection.querySelector('.infinite-spiral')) return;

    const wrap = document.createElement('div');
    wrap.className = 'skills-spiral-wrap reveal-item active';
    skillsSection.appendChild(wrap);

    const isDarkMode = () => document.body.classList.contains('dark-mode');

    const instance = createInfiniteSpiral(wrap, {
      items: makeSkillItems(isDarkMode()),
      animationMode: 'all',
      speed: 0.6,
      radius: 250,
      cardWidth: 100,
      cardHeight: 100,
      verticalSpacing: 58,
      perspective: 1000,
      cardRadius: 10,
      centerScale: 1.2,
      edgeBlur: 6,
      cardsPerTurn: 7,
      pauseOnHover: true,
      grayscale: 0.05
    });

    const themeObserver = new MutationObserver(() => {
      instance.update({ items: makeSkillItems(isDarkMode()) });
    });
    themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });

    window.InfiniteSpiral = { create: createInfiniteSpiral, instance };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSkillsInfiniteSpiral);
  } else {
    mountSkillsInfiniteSpiral();
  }
})();
