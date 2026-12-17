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

    const detail = document.createElement('div');
    detail.className = 'infinite-spiral__detail';
    detail.setAttribute('role', 'dialog');
    detail.setAttribute('aria-hidden', 'true');

    const detailTitle = document.createElement('h3');
    detailTitle.className = 'infinite-spiral__detail-title';

    const detailDesc = document.createElement('p');
    detailDesc.className = 'infinite-spiral__detail-desc';

    const detailList = document.createElement('ul');
    detailList.className = 'infinite-spiral__detail-list';

    detail.append(detailTitle, detailDesc, detailList);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'infinite-spiral__close';
    closeBtn.setAttribute('data-spiral-close', '');
    closeBtn.tabIndex = -1;
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>';

    root.append(stage, detail, closeBtn);

    let cardRefs = [];
    let imgRefs = [];
    let openIndex = -1;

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
        card.className = `infinite-spiral__item${item.title ? ' infinite-spiral__skill-card' : ''}`;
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
        card.setAttribute('aria-label', item.label ?? item.title ?? item.alt);
        card.dataset.spiralIndex = String(index);
        if (!item.href) card.tabIndex = 0;

        if (item.title) {
          const title = document.createElement('h3');
          title.className = 'infinite-spiral__skill-title';
          title.textContent = item.title;

          const desc = document.createElement('p');
          desc.className = 'infinite-spiral__skill-desc';
          desc.textContent = item.description ?? '';

          const hint = document.createElement('span');
          hint.className = 'infinite-spiral__skill-hint';
          hint.textContent = 'Click to view →';

          card.append(title, desc, hint);
          stage.appendChild(card);
          cardRefs.push(card);
          imgRefs.push(null);
          return;
        }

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
    let dragActive = false;
    let dragButton = 0;
    let dragPointerId = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let lastPointerY = 0;
    let dragMoved = false;
    let clickedIndex = -1;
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

    const openCard = index => {
      const item = normalizedItems[index];
      if (!item) return;
      openIndex = index;
      detailTitle.textContent = item.title ?? item.label ?? item.alt ?? '';
      detailDesc.textContent = item.description ?? '';
      detailList.replaceChildren();
      const details = Array.isArray(item.details) ? item.details : [];
      detailList.hidden = details.length === 0;
      details.forEach(point => {
        const li = document.createElement('li');
        li.textContent = point;
        detailList.appendChild(li);
      });
      detail.setAttribute('aria-hidden', 'false');
      closeBtn.tabIndex = 0;
      root.setAttribute('data-open', '');
      targetProgress = index;
    };

    const closeCard = () => {
      if (openIndex < 0) return;
      openIndex = -1;
      detail.setAttribute('aria-hidden', 'true');
      closeBtn.tabIndex = -1;
      root.removeAttribute('data-open');
    };

    closeBtn.addEventListener('click', closeCard);

    const handleScroll = () => {
      const scrollEnabled = settings.animationMode === 'scroll' || settings.animationMode === 'all';
      const nextScrollY = window.scrollY;
      const scrollDelta = nextScrollY - lastScrollY;
      lastScrollY = nextScrollY;
      if (!scrollEnabled || !visible || openIndex >= 0 || scrollDelta === 0) return;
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
      if (event.target.closest('[data-spiral-close]')) return;
      if (openIndex >= 0) {
        if (event.button === 0 && !event.target.closest('.infinite-spiral__detail')) {
          closeCard();
        }
        return;
      }
      const dragEnabled = settings.animationMode === 'drag' || settings.animationMode === 'all';
      if (!dragEnabled || (event.button !== 0 && event.button !== 2)) return;
      dragging = true;
      dragActive = false;
      dragButton = event.button;
      dragPointerId = event.pointerId;
      dragStartX = event.clientX;
      dragStartY = event.clientY;
      dragMoved = false;
      lastPointerY = event.clientY;
      const cardNode = event.target.closest('.infinite-spiral__item');
      clickedIndex = cardNode ? Number(cardNode.dataset.spiralIndex) : -1;
    };
    const onPointerMove = event => {
      if (!dragging || event.pointerId !== dragPointerId) return;
      if (!dragActive) {
        if (Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY) <= 6) return;
        dragActive = true;
        dragMoved = true;
        targetProgress = progress;
        lastPointerY = event.clientY;
        root.setPointerCapture?.(event.pointerId);
        root.style.cursor = 'grabbing';
      }
      const pointerDelta = event.clientY - lastPointerY;
      lastPointerY = event.clientY;
      targetProgress -= pointerDelta / Math.max(settings.verticalSpacing, 1);
    };
    const stopDragging = event => {
      if (!dragging || event.pointerId !== dragPointerId) return;
      const wasRightTap = dragButton === 2 && !dragMoved;
      const wasLeftTap = dragButton === 0 && !dragMoved;
      const targetCardIndex = clickedIndex;
      dragging = false;
      dragActive = false;
      dragPointerId = null;
      clickedIndex = -1;
      const dragEnabled = settings.animationMode === 'drag' || settings.animationMode === 'all';
      if (root.hasPointerCapture?.(event.pointerId)) {
        root.releasePointerCapture(event.pointerId);
      }
      root.style.cursor = dragEnabled ? 'grab' : 'default';
      if (wasRightTap) {
        const directionMultiplier = settings.direction === 'down' ? -1 : 1;
        targetProgress += directionMultiplier * 1.5;
      } else if (wasLeftTap && targetCardIndex >= 0) {
        openCard(targetCardIndex);
      }
    };
    const onDetailClick = () => {
      if (openIndex >= 0) closeCard();
    };
    const onKeyDown = event => {
      if (event.key === 'Escape' && openIndex >= 0) {
        event.preventDefault();
        closeCard();
        return;
      }
      if ((event.key === 'Enter' || event.key === ' ') && openIndex < 0) {
        const cardNode = event.target.closest('.infinite-spiral__item');
        if (cardNode && cardNode.dataset.spiralIndex !== undefined) {
          event.preventDefault();
          openCard(Number(cardNode.dataset.spiralIndex));
        }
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
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);
    root.addEventListener('contextmenu', onContextMenu);
    root.addEventListener('click', onClickCapture, true);
    detail.addEventListener('click', onDetailClick);
    root.addEventListener('keydown', onKeyDown);

    const render = time => {
      if (!alive) return;
      const delta = Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;

      if (normalizedItems.length > 0) {
        const autoEnabled = settings.animationMode === 'auto' || settings.animationMode === 'all';
        const motionPaused = openIndex >= 0 || dragging || (settings.pauseOnHover && hovered);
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
      open: openCard,
      close: closeCard,
      update(nextOptions = {}) {
        const itemsChanged = nextOptions.items !== undefined;
        const prevItemsLength = normalizedItems.length;
        settings = { ...settings, ...nextOptions };
        applyRootStyles();
        if (itemsChanged) {
          normalizedItems = normalizeItems(settings.items);
          buildCards();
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
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', stopDragging);
        window.removeEventListener('pointercancel', stopDragging);
        closeBtn.removeEventListener('click', closeCard);
        detail.removeEventListener('click', onDetailClick);
        root.removeEventListener('keydown', onKeyDown);
        root.removeEventListener('contextmenu', onContextMenu);
        root.removeEventListener('click', onClickCapture, true);
        root.remove();
      }
    };
  }

  const SKILL_ITEMS = [
    {
      id: 'skill-web-dev',
      title: 'Web Development',
      description: 'Proficient in building responsive and interactive web applications using HTML, CSS, and JavaScript.',
      details: [
        'Frontend: HTML5, CSS, and JavaScript; Backend: Python and Java.',
        'Databases: SQL (PostgreSQL, MySQL, Oracle DB) & NoSQL (MongoDB).',
        'Built Freeperk (student resources directory), Verixa (AI-powered digital trust layer), and Campus Copilot (AI academic form assistant).'
      ]
    },
    {
      id: 'skill-math',
      title: 'Mathematics',
      description: 'Strong foundation in mathematics, including calculus, linear algebra, and statistics.',
      details: [
        'Studying BS in Data Science and Applications at IIT Madras (2026–2030).',
        'Studying Computer Science & Artificial Intelligence at Scaler School of Technology (2026–2030).',
        'Actively apply calculus, linear algebra, statistics, and logical puzzle solving to CS and AI.'
      ]
    },
    {
      id: 'skill-photo',
      title: 'Photography',
      description: 'Passionate about capturing moments and telling stories through the lens of a camera.',
      details: [
        'Focus on framing, visual storytelling, and capturing moments through the camera lens.'
      ]
    },
    {
      id: 'skill-video',
      title: 'Video Editing',
      description: 'Gaining experience in editing and producing high-quality videos for various platforms and purposes.',
      details: [
        'Hands-on experience editing and producing video content across different platforms and formats.'
      ]
    },
    {
      id: 'skill-design',
      title: 'Graphic Design',
      description: 'Skilled in creating visually appealing designs using tools like Adobe Photoshop and Illustrator.',
      details: [
        'Creating visual designs and compositions using Adobe Photoshop and Adobe Illustrator.'
      ]
    },
    {
      id: 'skill-finance',
      title: 'Finance',
      description: 'Skilled in analyzing financial markets and making informed investment decisions.',
      details: [
        'Analyzing financial markets and evaluating data for informed investment decisions.'
      ]
    }
  ];

  function mountSkillsInfiniteSpiral() {
    const skillsSection = document.getElementById('skills');
    if (!skillsSection || skillsSection.querySelector('.infinite-spiral')) return;

    const wrap = document.createElement('div');
    wrap.className = 'skills-spiral-wrap reveal-item active';
    skillsSection.appendChild(wrap);

    const instance = createInfiniteSpiral(wrap, {
      items: SKILL_ITEMS,
      animationMode: 'all',
      speed: 0.55,
      radius: 170,
      cardWidth: 152,
      cardHeight: 152,
      verticalSpacing: 60,
      perspective: 1000,
      cardRadius: 10,
      centerScale: 1.2,
      edgeBlur: 2.75,
      cardsPerTurn: 7,
      pauseOnHover: true,
      grayscale: 0.05
    });

    window.InfiniteSpiral = { create: createInfiniteSpiral, instance };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSkillsInfiniteSpiral);
  } else {
    mountSkillsInfiniteSpiral();
  }
})();
